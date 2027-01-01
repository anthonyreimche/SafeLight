// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Whether the older reading of a TIFF, PNG or netpbm file (file-reading.ts) loses anything of
// it, told from the parts of the file that say so. A file on the desktop is read
// in pieces, so a scan of hundreds of megabytes costs a few small reads.

import { embeddedInkColour, embeddedInputColour, readsAsSrgb } from "@/rendering/input-colour";
import { isDeepPng, isDeepPngHead, PNG_HEADER_BYTES } from "./png-codes";
import { isDeepNetpbmHead, isNetpbmName, NETPBM_HEADER_BYTES } from "./netpbm";
import { getExtension } from "./raw-preview";

/** What gives a file's codes to read its colour from: the browser (JPEG, PNG, WebP,
 *  AVIF), or the decoder of a TIFF or netpbm file. */
export type CodeDecoder = "browser" | "tiff" | "netpbm";

/** Bytes `[start, end)` of the file, fewer where it ends. */
export type ReadRange = (start: number, end: number) => Promise<Uint8Array>;

const TIFF_EXTENSIONS: ReadonlySet<string> = new Set([".tif", ".tiff"]);

export const isTiffName = (name: string): boolean => TIFF_EXTENSIONS.has(getExtension(name));

const CIELAB = 8;
const ICCLAB = 9;
const BITS_PER_SAMPLE = 258;
const PHOTOMETRIC_KIND = 262;
const SAMPLES_PER_PIXEL = 277;
const PLANAR_CONFIGURATION = 284;
const ICC_PROFILE = 34675;
const ENTRY_BYTES = 12;
const SHORT_BYTES = 2;
/** More pages than this are a document's, not a photo's. */
const MAX_PAGES = 64;

class NotATiff extends Error {}

async function exactly(read: ReadRange, start: number, length: number): Promise<DataView> {
  const bytes = await read(start, start + length);
  if (bytes.length < length) throw new NotATiff();
  return new DataView(bytes.buffer, bytes.byteOffset, length);
}

const SEPARATE_PLANES = 2;

/** Whether any page of a TIFF holds over 8 bits a channel, a profile that isn't
 *  sRGB, Lab, or its channels apart; true as well for a file whose structure can't be followed. */
async function tiffLosesAt8Bits(read: ReadRange): Promise<boolean> {
  try {
    const header = await exactly(read, 0, 8);
    const order = header.getUint16(0);
    if (order !== 0x4949 && order !== 0x4d4d) return true;
    const le = order === 0x4949;
    let at = header.getUint32(4, le);
    for (let page = 0; at !== 0; page++) {
      if (page === MAX_PAGES) return true;
      const count = (await exactly(read, at, 2)).getUint16(0, le);
      const ifd = await exactly(read, at + 2, count * ENTRY_BYTES + 4);
      let channels = 1;
      for (let entry = 0; entry < count * ENTRY_BYTES; entry += ENTRY_BYTES) {
        const tag = ifd.getUint16(entry, le);
        const length = ifd.getUint32(entry + 4, le);
        const valueAt = ifd.getUint32(entry + 8, le);
        if (tag === BITS_PER_SAMPLE) {
          const inline = length * SHORT_BYTES <= 4;
          const bits = inline
            ? ifd.getUint16(entry + 8, le)
            : (await exactly(read, valueAt, SHORT_BYTES)).getUint16(0, le);
          if (bits > 8) return true;
        } else if (tag === PHOTOMETRIC_KIND) {
          const kind = ifd.getUint16(entry + 8, le);
          if (kind === CIELAB || kind === ICCLAB) return true;
        } else if (tag === SAMPLES_PER_PIXEL) {
          channels = ifd.getUint16(entry + 8, le);
        } else if (tag === PLANAR_CONFIGURATION) {
          if (channels > 1 && ifd.getUint16(entry + 8, le) === SEPARATE_PLANES) return true;
        } else if (tag === ICC_PROFILE && length > 4) {
          const profile = await read(valueAt, valueAt + length);
          const colour = embeddedInputColour(profile);
          if (colour ? !readsAsSrgb(colour) : embeddedInkColour(profile)) return true;
        }
      }
      at = ifd.getUint32(count * ENTRY_BYTES, le);
    }
    return false;
  } catch (error) {
    if (error instanceof NotATiff) return true;
    throw error;
  }
}

/** Whether reading the file called `name` at its own bit depth and through its
 *  profile can give more than reading it at 8 bits. Rejects when `read` does. */
export async function losesAt8Bits(name: string, read: ReadRange): Promise<boolean> {
  if (isTiffName(name)) return tiffLosesAt8Bits(read);
  if (isNetpbmName(name)) return isDeepNetpbmHead(await read(0, NETPBM_HEADER_BYTES));
  return isDeepPngHead(await read(0, PNG_HEADER_BYTES));
}

/** Whether `file` may be read at its own bit depth through `decoder`
 *  (file-codes.ts), told from its first bytes: a TIFF always, at 8 bits for the
 *  profile it may carry. */
export async function mayHoldOwnCodes(file: Blob, decoder: CodeDecoder): Promise<boolean> {
  if (decoder === "tiff") return true;
  if (decoder === "browser") return isDeepPng(file);
  return isDeepNetpbmHead(new Uint8Array(await file.slice(0, NETPBM_HEADER_BYTES).arrayBuffer()));
}
