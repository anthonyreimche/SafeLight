// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What a model reads and what is made of its answer: the photo stretched to
// the model's square and normalized, the answer turned into 0 to 1 by the
// model's activation, put back over the photo at the mask's size, and its
// edges pulled onto the photo's by a colour guided filter.

import { describe, expect, it } from "vitest";
import { activate, maskFromAnswer, maskSize, modelInput, resample, resizeRgba, MAX_MASK_EDGE } from "./maths";

const IMAGENET = { mean: [0.485, 0.456, 0.406], std: [0.229, 0.224, 0.225] } as const;

function rgba(width: number, height: number, pixel: (x: number, y: number) => [number, number, number]): Uint8ClampedArray {
  const out = new Uint8ClampedArray(4 * width * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const [r, g, b] = pixel(x, y);
      out.set([r, g, b, 255], 4 * (y * width + x));
    }
  return out;
}

describe("maskSize", () => {
  it("caps the long edge at 1024 and keeps the shape", () => {
    expect(MAX_MASK_EDGE).toBe(1024);
    expect(maskSize(2048, 1365)).toEqual({ width: 1024, height: 683 });
    expect(maskSize(600, 400)).toEqual({ width: 600, height: 400 });
  });
});

describe("resample", () => {
  it("keeps a flat plane flat and lines texel centres up", () => {
    expect([...resample(new Float32Array([0.5, 0.5, 0.5, 0.5]), 2, 2, 3, 3)]).toEqual(new Array(9).fill(0.5));
    expect([...resample(new Float32Array([0, 1]), 2, 1, 4, 1)]).toEqual([0, 0.25, 0.75, 1]);
  });
});

describe("modelInput", () => {
  it("lays the photo out as three planes at the model's size, each normalized", () => {
    const px = rgba(4, 2, () => [255, 0, 128]);
    const input = modelInput(px, 4, 2, 8, IMAGENET.mean, IMAGENET.std);
    expect(input.length).toBe(3 * 64);
    expect(input[0]).toBeCloseTo((1 - 0.485) / 0.229, 5);
    expect(input[64]).toBeCloseTo((0 - 0.456) / 0.224, 5);
    expect(input[128 + 63]).toBeCloseTo((128 / 255 - 0.406) / 0.225, 5);
  });

  it("stretches the photo to the square, left half to left half", () => {
    const px = rgba(4, 2, (x) => (x < 2 ? [255, 255, 255] : [0, 0, 0]));
    const input = modelInput(px, 4, 2, 8, [0, 0, 0], [1, 1, 1]);
    expect(input[0]).toBeCloseTo(1);
    expect(input[7]).toBeCloseTo(0);
    expect(input[7 * 8]).toBeCloseTo(1);
  });
});

describe("resizeRgba", () => {
  it("is the photo itself at its own size", () => {
    const px = rgba(3, 2, (x, y) => [x * 50, y * 50, 7]);
    expect([...resizeRgba(px, 3, 2, 3, 2)]).toEqual([...px]);
  });
});

describe("activate", () => {
  it("reads logits through a sigmoid", () => {
    const out = activate(new Float32Array([0, 10, -10]), "sigmoid");
    expect(out[0]).toBeCloseTo(0.5);
    expect(out[1]).toBeGreaterThan(0.9999);
    expect(out[2]).toBeLessThan(0.0001);
  });

  it("clips a linear answer to 0 and 1", () => {
    expect([...activate(new Float32Array([-0.5, 0.25, 1.5]), "linear")]).toEqual([0, 0.25, 1]);
  });

  it("stretches an answer over 0 to 1, and a flat one to nothing", () => {
    expect([...activate(new Float32Array([2, 4, 6]), "stretch")]).toEqual([0, 0.5, 1]);
    expect([...activate(new Float32Array([3, 3]), "stretch")]).toEqual([0, 0]);
  });
});

describe("maskFromAnswer", () => {
  it("puts the answer back over the photo at the frame's size, its edge on the photo's", () => {
    const width = 64;
    const height = 32;
    const px = rgba(width, height, (x) => (x < 40 ? [230, 200, 40] : [40, 60, 200]));
    const size = 16;
    // The model's answer puts the edge a little off, at 3/8 of the way across.
    const answer = new Float32Array(size * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) answer[y * size + x] = x < 6 ? 8 : -8;
    const mask = maskFromAnswer(answer, size, size, "sigmoid", px, width, height);
    expect(mask.width).toBe(width);
    expect(mask.height).toBe(height);
    expect(mask.data[16 * width + 5]).toBeGreaterThan(200);
    expect(mask.data[16 * width + 60]).toBeLessThan(30);
  });

  it("refuses an answer that isn't numbers, rather than drawing it as nothing", () => {
    const px = rgba(8, 4, () => [0, 0, 0]);
    const answer = new Float32Array(16).fill(Number.NaN);
    expect(() => maskFromAnswer(answer, 4, 4, "sigmoid", px, 8, 4)).toThrow(RangeError);
  });

  it("refuses an answer that overflowed to infinity, which would stretch to nothing", () => {
    const px = rgba(8, 4, () => [0, 0, 0]);
    const answer = new Float32Array(16).fill(0.5);
    answer[3] = Number.POSITIVE_INFINITY;
    expect(() => maskFromAnswer(answer, 4, 4, "stretch", px, 8, 4)).toThrow(RangeError);
    answer[3] = Number.NEGATIVE_INFINITY;
    expect(() => maskFromAnswer(answer, 4, 4, "sigmoid", px, 8, 4)).toThrow(RangeError);
  });
});
