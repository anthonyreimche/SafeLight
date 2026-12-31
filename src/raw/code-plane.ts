// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A decoded file's codes to a picture, whatever container they came from: each
// channel through its decode table and the three through a matrix into linear
// Rec.709, nothing clamped, averaged down in linear light. A frame keeps that as
// half floats, turned upright; a thumbnail is clipped and sRGB-encoded.

import { normalizeRotation } from "@/catalog/orient";
import type { InputColour } from "@/rendering/input-colour";
import { placement } from "./frame-job";
import { halfBits } from "./half-float";
import type { HalfFrame } from "./profile-frame";

export interface FrameShape {
  /** The long edge to average the frame down to; full size without one. */
  targetEdge?: number;
  /** Clockwise degrees (a quarter-turn step) to bake into the frame. */
  turn?: number;
}

/** Each channel's linear value at each of its codes. */
type CodeTable = Float32Array | Float64Array;
export type CodeTables = readonly [CodeTable, CodeTable, CodeTable];

/** Samples to average: `channels` to a pixel, `rowStride` to a row, each
 *  channel's codes looked up in `tables`, or, with none, read as linear
 *  values with anything not finite as 0. */
export interface CodePlane {
  data: ArrayLike<number>;
  width: number;
  height: number;
  /** Red, green and blue first; fewer than three are grey first. */
  channels: number;
  rowStride: number;
  tables: CodeTables | null;
  /** Which of a pixel's samples is its alpha, when a pixel at 0 is to count as
   *  black. */
  alpha?: number;
}

type BoxVisitor = (x: number, y: number, r: number, g: number, b: number) => void;

const finite = (v: number): number => (v - v === 0 ? v : 0);

function outputSize(width: number, height: number, edge: number | undefined): [number, number] {
  const scale = edge ? Math.min(1, edge / Math.max(width, height)) : 1;
  return scale < 1
    ? [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))]
    : [width, height];
}

/** Each of the `w` × `h` boxes `plane` divides into, its linear channels averaged. */
function averageBoxes(plane: CodePlane, w: number, h: number, visit: BoxVisitor): void {
  const { data, width, height, channels, rowStride, tables, alpha = -1 } = plane;
  const green = channels < 3 ? 0 : 1;
  const blue = channels < 3 ? 0 : 2;
  for (let y = 0; y < h; y++) {
    const sy0 = Math.floor((y * height) / h);
    const sy1 = Math.max(sy0 + 1, Math.floor(((y + 1) * height) / h));
    for (let x = 0; x < w; x++) {
      const sx0 = Math.floor((x * width) / w);
      const sx1 = Math.max(sx0 + 1, Math.floor(((x + 1) * width) / w));
      let sr = 0, sg = 0, sb = 0;
      for (let sy = sy0; sy < sy1; sy++) {
        const end = sy * rowStride + sx1 * channels;
        let s = sy * rowStride + sx0 * channels;
        if (tables) {
          const [ofRed, ofGreen, ofBlue] = tables;
          for (; s < end; s += channels) {
            if (alpha >= 0 && data[s + alpha] === 0) continue;
            sr += ofRed[data[s]];
            sg += ofGreen[data[s + green]];
            sb += ofBlue[data[s + blue]];
          }
        } else {
          for (; s < end; s += channels) {
            sr += finite(data[s]);
            sg += finite(data[s + green]);
            sb += finite(data[s + blue]);
          }
        }
      }
      const n = (sy1 - sy0) * (sx1 - sx0);
      visit(x, y, sr / n, sg / n, sb / n);
    }
  }
}

const HALF_ONE = halfBits(1);

export function toHalfFrame(plane: CodePlane, toRec709: readonly number[], shape: FrameShape): HalfFrame {
  const { width, height } = plane;
  const [w, h] = outputSize(width, height, shape.targetEdge);
  const rotation = normalizeRotation(shape.turn ?? 0);
  const { base, dx, dy } = placement(w, h, rotation);
  const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = toRec709;
  const out = new Uint16Array(w * h * 4);
  averageBoxes(plane, w, h, (x, y, r, g, b) => {
    const o = base + x * dx + y * dy;
    out[o] = halfBits(finite(m0 * r + m1 * g + m2 * b));
    out[o + 1] = halfBits(finite(m3 * r + m4 * g + m5 * b));
    out[o + 2] = halfBits(finite(m6 * r + m7 * g + m8 * b));
    out[o + 3] = HALF_ONE;
  });
  const swap = rotation === 90 || rotation === 270;
  return {
    data: out,
    width: swap ? h : w,
    height: swap ? w : h,
    fullWidth: swap ? height : width,
    fullHeight: swap ? width : height,
  };
}

const srgbEncode = (v: number): number =>
  Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));

export function toThumb(
  plane: CodePlane,
  toRec709: readonly number[],
  maxEdge: number,
): { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number } {
  const [w, h] = outputSize(plane.width, plane.height, maxEdge);
  const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = toRec709;
  const out = new Uint8ClampedArray(w * h * 4);
  const clip = (v: number) => (v > 0 ? (v < 1 ? v : 1) : 0);
  averageBoxes(plane, w, h, (x, y, r, g, b) => {
    const o = (y * w + x) * 4;
    out[o] = srgbEncode(clip(m0 * r + m1 * g + m2 * b));
    out[o + 1] = srgbEncode(clip(m3 * r + m4 * g + m5 * b));
    out[o + 2] = srgbEncode(clip(m6 * r + m7 * g + m8 * b));
    out[o + 3] = 255;
  });
  return { data: out, width: w, height: h };
}

export function codeTables(colour: InputColour, bits: number): CodeTables {
  const max = (1 << bits) - 1;
  const table = (curve: (v: number) => number) => {
    const out = new Float32Array(max + 1);
    for (let code = 0; code <= max; code++) out[code] = finite(curve(code / max));
    return out;
  };
  const [r, g, b] = colour.curves;
  const red = table(r);
  return [red, g === r ? red : table(g), b === r ? red : table(b)];
}

/** One channel of an input profile's transform, read at each code of `bits`:
 *  the code's place among the table's even steps, interpolated between the two
 *  samples around it. */
export function transformTable(samples: Float32Array, bits: number): Float64Array {
  const max = (1 << bits) - 1;
  const last = samples.length - 1;
  const out = new Float64Array(max + 1);
  for (let code = 0; code <= max; code++) {
    const p = (code / max) * last;
    const i = Math.min(last - 1, Math.floor(p));
    out[code] = samples[i] + (samples[i + 1] - samples[i]) * (p - i);
  }
  return out;
}
