// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The draw counts are the official extensions' own (Glow's and Film Look's
// drawCount, Local Contrast's bilateralDraws, Colour Mapping's BL_DRAWS), run
// on these inputs: a helper that counts differently changes their output.
// pass-helpers.webgl.test.ts holds the GLSL to what they drew.

import { describe, expect, it } from "vitest";
import type { ProcessingStageContribution, StagePass, UniformDeclaration } from "@/extensions/types";
import { checkStageContract } from "@/extensions/stage-validation";
import { atrousCascade, atrousDrawCount, bilateralGrid, bilateralGridDraws } from "./pass-helpers";
import { extractHelperNames } from "./shader-compiler";

const SIZE: UniformDeclaration = { key: "size", glslType: "float", default: 30 };

describe("atrousDrawCount", () => {
  it("counts the draws Glow gives each Size (sigma 0.0005 of the long edge per unit)", () => {
    const glow: [number, number][] = [[0, 1], [0.1, 1], [1, 3], [10, 7], [30, 8], [50, 9], [100, 10]];
    for (const [size, draws] of glow) expect(atrousDrawCount(size * 0.0005, 10), `size ${size}`).toBe(draws);
  });

  it("counts the draws Film Look's halation gives each Size", () => {
    const halation: [number, number][] = [[0, 1], [1, 2], [30, 7], [100, 9]];
    for (const [size, draws] of halation) expect(atrousDrawCount(size * 0.00025, 10), `size ${size}`).toBe(draws);
  });

  it("holds the count to max", () => {
    expect(atrousDrawCount(1, 10)).toBe(10);
    expect(atrousDrawCount(1, 4)).toBe(4);
  });

  it("refuses a sigma or max that isn't a finite number", () => {
    expect(() => atrousDrawCount(Number.NaN, 10)).toThrow(RangeError);
    expect(() => atrousDrawCount(0.01, Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it("refuses a max that isn't a whole number of draws a pass may take", () => {
    for (const max of [0, -3, 2.5, 1025]) expect(() => atrousDrawCount(0.01, max), `max ${max}`).toThrow(RangeError);
    expect(atrousDrawCount(0.01, 1)).toBe(1);
    expect(atrousDrawCount(10, 1024)).toBeGreaterThan(10);
  });
});

describe("bilateralGridDraws", () => {
  it("counts the draws Local Contrast gives each coarseness and contrast", () => {
    const localContrast: [number, number, number][] = [
      [50, 20, 29],
      [10, 5, 45],
      [100, 1, 302],
      [1, 50, 17],
      [300, 8, 263],
      [0.5, 100, 17],
      [20, 0.5, 94],
    ];
    for (const [s, r, draws] of localContrast) expect(bilateralGridDraws(s, r), `${s}, ${r}`).toBe(draws);
  });

  it("counts Colour Mapping's draws (sigma 50 px, range 8)", () => {
    expect(bilateralGridDraws(50, 8)).toBe(55);
  });

  it("holds the count to the 1024 draws a pass may take", () => {
    expect(bilateralGridDraws(20000, 0.5)).toBe(1024);
  });

  it("refuses sigmas that aren't finite numbers", () => {
    expect(() => bilateralGridDraws(Number.NaN, 8)).toThrow(RangeError);
    expect(() => bilateralGridDraws(50, Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it("refuses a range sigma that isn't positive", () => {
    expect(() => bilateralGridDraws(50, 0)).toThrow(RangeError);
    expect(() => bilateralGridDraws(50, -8)).toThrow(RangeError);
  });
});

describe("atrousCascade", () => {
  it("builds a three-channel pass with the draws, uniforms and keep it is given", () => {
    const pass = atrousCascade({ sigma: "size * 0.0005", iterations: { key: "draws", max: 10 }, uniforms: [SIZE], keep: true });
    expect(pass.iterations).toEqual({ key: "draws", max: 10 });
    expect(pass.uniforms).toEqual([SIZE]);
    expect(pass.keep).toBe(true);
    expect(pass.channels).toBeUndefined();
    expect(pass.region).toBeUndefined();
    expect(pass.glsl).toContain("c = ");
  });

  it("leaves out what it isn't given", () => {
    const pass = atrousCascade({ sigma: 0.01, iterations: 4 });
    expect(Object.keys(pass).sort()).toEqual(["glsl", "helpers", "iterations"]);
  });

  it("puts the sigma, the light and the caller's helpers into the program", () => {
    const pass = atrousCascade({
      sigma: "size * 0.0005",
      light: "return p * glowGain(p);",
      helpers: "float glowGain(vec3 p) { return 2.0; }",
      iterations: 3,
      uniforms: [SIZE],
    });
    expect(pass.helpers).toContain("size * 0.0005");
    expect(pass.helpers).toContain("return p * glowGain(p);");
    expect(pass.helpers!.indexOf("float glowGain(")).toBeLessThan(pass.helpers!.indexOf("return p * glowGain(p);"));
  });

  it("writes a number sigma as a float literal", () => {
    expect(atrousCascade({ sigma: 2, iterations: 3 }).helpers).toMatch(/return 2\.0+;/);
  });

  it("names every helper it declares so the host namespaces them", () => {
    const pass = atrousCascade({ sigma: 0.01, iterations: 3 });
    const names = extractHelperNames(pass.helpers!);
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) expect(name.startsWith("slAtrous"), name).toBe(true);
    for (const name of ["slAtrousB3", "slAtrousSigma", "slAtrousLight", "slAtrousLevel"]) expect(names).toContain(name);
  });

  it("refuses a sigma that isn't a finite number or an expression", () => {
    expect(() => atrousCascade({ sigma: Number.NaN, iterations: 3 })).toThrow(RangeError);
    expect(() => atrousCascade({ sigma: " ", iterations: 3 })).toThrow(TypeError);
  });
});

describe("bilateralGrid", () => {
  const grid = () =>
    bilateralGrid({
      value: "return myLightness(fetchInput(texel));",
      sigmaSpatial: "coarseness",
      sigmaRange: 8,
      slice: "return vec4(slGridHalf(d), 0.0, 0.0, 1.0);",
      helpers: "float myLightness(vec3 rgb) { return 100.0 * rgb.g; }",
      iterations: { key: "blDraws", max: 1024 },
      uniforms: [{ key: "coarseness", glslType: "float", default: 50 }],
    });

  it("builds a four-channel pass with a region and the draws and uniforms it is given", () => {
    const pass = grid();
    expect(pass.channels).toBe(4);
    expect(pass.region).toBe("return slGridRegion();");
    expect(pass.iterations).toEqual({ key: "blDraws", max: 1024 });
    expect(pass.uniforms).toEqual([{ key: "coarseness", glslType: "float", default: 50 }]);
    expect(pass.keep).toBeUndefined();
  });

  it("raises int precision first, and declares the half-float helpers before the caller's", () => {
    const helpers = grid().helpers!;
    expect(helpers.trimStart().startsWith("precision highp int;")).toBe(true);
    expect(helpers.indexOf("float slGridHalf(")).toBeLessThan(helpers.indexOf("float myLightness("));
    expect(helpers.indexOf("float myLightness(")).toBeLessThan(helpers.indexOf("return myLightness(fetchInput(texel));"));
  });

  it("puts both sigmas, the value and the slice into the program", () => {
    const helpers = grid().helpers!;
    expect(helpers).toMatch(/float slGridSigmaSpatial\(\) \{ return coarseness; \}/);
    expect(helpers).toMatch(/float slGridSigmaRange\(\) \{ return 8\.0+; \}/);
    expect(helpers).toContain("return vec4(slGridHalf(d), 0.0, 0.0, 1.0);");
  });

  it("names every helper it declares so the host namespaces them", () => {
    const names = extractHelperNames(grid().helpers!).filter((n) => n !== "myLightness");
    for (const name of names) expect(name.startsWith("slGrid"), name).toBe(true);
    for (const name of ["slGridHalf", "slGridQuantize", "slGridValue", "slGridSlice", "slGridRegion", "slGridTexels"]) {
      expect(names).toContain(name);
    }
  });

  it("refuses sigmas that aren't finite numbers or expressions, and an empty value or slice", () => {
    const base = { value: "return 50.0;", sigmaSpatial: 50, sigmaRange: 8, slice: "return vec4(d);", iterations: 55 };
    expect(() => bilateralGrid({ ...base, sigmaSpatial: Number.NaN })).toThrow(RangeError);
    expect(() => bilateralGrid({ ...base, sigmaRange: "" })).toThrow(TypeError);
    expect(() => bilateralGrid({ ...base, value: "" })).toThrow(TypeError);
    expect(() => bilateralGrid({ ...base, slice: "  " })).toThrow(TypeError);
  });

  it("refuses a range sigma number that isn't positive", () => {
    const base = { value: "return 50.0;", sigmaSpatial: 50, slice: "return vec4(d);", iterations: 55 };
    expect(() => bilateralGrid({ ...base, sigmaRange: 0 })).toThrow(RangeError);
    expect(() => bilateralGrid({ ...base, sigmaRange: -8 })).toThrow(RangeError);
  });
});

describe("the stage contract check", () => {
  const stageWith = (pass: StagePass): ProcessingStageContribution => ({
    id: "acme.helped",
    name: "Helped",
    phase: "scene-linear",
    glsl: "lin += stageResult;",
    uniforms: [{ key: "draws", glslType: "float", default: 0 }],
    passes: [pass],
  });

  it("takes both helpers' passes without an error or a warning", () => {
    const cascade = atrousCascade({ sigma: "size * 0.0005", iterations: { key: "draws", max: 10 }, uniforms: [SIZE] });
    const grid = bilateralGrid({
      value: "return 100.0 * fetchInput(texel).g;",
      sigmaSpatial: 50,
      sigmaRange: 8,
      slice: "return vec4(slGridHalf(d), 0.0, 0.0, 1.0);",
      iterations: { key: "draws", max: 1024 },
    });
    for (const pass of [cascade, grid]) expect(checkStageContract(stageWith(pass))).toEqual({ error: null, readsIgnored: null, warnings: [] });
  });
});
