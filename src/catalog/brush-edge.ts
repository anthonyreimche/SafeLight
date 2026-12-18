// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// An edge-aware dab's stencil (BrushDab.edge): how much of the dab's disc the
// brush may cover, judged against the photo when the dab was painted, so the
// edit holds it and every bake and export draws the same coverage. It is a
// square of cells across the dab's bounding square, row by row from the top,
// one character a cell: its level, 0 to 63, as a base64url digit.

/** The fewest and most cells across a stencil's side. */
export const EDGE_STENCIL_MIN_CELLS = 4;
export const EDGE_STENCIL_MAX_CELLS = 24;

const DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
/** The highest level a cell is written at: a level is this many steps of 1. */
export const EDGE_LEVEL_TOP = DIGITS.length - 1;
const LEVEL_OF = new Map([...DIGITS].map((c, i) => [c, i / EDGE_LEVEL_TOP]));

export interface EdgeStencil {
  /** Cells across a side. */
  size: number;
  /** size × size levels, 0 to 1, row by row from the top. */
  levels: Float32Array;
}

/** The stencil of `levels` (0 to 1, size × size, row by row from the top). */
export function encodeEdgeStencil(levels: ArrayLike<number>, size: number): string {
  let out = "";
  for (let i = 0; i < size * size; i++) {
    const v = levels[i];
    out += DIGITS[Number.isFinite(v) ? Math.round(Math.min(1, Math.max(0, v)) * EDGE_LEVEL_TOP) : 0];
  }
  return out;
}

/** The levels of a stencil, or null for anything that isn't one. */
export function edgeStencilLevels(edge: unknown): EdgeStencil | null {
  if (typeof edge !== "string") return null;
  const size = Math.round(Math.sqrt(edge.length));
  if (size * size !== edge.length || size < EDGE_STENCIL_MIN_CELLS || size > EDGE_STENCIL_MAX_CELLS) return null;
  const levels = new Float32Array(edge.length);
  for (let i = 0; i < edge.length; i++) {
    const level = LEVEL_OF.get(edge[i]);
    if (level === undefined) return null;
    levels[i] = level;
  }
  return { size, levels };
}

/** The stencil's level at (u, v), -1 to 1 across the dab's square, between
 *  the cells' centres. */
function levelAt({ size, levels }: EdgeStencil, u: number, v: number): number {
  const fx = Math.min(size - 1, Math.max(0, ((u + 1) / 2) * size - 0.5));
  const fy = Math.min(size - 1, Math.max(0, ((v + 1) / 2) * size - 0.5));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(x0 + 1, size - 1);
  const y1 = Math.min(y0 + 1, size - 1);
  const tx = fx - x0;
  const ty = fy - y0;
  const top = levels[y0 * size + x0] * (1 - tx) + levels[y0 * size + x1] * tx;
  const bottom = levels[y1 * size + x0] * (1 - tx) + levels[y1 * size + x1] * tx;
  return top * (1 - ty) + bottom * ty;
}

/** The dab as `px` × `px` alpha over its bounding square: the disc a dab of
 *  `feather` stamps (solid to 1 - feather of its radius, then falling to its
 *  edge), times the stencil. */
export function edgeShapeAlpha(stencil: EdgeStencil, feather: number, px: number): Uint8ClampedArray {
  const alpha = new Uint8ClampedArray(px * px);
  const core = Math.min(1, Math.max(0, 1 - feather));
  for (let y = 0; y < px; y++) {
    const v = ((y + 0.5) / px) * 2 - 1;
    for (let x = 0; x < px; x++) {
      const u = ((x + 0.5) / px) * 2 - 1;
      const d = Math.hypot(u, v);
      if (d >= 1) continue;
      const disc = d <= core ? 1 : (1 - d) / (1 - core);
      alpha[y * px + x] = Math.round(disc * levelAt(stencil, u, v) * 255);
    }
  }
  return alpha;
}
