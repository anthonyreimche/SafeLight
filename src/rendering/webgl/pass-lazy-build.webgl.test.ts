// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A pass whose draw count is 0 for the frame's values isn't built: a stage's
// first frame builds only the passes that draw (Wavelet Noise Reduction's
// Aggressive-only sweep cost its Conservative mode a build of its own).

import { describe, expect, it } from "vitest";
import type { ProcessingStageContribution } from "@/extensions/types";
import { LINEAR_PROBE_PIPELINE, floatImage, glHarness, identityParams, pixelAt, withRenderer } from "./webgl.test-support";

const ID = "lazy-pass.test";
const SOURCE = floatImage(8, 8, () => [0.1, 0.1, 0.1]);

const STAGE: ProcessingStageContribution = {
  id: ID,
  name: "Lazy pass",
  phase: "decode",
  uniforms: [
    { key: "on", glslType: "float", default: 0 },
    { key: "sweep", glslType: "float", default: 0 },
  ],
  passes: [
    { glsl: "c = vec3(0.5); /* first */", iterations: { key: "on", max: 1 } },
    { glsl: "c = c * 0.5; /* sweep */", iterations: { key: "sweep", max: 2 } },
  ],
  glsl: "lin = stageResult;",
};

/** The fragment sources compiled while `fn` runs. */
function compiled(fn: () => void): string[] {
  const { gl } = glHarness();
  const sources: string[] = [];
  const shaderSource = gl.shaderSource;
  gl.shaderSource = (shader, source) => {
    sources.push(source);
    shaderSource.call(gl, shader, source);
  };
  try {
    fn();
  } finally {
    gl.shaderSource = shaderSource;
  }
  return sources;
}

describe("a pass that draws nothing this frame", () => {
  it("isn't built, and is once it draws", () => {
    withRenderer({ stages: [STAGE], pipeline: LINEAR_PROBE_PIPELINE }, (r) => {
      r.setImage(SOURCE);
      r.setParams(identityParams());
      r.setContributedParams({ [`${ID}.on`]: 1 });
      const first = compiled(() => {
        expect(pixelAt(r.captureFloatFrame()!, 2, 2)[0]).toBeCloseTo(0.5, 2);
      });
      expect(first.some((s) => s.includes("/* first */"))).toBe(true);
      expect(first.some((s) => s.includes("/* sweep */"))).toBe(false);
      r.setContributedParams({ [`${ID}.on`]: 1, [`${ID}.sweep`]: 1 });
      const second = compiled(() => {
        expect(pixelAt(r.captureFloatFrame()!, 2, 2)[0]).toBeCloseTo(0.25, 2);
      });
      expect(second.some((s) => s.includes("/* sweep */"))).toBe(true);
    });
  });
});
