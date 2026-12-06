// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A mask drawn with Edge and Feather (api.imageModels.shapeMask), core's own
// for every model-backed mask component: Edge grows or shrinks the outline,
// Feather is three passes of a box blur, as wide at 100 as a hundredth of the
// long edge, and an inverted mask is shaped as the complement.

import type { MaskShape } from "@/extensions/api/image-models";

/** How far Edge at ±100 moves the outline, as a share of the long edge. */
export const EDGE_REACH = 0.015;
/** Feather's radius at 100, as a share of the long edge. */
export const FEATHER_SCALE = 0.01;
const BLUR_PASSES = 3;

export interface Raster {
  width: number;
  height: number;
  /** One byte a pixel, rows from the top. */
  data: Uint8Array;
}

export const edgeRadius = (edge: number, width: number, height: number): number =>
  Math.round((Math.min(100, Math.abs(edge)) / 100) * EDGE_REACH * Math.max(width, height));

export const featherRadius = (feather: number, width: number, height: number): number =>
  (Math.min(100, Math.max(0, feather)) / 100) * FEATHER_SCALE * Math.max(width, height);

/** The largest (`grow`) or smallest value within `r` of each texel along one
 *  line, in time independent of `r` (van Herk and Gil-Werman). Past the line's
 *  ends counts as outside the selection when growing and inside it when
 *  shrinking, so the frame's edge never eats into a selection that reaches it. */
function extremeLine(
  src: Uint8Array,
  dst: Uint8Array,
  offset: number,
  stride: number,
  n: number,
  r: number,
  grow: boolean,
  buf: Uint8Array,
  g: Uint8Array,
  h: Uint8Array,
): void {
  const k = 2 * r + 1;
  const len = n + 2 * r;
  const neutral = grow ? 0 : 255;
  const pick = grow ? (a: number, b: number) => (a > b ? a : b) : (a: number, b: number) => (a < b ? a : b);
  for (let i = 0; i < len; i++) buf[i] = i < r || i >= r + n ? neutral : src[offset + (i - r) * stride];
  for (let i = 0; i < len; i++) g[i] = i % k === 0 ? buf[i] : pick(g[i - 1], buf[i]);
  for (let i = len - 1; i >= 0; i--) h[i] = i === len - 1 || (i + 1) % k === 0 ? buf[i] : pick(h[i + 1], buf[i]);
  for (let i = 0; i < n; i++) dst[offset + i * stride] = pick(h[i], g[i + k - 1]);
}

/** `data` grown (or shrunk) by a square of radius `r`. */
export function growOrShrink({ width, height, data }: Raster, r: number, grow: boolean): Uint8Array {
  if (r < 1) return data.slice();
  const len = Math.max(width, height) + 2 * r;
  const buf = new Uint8Array(len);
  const g = new Uint8Array(len);
  const h = new Uint8Array(len);
  const rows = new Uint8Array(data.length);
  for (let y = 0; y < height; y++) extremeLine(data, rows, y * width, 1, width, r, grow, buf, g, h);
  const out = new Uint8Array(data.length);
  for (let x = 0; x < width; x++) extremeLine(rows, out, x, width, height, r, grow, buf, g, h);
  return out;
}

function blurLine(src: Float32Array, dst: Float32Array, offset: number, stride: number, n: number, r: number): void {
  const first = src[offset];
  const last = src[offset + (n - 1) * stride];
  let sum = 0;
  for (let k = -r; k <= r; k++) sum += k < 0 ? first : k >= n ? last : src[offset + k * stride];
  const norm = 1 / (2 * r + 1);
  for (let i = 0; i < n; i++) {
    dst[offset + i * stride] = sum * norm;
    const out = i - r;
    const into = i + r + 1;
    sum += (into >= n ? last : src[offset + into * stride]) - (out < 0 ? first : src[offset + out * stride]);
  }
}

/** Feather: three box blurs of radius `radius`. */
export function feather(coverage: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  const a = new Float32Array(coverage);
  const b = new Float32Array(coverage.length);
  for (let pass = 0; pass < BLUR_PASSES; pass++) {
    for (let y = 0; y < height; y++) blurLine(a, b, y * width, 1, width, radius);
    for (let x = 0; x < width; x++) blurLine(b, a, x, width, height, radius);
  }
  const out = new Uint8Array(coverage.length);
  for (let i = 0; i < out.length; i++) out[i] = Math.round(a[i] < 0 ? 0 : a[i] > 255 ? 255 : a[i]);
  return out;
}

const finite = (v: number | undefined): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** The coverage `mask` draws with `shape`: a new array. */
export function shapeMask(mask: Raster, shape: MaskShape): Uint8Array {
  const { width, height } = mask;
  const edge = Math.max(-100, Math.min(100, finite(shape.edge)));
  const base = shape.invert ? mask.data.map((v) => 255 - v) : mask.data;
  const r = edgeRadius(edge, width, height);
  const moved = r < 1 ? base.slice() : growOrShrink({ width, height, data: base }, r, edge > 0);
  const radius = featherRadius(finite(shape.feather), width, height);
  return radius < 0.5 ? moved : feather(moved, width, height, Math.round(radius));
}
