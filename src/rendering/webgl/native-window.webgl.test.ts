// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The native window view: a settled zoomed live frame of a RAW reads a crop of
// the photo's own pixels (cut here with cutWindow, as the native frame worker
// cuts it) and runs the window-safe prepasses on it. The oracle is the export
// of that window: the native frame itself drawn as the source, through the
// same viewport. Every other frame stays as the held source draws it.

import { describe, expect, it } from "vitest";
import type { DevelopParams } from "@/catalog/types";
import type { ProcessingStageContribution } from "@/extensions/types";
import { encodeCachedPreview } from "@/raw/cache-encode";
import { lumaHalves } from "@/raw/frame-job";
import { halfBits } from "@/raw/half-float";
import { cutWindow, type NativeFrame } from "@/raw/native-frame";
import type { Float16Source } from "@/rendering/source-sample";
import { denoiseBag } from "./builtin-denoise";
import type { StageBuildEvent, WebGLRenderer } from "./renderer";
import { builtinStages, differing, floatImage, identityParams, liveFrame, toHalf, withRenderer, type FloatImage } from "./webgl.test-support";

const KEY = "photo:0";
const WIDTH = 256;
const HEIGHT = 192;

/** A gradient under a one-pixel checker with a little colour noise, and a step
 *  up at native column EDGE, every value a half float, so the native frame, the
 *  cut and the oracle hold the same. */
const EDGE = 100;
const IMAGE: FloatImage = floatImage(WIDTH, HEIGHT, (x, y) => {
  const ramp = (0.12 + 0.5 * (x / WIDTH) + 0.1 * (y / HEIGHT)) * (x >= EDGE ? 1.6 : 1);
  const v = ramp * ((x + y) % 2 === 0 ? 1.25 : 0.75);
  const tint = 1 + 0.08 * (((x * 7 + y * 13) % 3) - 1);
  return [toHalf(v * 1.05 * tint), toHalf(v), toHalf((v * 0.92) / tint)];
});

function nativeFrameOf(image: FloatImage): NativeFrame {
  const rgb = new Uint16Array(image.width * image.height * 3);
  for (let p = 0; p < image.width * image.height; p++) {
    for (let c = 0; c < 3; c++) rgb[p * 3 + c] = halfBits(image.data[p * 4 + c]);
  }
  return { data: lumaHalves(image.data), width: image.width, height: image.height, rgb };
}

const NATIVE = nativeFrameOf(IMAGE);

function base(): Float16Source {
  const preview = encodeCachedPreview(IMAGE.data, WIDTH, HEIGHT, 128);
  return { kind: "float16", data: preview.data, width: preview.width, height: preview.height, fullWidth: WIDTH, fullHeight: HEIGHT };
}

// A window over the middle at native 1:1: 64 x 48 native pixels, 32 x 24 of the base's.
const ROI = { x: 0.25, y: 0.375, w: 0.25, h: 0.25 };
const OUT = { w: 64, h: 48 };

const NEUTRAL: DevelopParams = identityParams({ processVersion: 2 });

const amount = (key: string) => [{ key, glslType: "float" as const, default: 0 }];

// Each draw averages a texel with its four neighbours, fetched exactly: one
// native pixel of reach a draw. The copy pass ahead of it reads the stage's input.
const NEIGHBOURS = `
ivec2 p = ivec2(gl_FragCoord.xy);
ivec2 m = textureSize(uPrevPass, 0) - 1;
c = (c + texelFetch(uPrevPass, clamp(p + ivec2(1, 0), ivec2(0), m), 0).rgb
       + texelFetch(uPrevPass, clamp(p - ivec2(1, 0), ivec2(0), m), 0).rgb
       + texelFetch(uPrevPass, clamp(p + ivec2(0, 1), ivec2(0), m), 0).rgb
       + texelFetch(uPrevPass, clamp(p - ivec2(0, 1), ivec2(0), m), 0).rgb) / 5.0;`;

const BLUR: ProcessingStageContribution = {
  id: "test.blur",
  name: "Blur",
  phase: "decode",
  windowSafe: true,
  glsl: "lin = mix(lin, stageResult, blurMix);",
  uniforms: amount("blurMix"),
  passes: [{ glsl: "" }, { glsl: NEIGHBOURS, iterations: 4, reach: 1 }],
};

const CURRENT: ProcessingStageContribution = {
  id: "test.current",
  name: "Current",
  phase: "display-adjust",
  reads: "current",
  windowSafe: true,
  glsl: "c = mix(c, stageResult, currentMix);",
  uniforms: amount("currentMix"),
  passes: [{ glsl: "" }, { glsl: NEIGHBOURS, iterations: 2, reach: 1 }],
};

const DECODE_CURRENT: ProcessingStageContribution = {
  id: "test.decodeCurrent",
  name: "Decode current",
  phase: "decode",
  reads: "current",
  windowSafe: true,
  glsl: "lin = mix(lin, stageResult, decodeMix);",
  uniforms: amount("decodeMix"),
  passes: [{ glsl: "" }, { glsl: NEIGHBOURS, iterations: 5, reach: 1 }],
};

const UNSAFE: ProcessingStageContribution = { ...BLUR, id: "test.unsafe", windowSafe: undefined, uniforms: amount("unsafeMix"), glsl: "lin = mix(lin, stageResult, unsafeMix);" };

interface Frame8 {
  data: Uint8Array;
  width: number;
  height: number;
}

function frame8(r: WebGLRenderer): Frame8 {
  const data = liveFrame(r);
  return { data, width: r.bufferWidth, height: r.bufferHeight };
}

interface Setup {
  params?: DevelopParams;
  stages?: ProcessingStageContribution[];
  bag?: Record<string, unknown>;
  roi?: typeof ROI;
  out?: typeof OUT;
}

function withDeveloper<T>(setup: Setup, fn: (r: WebGLRenderer) => T, onStageBuild?: (e: StageBuildEvent) => void): T {
  const stages = [...builtinStages(2), ...(setup.stages ?? [])];
  return withRenderer({ stages, onStageBuild }, (r) => {
    r.keepNativeFrame = true;
    return fn(r);
  });
}

function show(r: WebGLRenderer, setup: Setup): void {
  const params = setup.params ?? NEUTRAL;
  const roi = setup.roi ?? ROI;
  const out = setup.out ?? OUT;
  r.uploadSource(KEY, base());
  r.setParams(params);
  r.setContributedParams({ ...denoiseBag(params), ...setup.bag });
  r.setViewport(roi, out.w, out.h);
}

/** Answers the window the renderer asks for with the cut of NATIVE, and draws
 *  the frames no render asked for until its prepasses are done. */
function settle(r: WebGLRenderer): Frame8 {
  expect(r.setNativeFrame(KEY, NATIVE)).toBe(true);
  r.render();
  expect(r.windowWanted).toBe(true);
  const want = r.requestWindow();
  if (!want) throw new Error("no window request");
  expect(want.key).toBe(KEY);
  const cut = cutWindow(NATIVE, want);
  if (!cut) throw new Error("no cut");
  expect(r.setWindowSource(want.request, cut)).toBe("taken");
  let frame = frame8(r);
  for (let i = 0; i < 16 && r.prepassPending; i++) frame = frame8(r);
  expect(r.prepassPending).toBe(false);
  return frame;
}

function windowFrame(setup: Setup): Frame8 {
  return withDeveloper(setup, (r) => {
    show(r, setup);
    return settle(r);
  });
}

function baseFrame(setup: Setup): Frame8 {
  return withDeveloper(setup, (r) => {
    show(r, setup);
    return frame8(r);
  });
}

/** The export of the window: the native frame as the source, drawn at `size`. */
function oracleFrame(setup: Setup, size: { w: number; h: number }): Frame8 {
  return withDeveloper(setup, (r) => {
    const params = setup.params ?? NEUTRAL;
    const roi = setup.roi ?? ROI;
    r.uploadSource("native", IMAGE, Math.max(WIDTH, HEIGHT));
    r.setParams(params);
    r.setContributedParams({ ...denoiseBag(params), ...setup.bag });
    r.setViewport(roi, size.w, size.h);
    return frame8(r);
  });
}

/** The column after the largest step in mean luminance between neighbouring
 *  columns: the frame's place for the step at EDGE. */
function edgeColumn(f: Frame8): number {
  const means = Array.from({ length: f.width }, (_, x) => {
    let sum = 0;
    for (let y = 0; y < f.height; y++) {
      const i = (y * f.width + x) * 4;
      sum += 0.2126 * f.data[i] + 0.7152 * f.data[i + 1] + 0.0722 * f.data[i + 2];
    }
    return sum / f.height;
  });
  let best = 1;
  for (let x = 2; x < f.width; x++) {
    if (means[x] - means[x - 1] > means[best] - means[best - 1]) best = x;
  }
  return best;
}

/** The largest difference of any channel, in 8-bit codes, and how many differ by more than one. */
function compare(a: Frame8, b: Frame8): { worst: number; beyondOne: number } {
  expect([a.width, a.height]).toEqual([b.width, b.height]);
  let worst = 0;
  let beyondOne = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const d = Math.abs(a.data[i + c] - b.data[i + c]);
      worst = Math.max(worst, d);
      if (d > 1) beyondOne++;
    }
  }
  return { worst, beyondOne };
}

/** The settled window frame, the export of the window and the held source's
 *  frame, with how far the first two are from the export. */
function against(setup: Setup) {
  const windowed = windowFrame(setup);
  const oracle = oracleFrame(setup, { w: windowed.width, h: windowed.height });
  const held = baseFrame(setup);
  const toWindow = compare(windowed, oracle);
  console.info(`[native-window] ${windowed.width}x${windowed.height}: worst ${toWindow.worst}, beyond one ${toWindow.beyondOne}`);
  return { windowed, oracle, held, toWindow };
}

// Within half-float precision: a code or two at most, on a few pixels.
const expectExport = (c: { worst: number; beyondOne: number }, pixels: number) => {
  expect(c.worst).toBeLessThanOrEqual(2);
  expect(c.beyondOne).toBeLessThan(pixels * 0.02);
};

describe("a settled zoomed window is the export of that window", () => {
  it("plain", () => {
    const { windowed, oracle, held, toWindow } = against({});
    expect([windowed.width, windowed.height]).toEqual([OUT.w, OUT.h]);
    expect([held.width, held.height]).toEqual([32, 24]);
    expectExport(toWindow, OUT.w * OUT.h * 3);
    expect(differing(windowed.data, oracle.data)).toBeLessThan(OUT.w * OUT.h);
  });

  it("with the built-in denoiser", () => {
    const params = { ...NEUTRAL, luminanceNR: 40, colorNR: 30 };
    const { toWindow } = against({ params });
    expectExport(toWindow, OUT.w * OUT.h * 3);
  });

  it("with a multi-draw decode stage that reaches past the view", () => {
    const { toWindow, held } = against({ stages: [BLUR], bag: { "test.blur.blurMix": 1 } });
    expectExport(toWindow, OUT.w * OUT.h * 3);
    expect(held.width).toBe(32);
  });

  it("with a stage that reads the current image", () => {
    const { toWindow } = against({ stages: [BLUR, CURRENT], bag: { "test.blur.blurMix": 1, "test.current.currentMix": 1 } });
    expectExport(toWindow, OUT.w * OUT.h * 3);
  });

  // A split drawn on a window still reads the held source where the crop
  // doesn't hold a read: Colour NR's level 3 and up, Dehaze's 4 and 9.
  it("with a stage that reads the current image behind the default Colour NR", () => {
    const params = { ...NEUTRAL, colorNR: 25, colorNRDetail: 50 };
    const { toWindow } = against({ params, stages: [CURRENT], bag: { "test.current.currentMix": 1 } });
    expectExport(toWindow, OUT.w * OUT.h * 3);
  });

  it("registers a decode stage that reads the current image, behind the default Colour NR", () => {
    const params = { ...NEUTRAL, colorNR: 25, colorNRDetail: 50 };
    const setup = { params, stages: [DECODE_CURRENT], bag: { "test.decodeCurrent.decodeMix": 1 } };
    const { windowed, oracle, toWindow } = against(setup);
    expectExport(toWindow, OUT.w * OUT.h * 3);
    expect(edgeColumn(windowed)).toBe(edgeColumn(oracle));
  });

  it("with a stage that reads the current image behind Dehaze", () => {
    const params = { ...NEUTRAL, dehaze: 40 };
    const { toWindow } = against({ params, stages: [CURRENT], bag: { "test.current.currentMix": 1 } });
    expectExport(toWindow, OUT.w * OUT.h * 3);
  });

  it("with a window whose origin isn't on the crop's grid", () => {
    const roi = { x: 0.2578125, y: 0.3802083, w: 0.25, h: 0.25 };
    const { toWindow } = against({ roi, stages: [BLUR], bag: { "test.blur.blurMix": 1 } });
    expectExport(toWindow, OUT.w * OUT.h * 3);
  });

  it("through a stage that warps the point the view samples", () => {
    const warp: ProcessingStageContribution = {
      id: "test.warp",
      name: "Warp",
      phase: "geometry",
      glsl: "srcUv = vec2(0.5) + (srcUv - vec2(0.5)) * (1.0 - warpAmount * 0.03 * dot(srcUv - vec2(0.5), srcUv - vec2(0.5)));",
      uniforms: amount("warpAmount"),
    };
    const { toWindow } = against({ stages: [warp, BLUR], bag: { "test.warp.warpAmount": 1, "test.blur.blurMix": 1 } });
    expectExport(toWindow, OUT.w * OUT.h * 3);
  });

  it("through a crop and a small straighten angle", () => {
    const params = { ...NEUTRAL, crop: { x: 0.1, y: 0.1, width: 0.8, height: 0.8, angle: 0 }, straighten: 2 };
    const { toWindow } = against({ params, roi: { x: 0.3, y: 0.35, w: 0.3, h: 0.25 }, out: { w: 62, h: 37 } });
    expectExport(toWindow, 62 * 37 * 3);
  });
});

describe("the window steps aside", () => {
  it("for a stage at work that isn't window-safe: the frame is the held source's", () => {
    const setup = { stages: [UNSAFE], bag: { "test.unsafe.unsafeMix": 1 } };
    const held = baseFrame(setup);
    const shown = withDeveloper(setup, (r) => {
      show(r, setup);
      expect(r.setNativeFrame(KEY, NATIVE)).toBe(true);
      const f = frame8(r);
      expect(r.windowWanted).toBe(false);
      expect(r.requestWindow()).toBeNull();
      return f;
    });
    expect(differing(shown.data, held.data)).toBe(0);
  });

  it("for a view past the photo's edge that a stage fills from inside it", () => {
    const shift: ProcessingStageContribution = { id: "test.shift", name: "Shift", phase: "geometry", glsl: "srcUv.x -= 0.5 * shiftBy;", uniforms: amount("shiftBy") };
    const mirror: ProcessingStageContribution = {
      id: "test.mirror",
      name: "Mirror",
      phase: "geometry",
      fillsFrame: true,
      glsl: "if (mirrorOn > 0.5) { slFilled = true; srcUv = abs(srcUv); }",
      uniforms: amount("mirrorOn"),
    };
    const wanted = (roi: { x: number; y: number; w: number; h: number }, on: number) => {
      const setup = { roi, stages: [shift, mirror], bag: { "test.mirror.mirrorOn": on } };
      return withDeveloper(setup, (r) => {
        show(r, setup);
        expect(r.setNativeFrame(KEY, NATIVE)).toBe(true);
        r.render();
        return r.windowWanted;
      });
    };
    const corner = { x: 0, y: 0, w: 0.25, h: 0.25 };
    expect(wanted(corner, 0)).toBe(true);
    expect(wanted(corner, 1)).toBe(false);
    expect(wanted(ROI, 1)).toBe(true);
  });

  it("on process version 1", () => {
    withDeveloper({}, (r) => {
      show(r, { params: identityParams() });
      expect(r.setNativeFrame(KEY, NATIVE)).toBe(true);
      r.render();
      expect(r.windowWanted).toBe(false);
      expect(r.requestWindow()).toBeNull();
    });
  });

  it("for a render the view asks for that the window's results don't hold", () => {
    const setup = { stages: [BLUR], bag: { "test.blur.blurMix": 1 } };
    const denoised = { ...NEUTRAL, luminanceNR: 40 };
    withDeveloper(setup, (r) => {
      show(r, setup);
      settle(r);
      const drawn = r.windowDrawCounts;
      r.yieldWindow();
      r.setParams(denoised);
      r.setContributedParams({ ...denoiseBag(denoised), ...setup.bag });
      const asked = frame8(r);
      // The held source's frame at its own size, not the window's.
      expect([asked.width, asked.height]).toEqual([32, 24]);
      expect(r.windowWanted).toBe(true);
      expect(r.prepassPending).toBe(false);
      expect(r.windowDrawCounts).toEqual(drawn);
      // The denoiser reaches further than the held window covers: the settle
      // asks for a wider one, whose frames run both stages.
      const want = r.requestWindow();
      const cut = want && cutWindow(NATIVE, want);
      if (!want || !cut) throw new Error("no wider window");
      expect(r.setWindowSource(want.request, cut)).toBe("taken");
      expect(r.windowRunning).toBe(true);
      frame8(r);
      for (let i = 0; i < 4 && r.prepassPending; i++) frame8(r);
      expect(r.windowDrawCounts.pass).toBe(drawn.pass + 5 + 1 + 5 + 1);
    });
  });

  it("not for a render the view asks for that the window's results hold", () => {
    const setup = { stages: [BLUR], bag: { "test.blur.blurMix": 1 } };
    withDeveloper(setup, (r) => {
      show(r, setup);
      const settled = settle(r);
      const passes = r.renderDrawCounts.pass;
      r.yieldWindow();
      const asked = frame8(r);
      expect(differing(asked.data, settled.data)).toBe(0);
      expect(r.renderDrawCounts.pass).toBe(passes);
    });
  });
});

describe("answers and letting go", () => {
  it("tells a stale answer from a refused one", () => {
    withDeveloper({}, (r) => {
      show(r, {});
      expect(r.setNativeFrame(KEY, NATIVE)).toBe(true);
      r.render();
      const first = r.requestWindow();
      if (!first) throw new Error("no window request");
      r.setViewport({ ...ROI, x: 0.6 }, OUT.w, OUT.h);
      r.render();
      const second = r.requestWindow();
      if (!second) throw new Error("no second request");
      expect(r.setWindowSource(first.request, cutWindow(NATIVE, first))).toBe("stale");
      expect(r.setWindowSource(second.request, null)).toBe("refused");
    });
  });

  it("lets go of a window the view no longer shows, and asks again when it does", () => {
    withDeveloper({}, (r) => {
      show(r, {});
      settle(r);
      expect(r.windowIdle).toBe(false);
      r.yieldWindow();
      r.setViewport(null);
      r.render();
      expect(r.windowIdle).toBe(true);
      r.releaseIdleWindow();
      expect(r.windowIdle).toBe(false);
      r.setViewport(ROI, OUT.w, OUT.h);
      r.render();
      expect(r.requestWindow()).not.toBeNull();
    });
  });
});

describe("the window leaves everything else as it was", () => {
  it("draws a frame without a window byte for byte as a renderer that never held one", () => {
    const setup = { stages: [BLUR], bag: { "test.blur.blurMix": 1 } };
    const fresh = withDeveloper(setup, (r) => {
      show(r, setup);
      r.setViewport(null);
      return frame8(r);
    });
    const after = withDeveloper(setup, (r) => {
      show(r, setup);
      settle(r);
      r.setViewport(null);
      return frame8(r);
    });
    expect([after.width, after.height]).toEqual([fresh.width, fresh.height]);
    expect(differing(after.data, fresh.data)).toBe(0);
  });

  it("measures as without: histogram and float captures", () => {
    const setup = { stages: [BLUR], bag: { "test.blur.blurMix": 1 } };
    const measure = (r: WebGLRenderer) => ({
      histogram: r.computeHistogram(),
      scene: r.readFloatFrame("scene", 32),
    });
    const without = withDeveloper(setup, (r) => {
      show(r, setup);
      r.render();
      return measure(r);
    });
    const withWindow = withDeveloper(setup, (r) => {
      show(r, setup);
      settle(r);
      return measure(r);
    });
    expect(withWindow.histogram).toEqual(without.histogram);
    expect(withWindow.scene?.data).toEqual(without.scene?.data);
  });

  it("builds no pass program again, and keeps the held source's results", () => {
    const setup = { stages: [BLUR], bag: { "test.blur.blurMix": 1 } };
    const starts: string[][] = [];
    withDeveloper(
      setup,
      (r) => {
        show(r, setup);
        expect(r.setNativeFrame(KEY, NATIVE)).toBe(true);
        r.render();
        const built = starts.length;
        const basePasses = r.renderDrawCounts.pass;
        const want = r.requestWindow();
        const cut = want && cutWindow(NATIVE, want);
        if (!want || !cut) throw new Error("no window");
        r.setWindowSource(want.request, cut);
        r.render();
        expect(starts.length).toBe(built);
        r.yieldWindow();
        r.setViewport(ROI, OUT.w, OUT.h);
        r.render();
        // The held source's results are still the main runner's cache hits.
        expect(r.renderDrawCounts.pass).toBe(basePasses);
      },
      (e) => {
        if (e.phase === "start") starts.push(e.stages);
      },
    );
  });

  it("draws each window prepass once: the stage's own draws and no more", () => {
    const setup = { stages: [BLUR], bag: { "test.blur.blurMix": 1 } };
    withDeveloper(setup, (r) => {
      show(r, setup);
      expect(r.setNativeFrame(KEY, NATIVE)).toBe(true);
      r.render();
      const before = r.renderDrawCounts;
      const want = r.requestWindow();
      const cut = want && cutWindow(NATIVE, want);
      if (!want || !cut) throw new Error("no window");
      r.setWindowSource(want.request, cut);
      r.render();
      expect(r.windowDrawCounts).toEqual({ split: 0, pass: 1 + 4 });
      r.render();
      expect(r.windowDrawCounts).toEqual({ split: 0, pass: 1 + 4 });
      expect(r.renderDrawCounts).toEqual(before);
    });
  });

  it("draws a reads-current stage's split once, at the window's size", () => {
    const setup = { stages: [CURRENT], bag: { "test.current.currentMix": 1 } };
    withDeveloper(setup, (r) => {
      show(r, setup);
      settle(r);
      expect(r.windowDrawCounts).toEqual({ split: 1, pass: 1 + 2 });
    });
  });
});
