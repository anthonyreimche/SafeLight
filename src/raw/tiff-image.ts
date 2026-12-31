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

import "./utif-inflate";
import * as UTIF from "utif2";
import { embeddedInputColour, readsAsSrgb } from "@/rendering/input-colour";
import { MAX_DECODE_PIXELS } from "./decode-limits";
import type { FileCodes } from "./file-codes";
import { halfToFloat32 } from "./half-float";
import { isOutOfMemory } from "./out-of-memory";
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
const SAMPLE_FORMAT = { unsignedInteger: 1, float: 3 } as const;
const SEPARATE_PLANES = 2;
const UNASSOCIATED_ALPHA = 2;
const PREDICTOR = { none: 1, horizontal: 2, float: 3 } as const;
const UNCOMPRESSED = 1;
/** The compressions whose samples UTIF hands back whole: none, LZW, deflate
 *  (both numbers) and PackBits. */
const WHOLE_SAMPLES: ReadonlySet<number> = new Set([UNCOMPRESSED, 5, 8, 32946, 32773]);

/** How a page lays its samples out, for one that holds grey or RGB interleaved
 *  as 16-bit integers or as 16- or 32-bit floating point. */
interface DeepLayout {
  width: number;
  height: number;
  channels: number;
  bytesEach: 2 | 4;
  float: boolean;
  littleEndian: boolean;
  predictor: number;
  tiled: boolean;
}

const photometricOf = (page: UTIF.IFD): number => (page["t262"] ? tagValue(page, "t262") : PHOTOMETRIC.rgb);
const coloursOf = (photometric: number): number => (photometric === PHOTOMETRIC.rgb ? 3 : 1);
const formatOf = (page: UTIF.IFD): number => tagValue(page, "t339") || SAMPLE_FORMAT.unsignedInteger;

function deepLayout(buffer: ArrayBuffer, page: UTIF.IFD): DeepLayout | null {
  const { width, height } = ifdSize(page);
  const photometric = photometricOf(page);
  const bits = (page["t258"] as number[] | undefined) ?? [];
  const channels = tagValue(page, "t277") || 1;
  const format = formatOf(page);
  const float = format === SAMPLE_FORMAT.float;
  const depth = bits[0];
  const predictor = tagValue(page, "t317") || PREDICTOR.none;
  const tiled = page["t322"] !== undefined;
  const whole =
    width > 0 &&
    photometric <= PHOTOMETRIC.rgb &&
    (float ? depth === 16 || depth === 32 : format === SAMPLE_FORMAT.unsignedInteger && depth === 16) &&
    bits.every((b) => b === depth) &&
    channels >= coloursOf(photometric) &&
    (channels === 1 || tagValue(page, "t284") !== SEPARATE_PLANES) &&
    WHOLE_SAMPLES.has(tagValue(page, "t259") || UNCOMPRESSED);
  // UTIF undoes a predictor on 16-bit integers alone, and once it has put a
  // tile's rows into the image's, nothing else can.
  if (!whole || (float && tiled && predictor !== PREDICTOR.none)) return null;
  const littleEndian = new DataView(buffer).getUint8(0) === 0x49;
  return { width, height, channels, bytesEach: depth === 32 ? 4 : 2, float, littleEndian, predictor, tiled };
}

function swapBytes(bytes: Uint8Array, bytesEach: 2 | 4): void {
  const words = bytes.byteLength >> 1;
  if (bytesEach === 2) {
    const samples = new Uint16Array(bytes.buffer, bytes.byteOffset, words);
    for (let i = 0; i < words; i++) samples[i] = (samples[i] << 8) | (samples[i] >> 8);
    return;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = 0; at + 4 <= bytes.byteLength; at += 4) view.setUint32(at, view.getUint32(at), true);
}

/** An uncompressed page's strips as one run of bytes: where they lie in the file
 *  when they follow on from each other there, else gathered; null when they
 *  don't add up to the page, whose first part UTIF may still read. */
function storedBytes(buffer: ArrayBuffer, page: UTIF.IFD, { height, bytesEach, tiled }: DeepLayout, rowBytes: number): Uint8Array | null {
  const offsets = page["t273"] as number[] | undefined;
  if (tiled || !offsets || (tagValue(page, "t259") || UNCOMPRESSED) !== UNCOMPRESSED) return null;
  const rows = Math.min(tagValue(page, "t278") || height, height);
  const total = rowBytes * height;
  const stripBytes = rowBytes * rows;
  if (rows < 1 || offsets.length !== Math.ceil(height / rows)) return null;
  if (offsets.some((offset, i) => offset + Math.min(stripBytes, total - i * stripBytes) > buffer.byteLength)) return null;
  const [start] = offsets;
  if (offsets.every((offset, i) => offset === start + i * stripBytes)) {
    return start % bytesEach === 0 ? new Uint8Array(buffer, start, total) : new Uint8Array(buffer.slice(start, start + total));
  }
  const bytes = new Uint8Array(total);
  offsets.forEach((offset, i) => {
    bytes.set(new Uint8Array(buffer, offset, Math.min(stripBytes, total - i * stripBytes)), i * stripBytes);
  });
  return bytes;
}

/** Undo a floating-point page's predictor in place, leaving its samples
 *  little-endian. The floating-point one keeps a row's bytes apart by their
 *  weight, the heaviest first; the horizontal one adds samples as integers. */
function undoPredictor(bytes: Uint8Array, { channels, bytesEach, predictor, littleEndian }: DeepLayout, rowBytes: number): void {
  if (predictor === PREDICTOR.horizontal) {
    if (!littleEndian) swapBytes(bytes, bytesEach);
    const samples =
      bytesEach === 4
        ? new Uint32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength >> 2)
        : new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength >> 1);
    const perRow = rowBytes / bytesEach;
    for (let row = 0; row < samples.length; row += perRow) {
      for (let i = row + channels; i < row + perRow; i++) samples[i] += samples[i - channels];
    }
    return;
  }
  const perRow = rowBytes / bytesEach;
  const apart = new Uint8Array(rowBytes);
  for (let row = 0; row < bytes.length; row += rowBytes) {
    for (let i = row + channels; i < row + rowBytes; i++) bytes[i] += bytes[i - channels];
    apart.set(bytes.subarray(row, row + rowBytes));
    for (let i = 0; i < perRow; i++) {
      for (let b = 0; b < bytesEach; b++) bytes[row + i * bytesEach + b] = apart[(bytesEach - 1 - b) * perRow + i];
    }
  }
}

/** The page's samples, or null when they don't fill it. */
function deepSamples(buffer: ArrayBuffer, page: UTIF.IFD, layout: DeepLayout): Uint16Array | Float32Array | null {
  const { width, height, channels, bytesEach, float, littleEndian, predictor } = layout;
  const rowBytes = width * channels * bytesEach;
  const predicted = predictor !== PREDICTOR.none;
  let bytes = predicted ? null : storedBytes(buffer, page, layout, rowBytes);
  if (bytes) {
    if (!littleEndian) {
      if (bytes.buffer === buffer) bytes = bytes.slice();
      swapBytes(bytes, bytesEach);
    }
  } else {
    // UTIF would take a floating-point predictor for one on integers.
    if (float && predicted) page["t317"] = [PREDICTOR.none];
    UTIF.decodeImage(buffer, page);
    bytes = page.data;
    // It turns 16-bit samples little-endian itself.
    if (bytesEach === 2 && !littleEndian && float && predicted) swapBytes(bytes, bytesEach);
    if (float && predicted) undoPredictor(bytes, layout, rowBytes);
    else if (bytesEach === 4 && !littleEndian) swapBytes(bytes, bytesEach);
  }
  const count = width * height * channels;
  if (bytes.byteLength < count * bytesEach) return null;
  if (bytesEach === 4) return new Float32Array(bytes.buffer, bytes.byteOffset, count);
  const words = new Uint16Array(bytes.buffer, bytes.byteOffset, count);
  return float ? halfToFloat32(words) : words;
}

/** A page's own codes: its samples where it holds them deeper than 8 bits as grey
 *  or RGB, else toRGBA8's, with the colour its profile (or `main`'s, the page it
 *  is a copy of) describes where those are still the file's own RGB. */
function pageCodes(buffer: ArrayBuffer, page: UTIF.IFD, main: UTIF.IFD): FileCodes | null {
  const layout = deepLayout(buffer, page);
  const photometric = photometricOf(page);
  const icc = page["t34675"] ?? main["t34675"];
  const described =
    (layout !== null || formatOf(page) === SAMPLE_FORMAT.unsignedInteger) &&
    RGB_PHOTOMETRICS.has(photometric) &&
    icc instanceof Uint8Array
      ? embeddedInputColour(icc)
      : null;
  // With no profile, floating-point samples are light, not sRGB's codes for it.
  const colour = described && (layout?.float || !readsAsSrgb(described)) ? described : null;

  const colours = coloursOf(photometric);
  const transparent =
    (tagValue(page, "t277") || 1) > colours && tagValue(page, "t338") === UNASSOCIATED_ALPHA;
  if (layout) {
    const { width, height, channels, float } = layout;
    const data = deepSamples(buffer, page, layout);
    if (!data) return null;
    if (photometric === PHOTOMETRIC.whiteIsZero) {
      const white = float ? 1 : 65535;
      for (let i = 0; i < data.length; i += channels) data[i] = white - data[i];
    }
    return { data, width, height, channels, bits: float ? 32 : 16, colour, ...(transparent ? { alpha: colours } : {}) };
  }
  UTIF.decodeImage(buffer, page);
  const { width, height } = page;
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
 *  throw. Only running out of memory throws: the file is sound. */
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
        // an undecodable copy, or no memory for it: the full image below
      }
    }
    const image = await read(page, page);
    return image && { image, width: image.width, height: image.height };
  } catch (e) {
    if (isOutOfMemory(e)) throw e;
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
  return readPage(buffer, minLongEdge, async (page, main) => pageCodes(buffer, page, main));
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
