// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Pointer handling for the dock: where a dragged panel header would land, the
// drag itself, and resize handles.

import type { PointerEvent as ReactPointerEvent } from "react";
import { useRegistry } from "../registry";
import { frameLocalPoint } from "@/ui/frame-point";
import { onMac } from "@/state/keybindings-store";
import { getSettings } from "@/state/settings-store";
import {
  DRAG_THRESHOLD,
  EDGE,
  MAX_FLOAT,
  MIN_FLOAT,
  MIN_FLOAT_HEIGHT,
  allowsBottom,
  useDockStore,
  type DropTarget,
} from "./store";
import {
  bringToFront,
  dropToFloat,
  dropToNewRail,
  dropToRail,
  clickHeader,
  setFloatSize,
} from "./actions";

function hitTest(container: HTMLElement, x: number, y: number, dragId: string): DropTarget {
  const c = container.getBoundingClientRect();
  const s = useDockStore.getState();
  const leftCount = s.rails.filter((r) => r.side === "left").length;
  const rightCount = s.rails.filter((r) => r.side === "right").length;
  const bottomCount = s.rails.filter((r) => r.side === "bottom").length;
  const vStrip = { y: c.top, w: 4, h: c.height };
  // A panel that can't lay out horizontally is never offered a bottom target;
  // dragging it over the strip floats it instead.
  const canBottom = allowsBottom(useRegistry.getState().panels[dragId]);

  // Outermost edges of the whole dock area → new outermost rail.
  if (x < c.left + EDGE)
    return { kind: "newRail", side: "left", index: 0, line: { x: c.left + 2, ...vStrip } };
  if (x > c.right - EDGE)
    return { kind: "newRail", side: "right", index: rightCount, line: { x: c.right - 6, ...vStrip } };
  if (canBottom && y > c.bottom - EDGE)
    return {
      kind: "newRail",
      side: "bottom",
      index: bottomCount,
      line: { x: c.left, y: c.bottom - 6, w: c.width, h: 4 },
    };

  // Inside an existing rail → insertion point between panels (stacked in side
  // rails, side-by-side in bottom rails).
  for (const el of Array.from(container.querySelectorAll<HTMLElement>("[data-rail]"))) {
    const r = el.getBoundingClientRect();
    if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
    const railId = el.dataset.rail!;
    const horizontal = s.rails.find((rr) => rr.id === railId)?.side === "bottom";
    if (horizontal && !canBottom) continue;
    const items = Array.from(
      el.querySelectorAll<HTMLElement>("[data-dock-panel]"),
    ).filter((p) => p.dataset.dockPanel !== dragId);
    let index = items.length;
    const last = items.length ? items[items.length - 1].getBoundingClientRect() : null;
    let at = horizontal ? (last?.right ?? r.left + 2) : (last?.bottom ?? r.top + 2);
    for (let i = 0; i < items.length; i++) {
      const pr = items[i].getBoundingClientRect();
      const before = horizontal
        ? x < pr.left + pr.width / 2
        : y < pr.top + pr.height / 2;
      if (before) {
        index = i;
        at = horizontal ? pr.left : pr.top;
        break;
      }
    }
    return {
      kind: "rail",
      railId,
      index,
      line: horizontal
        ? { x: at, y: r.top, w: 2, h: r.height }
        : { x: r.left, y: at, w: r.width, h: 2 },
    };
  }

  // Strips just inside the main view's edges → new innermost rail.
  const main = container.querySelector<HTMLElement>("[data-dock-main]");
  if (main) {
    const m = main.getBoundingClientRect();
    if (x >= m.left && x < m.left + EDGE)
      return { kind: "newRail", side: "left", index: leftCount, line: { x: m.left, ...vStrip } };
    if (x <= m.right && x > m.right - EDGE)
      return { kind: "newRail", side: "right", index: 0, line: { x: m.right - 2, ...vStrip } };
    if (canBottom && y <= m.bottom && y > m.bottom - EDGE)
      return {
        kind: "newRail",
        side: "bottom",
        index: 0,
        line: { x: m.left, y: m.bottom - 2, w: m.width, h: 4 },
      };
  }
  return { kind: "float" };
}

/** Header pointerdown: a plain click toggles collapse (Alt+click expands the
 *  panel and collapses the rest of its rail, Ctrl+click sends a floating panel
 *  back to its place); moving past the threshold starts a drag that re-docks or
 *  floats the panel on release. */
export function startHeaderDrag(
  id: string,
  e: ReactPointerEvent,
  container: HTMLElement | null,
) {
  if (e.button !== 0 || !container) return;
  if (onMac() && e.ctrlKey) return; // the right-click there: the header's menu
  if ((e.target as HTMLElement).closest("button")) return;
  e.preventDefault();
  bringToFront(id);
  const startX = e.clientX;
  const startY = e.clientY;
  const header = e.currentTarget as HTMLElement;
  // Header rect and the pointer grab offset are visual px under the <body>
  // UI-scale zoom; the float width/position they seed are layout px (CSS
  // width/left/top), so map both back through the zoom (see frame-point.ts).
  const z = getSettings().uiScale || 1;
  const hr = header.getBoundingClientRect();
  const width = hr.width / z;
  const ox = (startX - hr.left) / z;
  let active = false;

  const move = (ev: PointerEvent) => {
    if (!active && Math.hypot(ev.clientX - startX, ev.clientY - startY) < DRAG_THRESHOLD)
      return;
    active = true;
    useDockStore.setState({
      drag: { id, x: ev.clientX, y: ev.clientY },
      target: hitTest(container, ev.clientX, ev.clientY, id),
    });
  };
  const up = (ev: PointerEvent) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    if (!active) {
      clickHeader(id, ev);
      return;
    }
    const t = hitTest(container, ev.clientX, ev.clientY, id);
    useDockStore.setState({ drag: null, target: null });
    if (t.kind === "rail") dropToRail(id, t.railId, t.index);
    else if (t.kind === "newRail") dropToNewRail(id, t.side, t.index);
    else {
      const c = container.getBoundingClientRect();
      const p = frameLocalPoint(c, ev.clientX, ev.clientY);
      const w = Math.min(Math.max(width, MIN_FLOAT), MAX_FLOAT);
      const x = Math.min(Math.max(p.x - ox, 0), c.width / z - w);
      const y = Math.min(Math.max(p.y - 12, 0), c.height / z - 40);
      dropToFloat(id, x, y, w);
    }
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}

export const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

export function startResize(
  e: ReactPointerEvent,
  start: number,
  min: number,
  max: number,
  sign: 1 | -1,
  apply: (size: number) => void,
  axis: "x" | "y" = "x",
) {
  if (e.button !== 0) return;
  trackDrag(e, (dx, dy) => apply(clamp(start + sign * (axis === "x" ? dx : dy), min, max)));
}

type FloatAxes = "x" | "y" | "xy";

/** Sizes a floating window by px along its right edge ("x"), bottom edge ("y")
 *  or corner ("xy"), from the size it has now. It may grow to the workspace's
 *  far edges; one never resized by its bottom edge starts from the height it
 *  has. Null for a panel that isn't floating. */
function floatSizer(id: string, axes: FloatAxes, win: HTMLElement | null, container: HTMLElement | null) {
  const f = useDockStore.getState().floating[id];
  if (!f) return null;
  const z = getSettings().uiScale || 1;
  const startH = f.height ?? (win ? win.getBoundingClientRect().height / z : 0);
  // Unmeasured (no layout yet), nothing caps it.
  const room = container?.getBoundingClientRect();
  const span = (size: number | undefined, offset: number) =>
    size ? size / z - (f.centered ? 2 * Math.abs(offset) : offset) : Infinity;
  const maxW = Math.max(span(room?.width, f.x), MIN_FLOAT);
  const maxH = Math.max(span(room?.height, f.y), MIN_FLOAT_HEIGHT);
  return (dw: number, dh: number) =>
    setFloatSize(id, {
      ...(axes !== "y" ? { width: clamp(f.width + dw, MIN_FLOAT, maxW) } : {}),
      ...(axes !== "x" ? { height: clamp(startH + dh, MIN_FLOAT_HEIGHT, maxH) } : {}),
    });
}

const windowOf = (el: Element) => el.closest<HTMLElement>(".sl-floating-panel");

export function startFloatResize(id: string, e: ReactPointerEvent, axes: FloatAxes, container: HTMLElement | null) {
  const f = useDockStore.getState().floating[id];
  if (e.button !== 0 || !f) return;
  const size = floatSizer(id, axes, windowOf(e.currentTarget), container);
  // A centred window grows both ways from its centre, so it grows by twice the
  // pointer's travel to keep the grabbed edge under it. One placed grows away
  // from its top-left corner.
  const grow = f.centered ? 2 : 1;
  trackDrag(e, (dx, dy) => size?.(grow * dx, grow * dy));
}

/** The same from the keyboard: `by` px larger along one edge. */
export function stepFloatSize(id: string, edge: Element, axis: "x" | "y", by: number, container: HTMLElement | null) {
  floatSizer(id, axis, windowOf(edge), container)?.(by, by);
}

/** Follows a press to its release, handing `apply` the pointer's offset from
 *  the press in layout px. */
function trackDrag(e: ReactPointerEvent, apply: (dx: number, dy: number) => void) {
  e.preventDefault();
  const { clientX: startX, clientY: startY, pointerId } = e;
  // Pointer delta is visual px under the <body> UI-scale zoom; the size it
  // drives is layout px, so map it back through the zoom to track 1:1.
  const z = getSettings().uiScale || 1;
  // Each write re-lays-out the canvas and queues a save, so a drag applies once
  // per frame with the latest offset and settles exactly where the pointer ended.
  let pending: { dx: number; dy: number } | null = null;
  let frame = 0;
  const flush = () => {
    cancelAnimationFrame(frame);
    if (pending === null) return;
    const { dx, dy } = pending;
    pending = null;
    apply(dx, dy);
  };
  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    const first = pending === null;
    pending = { dx: (ev.clientX - startX) / z, dy: (ev.clientY - startY) / z };
    if (first) frame = requestAnimationFrame(flush);
  };
  const end = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    flush();
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
    window.removeEventListener("lostpointercapture", end);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
  window.addEventListener("lostpointercapture", end);
}
