// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What a model reads and what is made of its answer, for every extension that
// runs a model through api.imageModels: the photo stretched to the model's
// square and normalized; the answer, through the model's activation, put back
// over the photo at the mask's size, its edges pulled onto the photo's by He,
// Sun and Tang's guided filter with the photo's colour as the guide, then
// brought up to the frame's size.

import type { ImageModelSpec } from "@/extensions/api/image-models";
import type { Triple } from "./spec";

/** The longest edge the model's answer is refined at. Refining at 2048 px
 *  would cost four times the memory for an edge the mask raster blurs anyway. */
export const MAX_MASK_EDGE = 1024;
/** The guided filter's radius, in texels at MAX_MASK_EDGE, and its
 *  regularization. */
export const GUIDE_RADIUS = 6;
export const GUIDE_EPS = 4e-4;

export function maskSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, MAX_MASK_EDGE / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** `data` (`width` × `height`) resampled to `w` × `h`, bilinear, texel centres aligned. */
export function resample(data: ArrayLike<number>, width: number, height: number, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  const sx = width / w;
  const sy = height / h;
  for (let y = 0; y < h; y++) {
    const fy = Math.min(height - 1, Math.max(0, (y + 0.5) * sy - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(height - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(width - 1, Math.max(0, (x + 0.5) * sx - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(width - 1, x0 + 1);
      const tx = fx - x0;
      const a = data[y0 * width + x0] * (1 - tx) + data[y0 * width + x1] * tx;
      const b = data[y1 * width + x0] * (1 - tx) + data[y1 * width + x1] * tx;
      out[y * w + x] = a * (1 - ty) + b * ty;
    }
  }
  return out;
}

/** 8-bit RGBA brought to `w` × `h`, each channel resampled. */
export function resizeRgba(rgba: ArrayLike<number>, width: number, height: number, w: number, h: number): Uint8ClampedArray {
  if (w === width && h === height) return Uint8ClampedArray.from(rgba);
  const out = new Uint8ClampedArray(4 * w * h);
  const channel = new Float32Array(width * height);
  for (let c = 0; c < 4; c++) {
    for (let i = 0; i < width * height; i++) channel[i] = rgba[4 * i + c];
    const r = resample(channel, width, height, w, h);
    for (let i = 0; i < w * h; i++) out[4 * i + c] = r[i];
  }
  return out;
}

/** 8-bit RGBA stretched to a `size` square and laid out as a model's input
 *  tensor: three planes of values 0 to 1, each read as (v - mean) / std. */
export function modelInput(rgba: ArrayLike<number>, width: number, height: number, size: number, mean: Triple, std: Triple): Float32Array {
  const plane = size * size;
  const data = new Float32Array(3 * plane);
  const channel = new Float32Array(width * height);
  for (let c = 0; c < 3; c++) {
    for (let i = 0; i < width * height; i++) channel[i] = rgba[4 * i + c] / 255;
    const resized = resample(channel, width, height, size, size);
    for (let i = 0; i < plane; i++) data[c * plane + i] = (resized[i] - mean[c]) / std[c];
  }
  return data;
}

/** A model's answer turned into 0 to 1. */
export function activate(answer: ArrayLike<number>, activation: ImageModelSpec["activation"]): Float32Array {
  const out = new Float32Array(answer.length);
  if (activation === "sigmoid") {
    for (let i = 0; i < out.length; i++) out[i] = 1 / (1 + Math.exp(-answer[i]));
  } else if (activation === "linear") {
    for (let i = 0; i < out.length; i++) out[i] = Math.min(1, Math.max(0, answer[i]));
  } else {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < answer.length; i++) {
      if (answer[i] < lo) lo = answer[i];
      if (answer[i] > hi) hi = answer[i];
    }
    const span = hi - lo;
    if (span > 1e-6) for (let i = 0; i < out.length; i++) out[i] = (answer[i] - lo) / span;
  }
  return out;
}

/** The mean of `data` over the (2r+1)² box around each texel, the box cut at
 *  the frame's edges. */
function boxMean(data: Float32Array, w: number, h: number, r: number): Float32Array {
  const sat = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += data[y * w + x];
      sat[(y + 1) * (w + 1) + x + 1] = sat[y * (w + 1) + x + 1] + row;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w, x + r + 1);
      const s = sat[y1 * (w + 1) + x1] - sat[y0 * (w + 1) + x1] - sat[y1 * (w + 1) + x0] + sat[y0 * (w + 1) + x0];
      out[y * w + x] = s / ((x1 - x0) * (y1 - y0));
    }
  }
  return out;
}

/** The guided filter with a colour guide (three planes): `p` smoothed where the
 *  guide is flat and its edges moved onto the guide's. An edge between two
 *  colours of the same brightness is found as well as one between light and
 *  dark. */
export function guidedFilterRgb(guide: readonly Float32Array[], p: Float32Array, w: number, h: number, r: number, eps: number): Float32Array {
  const n = w * h;
  const [I0, I1, I2] = guide;
  const product = (a: Float32Array, b: Float32Array) => {
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = a[i] * b[i];
    return out;
  };
  const mean = (d: Float32Array) => boxMean(d, w, h, r);
  const m = [mean(I0), mean(I1), mean(I2)];
  const mp = mean(p);
  const cov = [mean(product(I0, p)), mean(product(I1, p)), mean(product(I2, p))];
  const v00 = mean(product(I0, I0));
  const v01 = mean(product(I0, I1));
  const v02 = mean(product(I0, I2));
  const v11 = mean(product(I1, I1));
  const v12 = mean(product(I1, I2));
  const v22 = mean(product(I2, I2));
  const a = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const c0 = cov[0][i] - m[0][i] * mp[i];
    const c1 = cov[1][i] - m[1][i] * mp[i];
    const c2 = cov[2][i] - m[2][i] * mp[i];
    // The guide's covariance in the window, regularized, inverted by its adjugate.
    const s00 = v00[i] - m[0][i] * m[0][i] + eps;
    const s01 = v01[i] - m[0][i] * m[1][i];
    const s02 = v02[i] - m[0][i] * m[2][i];
    const s11 = v11[i] - m[1][i] * m[1][i] + eps;
    const s12 = v12[i] - m[1][i] * m[2][i];
    const s22 = v22[i] - m[2][i] * m[2][i] + eps;
    const i00 = s11 * s22 - s12 * s12;
    const i01 = s02 * s12 - s01 * s22;
    const i02 = s01 * s12 - s02 * s11;
    const i11 = s00 * s22 - s02 * s02;
    const i12 = s01 * s02 - s00 * s12;
    const i22 = s00 * s11 - s01 * s01;
    const det = s00 * i00 + s01 * i01 + s02 * i02;
    const a0 = (i00 * c0 + i01 * c1 + i02 * c2) / det;
    const a1 = (i01 * c0 + i11 * c1 + i12 * c2) / det;
    const a2 = (i02 * c0 + i12 * c1 + i22 * c2) / det;
    a[0][i] = a0;
    a[1][i] = a1;
    a[2][i] = a2;
    b[i] = mp[i] - a0 * m[0][i] - a1 * m[1][i] - a2 * m[2][i];
  }
  const ma = a.map(mean);
  const mb = mean(b);
  const q = new Float32Array(n);
  for (let i = 0; i < n; i++) q[i] = ma[0][i] * I0[i] + ma[1][i] * I1[i] + ma[2][i] * I2[i] + mb[i];
  return q;
}

/** 8-bit RGBA rows as three planes, 0 to 1, for a colour guide. */
function rgbPlanes(rgba: ArrayLike<number>, n: number): Float32Array[] {
  const planes = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) planes[c][i] = rgba[4 * i + c] / 255;
  return planes;
}

/** A model's answer (`answerWidth` × `answerHeight`, before its activation)
 *  for a photo whose frame is `rgba` (`width` × `height`): the mask at the
 *  frame's size, one byte a pixel. The guide's radius is measured at
 *  MAX_MASK_EDGE, so the edge is followed as far, on the photo, at any size.
 *  Throws a RangeError for an answer holding a value that isn't a finite
 *  number (an overflow), which would otherwise read as nothing found. */
export function maskFromAnswer(
  answer: ArrayLike<number>,
  answerWidth: number,
  answerHeight: number,
  activation: ImageModelSpec["activation"],
  rgba: ArrayLike<number>,
  width: number,
  height: number,
): { width: number; height: number; data: Uint8Array } {
  for (let i = 0; i < answerWidth * answerHeight; i++)
    if (!Number.isFinite(answer[i])) throw new RangeError("its answer for this photo isn't a number");
  const { width: w, height: h } = maskSize(width, height);
  const guide = resizeRgba(rgba, width, height, w, h);
  const share = resample(activate(answer, activation), answerWidth, answerHeight, w, h);
  const radius = Math.max(1, Math.round((GUIDE_RADIUS * Math.max(w, h)) / MAX_MASK_EDGE));
  const refined = guidedFilterRgb(rgbPlanes(guide, w * h), share, w, h, radius, GUIDE_EPS);
  const fine = w === width && h === height ? refined : resample(refined, w, h, width, height);
  const data = new Uint8Array(fine.length);
  for (let i = 0; i < fine.length; i++) data[i] = Math.round(255 * Math.min(1, Math.max(0, fine[i])));
  return { width, height, data };
}
