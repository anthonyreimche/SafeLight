// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Netpbm (PPM/PGM/PBM/PNM) decoder. These plain bitmap formats are decoded by
// neither libraw nor the browser's createImageBitmap, so we parse them here and
// hand back an ImageBitmap that flows through the normal 8-bit (JPEG-like) path.
//
// Supported magics: P1/P4 (bitmap), P2/P5 (greyscale), P3/P6 (RGB). Samples of
// over 8 bits (maxval > 255) are scaled down to 8 in the bitmap; readNetpbmCodes
// gives them whole, for a photo read at its file's own depth (file-codes.ts). ImageData and
// createImageBitmap are available on both the main thread and in workers, so
// this needs no DOM.

import { MAX_DECODE_PIXELS } from "./decode-limits";
import type { FileCodes } from "./file-codes";
import { getExtension } from "./raw-preview";

const NETPBM_EXTENSIONS = new Set([".ppm", ".pgm", ".pbm", ".pnm"]);

/** Name-only check, mirroring isRawFile/isSupportedName (no File needed). */
export function isNetpbmName(name: string): boolean {
  return NETPBM_EXTENSIONS.has(getExtension(name));
}

function isWhitespace(c: number): boolean {
  return c === 32 || c === 9 || c === 10 || c === 13 || c === 11 || c === 12;
}

// Reads header tokens, skipping ASCII whitespace and `#` comments (to end of
// line). Returns the token and the index just past it (NOT past the terminating
// whitespace — binary data relies on consuming exactly one whitespace byte).
function readToken(buf: Uint8Array, start: number): { token: string; pos: number } {
  let pos = start;
  for (;;) {
    if (pos >= buf.length) return { token: "", pos };
    const c = buf[pos];
    if (isWhitespace(c)) {
      pos++;
    } else if (c === 35 /* # */) {
      while (pos < buf.length && buf[pos] !== 10) pos++;
    } else {
      break;
    }
  }
  let token = "";
  while (pos < buf.length && !isWhitespace(buf[pos]) && buf[pos] !== 35) {
    token += String.fromCharCode(buf[pos]);
    pos++;
  }
  return { token, pos };
}

// Plain PBM (P1) packs pixels with no required whitespace, so bits are read one
// character at a time. Skips whitespace and `#` comments, then returns a single
// '0'/'1' character; any other byte yields "" (malformed).
function readBit(buf: Uint8Array, start: number): { bit: string; pos: number } {
  let pos = start;
  for (;;) {
    if (pos >= buf.length) return { bit: "", pos };
    const c = buf[pos];
    if (isWhitespace(c)) {
      pos++;
    } else if (c === 35 /* # */) {
      while (pos < buf.length && buf[pos] !== 10) pos++;
    } else {
      break;
    }
  }
  const c = buf[pos];
  if (c !== 48 /* 0 */ && c !== 49 /* 1 */) return { bit: "", pos };
  return { bit: String.fromCharCode(c), pos: pos + 1 };
}

interface Header {
  /** The magic number's digit, 1 to 6. */
  type: number;
  width: number;
  height: number;
  /** The white of a sample; 1 for a bitmap, which names none. */
  maxval: number;
  /** Just past the last header token. */
  end: number;
}

function readHeader(buf: Uint8Array): Header | null {
  if (buf.length < 2 || buf[0] !== 80 /* P */) return null;
  const magicR = readToken(buf, 0);
  if (!/^P[1-6]$/.test(magicR.token)) return null;
  const type = Number(magicR.token[1]);

  let pos = magicR.pos;
  const wR = readToken(buf, pos); pos = wR.pos;
  const hR = readToken(buf, pos); pos = hR.pos;
  const width = Number(wR.token);
  const height = Number(hR.token);
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    return null;
  }

  let maxval = 1;
  if (type !== 1 && type !== 4) {
    const mR = readToken(buf, pos); pos = mR.pos;
    maxval = Number(mR.token);
    if (!Number.isInteger(maxval) || maxval < 1 || maxval > 65535) return null;
  }
  return { type, width, height, maxval, end: pos };
}

const isColour = (type: number): boolean => type === 3 || type === 6;
const isBinary = (type: number): boolean => type >= 4;

/** Where the binary samples start. The spec ends the header at a single whitespace
 *  byte, and only that one may be skipped: a sample byte can legitimately be 0x20
 *  or 0x0A, so eating every whitespace byte would consume pixel data. CRLF is the
 *  exception: the pair is one line terminator. */
const samplesAt = (buf: Uint8Array, end: number): number => end + (buf[end] === 13 && buf[end + 1] === 10 ? 2 : 1);

/** As much of a file as holds its header, unless it opens with a long comment. */
export const NETPBM_HEADER_BYTES = 4096;

/** Whether a file that starts with `head` holds more than 8 bits a sample; true
 *  as well where its header runs on past `head`, which only a long comment does. */
export function isDeepNetpbmHead(head: Uint8Array): boolean {
  const header = readHeader(head);
  if (header !== null && header.end < head.length) return header.maxval > 255;
  return /^P[2356]/.test(String.fromCharCode(...head.subarray(0, 2)));
}

/** A Netpbm file's samples of over 8 bits, stretched from its own white to 16;
 *  null for one of 8 bits or fewer, or that can't be read. */
export function readNetpbmCodes(buffer: ArrayBuffer): FileCodes | null {
  const buf = new Uint8Array(buffer);
  const header = readHeader(buf);
  if (!header || header.maxval <= 255) return null;
  const { type, width, height, maxval } = header;
  if (width * height > MAX_DECODE_PIXELS) return null;
  const channels = isColour(type) ? 3 : 1;
  const count = width * height * channels;
  const stretch = 65535 / maxval;
  let pos = isBinary(type) ? samplesAt(buf, header.end) : header.end;
  if (isBinary(type) && pos + count * 2 > buf.length) return null;
  const data = new Uint16Array(count);
  for (let i = 0; i < count; i++) {
    let sample: number;
    if (isBinary(type)) {
      sample = (buf[pos] << 8) | buf[pos + 1];
      pos += 2;
    } else {
      const read = readToken(buf, pos);
      sample = Number(read.token);
      if (read.token === "" || !Number.isInteger(sample)) return null;
      pos = read.pos;
    }
    data[i] = Math.min(65535, Math.round(sample * stretch));
  }
  return { data, width, height, channels, bits: 16, colour: null };
}

/**
 * Decode a Netpbm file to an ImageBitmap, or null if it isn't a parseable
 * Netpbm image. Best-effort: malformed/truncated files return null so the
 * caller can fall back rather than throw.
 */
export async function decodeNetpbm(file: Blob): Promise<ImageBitmap | null> {
  let buf: Uint8Array;
  try {
    buf = new Uint8Array(await file.arrayBuffer());
  } catch {
    return null;
  }
  const header = readHeader(buf);
  if (!header) return null;
  const { type, width, height, maxval } = header;
  if (width * height > MAX_DECODE_PIXELS) return null;
  const channels = isColour(type) ? 3 : 1;
  let pos = header.end;

  const out = new Uint8ClampedArray(width * height * 4);
  const scale = (v: number): number => Math.round((v / maxval) * 255);
  const twoBytes = maxval > 255;

  if (isBinary(type)) {
    let p = samplesAt(buf, pos);
    if (type === 4) {
      // Packed bits, MSB first, one row padded to a whole byte. 1 = black.
      const rowBytes = Math.ceil(width / 8);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const byte = buf[p + y * rowBytes + (x >> 3)];
          if (byte === undefined) return null;
          const bit = (byte >> (7 - (x & 7))) & 1;
          const v = bit ? 0 : 255;
          const i = (y * width + x) * 4;
          out[i] = out[i + 1] = out[i + 2] = v;
          out[i + 3] = 255;
        }
      }
    } else {
      const step = twoBytes ? 2 : 1;
      const readSample = (): number => {
        const v = twoBytes ? (buf[p] << 8) | buf[p + 1] : buf[p];
        p += step;
        return v;
      };
      const need = width * height * channels * step;
      if (p + need > buf.length) return null;
      for (let px = 0; px < width * height; px++) {
        const i = px * 4;
        if (channels === 1) {
          const v = scale(readSample());
          out[i] = out[i + 1] = out[i + 2] = v;
        } else {
          out[i] = scale(readSample());
          out[i + 1] = scale(readSample());
          out[i + 2] = scale(readSample());
        }
        out[i + 3] = 255;
      }
    }
  } else {
    // ASCII: P2/P3 are whitespace-separated decimal samples; P1 is per-character bits.
    // A sample that does not parse has to fail here: NaN clamps to 0 in the
    // Uint8ClampedArray, which would hand back a plausible all-black image.
    for (let px = 0; px < width * height; px++) {
      const i = px * 4;
      if (type === 1) {
        const t = readBit(buf, pos); pos = t.pos;
        if (t.bit === "") return null;
        const v = t.bit === "1" ? 0 : 255; // 1 = black
        out[i] = out[i + 1] = out[i + 2] = v;
      } else if (channels === 1) {
        const t = readToken(buf, pos); pos = t.pos;
        const sample = Number(t.token);
        if (t.token === "" || !Number.isInteger(sample)) return null;
        const v = scale(sample);
        out[i] = out[i + 1] = out[i + 2] = v;
      } else {
        for (let c = 0; c < 3; c++) {
          const t = readToken(buf, pos); pos = t.pos;
          const sample = Number(t.token);
          if (t.token === "" || !Number.isInteger(sample)) return null;
          out[i + c] = scale(sample);
        }
      }
      out[i + 3] = 255;
    }
  }

  try {
    return await createImageBitmap(new ImageData(out, width, height));
  } catch {
    return null;
  }
}
