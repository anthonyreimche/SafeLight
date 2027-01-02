// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A stage that sets redrawsSource draws into the photo's source: everything
// that reads the source after it, Heal, a pass's blur, a mask and readSource,
// finds what it drew, and what it leaves alone stays the photo's own.

import { describe, expect, it } from "vitest";
import { CURRENT_PROCESS_VERSION, LEGACY_PROCESS_VERSION, type RetouchSpot } from "@/catalog/types";
import type { ProcessingStageContribution, StageTextureData } from "@/extensions/types";
import type { WebGLRenderer } from "./renderer";
import { OPEN_PROBE, builtinStages, drainGlErrors, floatImage, glHarness, identityParams, pixelAt, withRenderer, worstDifference } from "./webgl.test-support";

const W = 64;
const H = 48;
const WHOLE = { x: 0, y: 0, w: 1, h: 1 };
/** A dark photo with one bright block, brighter than white. */
const inBlock = (x: number, y: number) => x >= 24 && x < 40 && y >= 16 && y < 32;
const SOURCE = floatImage(W, H, (x, y) => (inBlock(x, y) ? [4, 4, 4] : [0.2 + x / 1024, 0.2, 0.2]));

/** Copies the left of the photo over the block. */
const REMOVE: ProcessingStageContribution = {
  id: "acme.remove",
  name: "Remove",
  phase: "decode",
  redrawsSource: true,
  uniforms: [],
  dormantWhen: { on: 0 },
  glsl: "",
  passes: [
    {
      uniforms: [{ key: "on", glslType: "float", default: 0 }, { key: "level", glslType: "float", default: 0.2 }],
      glsl: "if (on > 0.5 && vUv.x >= 0.375 && vUv.x < 0.625 && vUv.y >= 0.3333 && vUv.y < 0.6667) c = vec3(level);",
    },
  ],
};

/** Shows the source's surroundings: a stage whose pass reads far to its side. */
const SIDE: ProcessingStageContribution = {
  id: "acme.side",
  name: "Side",
  phase: "scene-linear",
  uniforms: [{ key: "on", glslType: "float", default: 0 }],
  glsl: "lin = mix(lin, stageResult, on);",
  passes: [{ glsl: "c = readPrev(vUv + vec2(0.25, 0.0));" }],
};

const BAG = { "acme.remove.on": 1 };

function using<T>(run: (r: WebGLRenderer) => T, over: { stages?: ProcessingStageContribution[]; version?: number; bag?: Record<string, unknown> } = {}): T {
  return withRenderer(
    { stages: [...builtinStages(), ...(over.stages ?? [REMOVE])], pipeline: OPEN_PROBE, processVersionCap: 3 },
    (r) => {
      r.setImage(SOURCE);
      r.setContributedParams(over.bag ?? BAG);
      r.setParams(identityParams({ processVersion: over.version ?? CURRENT_PROCESS_VERSION }));
      return run(r);
    },
  );
}

const frameOf = (r: WebGLRenderer) => {
  const f = r.captureFloatFrame();
  if (!f) throw new Error("captureFloatFrame returned null");
  return f;
};

for (const version of [LEGACY_PROCESS_VERSION, 2, CURRENT_PROCESS_VERSION]) {
  it(`draws over the block and nowhere else, on process version ${version}`, () => {
    const redrawn = using(frameOf, { version });
    const plain = using(frameOf, { version, bag: {} });
    expect(pixelAt(plain, 32, 24)[0]).toBeGreaterThan(0.5);
    expect(pixelAt(redrawn, 32, 24)[0]).toBeLessThan(0.5);
    for (const [x, y] of [[4, 4], [20, 24], [60, 40]]) expect(pixelAt(redrawn, x, y)).toEqual(pixelAt(plain, x, y));
  });
}

it("leaves the develop program as it was without the stage", () => {
  const sigOf = (stages: ProcessingStageContribution[]) => using((r) => (r.render(), r.programStages), { stages });
  expect(sigOf([REMOVE])).toEqual(sigOf([]));
});

it("hands another stage's passes the redrawn source", () => {
  const bag = { ...BAG, "acme.side.on": 1 };
  const side = (on: number) => using(frameOf, { stages: [REMOVE, SIDE], bag: { ...bag, "acme.remove.on": on } });
  // Column 16 reads a quarter of the photo to its right: the block's middle.
  expect(pixelAt(side(0), 16, 24)[0]).toBeGreaterThan(0.5);
  expect(pixelAt(side(1), 16, 24)[0]).toBeLessThan(0.5);
});

it("runs each such stage on what the one before it left", () => {
  const second: ProcessingStageContribution = {
    ...REMOVE,
    id: "acme.copy",
    priority: 200,
    dormantWhen: undefined,
    uniforms: [{ key: "go", glslType: "float", default: 0 }],
    passes: [{ glsl: "if (vUv.x < 0.25) c = readPrev(vUv + vec2(0.4, 0.0));" }],
  };
  const f = using(frameOf, { stages: [second, REMOVE], bag: { ...BAG, "acme.copy.go": 1 } });
  // Column 6 copies column 31, inside the block the first stage took out.
  expect(pixelAt(f, 6, 24)[0]).toBeLessThan(0.5);
});

it("heals from the redrawn source", () => {
  const spot: RetouchSpot = { id: "s", mode: "clone", shape: "circle", visible: true, dstX: 0.125, dstY: 0.5, radius: 0.1, feather: 0, opacity: 100, srcX: 0.5, srcY: 0.5 };
  const healed = (on: number) =>
    using(
      (r) => {
        r.setParams(identityParams({ processVersion: CURRENT_PROCESS_VERSION, retouch: [spot] }));
        return frameOf(r);
      },
      { stages: [REMOVE], bag: { "acme.remove.on": on } },
    );
  // The clone's source is the block's middle.
  expect(pixelAt(healed(0), 8, 24)[0]).toBeGreaterThan(0.5);
  expect(pixelAt(healed(1), 8, 24)[0]).toBeLessThan(0.5);
});

describe("readSource", () => {
  it("reads the values as they are stored, whites above 1 included", () => {
    using(
      (r) => {
        r.render();
        const read = r.readSource(WHOLE, 4096);
        expect(read).toMatchObject({ width: W, height: H, linear: true, finalSource: true });
        expect(read!.data[4 * (24 * W + 32)]).toBeCloseTo(4, 2);
        expect(read!.data[4 * (2 * W + 10)]).toBeCloseTo(0.2 + 10 / 1024, 3);
      },
      { bag: {} },
    );
  });

  it("reads a part of the redrawn source, smaller when asked, and leaves the view as it was", () => {
    using((r) => {
      const before = frameOf(r);
      r.render();
      const part = r.readSource({ x: 0.375, y: 1 / 3, w: 0.25, h: 1 / 3 }, 8);
      expect(part).toMatchObject({ width: 8, height: 8 });
      for (let i = 0; i < 64; i++) expect(part!.data[4 * i]).toBeCloseTo(0.2, 2);
      expect(worstDifference(before, frameOf(r))).toBe(0);
      drainGlErrors(glHarness().gl);
    });
  });
});

it("draws it again for a new value, and not for an edit after it", () => {
  using((r) => {
    r.render();
    const draws = () => r.sourceRedraws;
    const first = draws();
    r.setParams(identityParams({ processVersion: CURRENT_PROCESS_VERSION, exposure: 1 }));
    r.render();
    expect(draws()).toBe(first);
    r.setContributedParams({ ...BAG, "acme.remove.level": 0.3 });
    r.render();
    expect(draws()).toBe(first + 1);
  });
});

it("draws from a texture of the stage's, and again when its data changes", () => {
  const ID = "acme.textured";
  const textured: ProcessingStageContribution = {
    id: ID, name: "Textured", phase: "decode", redrawsSource: true, glsl: "", uniforms: [{ key: "on", glslType: "float", default: 0 }],
    textures: [{ key: "table", kind: "dynamic" }],
    passes: [{ glsl: "c = texelFetch(table, ivec2(0), 0).rgb;" }],
  };
  const table = (v: number, version: number): StageTextureData => ({ data: new Float32Array([v, v, v, 1]), width: 1, height: 1, format: "rgba16f", version });
  using((r) => {
    for (const [v, version] of [[0.25, 1], [0.5, 2]]) {
      r.setStageTextures({ [`${ID}.table`]: table(v, version) });
      r.render();
      expect(r.readSource(WHOLE, 8)!.data[0]).toBeCloseTo(v, 3);
    }
  }, { stages: [textured], bag: { [`${ID}.on`]: 1 } });
});

it("leaves out a stage whose pass doesn't compile, and draws the rest", () => {
  const broken: ProcessingStageContribution = { ...REMOVE, id: "acme.broken", passes: [{ glsl: "c = nothing;" }], dormantWhen: undefined, uniforms: [{ key: "on", glslType: "float", default: 0 }] };
  using((r) => {
    expect(pixelAt(frameOf(r), 32, 24)[0]).toBeLessThan(0.5);
    expect(r.stagesDrawnWithout).toContain("acme.broken");
  }, { stages: [REMOVE, broken], bag: { ...BAG, "acme.broken.on": 1 } });
});
