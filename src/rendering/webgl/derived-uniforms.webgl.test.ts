// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A derived draw count (UniformDeclaration.derived) reaches the renderer in the
// frame's bag, worked out in the window from the stage's other values, and a
// count the bag stores under the derived key draws nothing. A dormantWhen rule
// on an array uniform leaves the stage out of the live program while every
// element is at rest.

import { describe, expect, it } from "vitest";
import { CURRENT_PROCESS_VERSION } from "@/catalog/types";
import type { ProcessingStageContribution } from "@/extensions/types";
import { derivedUniformEntries } from "../stage-derived-uniforms";
import {
  LINEAR_PROBE_PIPELINE,
  floatImage,
  identityParams,
  withRenderer,
  worstDifference,
  type Frame,
} from "./webgl.test-support";

const SOURCE = floatImage(8, 8, (x, y) => [0.1 + x / 32, 0.05 + y / 32, 0.6]);

const ID = "derived-draws.test";
const COUNTED: ProcessingStageContribution = {
  id: ID,
  name: "Derived draws",
  phase: "decode",
  uniforms: [
    { key: "on", glslType: "float", default: 0 },
    { key: "n", glslType: "float", default: 0, derived: true },
  ],
  passes: [{ glsl: "c = vec3(0.25);", iterations: { key: "n", max: 4 } }],
  glsl: "lin = stageResult;",
  deriveUniforms: (values) => ({ n: values.on === 0 ? 0 : 2 }),
};

const REFERENCE: ProcessingStageContribution = {
  id: "derived-draws-reference.test",
  name: "Reference",
  phase: "decode",
  uniforms: [],
  glsl: "lin = vec3(0.25);",
};

/** A frame of `stages` with the bag as frameStageBag hands it over. */
function frameOf(stages: ProcessingStageContribution[], own: Record<string, unknown>): { frame: Frame; passDraws: number } {
  return withRenderer({ stages, pipeline: LINEAR_PROBE_PIPELINE }, (renderer) => {
    renderer.setImage(SOURCE);
    renderer.setParams(identityParams());
    renderer.setContributedParams({ ...own, ...derivedUniformEntries(stages, [], own) });
    const frame = renderer.captureFloatFrame();
    if (!frame) throw new Error("captureFloatFrame returned null");
    return { frame, passDraws: renderer.renderDrawCounts.pass };
  });
}

describe("a pass counted by a derived uniform", () => {
  it("draws the count derived from the stage's values", () => {
    const counted = frameOf([COUNTED], { [`${ID}.on`]: 1 });
    expect(worstDifference(counted.frame, frameOf([REFERENCE], {}).frame)).toBeLessThan(2e-3);
    expect(counted.passDraws).toBe(2);
  });

  it("draws nothing for a count the bag stores while the derived one is 0", () => {
    const stale = frameOf([COUNTED], { [`${ID}.on`]: 0, [`${ID}.n`]: 3 });
    expect(worstDifference(stale.frame, frameOf([], {}).frame)).toBe(0);
    expect(stale.passDraws).toBe(0);
  });
});

describe("dormantWhen on an array uniform", () => {
  const GAINS_ID = "array-dormant.test";
  const GAINS: ProcessingStageContribution = {
    id: GAINS_ID,
    name: "Gains",
    phase: "scene-linear",
    uniforms: [{ key: "gains", glslType: "float", length: 3, default: [1, 1, 1] }],
    glsl: "lin *= vec3(gains[0], gains[1], gains[2]);",
    dormantWhen: { gains: [1, 1, 1] },
  };

  const dormantFor = (bag: Record<string, unknown>): readonly string[] =>
    withRenderer({ stages: [GAINS], pipeline: LINEAR_PROBE_PIPELINE, skipDormantStages: true }, (r) => {
      r.setImage(SOURCE);
      r.setParams(identityParams({ processVersion: CURRENT_PROCESS_VERSION }));
      r.setContributedParams(bag);
      r.render();
      return r.dormantStages;
    });

  it("leaves the stage out while every element is at rest", () => {
    expect(dormantFor({})).toEqual([GAINS_ID]);
    expect(dormantFor({ [`${GAINS_ID}.gains`]: [1, 1, 1] })).toEqual([GAINS_ID]);
  });

  it("brings it in once one element moves", () => {
    expect(dormantFor({ [`${GAINS_ID}.gains`]: [1, 1.5, 1] })).toEqual([]);
  });
});
