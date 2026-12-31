// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A frame asked for away from the live view (an extension's, a grid preview's) is
// drawn only once the driver has built its programs: frameBuilding starts them
// and says whether the draw would wait. The draw then builds nothing, and draws
// what one that built them itself draws (#504).

import { describe, expect, it } from "vitest";
import { CURRENT_PROCESS_VERSION } from "@/catalog/types";
import type { ProcessingStageContribution, StageTextureData } from "@/extensions/types";
import type { CapturePoint } from "../float-frame";
import { WebGLRenderer, type FrameMeasure, type WebGLRendererOpts } from "./renderer";
import {
  LINEAR_PROBE_PIPELINE,
  basicStages,
  builtinStages,
  canvasPixels,
  deriveWithoutSettings,
  differing,
  floatImage,
  glHarness,
  identityParams,
  liveFrame,
  onParallelDriver,
} from "./webgl.test-support";

const SOURCE = floatImage(16, 12, (x, y) => [(2 + x) / 32, (2 + y) / 32, ((x + y) % 8) / 16]);
const V = CURRENT_PROCESS_VERSION;
const DISPLAY = { encoding: "linear", primaries: "rec709" } as const;

/** Reads its table in one of its two passes, and nothing while `take` is 0. */
const PASSES: ProcessingStageContribution = {
  id: "building.passes",
  name: "Passes",
  phase: "scene-linear",
  glsl: "lin = mix(lin, stageResult, take);",
  uniforms: [{ key: "take", glslType: "float", default: 0 }],
  textures: [{ key: "table", kind: "dynamic" }],
  passes: [
    { iterations: 1, glsl: "c = readPrev(vUv) * 0.5;" },
    { iterations: 1, glsl: "c = readPrev(vUv) + texture(table, vUv).rgb;" },
  ],
};
const GAIN: ProcessingStageContribution = {
  id: "building.gain",
  name: "Gain",
  phase: "scene-linear",
  glsl: "lin *= gain;",
  uniforms: [{ key: "gain", glslType: "float", default: 1 }],
  dormantWhen: { gain: 1 },
};
const TABLE: StageTextureData = {
  data: new Float32Array([0.25, 0.125, 0.5, 1]),
  width: 1,
  height: 1,
  format: "rgba16f",
  version: 1,
};
const BAG = { "building.passes.take": 1, "building.gain.gain": 0.5 };
const THUMBNAILS: WebGLRendererOpts = {
  skipDormantStages: true,
  wakeTogether: true,
  framesStandAlone: true,
  pipeline: LINEAR_PROBE_PIPELINE,
  stages: [...basicStages(), PASSES, GAIN],
};

/** A renderer holding the photo, for a test that awaits. */
async function withPhoto<T>(opts: WebGLRendererOpts, fn: (r: WebGLRenderer) => T | Promise<T>): Promise<T> {
  const r = new WebGLRenderer(glHarness().canvas, { derive: deriveWithoutSettings, ...opts });
  try {
    r.setImage(SOURCE);
    r.setParams(identityParams({ processVersion: V }));
    r.setStageTextures({ "building.passes.table": TABLE });
    r.setContributedParams(BAG);
    return await fn(r);
  } finally {
    r.dispose();
  }
}

/** Asks as the worker does, until the frame would no longer wait. */
async function untilBuilt(r: WebGLRenderer, measure?: FrameMeasure): Promise<number> {
  for (let asked = 1; asked < 200; asked++) {
    if (!r.frameBuilding(measure)) return asked;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error("the frame's programs never came to be built");
}

/** The develop and pass programs `fn` builds, not the read-back's own. */
async function programsBuilt(fn: () => unknown): Promise<number> {
  const { gl } = glHarness();
  const { shaderSource } = gl;
  let n = 0;
  gl.shaderSource = (shader, source) => {
    if (gl.getShaderParameter(shader, gl.SHADER_TYPE) === gl.FRAGMENT_SHADER && source.includes("SL_PROCESS_VERSION")) n++;
    shaderSource.call(gl, shader, source);
  };
  try {
    await fn();
  } finally {
    gl.shaderSource = shaderSource;
  }
  return n;
}

const read = (r: WebGLRenderer, point: CapturePoint, stage?: string) => r.readFloatFrame(point, Infinity, DISPLAY, stage)!;

const POINTS: [CapturePoint, string | undefined][] = [
  ["output", undefined],
  ["scene", undefined],
  ["decode", undefined],
  ["mask", undefined],
  ["stage-input", GAIN.id],
];

describe("frameBuilding", () => {
  it.each(POINTS)("leaves a %s measurement nothing to build, and its pixels as they were", async (measure, stage) => {
    const built = await withPhoto(THUMBNAILS, (r) => read(r, measure, stage));
    await onParallelDriver(2, (log) =>
      withPhoto(THUMBNAILS, async (r) => {
        expect(r.frameBuilding({ measure, stage })).toBe(true);
        expect(log).not.toContain("LINK_STATUS");
        await untilBuilt(r, { measure, stage });
        let frame: ReturnType<typeof read> | null = null;
        expect(await programsBuilt(() => (frame = read(r, measure, stage)))).toBe(0);
        expect(differing(frame!.data, built.data)).toBe(0);
      }),
    );
  });

  it("builds a measurement's own program alone for a renderer whose frames stand alone", async () => {
    const count = (opts: WebGLRendererOpts) =>
      onParallelDriver(1, () => programsBuilt(() => withPhoto(opts, (r) => untilBuilt(r, { measure: "scene" }))));
    const alone = await count(THUMBNAILS);
    expect(await count({ ...THUMBNAILS, framesStandAlone: false })).toBe(alone + 1);
  });

  it("draws the frame after a measurement of its own program", async () => {
    const plain = await withPhoto(THUMBNAILS, (r) => liveFrame(r));
    const after = await withPhoto(THUMBNAILS, (r) => {
      read(r, "scene");
      return liveFrame(r);
    });
    expect(differing(after, plain)).toBe(0);
  });

  it("starts no pass of a stage that draws none", async () => {
    await onParallelDriver(1, () =>
      withPhoto(THUMBNAILS, async (r) => {
        const all = await programsBuilt(() => untilBuilt(r));
        const idle = await withPhoto(THUMBNAILS, async (other) => {
          other.setContributedParams({ "building.gain.gain": 0.5 });
          return programsBuilt(() => untilBuilt(other));
        });
        expect(all - idle).toBe(2);
      }),
    );
  });

  it.each([
    ["stage", { ...GAIN, id: "building.broken", glsl: "c = c *;", dormantWhen: undefined }],
    ["pass", { ...PASSES, id: "building.broken", textures: [], passes: [{ iterations: 1, glsl: "c = c *;" }] }],
  ] as [string, ProcessingStageContribution][])("comes to an end for a %s that can't be built, which the frame is drawn without", async (_, broken) => {
    const logError = console.error;
    console.error = () => {};
    try {
      const without = await withPhoto(THUMBNAILS, (r) => liveFrame(r));
      const opts = { ...THUMBNAILS, stages: [...basicStages(), PASSES, GAIN, broken] };
      await onParallelDriver(1, () =>
        withPhoto(opts, async (r) => {
          r.setContributedParams({ ...BAG, "building.broken.take": 1 });
          await untilBuilt(r);
          expect(differing(liveFrame(r), without)).toBe(0);
        }),
      );
    } finally {
      console.error = logError;
    }
  });

  it("builds every link of a split program", async () => {
    const opts = { ...THUMBNAILS, stages: [...builtinStages(3), PASSES, GAIN], programLimits: { samplers: 8, rows: 170 } };
    const built = await withPhoto(opts, (r) => liveFrame(r));
    await onParallelDriver(1, () =>
      withPhoto(opts, async (r) => {
        await untilBuilt(r);
        let frame: Uint8Array | null = null;
        expect(await programsBuilt(() => (frame = liveFrame(r)))).toBe(0);
        expect(r.programLinks).toBeGreaterThan(1);
        expect(differing(frame!, built)).toBe(0);
      }),
    );
  });

  it("builds nothing on a driver that can't say when a build is done", async () => {
    const { gl } = glHarness();
    const { getExtension } = gl;
    const extension = getExtension.bind(gl);
    gl.getExtension = ((name: string) =>
      name === "KHR_parallel_shader_compile" ? null : extension(name)) as typeof gl.getExtension;
    try {
      await withPhoto(THUMBNAILS, async (r) => {
        expect(await programsBuilt(() => expect(r.frameBuilding()).toBe(false))).toBe(0);
      });
    } finally {
      gl.getExtension = getExtension;
    }
  });
});

describe("a whole frame of the live view", () => {
  it("waits for a stage still building, which the frame on screen goes without", async () => {
    const live: WebGLRendererOpts = {
      skipDormantStages: true,
      drawsViewStages: true,
      pipeline: LINEAR_PROBE_PIPELINE,
      stages: [GAIN],
    };
    await onParallelDriver(100, () =>
      withPhoto(live, (r) => {
        r.setContributedParams({});
        const before = liveFrame(r);
        r.setContributedParams({ "building.gain.gain": 0.5 });
        expect(r.dormantStages).toEqual([GAIN.id]);
        expect(differing(liveFrame(r), before)).toBe(0);
        r.render({ whole: true });
        expect(differing(canvasPixels(), before)).toBeGreaterThan(0);
        expect(r.dormantStages).toEqual([]);
      }),
    );
  });
});
