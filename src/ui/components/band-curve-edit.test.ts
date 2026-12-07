// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The band curve's edits as plain maths: the pull a drag makes, the nudge a key
// makes, a band's position moved between its neighbours, the wheel's reach.
// The pull and the nudge are the ones RAW Denoise and Contrast Equalizer drew
// by hand before this editor existed; their formulas are written out here so
// the editor's stay the same to the last bit.

import { describe, expect, it } from "vitest";
import { gaussianWeight, moveBandPosition, nearestBand, nudgeBands, pullBands, scaleRadius } from "./band-curve-edit";

/** A repeatable stream of numbers in 0..1. */
function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const EVEN5 = [0, 0.25, 0.5, 0.75, 1];

// RAW Denoise 1.1's model.ts pull (darktable's rawdenoise get_params).
function rawDenoisePull(ys: readonly number[], x: number, target: number, radius: number): number[] {
  return ys.map((y, k) => {
    const f = Math.exp(-((x - EVEN5[k]) ** 2) / (radius * radius));
    return Math.min(1, Math.max(0, (1 - f) * y + f * target));
  });
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

// Contrast Equalizer 2.2's Equalizer.ts pullCurve, nudgeCurve and movedNode.
function equalizerPull(ys: number[], xs: number[], mx: number, target: number, rad: number): number[] {
  return ys.map((y, k) => {
    const dx = mx - xs[k];
    const f = Math.exp(-(dx * dx) / (rad * rad));
    return clamp01((1 - f) * y + f * target);
  });
}

function equalizerNudge(ys: number[], xs: number[], k: number, dy: number, rad: number): number[] {
  return ys.map((y, j) => {
    const dx = xs[j] - xs[k];
    return clamp01(y + Math.exp(-(dx * dx) / (rad * rad)) * dy);
  });
}

function equalizerMove(xs: number[], node: number, to: number): number[] {
  const next = [...xs];
  if (node <= 0 || node >= xs.length - 1) return next;
  next[node] = Math.min(xs[node + 1] - 0.001, Math.max(xs[node - 1] + 0.001, to));
  return next;
}

describe("pullBands", () => {
  it("pulls every band toward the target by a Gaussian of its distance from the centre", () => {
    const next = pullBands([0.5, 0.5, 0.5], [0, 0.5, 1], 0.5, 1, 0.5);
    const f = Math.exp(-1);
    expect(next).toEqual([0.5 * (1 - f) + f, 1, 0.5 * (1 - f) + f]);
  });

  it("keeps the values inside the range", () => {
    expect(pullBands([0.9, 0.1], [0, 1], 0, 1.4, 2)).toEqual([1, expect.any(Number)]);
    expect(pullBands([1, -1], [0, 1], 1, -3, 0.2, gaussianWeight, [-2, 2])[1]).toBe(-2);
  });

  it("takes a weight of your own", () => {
    const flat = () => 0.5;
    expect(pullBands([0, 1], [0, 1], 0, 1, 0.3, flat)).toEqual([0.5, 1]);
  });

  it("is RAW Denoise 1.1's pull, to the last bit", () => {
    const r = random(7);
    for (let i = 0; i < 2000; i++) {
      const ys = EVEN5.map(() => r());
      const x = r();
      const target = r() * 1.6 - 0.3;
      const radius = 0.04 + r() * 0.96;
      expect(pullBands(ys, EVEN5, x, target, radius)).toEqual(rawDenoisePull(ys, x, target, radius));
    }
  });

  it("is Contrast Equalizer 2.2's pull, to the last bit, on moved node positions", () => {
    const r = random(11);
    for (let i = 0; i < 2000; i++) {
      const xs = [0, 0.1 + r() * 0.2, 0.35 + r() * 0.1, 0.5 + r() * 0.1, 0.7 + r() * 0.2, 1];
      const ys = xs.map(() => r());
      const mx = r();
      const target = r() * 1.6 - 0.3;
      const rad = 0.04 + r() * 0.96;
      expect(pullBands(ys, xs, mx, target, rad)).toEqual(equalizerPull(ys, xs, mx, target, rad));
    }
  });
});

describe("nudgeBands", () => {
  it("moves the band the whole way and its neighbours by their weight", () => {
    const next = nudgeBands([0.5, 0.5, 0.5], [0, 0.5, 1], 1, 0.1, 0.5);
    expect(next[1]).toBeCloseTo(0.6, 12);
    expect(next[0]).toBeCloseTo(0.5 + Math.exp(-1) * 0.1, 12);
  });

  it("is Contrast Equalizer 2.2's key nudge, to the last bit", () => {
    const r = random(5);
    for (let i = 0; i < 2000; i++) {
      const xs = [0, 0.2, 0.4, 0.6, 0.8, 1];
      const ys = xs.map(() => r());
      const k = Math.floor(r() * 6);
      const dy = (r() - 0.5) * 0.2;
      const rad = 0.04 + r() * 0.96;
      expect(nudgeBands(ys, xs, k, dy, rad)).toEqual(equalizerNudge(ys, xs, k, dy, rad));
    }
  });
});

describe("moveBandPosition", () => {
  it("keeps the end bands where they are", () => {
    expect(moveBandPosition([0, 0.5, 1], 0, 0.3, 0.001)).toEqual([0, 0.5, 1]);
    expect(moveBandPosition([0, 0.5, 1], 2, 0.3, 0.001)).toEqual([0, 0.5, 1]);
  });

  it("holds an inner band the gap short of its neighbours", () => {
    expect(moveBandPosition([0, 0.4, 0.6, 1], 1, 0.9, 0.001)).toEqual([0, 0.599, 0.6, 1]);
    expect(moveBandPosition([0, 0.4, 0.6, 1], 2, -1, 0.001)).toEqual([0, 0.4, 0.401, 1]);
  });

  it("is Contrast Equalizer 2.2's node move, to the last bit", () => {
    const r = random(3);
    for (let i = 0; i < 2000; i++) {
      const xs = [0, 0.1 + r() * 0.2, 0.35 + r() * 0.1, 0.5 + r() * 0.1, 0.7 + r() * 0.2, 1];
      const k = Math.floor(r() * 6);
      const to = r() * 1.2 - 0.1;
      expect(moveBandPosition(xs, k, to, 0.001)).toEqual(equalizerMove(xs, k, to));
    }
  });
});

describe("scaleRadius", () => {
  it("grows a tenth a step up and shrinks a tenth a step down, inside its bounds", () => {
    expect(scaleRadius(0.2, 1, [0.05, 1])).toBeCloseTo(0.22, 12);
    expect(scaleRadius(0.2, -1, [0.05, 1])).toBeCloseTo(0.18, 12);
    expect(scaleRadius(0.95, 3, [0.05, 1])).toBe(1);
    expect(scaleRadius(0.051, -2, [0.05, 1])).toBe(0.05);
  });

  it("matches Contrast Equalizer 2.2's wheel a notch at a time", () => {
    let ours = 1 / 6;
    let theirs = 1 / 6;
    for (const sign of [1, 1, -1, 1, -1, -1, -1, 1]) {
      ours = scaleRadius(ours, sign, [0.25 / 6, 1]);
      theirs = Math.min(1, Math.max(0.25 / 6, theirs * (1 - 0.1 * -sign)));
      expect(ours).toBe(theirs);
    }
  });
});

describe("nearestBand", () => {
  it("finds the band nearest x, the first of two as near", () => {
    expect(nearestBand([0, 0.5, 1], 0.2)).toBe(0);
    expect(nearestBand([0, 0.5, 1], 0.25)).toBe(0);
    expect(nearestBand([0, 0.5, 1], 0.8)).toBe(2);
  });
});
