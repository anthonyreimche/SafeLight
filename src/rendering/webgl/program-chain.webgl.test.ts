// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A stage set past the shader's limits is drawn by a chain of programs
// (program-chain.ts). The chain must draw what the one program draws: the same
// photo and settings, split where WebGLRendererOpts.programLimits forces it,
// against the same set drawn whole.

import { describe, expect, it } from "vitest";
import { CURRENT_PROCESS_VERSION, defaultMaskAdjustments, type DevelopParams, type Mask } from "@/catalog/types";
import type { ProcessingStageContribution } from "@/extensions/types";
import type { WebGLRenderer, WebGLRendererOpts } from "./renderer";
import {
  LINEAR_PROBE_PIPELINE,
  builtinStages,
  floatImage,
  glHarness,
  identityParams,
  markerStage,
  pixelAt,
  takingStages,
  withRenderer,
  worstDifference,
  type Frame,
} from "./webgl.test-support";

const SOURCE = floatImage(16, 12, (x, y) => [0.05 + x / 20, 0.1 + y / 16, 0.4 - x / 50]);

const DECODE: ProcessingStageContribution = {
  id: "chain-decode.test",
  name: "Decode",
  phase: "decode",
  glsl: "lin *= 1.0 + amt;",
  uniforms: [{ key: "amt", glslType: "float", default: 0 }],
  produces: [{ name: "chainMark", glslType: "vec2", producer: "lin.rg" }],
};

const SCENE: ProcessingStageContribution = {
  id: "chain-scene.test",
  name: "Scene",
  phase: "scene-linear",
  glsl: "lin = mix(lin, lin.gbr, amt);",
  uniforms: [{ key: "amt", glslType: "float", default: 0 }],
  mask: { maskable: true },
};

// Reads the image as the stages ahead of it leave it, a neighbour each way.
const READER: ProcessingStageContribution = {
  id: "chain-read.test",
  name: "Reader",
  phase: "scene-linear",
  priority: 200,
  reads: "current",
  glsl: "lin = mix(lin, stageResult, amt);",
  uniforms: [{ key: "amt", glslType: "float", default: 0 }],
  passes: [{ glsl: "c = 0.5 * (readPrev(vUv + vec2(uTexel.x, 0.0)) + readPrev(vUv - vec2(uTexel.x, 0.0)));" }],
};

const DISPLAY: ProcessingStageContribution = {
  id: "chain-display.test",
  name: "Display",
  phase: "display-adjust",
  glsl: "c = c * vec3(1.0, 1.0 - amt, 1.0 + amt);",
  uniforms: [{ key: "amt", glslType: "float", default: 0 }],
  mask: { maskable: true },
};

const EFFECT: ProcessingStageContribution = {
  id: "chain-fx.test",
  name: "Effect",
  phase: "effects",
  glsl: "c += vec3(isv_chainMark, 0.0) * amt;",
  uniforms: [{ key: "amt", glslType: "float", default: 0 }],
  consumes: ["chainMark"],
};

const EXTRA = [DECODE, SCENE, READER, DISPLAY, EFFECT];

const BAG: Record<string, unknown> = {
  "chain-decode.test.amt": 0.2,
  "chain-scene.test.amt": 0.3,
  "chain-read.test.amt": 0.6,
  "chain-display.test.amt": 0.15,
  "chain-fx.test.amt": 0.05,
};

const MASK: Mask = {
  id: "m1",
  name: "m1",
  visible: true,
  invert: false,
  opacity: 80,
  adj: { ...defaultMaskAdjustments(), exposure: 40, contrast: 30, saturation: -40 },
  panels: [],
  components: [{ id: "lin", kind: "linear", mode: "add", invert: false, linear: { x0: 0.2, y0: 0, x1: 0.8, y1: 0 } }],
  bag: { "chain-scene.test.amt": 0.8, "chain-display.test.amt": -0.3 },
};

const PARAMS: Partial<DevelopParams> = {
  processVersion: CURRENT_PROCESS_VERSION,
  exposure: 0.3,
  contrast: 20,
  clarity: 25,
  masks: [MASK],
};

// Below every unit's cost: each stretch of main() gets a link of its own.
const TIGHT: WebGLRendererOpts["programLimits"] = { samplers: 8, rows: 170 };

function draw<T>(opts: WebGLRendererOpts, params: Partial<DevelopParams>, fn: (r: WebGLRenderer) => T): T {
  return withRenderer({ stages: [...builtinStages(3), ...EXTRA], ...opts }, (r) => {
    r.setImage(SOURCE);
    r.setContributedParams(BAG);
    r.setParams(identityParams(params));
    return fn(r);
  });
}

function capture(r: WebGLRenderer): Frame {
  const frame = r.captureFloatFrame();
  if (!frame) throw new Error("captureFloatFrame returned null");
  return frame;
}

// The carry is RGBA16F: a value crossing a cut keeps 11 bits of mantissa,
// half a step of which is 2.4e-4 of the value.
const HALF = 1e-3;

// A context with too few draw buffers for a cut's carry with the colour's low
// part (SwiftShader draws to 6) carries the colour whole there, rounded to
// half precision once more at each such cut.
const WHOLE = 2e-3;
const measureTolerance = (): number => {
  const { gl } = glHarness();
  return gl.getParameter(gl.MAX_DRAW_BUFFERS) >= 8 ? HALF : WHOLE;
};

/** The worst difference of `b` from `a`, relative to the value where it is
 *  past 1: a scene measurement holds values past 1, which the carry keeps to a
 *  share of themselves. */
function worstRelative(a: Frame, b: Frame): number {
  let worst = 0;
  for (let i = 0; i < a.data.length; i++) {
    if (i % 4 === 3) continue;
    worst = Math.max(worst, Math.abs(a.data[i] - b.data[i]) / Math.max(1, Math.abs(a.data[i])));
  }
  return worst;
}

/** Counts binds of a texture deleted on the shared context until restored. */
function deletedBinds(): { count(): number; restore(): void } {
  const { gl } = glHarness();
  const deleted = new WeakSet<WebGLTexture>();
  let binds = 0;
  const { deleteTexture, bindTexture } = gl;
  gl.deleteTexture = (tex) => {
    if (tex) deleted.add(tex);
    deleteTexture.call(gl, tex);
  };
  gl.bindTexture = (target, tex) => {
    if (tex && deleted.has(tex)) binds++;
    bindTexture.call(gl, target, tex);
  };
  return {
    count: () => binds,
    restore() {
      gl.deleteTexture = deleteTexture;
      gl.bindTexture = bindTexture;
    },
  };
}

describe("a develop program drawn as a chain", () => {
  it("draws what the one program draws", () => {
    const whole = draw({}, PARAMS, (r) => [capture(r), r.programLinks] as const);
    const split = draw({ programLimits: TIGHT }, PARAMS, (r) => [capture(r), r.programLinks] as const);
    expect(whole[1]).toBe(1);
    expect(split[1]).toBeGreaterThan(3);
    expect(worstDifference(whole[0], split[0])).toBeLessThan(HALF);
  });

  it("changes the frame where the stages do", () => {
    const off = draw({ programLimits: TIGHT }, { ...PARAMS, masks: [] }, (r) => {
      r.setContributedParams({});
      return capture(r);
    });
    const on = draw({ programLimits: TIGHT }, PARAMS, capture);
    expect(worstDifference(off, on)).toBeGreaterThan(0.05);
  });

  it("measures the scene and the decode as the one program does", () => {
    for (const point of ["scene", "decode", "mask"] as const) {
      const whole = draw({}, PARAMS, (r) => r.readFloatFrame(point));
      const split = draw({ programLimits: TIGHT }, PARAMS, (r) => r.readFloatFrame(point));
      if (!whole || !split) throw new Error(`no ${point} frame`);
      expect(worstRelative(whole, split), point).toBeLessThan(measureTolerance());
    }
  });

  it("draws a retouched photo's patch with the link that holds the retouch", () => {
    const retouched: Partial<DevelopParams> = {
      ...PARAMS,
      retouch: [
        {
          id: "spot",
          shape: "circle",
          mode: "clone",
          visible: true,
          dstX: 0.6,
          dstY: 0.5,
          srcX: 0.2,
          srcY: 0.3,
          radius: 0.25,
          feather: 20,
          opacity: 100,
        },
      ],
    };
    const plain = draw({ programLimits: TIGHT }, PARAMS, capture);
    const whole = draw({}, retouched, capture);
    const split = draw({ programLimits: TIGHT }, retouched, capture);
    expect(worstDifference(plain, split)).toBeGreaterThan(0.05);
    expect(worstDifference(whole, split)).toBeLessThan(HALF);
  });

  it("measures a dormant stage's input where the stage would run", () => {
    const dormant = (id: string, priority: number): ProcessingStageContribution => ({
      id,
      name: id,
      phase: "scene-linear",
      priority,
      glsl: "lin *= gain;",
      uniforms: [{ key: "gain", glslType: "float", default: 1 }],
      dormantWhen: { gain: 1 },
    });
    // Last of the scene-linear stages, and first of them.
    for (const stage of [dormant("chain-late.test", 900), dormant("chain-early.test", 1)]) {
      const measure = (opts: WebGLRendererOpts) =>
        withRenderer({ stages: [...builtinStages(3), ...EXTRA, stage], skipDormantStages: true, ...opts }, (r) => {
          r.setImage(SOURCE);
          r.setContributedParams(BAG);
          r.setParams(identityParams(PARAMS));
          r.render();
          expect(r.dormantStages).toContain(stage.id);
          const frame = r.readFloatFrame("stage-input", Infinity, undefined, stage.id);
          if (!frame) throw new Error(`no input frame for ${stage.id}`);
          return [frame, r.programLinks] as const;
        });
      const whole = measure({});
      const split = measure({ programLimits: TIGHT });
      expect(split[1]).toBeGreaterThan(3);
      expect(worstRelative(whole[0], split[0]), stage.id).toBeLessThan(HALF);
    }
  });

  it("draws in bands of rows what it draws whole", () => {
    const whole = draw({}, PARAMS, capture);
    const banded = draw({ programLimits: TIGHT, maxCarryRows: 5 }, PARAMS, capture);
    expect(worstDifference(whole, banded)).toBeLessThan(HALF);
  });

  it("draws a frame owed in bands of rows as one drawn whole, whatever its carry holds", () => {
    const codes = (opts: WebGLRendererOpts) => draw({ programLimits: TIGHT, ...opts }, PARAMS, (r) => r.captureCodes16()!.data);
    const whole = codes({});
    for (const maxCarryRows of [3, 4, 64]) {
      const banded = codes({ exportBandRows: 4, maxCarryRows });
      expect(banded.filter((v, i) => v !== whole[i]), `a carry of ${maxCarryRows} rows`).toHaveLength(0);
    }
  });

  it("draws in bands when the GPU refuses a carry of the whole frame", () => {
    const { gl } = glHarness();
    const texStorage3D = gl.texStorage3D;
    const heights: number[] = [];
    // A carry past 4 rows is refused, as a driver out of memory refuses it
    // (an invalid size raises the error an allocation would). The carry is the
    // only one-level RGBA16F array with more than one layer drawn at 12 rows.
    gl.texStorage3D = (target, levels, format, width, height, depth) => {
      const carry = format === gl.RGBA16F && levels === 1 && depth > 1;
      if (carry) heights.push(height);
      texStorage3D.call(gl, target, levels, format, carry && height > 4 ? 0 : width, height, depth);
    };
    try {
      const whole = draw({}, PARAMS, capture);
      const split = draw({ programLimits: TIGHT }, PARAMS, capture);
      expect(heights.some((h) => h > 4)).toBe(true);
      expect(heights.some((h) => h <= 4)).toBe(true);
      expect(worstDifference(whole, split)).toBeLessThan(HALF);
    } finally {
      gl.texStorage3D = texStorage3D;
    }
  });

  it("gives each result a texture of its own where one array would be too large", () => {
    const markers = Array.from({ length: 20 }, (_, i) => markerStage(i, 0.01));
    const frame = (opts: WebGLRendererOpts) =>
      withRenderer({ stages: markers, pipeline: LINEAR_PROBE_PIPELINE, ...opts }, (r) => {
        r.setImage(SOURCE);
        r.setContributedParams(takingStages(markers));
        r.setParams(identityParams({ processVersion: CURRENT_PROCESS_VERSION }));
        return [capture(r), r.programLinks, [...r.overflowedStages]] as const;
      });
    const plain = withRenderer({ stages: [], pipeline: LINEAR_PROBE_PIPELINE }, (r) => {
      r.setImage(SOURCE);
      r.setParams(identityParams({ processVersion: CURRENT_PROCESS_VERSION }));
      return capture(r);
    });
    // Past the array's size: a texture each, and the samplers split into
    // links. ANGLE on Direct3D takes 16 samplers a program, SwiftShader more,
    // and only a set past what a program takes shares an array.
    const limits = { samplers: 16, rows: 4096 };
    const shared = frame({});
    const own = frame({ programLimits: limits, resultArrayBytes: 1 });
    expect(own[1]).toBeGreaterThan(1);
    expect(own[2]).toEqual([]);
    // Every marker found its own result.
    expect(pixelAt(own[0], 3, 3)[0] - pixelAt(plain, 3, 3)[0]).toBeCloseTo(0.2, 2);
    expect(worstDifference(shared[0], own[0])).toBeLessThan(HALF);
  });

  // Each link numbers its texture units from the same first free one, and a
  // unit holds one texture at a time: a link drawn with the textures the last
  // link bound reads another stage's table.
  it("draws each link with its own stages' textures", () => {
    const STEP = 0.01;
    const mark = (i: number): number => (i + 1) * 10;
    const tables: ProcessingStageContribution[] = Array.from({ length: 20 }, (_, i) => ({
      id: `chain-table-${i}.test`,
      name: `Table ${i}`,
      phase: "scene-linear",
      priority: 10 + i,
      glsl: `if (abs(texelFetch(tbl, ivec2(0), 0).r * 255.0 - ${mark(i)}.0) < 0.5) lin += vec3(${STEP});`,
      uniforms: [],
      textures: [{ key: "tbl", kind: "lut", format: "rgba8" }],
    }));
    const steps = (opts: WebGLRendererOpts) =>
      withRenderer({ stages: tables, pipeline: LINEAR_PROBE_PIPELINE, ...opts }, (r) => {
        r.setImage(SOURCE);
        r.setParams(identityParams({ processVersion: CURRENT_PROCESS_VERSION }));
        r.setStageTextures(
          Object.fromEntries(
            tables.map((s, i) => [`${s.id}.tbl`, { data: new Uint8Array([mark(i), 0, 0, 255]), width: 1, height: 1, format: "rgba8", version: 1 }]),
          ),
        );
        const lit = pixelAt(capture(r), 3, 3)[1];
        return [lit, r.programLinks] as const;
      });
    const whole = steps({});
    const split = steps({ programLimits: { samplers: 16, rows: 4096 } });
    expect(split[1]).toBeGreaterThan(1);
    expect(split[0]).toBeCloseTo(whole[0], 3);
  });

  // Each link's textures are bound again before its draw from what the frame
  // bound last. A stage idle on the next photo has no result that frame, and
  // its last one goes with the photo it was drawn for: binding it again warned
  // "bindTexture: attempt to use a deleted object" on every link.
  it("binds no texture it has deleted after a stage goes idle on the next photo", () => {
    const resulting: ProcessingStageContribution = {
      id: "chain-result.test",
      name: "Result",
      phase: "scene-linear",
      glsl: "lin = mix(lin, stageResult, amt);",
      uniforms: [{ key: "amt", glslType: "float", default: 0 }],
      passes: [{ glsl: "c = vec3(0.75);" }],
      dormantWhen: { amt: 0 },
    };
    const binds = deletedBinds();
    try {
      withRenderer({ stages: [...builtinStages(3), ...EXTRA, resulting], programLimits: TIGHT }, (r) => {
        r.setImage(SOURCE);
        r.setContributedParams({ ...BAG, "chain-result.test.amt": 0.5 });
        r.setParams(identityParams(PARAMS));
        r.render();
        expect(r.programLinks).toBeGreaterThan(1);
        r.setImage(floatImage(16, 12, (x) => [0.3, 0.2 + x / 40, 0.1]));
        r.setContributedParams(BAG);
        r.render();
        r.computeHistogram();
      });
    } finally {
      binds.restore();
    }
    expect(binds.count()).toBe(0);
  });

  it("binds no stage texture it has let go of when the histogram redraws the frame", () => {
    const table: ProcessingStageContribution = {
      id: "chain-table.test",
      name: "Table",
      phase: "scene-linear",
      glsl: "lin += texelFetch(tbl, ivec2(0), 0).rgb * 0.01;",
      uniforms: [],
      textures: [{ key: "tbl", kind: "lut", format: "rgba8" }],
    };
    const binds = deletedBinds();
    try {
      withRenderer({ stages: [...builtinStages(3), ...EXTRA, table], programLimits: TIGHT }, (r) => {
        r.setImage(SOURCE);
        r.setContributedParams(BAG);
        r.setParams(identityParams(PARAMS));
        r.setStageTextures({
          "chain-table.test.tbl": { data: new Uint8Array([40, 0, 0, 255]), width: 1, height: 1, format: "rgba8", version: 1 },
        });
        r.render();
        expect(r.programLinks).toBeGreaterThan(1);
        r.setStageTextures({});
        r.computeHistogram();
      });
    } finally {
      binds.restore();
    }
    expect(binds.count()).toBe(0);
  });

  it("splits only past the limits", () => {
    const roomy = draw({ programLimits: { samplers: 16, rows: 4096 } }, PARAMS, (r) => {
      capture(r);
      return r.programLinks;
    });
    expect(roomy).toBe(1);
  });

  it("measures the histogram of the frame it draws", () => {
    const whole = draw({}, PARAMS, (r) => {
      r.render();
      return r.computeHistogram();
    });
    const split = draw({ programLimits: TIGHT }, PARAMS, (r) => {
      r.render();
      return r.computeHistogram();
    });
    const moved = whole.luma.reduce((n, count, i) => n + Math.abs(count - split.luma[i]), 0);
    expect(moved).toBeLessThanOrEqual(whole.luma.reduce((n, c) => n + c, 0) * 0.05);
  });
});
