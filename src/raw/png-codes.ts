// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A 16-bit PNG's own codes. The browser decodes one to 8 bits a channel, in
// sRGB; this keeps its samples as the file holds them. It reads what editors and
// Safelight write: greyscale or RGB, with or without alpha, interlaced or not,
// its colour given by an ICC profile or none. Everything else stays the browser's.

import { embeddedInputColour, readsAsSrgb, type InputColour } from "@/rendering/input-colour";
import { MAX_DECODE_PIXELS } from "./decode-limits";
import type { FileCodes } from "./file-codes";
import { isOutOfMemory } from "./out-of-memory";

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** The signature and the header chunk, which always comes first. */
export const PNG_HEADER_BYTES = 33;
/** Samples to a pixel, by colour type. */
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 4: 2, 6: 4 };
const HAS_ALPHA = 4;
const ADAM7 = 1;
/** gAMA's value for an sRGB file: 1 / 2.2, in hundred-thousandths. */
const SRGB_GAMMA = 45455;

interface Header {
  width: number;
  height: number;
  channels: number;
  alpha: boolean;
  interlaced: boolean;
}

/** The header of a PNG this can read, from its first bytes. */
function readHeader(bytes: Uint8Array): Header | null {
  if (bytes.length < PNG_HEADER_BYTES || SIGNATURE.some((v, i) => bytes[i] !== v)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  const [bits, type, , , interlace] = bytes.subarray(24, 29);
  const channels = CHANNELS[type];
  if (bits !== 16 || channels === undefined || interlace > ADAM7) return null;
  if (!(width > 0 && height > 0) || width * height > MAX_DECODE_PIXELS) return null;
  return { width, height, channels, alpha: (type & HAS_ALPHA) !== 0, interlaced: interlace === ADAM7 };
}

interface Chunks {
  data: Uint8Array<ArrayBuffer>[];
  colour: InputColour | null;
}

async function inflate(parts: Uint8Array<ArrayBuffer>[]): Promise<Uint8Array> {
  const stream = new Blob(parts).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** The image data and the colour of the PNG `bytes`, or null when its colour is
 *  one the browser converts and this can't. */
async function readChunks(bytes: Uint8Array<ArrayBuffer>): Promise<Chunks | null> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const data: Uint8Array<ArrayBuffer>[] = [];
  let icc: Uint8Array<ArrayBuffer> | null = null;
  let srgb = false;
  let otherGamma = false;
  for (let at = 8; at + 12 <= bytes.length; ) {
    const length = view.getUint32(at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    const body = bytes.subarray(at + 8, at + 8 + length);
    if (type === "IDAT") data.push(body);
    else if (type === "iCCP") icc = body;
    else if (type === "sRGB") srgb = true;
    else if (type === "gAMA") otherGamma = view.getUint32(at + 8) !== SRGB_GAMMA;
    else if (type === "cICP" || type === "tRNS") return null;
    else if (type === "IEND") break;
    at += 12 + length;
  }
  if (icc === null) return otherGamma && !srgb ? null : { data, colour: null };
  // The profile's name, a zero, the compression method (0), the packed profile.
  const nameEnd = icc.indexOf(0);
  const described = nameEnd < 0 ? null : embeddedInputColour(await inflate([icc.subarray(nameEnd + 2)]));
  return described && { data, colour: readsAsSrgb(described) ? null : described };
}

/** Undo row `at`'s filter in place; `up` is where the row above starts, or -1. */
function unfilter(filter: number, bytes: Uint8Array, at: number, up: number, rowBytes: number, step: number): void {
  const end = at + rowBytes;
  switch (filter) {
    case 0:
      return;
    case 1:
      for (let i = at + step; i < end; i++) bytes[i] += bytes[i - step];
      return;
    case 2:
      if (up >= 0) for (let i = at, u = up; i < end; i++, u++) bytes[i] += bytes[u];
      return;
    case 3:
      for (let i = at, u = up; i < end; i++, u++) {
        const left = i >= at + step ? bytes[i - step] : 0;
        bytes[i] += (left + (up >= 0 ? bytes[u] : 0)) >> 1;
      }
      return;
    case 4:
      for (let i = at, u = up; i < end; i++, u++) {
        const left = i >= at + step ? bytes[i - step] : 0;
        const above = up >= 0 ? bytes[u] : 0;
        const corner = up >= 0 && i >= at + step ? bytes[u - step] : 0;
        const toLeft = Math.abs(above - corner);
        const toAbove = Math.abs(left - corner);
        const toCorner = Math.abs(left + above - 2 * corner);
        bytes[i] += toLeft <= toAbove && toLeft <= toCorner ? left : toAbove <= toCorner ? above : corner;
      }
      return;
    default:
      throw new Error(`the PNG has a row filter it can't have (${filter})`);
  }
}

/** A smaller picture the image data holds: the pixels `right` and `down` apart
 *  from (x, y) on. */
interface Pass {
  x: number;
  y: number;
  right: number;
  down: number;
}

const WHOLE: readonly Pass[] = [{ x: 0, y: 0, right: 1, down: 1 }];
/** Adam7's, in the order the file holds them. */
const INTERLACED: readonly Pass[] = [
  { x: 0, y: 0, right: 8, down: 8 },
  { x: 4, y: 0, right: 8, down: 8 },
  { x: 0, y: 4, right: 4, down: 8 },
  { x: 2, y: 0, right: 4, down: 4 },
  { x: 0, y: 2, right: 2, down: 4 },
  { x: 1, y: 0, right: 2, down: 2 },
  { x: 0, y: 1, right: 1, down: 2 },
];

interface PassRows {
  pass: Pass;
  rows: number;
  rowBytes: number;
  /** Where its first row starts among the unpacked rows of every pass. */
  start: number;
}

function layOut({ width, height, channels, interlaced }: Header): PassRows[] {
  const laid: PassRows[] = [];
  let start = 0;
  for (const pass of interlaced ? INTERLACED : WHOLE) {
    const rowBytes = Math.ceil((width - pass.x) / pass.right) * channels * 2;
    const rows = Math.ceil((height - pass.y) / pass.down);
    // A pass with no pixels has no rows in the file, not even their filters.
    if (rowBytes <= 0 || rows <= 0) continue;
    laid.push({ pass, rows, rowBytes, start });
    start += rows * rowBytes;
  }
  return laid;
}

/** The passes' samples each in its place in the image. */
function weave(samples: Uint16Array, laid: readonly PassRows[], { width, channels }: Header): Uint16Array<ArrayBuffer> {
  const out = new Uint16Array(samples.length);
  for (const { pass, rows, rowBytes, start } of laid) {
    let from = start / 2;
    for (let row = 0; row < rows; row++) {
      let to = ((pass.y + row * pass.down) * width + pass.x) * channels;
      const skip = (pass.right - 1) * channels;
      for (let left = rowBytes / 2; left > 0; left -= channels, to += skip) {
        for (let c = 0; c < channels; c++) out[to++] = samples[from++];
      }
    }
  }
  return out;
}

/** The samples of the packed image data, unfiltered a row at a time as they
 *  unpack, so the filtered image is never held beside them. */
async function readSamples(data: Uint8Array<ArrayBuffer>[], header: Header): Promise<Uint16Array<ArrayBuffer> | null> {
  const { width, height, channels } = header;
  const step = channels * 2;
  const bytes = new Uint8Array(width * step * height);
  const laid = layOut(header);
  let at = 0;
  let row = 0;
  let filter = -1;
  let filled = 0;
  const reader = new Blob(data).stream().pipeThrough(new DecompressionStream("deflate")).getReader();
  for (let part = await reader.read(); !part.done && at < laid.length; part = await reader.read()) {
    const chunk = part.value;
    for (let c = 0; c < chunk.length && at < laid.length; ) {
      if (filter < 0) {
        filter = chunk[c++];
        continue;
      }
      const { rows, rowBytes, start } = laid[at];
      const begin = start + row * rowBytes;
      const take = Math.min(rowBytes - filled, chunk.length - c);
      bytes.set(chunk.subarray(c, c + take), begin + filled);
      c += take;
      filled += take;
      if (filled < rowBytes) break;
      unfilter(filter, bytes, begin, row > 0 ? begin - rowBytes : -1, rowBytes, step);
      filter = -1;
      filled = 0;
      if (++row === rows) {
        row = 0;
        at++;
      }
    }
  }
  if (at < laid.length) return null;
  const samples = new Uint16Array(bytes.buffer);
  for (let i = 0; i < samples.length; i++) samples[i] = (samples[i] << 8) | (samples[i] >> 8);
  return header.interlaced ? weave(samples, laid, header) : samples;
}

/** Whether a file whose first PNG_HEADER_BYTES are `head` is a 16-bit PNG this
 *  may read. */
export const isDeepPngHead = (head: Uint8Array): boolean => readHeader(head) !== null;

export async function isDeepPng(source: Blob): Promise<boolean> {
  return isDeepPngHead(new Uint8Array(await source.slice(0, PNG_HEADER_BYTES).arrayBuffer()));
}

/** A 16-bit PNG's own codes, or null for a file to leave to the browser. */
export async function readPngCodes(source: Blob): Promise<FileCodes | null> {
  if (!(await isDeepPng(source))) return null;
  try {
    const bytes = new Uint8Array(await source.arrayBuffer());
    const header = readHeader(bytes);
    const chunks = header && (await readChunks(bytes));
    const data = chunks && (await readSamples(chunks.data, header));
    if (!data) return null;
    const { width, height, channels, alpha } = header;
    return { data, width, height, channels, bits: 16, colour: chunks.colour, ...(alpha ? { alpha: channels - 1 } : {}) };
  } catch (e) {
    if (isOutOfMemory(e)) throw e;
    return null;
  }
}
