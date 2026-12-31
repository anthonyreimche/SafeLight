// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { t, useT, type CoreKey } from "@/i18n";
import type { HistogramData } from "@/rendering/histogram";
import type { ClippingMask } from "@/state/develop-slices/view-slice";
import { channelHex, channelRgba } from "./channel-colors";
import { useThemeStore } from "@/extensions/themes";
import { useSettings } from "@/state/settings-store";
import { MOTION_MS } from "@/ui/motion";
import { reducedMotion } from "@/ui/reduced-motion";
import { useDevicePixelRatio } from "@/ui/use-device-pixel-ratio";
import { radioGroupKeyDown, radioTabIndex } from "@/ui/radio-group";

/** One channel of a histogram, drawn on its own. */
export type HistogramChannel = "luma" | "red" | "green" | "blue";

type Mode = HistogramChannel | "rgb";

const MODES: { key: Mode; label: string; active: string }[] = [
  { key: "luma", label: "Lum", active: "var(--color-text-secondary)" },
  { key: "rgb", label: "RGB", active: "var(--color-text-secondary)" },
  { key: "red", label: "R", active: channelHex("red") },
  { key: "green", label: "G", active: channelHex("green") },
  { key: "blue", label: "B", active: channelHex("blue") },
];

const VALID_MODES = new Set<string>(MODES.map((m) => m.key));

// Tonal zones across the histogram, left (dark) to right (light).
export type HistogramZone =
  | "blacks"
  | "shadows"
  | "exposure"
  | "highlights"
  | "whites";

type Phase = "start" | "move" | "end";


const HIST_MODE_KEY = "sl_histogram_mode";

function readHistMode(): Mode {
  try {
    const v = localStorage.getItem(HIST_MODE_KEY);
    if (v && VALID_MODES.has(v)) return v as Mode;
  } catch {}
  return "luma";
}

function writeHistMode(mode: Mode) {
  try { localStorage.setItem(HIST_MODE_KEY, mode); } catch {}
}

const ZONES: { zone: HistogramZone; to: number; label: CoreKey }[] = [
  { zone: "blacks", to: 0.1, label: "histogram.zone.blacks" },
  { zone: "shadows", to: 0.3, label: "histogram.zone.shadows" },
  { zone: "exposure", to: 0.7, label: "histogram.zone.exposure" },
  { zone: "highlights", to: 0.9, label: "histogram.zone.highlights" },
  { zone: "whites", to: 1.0, label: "histogram.zone.whites" },
];

function zoneAt(frac: number) {
  return ZONES.find((z) => frac < z.to) ?? ZONES[ZONES.length - 1];
}

const H = 76;

// A gap with no data shorter than this is photo browsing, not a load, so the
// next data appears at once instead of replaying the fade-in on every arrow key.
const QUICK_SWITCH_MS = 150;

// Canvas colours a theme can override through custom properties; the values
// here are what the histogram has always drawn.
const PALETTE_DEFAULTS = {
  curve: "rgba(208,208,208,0.85)",
  grid: "rgba(255,255,255,0.06)",
  zone: "rgba(255,255,255,0.07)",
  label: "rgba(224,224,224,0.85)",
  clipShadow: "rgba(50,77,255,0.9)",
  clipHighlight: "rgba(255,50,50,0.9)",
  clipShadowActive: "rgba(100,140,255,1)",
  clipHighlightActive: "rgba(255,120,120,1)",
  clipShadowBg: "rgba(50,77,255,0.35)",
  clipHighlightBg: "rgba(255,50,50,0.35)",
};

type Palette = typeof PALETTE_DEFAULTS;

const PALETTE_VARS: Record<keyof Palette, string> = {
  curve: "--histogram-curve",
  grid: "--histogram-grid",
  zone: "--histogram-zone",
  label: "--histogram-label",
  clipShadow: "--histogram-clip-shadow",
  clipHighlight: "--histogram-clip-highlight",
  clipShadowActive: "--histogram-clip-shadow-active",
  clipHighlightActive: "--histogram-clip-highlight-active",
  clipShadowBg: "--histogram-clip-shadow-bg",
  clipHighlightBg: "--histogram-clip-highlight-bg",
};

export function readHistogramPalette(): Palette {
  const style = getComputedStyle(document.documentElement);
  const out = { ...PALETTE_DEFAULTS };
  for (const key of Object.keys(PALETTE_VARS) as (keyof Palette)[]) {
    const v = style.getPropertyValue(PALETTE_VARS[key]).trim();
    if (v) out[key] = v;
  }
  return out;
}

/** The mask after a triangle flips its bit. The gamut warning (bit 2) rides along,
 *  but with both triangles off a version 1/2 photo draws nothing for it, so the
 *  overlay is off rather than left lit on the Clip button. */
function flipTriangle(mask: ClippingMask, bit: 1 | 2): ClippingMask {
  const next = mask ^ bit;
  return (next & 3 ? next : 0) as ClippingMask;
}

export function Histogram({
  data,
  onAdjust,
  onReset,
  showClipping = 0,
  onToggleClipping,
  onSetClipping,
}: {
  data: HistogramData | null;
  onAdjust?: (zone: HistogramZone, deltaPx: number, phase: Phase) => void;
  onReset?: (zone: HistogramZone) => void;
  showClipping?: ClippingMask;
  onToggleClipping?: () => void;
  onSetClipping?: (mode: ClippingMask) => void;
}) {
  const interactive = !!onAdjust;
  const tr = useT();
  const [mode, setMode] = useState<Mode>(readHistMode);
  const [hoverZone, setHoverZone] = useState<HistogramZone | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(220);
  const dragRef = useRef<{ startX: number; zone: HistogramZone; dx: number } | null>(null);

  useEffect(() => {
    if (!wrapRef.current) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0].contentRect.width;
      if (w > 0) setWidth(Math.round(w));
    });
    ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, []);

  // Smooth animation: lerp displayed bins toward incoming data so the
  // histogram glides rather than jumping. The animation runs at display
  // refresh rate and settles within ~6 frames.
  const displayRef = useRef<{
    r: Float32Array; g: Float32Array; b: Float32Array; luma: Float32Array;
  } | null>(null);
  const targetRef = useRef<HistogramData | null>(null);
  const animRef = useRef<number | null>(null);
  // Since when there has been no data, and when the fade-in of the first data
  // after a real wait began. The curves ramp their alpha: box opacity would fade
  // the zone bands too, and seeding the bins from zero does nothing once the
  // curve is normalised to its own tallest bin.
  const nullSinceRef = useRef<number | null>(performance.now());
  const fadeStartRef = useRef<number | null>(null);
  const prevSizeRef = useRef({ w: 0, h: 0, dpr: 0 });
  const dpr = useDevicePixelRatio();
  const themeId = useThemeStore((s) => s.activeId);
  const highContrast = useSettings((s) => s.highContrast);
  const palette = useMemo(() => readHistogramPalette(), [themeId, highContrast]);

  const LERP_RATE = 0.35;

  const draw = useCallback(() => {
    // Before any early return: the tick runs while a ramp is under way, so a draw that
    // can't paint must still end it on time.
    let alpha = 1;
    if (fadeStartRef.current !== null) {
      alpha = reducedMotion()
        ? 1
        : Math.min(1, (performance.now() - fadeStartRef.current) / MOTION_MS);
      if (alpha >= 1) fadeStartRef.current = null;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const prev = prevSizeRef.current;
    if (prev.w !== width || prev.h !== H || prev.dpr !== dpr) {
      canvas.width = width * dpr;
      canvas.height = H * dpr;
      prevSizeRef.current = { w: width, h: H, dpr };
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const d = displayRef.current;
    const clip = targetRef.current?.extended;
    if (!d) {
      drawHistogram(ctx, width, H, null, mode, interactive, hoverZone, palette, showClipping);
      return;
    }

    const snap: HistogramData = {
      r: u32From(d.r), g: u32From(d.g), b: u32From(d.b), luma: u32From(d.luma),
    };
    drawHistogram(ctx, width, H, snap, mode, interactive, hoverZone, palette, showClipping,
      clip?.clipLow, clip?.clipHigh, alpha);
  }, [width, dpr, mode, interactive, hoverZone, showClipping, palette]);

  // When new data arrives, set it as the animation target.
  useEffect(() => {
    targetRef.current = data;
    if (data && !displayRef.current) {
      const now = performance.now();
      if (nullSinceRef.current !== null && now - nullSinceRef.current >= QUICK_SWITCH_MS) {
        fadeStartRef.current = now;
      }
      nullSinceRef.current = null;
      displayRef.current = {
        r: Float32Array.from(data.r),
        g: Float32Array.from(data.g),
        b: Float32Array.from(data.b),
        luma: Float32Array.from(data.luma),
      };
    } else if (!data) {
      displayRef.current = null;
      nullSinceRef.current ??= performance.now();
      fadeStartRef.current = null;
    }
  }, [data]);

  // Animation loop: lerp display toward target, redraw, stop when settled.
  useEffect(() => {
    let running = true;

    const tick = () => {
      if (!running) return;
      const d = displayRef.current;
      const t = targetRef.current;

      if (d && t) {
        // Read live so the setting applies to a glide already under way.
        const settled = reducedMotion()
          ? snapBins(d, t)
          : lerpBins(d.r, t.r, LERP_RATE) &
            lerpBins(d.g, t.g, LERP_RATE) &
            lerpBins(d.b, t.b, LERP_RATE) &
            lerpBins(d.luma, t.luma, LERP_RATE);
        draw();
        if (!settled || fadeStartRef.current !== null) {
          animRef.current = requestAnimationFrame(tick);
          return;
        }
      } else {
        draw();
      }
      animRef.current = null;
    };

    if (animRef.current != null) cancelAnimationFrame(animRef.current);
    animRef.current = requestAnimationFrame(tick);

    return () => {
      running = false;
      if (animRef.current != null) {
        cancelAnimationFrame(animRef.current);
        animRef.current = null;
      }
    };
  }, [data, draw]);

  // Pointer position relative to the canvas, with the live displayed width.
  // Uses clientX/Y + the element rect instead of offsetX/offsetY, which
  // Chromium/Electron mis-scale under non-100% Windows display scaling; `w` is
  // the real on-screen width so fractions are correct even before the
  // ResizeObserver-tracked `width` catches up.
  const localXY = (
    e: React.PointerEvent<HTMLCanvasElement> | React.MouseEvent<HTMLCanvasElement>,
  ) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width || width };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { x, y, w } = localXY(e);
    if (onSetClipping && e.button === 0 && data?.extended) {
      if (y < 16) {
        if (x < w * 0.3 && data.extended.clipLow > 0.001) {
          onSetClipping(flipTriangle(showClipping, 1));
          return;
        }
        if (x > w * 0.7 && data.extended.clipHigh > 0.001) {
          onSetClipping(flipTriangle(showClipping, 2));
          return;
        }
      }
    }
    if (!onAdjust || e.button !== 0) return;
    const { zone } = zoneAt(x / w);
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { startX: e.clientX, zone, dx: 0 };
    setHoverZone(zone);
    onAdjust(zone, 0, "start");
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!onAdjust) return;
    const d = dragRef.current;
    if (d) {
      d.dx = e.clientX - d.startX;
      onAdjust(d.zone, d.dx, "move");
    } else {
      const { x, w } = localXY(e);
      setHoverZone(zoneAt(x / w).zone);
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!onAdjust) return;
    const d = dragRef.current;
    dragRef.current = null;
    if (d) onAdjust(d.zone, e.clientX - d.startX, "end");
  };

  // A cancel's clientX is unreliable (it can be 0), so end at the last moved offset.
  const onPointerAbort = () => {
    const d = dragRef.current;
    if (!onAdjust || !d) return;
    dragRef.current = null;
    setHoverZone(null);
    onAdjust(d.zone, d.dx, "end");
  };

  const onDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!onReset) return;
    const { x, w } = localXY(e);
    onReset(zoneAt(x / w).zone);
  };

  return (
    <div className="border-b border-border-subtle px-3 py-2">
      <div ref={wrapRef} className="w-full">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={tr("histogram.name")}
          style={{ width, height: H, cursor: interactive ? "ew-resize" : "default" }}
          className="w-full rounded bg-surface-0"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerAbort}
          onLostPointerCapture={onPointerAbort}
          onDoubleClick={onDoubleClick}
          onPointerLeave={() => {
            if (!dragRef.current) setHoverZone(null);
          }}
        />
      </div>
      <div className="mt-1.5 flex gap-1">
        <div role="radiogroup" aria-label={tr("histogram.channels")} onKeyDown={radioGroupKeyDown} className="contents">
          {MODES.map((m, i) => (
            <button
              key={m.key}
              type="button"
              role="radio"
              onClick={() => { setMode(m.key); writeHistMode(m.key); }}
              aria-checked={mode === m.key}
              tabIndex={radioTabIndex(mode === m.key, i, true)}
              className={`min-h-6 flex-1 rounded py-0.5 text-[9px] font-medium uppercase tracking-wider ${
                mode === m.key
                  ? "bg-surface-3"
                  : "text-text-muted hover:text-text-secondary"
              }`}
              style={mode === m.key ? { color: m.active } : undefined}
            >
              {m.label}
            </button>
          ))}
        </div>
        {onToggleClipping && (
          <button
            onClick={onToggleClipping}
            aria-pressed={showClipping !== 0}
            className={`min-h-6 flex-1 rounded py-0.5 text-[9px] font-medium uppercase tracking-wider ${
              showClipping
                ? "bg-surface-3"
                : "text-text-muted hover:text-text-secondary"
            }`}
            style={showClipping ? { color: "var(--color-danger)" } : undefined}
            title={tr("histogram.clipping", { key: "J" })}
          >
            {tr("develop.clip")}
          </button>
        )}
      </div>
    </div>
  );
}

// Lerp each bin toward the target. Returns 1 (settled) when all bins are close enough.
function lerpBins(display: Float32Array, target: Uint32Array, rate: number): number {
  let settled = 1;
  for (let i = 0; i < display.length; i++) {
    const d = display[i], t = target[i];
    if (Math.abs(d - t) < 1) {
      display[i] = t;
    } else {
      display[i] = d + (t - d) * rate;
      settled = 0;
    }
  }
  return settled;
}

// Jump every displayed bin to the target. Always settled, so no frame follows.
function snapBins(
  display: { r: Float32Array; g: Float32Array; b: Float32Array; luma: Float32Array },
  target: HistogramData,
): number {
  display.r.set(target.r);
  display.g.set(target.g);
  display.b.set(target.b);
  display.luma.set(target.luma);
  return 1;
}

function u32From(f: Float32Array): Uint32Array {
  const out = new Uint32Array(f.length);
  for (let i = 0; i < f.length; i++) out[i] = f[i];
  return out;
}

// Normalize to the tallest bin, ignoring the pure-black/white spikes (0 and 255)
// that would otherwise flatten everything.
function robustMax(bins: Uint32Array): number {
  let m = 1;
  for (let i = 1; i < 255; i++) if (bins[i] > m) m = bins[i];
  return m;
}

function fillCurve(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  bins: Uint32Array,
  max: number,
  color: string,
  additive: boolean,
) {
  ctx.fillStyle = color;
  ctx.globalCompositeOperation = additive ? "lighter" : "source-over";
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let i = 0; i < bins.length; i++) {
    const x = (i / (bins.length - 1)) * w;
    const y = h - Math.min(1, bins[i] / max) * (h - 1);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
  ctx.globalCompositeOperation = "source-over";
}

/** One channel's bins filled up from the foot of a w × h box at the origin,
 *  in the panel's look: the luma in `lumaColour`, a colour channel in its own. */
export function fillHistogramChannel(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  data: HistogramData,
  channel: HistogramChannel,
  lumaColour: string,
): void {
  if (channel === "luma") {
    fillCurve(ctx, w, h, data.luma, robustMax(data.luma), lumaColour, false);
    return;
  }
  const bins = channel === "red" ? data.r : channel === "green" ? data.g : data.b;
  fillCurve(ctx, w, h, bins, robustMax(bins), channelRgba(channel, 0.85), false);
}

function drawHistogram(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  data: HistogramData | null,
  mode: Mode,
  interactive: boolean,
  hoverZone: HistogramZone | null,
  palette: Palette,
  showClipping = 0,
  clipLow?: number,
  clipHigh?: number,
  curveAlpha = 1,
) {
  ctx.clearRect(0, 0, w, h);

  // Highlight the hovered/active zone band behind the curves.
  if (interactive && hoverZone) {
    let from = 0;
    for (const z of ZONES) {
      if (z.zone === hoverZone) {
        ctx.fillStyle = palette.zone;
        ctx.fillRect(from * w, 0, (z.to - from) * w, h);
        break;
      }
      from = z.to;
    }
  }

  if (data) {
    ctx.globalAlpha = curveAlpha;
    if (mode === "rgb") {
      const max = Math.max(
        robustMax(data.r),
        robustMax(data.g),
        robustMax(data.b),
      );
      fillCurve(ctx, w, h, data.r, max, channelRgba("red", 0.7), true);
      fillCurve(ctx, w, h, data.g, max, channelRgba("green", 0.7), true);
      fillCurve(ctx, w, h, data.b, max, channelRgba("blue", 0.7), true);
    } else {
      fillHistogramChannel(ctx, w, h, data, mode, palette.curve);
    }
    ctx.globalAlpha = 1;
  }

  // Zone dividers + label for the interactive control.
  if (interactive) {
    ctx.strokeStyle = palette.grid;
    ctx.lineWidth = 1;
    for (const z of ZONES) {
      if (z.to >= 1) continue;
      ctx.beginPath();
      ctx.moveTo(z.to * w, 0);
      ctx.lineTo(z.to * w, h);
      ctx.stroke();
    }
    if (hoverZone) {
      const z = ZONES.find((x) => x.zone === hoverZone);
      if (z) {
        ctx.fillStyle = palette.label;
        ctx.font = "9px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        const from = ZONES[ZONES.indexOf(z) - 1]?.to ?? 0;
        ctx.fillText(t(z.label), ((from + z.to) / 2) * w, 3);
      }
    }
  }

  // Clipping percentages (lazy-loaded after params settle).
  const shadowActive = (showClipping & 1) !== 0;
  const highlightActive = (showClipping & 2) !== 0;
  ctx.font = "8px system-ui, sans-serif";
  ctx.textBaseline = "top";
  if (clipLow != null && clipLow > 0.001) {
    const text = `${(clipLow * 100).toFixed(1)}%`;
    if (shadowActive) {
      const tw = ctx.measureText(text).width;
      ctx.fillStyle = palette.clipShadowBg;
      ctx.fillRect(0, 0, tw + 6, 13);
    }
    ctx.fillStyle = shadowActive ? palette.clipShadowActive : palette.clipShadow;
    ctx.textAlign = "left";
    ctx.fillText(text, 2, 2);
  }
  if (clipHigh != null && clipHigh > 0.001) {
    const text = `${(clipHigh * 100).toFixed(1)}%`;
    if (highlightActive) {
      const tw = ctx.measureText(text).width;
      ctx.fillStyle = palette.clipHighlightBg;
      ctx.fillRect(w - tw - 6, 0, tw + 6, 13);
    }
    ctx.fillStyle = highlightActive ? palette.clipHighlightActive : palette.clipHighlight;
    ctx.textAlign = "right";
    ctx.fillText(text, w - 2, 2);
  }
}
