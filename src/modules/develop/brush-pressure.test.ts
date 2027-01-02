// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What a pen's pressure does to the official brush (api.develop.brush): which
// settings it changes, as Preferences ▸ Interface says, and the dabs a move of
// the pointer lays, evenly spaced however small a light press makes them.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { BrushDab } from "@/catalog/types";
import { DEFAULT_SETTINGS, useSettings } from "@/state/settings-store";
import { shouldStamp } from "./brush";
import { strokeDabs, withPressure } from "./brush-pressure";

const pen = (pressure: number) => ({ pointerType: "pen", pressure });
const mouse = { pointerType: "mouse", pressure: 0.5 };
const touch = { pointerType: "touch", pressure: 0.5 };
const brush = { size: 0.08, feather: 0.5, opacity: 0.8, flow: 0.6 };
const use = (opacity: boolean, flow: boolean, size: boolean) =>
  useSettings.setState({ penPressureOpacity: opacity, penPressureFlow: flow, penPressureSize: size });

beforeEach(() => useSettings.setState(DEFAULT_SETTINGS));
afterEach(() => useSettings.setState(DEFAULT_SETTINGS));

describe("the brush under a pen", () => {
  it("is as opaque as the pen is pressed, and otherwise as set, until told otherwise", () => {
    expect(withPressure(brush, pen(0.5))).toEqual({ ...brush, opacity: 0.4 });
    expect(withPressure(brush, pen(1))).toEqual(brush);
  });

  it("changes each setting the preferences say", () => {
    use(false, true, false);
    expect(withPressure(brush, pen(0.5))).toEqual({ ...brush, flow: 0.3 });
    use(false, false, true);
    expect(withPressure(brush, pen(0.5))).toEqual({ ...brush, size: 0.04 });
    use(true, true, true);
    expect(withPressure(brush, pen(0.5))).toEqual({ size: 0.04, feather: 0.5, opacity: 0.4, flow: 0.3 });
  });

  it("never shrinks below a tenth of its size, so the lightest touch still marks", () => {
    use(false, false, true);
    expect(withPressure(brush, pen(0.01)).size).toBeCloseTo(0.008, 9);
  });

  it("stays as set for a mouse, for a finger, and with pressure turned off", () => {
    use(true, true, true);
    expect(withPressure(brush, mouse)).toEqual(brush);
    expect(withPressure(brush, touch)).toEqual(brush);
    use(false, false, false);
    expect(withPressure(brush, pen(0.3))).toEqual(brush);
  });

  it("only touches the settings the tool has", () => {
    use(true, true, true);
    expect(withPressure({ size: 0.08 }, pen(0.5))).toEqual({ size: 0.04 });
  });

  it("holds a driver's pressure to 0 to 1", () => {
    expect(withPressure(brush, pen(1.2))).toEqual(brush);
    expect(withPressure(brush, pen(Number.NaN))).toEqual(brush);
  });
});

describe("the dabs a move lays", () => {
  const at = (x: number, over: Partial<BrushDab> = {}): BrushDab => ({
    x,
    y: 0.5,
    radius: 0.08,
    erase: false,
    feather: 0.5,
    opacity: 1,
    flow: 1,
    ...over,
  });
  const gaps = (from: BrushDab, dabs: BrushDab[], aspect: number) =>
    dabs.map((d, i) => Math.hypot((d.x - (dabs[i - 1] ?? from).x) * aspect, d.y - (dabs[i - 1] ?? from).y));

  it("are Masking's for a mouse: one where the pointer is, once it is a spacing away", () => {
    for (const to of [0.505, 0.51, 0.52, 0.9]) {
      const stamps = shouldStamp(at(0.5), at(to), 0.08, 1.5);
      expect(strokeDabs(mouse, at(0.5), at(to), 1.5)).toEqual(stamps ? [at(to)] : []);
    }
  });

  it("are a mouse's for a pen with pressure turned off", () => {
    use(false, false, false);
    expect(strokeDabs(pen(0.3), at(0.5), at(0.9), 1.5)).toEqual([at(0.9)]);
  });

  it("are evenly spaced for a pen, however far it moved", () => {
    const dabs = strokeDabs(pen(1), at(0.1), at(0.9), 1.5);
    expect(dabs.length).toBe(60);
    for (const gap of gaps(at(0.1), dabs, 1.5)) expect(gap).toBeCloseTo(0.02, 9);
  });

  it("run from the last press to this one without a jump", () => {
    const dabs = strokeDabs(pen(0.9), at(0.1, { opacity: 0.1, flow: 0.2 }), at(0.9, { opacity: 0.9, flow: 0.8 }), 1.5);
    const opacities = dabs.map((d) => d.opacity ?? 1);
    const steps = opacities.map((o, i) => o - (opacities[i - 1] ?? 0.1));
    expect(Math.min(...steps)).toBeGreaterThan(0);
    expect(Math.max(...steps)).toBeLessThan(0.02);
    expect(opacities.at(-1)).toBeCloseTo(0.9, 1);
    expect(dabs.at(-1)?.flow).toBeCloseTo(0.8, 1);
  });

  it("close up as the brush shrinks, so a light stroke has no holes", () => {
    use(false, false, true);
    const from = at(0.3);
    const dabs = strokeDabs(pen(0.1), from, at(0.5, { radius: 0.008 }), 1.5);
    // A dab's radius is kept to five places.
    gaps(from, dabs, 1.5).forEach((gap, i) => expect(gap).toBeLessThanOrEqual(((dabs[i - 1] ?? from).radius + 5e-6) * 0.25 + 1e-9));
    expect(dabs.every((d, i) => d.radius <= (dabs[i - 1] ?? from).radius)).toBe(true);
  });

  it("carry on from the last one laid, so many small moves make the stroke one long one does", () => {
    const whole = strokeDabs(pen(1), at(0.1), at(0.5), 1.5);
    let last = at(0.1);
    const parts: BrushDab[] = [];
    for (let i = 1; i <= 97; i++) {
      const laid = strokeDabs(pen(1), last, at(0.1 + (0.4 * i) / 97), 1.5);
      parts.push(...laid);
      last = laid.at(-1) ?? last;
    }
    expect(parts.length).toBe(whole.length);
    parts.forEach((d, i) => expect(d.x).toBeCloseTo(whole[i].x, 9));
  });

  it("take in a press that grows while the pen stays put, a few at most", () => {
    expect(strokeDabs(pen(0.4), at(0.5, { opacity: 0.1 }), at(0.5, { opacity: 0.4 }), 1.5)).toEqual([at(0.5, { opacity: 0.4 })]);
    expect(strokeDabs(pen(0.4), at(0.5, { opacity: 0.4 }), at(0.5, { opacity: 0.1 }), 1.5)).toEqual([]);
    let last = at(0.5, { opacity: 0 });
    let laid = 0;
    for (let i = 1; i <= 1000; i++) {
      const dabs = strokeDabs(pen(i / 1000), last, at(0.5, { opacity: i / 1000 }), 1.5);
      laid += dabs.length;
      last = dabs.at(-1) ?? last;
    }
    expect(laid).toBeLessThanOrEqual(20);
    expect(last.opacity).toBeGreaterThan(0.94);
  });

  it("keep a tip's own spacing and a painter's own fields, and leave the stroke's start behind", () => {
    const last = { ...at(0.1), strokeStart: true, tip: "tb.fog", color: [1, 0, 0] };
    const dabs = strokeDabs(pen(1), last, { ...at(0.9), color: [0, 1, 0] }, 1.5, 1);
    expect(dabs.length).toBe(15);
    for (const d of dabs) {
      expect(d).not.toHaveProperty("strokeStart");
      expect(d).not.toHaveProperty("tip");
      expect(d.color).toEqual([0, 1, 0]);
    }
  });

  it("give a dab no opacity or flow its tool doesn't set", () => {
    const bare: BrushDab = { x: 0.1, y: 0.5, radius: 0.08, erase: false, feather: 0.5 };
    for (const d of strokeDabs(pen(1), bare, { ...bare, x: 0.5 }, 1.5)) expect(Object.keys(d).sort()).toEqual(Object.keys(bare).sort());
  });

  it("stay within reason for a tiny brush flung across the photo, and for one with no size", () => {
    expect(strokeDabs(pen(0.1), at(0, { radius: 0.0005 }), at(1, { radius: 0.0005 }), 1.5).length).toBeLessThanOrEqual(256);
    expect(strokeDabs(pen(0.1), at(0.5, { radius: 0 }), at(0.5, { radius: 0 }), 1.5)).toEqual([]);
  });
});
