// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The pass helpers must draw bit for bit what the extensions' own copies drew
// (pass-helpers.fixtures.ts), or a photo edited with those releases changes
// when they move onto the helpers. Each test runs a copy and the helper as
// two stages over the same photo and values, and compares the last draw's
// texels three ways: as values, then the bits of each half float's mantissa,
// then its sign and exponent, each written as a value a half float holds
// exactly, so no difference the target keeps can hide in the frame.

import { describe, expect, it } from "vitest";
import { CURRENT_PROCESS_VERSION } from "@/catalog/types";
import type { ProcessingStageContribution, StagePass, UniformDeclaration } from "@/extensions/types";
import {
  GLOW_HELPERS,
  GLOW_PASS,
  LOCAL_CONTRAST_GRID_HELPERS,
  LOCAL_CONTRAST_GRID_PASS,
  LOCAL_CONTRAST_GRID_REGION,
} from "./pass-helpers.fixtures";
import { atrousCascade, atrousDrawCount, bilateralGrid, bilateralGridDraws } from "./pass-helpers";
import { OPEN_PROBE, basicStages, floatImage, identityParams, withRenderer, type Frame } from "./webgl.test-support";

const W = 96;
const H = 64;

// Scene-linear noise over a gradient, with highlights past Glow's threshold.
const photo = floatImage(W, H, (x, y) => {
  const n = (k: number) => {
    const s = Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453;
    return s - Math.floor(s);
  };
  const ramp = (x / (W - 1)) * 0.6 + (y / (H - 1)) * 0.3;
  const spot = Math.hypot(x - 60, y - 24) < 9 ? 1.8 : 0;
  return [ramp * (0.5 + n(1)) + spot, ramp * (0.4 + n(2)) + 0.6 * spot, ramp * (0.3 + n(3))];
});

const INSPECT_GLSL = `
{
  uvec3 bits = floatBitsToUint(stageResult);
  if (inspect > 1.5) lin = vec3((bits >> 23u) & 0x1FFu) / 512.0;
  else if (inspect > 0.5) lin = vec3((bits >> 13u) & 0x3FFu) / 1024.0;
  else lin = stageResult;
}
`;

const float = (key: string, value: number): UniformDeclaration => ({ key, glslType: "float", default: value });

function stage(id: string, pass: StagePass, drawsKey: string): ProcessingStageContribution {
  return {
    id,
    name: id,
    phase: "scene-linear",
    reads: "current",
    space: { encoding: "linear", primaries: "rec709" },
    glsl: INSPECT_GLSL,
    uniforms: [float("inspect", 0), float(drawsKey, 0)],
    passes: [pass],
  };
}

function frame(s: ProcessingStageContribution, values: Record<string, number>, inspect: number): Frame {
  return withRenderer({ stages: [...basicStages(), s], pipeline: OPEN_PROBE }, (r) => {
    r.setImage(photo);
    r.setParams(identityParams({ processVersion: CURRENT_PROCESS_VERSION }));
    r.setContributedParams(Object.fromEntries(Object.entries({ ...values, inspect }).map(([k, v]) => [`${s.id}.${k}`, v])));
    const f = r.captureFloatFrame();
    if (!f) throw new Error("captureFloatFrame returned null");
    return f;
  });
}

/** Texels whose rgb differ between the two stages' frames, for each look. */
function differences(a: ProcessingStageContribution, b: ProcessingStageContribution, values: Record<string, number>): number[] {
  return [0, 1, 2].map((inspect) => {
    const fa = frame(a, values, inspect);
    const fb = frame(b, values, inspect);
    expect([fb.width, fb.height]).toEqual([fa.width, fa.height]);
    let count = 0;
    for (let i = 0; i < fa.data.length; i += 4) {
      if (fa.data[i] !== fb.data[i] || fa.data[i + 1] !== fb.data[i + 1] || fa.data[i + 2] !== fb.data[i + 2]) count++;
    }
    return count;
  });
}

/** Distinct red values in a frame, so a comparison of flat frames can't pass. */
function distinct(s: ProcessingStageContribution, values: Record<string, number>): number {
  const f = frame(s, values, 1);
  const seen = new Set<number>();
  for (let i = 0; i < f.data.length; i += 4) seen.add(f.data[i]!);
  return seen.size;
}

describe("atrousCascade draws what Glow drew", () => {
  const GLOW_UNIFORMS = [float("size", 30), float("threshold", 80)];
  const glowCopy = stage("test.glow-copy", { glsl: GLOW_PASS, helpers: GLOW_HELPERS, iterations: { key: "draws", max: 10 }, uniforms: GLOW_UNIFORMS }, "draws");
  const glowLight = `
  float Y = luma(p);
  float T = glowLinear(threshold * 0.01);
  return p * (max(Y - T, 0.0) / max(Y, 0.00001525878906));`;
  const glowHelpers = "float glowLinear(float v) { return v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4); }";
  const helper = (sigma: string) =>
    stage(
      "test.glow-helper",
      atrousCascade({ sigma, light: glowLight, helpers: glowHelpers, iterations: { key: "draws", max: 10 }, uniforms: GLOW_UNIFORMS }),
      "draws",
    );

  it.each([
    [30, 40],
    [100, 20],
    [4, 0],
  ])("at Size %i and Threshold %i", (size, threshold) => {
    const values = { size, threshold, draws: atrousDrawCount(size * 0.0005, 10) };
    expect(distinct(glowCopy, values)).toBeGreaterThan(100);
    expect(differences(glowCopy, helper("size * 0.0005000000000"), values)).toEqual([0, 0, 0]);
  });

  it("blurs the pixel as it is without a light", () => {
    const plain = (light?: string) =>
      stage("test.atrous-plain", atrousCascade({ sigma: 0.01, ...(light ? { light } : {}), iterations: { key: "draws", max: 10 } }), "draws");
    const values = { draws: atrousDrawCount(0.01, 10) };
    expect(distinct(plain(), values)).toBeGreaterThan(100);
    expect(differences(plain(), plain("return p;"), values)).toEqual([0, 0, 0]);
    expect(differences(plain(), plain("return p * 0.5;"), values).some((n) => n > 0)).toBe(true);
  });

  it("sees a change in the sigma's last digits", () => {
    const values = { size: 30, threshold: 40, draws: atrousDrawCount(30 * 0.0005, 10) };
    expect(differences(glowCopy, helper("size * 0.0005000001"), values).some((n) => n > 0)).toBe(true);
  });
});

describe("bilateralGrid draws what Local Contrast drew", () => {
  const LC_UNIFORMS = [float("detail", 0), float("coarseness", 50), float("contrast", 20)];
  const lcCopy = stage(
    "test.lc-copy",
    {
      channels: 4,
      glsl: LOCAL_CONTRAST_GRID_PASS,
      helpers: LOCAL_CONTRAST_GRID_HELPERS,
      region: LOCAL_CONTRAST_GRID_REGION,
      iterations: { key: "blDraws", max: 1024 },
      uniforms: LC_UNIFORMS,
    },
    "blDraws",
  );
  const lcHelpers = `
float lcCbrt(float v) {
  float r = exp2(log2(v) / 3.0);
  return r - (r * r * r - v) / (3.0 * r * r);
}
float lcLabF(float t) {
  return t > 0.008856451679 ? lcCbrt(t) : (903.2962963 * t + 16.0) / 116.0;
}
float lcLightness(vec3 rgb) {
  return 116.0 * lcLabF(dot(vec3(0.2225045, 0.7168786, 0.0606169), rgb)) - 16.0;
}
vec4 lcResult(float delta, float slope, float v) {
  float z = slGridHalf(slope);
  float at0 = delta - z * v;
  float hi = slGridQuantize(at0);
  return vec4(hi, slGridHalf(at0 - hi), z, 1.0);
}
`;
  const helper = (sigmaSpatial: number | string, sigmaRange: number | string, value = "return lcLightness(fetchInput(texel));") =>
    stage(
      "test.lc-helper",
      bilateralGrid({
        value,
        sigmaSpatial,
        sigmaRange,
        slice: `float norm = -detail * sigmas.z * 0.04;
  return lcResult(norm * (100.0 / (sigmas.x * sigmas.x)) * d * 0.01, 0.0, 0.0);`,
        helpers: lcHelpers,
        iterations: { key: "blDraws", max: 1024 },
        uniforms: LC_UNIFORMS,
      }),
      "blDraws",
    );

  it.each([
    [20, 10, 80],
    [8, 25, 150],
    [3, 4, -60],
  ])("at coarseness %i, contrast %i and detail %i", (coarseness, contrast, detail) => {
    const values = { coarseness, contrast, detail, blDraws: bilateralGridDraws(coarseness, contrast) };
    expect(distinct(lcCopy, values)).toBeGreaterThan(100);
    expect(differences(lcCopy, helper("coarseness", "contrast"), values)).toEqual([0, 0, 0]);
  });

  it("with sigmas given as numbers, as Colour Mapping gives them", () => {
    const values = { coarseness: 50, contrast: 8, detail: 100, blDraws: bilateralGridDraws(50, 8) };
    expect(differences(lcCopy, helper(50, 8), values)).toEqual([0, 0, 0]);
  });

  it("with more draws than the frame needs, which run idle first", () => {
    const values = { coarseness: 20, contrast: 10, detail: 80, blDraws: bilateralGridDraws(20, 10) + 7 };
    expect(differences(lcCopy, helper("coarseness", "contrast"), values)).toEqual([0, 0, 0]);
  });

  it("sees a change in the value's last digits", () => {
    const values = { coarseness: 20, contrast: 10, detail: 80, blDraws: bilateralGridDraws(20, 10) };
    const nudged = helper("coarseness", "contrast", "return lcLightness(fetchInput(texel)) * 1.0001;");
    expect(differences(lcCopy, nudged, values).some((n) => n > 0)).toBe(true);
  });
});
