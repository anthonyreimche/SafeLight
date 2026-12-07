// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The official brush every painting tool shares (api.develop.brush): its
// defaults, and what each rebindable brush shortcut does to it.

import { describe, expect, it, vi } from "vitest";
import type { BrushDab } from "@/catalog/types";
import { BRUSH_ACTIONS, BRUSH_DEFAULTS, lineDabs, shouldStamp, stepBrush, tipDabs, tipSpacing } from "./brush";
import paintLayersStrokes from "./brush-tip-dabs.fixture.json";
import { KEY_ACTIONS } from "@/state/keybindings-store";

describe("the official brush", () => {
  it("starts as Masking's brush always has", () => {
    expect(BRUSH_DEFAULTS).toEqual({ size: 0.08, feather: 0.5, opacity: 1, flow: 1 });
  });

  it("answers every brush shortcut there is, and no other", () => {
    // The wheel gesture (brush.wheelSize) rolls into brush.larger and brush.smaller.
    const bound = KEY_ACTIONS.filter((b) => b.kind !== "wheel").map((b) => b.id).filter((id) => id.startsWith("brush."));
    expect([...BRUSH_ACTIONS].sort()).toEqual([...bound].sort());
  });

  it("steps size by 1 %, feather by 5 % and opacity and flow by 10 %", () => {
    const brush = { size: 0.08, feather: 0.5, opacity: 0.5, flow: 0.5 };
    expect(stepBrush("brush.larger", brush)).toEqual({ key: "size", value: 0.09 });
    expect(stepBrush("brush.smaller", brush)).toEqual({ key: "size", value: 0.07 });
    expect(stepBrush("brush.featherUp", brush)).toEqual({ key: "feather", value: 0.55 });
    expect(stepBrush("brush.featherDown", brush)).toEqual({ key: "feather", value: 0.45 });
    expect(stepBrush("brush.opacityUp", brush)).toEqual({ key: "opacity", value: 0.6 });
    expect(stepBrush("brush.opacityDown", brush)).toEqual({ key: "opacity", value: 0.4 });
    expect(stepBrush("brush.flowUp", brush)).toEqual({ key: "flow", value: 0.6 });
    expect(stepBrush("brush.flowDown", brush)).toEqual({ key: "flow", value: 0.4 });
  });

  it("holds each setting to its range", () => {
    expect(stepBrush("brush.larger", { size: 0.5 })).toEqual({ key: "size", value: 0.5 });
    expect(stepBrush("brush.smaller", { size: 0.01 })).toEqual({ key: "size", value: 0.01 });
    expect(stepBrush("brush.featherDown", { feather: 0 })).toEqual({ key: "feather", value: 0 });
    expect(stepBrush("brush.featherUp", { feather: 1 })).toEqual({ key: "feather", value: 1 });
    expect(stepBrush("brush.opacityDown", { opacity: 0.05 })).toEqual({ key: "opacity", value: 0.01 });
    expect(stepBrush("brush.flowUp", { flow: 0.95 })).toEqual({ key: "flow", value: 1 });
  });

  it("never moves a setting the wrong way, even from outside its range", () => {
    expect(stepBrush("brush.smaller", { size: 0.004 })).toEqual({ key: "size", value: 0.004 });
    expect(stepBrush("brush.larger", { size: 0.6 })).toEqual({ key: "size", value: 0.6 });
  });

  it("holds a setting to the tool's own range when it gives one", () => {
    const eye = { size: 0.004 };
    const range = { size: { min: 0.002, max: 0.1 } };
    expect(stepBrush("brush.smaller", eye, range)).toEqual({ key: "size", value: 0.002 });
    expect(stepBrush("brush.larger", eye, range)).toEqual({ key: "size", value: 0.014 });
    expect(stepBrush("brush.larger", { size: 0.095 }, range)).toEqual({ key: "size", value: 0.1 });
    expect(stepBrush("brush.featherUp", { feather: 0.98 }, range)).toEqual({ key: "feather", value: 1 });
  });

  it("leaves a setting the tool doesn't have, and any other action, to the next handler", () => {
    expect(stepBrush("brush.flowUp", { size: 0.08, feather: 0.5 })).toBeNull();
    expect(stepBrush("mask.delete", BRUSH_DEFAULTS)).toBeNull();
    expect(stepBrush("develop.undo", BRUSH_DEFAULTS)).toBeNull();
  });
});

// Masking's stroke maths as it lays dabs today: a stamp once the pointer is a
// quarter radius from the last, measured with x scaled by the photo's aspect,
// and a Shift+click line in as many equal steps as that spacing needs, past
// its start. The shared helpers must lay exactly these dabs.
function maskingStamps(last: { x: number; y: number }, cur: { x: number; y: number }, size: number, aspect: number): boolean {
  return Math.hypot((cur.x - last.x) * aspect, cur.y - last.y) >= size * 0.25;
}
function maskingLine(a: { x: number; y: number }, down: { x: number; y: number }, size: number, aspect: number) {
  const dist = Math.hypot((down.x - a.x) * aspect, down.y - a.y);
  const steps = Math.max(1, Math.ceil(dist / (size * 0.25)));
  const out: { x: number; y: number; strokeStart: boolean }[] = [];
  for (let i = 1; i <= steps; i++) {
    const f = i / steps;
    out.push({ x: a.x + (down.x - a.x) * f, y: a.y + (down.y - a.y) * f, strokeStart: i === 1 });
  }
  return out;
}

// A fixed sequence, so a failure names the same case every run.
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

describe("the official brush's strokes", () => {
  const style = { radius: 0.08, erase: false, feather: 0.5, opacity: 0.7, flow: 0.4 };

  it("stamps once the pointer is a quarter radius away, on screen", () => {
    expect(shouldStamp({ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.519 }, 0.08, 1.5)).toBe(false);
    expect(shouldStamp({ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.52 }, 0.08, 1.5)).toBe(true);
    expect(shouldStamp({ x: 0.5, y: 0.5 }, { x: 0.5 + 0.021 / 1.5, y: 0.5 }, 0.08, 1.5)).toBe(true);
    expect(shouldStamp({ x: 0.5, y: 0.5 }, { x: 0.519, y: 0.5 }, 0.08, 0.5)).toBe(false);
  });

  it("stamps the first dab of a stroke, which has no last", () => {
    expect(shouldStamp(null, { x: 0.5, y: 0.5 }, 0.08, 1)).toBe(true);
  });

  it("stamps where Masking stamps, to the last bit", () => {
    const r = seeded(7);
    for (let i = 0; i < 2000; i++) {
      const last = { x: r(), y: r() };
      const cur = { x: last.x + (r() - 0.5) * 0.05, y: last.y + (r() - 0.5) * 0.05 };
      const size = 0.01 + r() * 0.49;
      const aspect = 0.25 + r() * 3;
      expect(shouldStamp(last, cur, size, aspect)).toBe(maskingStamps(last, cur, size, aspect));
    }
  });

  it("takes a spacing of its own, as a share of the radius", () => {
    expect(shouldStamp({ x: 0, y: 0 }, { x: 0, y: 0.05 }, 0.1, 1, 0.5)).toBe(true);
    expect(shouldStamp({ x: 0, y: 0 }, { x: 0, y: 0.049 }, 0.1, 1, 0.5)).toBe(false);
  });

  it("lays a line past its start, the first dab starting the stroke", () => {
    const dabs = lineDabs({ x: 0, y: 0 }, { x: 0, y: 0.04 }, style, 1);
    expect(dabs).toEqual([
      { ...style, x: 0, y: 0.02, strokeStart: true },
      { ...style, x: 0, y: 0.04 },
    ]);
    expect("strokeStart" in dabs[1]).toBe(false);
  });

  it("lays one dab where the line is shorter than the spacing", () => {
    expect(lineDabs({ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 }, style, 1)).toEqual([{ ...style, x: 0.5, y: 0.5, strokeStart: true }]);
  });

  it("lays the dabs Masking lays, to the last bit", () => {
    const r = seeded(11);
    for (let i = 0; i < 300; i++) {
      const a = { x: r(), y: r() };
      const down = { x: r(), y: r() };
      const radius = 0.01 + r() * 0.49;
      const aspect = 0.25 + r() * 3;
      const got = lineDabs(a, down, { ...style, radius }, aspect);
      const want = maskingLine(a, down, radius, aspect);
      expect(got.map((d) => ({ x: d.x, y: d.y, strokeStart: d.strokeStart === true }))).toEqual(want);
    }
  });

  it("carries a painter's own fields onto every dab", () => {
    const dabs = lineDabs({ x: 0, y: 0 }, { x: 0, y: 0.04 }, { ...style, color: [1, 0.5, 0] as [number, number, number] }, 1);
    expect(dabs.map((d) => d.color)).toEqual([
      [1, 0.5, 0],
      [1, 0.5, 0],
    ]);
  });

  it("names a tip on the first dab only, which the stroke's others inherit", () => {
    const dabs = lineDabs({ x: 0, y: 0 }, { x: 0, y: 0.06 }, { ...style, tip: "acme.cloud" }, 1);
    expect(dabs.map((d) => d.tip)).toEqual(["acme.cloud", undefined, undefined]);
    expect("tip" in dabs[1]).toBe(false);
  });

  it("spaces a line by its own spacing when given one", () => {
    expect(lineDabs({ x: 0, y: 0 }, { x: 0, y: 0.1 }, { ...style, radius: 0.1 }, 1, 0.5)).toHaveLength(2);
  });

  it("lays one dab on the end where the radius or spacing gives no step", () => {
    for (const [radius, spacing] of [[0, 0.25], [Number.NaN, 0.25], [0.1, 0], [0.1, Number.NaN]]) {
      expect(lineDabs({ x: 0, y: 0 }, { x: 0, y: 0.1 }, { ...style, radius }, 1, spacing)).toEqual([
        { ...style, radius, x: 0, y: 0.1, strokeStart: true },
      ]);
    }
  });
});

describe("a brush tip's dabs", () => {
  const TIP = { spacing: 0.5, scatter: 0, count: 1, sizeJitter: 0, angleJitter: 0, flowJitter: 0, angle: 0, followStroke: false };
  const tipped = (over: Partial<typeof TIP> = {}) => ({ ...TIP, ...over });
  const dab = { x: 0.5, y: 0.5, radius: 0.08, erase: false, feather: 0.5, opacity: 0.7, flow: 0.4, color: [1, 0, 0] as [number, number, number] };
  const at = (x: number, y: number, over: Partial<BrushDab> = {}) => ({ ...dab, x, y, ...over });
  const across = { x: 1, y: 0 };
  const sequence = (...values: number[]) => {
    let i = 0;
    return () => values[i++ % values.length];
  };
  const centre = () => 0.5;

  it("leaves the round brush's dab as it is, drawing no random numbers", () => {
    const first = at(0.5, 0.5, { strokeStart: true });
    const dabs = tipDabs(first, undefined, across, 1, () => {
      throw new Error("the round brush must not draw random numbers");
    });
    expect(dabs).toEqual([first]);
    expect("angle" in dabs[0]).toBe(false);
  });

  it("spaces a tip by its spacing, a share of the diameter, as a share of the radius", () => {
    expect(tipSpacing(tipped({ spacing: 0.5 }))).toBeCloseTo(1, 9);
    expect(tipSpacing(tipped({ spacing: 2.5 }))).toBeCloseTo(5, 9);
  });

  it("leaves the round brush, and a tip without a spacing, on the official spacing", () => {
    expect(tipSpacing(undefined)).toBeUndefined();
    expect(tipSpacing({ scatter: 1 })).toBeUndefined();
  });

  it("keeps the first dab's tip and stroke start on the first of its dabs only, and angles every dab", () => {
    const first = tipDabs(at(0.5, 0.5, { strokeStart: true, tip: "tb.fog" }), tipped({ count: 3 }), across, 1, centre);
    expect(first).toHaveLength(3);
    expect(first[0]).toMatchObject({ tip: "tb.fog", strokeStart: true, angle: 0 });
    for (const d of first.slice(1)) {
      expect("tip" in d).toBe(false);
      expect("strokeStart" in d).toBe(false);
      expect(d.angle).toBe(0);
    }
    const later = tipDabs(at(0.5, 0.5), tipped(), across, 1, centre);
    expect("tip" in later[0]).toBe(false);
    expect("strokeStart" in later[0]).toBe(false);
    expect(later[0].angle).toBe(0);
  });

  it("scatters across the stroke by scatter x diameter, converted back to UV", () => {
    const tip = tipped({ scatter: 0.5 });
    // r = 1 -> +1 of the half-width: 0.5 * 0.16 = 0.08 to the stroke's left.
    const right = tipDabs(at(0.5, 0.5), tip, across, 2, () => 1);
    expect(right[0].x).toBeCloseTo(0.5, 9);
    expect(right[0].y).toBeCloseTo(0.58, 9);
    const left = tipDabs(at(0.5, 0.5), tip, across, 2, () => 0);
    expect(left[0].y).toBeCloseTo(0.42, 9);
    // A vertical stroke scatters sideways, where x is divided by the aspect.
    const side = tipDabs(at(0.5, 0.5), tip, { x: 0, y: 1 }, 2, () => 1);
    expect(Math.abs(side[0].x - 0.5)).toBeCloseTo(0.04, 9);
    expect(side[0].y).toBeCloseTo(0.5, 9);
  });

  it("shrinks the radius by the size jitter, never below 2% of the brush", () => {
    const some = tipDabs(at(0, 0), tipped({ sizeJitter: 0.5 }), across, 1, centre);
    expect(some[0].radius).toBeCloseTo(0.08 * 0.75, 9);
    const most = tipDabs(at(0, 0), tipped({ sizeJitter: 1 }), across, 1, () => 1);
    expect(most[0].radius).toBeCloseTo(0.08 * 0.02, 9);
  });

  it("turns by the tip's angle, the stroke's direction and the jitter", () => {
    expect(tipDabs(at(0, 0), tipped({ angle: 0.3 }), across, 1, centre)[0].angle).toBeCloseTo(0.3, 9);
    const follow = tipDabs(at(0, 0), tipped({ angle: 0.3, followStroke: true }), { x: 0, y: 1 }, 1, centre);
    expect(follow[0].angle).toBeCloseTo(0.3 + Math.PI / 2, 9);
    // The direction is measured on screen: 0.5 across and 1 down at aspect 2 is 45 degrees.
    const diagonal = tipDabs(at(0, 0), tipped({ followStroke: true }), { x: 0.5, y: 1 }, 2, centre);
    expect(diagonal[0].angle).toBeCloseTo(Math.PI / 4, 9);
    const jitter = tipDabs(at(0, 0), tipped({ angleJitter: 1 }), across, 1, sequence(0.5, 0.5, 1, 0.5));
    expect(jitter[0].angle).toBeCloseTo(Math.PI, 9);
  });

  it("heads along x where the stroke hasn't moved yet", () => {
    const still = tipDabs(at(0.5, 0.5), tipped({ scatter: 0.5, followStroke: true }), { x: 0, y: 0 }, 1, () => 1);
    expect(still[0]).toMatchObject({ x: 0.5, angle: 0 });
    expect(still[0].y).toBeCloseTo(0.58, 9);
  });

  it("thins the flow by the flow jitter, from full where the dab has none", () => {
    expect(tipDabs(at(0, 0), tipped({ flowJitter: 0.5 }), across, 1, () => 1)[0].flow).toBeCloseTo(0.4 * 0.5, 9);
    const { flow: _, ...full } = dab;
    expect(tipDabs({ ...full, x: 0, y: 0 }, tipped({ flowJitter: 0.5 }), across, 1, () => 1)[0].flow).toBeCloseTo(0.5, 9);
  });

  it("keeps the rest of the dab, a painter's own fields too", () => {
    const dabs = tipDabs(at(0, 0, { erase: true, strokeStart: true }), tipped(), across, 1, centre);
    expect(dabs[0]).toMatchObject({ opacity: 0.7, color: [1, 0, 0], erase: true, feather: 0.5 });
  });

  it("lays one dab at the spot, unturned, for a tip that gives no settings", () => {
    expect(tipDabs(at(0.3, 0.6), {}, across, 1.5, centre)).toEqual([at(0.3, 0.6, { angle: 0 })]);
  });

  it("lays a whole count of 1 to 16 dabs", () => {
    expect(tipDabs(at(0, 0), tipped({ count: 2.6 }), across, 1, centre)).toHaveLength(3);
    expect(tipDabs(at(0, 0), tipped({ count: 40 }), across, 1, centre)).toHaveLength(16);
    expect(tipDabs(at(0, 0), tipped({ count: 0 }), across, 1, centre)).toHaveLength(1);
    expect(tipDabs(at(0, 0), tipped({ count: Number.NaN }), across, 1, centre)).toHaveLength(1);
  });

  it("draws four random numbers a dab in a fixed order, so a seeded source repeats the stroke", () => {
    const random = vi.fn(seeded(3));
    tipDabs(at(0, 0), tipped({ count: 3 }), across, 1, random);
    expect(random).toHaveBeenCalledTimes(12);
    const run = () =>
      tipDabs(at(0.3, 0.3), tipped({ count: 4, scatter: 1, sizeJitter: 1, angleJitter: 1, flowJitter: 1 }), across, 1, seeded(9));
    expect(run()).toEqual(run());
  });

  it("lays a Shift+click line's dabs with lineDabs, the tip named once", () => {
    const tip = tipped({ count: 2, spacing: 0.25 });
    const from = { x: 0.1, y: 0.5 };
    const to = { x: 0.3, y: 0.5 };
    const style = { radius: 0.08, erase: false, feather: 0.5, opacity: 0.7, flow: 0.4, tip: "tb.fog" };
    const steps = lineDabs(from, to, style, 1, tipSpacing(tip));
    const dabs = steps.flatMap((d) => tipDabs(d, tip, { x: to.x - from.x, y: to.y - from.y }, 1, centre));
    expect(dabs).toHaveLength(steps.length * 2);
    expect(dabs[0]).toMatchObject({ tip: "tb.fog", strokeStart: true });
    expect(dabs.filter((d) => d.strokeStart)).toHaveLength(1);
    expect(dabs.filter((d) => d.tip)).toHaveLength(1);
    expect(dabs[dabs.length - 1].x).toBeCloseTo(0.3, 9);
  });

  // Paint Layers 1.2's strokes, laid by its own tip maths before it moved onto
  // this one: the same settings and random source lay the same dabs, so a
  // stroke painted now matches one painted then.
  it("lays the dabs Paint Layers 1.2 laid, to the last bit", () => {
    for (const c of paintLayersStrokes.steps) {
      const style = paintLayersStyle(c.brush, c.colour, c.altKey);
      const tip = c.brush.tip;
      const first = { ...style, x: c.at.x, y: c.at.y, ...(c.start ? { strokeStart: true, ...(tip ? { tip: tip.id } : {}) } : {}) };
      expect(tipDabs(first, tip, c.direction, c.aspect, seeded(c.seed))).toStrictEqual(c.dabs);
    }
    for (const c of paintLayersStrokes.lines) {
      const tip = c.brush.tip;
      const style = { ...paintLayersStyle(c.brush, c.colour, c.altKey), ...(tip ? { tip: tip.id } : {}) };
      const random = seeded(c.seed);
      const heading = { x: c.to.x - c.from.x, y: c.to.y - c.from.y };
      const dabs = lineDabs(c.from, c.to, style, c.aspect, tipSpacing(tip)).flatMap((d) => tipDabs(d, tip, heading, c.aspect, random));
      expect(dabs).toStrictEqual(c.dabs);
    }
  });
});

interface PaintLayersBrush {
  brushSize: number;
  brushFeather: number;
  brushOpacity: number;
  brushFlow: number;
  brushErase: boolean;
}

function paintLayersStyle(b: PaintLayersBrush, colour: number[], altKey: boolean) {
  return {
    radius: b.brushSize,
    erase: altKey || b.brushErase,
    feather: b.brushFeather,
    opacity: b.brushOpacity,
    flow: b.brushFlow,
    color: [colour[0], colour[1], colour[2]],
  };
}
