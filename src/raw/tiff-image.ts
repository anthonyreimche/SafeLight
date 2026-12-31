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
import { embeddedInkColour, embeddedInputColour, readsAsSrgb } from "@/rendering/input-colour";
import { MAX_DECODE_PIXELS } from "./decode-limits";
import type { FileCodes } from "./file-codes";
import { halfToFloat32 } from "./half-float";
import { inkSamples, labSamples, type MixedSamples } from "./ink-lab";
import { isOutOfMemory } from "./out-of-memory";
import { getExtension } from "./raw-preview";
import {
  coloursOf,
  formatOf,
  ifdSize,
  PHOTOMETRIC,
  photometricOf,
  readSamples,
  SAMPLE_FORMAT,
  sampleLayout,
  tagValue,
  type SampleLayout,
} from "./tiff-samples";

const TIFF_EXTENSIONS = new Set([".tif", ".tiff"]);

/** Name-only check, mirroring isRawFile/isNetpbmName (no File needed). */
export function isTiffName(name: string): boolean {
  return TIFF_EXTENSIONS.has(getExtension(name));
}

// Pick the largest page so a leading thumbnail IFD never wins over the full image.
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

/** What toRGBA8 gives in the file's own RGB, so its profile applies to it. */
const RGB_PHOTOMETRICS: ReadonlySet<number> = new Set([
  PHOTOMETRIC.whiteIsZero,
  PHOTOMETRIC.blackIsZero,
  PHOTOMETRIC.rgb,
  PHOTOMETRIC.palette,
  PHOTOMETRIC.ycbcr,
]);
const UNASSOCIATED_ALPHA = 2;

/** How inks or Lab are read; undefined for a page of grey or RGB. */
function mixedSamples(photometric: number, layout: SampleLayout, icc: unknown): MixedSamples | undefined {
  const { channels, bytesEach, float } = layout;
  const kind = { channels, bits: float ? 32 : bytesEach === 2 ? 16 : 8 } as const;
  if (photometric === PHOTOMETRIC.separated) return inkSamples(kind, icc instanceof Uint8Array ? embeddedInkColour(icc) : null);
  if (photometric === PHOTOMETRIC.cieLab) return labSamples(kind, false);
  if (photometric === PHOTOMETRIC.iccLab) return labSamples(kind, true);
  return undefined;
}

function samplesOf(buffer: ArrayBuffer, page: UTIF.IFD, layout: SampleLayout): FileCodes["data"] | null {
  const samples = readSamples(buffer, page, layout);
  if (!samples) return null;
  if (samples instanceof Uint32Array) return new Float32Array(samples.buffer, samples.byteOffset, samples.length);
  return layout.float && samples instanceof Uint16Array ? halfToFloat32(samples) : samples;
}

/** A page's own codes: its samples where toRGBA8 would lose some of them (see
 *  sampleLayout), else toRGBA8's, with the colour its profile (or `main`'s, the
 *  page it is a copy of) describes where those are still the file's own RGB. */
function pageCodes(buffer: ArrayBuffer, page: UTIF.IFD, main: UTIF.IFD): FileCodes | null {
  const layout = sampleLayout(buffer, page);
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
    const { width, height, channels, float, bytesEach } = layout;
    const mixed = mixedSamples(photometric, layout, icc);
    const data = samplesOf(buffer, page, layout);
    if (!data) return null;
    const bits = float ? 32 : bytesEach === 2 ? 16 : 8;
    if (photometric === PHOTOMETRIC.whiteIsZero) {
      const white = float ? 1 : 2 ** bits - 1;
      for (let i = 0; i < data.length; i += channels) data[i] = white - data[i];
    }
    return { data, width, height, channels, bits, colour, ...(mixed ? { mixed } : {}), ...(transparent ? { alpha: colours } : {}) };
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
