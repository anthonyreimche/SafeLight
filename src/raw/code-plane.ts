// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A decoded file's codes to a picture, whatever container they came from: each
// channel through its decode table and the three through a matrix (or a profile's
// lookup tables) into linear Rec.709, nothing clamped, averaged down in linear light. A frame keeps that as
// half floats, turned upright; a thumbnail is clipped and sRGB-encoded.

import { normalizeRotation } from "@/catalog/orient";
import type { DecodeCurve, InputColour } from "@/rendering/input-colour";
import { placement } from "./frame-job";
import { writeHalfPixels } from "./half-float";
import type { RowReader } from "./ink-lab";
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
 *  values (through `curves`, if any) with anything not finite as 0. */
export interface CodePlane {
  data: ArrayLike<number>;
  width: number;
  height: number;
  /** Red, green and blue first; fewer than three are grey first. */
  channels: number;
  rowStride: number;
  tables: CodeTables | null;
  curves?: InputColour["curves"];
  /** What `InputColour.grid` is: applied to the channels before they are averaged. */
  grid?: InputColour["grid"];
  /** For samples that aren't grey or RGB: reads a row of them, in place of all that. */
  read?: RowReader;
  /** Which of a pixel's samples is its alpha, when a pixel at 0 is to count as
   *  black. */
  alpha?: number;
}

/** Takes row `y` of the output, three linear channels to a pixel. */
type RowVisitor = (y: number, rgb: Float64Array) => void;

const finite = (v: number): number => (v - v === 0 ? v : 0);

function outputSize(width: number, height: number, edge: number | undefined): [number, number] {
  const scale = edge ? Math.min(1, edge / Math.max(width, height)) : 1;
  return scale < 1
    ? [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))]
    : [width, height];
}

/** Row `y` of the plane's channels, linear, into `rgb`. */
function readRow(plane: CodePlane, y: number, rgb: Float64Array): void {
  const { data, channels, rowStride, tables, curves, grid, read, alpha = -1 } = plane;
  const green = channels < 3 ? 0 : 1;
  const blue = channels < 3 ? 0 : 2;
  let s = y * rowStride;
  if (read) {
    read(data, s, rgb);
    for (let i = 0; i < rgb.length; i++) rgb[i] = finite(rgb[i]);
  } else if (tables) {
    const [ofRed, ofGreen, ofBlue] = tables;
    for (let i = 0; i < rgb.length; i += 3, s += channels) {
      rgb[i] = ofRed[data[s]];
      rgb[i + 1] = ofGreen[data[s + green]];
      rgb[i + 2] = ofBlue[data[s + blue]];
    }
  } else {
    for (let i = 0; i < rgb.length; i += 3, s += channels) {
      rgb[i] = finite(data[s]);
      rgb[i + 1] = finite(data[s + green]);
      rgb[i + 2] = finite(data[s + blue]);
    }
    if (curves) for (let i = 0; i < rgb.length; i++) rgb[i] = finite(curves[i % 3](rgb[i]));
  }
  grid?.(rgb);
  if (alpha < 0) return;
  s = y * rowStride + alpha;
  for (let i = 0; i < rgb.length; i += 3, s += channels) {
    if (data[s] === 0) rgb[i] = rgb[i + 1] = rgb[i + 2] = 0;
  }
}

/** Each row of the `w` × `h` boxes `plane` divides into, its linear channels averaged. */
function averageRows(plane: CodePlane, w: number, h: number, visit: RowVisitor): void {
  const { width, height } = plane;
  const row = new Float64Array(width * 3);
  if (w === width && h === height) {
    for (let y = 0; y < h; y++) {
      readRow(plane, y, row);
      visit(y, row);
    }
    return;
  }
  const starts = Int32Array.from({ length: w + 1 }, (_, x) => Math.floor((x * width) / w));
  const mean = new Float64Array(w * 3);
  for (let y = 0; y < h; y++) {
    const top = Math.floor((y * height) / h);
    const bottom = Math.max(top + 1, Math.floor(((y + 1) * height) / h));
    mean.fill(0);
    for (let sy = top; sy < bottom; sy++) {
      readRow(plane, sy, row);
      for (let x = 0; x < w; x++) {
        let r = mean[x * 3];
        let g = mean[x * 3 + 1];
        let b = mean[x * 3 + 2];
        for (let i = starts[x] * 3; i < starts[x + 1] * 3; i += 3) {
          r += row[i];
          g += row[i + 1];
          b += row[i + 2];
        }
        mean[x * 3] = r;
        mean[x * 3 + 1] = g;
        mean[x * 3 + 2] = b;
      }
    }
    for (let x = 0; x < w; x++) {
      const n = (bottom - top) * (starts[x + 1] - starts[x]);
      mean[x * 3] /= n;
      mean[x * 3 + 1] /= n;
      mean[x * 3 + 2] /= n;
    }
    visit(y, mean);
  }
}

export function toHalfFrame(plane: CodePlane, toRec709: readonly number[], shape: FrameShape): HalfFrame {
  const { width, height } = plane;
  const [w, h] = outputSize(width, height, shape.targetEdge);
  const rotation = normalizeRotation(shape.turn ?? 0);
  const { base, dx, dy } = placement(w, h, rotation);
  const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = toRec709;
  const out = new Uint16Array(w * h * 4);
  const linear = new Float32Array(w * 3);
  averageRows(plane, w, h, (y, rgb) => {
    for (let i = 0; i < rgb.length; i += 3) {
      const r = rgb[i];
      const g = rgb[i + 1];
      const b = rgb[i + 2];
      linear[i] = m0 * r + m1 * g + m2 * b;
      linear[i + 1] = m3 * r + m4 * g + m5 * b;
      linear[i + 2] = m6 * r + m7 * g + m8 * b;
    }
    writeHalfPixels(linear, out, base + y * dy, dx);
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
  averageRows(plane, w, h, (y, rgb) => {
    for (let x = 0; x < w; x++) {
      const [r, g, b] = [rgb[x * 3], rgb[x * 3 + 1], rgb[x * 3 + 2]];
      const o = (y * w + x) * 4;
      out[o] = srgbEncode(clip(m0 * r + m1 * g + m2 * b));
      out[o + 1] = srgbEncode(clip(m3 * r + m4 * g + m5 * b));
      out[o + 2] = srgbEncode(clip(m6 * r + m7 * g + m8 * b));
      out[o + 3] = 255;
    }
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

/** One channel of an input profile's transform as a curve: a code's place among
 *  the table's even steps, interpolated between the two samples around it, or
 *  on along the line of the last two past the end. */
export function transformCurve(samples: Float32Array): DecodeCurve {
  const last = samples.length - 1;
  return (v) => {
    const p = v * last;
    const i = Math.max(0, Math.min(last - 1, Math.floor(p)));
    return samples[i] + (samples[i + 1] - samples[i]) * (p - i);
  };
}

/** transformCurve at each code of `bits`. */
export function transformTable(samples: Float32Array, bits: number): Float64Array {
  const max = (1 << bits) - 1;
  const curve = transformCurve(samples);
  return Float64Array.from({ length: max + 1 }, (_, code) => curve(code / max));
}
