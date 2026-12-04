// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What a stage reads of core's prelude without copying core's private names:
// its whole result texel as stageResult4 and its result sampler as
// stageResultSampler, on a unit and on a layer of the shared array alike;
// slUntone, which undoes the baseline tone a RAW's decode carries; and a
// pass's readDecoded, the decoded source before that tone. Each is checked
// against the same frame drawn another way, never against scene values, which
// the probe's tone chain moves.

import { afterEach, describe, expect, it } from "vitest";
import { CURRENT_PROCESS_VERSION } from "@/catalog/types";
import type { ProcessingStageContribution, StagePass } from "@/extensions/types";
import { baselineUntone } from "../baseline-tone";
import type { WebGLRendererOpts } from "./renderer";
import type { ProcessVersion } from "./shaders";
import {
  LINEAR_PROBE_PIPELINE,
  basicStages,
  floatImage,
  glHarness,
  identityParams,
  rendererBuildError,
  withRenderer,
  worstDifference,
  type Frame,
} from "./webgl.test-support";

const W = 16;
const H = 12;
const SCENE = floatImage(W, H, (x, y) => [0.03 + (0.6 * x) / W, 0.03 + (0.6 * y) / H, 0.25]);
/** Half-float capture over a smooth tone chain. */
const CLOSE = 1e-3;

function stage(id: string, glsl: string, passes: StagePass[], over: Partial<ProcessingStageContribution> = {}): ProcessingStageContribution {
  return {
    id,
    name: id,
    phase: "scene-linear",
    reads: "source",
    glsl,
    uniforms: [{ key: "take", glslType: "float", default: 0 }],
    passes,
    ...over,
  };
}

function frame(
  stages: ProcessingStageContribution[],
  { processVersion = CURRENT_PROCESS_VERSION, opts = { pipeline: LINEAR_PROBE_PIPELINE } }: {
    processVersion?: ProcessVersion;
    opts?: WebGLRendererOpts;
  } = {},
): Frame {
  return withRenderer({ ...opts, stages: [...basicStages(), ...stages] }, (r) => {
    r.setImage(SCENE);
    r.setParams(identityParams({ processVersion }));
    r.setContributedParams(Object.fromEntries(stages.map((s) => [`${s.id}.take`, 1])));
    const f = r.captureFloatFrame();
    if (!f) throw new Error("captureFloatFrame returned null");
    return f;
  });
}

const greys = (f: Frame): number[] => {
  const out: number[] = [];
  for (let i = 0; i < f.data.length; i += 4) out.push(f.data[i]!, f.data[i + 1]!, f.data[i + 2]!);
  return out;
};

const ALPHA_PASS: StagePass = { channels: 4, glsl: "c = vec4(c.rgb, 0.375);" };

describe("stageResult4", () => {
  for (const version of [1, CURRENT_PROCESS_VERSION] as const) {
    it(`hands the inline the result's alpha on version ${version}`, () => {
      const read = frame([stage("test.four", "lin = mix(lin, vec3(stageResult4.a), take);", [ALPHA_PASS])], {
        processVersion: version,
      });
      for (const v of greys(read)) expect(v).toBeCloseTo(0.375, 3);
    });
  }

  it("keeps stageResult the result's rgb beside it", () => {
    const both = frame([stage("test.four", "lin = mix(lin, stageResult4.a > 0.3 ? stageResult : vec3(0.0), take);", [ALPHA_PASS])]);
    const three = frame([stage("test.four", "lin = mix(lin, stageResult, take);", [ALPHA_PASS])]);
    expect(worstDifference(both, three)).toBe(0);
  });

  it("names the stage's result sampler as stageResultSampler", () => {
    const fetched = frame([
      stage("test.four", "lin = mix(lin, vec3(texelFetch(stageResultSampler, ivec2(0), 0).a), take);", [ALPHA_PASS]),
    ]);
    for (const v of greys(fetched)) expect(v).toBeCloseTo(0.375, 3);
  });

  it("compiles on every process version", () => {
    const named = stage("test.four", "lin = mix(lin, stageResult * stageResult4.a, take);", [ALPHA_PASS]);
    expect(rendererBuildError({ stages: [...basicStages(), named], pipeline: LINEAR_PROBE_PIPELINE })).toBeNull();
  });
});

// Two samplers past the develop shader's own: three stages take the shared array.
const FEW_SAMPLERS = 8;

describe("stageResult4 on a layer of the shared array", () => {
  let restore: (() => void) | undefined;
  afterEach(() => {
    restore?.();
    restore = undefined;
  });

  it("reads each stage's own layer, alpha included", () => {
    const { gl } = glHarness();
    const original = gl.getParameter;
    gl.getParameter = (pname: number) =>
      pname === gl.MAX_TEXTURE_IMAGE_UNITS ? FEW_SAMPLERS : Reflect.apply(original, gl, [pname]);
    restore = () => {
      gl.getParameter = original;
    };
    const marks = [0.125, 0.25, 0.375];
    const layered = marks.map((a, i) =>
      stage(
        `layer-${i}.test`,
        `if (take > 0.5 && abs(stageResult4.a - ${a.toFixed(3)}) < 0.001) lin += vec3(0.0625);`,
        [{ channels: 4, glsl: `c = vec4(c.rgb, ${a.toFixed(3)});` }],
        { priority: 10 + i },
      ),
    );
    const idle = frame(layered.map((s) => ({ ...s, glsl: "lin += vec3(0.0);" })));
    const read = frame(layered);
    const lift = greys(read).map((v, i) => v - greys(idle)[i]!);
    for (const v of lift) expect(v).toBeGreaterThan(0.15);
  });

  it("keeps the sampler of a stage whose producer names stageResultSampler", () => {
    const { gl } = glHarness();
    const original = gl.getParameter;
    gl.getParameter = (pname: number) =>
      pname === gl.MAX_TEXTURE_IMAGE_UNITS ? FEW_SAMPLERS : Reflect.apply(original, gl, [pname]);
    restore = () => {
      gl.getParameter = original;
    };
    const others = [0, 1].map((i) =>
      stage(`layer-${i}.test`, "lin = mix(lin, stageResult, 0.0);", [{ glsl: "c = c;" }], { priority: 10 + i }),
    );
    const producing = stage("producer.test", "lin += vec3(0.0);", [ALPHA_PASS], {
      priority: 20,
      produces: [{ name: "preludeAlpha", glslType: "float", producer: "texelFetch(stageResultSampler, ivec2(0), 0).a" }],
    });
    const reader = stage("reader.test", "lin = mix(lin, vec3(isv_preludeAlpha), take);", [], {
      priority: 30,
      consumes: ["preludeAlpha"],
    });
    delete reader.passes;
    for (const v of greys(frame([...others, producing, reader]))) expect(v).toBeCloseTo(0.375, 3);
  });
});

/** Values across the baseline's range: below black, the toe, mid-tones and
 *  headroom above white. */
const TONED = [-0.1, 0.004, 0.05, 0.3, 0.6, 1.4] as const;
const vec3Of = (v: readonly number[]): string => `vec3(${v.map((x) => x.toFixed(9)).join(", ")})`;

describe("slUntone", () => {
  for (const version of [1, CURRENT_PROCESS_VERSION] as const) {
    it(`lands where baselineUntone does in the develop program, version ${version}`, () => {
      for (const at of [TONED.slice(0, 3), TONED.slice(3)]) {
        const gpu = frame([stage("test.untone", `lin = mix(lin, slUntone(${vec3Of(at)}), take);`, [{ glsl: "c = c;" }])], {
          processVersion: version,
        });
        const cpu = frame(
          [stage("test.untone", `lin = mix(lin, ${vec3Of(at.map(baselineUntone))}, take);`, [{ glsl: "c = c;" }])],
          { processVersion: version },
        );
        expect(worstDifference(gpu, cpu)).toBeLessThan(CLOSE);
      }
    });
  }

  it("lands where baselineUntone does in a pass", () => {
    for (const at of [TONED.slice(0, 3), TONED.slice(3)]) {
      const gpu = frame([stage("test.untone", "lin = mix(lin, stageResult, take);", [{ glsl: `c = slUntone(${vec3Of(at)});` }])]);
      const cpu = frame([
        stage("test.untone", "lin = mix(lin, stageResult, take);", [{ glsl: `c = ${vec3Of(at.map(baselineUntone))};` }]),
      ]);
      expect(worstDifference(gpu, cpu)).toBeLessThan(CLOSE);
    }
  });

  it("is undone by baselineTone", () => {
    const round = frame([stage("test.untone", "lin = mix(lin, baselineTone(slUntone(lin)), take);", [{ glsl: "c = c;" }])]);
    const plain = frame([stage("test.untone", "lin = mix(lin, lin, take);", [{ glsl: "c = c;" }])]);
    expect(worstDifference(round, plain)).toBeLessThan(CLOSE);
  });
});

// The default display transform keeps the RAW baseline, so the first read of
// a float source carries baselineTone.
const BASELINE = { opts: {} } as const;

describe("readDecoded in a pass", () => {
  const reader = (reads: "source" | "current", glsl: string) =>
    stage("test.decoded", "lin = mix(lin, stageResult, take);", [{ glsl }], { reads });

  it("reads the decode under the baseline the first read carries", () => {
    const decoded = frame([reader("source", "c = readDecoded(vUv);")], BASELINE);
    const untoned = frame([reader("source", "c = slUntone(c);")], BASELINE);
    expect(worstDifference(decoded, untoned)).toBeLessThan(CLOSE);
    const retoned = frame([reader("source", "c = baselineTone(readDecoded(vUv));")], BASELINE);
    const first = frame([reader("source", "c = c;")], BASELINE);
    expect(worstDifference(retoned, first)).toBeLessThan(CLOSE);
  });

  it("differs from the first read while the baseline is on", () => {
    const decoded = frame([reader("source", "c = readDecoded(vUv);")], BASELINE);
    const first = frame([reader("source", "c = c;")], BASELINE);
    expect(worstDifference(decoded, first)).toBeGreaterThan(0.01);
  });

  it("reads it on any draw, whatever the stage reads", () => {
    const later = frame(
      [{ ...reader("current", "c *= 3.0;"), passes: [{ glsl: "c *= 3.0;" }, { glsl: "c = readDecoded(vUv);" }] }],
      BASELINE,
    );
    const source = frame([reader("source", "c = readDecoded(vUv);")], BASELINE);
    expect(worstDifference(later, source)).toBe(0);
  });

  it("is readSource where the display transform owns the baseline", () => {
    const decoded = frame([reader("source", "c = readDecoded(vUv);")]);
    const source = frame([reader("source", "c = readSource(vUv);")]);
    expect(worstDifference(decoded, source)).toBe(0);
  });
});
