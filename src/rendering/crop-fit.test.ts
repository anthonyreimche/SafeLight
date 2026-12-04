// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The largest centred crop the geometry leaves without empty corners, as
// Crop & Straighten's constrain and Transform's apply size it.

import { describe, expect, it } from "vitest";
import { maxCropForTransform } from "./crop-fit";
import { imageSpaceMatrix } from "./geometry";
import { mat3Apply, type Mat3 } from "./transform";

const I: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const rot = (deg: number): Mat3 => {
  const t = (deg * Math.PI) / 180;
  return [Math.cos(t), -Math.sin(t), 0, Math.sin(t), Math.cos(t), 0, 0, 0, 1];
};
const straightened = (deg: number, aspect: number) => imageSpaceMatrix({ square: rot(deg), normalized: I }, aspect);

describe("maxCropForTransform", () => {
  it("is the whole image with no geometry and no ratio", () => {
    expect(maxCropForTransform(I, 0, 1.5)).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });

  it("takes no ratio from a negative or non-finite one", () => {
    expect(maxCropForTransform(I, -1, 1.5)).toEqual({ x: 0, y: 0, width: 1, height: 1 });
    expect(maxCropForTransform(I, Number.NaN, 1.5)).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });

  it("takes no ratio on an image whose own aspect isn't a positive number", () => {
    for (const aspect of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(maxCropForTransform(I, 1, aspect)).toEqual({ x: 0, y: 0, width: 1, height: 1 });
    }
  });

  it("is the largest centred crop of the ratio, in pixels, with no geometry", () => {
    const crop = maxCropForTransform(I, 1, 1.5);
    expect(crop.width).toBeCloseTo(2 / 3, 12);
    expect(crop.height).toBe(1);
    expect(crop.x).toBeCloseTo(1 / 6, 12);
    expect(crop.y).toBe(0);
  });

  it("shrinks about the centre until a straightened photo leaves no empty corner", () => {
    const aspect = 1.5;
    const deg = 10;
    const t = (deg * Math.PI) / 180;
    const largest = Math.min(aspect / (aspect * Math.cos(t) + Math.sin(t)), 1 / (aspect * Math.sin(t) + Math.cos(t)));
    const inverse = straightened(deg, aspect);
    const crop = maxCropForTransform(inverse, aspect, aspect);
    expect(crop.width).toBeCloseTo(largest, 6);
    expect(crop.height).toBeCloseTo(largest, 6);
    expect(crop.x + crop.width / 2).toBeCloseTo(0.5, 12);
    expect(crop.y + crop.height / 2).toBeCloseTo(0.5, 12);
    for (const [x, y] of [
      [crop.x, crop.y],
      [crop.x + crop.width, crop.y],
      [crop.x, crop.y + crop.height],
      [crop.x + crop.width, crop.y + crop.height],
    ]) {
      const source = mat3Apply(inverse, x, y);
      expect(source.x).toBeGreaterThanOrEqual(-1e-6);
      expect(source.x).toBeLessThanOrEqual(1 + 1e-6);
      expect(source.y).toBeGreaterThanOrEqual(-1e-6);
      expect(source.y).toBeLessThanOrEqual(1 + 1e-6);
    }
  });

  it("keeps the ratio while it shrinks", () => {
    const crop = maxCropForTransform(straightened(-7, 1.5), 1, 1.5);
    expect((crop.width * 1.5) / crop.height).toBeCloseTo(1, 9);
    expect(crop.height).toBeLessThan(1);
  });
});
