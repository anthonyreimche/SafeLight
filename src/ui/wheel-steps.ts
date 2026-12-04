// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Whole steps from wheel events (api.develop.createWheelSteps), for a control
// that moves a value by a step a notch: a mouse notch is one step whatever the
// display scale makes of its delta, and a touchpad's small deltas add up to a
// step rather than each making one.

/** Lines and pages in pixels, as the canvas's wheel zoom counts them. */
const LINE_PX = 16;
const PAGE_PX = 120;
/** A mouse notch is nominally 100 px: one step. */
const STEP_PX = 100;
/** Notch sizes shrink with the display scale and touchpads send small deltas:
 *  an event of this many px or more is a notch, anything smaller adds up. */
const NOTCH_MIN_PX = 33;

export type WheelDelta = Pick<WheelEvent, "deltaX" | "deltaY" | "deltaMode">;

export interface WheelSteps {
  /** The whole steps this event completes: positive for a scroll up (or
   *  left), negative down, 0 while small deltas haven't made a step yet. */
  push(e: WheelDelta): number;
  /** Forget what small deltas have added up, such as when the pointer leaves
   *  the control. */
  reset(): void;
}

/** A wheel event's scroll in px, positive up. Shift turns a vertical wheel
 *  horizontal on some systems, so deltaX stands in for a missing deltaY. */
function wheelPixels(e: WheelDelta): number {
  const d = e.deltaY !== 0 ? e.deltaY : e.deltaX;
  const px = e.deltaMode === 1 ? d * LINE_PX : e.deltaMode === 2 ? d * PAGE_PX : d;
  return px === 0 ? 0 : -px;
}

export function createWheelSteps(): WheelSteps {
  let pending = 0;
  return {
    push(e) {
      const px = wheelPixels(e);
      if (Math.abs(px) >= NOTCH_MIN_PX) {
        pending = 0;
        return Math.sign(px) * Math.max(1, Math.round(Math.abs(px) / STEP_PX));
      }
      // A change of direction drops the remainder, so its first tick isn't
      // spent cancelling it.
      if ((px > 0 && pending < 0) || (px < 0 && pending > 0)) pending = 0;
      pending += px;
      const steps = Math.trunc(pending / STEP_PX) || 0;
      pending -= steps * STEP_PX;
      return steps;
    },
    reset() {
      pending = 0;
    },
  };
}
