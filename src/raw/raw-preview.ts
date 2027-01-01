// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// RAW files (Nikon NEF, etc.) are TIFF-based containers that embed one or more
// JPEG previews. Until full RAW decoding lands (libraw/WASM, Phase 3), we
// extract the largest *decodable* embedded JPEG so RAW files import and display.

import photoTypes from "../../electron/photo-types.json";
import { x3fPicture } from "./x3f-preview";

export const RAW_EXTENSIONS: ReadonlySet<string> = new Set(Object.keys(photoTypes.raw));

export function getExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot).toLowerCase();
}

export function isRawFile(file: File): boolean {
  return RAW_EXTENSIONS.has(getExtension(file.name));
}

// Formats whose full sensor decode is unreliable, so the camera's embedded JPEG
// is the trustworthy grid thumbnail (used even below the render threshold in
// "auto" mode). Sigma X3F is Foveon, which libraw frequently mis-decodes into a
// near-black/garbage frame — its embedded JPEG preview is sound, so prefer it.
const EMBEDDED_PREFERRED = new Set([".x3f"]);

export function prefersEmbeddedPreview(file: File): boolean {
  return EMBEDDED_PREFERRED.has(getExtension(file.name));
}

// The mirror case: formats whose embedded preview can't be located by the JPEG
// byte-scan (it returns a grey-noise false match) but whose libraw decode is
// sound. Canon CRW is CIFF — not a clean JPEG container — so its real thumbnail
// lives in a CIFF record the byte-scan misses; render it instead of trusting the
// bogus preview.
const RENDER_ONLY = new Set([".crw"]);

export function distrustsEmbeddedPreview(file: File): boolean {
  return RENDER_ONLY.has(getExtension(file.name));
}

interface JpegRange {
  start: number;
  end: number;
}

// Find the end offset (exclusive) of the JPEG starting at `start` (an SOI), by
// walking marker segments rather than scanning for the first `FF D9`. Camera
// preview JPEGs embed an EXIF thumbnail — its own SOI…EOI inside the APP1
// segment — so a naive `FF D9` search stops at the INNER thumbnail's EOI and
// yields a truncated, undecodable preview. Skipping each segment by its declared
// length walks past the thumbnail to the OUTER EOI. Returns -1 if malformed.
// Exported for unit testing.
export function findJpegEnd(buf: Uint8Array, start: number): number {
  const n = buf.length;
  let p = start + 2; // past SOI (FF D8)
  while (p + 1 < n) {
    if (buf[p] !== 0xff) {
      p++; // resync to the next marker prefix
      continue;
    }
    // Collapse any run of 0xFF fill bytes onto the marker code.
    let marker = buf[p + 1];
    while (marker === 0xff && p + 2 < n) {
      p++;
      marker = buf[p + 1];
    }
    if (marker === 0xd9) return p + 2; // EOI
    // Standalone markers (TEM, RSTn) carry no length payload.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      p += 2;
      continue;
    }
    // Every other marker has a 2-byte big-endian segment length.
    if (p + 4 > n) return -1;
    const len = (buf[p + 2] << 8) | buf[p + 3];
    if (len < 2) return -1;
    if (marker === 0xda) {
      // Start of scan: entropy-coded data follows. Find the next real marker
      // (the EOI, or a later scan in progressive JPEGs), skipping stuffed FF00
      // and restart markers FF D0–D7.
      let q = p + 2 + len;
      while (q + 1 < n) {
        if (buf[q] === 0xff) {
          const m = buf[q + 1];
          if (m === 0xd9) return q + 2;
          if (m === 0x00 || (m >= 0xd0 && m <= 0xd7)) {
            q += 2;
            continue;
          }
          break; // another segment marker — resume the outer walk
        }
        q++;
      }
      if (q + 1 >= n) return -1;
      p = q;
      continue;
    }
    p += 2 + len;
  }
  return -1;
}

// Collect every embedded JPEG's byte range, sorted largest-first. Each range is
// the FULL outer JPEG (findJpegEnd skips nested EXIF thumbnails), and the cursor
// jumps past it so the inner thumbnail is never collected as a separate, broken
// candidate.
function collectJpegs(buf: Uint8Array): JpegRange[] {
  const found: JpegRange[] = [];
  const n = buf.length;
  let i = 0;

  // Hop between FF bytes with the native indexOf instead of walking every byte
  // in JS — RAW files are tens of MB, and this scan dominated extraction time.
  while (i < n - 2) {
    const ff = buf.indexOf(0xff, i);
    if (ff === -1 || ff >= n - 2) break;
    if (buf[ff + 1] === 0xd8 && buf[ff + 2] === 0xff) {
      // Without a frame header ahead of its scan it is no image, just a stray
      // FF D8 FF in compressed data (a floating-point DNG's Deflate tiles hold
      // several), whose walk could run on over a real preview.
      const end = jpegDimensions(buf, ff) ? findJpegEnd(buf, ff) : -1;
      if (end === -1) {
        // Truncated segment or a stray FF D8 FF match (common in CRW/CIFF and
        // other odd containers). Skip past it and keep scanning rather than
        // abandoning the rest of the file.
        i = ff + 3;
        continue;
      }
      found.push({ start: ff, end });
      i = end;
    } else {
      i = ff + 1;
    }
  }

  return found.sort((a, b) => b.end - b.start - (a.end - a.start));
}

// SOF markers carry the frame size; C4/C8/CC are DHT/JPG/DAC, not frames.
function isSofMarker(m: number): boolean {
  return m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc;
}

interface JpegSegment {
  marker: number;
  /** Offset of the segment's marker byte, and one past its last byte. */
  start: number;
  end: number;
}

/** The header segments of the JPEG whose SOI sits at `start`, up to the scan
 *  data; ends early at anything malformed or truncated. */
function* jpegSegments(buf: Uint8Array, start: number): Generator<JpegSegment> {
  const n = buf.length;
  let p = start + 2; // past SOI
  while (p + 3 < n) {
    if (buf[p] !== 0xff) return;
    const marker = buf[p + 1];
    // SOS/EOI (or a stray nested SOI): no more header segments.
    if (marker === 0xda || marker === 0xd9 || marker === 0xd8) return;
    if (marker >= 0xd0 && marker <= 0xd7) {
      p += 2; // RSTn carries no length
      continue;
    }
    const len = (buf[p + 2] << 8) | buf[p + 3];
    if (len < 2 || p + 2 + len > n) return;
    yield { marker, start: p, end: p + 2 + len };
    p += 2 + len;
  }
}

/** Frame width/height from a JPEG's SOF header, without decoding. Walks the
 *  segment chain from `start` (which must sit on the SOI); null when no SOF
 *  precedes the scan data (malformed or truncated stream). */
export function jpegDimensions(
  buf: Uint8Array,
  start: number,
): { width: number; height: number } | null {
  for (const { marker, start: at, end } of jpegSegments(buf, start)) {
    if (!isSofMarker(marker)) continue;
    if (end - at < 9) return null; // length, precision, height, width
    const height = (buf[at + 5] << 8) | buf[at + 6];
    const width = (buf[at + 7] << 8) | buf[at + 8];
    return width > 0 && height > 0 ? { width, height } : null;
  }
  return null;
}

const EXIF_SIGNATURE = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00]; // "Exif\0\0"

function isExifSegment(buf: Uint8Array, { marker, start }: JpegSegment): boolean {
  return marker === 0xe1 && EXIF_SIGNATURE.every((b, i) => buf[start + 4 + i] === b);
}

/** The JPEG at [start, end) of `buf` as a decodable blob with its Exif segment
 *  left out. Chromium applies a JPEG's own EXIF Orientation on decode whatever
 *  `imageOrientation` asks for — the spec renamed "none" to "from-image", and
 *  the metadata-ignoring "none" sits behind a disabled Chromium feature flag —
 *  so a decode is only sensor-native when the bytes carry no tag. Every JPEG
 *  the import and Develop paths decode goes through here, which leaves the
 *  master EXIF as the one source of orientation. */
export function sensorNativeJpeg(
  buf: Uint8Array<ArrayBuffer>,
  start = 0,
  end = buf.length,
): Blob {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let kept = start;
  for (const segment of jpegSegments(buf, start)) {
    if (segment.end > end) break;
    if (!isExifSegment(buf, segment)) continue;
    parts.push(buf.subarray(kept, segment.start));
    kept = segment.end;
  }
  parts.push(buf.subarray(kept, end));
  return new Blob(parts, { type: "image/jpeg" });
}

/** `file` as the decoder should see it: a JPEG with its Exif segment left out
 *  (see sensorNativeJpeg), any other image as it is. */
export async function sensorNativeImage(file: File): Promise<Blob> {
  const head = new Uint8Array(await file.slice(0, 3).arrayBuffer());
  const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  return isJpeg ? sensorNativeJpeg(new Uint8Array(await file.arrayBuffer())) : file;
}

export interface DecodedRawPreview {
  /** The preview's bytes with any Exif segment left out (sensorNativeJpeg), so
   *  a later decode of it comes out sensor-native as well. */
  blob: Blob;
  /** Decoded sensor-native — orientation is the caller's job, from the master
   *  RAW's EXIF. May be decoded smaller than width×height when a targetLongEdge
   *  was given. */
  bitmap: ImageBitmap;
  /** True frame size from the SOF header (bitmap size when no header parsed). */
  width: number;
  height: number;
}

// Return the largest embedded JPEG that the browser can actually decode, WITH
// the bitmap that proved it. The largest segment is sometimes the lossless-
// compressed raw sensor data (SOF3), which browsers can't decode — so we test
// candidates and fall back to the next. Handing the winning bitmap out lets the
// import path decode each preview exactly once instead of once to test and
// again to use.
/** The long edge of the camera preview a decode of `buf` tries first (the largest
 *  complete JPEG in it), or 0 when none is complete or its frame size can't be
 *  read. A preview that runs past the end of `buf` doesn't count, so the import
 *  can tell whether the start of a RAW it has read already holds one. */
export function previewLongEdge(buf: Uint8Array): number {
  const [largest] = collectJpegs(buf);
  const dims = largest ? jpegDimensions(buf, largest.start) : null;
  return dims ? Math.max(dims.width, dims.height) : 0;
}

/** `bytes`: the file's, read already by the caller; only read here, never changed. */
export async function extractRawPreviewDecoded(
  file: File,
  opts?: { targetLongEdge?: number },
  bytes?: ArrayBuffer,
): Promise<DecodedRawPreview | null> {
  const u8 = new Uint8Array(bytes ?? (await file.arrayBuffer()));
  const target = opts?.targetLongEdge;

  for (const { start, end } of collectJpegs(u8)) {
    // Not every candidate is a decodable baseline JPEG: the next one may be.
    const decoded = await decodePreview(sensorNativeJpeg(u8, start, end), jpegDimensions(u8, start), target);
    if (decoded) return decoded;
  }
  const picture = await x3fPicture(u8);
  return picture && decodePreview(picture.blob, picture, target);
}

/** `blob` decoded, or null when it can't be. Downscaled as it decodes when its size
 *  is known and above the target: a 10 MP camera preview shrinks to grid size
 *  without ever materializing full-resolution pixels. */
async function decodePreview(
  blob: Blob,
  dims: { width: number; height: number } | null,
  target: number | undefined,
): Promise<DecodedRawPreview | null> {
  const long = dims ? Math.max(dims.width, dims.height) : 0;
  const resize =
    dims && target && long > target
      ? {
          resizeWidth: Math.round((dims.width * target) / long),
          resizeHeight: Math.round((dims.height * target) / long),
          resizeQuality: "medium" as const,
        }
      : undefined;
  try {
    const bitmap = await createImageBitmap(blob, { imageOrientation: "none", ...resize });
    return { blob, bitmap, width: dims?.width ?? bitmap.width, height: dims?.height ?? bitmap.height };
  } catch {
    return null;
  }
}

/** Blob-only variant for callers that decode later themselves (load-image). */
export async function extractRawPreview(file: File, bytes?: ArrayBuffer): Promise<Blob | null> {
  const decoded = await extractRawPreviewDecoded(file, undefined, bytes);
  if (!decoded) return null;
  decoded.bitmap.close();
  return decoded.blob;
}
