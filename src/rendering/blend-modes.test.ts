// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The sixteen W3C Compositing and Blending modes extensions blend with
// (api.develop.blendModes, slBlend in a stage's glsl): their order, which
// stored edits hold as a mode's number, and the CPU reference slBlend is
// checked against on the GPU (blend-modes.webgl.test.ts).

import { describe, expect, it } from "vitest";
import { BLEND_MODES, MODE, SL_BLEND_GLSL, blend, blendLum as lum, blendSat as sat, type Rgb } from "./blend-modes";

const near = (got: Rgb, want: Rgb, digits = 9) => {
  for (let i = 0; i < 3; i++) expect(got[i]).toBeCloseTo(want[i], digits);
};

const grey = (v: number): Rgb => [v, v, v];

describe("mode table", () => {
  // Paint Layers (mode0..mode3) and Composite store these numbers in edits:
  // a mode moved or put between two would turn every saved edit's blend.
  it("lists the sixteen W3C modes in the order edits store them, Normal first", () => {
    expect(BLEND_MODES.map((m) => m.id)).toEqual([
      "normal",
      "multiply",
      "screen",
      "overlay",
      "darken",
      "lighten",
      "colorDodge",
      "colorBurn",
      "hardLight",
      "softLight",
      "difference",
      "exclusion",
      "hue",
      "saturation",
      "color",
      "luminosity",
    ]);
    expect(BLEND_MODES.map((m) => m.label)).toEqual([
      "Normal",
      "Multiply",
      "Screen",
      "Overlay",
      "Darken",
      "Lighten",
      "Colour Dodge",
      "Colour Burn",
      "Hard Light",
      "Soft Light",
      "Difference",
      "Exclusion",
      "Hue",
      "Saturation",
      "Colour",
      "Luminosity",
    ]);
    BLEND_MODES.forEach((m, i) => expect(MODE[m.id]).toBe(i));
  });
});

describe("separable modes", () => {
  it("Normal takes the paint", () => {
    near(blend(MODE.normal, [0.2, 0.4, 0.6], [0.9, 0.1, 0.3]), [0.9, 0.1, 0.3]);
  });

  it("Multiply and Screen", () => {
    near(blend(MODE.multiply, [0.5, 0.2, 1], grey(0.5)), [0.25, 0.1, 0.5]);
    near(blend(MODE.screen, grey(0.5), grey(0.5)), grey(0.75));
  });

  it("Overlay is Hard Light with the layers swapped", () => {
    near(blend(MODE.overlay, grey(0.25), grey(0.8)), grey(0.4));
    near(blend(MODE.overlay, grey(0.75), grey(0.8)), grey(0.9));
  });

  it("Darken and Lighten pick per channel", () => {
    near(blend(MODE.darken, [0.2, 0.8, 0.5], [0.6, 0.1, 0.5]), [0.2, 0.1, 0.5]);
    near(blend(MODE.lighten, [0.2, 0.8, 0.5], [0.6, 0.1, 0.5]), [0.6, 0.8, 0.5]);
  });

  it("Colour Dodge keeps black, saturates at white paint and divides between", () => {
    near(blend(MODE.colorDodge, [0, 0.3, 0.25], [1, 1, 0.5]), [0, 1, 0.5]);
    near(blend(MODE.colorDodge, grey(0.6), grey(0.5)), grey(1));
  });

  it("Colour Burn keeps white, crushes at black paint and divides between", () => {
    near(blend(MODE.colorBurn, [1, 0.7, 0.75], [0, 0, 0.5]), [1, 0, 0.5]);
    near(blend(MODE.colorBurn, grey(0.2), grey(0.5)), grey(0));
  });

  it("Hard Light multiplies under half and screens over it", () => {
    near(blend(MODE.hardLight, grey(0.8), grey(0.25)), grey(0.4));
    near(blend(MODE.hardLight, grey(0.4), grey(0.75)), grey(0.7));
  });

  it("Soft Light follows the W3C curve, with D(Cb) switching at a quarter", () => {
    near(blend(MODE.softLight, grey(0.5), grey(0.25)), grey(0.375));
    near(blend(MODE.softLight, grey(0.16), grey(0.75)), grey(0.279168));
    near(blend(MODE.softLight, grey(0.64), grey(0.75)), grey(0.72));
    near(blend(MODE.softLight, grey(0.3), grey(0.5)), grey(0.3));
  });

  it("Difference and Exclusion", () => {
    near(blend(MODE.difference, [0.2, 0.9, 0.5], [0.6, 0.1, 0.5]), [0.4, 0.8, 0]);
    near(blend(MODE.exclusion, [0.5, 0.2, 0], [0.5, 0.6, 1]), [0.5, 0.56, 1]);
  });

  it("reads an unknown mode as Normal", () => {
    near(blend(99, grey(0.2), [0.9, 0.1, 0.3]), [0.9, 0.1, 0.3]);
    near(blend(-1, grey(0.2), [0.9, 0.1, 0.3]), [0.9, 0.1, 0.3]);
  });
});

describe("non-separable modes", () => {
  it("measure luminosity with the W3C weights", () => {
    expect(lum([1, 0, 0])).toBeCloseTo(0.3, 12);
    expect(lum([0, 1, 0])).toBeCloseTo(0.59, 12);
    expect(lum([0, 0, 1])).toBeCloseTo(0.11, 12);
    expect(sat([0.2, 0.4, 0.6])).toBeCloseTo(0.4, 12);
  });

  it("Hue takes the paint's hue at the photo's saturation and luminosity", () => {
    near(blend(MODE.hue, [0.2, 0.4, 0.6], [1, 0, 0]), [0.642, 0.242, 0.242]);
    near(blend(MODE.hue, grey(0.5), [1, 0, 0]), grey(0.5));
  });

  it("Saturation takes the paint's saturation, clipping back into range at the photo's luminosity", () => {
    const out = blend(MODE.saturation, [0.2, 0.4, 0.6], [1, 0, 0.5]);
    expect(lum(out)).toBeCloseTo(0.362, 9);
    expect(Math.min(...out)).toBeCloseTo(0, 9);
    expect(out[0] < out[1] && out[1] < out[2]).toBe(true);
    near(blend(MODE.saturation, [0.2, 0.4, 0.6], grey(0.9)), grey(0.362));
  });

  it("Colour takes the paint's hue and saturation at the photo's luminosity", () => {
    near(blend(MODE.color, grey(0.5), [1, 0, 0]), [1, 0.5 - 0.3 * (0.5 / 0.7), 0.5 - 0.3 * (0.5 / 0.7)]);
    expect(lum(blend(MODE.color, [0.1, 0.7, 0.3], [0.2, 0.3, 0.9]))).toBeCloseTo(lum([0.1, 0.7, 0.3]), 9);
  });

  it("Luminosity takes the paint's luminosity at the photo's hue and saturation", () => {
    near(blend(MODE.luminosity, grey(0.2), [0.9, 0.1, 0.3]), grey(lum([0.9, 0.1, 0.3])));
    const out = blend(MODE.luminosity, [0.2, 0.3, 0.4], grey(0.5));
    expect(lum(out)).toBeCloseTo(0.5, 9);
    expect(out[1] - out[0]).toBeCloseTo(0.1, 9);
  });

  it("keep every result in range for in-range inputs", () => {
    const samples: Rgb[] = [
      [0, 0, 0],
      [1, 1, 1],
      [1, 0, 0],
      [0.05, 0.95, 0.5],
      [0.9, 0.85, 0.02],
    ];
    for (const mode of [MODE.hue, MODE.saturation, MODE.color, MODE.luminosity]) {
      for (const cb of samples) {
        for (const cs of samples) {
          for (const v of blend(mode, cb, cs)) {
            expect(v).toBeGreaterThanOrEqual(-1e-12);
            expect(v).toBeLessThanOrEqual(1 + 1e-12);
          }
        }
      }
    }
  });
});

describe("the GLSL twin", () => {
  it("defines slBlend and keeps every other name it declares under its prefix", () => {
    expect(SL_BLEND_GLSL).toContain("vec3 slBlend(int mode, vec3 cb, vec3 cs) {");
    const names = [...SL_BLEND_GLSL.matchAll(/^(?:float|vec3)\s+(\w+)\(/gm)].map((m) => m[1]);
    for (const name of names) expect(name.startsWith("slBlend")).toBe(true);
  });

  it("takes each mode by its number", () => {
    for (let m = 1; m < BLEND_MODES.length; m++) expect(SL_BLEND_GLSL).toContain(`if (mode == ${m}) `);
    expect(SL_BLEND_GLSL).not.toContain("if (mode == 0) ");
    expect(SL_BLEND_GLSL).not.toContain(`if (mode == ${BLEND_MODES.length}) `);
  });
});
