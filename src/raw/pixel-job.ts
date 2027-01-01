// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// An extension decoder's pixels to the frame or thumbnail core keeps, run in
// pixel.worker.ts or, with no Worker, inline. A file's own codes go through the
// curves and the matrix of the colour the file names into linear Rec.709, nothing
// clamped; linear pixels are that already, and 8-bit sRGB ones go through its
// curve. A frame is averaged down in linear light, turned and kept as half floats,
// as a non-RAW photo read through an input profile is (profile-frame.ts); a
// thumbnail is averaged the same way, then clipped and sRGB-encoded.

import { heifInputColour, SRGB_INPUT, type InputColour } from "@/rendering/input-colour";
import { codeTables, toHalfFrame, toThumb, type CodePlane, type CodeTables, type FrameShape } from "./code-plane";
import { readHeifContainer } from "./heif-container";
import type { HalfFrame } from "./profile-frame";

/** A file's samples as it holds them, rows top-down. */
export interface CodesImage {
  data: Uint8Array | Uint8ClampedArray | Uint16Array | Float32Array;
  width: number;
  height: number;
  /** Red, green and blue first; fewer than three are grey first. */
  channels: number;
  /** How many bits of a sample are its code, 1 to 16. */
  bitDepth: number;
}

/** How one sends its codes: with the HEIF file they are from, which names their colour. */
export interface CodesSource {
  image: CodesImage;
  file: Blob;
}

/** An extension decoder's pixels, RGBA rows top-down: linear Rec.709 floats
 *  or 8-bit sRGB codes. */
export type PixelImage =
  | { kind: "linear"; data: Float32Array; width: number; height: number }
  | { kind: "rgba8"; data: Uint8ClampedArray | Uint8Array; width: number; height: number };

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];

function pixelPlane(image: PixelImage): CodePlane {
  const { data, width, height } = image;
  if (!(width > 0 && height > 0) || data.length < width * height * 4) {
    throw new Error(`the pixels don't fill ${width} × ${height}`);
  }
  let tables: CodeTables | null = null;
  if (image.kind === "rgba8") {
    const srgb = codeTables(SRGB_INPUT, 8)[0];
    tables = [srgb, srgb, srgb];
  }
  return { data, width, height, channels: 4, rowStride: width * 4, tables };
}

/** Linear Rec.709 RGBA as a frame: averaged down, turned, anything not finite as 0. */
export function linearToHalfFrame(data: Float32Array, width: number, height: number, shape: FrameShape): HalfFrame {
  return toHalfFrame(pixelPlane({ kind: "linear", data, width, height }), IDENTITY, shape);
}

/** An extension decoder's pixels as an sRGB thumbnail no longer than `maxEdge`. */
export function pixelsToThumb(
  image: PixelImage,
  maxEdge: number,
): { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number } {
  return toThumb(pixelPlane(image), IDENTITY, maxEdge);
}

/** A file's codes as a linear Rec.709 frame. */
export function codesToHalfFrame(image: CodesImage, colour: InputColour, shape: FrameShape): HalfFrame {
  return toHalfFrame(codesPlane(image, colour), colour.toRec709, shape);
}

/** A file's codes as an sRGB thumbnail no longer than `maxEdge`. */
export function codesToThumb(
  image: CodesImage,
  colour: InputColour,
  maxEdge: number,
): { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number } {
  return toThumb(codesPlane(image, colour), colour.toRec709, maxEdge);
}

function codesPlane({ data, width, height, channels, bitDepth }: CodesImage, colour: InputColour): CodePlane {
  return { data, width, height, channels, rowStride: width * channels, tables: codeTables(colour, bitDepth) };
}

/** The colour the HEIF `file` names; sRGB for one that names none. */
async function colourOf(file: Blob): Promise<InputColour> {
  const container = await readHeifContainer(file);
  return container ? heifInputColour(container) : SRGB_INPUT;
}

export type PixelRequest =
  | { id: number; op: "codes-frame"; source: CodesSource; targetEdge?: number; turn: number }
  | { id: number; op: "codes-thumb"; source: CodesSource; maxEdge: number }
  | { id: number; op: "linear-frame"; data: Float32Array; width: number; height: number; targetEdge?: number; turn: number }
  | { id: number; op: "pixels-thumb"; image: PixelImage; maxEdge: number };

/** A thumbnail as an ImageBitmap where the thread can make one, else its RGBA. */
export type ThumbImage =
  | { kind: "bitmap"; bitmap: ImageBitmap }
  | { kind: "rgba8"; data: Uint8ClampedArray<ArrayBuffer> };

export type PixelReply =
  | { id: number; op: "frame"; frame: HalfFrame; hdr: boolean }
  | { id: number; op: "thumb"; image: ThumbImage; width: number; height: number }
  | { id: number; op: "error"; message: string };

export interface PixelAnswer {
  reply: PixelReply;
  transfer: Transferable[];
}

async function thumbImage(
  data: Uint8ClampedArray<ArrayBuffer>,
  width: number,
  height: number,
): Promise<{ image: ThumbImage; transfer: Transferable[] }> {
  if (typeof createImageBitmap !== "function" || typeof ImageData !== "function") {
    return { image: { kind: "rgba8", data }, transfer: [data.buffer] };
  }
  const bitmap = await createImageBitmap(new ImageData(data, width, height));
  return { image: { kind: "bitmap", bitmap }, transfer: [bitmap] };
}

async function answer(req: PixelRequest): Promise<PixelAnswer> {
  const { id } = req;
  const framed = (frame: HalfFrame, hdr = false): PixelAnswer => ({
    reply: { id, op: "frame", frame, hdr },
    transfer: [frame.data.buffer],
  });
  const thumbed = async ({ data, width, height }: ReturnType<typeof toThumb>): Promise<PixelAnswer> => {
    const { image, transfer } = await thumbImage(data, width, height);
    return { reply: { id, op: "thumb", image, width, height }, transfer };
  };
  switch (req.op) {
    case "codes-frame": {
      const colour = await colourOf(req.source.file);
      return framed(codesToHalfFrame(req.source.image, colour, req), colour.hdr);
    }
    case "codes-thumb":
      return thumbed(codesToThumb(req.source.image, await colourOf(req.source.file), req.maxEdge));
    case "linear-frame":
      return framed(linearToHalfFrame(req.data, req.width, req.height, req));
    case "pixels-thumb":
      return thumbed(pixelsToThumb(req.image, req.maxEdge));
  }
}

/** One request of the pixel worker: its reply and the buffers that go with it.
 *  Never rejects. */
export async function answerPixelRequest(req: PixelRequest): Promise<PixelAnswer> {
  try {
    return await answer(req);
  } catch (e) {
    return { reply: { id: req.id, op: "error", message: e instanceof Error ? e.message : String(e) }, transfer: [] };
  }
}
