// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The live view doesn't wait for the program a stage woken from dormancy needs:
// with KHR_parallel_shader_compile it draws without the stage while the driver
// builds, says so (programPending), and draws it once programBuilt() says the
// build is done. Measurements still wait.

import { describe, expect, it } from "vitest";
import { CURRENT_PROCESS_VERSION } from "@/catalog/types";
import type { ProcessingStageContribution } from "@/extensions/types";
import { WebGLRenderer, type WebGLRendererOpts } from "./renderer";
import {
  LINEAR_PROBE_PIPELINE,
  builtinStages,
  deriveWithoutSettings,
  floatImage,
  glHarness,
  identityParams,
  liveFrame,
  pixelAt,
  withRenderer,
} from "./webgl.test-support";

const GAIN: ProcessingStageContribution = {
  id: "pending-gain.test",
  name: "Gain",
  phase: "scene-linear",
  glsl: "lin *= gain;",
  uniforms: [{ key: "gain", glslType: "float", default: 1 }],
  dormantWhen: { gain: 1 },
};
const SOURCE = floatImage(4, 4, () => [0.2, 0.2, 0.2]);
const LIVE = { skipDormantStages: true, drawsViewStages: true, pipeline: LINEAR_PROBE_PIPELINE, stages: [GAIN] };
const asksDriver = (): boolean => glHarness().gl.getExtension("KHR_parallel_shader_compile") !== null;

/** withRenderer for a test that awaits: the renderer lives until `fn` settles. */
async function withLiveRenderer(opts: WebGLRendererOpts, fn: (r: WebGLRenderer) => Promise<void>): Promise<void> {
  const r = new WebGLRenderer(glHarness().canvas, { derive: deriveWithoutSettings, ...opts });
  try {
    await fn(r);
  } finally {
    r.dispose();
  }
}

async function built(r: WebGLRenderer): Promise<void> {
  for (let i = 0; i < 1000 && !r.programBuilt(); i++) await new Promise((resolve) => setTimeout(resolve, 5));
}

function open(r: WebGLRenderer): number {
  r.setImage(SOURCE);
  r.setParams(identityParams({ processVersion: CURRENT_PROCESS_VERSION }));
  return liveFrame(r)[0];
}

describe("a live frame whose program is still building", () => {
  it.runIf(asksDriver())("is drawn without the woken stage, then with it once built", async () => {
    await withLiveRenderer(LIVE, async (r) => {
      const before = open(r);
      r.setContributedParams({ "pending-gain.test.gain": 2 });
      const during = liveFrame(r)[0];
      expect(r.programPending).toBe(true);
      expect(during).toBe(before);
      // A measurement between live frames waits for its program, and leaves
      // the live frame's wait as it was.
      expect(pixelAt(r.captureFloatFrame()!, 1, 1)[0]).toBeGreaterThan(0.3);
      expect(r.programPending).toBe(true);
      await built(r);
      const after = liveFrame(r)[0];
      expect(r.programPending).toBe(false);
      expect(after).toBeGreaterThan(before);
    });
  });

  it.runIf(asksDriver())("waits for a split program's links the same way", async () => {
    const opts = { ...LIVE, stages: [...builtinStages(3), GAIN], programLimits: { samplers: 8, rows: 170 } };
    await withLiveRenderer(opts, async (r) => {
      const before = open(r);
      await built(r);
      liveFrame(r);
      const links = r.programLinks;
      r.setContributedParams({ "pending-gain.test.gain": 2 });
      const during = liveFrame(r)[0];
      expect(r.programPending).toBe(true);
      expect(during).toBe(before);
      // The driver takes a few links at a time: the worker draws a frame as
      // each batch lands, which hands it the next, until none is left.
      let after = during;
      for (let frames = 0; frames < 100 && r.programPending; frames++) {
        await built(r);
        after = liveFrame(r)[0];
      }
      expect(r.programPending).toBe(false);
      expect(r.programLinks).toBeGreaterThan(1);
      expect(links).toBeGreaterThan(1);
      expect(after).toBeGreaterThan(before);
    });
  });

  it("isn't how a measurement is drawn", () => {
    withRenderer(LIVE, (r) => {
      open(r);
      r.setContributedParams({ "pending-gain.test.gain": 2 });
      const frame = r.captureFloatFrame()!;
      expect(r.programPending).toBe(false);
      expect(pixelAt(frame, 1, 1)[0]).toBeGreaterThan(0.3);
    });
  });
});
