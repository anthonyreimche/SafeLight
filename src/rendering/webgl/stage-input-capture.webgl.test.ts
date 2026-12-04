// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A float capture at "stage-input" hands back the colour a named stage
// receives: the work of every stage ahead of it is in it, its own and every
// later stage's is not, whether the stage is in the program or left out of it
// as dormant. A stage no measured frame can run has no input to read.

import { describe, expect, it } from "vitest";
import { CURRENT_PROCESS_VERSION } from "@/catalog/types";
import type { ProcessingStageContribution, StageSpace } from "@/extensions/types";
import { DEFAULT_CAPTURE_SPACE, type CapturePoint } from "@/rendering/float-frame";
import type { Vec3 } from "@/rendering/stage-space";
import type { WebGLRenderer, WebGLRendererOpts } from "./renderer";
import {
  OPEN_PROBE,
  basicStagesFor,
  differing,
  each,
  expectColour,
  floatImage,
  identityParams,
  liveFrame,
  pixelAt,
  toHalf,
  withRenderer,
  type Frame,
} from "./webgl.test-support";

const scaling = (id: string, phase: ProcessingStageContribution["phase"], priority: number, glsl: string): ProcessingStageContribution => ({
  id,
  name: id,
  phase,
  priority,
  glsl,
  uniforms: [],
});

const TRIPLING = scaling("test.tripling", "scene-linear", 10, "lin *= 3.0;");
const DOUBLING = scaling("test.doubling", "scene-linear", 20, "lin *= 2.0;");
const QUINTUPLING = scaling("test.quintupling", "scene-linear", 30, "lin *= 5.0;");
/** A gain that changes nothing at 1, between TRIPLING and QUINTUPLING. */
const GAIN: ProcessingStageContribution = {
  ...scaling("test.gain", "scene-linear", 20, "lin *= gain;"),
  uniforms: [{ key: "gain", glslType: "float", default: 1 }],
  dormantWhen: { gain: 1 },
};
const DIMMING: ProcessingStageContribution = {
  ...scaling("test.dimming", "display-adjust", 10, "c *= 0.5;"),
  space: { encoding: "perceptual" },
};

const TEXEL: Vec3 = [0.05, 0.08, 0.03];
/** The space the frame is drawn in, which no conversion touches. */
const AS_DRAWN: StageSpace = { encoding: "perceptual", primaries: "rec709" };

function onSource<T>(stages: ProcessingStageContribution[], fn: (r: WebGLRenderer) => T, opts: WebGLRendererOpts = {}): T {
  return withRenderer(
    { stages: [...basicStagesFor(CURRENT_PROCESS_VERSION), ...stages], pipeline: OPEN_PROBE, ...opts },
    (r) => {
      r.setImage(floatImage(16, 16, () => TEXEL));
      r.setParams(identityParams({ processVersion: CURRENT_PROCESS_VERSION }));
      return fn(r);
    },
  );
}

function read(r: WebGLRenderer, point: CapturePoint, stage?: string, space = DEFAULT_CAPTURE_SPACE): Frame {
  const f = r.readFloatFrame(point, Infinity, space, stage);
  if (!f) throw new Error(`readFloatFrame("${point}", ${stage}) returned null`);
  return f;
}

const centre = (f: Frame): Vec3 => pixelAt(f, 8, 8);
const times = (k: number): Vec3 => each(TEXEL, (v) => toHalf(v) * k);

describe('capture point "stage-input"', () => {
  it("holds the stages ahead of the named one, and not its own work or a later stage's", () => {
    const [input, scene] = onSource([TRIPLING, DOUBLING, QUINTUPLING], (r) => [
      read(r, "stage-input", DOUBLING.id),
      read(r, "scene"),
    ]);
    expectColour(centre(input), times(3), "the doubling stage's input");
    expectColour(centre(scene), times(30), "the scene the transform receives");
  });

  it("reads the first stage's input as the colour no stage has touched", () => {
    const input = onSource([TRIPLING, DOUBLING], (r) => read(r, "stage-input", TRIPLING.id));
    expectColour(centre(input), times(1), "the tripling stage's input");
  });

  it("reads a display stage's input as c, before its work", () => {
    const [input, pre] = onSource([DIMMING], (r) => [
      read(r, "stage-input", DIMMING.id, AS_DRAWN),
      read(r, "pre-output", undefined, AS_DRAWN),
    ]);
    expectColour(centre(input), times(1), "the dimming stage's input");
    expectColour(centre(pre), times(0.5), "pre-output, after it");
  });

  it("reads a dormant stage's input where it would run, and leaves it dormant", () => {
    onSource(
      [TRIPLING, GAIN, QUINTUPLING],
      (r) => {
        r.render();
        expect(r.dormantStages).toContain(GAIN.id);
        const before = liveFrame(r);
        expectColour(centre(read(r, "stage-input", GAIN.id)), times(3), "the dormant gain's input");
        expect(r.dormantStages).toContain(GAIN.id);
        expect(differing(liveFrame(r), before)).toBe(0);
      },
      { skipDormantStages: true },
    );
  });

  it("leaves the live frame as it was", () => {
    onSource([TRIPLING, DOUBLING], (r) => {
      const before = liveFrame(r);
      const pre = read(r, "pre-output");
      read(r, "stage-input", DOUBLING.id);
      expect(differing(liveFrame(r), before)).toBe(0);
      expectColour(centre(read(r, "pre-output")), centre(pre), "pre-output after a stage-input capture");
    });
  });

  const unreadable: [string, ProcessingStageContribution[], string | undefined][] = [
    ["an id that isn't registered", [DOUBLING], "test.missing"],
    ["no stage named", [DOUBLING], undefined],
    ["a geometry stage", [scaling("test.warp", "geometry", 10, "srcUv.x += 0.0;")], "test.warp"],
    ["a view-only stage", [{ ...DOUBLING, viewOnly: true }], DOUBLING.id],
    ["a stage of another display transform", [{ ...DOUBLING, transform: "acme.other" }], DOUBLING.id],
  ];
  for (const [what, stages, id] of unreadable) {
    it(`returns null for ${what}`, () => {
      expect(onSource(stages, (r) => r.readFloatFrame("stage-input", Infinity, DEFAULT_CAPTURE_SPACE, id))).toBeNull();
    });
  }
});
