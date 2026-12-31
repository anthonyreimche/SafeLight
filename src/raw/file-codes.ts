// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A TIFF's, 16-bit PNG's or 16-bit netpbm file's codes as the file holds them, before any conversion,
// and the pictures made of them: a frame for the renderer, which keeps the
// file's bit depth and the colour outside sRGB as half floats, and a thumbnail.

import type { InputTransform } from "@/extensions/api/develop";
import { SRGB_INPUT, unboundedCurve, type InputColour } from "@/rendering/input-colour";
import {
  codeTables,
  toHalfFrame,
  toThumb,
  transformCurve,
  transformTable,
  type CodePlane,
  type FrameShape,
} from "./code-plane";
import { freeBuffer } from "./free-buffer";
import type { MixedSamples } from "./ink-lab";
import { readNetpbmCodes } from "./netpbm";
import { readPngCodes } from "./png-codes";
import type { CodeDecoder, HalfFrame } from "./profile-frame";
import { readTiffCodes } from "./tiff-image";

export interface FileCodes {
  /** Interleaved, `channels` to a pixel, rows top-down. */
  data: Uint8Array | Uint8ClampedArray<ArrayBuffer> | Uint16Array | Float32Array;
  width: number;
  height: number;
  /** Red, green and blue first; fewer than three are grey first; or as `mixed` reads them. */
  channels: number;
  /** 32 for floating-point samples, whose white is 1. */
  bits: 8 | 16 | 32;
  /** Which of a pixel's samples is its alpha, if any is. */
  alpha?: number;
  /** The colour the file's profile describes; null for sRGB, which a file
   *  without a profile, or with one that can't be read here, is read as.
   *  Floating-point samples are then its light, with no curve to undo. */
  colour: InputColour | null;
  /** How the samples are read when they aren't grey or RGB but inks or Lab: `colour`
   *  says nothing of them then, nor does an input profile, which is for RGB. */
  mixed?: MixedSamples;
}

/** `file`'s own codes through Safelight's `decoder`, or null for one it has no
 *  such codes of (file-reading.ts readsOwnCodes): the browser's 8-bit formats, an
 *  8-bit netpbm file, a file it can't read. */
export async function readFileCodes(file: Blob, decoder: CodeDecoder): Promise<FileCodes | null> {
  if (decoder === "browser") return readPngCodes(file);
  const buffer = await file.arrayBuffer();
  const codes = decoder === "tiff" ? ((await readTiffCodes(buffer))?.image ?? null) : readNetpbmCodes(buffer);
  // An uncompressed TIFF's codes are read where they lie in the file.
  if (codes?.data.buffer !== buffer) freeBuffer(buffer);
  return codes;
}

/** The codes as they are read and averaged, and the matrix their averages take. */
function planeOf(codes: FileCodes, transform?: InputTransform): { plane: CodePlane; toRec709: readonly number[] } {
  const { data, width, height, channels, alpha, bits, mixed } = codes;
  const colour = codes.colour ?? SRGB_INPUT;
  const plane: CodePlane = {
    data,
    width,
    height,
    channels,
    rowStride: width * channels,
    tables: null,
    ...(alpha === undefined ? {} : { alpha }),
  };
  if (mixed) return { plane: { ...plane, read: mixed.read }, toRec709: mixed.toRec709 };
  const toRec709 = transform?.toRec709 ?? colour.toRec709;
  if (bits === 32) {
    const [red, green, blue] = transform ? transform.trc.map(transformCurve) : (codes.colour?.curves ?? []);
    if (red) plane.curves = [unboundedCurve(red), unboundedCurve(green), unboundedCurve(blue)];
  } else if (transform) {
    const [red, green, blue] = transform.trc;
    plane.tables = [transformTable(red, bits), transformTable(green, bits), transformTable(blue, bits)];
  } else {
    plane.tables = codeTables(colour, bits);
  }
  return { plane: transform ? plane : { ...plane, grid: colour.grid }, toRec709 };
}

/** The codes as a linear Rec.709 frame, nothing clamped, through `transform`
 *  when an input profile resolver gave one, else the file's own colour. The codes
 *  are given up for it: a frame of a large scan is as big again. */
export function codesFrame(codes: FileCodes, shape: FrameShape, transform?: InputTransform): HalfFrame {
  const { plane, toRec709 } = planeOf(codes, transform);
  const frame = toHalfFrame(plane, toRec709, shape);
  freeBuffer(codes.data.buffer);
  return frame;
}

/** 8-bit sRGB codes as the bitmap they are; null for codes that hold more. */
function plainBitmap({ data, width, height, channels, ...codes }: FileCodes): Promise<ImageBitmap> | null {
  const plain = channels === 4 && data instanceof Uint8ClampedArray && codes.bits === 8 && codes.colour === null;
  return plain ? createImageBitmap(new ImageData(data, width, height)) : null;
}

/** A file's picture for the renderer: a frame, or a bitmap where 8-bit sRGB
 *  holds all of it. */
export type FilePicture = { frame: HalfFrame; bitmap?: undefined } | { bitmap: ImageBitmap; frame?: undefined };

export async function codesPicture(codes: FileCodes, shape: FrameShape): Promise<FilePicture> {
  const bitmap = await plainBitmap(codes);
  return bitmap ? { bitmap } : { frame: codesFrame(codes, shape) };
}

/** A file's preview, and the size of the image it stands for. A bitmap 8-bit
 *  sRGB holds all of is left at the size it was read at. */
export interface FilePreview {
  bitmap: ImageBitmap;
  width: number;
  height: number;
}

/** `file`'s preview for a thumbnail no longer than `maxEdge`, or null where
 *  readFileCodes is. A TIFF's comes from the smallest reduced-resolution copy it
 *  carries that is big enough. */
export async function readFilePreview(
  file: Blob | ArrayBuffer,
  decoder: CodeDecoder,
  maxEdge: number,
): Promise<FilePreview | null> {
  const whole = async () => {
    const codes = await readFileCodes(file instanceof Blob ? file : new Blob([file]), decoder);
    return codes && { image: codes, width: codes.width, height: codes.height };
  };
  const read =
    decoder === "tiff" ? await readTiffCodes(file instanceof Blob ? await file.arrayBuffer() : file, maxEdge) : await whole();
  if (!read) return null;
  const bitmap = (await plainBitmap(read.image)) ?? (await codesThumb(read.image, maxEdge));
  return { bitmap, width: read.width, height: read.height };
}

/** The codes as an sRGB bitmap no longer than `maxEdge`. */
export function codesThumb(codes: FileCodes, maxEdge: number): Promise<ImageBitmap> {
  const { plane, toRec709 } = planeOf(codes);
  const { data, width, height } = toThumb(plane, toRec709, maxEdge);
  return createImageBitmap(new ImageData(data, width, height));
}
