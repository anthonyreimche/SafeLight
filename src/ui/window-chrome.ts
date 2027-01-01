// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Shared drag styles for the top bars that double as the OS window title bar
// (Electron titleBarStyle:'hidden' — see electron/main.cjs). Empty bar space
// drags the window via `dragBarStyle`; interactive children opt back out with
// `noDragStyle`. We also reserve room for the OS-drawn controls: traffic lights
// on the left (macOS) or the min/max/close overlay on the right (Windows/Linux).

import { useEffect, type CSSProperties } from "react";
import { useThemeStore } from "@/extensions/themes";
import { useSettings } from "@/state/settings-store";

// csstype here predates the -webkit-app-region property, so augment it locally.
type AppRegionStyle = CSSProperties & { WebkitAppRegion?: "drag" | "no-drag" };

const isMac = window.safelightNative?.platform === "darwin";

// The OS draws the controls at a fixed window size while the body's CSS zoom
// (the Interface scale) multiplies every CSS length, so the reserved room is
// divided by the scale to stay the controls' real width.
const OVERLAY_WIDTH = 138;
const TRAFFIC_LIGHTS_WIDTH = 78;

export const dragBarStyle: AppRegionStyle = {
  WebkitAppRegion: "drag",
  ...(isMac
    ? { paddingLeft: `calc(${TRAFFIC_LIGHTS_WIDTH}px / var(--ui-scale, 1))` }
    : { paddingRight: `calc(${OVERLAY_WIDTH}px / var(--ui-scale, 1))` }),
};

export const noDragStyle: AppRegionStyle = { WebkitAppRegion: "no-drag" };

const channelHex = (n: number) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, "0");

/** A CSS colour as hex for the native overlay, which reads a translucent one
 *  as #AARRGGBB (alpha first), unlike CSS. A theme's surfaces may be rgba()
 *  now; null when the text isn't a colour this understands. */
export function toHexColor(css: string): string | null {
  const text = css.trim();
  if (/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(text)) return text;
  const rgba = /^#([0-9a-f]{6})([0-9a-f]{2})$/i.exec(text);
  if (rgba) return alphaFirst(rgba[1].toLowerCase(), rgba[2].toLowerCase());
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(text);
  if (short) {
    const [r, g, b, a] = short.slice(1);
    return alphaFirst(`${r}${r}${g}${g}${b}${b}`.toLowerCase(), `${a}${a}`.toLowerCase());
  }
  const fn = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/i.exec(text);
  if (!fn) return null;
  const rgb = [fn[1], fn[2], fn[3]].map((c) => channelHex(Number(c))).join("");
  if (fn[4] === undefined) return `#${rgb}`;
  const alpha = Number(fn[4]) / (fn[5] ? 100 : 1);
  return alphaFirst(rgb, channelHex(alpha * 255));
}

const alphaFirst = (rgb: string, alpha: string) => (alpha === "ff" ? `#${rgb}` : `#${alpha}${rgb}`);

/** Any CSS colour the browser understands as hex, alpha first when it is translucent. */
export function hexOfColour(css: string): string | null {
  const direct = toHexColor(css);
  if (direct || !css) return direct;
  const probe = document.createElement("span");
  probe.style.color = css;
  if (!probe.style.color) return null;
  document.body.appendChild(probe);
  const resolved = getComputedStyle(probe).color;
  probe.remove();
  return toHexColor(resolved);
}

/** The same colour with nothing of it showing. */
function clearHex(hex: string): string {
  const rgb = hex.length === 4 ? hex.slice(1).replace(/./g, "$&$&") : hex.slice(-6);
  return `#00${rgb}`;
}

interface OverlayEntry {
  bgVar: string;
  clear: boolean;
}

function applyOverlay({ bgVar, clear }: OverlayEntry, uiScale: number): void {
  const cs = getComputedStyle(document.documentElement);
  const bg = hexOfColour(cs.getPropertyValue(bgVar).trim());
  const fg = hexOfColour(cs.getPropertyValue("--color-text-secondary").trim());
  if (bg && fg) void window.safelightNative?.titlebar?.setOverlay(clear ? clearHex(bg) : bg, fg, uiScale);
}

// Every mounted bar in mount order; the last one owns the overlay. A layer
// over a bar (the welcome setup over the app) hands it back when it unmounts.
// A commit runs every cleanup before any setup, so a theme change refills the
// stack in tree order and the later sibling ends on top again.
const overlayStack: OverlayEntry[] = [];

/**
 * Recolor the native window-controls overlay (Windows/Linux) so the min/max/close
 * buttons sit on the same background as *this* surface's header. Each top bar
 * passes the CSS var that drives its own background (the welcome and app views
 * share one window but use different surfaces). Re-runs on theme change so the
 * colours keep tracking the active theme, and sends the Interface scale so the
 * native controls grow with the bar. On macOS only the traffic lights move.
 * `clear` leaves the patch see-through, for a surface with something drawn
 * behind its header.
 */
export function useTitleBarOverlay(bgVar: string, { clear = false }: { clear?: boolean } = {}): void {
  // Subscribing to the active theme id re-fires the effect after a theme switch,
  // once applyTheme has written the new CSS vars onto :root.
  const activeId = useThemeStore((s) => s.activeId);
  const uiScale = useSettings((s) => s.uiScale);
  useEffect(() => {
    document.documentElement.style.setProperty("--ui-scale", String(uiScale));
    // Its own object, so two bars on the same var stay separate entries.
    const entry = { bgVar, clear };
    overlayStack.push(entry);
    applyOverlay(entry, uiScale);
    return () => {
      overlayStack.splice(overlayStack.indexOf(entry), 1);
      const top = overlayStack.at(-1);
      if (top) applyOverlay(top, uiScale);
    };
  }, [bgVar, clear, activeId, uiScale]);
}
