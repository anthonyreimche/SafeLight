// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useThemeStore } from "@/extensions/themes";
import { makeCurveEvaluator } from "@/rendering/curve";
import { useKeyboardCanvasEditing } from "@/state/accessibility";
import { useSettings } from "@/state/settings-store";
import { parseDecimal } from "@/ui/parse-decimal";
import type { CurvePoint, ToneCurveChannel, ToneCurves } from "@/catalog/types";
import type { HistogramData } from "@/rendering/histogram";
import { channelHex } from "./channel-colors";
import { fillHistogramChannel, readHistogramPalette } from "./Histogram";
import { radioGroupKeyDown, radioTabIndex } from "@/ui/radio-group";

const PAD = 8;
const HIT_RADIUS = 11;
// Arrow-key nudge amounts (fraction of the 0..1 range); Shift = coarse.
const STEP = 0.01;
const COARSE = 0.05;
// Point values are shown and typed as 0–255 levels, Lightroom's scale, so a
// curve read off one app can be entered in the other without rounding.
const LEVELS = 255;
const toLevel = (v: number) => Math.round(v * LEVELS);
// A histogram behind the curve is a backdrop, well under the Histogram panel's.
const HISTOGRAM_ALPHA = 0.3;

// Canvas colours a theme can override through custom properties; the values
// here are what the editor has always drawn.
const PALETTE_DEFAULTS = {
  rgb: "#c8c8c8",
  grid: "#2a2a2a",
  identity: "#3a3a3a",
  ring: "#9c9c9c",
  ringFocused: "#ffffff",
  point: "#f0f0f0",
};

export type Palette = typeof PALETTE_DEFAULTS;

const PALETTE_VARS: Record<keyof Palette, string> = {
  rgb: "--curve-rgb",
  grid: "--curve-grid",
  identity: "--curve-identity",
  ring: "--curve-ring",
  ringFocused: "--curve-ring-focused",
  point: "--curve-point",
};

export function readPalette(): Palette {
  const style = getComputedStyle(document.documentElement);
  const out = { ...PALETTE_DEFAULTS };
  for (const key of Object.keys(PALETTE_VARS) as (keyof Palette)[]) {
    const v = style.getPropertyValue(PALETTE_VARS[key]).trim();
    if (v) out[key] = v;
  }
  return out;
}

/** The panel's surface colour, which haloes a curve drawn over a backdrop. */
export function readSurface(): string {
  return getComputedStyle(document.documentElement).getPropertyValue("--color-surface-0").trim();
}

const CHANNELS: { key: ToneCurveChannel; label: string }[] = [
  { key: "rgb", label: "RGB" },
  { key: "red", label: "R" },
  { key: "green", label: "G" },
  { key: "blue", label: "B" },
];

export interface CurveEditorProps {
  curves: ToneCurves;
  onChange: (channel: ToneCurveChannel, points: CurvePoint[]) => void;
  onCommit: () => void;
  // Kept for callers that embed the editor in another panel (mask sub-panels).
  // The gesture help is a tooltip now, so both modes render the same.
  compact?: boolean;
  // Show the selected point's In/Out row even without keyboard canvas editing.
  showPointValues?: boolean;
  // Drawn faintly behind the grid: the luma under the RGB curve, each colour
  // channel's own under R, G and B.
  histogram?: HistogramData | null;
}

// Controlled RGB + per-channel curve editor. The global Tone Curve panel and
// per-mask Curve sub-panels both render this; state lives with the caller.
//
// Keyboard / non-drag editing is opt-in via Accessibility ▸ Keyboard canvas
// editing (useKeyboardCanvasEditing). When ON: the graph is focusable and owns
// arrows (nudge the selected point), Page Up/Down + Home/End (selection), Enter
// (add) and Delete (remove), and the In/Out number fields + prev/next buttons
// below give a single-click non-drag path; edits are announced via a polite live
// region. When OFF: the graph is the plain pointer-only editor (click to add,
// drag to move, double-click to remove) and doesn't capture bare-key shortcuts.
// `showPointValues` shows the In/Out row on its own, for typing exact points.
export function CurveEditor({
  curves,
  onChange,
  onCommit,
  showPointValues,
  histogram,
}: CurveEditorProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState(220);
  const [channel, setChannel] = useState<ToneCurveChannel>("rgb");
  const [selected, setSelected] = useState(0);
  const [focused, setFocused] = useState(false);
  const [announce, setAnnounce] = useState("");
  // Raw text while an In/Out field is focused, so intermediate states ("", "1")
  // don't get snapped back to the rounded point value on every keystroke.
  const [editing, setEditing] = useState<{ field: "in" | "out"; raw: string } | null>(null);
  const draggingRef = useRef<number | null>(null);
  // A run of arrow nudges commits once on key-up, not per repeat, to keep undo sane.
  const dirtyRef = useRef(false);
  const helpId = useId();
  // Opt-in: gates the on-canvas keyboard layer and, with it, the number row below.
  const kbd = useKeyboardCanvasEditing();
  const showNumberRow = kbd || !!showPointValues;
  // Whether to draw the selection/focus ring on the active point.
  const showHighlights = useSettings((s) => s.editingHighlights);

  const themeId = useThemeStore((s) => s.activeId);
  const highContrast = useSettings((s) => s.highContrast);
  const palette = useMemo(() => readPalette(), [themeId, highContrast]);
  const backdrop = useMemo(
    () => ({ luma: readHistogramPalette().curve, surface: readSurface() }),
    [themeId, highContrast],
  );
  const channelColor = (key: ToneCurveChannel) =>
    key === "rgb" ? palette.rgb : channelHex(key);

  const points = curves[channel];
  const color = channelColor(channel);
  const channelLabel = CHANNELS.find((c) => c.key === channel)!.label;
  // Guard the index against a curve that shrank (channel switch, point removed).
  const sel = Math.min(selected, points.length - 1);
  const selPoint = points[sel];
  const isEndpoint = sel === 0 || sel === points.length - 1;

  // Keep the selection in range when the curve/channel changes under us.
  useEffect(() => {
    setSelected((s) => Math.max(0, Math.min(s, points.length - 1)));
  }, [points.length, channel]);

  // Track available width; keep the plot square.
  useEffect(() => {
    if (!wrapRef.current) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0].contentRect.width;
      if (w > 0) setSize(Math.round(w));
    });
    ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, []);

  // Redraw whenever the active curve, channel colour, size, selection or focus change.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const behind = histogram
      ? { data: histogram, channel, luma: backdrop.luma, halo: backdrop.surface }
      : null;
    draw(ctx, size, points, color, palette, sel, focused, showHighlights, behind);
  }, [points, size, color, palette, sel, focused, showHighlights, histogram, channel, backdrop]);

  const update = (next: CurvePoint[]) => onChange(channel, next);
  const describe = (i: number, p: CurvePoint) =>
    `Point ${i + 1} of ${points.length}: input ${toLevel(p.x)}, output ${toLevel(p.y)}`;

  // Pointer position in the canvas's `size`-unit space. Derived from clientX/Y
  // and the element rect rather than offsetX/offsetY, which Chromium/Electron
  // mis-scale under non-100% Windows display scaling; the rect ratio also
  // corrects for any CSS stretching of the canvas.
  const localXY = (
    e: React.PointerEvent<HTMLCanvasElement> | React.MouseEvent<HTMLCanvasElement>,
  ) => {
    const r = e.currentTarget.getBoundingClientRect();
    const sx = r.width > 0 ? size / r.width : 1;
    const sy = r.height > 0 ? size / r.height : 1;
    return { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy };
  };

  const toData = (cx: number, cy: number): CurvePoint => {
    const plot = size - 2 * PAD;
    return {
      x: clamp01((cx - PAD) / plot),
      y: clamp01(1 - (cy - PAD) / plot),
    };
  };

  const toCanvas = (p: CurvePoint): [number, number] => {
    const plot = size - 2 * PAD;
    return [PAD + p.x * plot, PAD + (1 - p.y) * plot];
  };

  const findPoint = (cx: number, cy: number): number => {
    for (let i = 0; i < points.length; i++) {
      const [px, py] = toCanvas(points[i]);
      if (Math.hypot(px - cx, py - cy) <= HIT_RADIUS) return i;
    }
    return -1;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const { x: cx, y: cy } = localXY(e);
    e.currentTarget.setPointerCapture(e.pointerId);

    let idx = findPoint(cx, cy);
    if (idx === -1) {
      const d = toData(cx, cy);
      const next = [...points, d].sort((a, b) => a.x - b.x);
      idx = next.findIndex((p) => p === d);
      update(next);
    }
    setSelected(idx);
    draggingRef.current = idx;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const idx = draggingRef.current;
    if (idx === null) return;
    const { x, y } = localXY(e);
    const d = toData(x, y);
    const next = points.map((p) => ({ ...p }));
    next[idx] = { x: clampPointX(points, idx, d.x), y: d.y };
    update(next);
  };

  const handlePointerUp = () => {
    if (draggingRef.current !== null) {
      draggingRef.current = null;
      onCommit();
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const { x, y } = localXY(e);
    const idx = findPoint(x, y);
    if (idx > 0 && idx < points.length - 1) {
      update(points.filter((_, i) => i !== idx));
      onCommit();
    }
  };

  // ── Keyboard editing ──────────────────────────────────────────────────────
  const moveSelected = (dx: number, dy: number) => {
    const i = sel;
    const next = points.map((p) => ({ ...p }));
    next[i] = { x: clampPointX(points, i, next[i].x + dx), y: clamp01(next[i].y + dy) };
    update(next);
    dirtyRef.current = true;
    setAnnounce(describe(i, next[i]));
  };

  const addPoint = () => {
    const i = sel;
    const nx =
      i < points.length - 1
        ? (points[i].x + points[i + 1].x) / 2
        : (points[i - 1].x + points[i].x) / 2;
    const np = { x: nx, y: clamp01(makeCurveEvaluator(points)(nx)) };
    const next = [...points, np].sort((a, b) => a.x - b.x);
    const ni = next.findIndex((p) => p === np);
    update(next);
    onCommit();
    setSelected(ni);
    setAnnounce(`Added. ${describe(ni, np)}`);
  };

  const removePoint = () => {
    if (isEndpoint) {
      setAnnounce("Endpoints can't be removed");
      return;
    }
    const i = sel;
    const next = points.filter((_, j) => j !== i);
    update(next);
    onCommit();
    setSelected(Math.max(0, i - 1));
    setAnnounce(`Removed point. ${next.length} points remain`);
  };

  const selectIndex = (i: number) => {
    const ni = Math.max(0, Math.min(points.length - 1, i));
    setSelected(ni);
    setAnnounce(describe(ni, points[ni]));
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLCanvasElement>) => {
    const step = e.shiftKey ? COARSE : STEP;
    switch (e.key) {
      case "ArrowLeft": e.preventDefault(); moveSelected(-step, 0); break;
      case "ArrowRight": e.preventDefault(); moveSelected(step, 0); break;
      case "ArrowUp": e.preventDefault(); moveSelected(0, step); break;
      case "ArrowDown": e.preventDefault(); moveSelected(0, -step); break;
      case "PageUp": e.preventDefault(); selectIndex(sel + 1); break;
      case "PageDown": e.preventDefault(); selectIndex(sel - 1); break;
      case "Home": e.preventDefault(); selectIndex(0); break;
      case "End": e.preventDefault(); selectIndex(points.length - 1); break;
      case "Enter":
      case "Insert":
      case "+":
      case "=": e.preventDefault(); addPoint(); break;
      case "Delete":
      case "Backspace": e.preventDefault(); removePoint(); break;
    }
  };

  const onKeyUp = () => {
    if (dirtyRef.current) {
      dirtyRef.current = false;
      onCommit();
    }
  };

  // ── Selected-point number fields (non-drag pointer path) ────────────────────
  const setInputLevel = (raw: string) => {
    setEditing({ field: "in", raw });
    const n = parseDecimal(raw);
    if (!Number.isFinite(n)) return;
    const i = sel;
    const nx = clampPointX(points, i, n / LEVELS);
    const next = points.map((p, j) => (j === i ? { ...p, x: nx } : p));
    update(next);
    setAnnounce(describe(i, next[i]));
  };
  const setOutputLevel = (raw: string) => {
    setEditing({ field: "out", raw });
    const n = parseDecimal(raw);
    if (!Number.isFinite(n)) return;
    const i = sel;
    const next = points.map((p, j) => (j === i ? { ...p, y: clamp01(n / LEVELS) } : p));
    update(next);
    setAnnounce(describe(i, next[i]));
  };

  const commitOnEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") e.currentTarget.blur();
  };

  const fieldBtn =
    "rounded px-1 leading-none text-text-muted hover:text-text-primary disabled:opacity-30 disabled:hover:text-text-muted";
  const numCls =
    "w-9 rounded bg-surface-2 px-1 text-right tabular-nums text-text-primary outline-none focus:bg-surface-3";

  return (
    <>
      <div className="mb-2 flex rounded bg-surface-2" role="radiogroup" aria-label="Curve channel" onKeyDown={radioGroupKeyDown}>
        {CHANNELS.map((c, i) => (
          <button
            key={c.key}
            type="button"
            role="radio"
            onClick={() => setChannel(c.key)}
            aria-checked={channel === c.key}
            tabIndex={radioTabIndex(channel === c.key, i, true)}
            className={`flex-1 py-1 text-[10px] font-medium uppercase tracking-wider first:rounded-l last:rounded-r ${
              channel === c.key
                ? "bg-surface-3"
                : "text-text-muted hover:text-text-secondary"
            }`}
            style={channel === c.key ? { color: channelColor(c.key) } : undefined}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div ref={wrapRef} className="w-full">
        <canvas
          ref={canvasRef}
          tabIndex={kbd ? 0 : undefined}
          data-keyboard-capture={kbd ? "" : undefined}
          role={kbd ? "application" : "img"}
          aria-label={`Tone curve, ${channelLabel} channel. ${describe(sel, selPoint)}.`}
          aria-describedby={kbd ? helpId : undefined}
          title={
            "Click to add a point · drag to move · double-click to remove" +
            (kbd
              ? ". Focused: arrows nudge, Page Up/Down select, Enter adds, Delete removes"
              : "")
          }
          style={{ width: size, height: size, touchAction: "none" }}
          className="cursor-crosshair rounded bg-surface-0"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onLostPointerCapture={handlePointerUp}
          onDoubleClick={handleDoubleClick}
          onKeyDown={kbd ? onKeyDown : undefined}
          onKeyUp={kbd ? onKeyUp : undefined}
          onFocus={kbd ? () => setFocused(true) : undefined}
          onBlur={kbd ? () => setFocused(false) : undefined}
        />
      </div>

      {/* Selected-point editor: the non-drag (single-click + keyboard) path.
          Shown with "Keyboard canvas editing" or `showPointValues` on —
          otherwise the curve is the plain pointer-only graph. */}
      {showNumberRow && (
      <div className="mt-1.5 flex items-center gap-1 text-[10px] text-text-secondary">
        <button
          onClick={() => selectIndex(sel - 1)}
          disabled={sel === 0}
          aria-label="Select previous point"
          className={fieldBtn}
        >
          ‹
        </button>
        <span className="w-7 text-center tabular-nums" aria-hidden="true">
          {sel + 1}/{points.length}
        </span>
        <button
          onClick={() => selectIndex(sel + 1)}
          disabled={sel === points.length - 1}
          aria-label="Select next point"
          className={fieldBtn}
        >
          ›
        </button>
        <label className="ml-1 text-text-muted" htmlFor={`${helpId}-in`}>In</label>
        <input
          id={`${helpId}-in`}
          type="text"
          inputMode="decimal"
          value={editing?.field === "in" ? editing.raw : toLevel(selPoint.x)}
          onFocus={() => setEditing({ field: "in", raw: String(toLevel(selPoint.x)) })}
          onChange={(e) => setInputLevel(e.target.value)}
          onBlur={() => { setEditing(null); onCommit(); }}
          onKeyDown={commitOnEnter}
          aria-label="Selected point input level (0–255)"
          className={numCls}
        />
        <label className="text-text-muted" htmlFor={`${helpId}-out`}>Out</label>
        <input
          id={`${helpId}-out`}
          type="text"
          inputMode="decimal"
          value={editing?.field === "out" ? editing.raw : toLevel(selPoint.y)}
          onFocus={() => setEditing({ field: "out", raw: String(toLevel(selPoint.y)) })}
          onChange={(e) => setOutputLevel(e.target.value)}
          onBlur={() => { setEditing(null); onCommit(); }}
          onKeyDown={commitOnEnter}
          aria-label="Selected point output level (0–255)"
          className={numCls}
        />
        <button onClick={addPoint} aria-label="Add point" className={`${fieldBtn} ml-auto`}>
          +
        </button>
        <button
          onClick={removePoint}
          disabled={isEndpoint}
          aria-label="Remove selected point"
          className={fieldBtn}
        >
          ×
        </button>
      </div>
      )}

      {/* Holds the absolutely placed sr-only text within the editor, so it
          can't give a scroll box far above overflow to scroll. */}
      <div className="relative">
        {kbd && (
          <p id={helpId} className="sr-only">
            Tone curve graph editor. Arrow keys move the selected point; hold Shift
            for larger steps. Page Up and Page Down select the next or previous
            point; Home and End select the first or last. Enter adds a point; Delete
            removes the selected one.
          </p>
        )}
        <div aria-live="polite" className="sr-only">
          {announce}
        </div>
      </div>
    </>
  );
}

interface Backdrop {
  data: HistogramData;
  channel: ToneCurveChannel;
  luma: string;
  halo: string;
}

function draw(
  ctx: CanvasRenderingContext2D,
  size: number,
  points: CurvePoint[],
  color: string,
  palette: Palette,
  selected: number,
  focused: boolean,
  showHighlight: boolean,
  backdrop: Backdrop | null,
) {
  const plot = size - 2 * PAD;
  ctx.clearRect(0, 0, size, size);

  if (backdrop) {
    ctx.save();
    ctx.translate(PAD, PAD);
    ctx.globalAlpha = HISTOGRAM_ALPHA;
    const channel = backdrop.channel === "rgb" ? "luma" : backdrop.channel;
    fillHistogramChannel(ctx, plot, plot, backdrop.data, channel, backdrop.luma);
    ctx.restore();
  }

  // Grid.
  ctx.strokeStyle = palette.grid;
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const t = PAD + (i / 4) * plot;
    ctx.beginPath();
    ctx.moveTo(t, PAD);
    ctx.lineTo(t, PAD + plot);
    ctx.moveTo(PAD, t);
    ctx.lineTo(PAD + plot, t);
    ctx.stroke();
  }

  // Identity reference.
  ctx.strokeStyle = palette.identity;
  ctx.beginPath();
  ctx.moveTo(PAD, PAD + plot);
  ctx.lineTo(PAD + plot, PAD);
  ctx.stroke();

  // Curve, in the channel's colour.
  const evaluate = makeCurveEvaluator(points);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 0; i <= plot; i++) {
    const x = i / plot;
    const y = evaluate(x);
    const cx = PAD + x * plot;
    const cy = PAD + (1 - y) * plot;
    if (i === 0) ctx.moveTo(cx, cy);
    else ctx.lineTo(cx, cy);
  }
  if (backdrop) {
    ctx.strokeStyle = backdrop.halo;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
  }
  ctx.stroke();

  // Control points, with a ring on the selected one (brighter when focused) so
  // keyboard selection is visible.
  for (let i = 0; i < points.length; i++) {
    const cx = PAD + points[i].x * plot;
    const cy = PAD + (1 - points[i].y) * plot;
    if (showHighlight && i === selected) {
      ctx.strokeStyle = focused ? palette.ringFocused : palette.ring;
      ctx.lineWidth = focused ? 2 : 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, 6, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = palette.point;
    ctx.beginPath();
    ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// Points stay between their neighbours; an endpoint's outer bound is the plot
// edge, so the black point can slide right and the white point left.
function clampPointX(points: CurvePoint[], i: number, x: number): number {
  const lo = i === 0 ? 0 : points[i - 1].x + 0.001;
  const hi = i === points.length - 1 ? 1 : points[i + 1].x - 0.001;
  return Math.min(Math.max(x, lo), hi);
}
