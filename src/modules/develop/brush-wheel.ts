// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { matchesAction } from "@/state/keybindings-store";
import { canvasToolAction, canvasToolWants } from "./canvas-tool";

/** The rebindable wheel gesture (Shift+Wheel) that resizes the held brush. */
export const BRUSH_WHEEL_ACTION = "brush.wheelSize";

// A mouse notch is 100 px in Chromium on Windows and about 53 on Linux; a
// trackpad sends a stream of small deltas. One at least this big is a notch.
const NOTCH_MIN = 40;
// A trackpad's deltas add up to a notch at this.
const NOTCH = 100;

/** A wheel listener for the photo: the brush gesture grows the held tool's
 *  brush a step (brush.larger) per notch rolled up and shrinks it a step per
 *  notch down, ahead of the wheel zoom. Any other roll, or one with no brush
 *  held, is left alone. */
export function brushWheel(): (e: WheelEvent) => void {
  let acc = 0;
  return (e) => {
    if (!matchesAction(e, BRUSH_WHEEL_ACTION) || !canvasToolWants("brush.larger")) return;
    e.preventDefault();
    e.stopPropagation();
    // Shift turns the wheel sideways on Windows.
    let d = e.deltaY !== 0 ? e.deltaY : e.deltaX;
    if (e.deltaMode !== 0 || Math.abs(d) >= NOTCH_MIN) {
      acc = 0;
    } else {
      acc += d;
      if (Math.abs(acc) < NOTCH) return;
      d = acc;
      acc = 0;
    }
    if (d !== 0) canvasToolAction(d < 0 ? "brush.larger" : "brush.smaller");
  };
}
