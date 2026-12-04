// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { guardCallback } from "@/extensions/guard";
import { setCanvasTool, useCanvasToolStore, type CanvasTool } from "./canvas-tool";
import type { FrameUv } from "./pick-drag";

// An extension's area pick: one rectangle dragged on the frame, or a click,
// handed over in frame UV (pick-drag.ts), as Spot metering and a film base pick
// take it. It holds the canvas tool while it waits, with core's surface as the
// overlay (AreaPickOverlay.tsx), so it takes turns with every other on-image
// tool; each pick ends in exactly one of onPick or onCancel unless its owner
// lets it go. Ephemeral, never persisted.

/** A rectangle 0 to 1 across the frame the canvas holds (as FrameUv), with
 *  x0 ≤ x1 and y0 ≤ y1. Needs Safelight 3.2.9. */
export interface FrameUvRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** What api.develop.setAreaPick waits with. Needs Safelight 3.2.9. */
export interface AreaPick {
  /** What was picked: the rectangle dragged, or the point of a click (a press
   *  that moved less than 4 px). */
  onPick(area: FrameUvRect | FrameUv): void;
  /** The pick ended without one: Escape, or another tool or area pick, your
   *  own included, took the canvas. */
  onCancel?(): void;
}

interface Waiting {
  owner: string;
  tool: CanvasTool;
  pick(area: FrameUvRect | FrameUv): void;
  cancel(): void;
}

let waiting: Waiting | null = null;
let watching = false;

/** The canvas tool moved off the waiting pick's: whatever took it cancels it. */
function watchCanvasTool(): void {
  if (watching) return;
  watching = true;
  useCanvasToolStore.subscribe(({ held }) => {
    if (!waiting || held?.tool === waiting.tool) return;
    const gone = waiting;
    waiting = null;
    gone.cancel();
  });
}

/** Hand the canvas to `owner`'s pick through `tool`, cancelling the one
 *  waiting. */
export function armAreaPick(owner: string, tool: CanvasTool, pick: AreaPick): void {
  watchCanvasTool();
  const before = waiting;
  const onCancel = pick.onCancel;
  waiting = {
    owner,
    tool,
    pick: guardCallback(owner, "area pick", pick.onPick, undefined, pick),
    cancel: onCancel ? guardCallback(owner, "area pick cancel", onCancel, undefined, pick) : () => {},
  };
  setCanvasTool(owner, tool);
  before?.cancel();
}

/** Drop `owner`'s waiting pick without a word; a pick another extension holds
 *  stays, and so does a canvas tool of the owner's own. */
export function dropAreaPick(owner: string): void {
  if (waiting?.owner !== owner) return;
  waiting = null;
  setCanvasTool(owner, null);
}

/** The pick through `tool` answered: it lets the canvas go first, so the
 *  extension may arm the next one from `onPick`. */
export function finishAreaPick(tool: CanvasTool, area: FrameUvRect | FrameUv): void {
  if (waiting?.tool !== tool) return;
  const done = waiting;
  waiting = null;
  setCanvasTool(done.owner, null);
  done.pick(area);
}
