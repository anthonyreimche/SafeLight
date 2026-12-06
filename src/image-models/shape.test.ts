// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A mask drawn with Edge and Feather (api.imageModels.shapeMask): Edge moves
// the outline out or in by up to 1.5 % of the long edge, Feather blurs it as
// Fuzzy Select does, and an inverted mask is shaped as the complement.

import { describe, expect, it } from "vitest";
import { EDGE_REACH, edgeRadius, feather, featherRadius, growOrShrink, shapeMask, type Raster } from "./shape";

function raster(width: number, height: number, fill: (x: number, y: number) => number): Raster {
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data[y * width + x] = fill(x, y);
  return { width, height, data };
}

const covered = (data: Uint8Array) => data.reduce((n, v) => n + (v >= 128 ? 1 : 0), 0);

describe("radii", () => {
  it("scales Edge with the long edge, 1.5 % at 100 either way", () => {
    expect(EDGE_REACH).toBe(0.015);
    expect(edgeRadius(100, 2048, 1365)).toBe(31);
    expect(edgeRadius(-100, 2048, 1365)).toBe(31);
    expect(edgeRadius(50, 2048, 1365)).toBe(15);
    expect(edgeRadius(0, 2048, 1365)).toBe(0);
    expect(edgeRadius(400, 200, 100)).toBe(3);
  });

  it("scales Feather as Fuzzy Select does, 1 % of the long edge at 100", () => {
    expect(featherRadius(100, 2048, 1000)).toBeCloseTo(20.48);
    expect(featherRadius(10, 2048, 1000)).toBeCloseTo(2.048);
    expect(featherRadius(-5, 2048, 1000)).toBe(0);
  });
});

describe("growing and shrinking", () => {
  it("grows a point into a square of the radius", () => {
    const out = growOrShrink(raster(21, 21, (x, y) => (x === 10 && y === 10 ? 255 : 0)), 3, true);
    expect(covered(out)).toBe(49);
    expect(out[7 * 21 + 7]).toBe(255);
    expect(out[13 * 21 + 13]).toBe(255);
    expect(out[6 * 21 + 10]).toBe(0);
  });

  it("shrinks a block by the radius on every side", () => {
    const block = raster(30, 30, (x, y) => (x >= 10 && x < 20 && y >= 10 && y < 20 ? 255 : 0));
    const out = growOrShrink(block, 3, false);
    expect(covered(out)).toBe(16);
    expect(out[13 * 30 + 13]).toBe(255);
    expect(out[12 * 30 + 13]).toBe(0);
  });

  it("doesn't shrink a selection away from the frame's edge", () => {
    const sky = raster(20, 20, (_x, y) => (y < 8 ? 255 : 0));
    const out = growOrShrink(sky, 2, false);
    expect(out[0]).toBe(255);
    expect(out[5 * 20 + 19]).toBe(255);
    expect(out[6 * 20]).toBe(0);
  });

  it("keeps soft values and moves them as a whole", () => {
    const ramp = raster(9, 1, (x) => x * 30);
    expect([...growOrShrink(ramp, 1, true)]).toEqual([30, 60, 90, 120, 150, 180, 210, 240, 240]);
    expect([...growOrShrink(ramp, 1, false)]).toEqual([0, 0, 30, 60, 90, 120, 150, 180, 210]);
  });
});

describe("feather", () => {
  it("softens a hard edge into a ramp, keeping the far sides", () => {
    const half = raster(40, 1, (x) => (x < 20 ? 255 : 0));
    const out = feather(half.data, 40, 1, 3);
    expect(out[0]).toBe(255);
    expect(out[39]).toBe(0);
    for (let x = 1; x < 40; x++) expect(out[x]).toBeLessThanOrEqual(out[x - 1]);
    expect(out[19]).toBeGreaterThan(0);
    expect(out[19]).toBeLessThan(255);
  });
});

describe("shapeMask", () => {
  const subject = raster(200, 100, (x, y) => (x >= 50 && x < 150 && y >= 25 && y < 75 ? 255 : 0));

  it("hands back the mask unchanged with nothing to do, as a copy", () => {
    const out = shapeMask(subject, {});
    expect(out).toEqual(subject.data);
    expect(out).not.toBe(subject.data);
  });

  it("covers more with Edge to the right and less to the left", () => {
    const base = covered(subject.data);
    expect(covered(shapeMask(subject, { edge: 100 }))).toBeGreaterThan(base);
    expect(covered(shapeMask(subject, { edge: -100 }))).toBeLessThan(base);
  });

  it("softens with Feather without moving the outline much", () => {
    const out = shapeMask(subject, { feather: 100 });
    expect(new Set(out).size).toBeGreaterThan(2);
    expect(Math.abs(covered(out) - covered(subject.data))).toBeLessThan(covered(subject.data) * 0.05);
  });

  it("draws the complement when inverted, so Edge grows the background into the subject", () => {
    const background = shapeMask(subject, { invert: true });
    expect(background[0]).toBe(255);
    expect(background[50 * 200 + 100]).toBe(0);
    expect(covered(background)).toBe(subject.data.length - covered(subject.data));
    expect(covered(shapeMask(subject, { invert: true, edge: 100 }))).toBeGreaterThan(covered(background));
  });

  it("holds Edge and Feather to their ranges and reads anything else as none", () => {
    expect(shapeMask(subject, { edge: 1000 })).toEqual(shapeMask(subject, { edge: 100 }));
    expect(shapeMask(subject, { edge: Number.NaN, feather: Number.POSITIVE_INFINITY })).toEqual(subject.data);
  });
});
