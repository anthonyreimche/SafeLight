// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The reduction of an export's source to the size it is drawn at. Kept apart so
// frame-worker.ts can run it: no DOM, no renderer.

import { encodeHalf, halfToFloatTable } from "./half-float";

/** Where each of `from` pixels falls among `to` cells, `to` ≤ `from`: in `cell[i]`
 *  for the share `inside[i]` of the cell, and the next for `beyond[i]` of that one. */
function sharesOf(from: number, to: number) {
  const cell = new Int32Array(from);
  const inside = new Float64Array(from);
  const beyond = new Float64Array(from);
  for (let i = 0; i < from; i++) {
    // In to-ths of a pixel every bound is whole, so the shares are exact.
    const lo = i * to;
    cell[i] = Math.floor(lo / from);
    const over = Math.max(0, lo + to - (cell[i] + 1) * from);
    inside[i] = (to - over) / from;
    beyond[i] = over / from;
  }
  return { cell, inside, beyond };
}

/** A linear RGBA frame: floats, or halves as the RAW cache keeps them. */
export interface AverageJob {
  data: Float32Array | Uint16Array;
  width: number;
  height: number;
  /** The long edge to average the frame down to. */
  maxEdge: number;
}

export interface AveragedFrame {
  data: Uint16Array<ArrayBuffer>;
  width: number;
  height: number;
}

/** The frame averaged down so its long edge is at most `maxEdge`, as halves, each
 *  pixel counting for the part of it inside the cell. The averages of the upload
 *  and the cache entry take whole pixels (source-cache.ts capFloatToEdge), which
 *  moves detail by up to half a pixel and, near 1:1, averages some cells and not
 *  others. */
export function averageFrame({ data, width: W, height: H, maxEdge }: AverageJob): AveragedFrame {
  const scale = Math.min(1, maxEdge / Math.max(W, H));
  const w = Math.max(1, Math.round(W * scale));
  const h = Math.max(1, Math.round(H * scale));
  const across = sharesOf(W, w);
  const down = sharesOf(H, h);
  const table = data instanceof Uint16Array ? halfToFloatTable() : null;
  // One source row as floats, then averaged across, with room for the empty
  // share the last pixel has of the cell after the last.
  const line = new Float32Array(W * 4);
  const row = new Float32Array((w + 1) * 4);
  const out = new Float32Array(w * h * 4);
  for (let sy = 0; sy < H; sy++) {
    const start = sy * W * 4;
    if (table) for (let i = 0; i < line.length; i++) line[i] = table[data[start + i]];
    else line.set(data.subarray(start, start + line.length));
    row.fill(0);
    for (let x = 0, i = 0; x < W; x++, i += 4) {
      const o = across.cell[x] * 4;
      const inside = across.inside[x];
      const beyond = across.beyond[x];
      const r = line[i], g = line[i + 1], b = line[i + 2], a = line[i + 3];
      row[o] += inside * r; row[o + 1] += inside * g; row[o + 2] += inside * b; row[o + 3] += inside * a;
      if (beyond > 0) {
        row[o + 4] += beyond * r; row[o + 5] += beyond * g; row[o + 6] += beyond * b; row[o + 7] += beyond * a;
      }
    }
    const top = down.cell[sy] * w * 4;
    const inside = down.inside[sy];
    const beyond = down.beyond[sy];
    for (let i = 0; i < w * 4; i++) out[top + i] += inside * row[i];
    if (beyond > 0) for (let i = 0, next = top + w * 4; i < w * 4; i++) out[next + i] += beyond * row[i];
  }
  return { data: encodeHalf(out), width: w, height: h };
}
