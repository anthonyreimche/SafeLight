// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The codes of a TIFF, 16-bit PNG or netpbm file as it holds them, before any
// conversion, and the pictures made of them: a frame for the renderer, which keeps
// the file's bit depth and the colour outside sRGB as half floats, and a thumbnail.
// A TIFF's and a netpbm file's come from their decoder (an extension's), with what
// they are; a PNG's are read here.

import type { InputTransform } from "@/extensions/api/develop";
import type { DecodedImageResult } from "@/extensions/api/library";
import {
  embeddedInkColour,
  embeddedInputColour,
  readsAsSrgb,
  SRGB_INPUT,
  unboundedCurve,
  type InputColour,
} from "@/rendering/input-colour";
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
import { inkSamples, labSamples, type MixedSamples } from "./ink-lab";
import { readPngCodes } from "./png-codes";
import type { HalfFrame } from "./profile-frame";

export interface FileCodes {
  /** Interleaved, `channels` to a pixel, rows top-down. */
  data: Uint8Array | Uint8ClampedArray | Uint16Array | Float32Array;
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

/** A decoder's answer of a file's codes. */
export type DecodedCodes = Extract<DecodedImageResult, { kind: "codes" }>;

/** Where a file's codes come from: its decoder's answer, or the file itself, for one
 *  the browser decodes. */
export type CodesFrom = { codes: DecodedCodes; file?: undefined } | { file: Blob; codes?: undefined };

function mixedOf({ channels, bitDepth, colourModel, icc }: DecodedCodes): MixedSamples | undefined {
  const kind = { channels, bits: bitDepth === 32 ? 32 : bitDepth > 8 ? 16 : 8 } as const;
  if (colourModel === "cmyk") return inkSamples(kind, icc ? embeddedInkColour(icc) : null);
  if (colourModel === "lab" || colourModel === "icc-lab") return labSamples(kind, colourModel === "icc-lab");
  return undefined;
}

/** A decoder's codes with the colour the file's profile describes. */
export function codesOf(answer: DecodedCodes): FileCodes {
  const { data, width, height, channels, bitDepth, icc, alpha } = answer;
  const mixed = mixedOf(answer);
  const described = icc && !mixed ? embeddedInputColour(icc) : null;
  // With no profile, floating-point samples are light, not sRGB's codes for it.
  const colour = described && (bitDepth === 32 || !readsAsSrgb(described)) ? described : null;
  return {
    data,
    width,
    height,
    channels,
    bits: bitDepth === 32 ? 32 : bitDepth > 8 ? 16 : 8,
    colour,
    ...(mixed ? { mixed } : {}),
    ...(alpha === undefined ? {} : { alpha }),
  };
}

/** A file's own codes, or null for one the browser decodes that it has none of but
 *  8-bit ones, or that can't be read. */
export async function readFileCodes(from: CodesFrom): Promise<FileCodes | null> {
  return from.codes ? codesOf(from.codes) : readPngCodes(from.file);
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

/** 8-bit RGBA as a bitmap. ImageData refuses a view of a SharedArrayBuffer. */
export function rgbaBitmap({ data, width, height }: Pick<FileCodes, "data" | "width" | "height">): Promise<ImageBitmap> {
  const { buffer, byteOffset } = data;
  const rgba = buffer instanceof ArrayBuffer ? new Uint8ClampedArray(buffer, byteOffset, width * height * 4) : new Uint8ClampedArray(data);
  return createImageBitmap(new ImageData(rgba, width, height));
}

/** 8-bit sRGB codes as the bitmap they are; null for codes that hold more. */
function plainBitmap({ data, width, height, channels, ...codes }: FileCodes): Promise<ImageBitmap> | null {
  const plain = channels === 4 && data instanceof Uint8ClampedArray && codes.bits === 8 && codes.colour === null && !codes.mixed;
  return plain ? rgbaBitmap({ data, width, height }) : null;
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

/** A file's preview for a thumbnail no longer than `maxEdge`, or null where
 *  readFileCodes is. */
export async function readFilePreview(from: CodesFrom, maxEdge: number): Promise<FilePreview | null> {
  const codes = await readFileCodes(from);
  if (!codes) return null;
  const { sourceWidth = codes.width, sourceHeight = codes.height } = from.codes ?? {};
  const bitmap = (await plainBitmap(codes)) ?? (await codesThumb(codes, maxEdge));
  return { bitmap, width: sourceWidth, height: sourceHeight };
}

/** The codes as an sRGB bitmap no longer than `maxEdge`. */
export function codesThumb(codes: FileCodes, maxEdge: number): Promise<ImageBitmap> {
  const { plane, toRec709 } = planeOf(codes);
  const { data, width, height } = toThumb(plane, toRec709, maxEdge);
  return createImageBitmap(new ImageData(data, width, height));
}
