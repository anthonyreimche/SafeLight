// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What the header of a Netpbm file (PPM, PGM, PBM, PNM) tells of its samples' depth,
// by which core chooses how it is read. Its decoder is the Netpbm Decoder extension's.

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

/** As much of a file as holds its header, unless it opens with a long comment. */
export const NETPBM_HEADER_BYTES = 4096;

/** Whether a file that starts with `head` holds more than 8 bits a sample; true
 *  as well where its header runs on past `head`, which only a long comment does. */
export function isDeepNetpbmHead(head: Uint8Array): boolean {
  const header = readHeader(head);
  if (header !== null && header.end < head.length) return header.maxval > 255;
  return /^P[2356]/.test(String.fromCharCode(...head.subarray(0, 2)));
}
