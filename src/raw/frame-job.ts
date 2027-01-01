// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The per-pixel work of a RAW decode, kept apart from the decoders so it can
// run in frame-worker.ts and, where there is no Worker, inline. Every loop over
// a frame's pixels sits here, so the main thread never makes one: libraw's
// samples become the linear sRGB float frame (already turned upright when asked),
// the colour sanity check reads it, and the develop-preview cache entry is built
// from it. An extension decoder's frame, linear already, is only cleaned and
// turned before its entry is built. Imports nothing that touches the DOM or React.

import { normalizeRotation } from "@/catalog/orient";
import type { SampleCurve } from "@/extensions/api/library";
import { averageFrame, type AverageJob, type AveragedFrame } from "./area-average";
import { encodeCacheEntry, type EncodedEntry } from "./cache-encode";
import { halfBits } from "./half-float";
import { isOutOfMemory } from "./out-of-memory";
import type { LinearDngJob, LinearDngResult } from "./linear-dng";
import type { FilePicture, FilePreview } from "./file-codes";
import type { FileJob, HalfFrame, PreviewJob, ProfileJob } from "./profile-frame";

export interface FrameJob {
  /** A decoder's integer samples, `stride` to a pixel, row-major. */
  pixels: Uint8Array | Uint16Array;
  width: number;
  height: number;
  stride: number;
  /** How the samples become linear light; linear already without it. */
  curve?: SampleCurve;
  /** Row by row, from their colour to linear sRGB; that already without it. */
  matrix?: readonly number[];
  /** Multiplies the converted samples: a white point the decoder lowered,
   *  restored, and any exposure bias. */
  gain: number;
  /** Clockwise degrees (a quarter-turn step) to bake into the frame. */
  turn: number;
  /** Refuse a frame blown out in one colour. */
  checkColour: boolean;
  /** Also build the cache entry, with a preview of this long edge. */
  cacheEdge?: number;
}

/** An extension decoder's RAW frame (api.library.registerDecoder): linear
 *  Rec.709 RGBA, four floats to a pixel, as RawFloatImage holds it. */
export interface LinearFrameJob {
  pixels: Float32Array;
  width: number;
  height: number;
  /** Clockwise degrees (a quarter-turn step) to bake into the frame. */
  turn: number;
  /** Also build the cache entry, with a preview of this long edge. */
  cacheEdge?: number;
}

export interface BuiltFrame {
  data: Float32Array<ArrayBuffer>;
  width: number;
  height: number;
  entry?: EncodedEntry;
}

export type FrameResult = { rejected: string } | BuiltFrame;

/** The requests answered as they arrive; any other decodes its file first, so
 *  profile-frame.ts answers it. */
export type SyncFrameRequest =
  | { id: number; op: "build"; job: FrameJob }
  | { id: number; op: "linear"; job: LinearFrameJob }
  | { id: number; op: "srgb8"; data: Float32Array }
  | { id: number; op: "luma"; data: Float32Array }
  | { id: number; op: "native"; data: Float32Array }
  | { id: number; op: "average"; job: AverageJob };

export type FrameRequest =
  | SyncFrameRequest
  | { id: number; op: "profile"; job: ProfileJob }
  | { id: number; op: "file"; job: FileJob }
  | { id: number; op: "preview"; job: PreviewJob }
  | { id: number; op: "dng"; job: LinearDngJob };

export type FrameReply =
  | { id: number; op: "build"; result: FrameResult }
  | { id: number; op: "linear"; result: BuiltFrame }
  | { id: number; op: "srgb8"; bytes: Uint8ClampedArray<ArrayBuffer> }
  | { id: number; op: "luma"; data: Uint16Array<ArrayBuffer> }
  | { id: number; op: "native"; luma: Uint16Array<ArrayBuffer>; rgb: Uint16Array<ArrayBuffer> }
  | { id: number; op: "average"; frame: AveragedFrame }
  | { id: number; op: "profile"; frame: HalfFrame }
  | { id: number; op: "file"; picture: FilePicture | null }
  | { id: number; op: "preview"; preview: FilePreview | null }
  | { id: number; op: "dng"; result: LinearDngResult }
  | { id: number; op: "error"; message: string; outOfMemory?: boolean };

// dcraw's gamma_curve() for a power and toe slope, inverted and tabulated per
// 16-bit code.
function dcrawInverseTransfer({ power, toeSlope }: SampleCurve): Float32Array {
  let lo = 0;
  let hi = 1;
  let knee = 0;
  for (let i = 0; i < 48; i++) {
    knee = (lo + hi) / 2;
    if ((Math.pow(knee / toeSlope, -power) - 1) / power - 1 / knee > -1) hi = knee;
    else lo = knee;
  }
  const offset = knee * (1 / power - 1);
  const table = new Float32Array(65536);
  for (let code = 0; code < 65536; code++) {
    const y = code / 65536;
    table[code] = y < knee ? y / toeSlope : Math.pow((y + offset) / (1 + offset), 1 / power);
  }
  return table;
}

let kept: { curve: SampleCurve | undefined; table: Float32Array } | null = null;

/** The linear value of each 16-bit code of samples encoded with `curve`. The
 *  last curve's table is kept: every frame of a decoder has the same. */
export function linearOfCode(curve: SampleCurve | undefined): Float32Array {
  if (kept && kept.curve?.power === curve?.power && kept.curve?.toeSlope === curve?.toeSlope) return kept.table;
  const table = curve ? dcrawInverseTransfer(curve) : Float32Array.from({ length: 65536 }, (_, code) => code / 65535);
  kept = { curve, table };
  return table;
}

const UNCHANGED = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** Where a source pixel (x, y) lands in the turned frame, as float offsets:
 *  `base + x * dx + y * dy`. */
export function placement(width: number, height: number, turn: number) {
  switch (turn) {
    case 90: return { base: 4 * (height - 1), dx: 4 * height, dy: -4 };
    case 180: return { base: 4 * (width * height - 1), dx: -4, dy: -4 * width };
    case 270: return { base: 4 * (width - 1) * height, dx: -4 * height, dy: 4 };
    default: return { base: 0, dx: 4, dy: 4 * width };
  }
}

export function buildFrame(job: FrameJob): FrameResult {
  const { pixels, width, height, stride, gain } = job;
  const turn = normalizeRotation(job.turn);
  const n = width * height;
  const table = linearOfCode(job.curve);
  // 8-bit codes index the 16-bit table at its matching level (255 -> 65535).
  const step = pixels instanceof Uint16Array ? 1 : 257;
  const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = job.matrix ?? UNCHANGED;
  const { base, dx, dy } = placement(width, height, turn);
  const data = new Float32Array(n * 4);
  if (stride >= 3) {
    for (let y = 0, s = 0; y < height; y++) {
      let o = base + y * dy;
      for (let x = 0; x < width; x++, o += dx, s += stride) {
        const r = table[pixels[s] * step];
        const g = table[pixels[s + 1] * step];
        const b = table[pixels[s + 2] * step];
        data[o] = (m0 * r + m1 * g + m2 * b) * gain;
        data[o + 1] = (m3 * r + m4 * g + m5 * b) * gain;
        data[o + 2] = (m6 * r + m7 * g + m8 * b) * gain;
        data[o + 3] = 1;
      }
    }
  } else {
    for (let y = 0, s = 0; y < height; y++) {
      let o = base + y * dy;
      for (let x = 0; x < width; x++, o += dx, s += stride) {
        data[o] = data[o + 1] = data[o + 2] = table[pixels[s] * step] * gain;
        data[o + 3] = 1;
      }
    }
  }

  // Sanity-check: reject a decode where all channels are simultaneously
  // near-clipped AND strongly colour-imbalanced — the hallmark of a bad
  // WB/colour-matrix for an unrecognized camera, not a legitimately bright
  // scene (which would have balanced channels near 1.0). It samples the source
  // frame's pixels, wherever the turn put them.
  let sumR = 0, sumG = 0, sumB = 0;
  const every = Math.max(1, Math.floor(n / 10000));
  let samples = 0;
  for (let p = 0; p < n; p += every) {
    const o = base + (p % width) * dx + Math.floor(p / width) * dy;
    sumR += data[o]; sumG += data[o + 1]; sumB += data[o + 2];
    samples++;
  }
  const mR = sumR / samples, mG = sumG / samples, mB = sumB / samples;
  const meanLum = (mR + mG + mB) / 3;
  const maxCh = Math.max(mR, mG, mB);
  const minCh = Math.min(mR, mG, mB);
  // Blown + colour imbalance > 0.3 across channels = bad decode.
  if (job.checkColour && meanLum > 0.80 && (maxCh - minCh) > 0.30) {
    return { rejected: `rejected: blown+imbalanced R=${mR.toFixed(2)} G=${mG.toFixed(2)} B=${mB.toFixed(2)}` };
  }

  const swap = turn === 90 || turn === 270;
  const outWidth = swap ? height : width;
  const outHeight = swap ? width : height;
  const entry = job.cacheEdge ? encodeCacheEntry(data, outWidth, outHeight, job.cacheEdge) : undefined;
  return { data, width: outWidth, height: outHeight, ...(entry ? { entry } : {}) };
}

/** An extension decoder's frame as libraw's comes out of buildFrame: turned,
 *  every alpha 1, and a NaN or infinite channel 0, which the renderer and the
 *  half-float cache entry can't take. An unturned frame keeps its buffer. */
export function buildLinearFrame(job: LinearFrameJob): BuiltFrame {
  const { pixels, width, height } = job;
  const turn = normalizeRotation(job.turn);
  const { base, dx, dy } = placement(width, height, turn);
  const inPlace = turn === 0 && pixels.buffer instanceof ArrayBuffer;
  const data = inPlace
    ? new Float32Array(pixels.buffer, pixels.byteOffset, width * height * 4)
    : new Float32Array(width * height * 4);
  for (let y = 0, s = 0; y < height; y++) {
    let o = base + y * dy;
    for (let x = 0; x < width; x++, o += dx, s += 4) {
      const r = pixels[s];
      const g = pixels[s + 1];
      const b = pixels[s + 2];
      data[o] = r - r === 0 ? r : 0;
      data[o + 1] = g - g === 0 ? g : 0;
      data[o + 2] = b - b === 0 ? b : 0;
      data[o + 3] = 1;
    }
  }
  const swap = turn === 90 || turn === 270;
  const outWidth = swap ? height : width;
  const outHeight = swap ? width : height;
  const entry = job.cacheEdge ? encodeCacheEntry(data, outWidth, outHeight, job.cacheEdge) : undefined;
  return { data, width: outWidth, height: outHeight, ...(entry ? { entry } : {}) };
}

/** The buffers a built frame takes with it to the other side. */
export function frameBuffers(frame: BuiltFrame): Transferable[] {
  return frame.entry
    ? [frame.data.buffer, frame.entry.preview.data.buffer, frame.entry.sample.data.buffer]
    : [frame.data.buffer];
}

/** Linear floats as 8-bit sRGB RGBA, clamped to [0, 1] first, for a thumbnail. */
export function toSrgb8(data: Float32Array): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(data.length);
  for (let o = 0; o < data.length; o += 4) {
    for (let c = 0; c < 3; c++) {
      let v = data[o + c];
      v = v <= 0 ? 0 : v >= 1 ? 1 : v;
      v = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
      out[o + c] = Math.round(v * 255);
    }
    out[o + 3] = 255;
  }
  return out;
}

/** The linear luminance of an RGBA float frame, one binary16 pattern per pixel,
 *  with the weights of the shader's luma(). Negative sums clamp to 0, values
 *  above 1.0 stay, and a NaN channel counts as 0. */
export function lumaHalves(data: Float32Array): Uint16Array<ArrayBuffer> {
  const out = new Uint16Array(data.length >> 2);
  for (let p = 0, o = 0; p < out.length; p++, o += 4) {
    const r = data[o];
    const g = data[o + 1];
    const b = data[o + 2];
    const y = 0.2126 * (r === r ? r : 0) + 0.7152 * (g === g ? g : 0) + 0.0722 * (b === b ? b : 0);
    out[p] = halfBits(y > 0 ? y : 0);
  }
  return out;
}

/** The luminance (lumaHalves) and the linear RGB of an RGBA float frame as
 *  binary16 patterns, three per pixel with alpha dropped, in one pass over it. */
export function nativeHalves(data: Float32Array): { luma: Uint16Array<ArrayBuffer>; rgb: Uint16Array<ArrayBuffer> } {
  const count = data.length >> 2;
  const luma = new Uint16Array(count);
  const rgb = new Uint16Array(count * 3);
  for (let p = 0, o = 0; p < count; p++, o += 4) {
    const r = data[o];
    const g = data[o + 1];
    const b = data[o + 2];
    const y = 0.2126 * (r === r ? r : 0) + 0.7152 * (g === g ? g : 0) + 0.0722 * (b === b ? b : 0);
    luma[p] = halfBits(y > 0 ? y : 0);
    rgb[p * 3] = halfBits(r);
    rgb[p * 3 + 1] = halfBits(g);
    rgb[p * 3 + 2] = halfBits(b);
  }
  return { luma, rgb };
}

export const errorReply = (id: number, e: unknown): FrameReply => ({
  id,
  op: "error",
  message: e instanceof Error ? e.message : String(e),
  ...(isOutOfMemory(e) ? { outOfMemory: true } : {}),
});

/** One message of the frame worker: its reply, and the buffers that go with it. */
export function handleFrameRequest(req: SyncFrameRequest): { reply: FrameReply; transfer: Transferable[] } {
  try {
    if (req.op === "srgb8") {
      const bytes = toSrgb8(req.data);
      return { reply: { id: req.id, op: "srgb8", bytes }, transfer: [bytes.buffer] };
    }
    if (req.op === "luma") {
      const data = lumaHalves(req.data);
      return { reply: { id: req.id, op: "luma", data }, transfer: [data.buffer] };
    }
    if (req.op === "native") {
      const { luma, rgb } = nativeHalves(req.data);
      return { reply: { id: req.id, op: "native", luma, rgb }, transfer: [luma.buffer, rgb.buffer] };
    }
    if (req.op === "average") {
      const frame = averageFrame(req.job);
      return { reply: { id: req.id, op: "average", frame }, transfer: [frame.data.buffer] };
    }
    if (req.op === "linear") {
      const result = buildLinearFrame(req.job);
      return { reply: { id: req.id, op: "linear", result }, transfer: frameBuffers(result) };
    }
    const result = buildFrame(req.job);
    const transfer = "rejected" in result ? [] : frameBuffers(result);
    return { reply: { id: req.id, op: "build", result }, transfer };
  } catch (e) {
    return { reply: errorReply(req.id, e), transfer: [] };
  }
}
