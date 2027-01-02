// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A stage that draws a photo's pixel layers, as an extension's does.

import type { ProcessingStageContribution } from "@/extensions/types";

export const LAYERS_STAGE: ProcessingStageContribution = {
  id: "test.layers",
  name: "Layers",
  phase: "effects",
  priority: 40,
  space: { encoding: "perceptual" },
  glsl: `for (int i = 0; i < 4; i++) {
  vec4 picture = layers(i, srcUv);
  if (picture.a > 0.0) c = mix(c, slBlend(layersBlend(i), clamp(c, 0.0, 1.0), picture.rgb), picture.a);
}`,
  uniforms: [],
  textures: [{ key: "layers", kind: "layers" }],
  dormantWhen: { layers: 0 },
};

export const LAYERS_TEXTURE = `${LAYERS_STAGE.id}.layers`;
