// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Ordinary (non-RAW) TIFF decoder. Chromium's createImageBitmap rejects TIFF
// and libraw only handles sensor/CFA data, so plain RGB/CMYK/grayscale TIFFs —
// scans, exports, multi-page — had no decode path at all. UTIF handles the TIFF
// container (uncompressed, LZW, PackBits, deflate, old-style JPEG). A photo read
// as Safelight 3.3.0 and earlier read it (catalog/file-reading.ts) takes UTIF's
// 8-bit RGBA, from any bit-depth/photometric, as an ImageBitmap that flows
// through the normal JPEG-like path; any other takes the page's own codes at
// their bit depth and the colour its profile describes (file-codes.ts). Pure
// JS, no DOM, so it runs on the main thread or in a worker.

import * as UTIF from "utif2";
import { embeddedInputColour, readsAsSrgb } from "@/rendering/input-colour";
import { MAX_DECODE_PIXELS } from "./decode-limits";
import type { FileCodes } from "./file-codes";
import { getExtension } from "./raw-preview";

const TIFF_EXTENSIONS = new Set([".tif", ".tiff"]);

/** Name-only check, mirroring isRawFile/isNetpbmName (no File needed). */
export function isTiffName(name: string): boolean {
  return TIFF_EXTENSIONS.has(getExtension(name));
}

const tagValue = (ifd: UTIF.IFD, tag: string): number =>
  Number((ifd[tag] as number[] | undefined)?.[0] ?? 0);

// IFD dimensions come from tags (t256=ImageWidth, t257=ImageLength) and are
// readable before decodeImage. Pick the largest page so a leading thumbnail IFD
// never wins over the full image.
function ifdSize(ifd: UTIF.IFD): { width: number; height: number } {
  const width = tagValue(ifd, "t256") || Number(ifd.width ?? 0);
  const height = tagValue(ifd, "t257") || Number(ifd.height ?? 0);
  return width > 0 && height > 0 ? { width, height } : { width: 0, height: 0 };
}

const ifdArea = (ifd: UTIF.IFD): number => {
  const { width, height } = ifdSize(ifd);
  return width * height;
};

// NewSubfileType (t254) bit 0 flags a reduced-resolution copy of another image.
const isReduced = (ifd: UTIF.IFD): boolean => (tagValue(ifd, "t254") & 1) === 1;

/** The smallest reduced-resolution copy of `full` (a later page or a SubIFD)
 *  whose long edge still reaches `minLongEdge`, with the same shape. */
function reducedPage(ifds: UTIF.IFD[], full: UTIF.IFD, minLongEdge: number): UTIF.IFD | undefined {
  const { width, height } = ifdSize(full);
  const subIfds = ifds.flatMap((ifd) => (ifd.subIFD as unknown as UTIF.IFD[] | undefined) ?? []);
  let best: UTIF.IFD | undefined;
  for (const ifd of [...ifds, ...subIfds]) {
    if (ifd === full || !isReduced(ifd)) continue;
    const size = ifdSize(ifd);
    const sameShape = Math.abs(size.width * height - size.height * width) <= 0.01 * width * height;
    if (!sameShape || Math.max(size.width, size.height) < minLongEdge) continue;
    if (size.width >= width || (best && ifdArea(ifd) >= ifdArea(best))) continue;
    best = ifd;
  }
  return best;
}

/** A decoded page as 8-bit RGBA: toRGBA8 normalizes any bit-depth/photometric
 *  (incl. 16-bit, CMYK, YCbCr) down to it. */
function pageRgba8(page: UTIF.IFD): Uint8ClampedArray<ArrayBuffer> | null {
  const { width, height } = page;
  if (!width || !height) return null;
  const rgba = UTIF.toRGBA8(page);
  const expected = width * height * 4;
  if (rgba.length < expected) return null;
  // ImageData refuses a view of a SharedArrayBuffer.
  return rgba.buffer instanceof ArrayBuffer
    ? new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, expected)
    : new Uint8ClampedArray(rgba.subarray(0, expected));
}

async function pageBitmap(buffer: ArrayBuffer, page: UTIF.IFD): Promise<ImageBitmap | null> {
  UTIF.decodeImage(buffer, page);
  const rgba = pageRgba8(page);
  return rgba && createImageBitmap(new ImageData(rgba, page.width, page.height));
}

const PHOTOMETRIC = { whiteIsZero: 0, blackIsZero: 1, rgb: 2, palette: 3, ycbcr: 6 } as const;
/** What toRGBA8 gives in the file's own RGB, so its profile applies to it. */
const RGB_PHOTOMETRICS: ReadonlySet<number> = new Set(Object.values(PHOTOMETRIC));
const UNSIGNED_INTEGER = 1;
const SEPARATE_PLANES = 2;
const UNASSOCIATED_ALPHA = 2;
/** The compressions whose 16-bit samples UTIF hands back whole, little-endian:
 *  none, LZW, deflate (both numbers) and PackBits. */
const WHOLE_SAMPLES: ReadonlySet<number> = new Set([1, 5, 8, 32946, 32773]);

/** A decoded page's own codes: its 16-bit samples where it holds them as grey or
 *  RGB, else toRGBA8's, with the colour its profile (or `main`'s, the page it is
 *  a copy of) describes where those are still the file's own RGB. */
function pageCodes(page: UTIF.IFD, main: UTIF.IFD): FileCodes | null {
  const { width, height } = page;
  if (!width || !height) return null;
  const photometric = page["t262"] ? tagValue(page, "t262") : PHOTOMETRIC.rgb;
  const bits = (page["t258"] as number[] | undefined) ?? [];
  const integers = (tagValue(page, "t339") || UNSIGNED_INTEGER) === UNSIGNED_INTEGER;
  const icc = page["t34675"] ?? main["t34675"];
  const described =
    integers && RGB_PHOTOMETRICS.has(photometric) && icc instanceof Uint8Array ? embeddedInputColour(icc) : null;
  const colour = described && !readsAsSrgb(described) ? described : null;

  const channels = tagValue(page, "t277") || 1;
  const colours = photometric === PHOTOMETRIC.rgb ? 3 : 1;
  const extra = tagValue(page, "t338");
  const transparent = channels > colours && extra === UNASSOCIATED_ALPHA;
  const whole =
    integers &&
    photometric <= PHOTOMETRIC.rgb &&
    bits.length > 0 &&
    bits.every((b) => b === 16) &&
    channels >= colours &&
    (channels === 1 || tagValue(page, "t284") !== SEPARATE_PLANES) &&
    WHOLE_SAMPLES.has(tagValue(page, "t259") || 1);
  if (whole) {
    const { buffer, byteOffset, byteLength } = page.data;
    const data = new Uint16Array(buffer, byteOffset, byteLength >> 1);
    if (data.length < width * height * channels) return null;
    if (photometric === PHOTOMETRIC.whiteIsZero) {
      for (let i = 0; i < data.length; i += channels) data[i] = 65535 - data[i];
    }
    return { data, width, height, channels, bits: 16, colour, ...(transparent ? { alpha: colours } : {}) };
  }
  const data = pageRgba8(page);
  return data && { data, width, height, channels: 4, bits: 8, colour, ...(transparent ? { alpha: 3 } : {}) };
}

/** A TIFF's bitmap, and the size of its full image, which a bitmap decoded
 *  from a reduced-resolution copy is smaller than. */
export interface DecodedTiff {
  bitmap: ImageBitmap;
  width: number;
  height: number;
}

/** What `read` makes of a TIFF's image, and that image's full size; null when
 *  the file isn't a parseable TIFF. Given a `minLongEdge` (a thumbnail's), it
 *  reads the smallest reduced-resolution copy the file carries that still
 *  reaches it, when there is one, instead of the full image. Best-effort:
 *  malformed/unsupported files give null so the caller can fall back rather than
 *  throw. */
async function readPage<T extends { width: number; height: number }>(
  buffer: ArrayBuffer,
  minLongEdge: number | undefined,
  read: (page: UTIF.IFD, main: UTIF.IFD) => Promise<T | null>,
): Promise<{ image: T; width: number; height: number } | null> {
  try {
    const ifds = UTIF.decode(buffer);
    if (!ifds.length) return null;

    // Largest page (falls back to the first when no IFD carries dimensions).
    let page = ifds[0];
    let best = ifdArea(page);
    for (const ifd of ifds) {
      const area = ifdArea(ifd);
      if (area > best) {
        best = area;
        page = ifd;
      }
    }

    // Reject absurd dimensions from the IFD tags before decodeImage allocates.
    if (best > MAX_DECODE_PIXELS) return null;

    const reduced = minLongEdge === undefined ? undefined : reducedPage(ifds, page, minLongEdge);
    if (reduced) {
      try {
        const image = await read(reduced, page);
        if (image) return { image, ...ifdSize(page) };
      } catch {
        // an undecodable copy: the full image below
      }
    }
    const image = await read(page, page);
    return image && { image, width: image.width, height: image.height };
  } catch {
    return null;
  }
}

/** A TIFF as an 8-bit bitmap (see readPage). */
export async function decodeTiffBuffer(buffer: ArrayBuffer, minLongEdge?: number): Promise<DecodedTiff | null> {
  const read = await readPage(buffer, minLongEdge, (page) => pageBitmap(buffer, page));
  return read && { bitmap: read.image, width: read.width, height: read.height };
}

/** A TIFF's own codes, and its image's full size (see readPage). */
export function readTiffCodes(
  buffer: ArrayBuffer,
  minLongEdge?: number,
): Promise<{ image: FileCodes; width: number; height: number } | null> {
  return readPage(buffer, minLongEdge, async (page, main) => {
    UTIF.decodeImage(buffer, page);
    return pageCodes(page, main);
  });
}

/** Decode a TIFF file's full image (see decodeTiffBuffer). */
export async function decodeTiff(file: Blob): Promise<ImageBitmap | null> {
  let buffer: ArrayBuffer;
  try {
    buffer = await file.arrayBuffer();
  } catch {
    return null;
  }
  return (await decodeTiffBuffer(buffer))?.bitmap ?? null;
}
