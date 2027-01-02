// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The tint a brush shows over the photo against the coverage the stage bakes
// from the same dabs (bakeCoverage), on a real 2D canvas: as strong wherever
// the mask is, through a crop, a turn and a stretched view, and the same
// however the stroke grew.

import { afterEach, describe, expect, it, vi } from "vitest";
import { encodeEdgeStencil } from "@/catalog/brush-edge";
import type { BrushDab } from "@/catalog/types";
import type { BrushTipContribution } from "@/extensions/api/contributions";
import { setActiveBrushTips } from "@/rendering/webgl/brush-tips";
import { bakeCoverage } from "@/rendering/webgl/mask-coverage";
import { BrushTint, type TintView } from "./brush-tint";

const ASPECT = 1.5;
const W = 900;
const H = 600;
const WHOLE: TintView = { imageAspect: ASPECT, toScreen: (u, v) => ({ x: u * W, y: v * H }) };

const dab = (x: number, y: number, over: Partial<BrushDab> = {}): BrushDab => ({
  x,
  y,
  radius: 0.1,
  erase: false,
  feather: 0.5,
  opacity: 1,
  flow: 1,
  ...over,
});

/** A stroke from `a` to `b`, a dab every quarter of its radius, each as `press` (0 to 1 along it) has it. */
function stroke(a: [number, number], b: [number, number], press: (t: number) => Partial<BrushDab>): BrushDab[] {
  const radius = press(0).radius ?? 0.1;
  const steps = Math.round(Math.hypot((b[0] - a[0]) * ASPECT, b[1] - a[1]) / (radius / 4));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const at = dab(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, press(t));
    return i === 0 ? { ...at, strokeStart: true } : at;
  });
}

function shown(parts: BrushDab[][], view: TintView = WHOLE, w = W, h = H): Uint8ClampedArray {
  const canvas = document.createElement("canvas");
  const tint = new BrushTint(canvas);
  tint.reset(w, h);
  for (const dabs of parts) tint.add(dabs, view);
  return canvas.getContext("2d")!.getImageData(0, 0, w, h).data;
}

/** The largest and mean difference, of 255, between the tint and the baked coverage over the photo. */
function apart(dabs: BrushDab[], view: TintView = WHOLE, w = W, h = H): { worst: number; mean: number; most: number } {
  const tint = shown([dabs], view, w, h);
  const baked = bakeCoverage([{ id: "a", dabs }], ASPECT)!;
  let worst = 0;
  let sum = 0;
  let count = 0;
  let most = 0;
  for (let j = 1; j < 100; j++) {
    for (let i = 1; i < 150; i++) {
      const [u, v] = [i / 150, j / 100];
      const p = view.toScreen(u, v);
      const [x, y] = [Math.floor(p.x), Math.floor(p.y)];
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const real = baked.data[(Math.floor(v * baked.size) * baked.size + Math.floor(u * baked.size)) * 4];
      const off = Math.abs(tint[(y * w + x) * 4] - real);
      worst = Math.max(worst, off);
      most = Math.max(most, real);
      sum += off;
      count++;
    }
  }
  return { worst, mean: sum / count, most };
}

/** As near as two rasters of one soft edge come. */
function expectSame(dabs: BrushDab[], view?: TintView, w?: number, h?: number): void {
  const { worst, mean, most } = apart(dabs, view, w, h);
  expect(most).toBeGreaterThan(40);
  expect(worst).toBeLessThanOrEqual(12);
  expect(mean).toBeLessThan(0.6);
}

afterEach(() => {
  setActiveBrushTips({});
  vi.restoreAllMocks();
});

describe("the tint is as strong as the coverage", () => {
  it("of a faint stroke, however its dabs overlap", () => {
    const dabs = stroke([0.2, 0.5], [0.8, 0.5], () => ({ opacity: 0.3 }));
    expectSame(dabs);
    const middle = shown([dabs])[(Math.floor(H / 2) * W + W / 2) * 4];
    expect(middle / 255).toBeCloseTo(0.3, 1);
  });

  it("of a stroke that is pressed harder and harder, in opacity, flow and size", () => {
    expectSame(stroke([0.15, 0.4], [0.85, 0.6], (t) => ({ opacity: 0.05 + 0.95 * t })));
    expectSame(stroke([0.15, 0.4], [0.85, 0.6], (t) => ({ flow: 0.02 + 0.3 * t, opacity: 0.7 })));
    expectSame(stroke([0.15, 0.4], [0.85, 0.6], (t) => ({ radius: 0.04 + 0.1 * t, opacity: 0.5 })));
  });

  it("of strokes that cross, and where one erases", () => {
    const across = stroke([0.2, 0.5], [0.8, 0.5], () => ({ opacity: 0.4 }));
    const down = stroke([0.5, 0.2], [0.5, 0.8], () => ({ opacity: 0.6 }));
    expectSame([...across, ...down]);
    expectSame([...across, ...down, ...stroke([0.3, 0.3], [0.7, 0.7], () => ({ erase: true, opacity: 0.5 }))]);
  });

  it("of a stroke that turns to erasing under Alt, and of dabs from before strokes were recorded", () => {
    expectSame(stroke([0.2, 0.5], [0.8, 0.5], (t) => ({ opacity: 0.5, erase: t > 0.6 })));
    const old = stroke([0.2, 0.5], [0.8, 0.5], (t) => ({ opacity: 0.8, flow: 0.5, erase: t > 0.4 && t < 0.5 }));
    expectSame(old.map(({ strokeStart: _, ...d }) => d));
  });

  it("of edge-aware dabs", () => {
    const half = encodeEdgeStencil(Array.from({ length: 64 }, (_, i) => (i % 8 < 4 ? 1 : 0)), 8);
    const { mean, most } = apart(stroke([0.3, 0.3], [0.3, 0.7], () => ({ edge: half, opacity: 0.6 })));
    expect(most).toBeGreaterThan(100);
    // The stencil's edge is three pixels wide, and falls on other pixels in each raster.
    expect(mean).toBeLessThan(0.6);
  });

  it("of a brush tip's shape, turned as its dabs are", () => {
    const size = 32;
    const bar: BrushTipContribution = {
      id: "t.bar",
      label: "Bar",
      alpha: { width: size, height: size, data: Uint8Array.from({ length: size * size }, (_, i) => (Math.abs(Math.floor(i / size) - 15.5) < 5 ? 255 : 0)) },
    };
    setActiveBrushTips({ "t.bar": bar });
    const dabs = [dab(0.5, 0.5, { radius: 0.3, opacity: 0.5, strokeStart: true, tip: "t.bar", angle: Math.PI / 6 })];
    const { mean, most } = apart(dabs);
    expect(most).toBeGreaterThan(100);
    // A hard edge lands on other pixels in each raster, so only the mean tells.
    expect(mean).toBeLessThan(1.5);
    setActiveBrushTips({});
    expect(apart(dabs).mean).toBeLessThan(1.5);
  });
});

describe("the tint follows the view", () => {
  const dabs = [
    ...stroke([0.3, 0.4], [0.7, 0.4], () => ({ opacity: 0.4 })),
    ...stroke([0.4, 0.3], [0.6, 0.6], (t) => ({ opacity: 0.2 + 0.6 * t })),
  ];

  it("turned by 90°, cropped and straightened", () => {
    expectSame(dabs, { imageAspect: ASPECT, toScreen: (u, v) => ({ x: (1 - v) * 600, y: u * 900 }) }, 600, 900);
    expectSame(dabs, { imageAspect: ASPECT, toScreen: (u, v) => ({ x: (u - 0.2) * 1500, y: (v - 0.2) * 1000 }) });
    const [c, s] = [Math.cos(0.2), Math.sin(0.2)];
    const turned = (u: number, v: number) => {
      const [x, y] = [(u - 0.5) * W, (v - 0.5) * H];
      return { x: c * x - s * y + W / 2, y: s * x + c * y + H / 2 };
    };
    expectSame(dabs, { imageAspect: ASPECT, toScreen: turned });
  });

  it("stretched, as Aspect and Perspective stretch it", () => {
    expectSame(dabs, { imageAspect: ASPECT, toScreen: (u, v) => ({ x: u * 1100, y: v * 500 }) }, 1100, 500);
  });
});

describe("a growing stroke", () => {
  it("looks the same laid dab by dab as all at once", () => {
    const dabs = [
      ...stroke([0.2, 0.5], [0.8, 0.5], () => ({ opacity: 0.4 })),
      ...stroke([0.5, 0.2], [0.5, 0.8], (t) => ({ opacity: 0.2 + 0.7 * t })),
      ...stroke([0.3, 0.3], [0.6, 0.6], () => ({ erase: true, opacity: 0.6 })),
    ];
    const whole = shown([dabs]);
    const grown = shown(dabs.map((d) => [d]));
    let worst = 0;
    for (let i = 0; i < whole.length; i += 4) worst = Math.max(worst, Math.abs(whole[i] - grown[i]));
    expect(worst).toBeLessThanOrEqual(1);
  });

  it("looks the same when its flow drops partway, by a pen's press or the slider", () => {
    expectSame(stroke([0.2, 0.5], [0.8, 0.5], (t) => ({ opacity: 0.6, flow: t < 0.5 ? 1 : 0.15 })));
    const dabs = stroke([0.2, 0.5], [0.8, 0.5], (t) => ({ opacity: 0.6, flow: t < 0.5 ? 1 : 0.15 }));
    const whole = shown([dabs]);
    const grown = shown(dabs.map((d) => [d]));
    expect(whole.every((byte, i) => Math.abs(byte - grown[i]) <= 1)).toBe(true);
  });

  it("draws a new dab alone, however much is painted, and a full-flow dab once when all is drawn again", () => {
    const fill = vi.spyOn(CanvasRenderingContext2D.prototype, "fill");
    const copy = vi.spyOn(CanvasRenderingContext2D.prototype, "drawImage");
    const painted = Array.from({ length: 10 }, (_, i) => stroke([0.1, 0.1 + i * 0.08], [0.9, 0.9 - i * 0.08], () => ({ opacity: 0.5 }))).flat();
    const tint = new BrushTint(document.createElement("canvas"));
    tint.reset(W, H);
    tint.add(painted, WHOLE);
    expect(fill).toHaveBeenCalledTimes(painted.length);
    for (const flow of [1, 0.5]) {
      tint.add([dab(0.5, 0.5, { strokeStart: true, flow })], WHOLE);
      fill.mockClear();
      copy.mockClear();
      tint.add([dab(0.51, 0.5, { flow })], WHOLE);
      expect(fill.mock.calls.length).toBeLessThanOrEqual(2);
      // Each copy takes in the dab, a tip's corners and a pixel round it, and nothing else.
      expect(copy.mock.calls.length).toBeLessThanOrEqual(4);
      for (const [, , , w, h] of copy.mock.calls as unknown as number[][]) expect(Math.max(w, h)).toBeLessThan(0.2 * H * Math.SQRT2 + 5);
    }
  });
});
