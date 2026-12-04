// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A brush tip's thumbnail: white paint whose alpha is the tip's shape, brought
// down to a small edge, its densest pixel shown full so a faint tip still reads.

import { describe, expect, it } from "vitest";
import { tipThumbnailPixels } from "./brush-tip-thumbnail";

const alphaOf = (width: number, height: number, fill: (x: number, y: number) => number) => {
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data[y * width + x] = fill(x, y);
  return { width, height, data };
};

const alphas = (rgba: Uint8ClampedArray) => [...rgba].filter((_, i) => i % 4 === 3);

describe("tipThumbnailPixels", () => {
  it("is white, its alpha the tip's", () => {
    const px = tipThumbnailPixels(alphaOf(2, 1, (x) => (x === 0 ? 255 : 0)), 48);
    expect(px.width).toBe(2);
    expect(px.height).toBe(1);
    expect([...px.rgba]).toEqual([255, 255, 255, 255, 255, 255, 255, 0]);
  });

  it("fits the long edge to `edge`, keeping the shape's proportions", () => {
    const px = tipThumbnailPixels(alphaOf(128, 64, () => 255), 32);
    expect([px.width, px.height]).toEqual([32, 16]);
    expect(alphas(px.rgba).every((a) => a === 255)).toBe(true);
  });

  it("averages the area each pixel covers", () => {
    const stripes = alphaOf(4, 4, (x) => (x % 2 === 0 ? 255 : 0));
    const half = alphaOf(4, 4, (x) => (x < 2 ? 200 : 0));
    expect(alphas(tipThumbnailPixels(half, 2).rgba)).toEqual([255, 0, 255, 0]);
    expect(alphas(tipThumbnailPixels(stripes, 2).rgba)).toEqual([255, 255, 255, 255]);
  });

  it("shows a faint tip's densest pixel at full", () => {
    expect(alphas(tipThumbnailPixels(alphaOf(2, 1, (x) => (x === 0 ? 40 : 20)), 48).rgba)).toEqual([255, 128]);
  });

  it("leaves an empty tip empty", () => {
    expect(alphas(tipThumbnailPixels(alphaOf(3, 3, () => 0), 48).rgba)).toEqual(Array(9).fill(0));
  });
});
