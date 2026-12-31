// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { describe, expect, it } from "vitest";
import { WHOLE_IMAGE } from "../geometry";
import type { Mat3 } from "../transform";
import { windowBox } from "@/raw/native-frame";
import { GEOMETRY_MARGIN } from "./detail-gain";
import {
  WINDOW_ALIGN,
  WINDOW_MAX_PIXELS,
  stageReach,
  windowCrop,
  windowLodShift,
  windowOutMax,
  windowReach,
  showsPastEdge,
  windowRunnable,
  windowServes,
  windowView,
  type HeldWindow,
} from "./window-view";

const IDENTITY: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const flat = { region: WHOLE_IMAGE, inverse: IDENTITY };
const base = { width: 1000, height: 750 };
const native = { width: 4800, height: 3600 };

describe("stageReach: how far a stage's draws move information", () => {
  it("sums each pass's draws times its reach", () => {
    const stage = { passes: [{ iterations: 1, reach: 2 }, { iterations: 5, reach: 32 }, { iterations: 1 }] };
    expect(stageReach(stage, {}, native.width)).toBe(2 + 5 * 32);
  });

  it("counts a bag-driven pass at the draws the bag gives it", () => {
    const drawCount = { qualifiedKey: "s.n", max: 8, fallback: 2 };
    const stage = { passes: [{ iterations: 8, drawCount, reach: 4 }] };
    expect(stageReach(stage, { "s.n": 3 }, native.width)).toBe(12);
    expect(stageReach(stage, {}, native.width)).toBe(8);
    expect(stageReach(stage, { "s.n": 0 }, native.width)).toBe(0);
  });

  it("takes a keyed reach from the bag as the pass's whole reach, whatever its draws", () => {
    const stage = { passes: [{ iterations: 600, reach: { qualifiedKey: "s.total" } }, { iterations: 2, reach: 3 }] };
    expect(stageReach(stage, { "s.total": 40 }, native.width)).toBe(46);
  });

  it("doesn't know a keyed reach the bag holds no finite number of 0 or more for", () => {
    const stage = { passes: [{ iterations: 1, reach: { qualifiedKey: "s.total" } }] };
    for (const bag of [{}, { "s.total": Number.NaN }, { "s.total": -1 }, { "s.total": "8" }]) {
      expect(stageReach(stage, bag, native.width)).toBeNull();
    }
  });

  // The bag leaves out a value at its uniform's default, as it is at rest.
  it("takes the uniform's default for a keyed reach the bag leaves out", () => {
    const stage = { passes: [{ iterations: 1, reach: { qualifiedKey: "s.total", fallback: 0 } }] };
    expect(stageReach(stage, {}, native.width)).toBe(0);
    expect(stageReach({ passes: [{ iterations: 1, reach: { qualifiedKey: "s.total", fallback: 12 } }] }, {}, native.width)).toBe(12);
    expect(stageReach(stage, { "s.total": 30 }, native.width)).toBe(30);
    expect(stageReach(stage, { "s.total": Number.NaN }, native.width)).toBeNull();
  });

  it("counts a keyed pass that doesn't draw as reaching nowhere", () => {
    const drawCount = { qualifiedKey: "s.n", max: 8, fallback: 0 };
    const stage = { passes: [{ iterations: 8, drawCount, reach: { qualifiedKey: "s.total" } }] };
    expect(stageReach(stage, {}, native.width)).toBe(0);
  });

  // A blur measured against the photo's size reaches as far on each photo in
  // shares of its long edge; the bag's value is the same for every photo.
  describe("a keyed reach in shares of the long edge", () => {
    const drawCount = { qualifiedKey: "s.n", max: 8, fallback: 0 };
    const stage = { passes: [{ iterations: 8, drawCount, reach: { qualifiedKey: "s.total", longEdge: true as const } }] };
    const bag = { "s.n": 3, "s.total": 0.01 };

    it("counts the share of the photo's long edge, rounded up, and a native pixel for each draw", () => {
      expect(stageReach(stage, bag, 6000)).toBe(60 + 3);
      expect(stageReach(stage, { ...bag, "s.total": 0.0101 }, 1000)).toBe(11 + 3);
    });

    it("reaches further on a larger photo for the same values", () => {
      expect(stageReach(stage, bag, 2000)).toBe(20 + 3);
      expect(stageReach(stage, bag, 8000)).toBe(80 + 3);
    });

    it("reaches nowhere while the pass doesn't draw", () => {
      expect(stageReach(stage, { "s.n": 0, "s.total": 0.01 }, 6000)).toBe(0);
    });

    it("doesn't know it without a long edge, or for a share that isn't a finite number of 0 or more", () => {
      for (const edge of [0, -1, Number.NaN, Infinity]) expect(stageReach(stage, bag, edge)).toBeNull();
      expect(stageReach(stage, { ...bag, "s.total": -0.01 }, 6000)).toBeNull();
    });

    it("goes into the window's reach at the photo's long edge", () => {
      const keyed = { windowSafe: true as const, passes: stage.passes };
      expect(windowReach([keyed], [true], bag, 4800)).toBe(48 + 3);
    });
  });
});

describe("windowRunnable / windowReach: the stages a window run takes", () => {
  const safe = { windowSafe: true as const, passes: [{ iterations: 2, reach: 3 }] };
  const unsafe = { passes: [{ iterations: 1, reach: 100 }] };

  it("runs when every stage at work is window-safe", () => {
    expect(windowRunnable([safe, unsafe], [true, false])).toBe(true);
    expect(windowRunnable([], [])).toBe(true);
  });

  it("refuses a stage at work that isn't window-safe", () => {
    expect(windowRunnable([safe, unsafe], [true, true])).toBe(false);
  });

  it("refuses a layered program, whatever is at work", () => {
    expect(windowRunnable([{ ...safe, layerUniform: "uL" }], [false])).toBe(false);
  });

  it("reaches as far as the stages at work together", () => {
    expect(windowReach([safe, safe, unsafe], [true, true, false], {}, native.width)).toBe(12);
  });

  it("doesn't know the reach when a stage at work doesn't know its own", () => {
    const keyed = { windowSafe: true as const, passes: [{ iterations: 1, reach: { qualifiedKey: "k.total" } }] };
    expect(windowReach([safe, keyed], [true, true], {}, native.width)).toBeNull();
    expect(windowReach([safe, keyed], [true, false], {}, native.width)).toBe(6);
  });
});

describe("windowCrop: the native pixels a window run covers", () => {
  it("grows the box by the reach and snaps its edges out to WINDOW_ALIGN native pixels", () => {
    const crop = windowCrop({ x: 0.5, y: 0.5, w: 0.1, h: 0.1 }, 10, 0, native);
    if (!crop) throw new Error("no crop");
    expect(crop.pixels.x % WINDOW_ALIGN).toBe(0);
    expect(crop.pixels.y % WINDOW_ALIGN).toBe(0);
    expect(crop.pixels.x).toBe(2352);
    expect(crop.pixels.y).toBe(1776);
    expect(crop.pixels.x + crop.pixels.w).toBe(2928);
    expect(crop.pixels.y + crop.pixels.h).toBe(2208);
    expect(crop.rect.x).toBeCloseTo(2352 / 4800, 12);
    expect(crop.rect.w).toBeCloseTo((2928 - 2352) / 4800, 12);
  });

  it("snaps a fractional box outward", () => {
    const crop = windowCrop({ x: 0.10001, y: 0.2, w: 0.30002, h: 0.1 }, 0, 0, native);
    expect(crop?.pixels.x).toBe(480);
    expect(crop!.pixels.x + crop!.pixels.w).toBe(1968);
  });

  it("pads a warped view by the margin in source UV too", () => {
    const plain = windowCrop({ x: 0.5, y: 0.5, w: 0.1, h: 0.1 }, 0, 0, native);
    const warped = windowCrop({ x: 0.5, y: 0.5, w: 0.1, h: 0.1 }, 0, GEOMETRY_MARGIN, native);
    expect(warped!.pixels.x).toBeLessThanOrEqual(plain!.pixels.x - GEOMETRY_MARGIN * 4800 + WINDOW_ALIGN);
    expect(warped!.pixels.x + warped!.pixels.w).toBe(3024);
  });

  it("comes back the same pixels from the cut's snap, at the size it asks", () => {
    const frame = { width: 6048, height: 4024 };
    for (let i = 0; i < 400; i++) {
      const box = { x: (i * 0.0137) % 0.9, y: (i * 0.0291) % 0.9, w: 0.03 + ((i * 0.007) % 0.1), h: 0.03 + ((i * 0.011) % 0.1) };
      const crop = windowCrop(box, (i * 13) % 200, 0, frame);
      if (!crop) throw new Error("no crop");
      expect(windowBox(crop.rect, frame.width, frame.height, WINDOW_ALIGN)).toEqual(crop.pixels);
    }
  });

  it("stays inside the frame", () => {
    const crop = windowCrop({ x: 0.95, y: 0, w: 0.05, h: 0.05 }, 500, 0, native);
    expect(crop?.pixels.y).toBe(0);
    expect(crop!.pixels.x + crop!.pixels.w).toBe(4800);
    expect(crop!.rect.x + crop!.rect.w).toBeCloseTo(1, 12);
  });

  it("is null for a box that covers nothing", () => {
    expect(windowCrop({ x: 0.5, y: 0.5, w: 0, h: 0.1 }, 0, 0, native)).toBeNull();
    expect(windowCrop({ x: Number.NaN, y: 0.5, w: 0.1, h: 0.1 }, 0, 0, native)).toBeNull();
  });
});

describe("windowView: what a zoomed window wants of the native frame", () => {
  const args = { out: { w: 960, h: 720 }, geometry: flat, warped: false, base, native, reach: 0, maxEdge: 16384 };

  it("is null while the view is no denser than the held source", () => {
    expect(windowView({ ...args, roi: { x: 0, y: 0, w: 1, h: 1 } })).toBeNull();
  });

  it("covers what the view shows, grown by the reach, aligned", () => {
    const view = windowView({ ...args, roi: { x: 0.25, y: 0.25, w: 0.25, h: 0.25 }, reach: 16 });
    if (!view) throw new Error("no view");
    expect(view.box).toEqual({ x: 0.25, y: 0.25, w: 0.25, h: 0.25 });
    expect(view.padded.x).toBeCloseTo(0.25 - 16 / 4800, 12);
    expect(view.padded.y).toBeCloseTo(0.25 - 16 / 3600, 12);
    expect(view.crop.x).toBeLessThanOrEqual(view.padded.x);
    expect((view.crop.x * 4800) % WINDOW_ALIGN).toBeCloseTo(0, 6);
    expect(view.density).toBeCloseTo(960 / 250, 9);
  });

  it("wants no more density than the native frame holds", () => {
    const view = windowView({ ...args, roi: { x: 0.45, y: 0.45, w: 0.05, h: 0.05 } });
    expect(view?.density).toBeCloseTo(4.8, 9);
  });
});

describe("windowServes: whether a held window still serves a view", () => {
  const view = windowView({
    roi: { x: 0.25, y: 0.25, w: 0.25, h: 0.25 },
    out: { w: 960, h: 720 },
    geometry: flat,
    warped: false,
    base,
    native,
    reach: 16,
    maxEdge: 16384,
  })!;
  const exact = (rect: HeldWindow["rect"]): HeldWindow => ({
    epoch: 3,
    rect,
    width: Math.round(rect.w * native.width),
    height: Math.round(rect.h * native.height),
  });

  it("serves the view it was cut for", () => {
    expect(windowServes(exact(view.crop), view, 3, base)).toBe(true);
  });

  it("not on another source", () => {
    expect(windowServes(exact(view.crop), view, 4, base)).toBe(false);
  });

  // A crop over WINDOW_MAX_PIXELS is cut at a lower density: the view wants
  // no more than that, so the capped cut serves it and isn't asked for again.
  it("serves a view whose crop a cut can't hold at native density with the capped cut", () => {
    const big = { width: 8000, height: 6000 };
    const wide = windowView({
      roi: { x: 0, y: 0, w: 1, h: 1 },
      out: { w: 7000, h: 5250 },
      geometry: flat,
      warped: false,
      base: { width: 2000, height: 1500 },
      native: big,
      reach: 0,
      maxEdge: 16384,
    });
    if (!wide) throw new Error("no view");
    const scale = Math.sqrt(windowOutMax(wide.pixels, 16384) / (wide.pixels.w * wide.pixels.h));
    const capped: HeldWindow = {
      epoch: 1,
      rect: wide.crop,
      width: Math.floor(wide.pixels.w * scale),
      height: Math.floor(wide.pixels.h * scale),
    };
    expect(scale).toBeLessThan(0.9);
    expect(windowServes(capped, wide, 1, { width: 2000, height: 1500 })).toBe(true);
  });

  it("not once the view's reach leaves it", () => {
    const short = { ...view.padded, w: view.padded.w - 0.01 };
    expect(windowServes(exact(short), view, 3, base)).toBe(false);
  });

  it("not when cut at under KEEP_DENSITY of the view's density", () => {
    const held = { ...exact(view.crop), width: 100, height: 100 };
    expect(windowServes(held, view, 3, base)).toBe(false);
  });
});

describe("windowOutMax: the pixels a cut may hold", () => {
  it("is the crop's own pixels under WINDOW_MAX_PIXELS", () => {
    expect(windowOutMax({ x: 0, y: 0, w: 1000, h: 800 }, 16384)).toBe(800_000);
  });

  it("is WINDOW_MAX_PIXELS above it", () => {
    expect(windowOutMax({ x: 0, y: 0, w: 6000, h: 4000 }, 16384)).toBe(WINDOW_MAX_PIXELS);
  });

  it("keeps both edges within the texture limit", () => {
    expect(windowOutMax({ x: 0, y: 0, w: 8000, h: 100 }, 4000)).toBe(4000 * 50);
  });
});

describe("windowLodShift: base levels a window level stands for", () => {
  it("is log2 of the cut's density over the held source's", () => {
    expect(windowLodShift({ rect: { x: 0, y: 0, w: 0.5, h: 0.5 }, width: 2000, height: 1500 }, base)).toBeCloseTo(2, 12);
  });

  it("is never below 0", () => {
    expect(windowLodShift({ rect: { x: 0, y: 0, w: 0.5, h: 0.5 }, width: 400, height: 300 }, base)).toBe(0);
  });
});

describe("showsPastEdge: whether a view reaches past the photo's frame", () => {
  const whole = { x: 0, y: 0, width: 1, height: 1 };
  const identity = [1, 0, 0, 0, 1, 0, 0, 0, 1] as const;
  // The frame zoomed out about its centre by 1.2: a blank margin all round.
  const wide = [1.2, 0, -0.1, 0, 1.2, -0.1, 0, 0, 1] as const;
  const geometry = (inverse: readonly number[]) => ({ region: whole, inverse: [...inverse] as never });

  it("says no for a view inside the photo", () => {
    expect(showsPastEdge({ x: 0, y: 0, w: 1, h: 1 }, geometry(identity), false)).toBe(false);
    expect(showsPastEdge({ x: 0.4, y: 0.4, w: 0.2, h: 0.2 }, geometry(wide), false)).toBe(false);
  });

  it("says yes once a corner of the view reads past an edge", () => {
    expect(showsPastEdge({ x: 0, y: 0, w: 0.3, h: 0.3 }, geometry(wide), false)).toBe(true);
  });

  it("allows for what a warp may move a point by", () => {
    const near = { x: 0.01, y: 0.4, w: 0.2, h: 0.2 };
    expect(showsPastEdge(near, geometry(identity), false)).toBe(false);
    expect(showsPastEdge(near, geometry(identity), true)).toBe(true);
  });
});
