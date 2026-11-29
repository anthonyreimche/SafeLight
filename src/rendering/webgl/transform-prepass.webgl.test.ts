// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A display transform's pre-pass (PipelineContribution.prepass) on the real
// renderer: its passes read the image as edited up to the transform, bind the
// transform's params, and hand their result to pipelineToDisplay as
// slTransformPass at the pixel; it runs only while the photo renders with that
// transform, and not while its dormantWhen holds.

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { CURRENT_PROCESS_VERSION } from "@/catalog/types";
import { resolvePipelineFor } from "@/extensions/pipelines";
import { registerPipeline, unregisterExtension } from "@/extensions/registry";
import type { PipelineContribution, ProcessingStageContribution, StageSpace } from "@/extensions/types";
import type { WebGLRenderer } from "./renderer";
import {
  builtinStages,
  floatImage,
  freshContext,
  glHarness,
  identityParams,
  pixelAt,
  rendererBuildError,
  toHalf,
  withRenderer,
} from "./webgl.test-support";

const EXT = "test-transform-prepass";
const AS_DRAWN: StageSpace = { encoding: "perceptual", primaries: "rec709" };
const W = 8;
const H = 4;
// Every pixel its own colour, so a result read at the wrong place shows.
const source = (x: number, y: number): [number, number, number] => [0.05 + x * 0.05, 0.1 + y * 0.1, 0.3];
const IMAGE = floatImage(W, H, source);

// The passes rotate the channels and scale by `k`; the transform draws their
// result while `use` is on and they run (k isn't 0), its own input otherwise.
const ROTATE: PipelineContribution = {
  id: "test.prepass",
  name: "Pre-pass",
  glsl: "vec3 pipelineToDisplay(vec3 lin) { return use && k != 0.0 ? slTransformPass : lin; }",
  skipBaseCurve: true,
  skipToneShoulder: true,
  params: [
    { key: "use", glslType: "bool", default: true },
    { key: "k", glslType: "float", default: 1 },
  ],
  prepass: {
    passes: [{ glsl: "c = vec3(c.g, c.b, c.r) * k;", uniforms: [{ key: "k", glslType: "float", default: 1 }] }],
    dormantWhen: { k: 0 },
  },
};

// A box blur over the row: each result reads its neighbours.
const BLUR: PipelineContribution = {
  id: "test.prepass-blur",
  name: "Pre-pass blur",
  glsl: "vec3 pipelineToDisplay(vec3 lin) { return slTransformPass; }",
  skipBaseCurve: true,
  skipToneShoulder: true,
  prepass: {
    passes: [
      {
        glsl: `vec3 s = vec3(0.0);
  for (int i = -1; i <= 1; i++) s += texelFetch(uPrevPass, clamp(ivec2(gl_FragCoord.xy) + ivec2(i, 0), ivec2(0), textureSize(uPrevPass, 0) - 1), 0).rgb;
  c = s / 3.0;`,
      },
    ],
  },
};

// A derived vec4 reaches its pass: the transform's own GLSL reads the same value.
const TINT = { key: "tint", glslType: "vec4" as const, default: [1, 1, 1, 0] };
const DERIVED: PipelineContribution = {
  id: "test.prepass-derived",
  name: "Pre-pass derived",
  glsl: "vec3 pipelineToDisplay(vec3 lin) { return slTransformPass; }",
  skipBaseCurve: true,
  skipToneShoulder: true,
  derive: { uniforms: [TINT], fn: () => ({}) },
  prepass: { passes: [{ glsl: "c = c * tint.rgb + vec3(tint.a);", uniforms: [TINT] }] },
};

// A derived float its pass multiplies by, and its dormantWhen tests.
const GAIN = { key: "gain", glslType: "float" as const, default: 1 };
const DERIVED_DORMANT: PipelineContribution = {
  id: "test.prepass-derived-dormant",
  name: "Pre-pass derived dormant",
  glsl: "vec3 pipelineToDisplay(vec3 lin) { return gain != 0.0 ? slTransformPass : lin; }",
  skipBaseCurve: true,
  skipToneShoulder: true,
  derive: { uniforms: [GAIN], fn: () => ({}) },
  prepass: { passes: [{ glsl: "c *= gain;", uniforms: [GAIN] }], dormantWhen: { gain: 0 } },
};

// Six draws over two banks, whole at draws 0, 1 and 5. Draw 2 writes a block
// into bank 0 that no later region of bank 0 covers; draw 5, three draws on,
// reads it back from bank 0 beside what draw 0 left elsewhere in that bank and
// what draws 3 and 4 passed through bank 1 and back to bank 0.
const BANKS: PipelineContribution = {
  id: "test.prepass-banks",
  name: "Pre-pass banks",
  glsl: "vec3 pipelineToDisplay(vec3 lin) { return slTransformPass; }",
  skipBaseCurve: true,
  skipToneShoulder: true,
  prepass: {
    passes: [
      {
        channels: 4,
        iterations: 6,
        glsl: `if (uPassIndex < 2) c = vec4(0.25);
  else if (uPassIndex == 2) c = vec4(0.75);
  else if (uPassIndex == 3) c = vec4(fetchPrev4(ivec2(0, 0)).x * 0.5);
  else if (uPassIndex == 4) c = vec4(fetchPrev4(ivec2(4, 0)).x);
  else c = vec4(fetchPrev4(ivec2(0, 0)).x, fetchPrev4(ivec2(3, 3)).x, fetchPrev4(ivec2(4, 1)).x, 1.0);`,
        region: `if (uPassIndex == 2) return ivec4(0, 0, 2, 2);
  if (uPassIndex == 3) return ivec4(4, 0, 5, 1);
  if (uPassIndex == 4) return ivec4(4, 1, 5, 2);
  return ivec4(0, 0, 1 << 20, 1 << 20);`,
      },
    ],
  },
};

const PLAIN: PipelineContribution = {
  id: "test.plain",
  name: "Plain",
  glsl: "vec3 pipelineToDisplay(vec3 lin) { return lin; }",
  skipBaseCurve: true,
  skipToneShoulder: true,
};

// A scene-linear stage ahead of the transform: the passes must see its edit.
const DOUBLE: ProcessingStageContribution = {
  id: "test.double",
  name: "Double",
  phase: "scene-linear",
  glsl: "lin *= gain;",
  uniforms: [{ key: "gain", glslType: "float", default: 1 }],
};

// Its own GLSL doesn't build (an undeclared name); its pre-pass does.
const BROKEN_GLSL: PipelineContribution = {
  ...ROTATE,
  id: "test.prepass-broken-glsl",
  glsl: "vec3 pipelineToDisplay(vec3 lin) { return slTransformPass * notDeclared; }",
  params: undefined,
  prepass: { passes: [{ glsl: "c = c * 2.0;" }] },
};

// Its pass doesn't build; its own GLSL does.
const BROKEN_PASS: PipelineContribution = {
  ...PLAIN,
  id: "test.prepass-broken-pass",
  glsl: "vec3 pipelineToDisplay(vec3 lin) { return slTransformPass; }",
  prepass: { passes: [{ glsl: "c = notDeclaredEither;" }] },
};

// Draws whether slTransformPass holds its passes' result: red while it does,
// green while it doesn't.
const VALID_RGB = [0.75, 0, 0];
const INVALID_RGB = [0, 0.75, 0];
const VALIDITY: PipelineContribution = {
  id: "test.prepass-valid",
  name: "Pre-pass validity",
  glsl: "vec3 pipelineToDisplay(vec3 lin) { return slTransformPassValid ? vec3(0.75, 0.0, 0.0) : vec3(0.0, 0.75, 0.0); }",
  skipBaseCurve: true,
  skipToneShoulder: true,
  params: [{ key: "k", glslType: "float", default: 1 }],
  prepass: {
    passes: [{ glsl: "c *= k;", uniforms: [{ key: "k", glslType: "float", default: 1 }] }],
    dormantWhen: { k: 0 },
  },
};

// A prepass stage of its own, ahead of the transform: while it runs, the
// ping-pong pair is there before the transform's pre-pass asks for anything.
const AHEAD: ProcessingStageContribution = {
  id: "test.ahead",
  name: "Ahead",
  phase: "scene-linear",
  glsl: "lin = mix(lin, stageResult, on);",
  uniforms: [{ key: "on", glslType: "float", default: 0 }],
  passes: [{ glsl: "c = c;" }],
};

beforeAll(() => {
  for (const c of [ROTATE, BLUR, DERIVED, DERIVED_DORMANT, BANKS, PLAIN, BROKEN_GLSL, BROKEN_PASS, VALIDITY]) {
    registerPipeline(EXT, c);
  }
});
afterAll(() => unregisterExtension(EXT));

const half = (v: number) => toHalf(v);

function frame(
  r: WebGLRenderer,
  id: string,
  bag: Record<string, unknown> = {},
): (x: number, y: number) => [number, number, number] {
  r.setActivePipeline(resolvePipelineFor(id));
  r.setParams(identityParams({ processVersion: CURRENT_PROCESS_VERSION, displayTransform: id }));
  r.setContributedParams(bag);
  const f = r.readFloatFrame("pre-output", Infinity, AS_DRAWN);
  if (!f) throw new Error("readFloatFrame returned null");
  return (x, y) => {
    const p = pixelAt(f, x, y);
    return [p[0], p[1], p[2]];
  };
}

function expectNear(got: readonly number[], want: readonly number[], what: string): void {
  got.forEach((v, i) => expect(Math.abs(v - want[i]), `${what} ch ${i}: ${v} vs ${want[i]}`).toBeLessThan(2e-3));
}

describe("a display transform's pre-pass", () => {
  it("compiles beside the built-in stages", () => {
    expect(rendererBuildError({ stages: builtinStages(), pipeline: resolvePipelineFor(ROTATE.id) })).toBeNull();
  });

  it("hands pipelineToDisplay the passes' result at each pixel", () => {
    withRenderer({ stages: [], pipeline: resolvePipelineFor(ROTATE.id) }, (r) => {
      r.setImage(IMAGE);
      const at = frame(r, ROTATE.id);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const [s0, s1, s2] = source(x, y).map(half);
          expectNear(at(x, y), [s1, s2, s0], `pixel ${x},${y}`);
        }
      }
    });
  });

  it("binds the transform's params in its passes", () => {
    withRenderer({ stages: [], pipeline: resolvePipelineFor(ROTATE.id) }, (r) => {
      r.setImage(IMAGE);
      const at = frame(r, ROTATE.id, { [`${ROTATE.id}.k`]: 3 });
      const [s0, s1, s2] = source(2, 1).map(half);
      expectNear(at(2, 1), [3 * s1, 3 * s2, 3 * s0], "k = 3");
    });
  });

  it("binds a derived uniform to a pass uniform of its key and type", () => {
    withRenderer({ stages: [], pipeline: resolvePipelineFor(DERIVED.id) }, (r) => {
      r.setImage(IMAGE);
      const [s0, s1, s2] = source(2, 1).map(half);
      const derived = (v: number[]) => ({ [`${DERIVED.id}#tint`]: v });
      expectNear(frame(r, DERIVED.id, derived([2, 3, 4, 0.5]))(2, 1), [2 * s0 + 0.5, 3 * s1 + 0.5, 4 * s2 + 0.5], "tint");
      expectNear(frame(r, DERIVED.id)(2, 1), [s0, s1, s2], "the default, without an entry");
    });
  });

  it("draws the pass again when the derived value changes, and not when it doesn't", () => {
    withRenderer({ stages: [], pipeline: resolvePipelineFor(DERIVED.id) }, (r) => {
      r.setImage(IMAGE);
      const derived = (v: number[]) => ({ [`${DERIVED.id}#tint`]: v });
      const [s0, s1, s2] = source(6, 3).map(half);
      expectNear(frame(r, DERIVED.id, derived([2, 2, 2, 0]))(6, 3), [2 * s0, 2 * s1, 2 * s2], "first");
      const draws = vi.spyOn(glHarness().gl, "drawArrays");
      try {
        expectNear(frame(r, DERIVED.id, derived([2, 2, 2, 0]))(6, 3), [2 * s0, 2 * s1, 2 * s2], "same value");
        const same = draws.mock.calls.length;
        expectNear(frame(r, DERIVED.id, derived([3, 3, 3, 0]))(6, 3), [3 * s0, 3 * s1, 3 * s2], "new value");
        expect(draws.mock.calls.length - same).toBeGreaterThan(same);
      } finally {
        draws.mockRestore();
      }
    });
  });

  it("goes dormant on a derived value its dormantWhen names", () => {
    withRenderer({ stages: [], pipeline: resolvePipelineFor(DERIVED_DORMANT.id), skipDormantStages: true }, (r) => {
      r.setImage(IMAGE);
      const key = `${DERIVED_DORMANT.id}#gain`;
      const lin = source(3, 2).map(half);
      expectNear(frame(r, DERIVED_DORMANT.id, { [key]: 0 })(3, 2), lin, "dormant: the transform's input");
      expect(r.dormantStages).toEqual([DERIVED_DORMANT.id]);
      expectNear(frame(r, DERIVED_DORMANT.id, { [key]: 2 })(3, 2), lin.map((v) => 2 * v), "awake");
      expect(r.awakeStages).toEqual([DERIVED_DORMANT.id]);
    });
  });

  it("keeps what a draw wrote into one bank readable by later draws that read it, where no later region covers it", () => {
    withRenderer({ stages: [], pipeline: resolvePipelineFor(BANKS.id) }, (r) => {
      r.setImage(IMAGE);
      const at = frame(r, BANKS.id);
      expectNear(at(1, 1), [0.75, 0.25, 0.375], "block, draw 0's texels, the relayed copy");
      expectNear(at(6, 2), [0.75, 0.25, 0.375], "the same everywhere: the last draw is whole");
    });
  });

  it("reads the image as edited up to the transform", () => {
    withRenderer({ stages: [DOUBLE], pipeline: resolvePipelineFor(ROTATE.id) }, (r) => {
      r.setImage(IMAGE);
      const at = frame(r, ROTATE.id, { [`${DOUBLE.id}.gain`]: 2 });
      const [s0, s1, s2] = source(5, 2).map(half);
      expectNear(at(5, 2), [2 * s1, 2 * s2, 2 * s0], "after a stage doubling the image");
    });
  });

  it("reads its neighbours, at the source's resolution", () => {
    withRenderer({ stages: [], pipeline: resolvePipelineFor(BLUR.id) }, (r) => {
      r.setImage(IMAGE);
      const at = frame(r, BLUR.id);
      const want = [0, 1, 2].map((c) => [3, 4, 5].reduce((s, x) => s + half(source(x, 1)[c]), 0) / 3);
      expectNear(at(4, 1), want, "the mean of three");
    });
  });

  it("leaves its stage out of the live view while its dormantWhen holds", () => {
    withRenderer({ stages: [], pipeline: resolvePipelineFor(ROTATE.id), skipDormantStages: true }, (r) => {
      r.setImage(IMAGE);
      const lin = source(3, 2).map(half);
      expectNear(frame(r, ROTATE.id, { [`${ROTATE.id}.k`]: 0 })(3, 2), lin, "dormant: the transform's input");
      expect(r.dormantStages).toEqual([ROTATE.id]);
      const [s0, s1, s2] = lin;
      expectNear(frame(r, ROTATE.id, { [`${ROTATE.id}.k`]: 1 })(3, 2), [s1, s2, s0], "awake");
      expect(r.awakeStages).toEqual([ROTATE.id]);
    });
  });

  it("goes with its transform when the photo switches to another", () => {
    withRenderer({ stages: [], pipeline: resolvePipelineFor(ROTATE.id) }, (r) => {
      r.setImage(IMAGE);
      const [s0, s1, s2] = source(1, 3).map(half);
      expectNear(frame(r, ROTATE.id)(1, 3), [s1, s2, s0], "with the pre-pass");
      expectNear(frame(r, PLAIN.id)(1, 3), [s0, s1, s2], "another transform");
      expectNear(frame(r, ROTATE.id)(1, 3), [s1, s2, s0], "back again");
    });
  });

  // A pick that isn't registered renders with the built-in.
  const BUILT_IN = "test.not-registered";

  it("falls back to the built-in when its own GLSL doesn't build, blaming no stage", () => {
    const reported: string[] = [];
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      withRenderer(
        { stages: [], pipeline: resolvePipelineFor(BROKEN_GLSL.id), onStageQuarantined: (q) => reported.push(q.stageId) },
        (r) => {
          r.setImage(IMAGE);
          const builtIn = frame(r, BUILT_IN)(2, 2);
          expectNear(frame(r, BROKEN_GLSL.id)(2, 2), builtIn, "the built-in");
        },
      );
    } finally {
      error.mockRestore();
    }
    expect(reported).toEqual([]);
  });

  it("draws with the built-in while its pre-pass doesn't build, blaming no stage", () => {
    const reported: string[] = [];
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      withRenderer(
        { stages: [], pipeline: resolvePipelineFor(BROKEN_PASS.id), onStageQuarantined: (q) => reported.push(q.stageId) },
        (r) => {
          r.setImage(IMAGE);
          const builtIn = frame(r, BUILT_IN)(6, 1);
          frame(r, BROKEN_PASS.id);
          expectNear(frame(r, BROKEN_PASS.id)(6, 1), builtIn, "the built-in");
        },
      );
    } finally {
      error.mockRestore();
    }
    expect(reported).toEqual([]);
  });

  it("says its result is valid while its passes run on float targets", () => {
    withRenderer({ stages: [DOUBLE], pipeline: resolvePipelineFor(VALIDITY.id) }, (r) => {
      r.setImage(IMAGE);
      expectNear(frame(r, VALIDITY.id, { [`${DOUBLE.id}.gain`]: 2 })(3, 1), VALID_RGB, "running");
      expectNear(frame(r, VALIDITY.id, { [`${VALIDITY.id}.k`]: 2 })(3, 1), VALID_RGB, "a cached result, drawn again");
      expectNear(frame(r, VALIDITY.id, { [`${VALIDITY.id}.k`]: 2 })(3, 1), VALID_RGB, "the cached result");
    });
  });

  it("says its result isn't valid while its dormantWhen holds, in the program or left out of it", () => {
    for (const skipDormantStages of [false, true]) {
      withRenderer({ stages: [], pipeline: resolvePipelineFor(VALIDITY.id), skipDormantStages }, (r) => {
        r.setImage(IMAGE);
        const what = skipDormantStages ? "left out" : "in the program";
        expectNear(frame(r, VALIDITY.id)(2, 2), VALID_RGB, `${what}: awake`);
        expectNear(frame(r, VALIDITY.id, { [`${VALIDITY.id}.k`]: 0 })(2, 2), INVALID_RGB, `${what}: dormant`);
        expectNear(frame(r, VALIDITY.id, { [`${VALIDITY.id}.k`]: 1 })(2, 2), VALID_RGB, `${what}: awake again`);
      });
    }
  });

  it("says its result isn't valid while the GPU refuses its result target", () => {
    const { gl } = glHarness();
    const { createFramebuffer, checkFramebufferStatus } = gl;
    const refusing = new Set<WebGLFramebuffer>();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      withRenderer({ stages: [AHEAD], pipeline: resolvePipelineFor(VALIDITY.id) }, (r) => {
        r.setImage(IMAGE);
        const ahead = { [`${AHEAD.id}.on`]: 1 };
        // The stage ahead takes the ping-pong pair; the pre-pass is dormant.
        expectNear(frame(r, VALIDITY.id, { ...ahead, [`${VALIDITY.id}.k`]: 0 })(4, 1), INVALID_RGB, "dormant");
        gl.createFramebuffer = () => {
          const fbo = createFramebuffer.call(gl);
          refusing.add(fbo);
          return fbo;
        };
        gl.checkFramebufferStatus = (target: number) =>
          refusing.has(gl.getParameter(gl.FRAMEBUFFER_BINDING))
            ? gl.FRAMEBUFFER_INCOMPLETE_ATTACHMENT
            : checkFramebufferStatus.call(gl, target);
        try {
          r.setContributedParams(ahead);
          r.render();
        } finally {
          gl.createFramebuffer = createFramebuffer;
          gl.checkFramebufferStatus = checkFramebufferStatus;
        }
        // Not asked for again at this size: the frame read back has none either.
        expectNear(frame(r, VALIDITY.id, ahead)(4, 1), INVALID_RGB, "no result target");
        const said = warn.mock.calls.map(([m]) => String(m));
        expect(said.some((m) => m.includes(`'${VALIDITY.id}' got no result target`)), said.join("\n")).toBe(true);
      });
    } finally {
      warn.mockRestore();
    }
    expect(refusing.size).toBeGreaterThan(0);
  });

  it("says its result isn't valid while the GPU has no float render targets", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const floatless = freshContext({ noFloat: true });
    try {
      const { canvas, gl } = floatless;
      const centre = withRenderer(
        { stages: [], pipeline: resolvePipelineFor(VALIDITY.id) },
        (r) => {
          r.setImage(IMAGE);
          r.setActivePipeline(resolvePipelineFor(VALIDITY.id));
          r.setParams(identityParams({ processVersion: CURRENT_PROCESS_VERSION, displayTransform: VALIDITY.id }));
          r.setContributedParams({});
          r.render();
          const px = new Uint8Array(4);
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          gl.readPixels(gl.drawingBufferWidth >> 1, gl.drawingBufferHeight >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          return px;
        },
        canvas,
      );
      expect(centre[1], `green ${centre[1]}`).toBeGreaterThan(128);
      expect(centre[0], `red ${centre[0]}`).toBeLessThan(32);
    } finally {
      floatless.release();
      warn.mockRestore();
    }
  });

  // Only the pre-pass's own pass program, which left the set with it, is built again.
  it("keeps its develop program while the photo switches to another transform and back", () => {
    withRenderer({ stages: [], pipeline: resolvePipelineFor(ROTATE.id) }, (r) => {
      r.setImage(IMAGE);
      frame(r, ROTATE.id);
      frame(r, PLAIN.id);
      const links = vi.spyOn(glHarness().gl, "linkProgram");
      try {
        frame(r, ROTATE.id);
        frame(r, PLAIN.id);
        expect(links).toHaveBeenCalledTimes(ROTATE.prepass?.passes.length ?? 0);
      } finally {
        links.mockRestore();
      }
    });
  });
});
