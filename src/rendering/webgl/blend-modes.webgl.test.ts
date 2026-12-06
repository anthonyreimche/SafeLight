// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// slBlend on the real renderer: a stage that names it compiles, and each of
// the sixteen modes blends a colour over the frame as the CPU reference
// (blend-modes.ts) does. Read at "pre-output" in the perceptual space: float32
// `c` as the stage left it, so the frame without the stage is the `c` it got.

import { describe, expect, it } from "vitest";
import { CURRENT_PROCESS_VERSION } from "@/catalog/types";
import type { ProcessingStageContribution } from "@/extensions/types";
import { BLEND_MODES, blend, type Rgb } from "../blend-modes";
import { OPEN_PROBE, floatImage, identityParams, rendererBuildError, withRenderer, type Frame } from "./webgl.test-support";

const W = 32;
const H = 8;
const PAINT: Rgb = [0.85, 0.3, 0.6];

// Colours across the range, some past white and below black, which the
// stage clamps before blending.
const SOURCE = floatImage(W, H, (x, y) => {
  const t = x / (W - 1);
  return [0.05 + 1.1 * t, 0.9 - 0.8 * t + 0.01 * y, x % 8 === 0 ? -0.05 : 0.3 + 0.3 * Math.sin(x)];
});

const STAGE: ProcessingStageContribution = {
  id: "test.blend",
  name: "Blend",
  phase: "effects",
  space: { encoding: "perceptual" },
  glsl: `c = slBlend(mode, clamp(c, 0.0, 1.0), vec3(${PAINT.join(", ")}));`,
  uniforms: [{ key: "mode", glslType: "int", default: 0, range: { min: 0, max: 15, step: 1 } }],
};

function frame(mode: number | null): Frame {
  return withRenderer({ stages: mode === null ? [] : [STAGE], pipeline: OPEN_PROBE }, (renderer) => {
    renderer.setImage(SOURCE);
    renderer.setParams(identityParams({ processVersion: CURRENT_PROCESS_VERSION }));
    if (mode !== null) renderer.setContributedParams({ "test.blend.mode": mode });
    const f = renderer.readFloatFrame("pre-output", Infinity, { encoding: "perceptual" });
    if (!f) throw new Error("readFloatFrame returned null");
    return f;
  });
}

const pixel = (f: Frame, x: number, y: number): Rgb => {
  const o = (y * f.width + x) * 4;
  return [f.data[o], f.data[o + 1], f.data[o + 2]];
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

describe("slBlend on the GPU", () => {
  it("compiles in a stage that names it", () => {
    expect(rendererBuildError({ stages: [STAGE] })).toBeNull();
  });

  const base = () => frame(null);
  BLEND_MODES.forEach((m, mode) => {
    it(`blends ${m.label} as the CPU reference does`, () => {
      const b = base();
      const out = frame(mode);
      let err = 0;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const c = pixel(b, x, y);
          const want = blend(mode, [clamp01(c[0]), clamp01(c[1]), clamp01(c[2])], PAINT);
          const got = pixel(out, x, y);
          for (let ch = 0; ch < 3; ch++) err = Math.max(err, Math.abs(got[ch] - want[ch]));
        }
      }
      expect(err).toBeLessThan(2e-3);
    });
  });
});
