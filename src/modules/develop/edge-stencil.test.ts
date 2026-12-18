// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The edge-aware brush (api.develop.brush.edgeStencil): a dab covers only
// the part of its disc whose colour and brightness match the colour under its
// centre, judged on the mask frame when it is painted.

import { describe, expect, it } from "vitest";
import { EDGE_STENCIL_MAX_CELLS, EDGE_STENCIL_MIN_CELLS, edgeStencilLevels } from "@/catalog/brush-edge";
import { BRUSH_EDGE_DEFAULTS, edgeStencil, type EdgeFrame } from "./edge-stencil";

type Rgb = readonly [number, number, number];

/** A 2:1 frame, `left` up to u 0.5 and `right` past it. */
function split(left: Rgb, right: Rgb, width = 128, height = 64): EdgeFrame {
  const data = new Float32Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const c = x < width / 2 ? left : right;
      data.set([c[0], c[1], c[2], 1], (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

const RUST: Rgb = [0.6, 0.3, 0.2];
const SKY: Rgb = [0.1, 0.2, 0.6];

/** The stencil's level at a dab-relative point, -1 to 1 across its square. */
function levelAt(edge: string | undefined, u: number, v: number): number {
  const read = edgeStencilLevels(edge);
  if (!read) throw new Error("no stencil");
  const cell = (t: number) => Math.min(read.size - 1, Math.floor(((t + 1) / 2) * read.size));
  return read.levels[cell(v) * read.size + cell(u)];
}

describe("an edge-aware dab", () => {
  // Centred in the rust, its disc reaching across u 0.5 into the sky.
  const dab = { x: 0.44, y: 0.5, radius: 0.25 };

  it("covers what matches the colour under its centre and stops at the edge", () => {
    const edge = edgeStencil(split(RUST, SKY), dab, BRUSH_EDGE_DEFAULTS.sensitivity);
    expect(levelAt(edge, -0.6, 0)).toBeGreaterThan(0.95);
    expect(levelAt(edge, 0, 0)).toBeGreaterThan(0.95);
    expect(levelAt(edge, 0.8, 0)).toBeLessThan(0.05);
    expect(levelAt(edge, 0.8, 0.5)).toBeLessThan(0.05);
  });

  it("takes the colour under its centre, whichever side that is", () => {
    const edge = edgeStencil(split(RUST, SKY), { ...dab, x: 0.56 }, BRUSH_EDGE_DEFAULTS.sensitivity);
    expect(levelAt(edge, -0.8, 0)).toBeLessThan(0.05);
    expect(levelAt(edge, 0.6, 0)).toBeGreaterThan(0.95);
  });

  it("needs no stencil where its whole disc matches", () => {
    expect(edgeStencil(split(RUST, SKY), { x: 0.2, y: 0.5, radius: 0.2 }, 1)).toBeUndefined();
  });

  it("paints across a slight change at low sensitivity and stops at it at high", () => {
    const frame = split(RUST, [0.5, 0.3, 0.2]);
    expect(edgeStencil(frame, dab, 0)).toBeUndefined();
    expect(levelAt(edgeStencil(frame, dab, 1), 0.8, 0)).toBeLessThan(0.05);
  });

  it("tells highlights apart past 1, as the full-range frame holds them", () => {
    const edge = edgeStencil(split([4, 4, 4], [1.2, 1.2, 1.2]), dab, BRUSH_EDGE_DEFAULTS.sensitivity);
    expect(levelAt(edge, -0.6, 0)).toBeGreaterThan(0.95);
    expect(levelAt(edge, 0.8, 0)).toBeLessThan(0.05);
  });

  it("holds the stencil's cells between the smallest and largest a dab takes", () => {
    const frame = split(RUST, SKY);
    const tiny = edgeStencilLevels(edgeStencil(frame, { x: 0.5, y: 0.5, radius: 0.002 }, 1));
    const huge = edgeStencilLevels(edgeStencil(frame, { x: 0.5, y: 0.5, radius: 0.5 }, 1));
    expect(tiny?.size).toBe(EDGE_STENCIL_MIN_CELLS);
    expect(huge?.size).toBe(EDGE_STENCIL_MAX_CELLS);
  });

  it("reads the frame's edge pixels for a dab that reaches past the photo", () => {
    const edge = edgeStencil(split(RUST, SKY), { x: 0.02, y: 0.05, radius: 0.2 }, 1);
    expect(edge).toBeUndefined();
  });
});
