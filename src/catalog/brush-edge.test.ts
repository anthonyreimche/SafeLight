// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// An edge-aware dab's stencil (BrushDab.edge): how it is written into an edit,
// read back, and turned into the shape the coverage bake and the tint stamp.

import { describe, expect, it } from "vitest";
import {
  EDGE_STENCIL_MAX_CELLS,
  EDGE_STENCIL_MIN_CELLS,
  edgeShapeAlpha,
  edgeStencilLevels,
  encodeEdgeStencil,
} from "./brush-edge";

/** Full on the left half of the dab, empty on the right. */
function leftHalf(size: number): number[] {
  return Array.from({ length: size * size }, (_, i) => (i % size < size / 2 ? 1 : 0));
}

describe("an edge stencil", () => {
  it("reads back the levels it was written with, a cell a character", () => {
    const levels = Array.from({ length: 36 }, (_, i) => i / 35);
    const edge = encodeEdgeStencil(levels, 6);
    expect(edge).toHaveLength(36);
    const read = edgeStencilLevels(edge);
    expect(read?.size).toBe(6);
    read?.levels.forEach((v, i) => expect(Math.abs(v - levels[i])).toBeLessThanOrEqual(1 / 126));
  });

  it("holds levels outside 0 to 1 to the ends", () => {
    const read = edgeStencilLevels(encodeEdgeStencil([-1, 2, 0.5, Number.NaN, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 4));
    expect([...(read?.levels.slice(0, 4) ?? [])].map((v) => Math.round(v * 63))).toEqual([0, 63, 32, 0]);
  });

  it("is refused unless it is a square of known cells within the sizes a dab takes", () => {
    const ok = encodeEdgeStencil(leftHalf(EDGE_STENCIL_MIN_CELLS), EDGE_STENCIL_MIN_CELLS);
    expect(edgeStencilLevels(ok)).not.toBeNull();
    expect(edgeStencilLevels(undefined)).toBeNull();
    expect(edgeStencilLevels(7)).toBeNull();
    expect(edgeStencilLevels(ok.slice(1))).toBeNull();
    expect(edgeStencilLevels(`${ok.slice(1)}*`)).toBeNull();
    const small = EDGE_STENCIL_MIN_CELLS - 1;
    expect(edgeStencilLevels("A".repeat(small * small))).toBeNull();
    const large = EDGE_STENCIL_MAX_CELLS + 1;
    expect(edgeStencilLevels("A".repeat(large * large))).toBeNull();
  });
});

describe("an edge-aware dab's shape", () => {
  const px = 32;
  const at = (alpha: Uint8ClampedArray, x: number, y: number) => alpha[y * px + x];

  it("is the feathered disc where the whole stencil is full", () => {
    const read = edgeStencilLevels(encodeEdgeStencil(new Array(64).fill(1), 8))!;
    const alpha = edgeShapeAlpha(read, 0, px);
    expect(at(alpha, 16, 16)).toBe(255);
    expect(at(alpha, 2, 16)).toBe(255);
    expect(at(alpha, 0, 0)).toBe(0);
    const soft = edgeShapeAlpha(read, 1, px);
    expect(at(soft, 16, 16)).toBeGreaterThan(240);
    expect(at(soft, 24, 16)).toBeLessThan(at(soft, 20, 16));
    expect(at(soft, 20, 16)).toBeLessThan(at(soft, 16, 16));
  });

  it("covers only the stencil's full cells", () => {
    const alpha = edgeShapeAlpha(edgeStencilLevels(encodeEdgeStencil(leftHalf(8), 8))!, 0, px);
    expect(at(alpha, 6, 16)).toBe(255);
    expect(at(alpha, 26, 16)).toBe(0);
    expect(at(alpha, 16, 6)).toBeGreaterThan(0);
    expect(at(alpha, 16, 6)).toBeLessThan(255);
  });
});
