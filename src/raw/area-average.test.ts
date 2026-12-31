// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { describe, expect, it } from "vitest";
import { averageFrame } from "./area-average";
import { encodeHalf, halfToFloat32 } from "./half-float";

describe("averageFrame", () => {
  /** The mean of `value` over cell `i` of `to` across `from` pixels, counted in `to`-ths of a pixel. */
  const meanOver = (from: number, to: number, i: number, value: (pixel: number) => number) => {
    let sum = 0;
    for (let k = i * from; k < (i + 1) * from; k++) sum += value(Math.floor(k / to));
    return sum / from;
  };
  const across = (x: number) => ((x * 37) % 11) / 8;
  const down = (y: number) => ((y * 29) % 7) / 8 - 0.25;
  const frame = (w: number, h: number) => {
    const data = new Float32Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([across(x), down(y), 40, 1], (y * w + x) * 4);
    return { data, width: w, height: h };
  };

  // Taking whole pixels, at 1.2 to 1 every fifth cell averages two and the rest one.
  it.each([[30, 20, 25], [30, 20, 13], [20, 30, 7], [31, 17, 30]])("weighs each pixel by the part of it in the cell, %i × %i to %i", (w, h, maxEdge) => {
    const out = averageFrame({ ...frame(w, h), maxEdge });
    expect(Math.max(out.width, out.height)).toBe(maxEdge);
    const data = halfToFloat32(out.data);
    for (let y = 0; y < out.height; y++) {
      for (let x = 0; x < out.width; x++) {
        const [r, g, b, a] = data.subarray((y * out.width + x) * 4);
        expect(r).toBeCloseTo(meanOver(w, out.width, x, across), 3);
        expect(g).toBeCloseTo(meanOver(h, out.height, y, down), 3);
        expect([b, a]).toEqual([40, 1]);
      }
    }
  });

  it("averages a cached preview's halves as the floats they hold", () => {
    const { data, width, height } = frame(37, 23);
    const halves = encodeHalf(data);
    const want = averageFrame({ data: halfToFloat32(halves), width, height, maxEdge: 16 });
    expect(averageFrame({ data: halves, width, height, maxEdge: 16 })).toEqual(want);
  });

  it("keeps a frame that fits at its size", () => {
    const { data, width, height } = frame(16, 9);
    expect(averageFrame({ data, width, height, maxEdge: 20 })).toEqual({ data: encodeHalf(data), width, height });
  });
});
