// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A TIFF's or 16-bit PNG's codes as the file holds them, before any conversion,
// and the pictures made of them: a frame for the renderer, which keeps the
// file's bit depth and the colour outside sRGB as half floats, and a thumbnail.

import type { InputTransform } from "@/extensions/api/develop";
import { SRGB_INPUT, type InputColour } from "@/rendering/input-colour";
import {
  codeTables,
  toHalfFrame,
  toThumb,
  transformTable,
  type CodePlane,
  type CodeTables,
  type FrameShape,
} from "./code-plane";
import { readPngCodes } from "./png-codes";
import type { CodeDecoder, HalfFrame } from "./profile-frame";
import { readTiffCodes } from "./tiff-image";

export interface FileCodes {
  /** Interleaved, `channels` to a pixel, rows top-down. */
  data: Uint8Array | Uint8ClampedArray<ArrayBuffer> | Uint16Array;
  width: number;
  height: number;
  /** Red, green and blue first; fewer than three are grey first. */
  channels: number;
  bits: 8 | 16;
  /** Which of a pixel's samples is its alpha, if any is. */
  alpha?: number;
  /** The colour the file's profile describes; null for sRGB, which a file
   *  without a profile, or with one that can't be read here, is read as. */
  colour: InputColour | null;
}

/** `file`'s own codes through Safelight's `decoder`, or null for one it has no
 *  such codes of (file-reading.ts readsOwnCodes): the browser's 8-bit formats, a
 *  netpbm file, a file it can't read. */
export async function readFileCodes(file: Blob, decoder: CodeDecoder): Promise<FileCodes | null> {
  if (decoder === "tiff") return (await readTiffCodes(await file.arrayBuffer()))?.image ?? null;
  return decoder === "browser" ? readPngCodes(file) : null;
}

function planeOf(codes: FileCodes, tables: CodeTables): CodePlane {
  const { data, width, height, channels, alpha } = codes;
  return { data, width, height, channels, rowStride: width * channels, tables, ...(alpha === undefined ? {} : { alpha }) };
}

/** The codes as a linear Rec.709 frame, nothing clamped, through `transform`
 *  when an input profile resolver gave one, else the file's own colour. */
export function codesFrame(codes: FileCodes, shape: FrameShape, transform?: InputTransform): HalfFrame {
  if (transform) {
    const [red, green, blue] = transform.trc;
    const tables: CodeTables = [
      transformTable(red, codes.bits),
      transformTable(green, codes.bits),
      transformTable(blue, codes.bits),
    ];
    return toHalfFrame(planeOf(codes, tables), transform.toRec709, shape);
  }
  const colour = codes.colour ?? SRGB_INPUT;
  return toHalfFrame(planeOf(codes, codeTables(colour, codes.bits)), colour.toRec709, shape);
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
    const codes = decoder === "browser" ? await readPngCodes(file instanceof Blob ? file : new Blob([file])) : null;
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
  const colour = codes.colour ?? SRGB_INPUT;
  const { data, width, height } = toThumb(planeOf(codes, codeTables(colour, codes.bits)), colour.toRec709, maxEdge);
  return createImageBitmap(new ImageData(data, width, height));
}
