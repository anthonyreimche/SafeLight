// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Whole steps from a run of wheel events (api.develop.createWheelSteps): a
// mouse notch is a step however the display scale sizes it, and a touchpad's
// small deltas add up to one.

import { describe, expect, it } from "vitest";
import { createWheelSteps } from "./wheel-steps";

const event = (deltaY: number, deltaMode = 0, deltaX = 0) => ({ deltaX, deltaY, deltaMode });
const run = (deltas: number[], deltaMode = 0) => {
  const wheel = createWheelSteps();
  return deltas.map((d) => wheel.push(event(d, deltaMode)));
};

describe("createWheelSteps", () => {
  it("steps once for a 100 px notch, up positive and down negative", () => {
    expect(run([-100])).toEqual([1]);
    expect(run([100])).toEqual([-1]);
    expect(run([-100, -100, 100])).toEqual([1, 1, -1]);
  });

  it("takes a lone event of 33 px or more for a notch, however a display scale shrinks it", () => {
    expect(run([-67])).toEqual([1]);
    expect(run([-50])).toEqual([1]);
    expect(run([-33])).toEqual([1]);
    expect(run([-32])).toEqual([0]);
  });

  it("steps by a notch's size in units, rounded, at least one", () => {
    expect(run([-200])).toEqual([2]);
    expect(run([-149, -150])).toEqual([1, 2]);
    expect(run([-130, 240])).toEqual([1, -2]);
  });

  it("holds small deltas until they make a unit: five of -20 are one step", () => {
    expect(run([-20, -20, -20, -20, -20])).toEqual([0, 0, 0, 0, 1]);
  });

  it("starts small deltas from zero after a notch, and a notch clears what they held", () => {
    expect(run([-150, -20, -20, -20, -20])).toEqual([2, 0, 0, 0, 0]);
    expect(run([-20, -20, -100, -20, -20, -20, -20])).toEqual([0, 0, 1, 0, 0, 0, 0]);
  });

  it("drops the remainder when the direction changes", () => {
    expect(run([-30, -30, 30, 30, 30, 30])).toEqual([0, 0, 0, 0, 0, -1]);
  });

  it("counts a line as 16 px and a page as 120", () => {
    expect(run([-1, -1, -1, -1, -1, -1, -1], 1)).toEqual([0, 0, 0, 0, 0, 0, 1]);
    expect(run([-3], 1)).toEqual([1]);
    expect(run([-1, -1], 2)).toEqual([1, 1]);
  });

  it("reads a horizontal wheel, as Shift makes a vertical one on some systems", () => {
    const wheel = createWheelSteps();
    expect(wheel.push(event(0, 0, -100))).toBe(1);
    expect(wheel.push(event(0, 0, 100))).toBe(-1);
    expect(wheel.push(event(0))).toBe(0);
  });

  it("forgets what it held on reset", () => {
    const wheel = createWheelSteps();
    expect([wheel.push(event(-30)), wheel.push(event(-30))]).toEqual([0, 0]);
    wheel.reset();
    expect([wheel.push(event(-30)), wheel.push(event(-30))]).toEqual([0, 0]);
  });

  it("keeps each run's remainder to itself", () => {
    const a = createWheelSteps();
    const b = createWheelSteps();
    expect([a.push(event(-30)), a.push(event(-30)), a.push(event(-30))]).toEqual([0, 0, 0]);
    expect(b.push(event(-20))).toBe(0);
    expect(a.push(event(-10))).toBe(1);
  });
});
