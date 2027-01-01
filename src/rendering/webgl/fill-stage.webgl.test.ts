// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A geometry stage that declares fillsFrame draws the places past the photo's
// edge from inside it: its copies show where the frame was blank, they develop
// as the photo does, and masks measure them from where they sit.

import { describe, expect, it } from "vitest";
import { CURRENT_PROCESS_VERSION, DEFAULT_MASK_PANELS, LEGACY_PROCESS_VERSION, defaultMaskAdjustments, type BrushDab, type Mask } from "@/catalog/types";
import { encodeEdgeStencil } from "@/catalog/brush-edge";
import type { PaintLayer, ProcessingStageContribution } from "@/extensions/types";
import { OPEN_PROBE, builtinStages, floatImage, identityParams, pixelAt, withRenderer, worstDifference, type Frame } from "./webgl.test-support";

const W = 64;
const H = 48;
const ramp = (x: number) => 0.1 + (0.5 * x) / W;
const SOURCE = floatImage(W, H, (x) => [ramp(x), ramp(x), ramp(x)]);

/** Moves the view a quarter of the photo to the left: its left quarter is blank. */
const SHIFT: ProcessingStageContribution = {
  id: "acme.shift",
  name: "Shift",
  phase: "geometry",
  priority: 200,
  glsl: "srcUv.x -= 0.25;",
  uniforms: [],
};

/** Mirrors the photo across its left and right edges. */
const MIRROR: ProcessingStageContribution = {
  id: "acme.mirror",
  name: "Mirror",
  phase: "geometry",
  priority: 1,
  fillsFrame: true,
  glsl: "if (mirrorOn > 0.5) { slFilled = true; if (srcUv.x < 0.0) srcUv.x = -srcUv.x; }",
  uniforms: [{ key: "mirrorOn", glslType: "float", default: 0 }],
};

const frameOf = (over: {
  stages?: ProcessingStageContribution[];
  on?: number;
  masks?: Mask[];
  version?: number;
  straighten?: number;
}): Frame =>
  withRenderer(
    { stages: [...builtinStages(), ...(over.stages ?? [SHIFT, MIRROR])], pipeline: OPEN_PROBE, processVersionCap: 3 },
    (renderer) => {
      renderer.setImage(SOURCE);
      renderer.setContributedParams({ "acme.mirror.mirrorOn": over.on ?? 1 });
      renderer.setParams(
        identityParams({
          processVersion: over.version ?? CURRENT_PROCESS_VERSION,
          masks: over.masks ?? [],
          straighten: over.straighten ?? 0,
        }),
      );
      const frame = renderer.captureFloatFrame();
      if (!frame) throw new Error("captureFloatFrame returned null");
      return frame;
    },
  );

const at = (f: Frame, x: number, y = 24) => pixelAt(f, x, y)[1];

for (const version of [LEGACY_PROCESS_VERSION, CURRENT_PROCESS_VERSION, 3]) {
  describe(`a filling stage on process version ${version}`, () => {
    it("draws the blank part from where it sends it, whatever its priority", () => {
      const filled = frameOf({ version });
      const blank = frameOf({ version, on: 0 });
      // Frame column 4 sits 12 columns past the edge: source column 11.
      expect(at(filled, 4)).toBeCloseTo(at(filled, 27), 2);
      expect(Math.abs(at(blank, 4) - at(filled, 4))).toBeGreaterThan(0.02);
    });

    it("leaves the photo's own pixels as they were", () => {
      const filled = frameOf({ version });
      const plain = frameOf({ version, stages: [SHIFT] });
      for (let x = 17; x < W; x++) expect(at(filled, x)).toBeCloseTo(at(plain, x), 4);
    });
  });
}

it("fills the corners a straighten leaves, which the frame before the warp counts as outside", () => {
  const corners: ProcessingStageContribution = {
    ...MIRROR,
    glsl: "if (mirrorOn > 0.5) { slFilled = true; srcUv = abs(srcUv); srcUv = 1.0 - abs(1.0 - srcUv); }",
  };
  const filled = frameOf({ stages: [corners], straighten: 12 });
  const blank = frameOf({ stages: [corners], straighten: 12, on: 0 });
  expect(at(filled, 1, 1)).toBeGreaterThan(0.09);
  expect(Math.abs(at(filled, 1, 1) - at(blank, 1, 1))).toBeGreaterThan(0.01);
});

it("measures a mask from where the pixel is, not from where it is copied", () => {
  const right: Mask = {
    id: "m",
    name: "m",
    visible: true,
    invert: false,
    opacity: 100,
    adj: { ...defaultMaskAdjustments(), exposure: 100 },
    panels: [...DEFAULT_MASK_PANELS],
    // Covers everything from the photo's left edge on, nothing past it.
    components: [{ id: "c", kind: "linear", mode: "add", invert: false, linear: { x0: 0, y0: 0, x1: 0.001, y1: 0 } }],
  };
  const masked = frameOf({ masks: [right] });
  const plain = frameOf({});
  expect(at(masked, 40)).toBeGreaterThan(at(plain, 40) * 1.5);
  expect(at(masked, 4)).toBeCloseTo(at(plain, 4), 3);
});

it("gives any stage the pixel's own place as slPlaceUv", () => {
  const show: ProcessingStageContribution = {
    id: "acme.place",
    name: "Place",
    phase: "scene-linear",
    glsl: "lin = vec3(slPlaceUv.x < 0.0 ? 0.75 : 0.25);",
    uniforms: [],
  };
  const withFill = frameOf({ stages: [SHIFT, MIRROR, show] });
  expect(at(withFill, 4)).toBeGreaterThan(at(withFill, 40));
  const without = frameOf({ stages: [show] });
  expect(at(without, 4)).toBeCloseTo(at(without, 40), 4);
});

it("stays out of the live program until a photo turns it on, then fills as ever", () => {
  const dormant: ProcessingStageContribution = { ...MIRROR, dormantWhen: { mirrorOn: 0 } };
  const live = (values: number[]) =>
    withRenderer({ stages: [...builtinStages(), SHIFT, dormant], pipeline: OPEN_PROBE, processVersionCap: 3, skipDormantStages: true }, (renderer) => {
      renderer.setImage(SOURCE);
      renderer.setParams(identityParams({ processVersion: CURRENT_PROCESS_VERSION }));
      return values.map((on) => {
        renderer.setContributedParams({ "acme.mirror.mirrorOn": on });
        const f = renderer.captureFloatFrame();
        if (!f) throw new Error("captureFloatFrame returned null");
        return f;
      });
    });
  const [off, on, offAgain] = live([0, 1, 0]);
  expect(at(on, 4)).toBeCloseTo(at(frameOf({}), 4), 3);
  expect(at(off, 4)).toBeCloseTo(at(frameOf({ on: 0 }), 4), 3);
  expect(at(offAgain, 4)).toBeCloseTo(at(off, 4), 4);
});

// The copy's place jumps at the photo's edge. A mip level chosen from that
// jump reads the average of the whole photo along it.
it("keeps the mip level across the photo's edge", () => {
  const S = 512;
  const stripes = floatImage(S, S, (_x, y) => (y < S / 2 ? [0.1, 0.1, 0.1] : [0.9, 0.9, 0.9]));
  const far: ProcessingStageContribution = {
    ...MIRROR,
    glsl: "if (mirrorOn > 0.5) { slFilled = true; if (srcUv.x < 0.0) srcUv.x += 0.9; }",
  };
  const frame = withRenderer({ stages: [...builtinStages(), SHIFT, far], pipeline: OPEN_PROBE, processVersionCap: 3 }, (renderer) => {
    renderer.setImage(stripes);
    renderer.setContributedParams({ "acme.mirror.mirrorOn": 1 });
    renderer.setParams(identityParams({ processVersion: CURRENT_PROCESS_VERSION }));
    const f = renderer.captureFloatFrame();
    if (!f) throw new Error("captureFloatFrame returned null");
    return f;
  });
  const y = Math.floor(frame.height / 4);
  const seam = Math.round(frame.width / 4);
  for (let x = seam - 3; x <= seam + 3; x++) expect(pixelAt(frame, x, y)[1]).toBeCloseTo(pixelAt(frame, 5, y)[1], 3);
});

/** Column `x` of the frame, in the photo's own columns: SHIFT moves it a quarter. */
const place = (x: number) => (x + 0.5) / W - 0.25;

describe("a painted texture past the photo's edge", () => {
  const paint: ProcessingStageContribution = {
    id: "acme.paint",
    name: "Paint",
    phase: "scene-linear",
    glsl: "vec4 p = strokes(0, srcUv); lin = mix(lin, p.rgb, p.a);",
    uniforms: [],
    textures: [{ key: "strokes", kind: "paint" }],
  };
  const painted = (dabs: [number, number][], on = 1, stages = [SHIFT, MIRROR, paint]): Frame =>
    withRenderer({ stages: [...builtinStages(), ...stages], pipeline: OPEN_PROBE, processVersionCap: 3 }, (renderer) => {
      renderer.setImage(SOURCE);
      const layers: PaintLayer[] = [
        { id: "a", dabs: dabs.map(([x, radius]) => ({ x, y: 0.5, radius, feather: 0, erase: false, color: [0, 1, 0], strokeStart: true })) },
      ];
      renderer.setContributedParams({ "acme.mirror.mirrorOn": on, "acme.paint.strokes": layers });
      renderer.setParams(identityParams({ processVersion: CURRENT_PROCESS_VERSION }));
      const frame = renderer.captureFloatFrame();
      if (!frame) throw new Error("captureFloatFrame returned null");
      return frame;
    });
  const red = (f: Frame, x: number, y = 24) => pixelAt(f, x, y)[0];

  it("shows a stroke where it was painted, and no copy of it", () => {
    // Frame column 4 lies at -0.18 and shows a copy from 0.18.
    const inside = painted([[0.18, 0.05]]);
    const plain = painted([]);
    expect(red(inside, 27)).toBeCloseTo(0, 3);
    expect(red(inside, 4)).toBeCloseTo(red(plain, 4), 4);
    const outside = painted([[-0.18, 0.05]]);
    expect(red(outside, 4)).toBeCloseTo(0, 3);
    expect(red(outside, 27)).toBeCloseTo(red(plain, 27), 4);
  });

  it("carries a stroke straight on across the edge, and ends it where it ends", () => {
    const f = painted([[0, 0.1]]);
    const plain = painted([]);
    const half = 0.1 / (W / H);
    for (let x = 0; x < W; x++) {
      const off = Math.abs(place(x)) - half;
      if (Math.abs(off) < 1.5 / W) continue;
      if (off < 0) expect(red(f, x)).toBeCloseTo(0, 3);
      else expect(red(f, x)).toBeCloseTo(red(plain, x), 4);
    }
  });

  it("draws the photo's own part alike with the filling stage off and without one", () => {
    const strokes: [number, number][] = [[-0.05, 0.12], [0.4, 0.1]];
    const off = painted(strokes, 0);
    const without = painted(strokes, 0, [SHIFT, paint]);
    expect(off.data).toEqual(without.data);
  });
});

describe("a brush mask past the photo's edge", () => {
  /** Masking as it reads the brushes where they were painted. */
  const reading = builtinStages().map((s) =>
    s.id === "safelight.masks.coverage" ? { ...s, helpers: s.helpers?.replace("texture(uMaskTex, uv)", "slBrushCoverage(uv)") } : s,
  );
  const brushed = (dabs: Partial<BrushDab>[], over: { on?: number; masking?: ProcessingStageContribution[]; stages?: ProcessingStageContribution[]; bag?: Record<string, unknown> } = {}): Frame =>
    withRenderer({ stages: [...(over.masking ?? reading), ...(over.stages ?? [SHIFT, MIRROR])], pipeline: OPEN_PROBE, processVersionCap: 3 }, (renderer) => {
      renderer.setImage(SOURCE);
      renderer.setContributedParams({ "acme.mirror.mirrorOn": over.on ?? 1, ...over.bag });
      const strokes = dabs.map((d): BrushDab => ({ x: 0, y: 0.5, radius: 0.1, feather: 0, erase: false, strokeStart: true, ...d }));
      const mask: Mask = {
        id: "m",
        name: "m",
        visible: true,
        invert: false,
        opacity: 100,
        adj: { ...defaultMaskAdjustments(), exposure: 100 },
        panels: [...DEFAULT_MASK_PANELS],
        components: [{ id: "c", kind: "brush", mode: "add", invert: false, brush: { dabs: strokes, feather: 0 } }],
      };
      renderer.setParams(identityParams({ processVersion: CURRENT_PROCESS_VERSION, masks: [mask] }));
      const frame = renderer.captureFloatFrame();
      if (!frame) throw new Error("captureFloatFrame returned null");
      return frame;
    });
  const half = 0.1 / (W / H);
  const lifted = (f: Frame, plain: Frame, x: number, y = 24): boolean => at(f, x, y) > at(plain, x, y) * 1.5;

  it("ends a stroke across the edge where it ends, and starts one past it where it starts", () => {
    const plain = brushed([]);
    for (const centre of [0, -0.12]) {
      const f = brushed([{ x: centre }]);
      for (let x = 0; x < W; x++) {
        const off = Math.abs(place(x) - centre) - half;
        if (Math.abs(off) < 1.5 / W) continue;
        expect(lifted(f, plain, x), `column ${x} of a dab at ${centre}`).toBe(off < 0);
      }
    }
  });

  it("erases past the edge only where it erases", () => {
    const plain = brushed([]);
    const f = brushed([{ x: -0.05, radius: 0.25 }, { x: -0.12, radius: 0.06, erase: true }]);
    expect(lifted(f, plain, 8)).toBe(false);
    expect(lifted(f, plain, 2)).toBe(true);
    expect(lifted(f, plain, 14)).toBe(true);
  });

  it("keeps an edge-aware dab's stencil past the edge", () => {
    const plain = brushed([]);
    const cells = 16;
    const levels = Array.from({ length: cells * cells }, (_, i) => (i % cells < cells / 2 ? 1 : 0));
    const f = brushed([{ x: -0.12, radius: 0.1, edge: encodeEdgeStencil(levels, cells) }]);
    expect(lifted(f, plain, 6)).toBe(true);
    expect(lifted(f, plain, 10)).toBe(false);
  });

  it("leaves a coverage texture reading the places it asks for", () => {
    const touched: ProcessingStageContribution = {
      id: "acme.touch",
      name: "Touch",
      phase: "scene-linear",
      glsl: "lin = mix(lin, vec3(0.9), strokes(srcUv));",
      uniforms: [],
      textures: [{ key: "strokes", kind: "coverage" }],
    };
    const dabs: BrushDab[] = [{ x: 0.5, y: 0.5, radius: 0.1, feather: 0, erase: false, strokeStart: true }];
    const f = brushed([{ x: -0.1 }], { stages: [SHIFT, MIRROR, touched], bag: { "acme.touch.strokes": dabs } });
    const plain = brushed([{ x: -0.1 }]);
    expect(at(f, 48)).toBeGreaterThan(at(plain, 48) + 0.2);
    expect(at(f, 56)).toBeCloseTo(at(plain, 56), 4);
    expect(at(f, 40)).toBeCloseTo(at(plain, 40), 4);
  });

  it("draws every pixel as before with the filling stage off and without one, and for a Masking that reads the atlas itself", () => {
    const strokes: Partial<BrushDab>[] = [{ x: -0.05, radius: 0.12, feather: 0.5 }, { x: 0.4 }, { x: 0.35, radius: 0.05, erase: true }];
    const before = brushed(strokes, { masking: builtinStages(), stages: [SHIFT] });
    expect(brushed(strokes, { stages: [SHIFT] }).data).toEqual(before.data);
    expect(brushed(strokes, { on: 0 }).data).toEqual(brushed(strokes, { on: 0, masking: builtinStages() }).data);
    // Read past the edge it smears, but the photo's own part must stand.
    const old = brushed(strokes, { masking: builtinStages() });
    for (let x = 17; x < W; x++) expect(at(old, x)).toBeCloseTo(at(before, x), 4);
  });
});

it("tells any stage how far a pixel lies from where it is copied from", () => {
  const show: ProcessingStageContribution = {
    id: "acme.shiftOf",
    name: "Shift of",
    phase: "scene-linear",
    glsl: "lin = vec3(srcUv + slPlaceShift, slPlaceUv.x) * 0.25 + 0.5;",
    uniforms: [],
  };
  for (const stages of [[SHIFT, MIRROR, show], [SHIFT, show]]) {
    const f = frameOf({ stages });
    for (const x of stages.length === 3 ? [4, 40] : [40]) {
      const [r, , b] = pixelAt(f, x, 24);
      expect(r).toBeCloseTo(b, 4);
    }
  }
});

describe("a pass result past the photo's edge", () => {
  /** Paints the photo with its pass's result: the ramp, doubled. */
  const doubled: ProcessingStageContribution = {
    id: "acme.doubled",
    name: "Doubled",
    phase: "scene-linear",
    reads: "current",
    glsl: "lin = stageResult;",
    uniforms: [],
    passes: [{ glsl: "c *= 2.0;" }],
  };
  /** Mirrors, and tells the stages after it the copy is half as bright again. */
  const lighter: ProcessingStageContribution = {
    ...MIRROR,
    glsl: "if (mirrorOn > 0.5) { slFilled = true; if (srcUv.x < 0.0) { srcUv.x = -srcUv.x; slFillGain = vec3(1.5); } }",
  };
  const green = (f: Frame, x: number) => pixelAt(f, x, 24)[1];

  it("is the copied place's without edgeResult", () => {
    const f = frameOf({ stages: [SHIFT, lighter, doubled] });
    expect(green(f, 4)).toBeCloseTo(green(f, 27), 2);
  });

  it("goes on from the edge's as a colour, into the copy's own in the light it was given", () => {
    const f = frameOf({ stages: [SHIFT, lighter, { ...doubled, edgeResult: { as: "colour", fade: 0.1 } }] });
    expect(Math.abs(green(f, 15) - green(f, 16))).toBeLessThan(0.01);
    // Past the fade, all of the copy's own.
    expect(green(f, 4) / green(f, 27)).toBeCloseTo(1.5, 1);
  });

  it("fades over a uniform's value", () => {
    const keyed: ProcessingStageContribution = {
      ...doubled,
      uniforms: [{ key: "over", glslType: "float", default: 0 }],
      edgeResult: { as: "colour", fade: "over" },
    };
    const f = frameOf({ stages: [SHIFT, lighter, keyed] });
    expect(green(f, 14) / green(f, 17)).toBeCloseTo(1.5, 1);
  });

  it("meets the photo's as an offset or a factor, and keeps how the copy's own changes", () => {
    // Copies from far off, where the ramp is much brighter.
    const far: ProcessingStageContribution = {
      ...MIRROR,
      glsl: "if (mirrorOn > 0.5) { slFilled = true; if (srcUv.x < 0.0) srcUv.x += 0.6; }",
    };
    const shown = (as?: "offset" | "factor") =>
      frameOf({ stages: [SHIFT, far, { ...doubled, ...(as ? { edgeResult: { as } } : {}) }] });
    const bare = shown();
    expect(green(bare, 15) - green(bare, 16)).toBeGreaterThan(0.2);
    const offset = shown("offset");
    expect(Math.abs(green(offset, 15) - green(offset, 16))).toBeLessThan(0.03);
    expect(green(offset, 15) - green(offset, 4)).toBeCloseTo(green(bare, 15) - green(bare, 4), 2);
    const factor = shown("factor");
    expect(Math.abs(green(factor, 15) - green(factor, 16))).toBeLessThan(0.03);
    expect(green(factor, 15) / green(factor, 4)).toBeCloseTo(green(bare, 15) / green(bare, 4), 1);
  });

  it("changes nothing where no stage fills the frame", () => {
    const plain = frameOf({ stages: [SHIFT, doubled] }).data;
    for (const edgeResult of [{ as: "colour", fade: 0.1 }, { as: "offset" }, { as: "factor" }] as const)
      expect(frameOf({ stages: [SHIFT, { ...doubled, edgeResult }] }).data).toEqual(plain);
  });
});

it("draws a stage set split over several programs as one program does", () => {
  const light: ProcessingStageContribution = {
    id: "acme.light",
    name: "Light",
    phase: "scene-linear",
    anchor: "tone",
    priority: 1,
    glsl: "if (slPlaceUv != srcUv) { slFillGain = vec3(1.5); lin *= slFillGain; }",
    uniforms: [],
  };
  const pass = (id: string, over: Partial<ProcessingStageContribution>): ProcessingStageContribution => ({
    id,
    name: id,
    phase: "scene-linear",
    reads: "current",
    glsl: "lin = stageResult;",
    uniforms: [],
    passes: [{ glsl: "c *= 1.5;" }],
    ...over,
  });
  const paint: ProcessingStageContribution = {
    id: "acme.paint",
    name: "Paint",
    phase: "effects",
    glsl: "vec4 p = strokes(0, srcUv); c = mix(c, p.rgb, p.a);",
    uniforms: [],
    textures: [{ key: "strokes", kind: "paint" }],
  };
  const stages = [
    SHIFT,
    MIRROR,
    light,
    pass("acme.blur", { priority: 150, edgeResult: { as: "colour", fade: 0.05 } }),
    pass("acme.lift", { priority: 160, glsl: "lin += 0.1 * stageResult;", edgeResult: { as: "offset" } }),
    paint,
  ];
  const strokes: PaintLayer[] = [
    { id: "a", dabs: [{ x: 0, y: 0.5, radius: 0.1, feather: 0.5, erase: false, color: [0, 1, 0], strokeStart: true }] },
  ];
  const drawn = (programLimits?: { samplers: number; rows: number }) =>
    withRenderer({ stages: [...builtinStages(), ...stages], pipeline: OPEN_PROBE, processVersionCap: 3, ...(programLimits ? { programLimits } : {}) }, (renderer) => {
      renderer.setImage(SOURCE);
      renderer.setContributedParams({ "acme.mirror.mirrorOn": 1, "acme.paint.strokes": strokes });
      renderer.setParams(identityParams({ processVersion: CURRENT_PROCESS_VERSION }));
      const frame = renderer.captureFloatFrame();
      if (!frame) throw new Error("captureFloatFrame returned null");
      return { frame, links: renderer.programLinks };
    });
  const whole = drawn();
  const split = drawn({ samplers: 8, rows: 170 });
  expect(split.links).toBeGreaterThan(1);
  expect(worstDifference(split.frame, whole.frame)).toBeLessThan(3e-3);
});
