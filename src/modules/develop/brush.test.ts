// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The official brush every painting tool shares (api.develop.brush): its
// defaults, and what each rebindable brush shortcut does to it.

import { describe, expect, it } from "vitest";
import { BRUSH_ACTIONS, BRUSH_DEFAULTS, lineDabs, shouldStamp, stepBrush } from "./brush";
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
