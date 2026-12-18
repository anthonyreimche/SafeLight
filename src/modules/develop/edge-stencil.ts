// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The edge-aware brush (api.develop.brush.edgeStencil): a dab covers only the
// part of its disc whose colour and brightness are close to the colour under
// its centre, so a stroke along a feathered edge stops at it. The test runs
// when the dab is painted, against the mask frame the painter captured, and
// its answer goes into the dab as a stencil (BrushDab.edge), so the program
// and the bake never need the photo to draw it again.

import type { BrushDab } from "@/catalog/types";
import { EDGE_LEVEL_TOP, EDGE_STENCIL_MAX_CELLS, EDGE_STENCIL_MIN_CELLS, encodeEdgeStencil } from "@/catalog/brush-edge";
import { LINEAR_SRGB_TO_LMS, LMS_TO_OKLAB } from "@/rendering/output-map";
import { BAKE_SIZE } from "@/rendering/webgl/mask-coverage";

/** A painter's edge setting: whether its dabs stop at edges, and how slight a
 *  change in colour and brightness stops them, 0 to 1. */
export interface BrushEdge {
  on: boolean;
  sensitivity: number;
}

export const BRUSH_EDGE_DEFAULTS: Readonly<BrushEdge> = Object.freeze({ on: false, sensitivity: 0.5 });

/** The frame a dab is judged against: RGBA floats, rows from source v 0, over
 *  the whole uncropped source, in linear Rec.709. captureFloatFrame's "mask"
 *  frame in its default space is one. */
export interface EdgeFrame {
  width: number;
  height: number;
  data: Float32Array;
}

/** The OkLab distance a colour may lie from the centre's and still be
 *  covered fully at sensitivity 0 and 1; between them it falls off
 *  geometrically. Above half of it coverage starts to fall, reaching none at
 *  the whole of it. */
const LOOSEST = 0.4;
const TIGHTEST = 0.02;

/** A cell for every two texels of the coverage bake across the dab. */
const CELLS_PER_RADIUS = BAKE_SIZE / 2;

/** Most samples along a cell's side, where a cell spans many frame pixels. */
const MAX_CELL_SAMPLES = 4;

type Lab = [number, number, number];

/** Cells across the stencil of a dab of `radius`. */
export function edgeStencilCells(radius: number): number {
  return Math.min(EDGE_STENCIL_MAX_CELLS, Math.max(EDGE_STENCIL_MIN_CELLS, Math.round(radius * CELLS_PER_RADIUS)));
}

function oklab(r: number, g: number, b: number): Lab {
  const m1 = LINEAR_SRGB_TO_LMS;
  const m2 = LMS_TO_OKLAB;
  const l = Math.cbrt(m1[0] * r + m1[1] * g + m1[2] * b);
  const m = Math.cbrt(m1[3] * r + m1[4] * g + m1[5] * b);
  const s = Math.cbrt(m1[6] * r + m1[7] * g + m1[8] * b);
  return [
    m2[0] * l + m2[1] * m + m2[2] * s,
    m2[3] * l + m2[4] * m + m2[5] * s,
    m2[6] * l + m2[7] * m + m2[8] * s,
  ];
}

/** The frame's colour at source (u, v), between pixel centres, held to its
 *  edge pixels past its sides. */
function colourAt(frame: EdgeFrame, u: number, v: number): Lab {
  const { width, height, data } = frame;
  const fx = Math.min(width - 1, Math.max(0, u * width - 0.5));
  const fy = Math.min(height - 1, Math.max(0, v * height - 0.5));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(x0 + 1, width - 1);
  const y1 = Math.min(y0 + 1, height - 1);
  const tx = fx - x0;
  const ty = fy - y0;
  const rgb = [0, 1, 2].map((c) => {
    const top = data[(y0 * width + x0) * 4 + c] * (1 - tx) + data[(y0 * width + x1) * 4 + c] * tx;
    const bottom = data[(y1 * width + x0) * 4 + c] * (1 - tx) + data[(y1 * width + x1) * 4 + c] * tx;
    return top * (1 - ty) + bottom * ty;
  });
  return oklab(rgb[0], rgb[1], rgb[2]);
}

function smoothstep(lo: number, hi: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}

/** The stencil (BrushDab.edge) of a dab painted over `frame`: each cell of
 *  its square covered as far as its colour lies within the tolerance
 *  `sensitivity` (0 to 1) sets of the colour under the dab's centre. Undefined
 *  when the whole disc matches, so the dab needs none. */
export function edgeStencil(
  frame: EdgeFrame,
  dab: Pick<BrushDab, "x" | "y" | "radius">,
  sensitivity: number,
): string | undefined {
  if (frame.width < 1 || frame.height < 1 || !(dab.radius > 0)) return undefined;
  const aspect = frame.width / frame.height;
  const s = Math.min(1, Math.max(0, Number.isFinite(sensitivity) ? sensitivity : BRUSH_EDGE_DEFAULTS.sensitivity));
  const tolerance = LOOSEST * Math.pow(TIGHTEST / LOOSEST, s);

  const pxU = 1 / frame.width;
  const pxV = 1 / frame.height;
  const centre: Lab = [0, 0, 0];
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const c = colourAt(frame, dab.x + i * pxU, dab.y + j * pxV);
      for (let k = 0; k < 3; k++) centre[k] += c[k] / 9;
    }
  }

  const cells = edgeStencilCells(dab.radius);
  const samples = Math.min(MAX_CELL_SAMPLES, Math.max(1, Math.ceil((2 * dab.radius * frame.height) / cells)));
  const levels = new Float32Array(cells * cells);
  let needed = false;
  for (let cy = 0; cy < cells; cy++) {
    for (let cx = 0; cx < cells; cx++) {
      let covered = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const u = ((cx + (sx + 0.5) / samples) / cells) * 2 - 1;
          const v = ((cy + (sy + 0.5) / samples) / cells) * 2 - 1;
          const c = colourAt(frame, dab.x + (u * dab.radius) / aspect, dab.y + v * dab.radius);
          const d = Math.hypot(c[0] - centre[0], c[1] - centre[1], c[2] - centre[2]);
          covered += 1 - smoothstep(tolerance / 2, tolerance, d);
        }
      }
      const level = covered / (samples * samples);
      levels[cy * cells + cx] = level;
      const u = ((cx + 0.5) / cells) * 2 - 1;
      const v = ((cy + 0.5) / cells) * 2 - 1;
      // A cell inside the disc that the stencil would write below its top level.
      if (u * u + v * v <= 1 && level < 1 - 0.5 / EDGE_LEVEL_TOP) needed = true;
    }
  }
  return needed ? encodeEdgeStencil(levels, cells) : undefined;
}
