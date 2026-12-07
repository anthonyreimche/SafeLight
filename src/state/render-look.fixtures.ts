// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A stage whose computed uniform is worked out from one of the user's: what a
// paste or a preset leaves stale, since Copy Settings leaves computed values out.

import type { ComputeUniformsInput, ProcessingStageContribution } from "@/extensions/types";

export const DERIVED_EXT = "acme.tone";
export const AMOUNT = "acme.tone.curve.amount";
export const TWICE = "acme.tone.curve.twice";

/** The stage, answering `twice` = 2 × `amount` from the bag it is handed;
 *  `asked` sees each input it is handed. */
export function derivedStage(asked: (input: ComputeUniformsInput) => void = () => {}): ProcessingStageContribution {
  return {
    id: "acme.tone.curve",
    name: "Curve",
    phase: "scene-linear",
    glsl: "c.rgb *= 1.0 + twice;",
    uniforms: [
      { key: "amount", glslType: "float", default: 0 },
      { key: "twice", glslType: "float", default: 0, computed: true },
    ],
    computeUniforms: (input) => {
      asked(input);
      const amount = input.paramBag[AMOUNT];
      return { twice: 2 * (typeof amount === "number" ? amount : 0) };
    },
  };
}
