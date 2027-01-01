// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A TIFF page's samples as the file holds them, interleaved, for the pages UTIF
// can't give whole: integers of 9 to 16 bits and 16- or 32-bit floating point, each
// colour stored as a plane of its own, floating point stored through a predictor,
// and CMYK and Lab at 8 bits and more. UTIF unpacks the strips and tiles.

import "./utif-inflate";
import * as UTIF from "utif2";

export const tagValue = (ifd: UTIF.IFD, tag: string): number => Number((ifd[tag] as number[] | undefined)?.[0] ?? 0);

/** The page's size, from its tags: readable before decodeImage. */
export function ifdSize(ifd: UTIF.IFD): { width: number; height: number } {
  const width = tagValue(ifd, "t256") || Number(ifd.width ?? 0);
  const height = tagValue(ifd, "t257") || Number(ifd.height ?? 0);
  return width > 0 && height > 0 ? { width, height } : { width: 0, height: 0 };
}

export const PHOTOMETRIC = {
  whiteIsZero: 0,
  blackIsZero: 1,
  rgb: 2,
  palette: 3,
  separated: 5,
  ycbcr: 6,
  cieLab: 8,
  iccLab: 9,
} as const;

/** How many of a pixel's samples are its colour, by the photometrics read here. */
const COLOURS: Record<number, number | undefined> = {
  [PHOTOMETRIC.whiteIsZero]: 1,
  [PHOTOMETRIC.blackIsZero]: 1,
  [PHOTOMETRIC.rgb]: 3,
  [PHOTOMETRIC.separated]: 4,
  [PHOTOMETRIC.cieLab]: 3,
  [PHOTOMETRIC.iccLab]: 3,
};
/** Those toRGBA8 makes nothing of, or a rough guess at 8 bits. */
const NOT_RGB: ReadonlySet<number> = new Set([PHOTOMETRIC.separated, PHOTOMETRIC.cieLab, PHOTOMETRIC.iccLab]);

export const SAMPLE_FORMAT = { unsignedInteger: 1, signedInteger: 2, float: 3 } as const;
const SEPARATE_PLANES = 2;
const CMYK_INKS = 1;
const PREDICTOR = { none: 1, horizontal: 2, float: 3 } as const;
const COMPRESSION = { none: 1, jpeg: 7 } as const;
/** The compressions whose samples UTIF hands back whole: none, LZW, deflate
 *  (both numbers) and PackBits. */
const WHOLE_SAMPLES: ReadonlySet<number> = new Set([COMPRESSION.none, 5, 8, 32946, 32773]);

/** Whether samples of `depth` bits lie across the bytes of a row, end to end. */
const isPacked = (depth: number): boolean => depth > 8 && depth < 16;

/** How a page lays its samples out. */
export interface SampleLayout {
  width: number;
  height: number;
  channels: number;
  /** How many of the channels are the colour; the others are alpha, masks and such. */
  colours: number;
  /** Bits a sample takes in the file. */
  depth: number;
  /** Bytes it takes once read: one of 9 to 15 bits comes on the scale of 16. */
  bytesEach: 1 | 2 | 4;
  float: boolean;
  littleEndian: boolean;
  predictor: number;
  compression: number;
  tiled: boolean;
  /** Each channel is stored apart from the others. */
  planar: boolean;
}

export const photometricOf = (page: UTIF.IFD): number => (page["t262"] ? tagValue(page, "t262") : PHOTOMETRIC.rgb);
export const coloursOf = (photometric: number): number => COLOURS[photometric] ?? 1;
export const formatOf = (page: UTIF.IFD): number => tagValue(page, "t339") || SAMPLE_FORMAT.unsignedInteger;

/** The page's layout, or null for one toRGBA8 reads as well as can be: 8 bits
 *  of grey or RGB, or a kind that isn't read here. */
export function sampleLayout(buffer: ArrayBuffer, page: UTIF.IFD): SampleLayout | null {
  const { width, height } = ifdSize(page);
  const photometric = photometricOf(page);
  const colours = COLOURS[photometric];
  const bits = (page["t258"] as number[] | undefined) ?? [];
  const channels = tagValue(page, "t277") || 1;
  const format = formatOf(page);
  const float = format === SAMPLE_FORMAT.float;
  const depth = bits[0];
  const compression = tagValue(page, "t259") || COMPRESSION.none;
  const planar = channels > 1 && tagValue(page, "t284") === SEPARATE_PLANES;
  const lab = photometric === PHOTOMETRIC.cieLab || photometric === PHOTOMETRIC.iccLab;
  const eightBits = depth === 8 && (planar || NOT_RGB.has(photometric));
  const predictor = tagValue(page, "t317") || PREDICTOR.none;
  // No writer puts packed samples through a predictor, nor has Lab of such depths.
  const packed = isPacked(depth) && predictor === PREDICTOR.none && !lab;
  if (
    width === 0 ||
    colours === undefined ||
    channels < colours ||
    !bits.every((b) => b === depth) ||
    !(float ? depth === 16 || depth === 32 : depth === 16 || eightBits || packed) ||
    // Some writers call Lab's two signed channels, or all three, signed.
    !(float || format === SAMPLE_FORMAT.unsignedInteger || (lab && format === SAMPLE_FORMAT.signedInteger)) ||
    (photometric === PHOTOMETRIC.separated && (tagValue(page, "t332") || CMYK_INKS) !== CMYK_INKS)
  ) {
    return null;
  }
  const jpeg = compression === COMPRESSION.jpeg && depth === 8 && channels === colours && !planar;
  if (!WHOLE_SAMPLES.has(compression) && !jpeg) return null;
  return {
    width,
    height,
    channels,
    colours,
    depth,
    bytesEach: depth === 32 ? 4 : depth > 8 ? 2 : 1,
    float,
    littleEndian: new DataView(buffer).getUint8(0) === 0x49,
    predictor,
    compression,
    tiled: page["t322"] !== undefined,
    planar,
  };
}

function swapBytes(bytes: Uint8Array, bytesEach: 1 | 2 | 4): void {
  if (bytesEach === 1) return;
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
function storedBytes(buffer: ArrayBuffer, page: UTIF.IFD, layout: SampleLayout, rowBytes: number): Uint8Array | null {
  const { height, bytesEach, tiled, compression } = layout;
  const offsets = page["t273"] as number[] | undefined;
  if (tiled || !offsets || compression !== COMPRESSION.none) return null;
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

/** Undo floating-point samples' predictor in place, leaving them little-endian;
 *  `stride` samples to a pixel. The floating-point one keeps a row's bytes apart
 *  by their weight, the heaviest first; the horizontal one adds samples as integers. */
function undoPredictor(bytes: Uint8Array, stride: number, layout: SampleLayout, rowBytes: number): void {
  const { bytesEach, predictor, littleEndian } = layout;
  const perRow = rowBytes / bytesEach;
  if (predictor === PREDICTOR.horizontal) {
    if (!littleEndian) swapBytes(bytes, bytesEach);
    const samples =
      bytesEach === 4
        ? new Uint32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength >> 2)
        : new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength >> 1);
    for (let row = 0; row < samples.length; row += perRow) {
      for (let i = row + stride; i < row + perRow; i++) samples[i] += samples[i - stride];
    }
    return;
  }
  const apart = new Uint8Array(rowBytes);
  for (let row = 0; row < bytes.length; row += rowBytes) {
    for (let i = row + stride; i < row + rowBytes; i++) bytes[i] += bytes[i - stride];
    apart.set(bytes.subarray(row, row + rowBytes));
    for (let i = 0; i < perRow; i++) {
      for (let b = 0; b < bytesEach; b++) bytes[row + i * bytesEach + b] = apart[(bytesEach - 1 - b) * perRow + i];
    }
  }
}

type Samples = Uint8Array | Uint16Array | Uint32Array;

const samplesIn = (bytes: Uint8Array, bytesEach: 1 | 2 | 4, count: number): Samples => {
  if (bytesEach === 4) return new Uint32Array(bytes.buffer, bytes.byteOffset, count);
  if (bytesEach === 2) return new Uint16Array(bytes.buffer, bytes.byteOffset, count);
  return new Uint8Array(bytes.buffer, bytes.byteOffset, count);
};

/** Rows of `perRow` packed samples, the highest bit first and each row begun on a
 *  byte, on the scale of 16 bits. */
function unpack(bytes: Uint8Array, depth: number, perRow: number, rows: number): Uint16Array {
  const out = new Uint16Array(perRow * rows);
  const rowBytes = Math.ceil((perRow * depth) / 8);
  const top = 2 ** depth - 1;
  for (let row = 0, o = 0; row < rows; row++) {
    let at = row * rowBytes;
    let held = 0;
    let bits = 0;
    for (let i = 0; i < perRow; i++) {
      while (bits < depth) {
        held = ((held << 8) | bytes[at++]) & 0xffffff;
        bits += 8;
      }
      bits -= depth;
      out[o++] = Math.round((((held >> bits) & top) * 0xffff) / top);
    }
  }
  return out;
}

interface JpegDecoder {
  width: number;
  height: number;
  parse(bytes: Uint8Array): void;
  getData(options: { width: number; height: number; forceRGB: boolean; isSourcePDF: boolean }): Uint8Array;
}

const START_OF_IMAGE = [0xff, 0xd8];
const END_OF_IMAGE = [0xff, 0xd9];
/** Adobe's marker, saying that the channels are stored as they are: the decoder
 *  takes any three that don't say so for YCbCr. */
const NO_TRANSFORM = [0xff, 0xee, 0, 14, 0x41, 0x64, 0x6f, 0x62, 0x65, 0, 100, 0, 0, 0, 0, 0];

/** A JPEG strip's or tile's inks or Lab, which UTIF would turn into RGB. The tables its
 *  page's strips share go ahead of it, each a JPEG file cut open where they meet. */
function jpegSamples(jpeg: Uint8Array, tables: ArrayLike<number> | undefined, channels: number): Uint8Array {
  const { JpegDecoder } = UTIF as unknown as { JpegDecoder: new () => JpegDecoder };
  const decoder = new JpegDecoder();
  const shared = Uint8Array.from(tables ?? []);
  const cut = shared.length >= 4 && shared.at(-2) === END_OF_IMAGE[0] && shared.at(-1) === END_OF_IMAGE[1] ? -2 : undefined;
  const ahead = [...(channels === 3 ? NO_TRANSFORM : []), ...shared.subarray(2, cut)];
  decoder.parse(ahead.length ? Uint8Array.from([...START_OF_IMAGE, ...ahead, ...jpeg.subarray(2)]) : jpeg);
  const { width, height } = decoder;
  // As a PDF's: the inks as they are, not inverted as a JPEG file has them.
  return decoder.getData({ width, height, forceRGB: false, isSourcePDF: true });
}

/** The page's samples put together from its strips or tiles one by one, each
 *  perhaps of a single channel; null when some of them aren't there. */
function gatherSamples(buffer: ArrayBuffer, page: UTIF.IFD, layout: SampleLayout): Samples | null {
  const { width, height, channels, bytesEach, float, littleEndian, tiled, planar, compression, depth } = layout;
  const partWidth = tiled ? tagValue(page, "t322") : width;
  const partHeight = tiled ? tagValue(page, "t323") : Math.min(tagValue(page, "t278") || height, height);
  const offsets = (page[tiled ? "t324" : "t273"] ?? page["t273"]) as number[] | undefined;
  const lengths = (page[tiled ? "t325" : "t279"] ?? page["t279"]) as number[] | undefined;
  if (!offsets || partWidth < 1 || partHeight < 1) return null;
  const across = Math.ceil(width / partWidth);
  const down = Math.ceil(height / partHeight);
  const planes = planar ? channels : 1;
  const each = planar ? 1 : channels;
  if (offsets.length < across * down * planes) return null;

  const predicted = layout.predictor !== PREDICTOR.none;
  const undo = float && predicted;
  const packed = isPacked(depth);
  const rowBytes = packed ? Math.ceil((partWidth * each * depth) / 8) : partWidth * each * bytesEach;
  const out = samplesIn(new Uint8Array(width * height * channels * bytesEach), bytesEach, width * height * channels);
  for (let part = 0; part < across * down * planes; part++) {
    const inPlane = part % (across * down);
    const plane = Math.floor(part / (across * down));
    const left = (inPlane % across) * partWidth;
    const top = Math.floor(inPlane / across) * partHeight;
    const rows = tiled ? partHeight : Math.min(partHeight, height - top);
    const length = lengths?.[part] ?? rowBytes * rows;
    // A part left out of the file is empty.
    if (length === 0) continue;
    let bytes: Uint8Array;
    if (compression === COMPRESSION.jpeg) {
      bytes = jpegSamples(new Uint8Array(buffer, offsets[part], length), page["t347"] as number[] | undefined, channels);
    } else {
      // The part as a page of its own, which UTIF turns little-endian at 16 bits;
      // packed samples as the bytes they lie in.
      const alone = {
        t256: [packed ? rowBytes : partWidth],
        t257: [rows],
        t258: [packed ? 8 : bytesEach * 8],
        t259: [compression],
        t262: [PHOTOMETRIC.blackIsZero],
        ...(page["t266"] ? { t266: page["t266"] } : {}),
        t273: [offsets[part]],
        t277: [packed ? 1 : each],
        t278: [rows],
        t279: [length],
        // UTIF would take a floating-point predictor for one on integers.
        t317: [undo ? PREDICTOR.none : layout.predictor],
      } as unknown as UTIF.IFD;
      UTIF.decodeImage(buffer, alone);
      bytes = alone.data;
      if (undo) {
        if (bytesEach === 2 && !littleEndian) swapBytes(bytes, bytesEach);
        undoPredictor(bytes, each, layout, rowBytes);
      } else if (bytesEach === 4 && !littleEndian) swapBytes(bytes, bytesEach);
    }
    if (bytes.byteLength < rowBytes * rows) return null;
    const samples = packed ? unpack(bytes, depth, partWidth * each, rows) : samplesIn(bytes, bytesEach, partWidth * each * rows);
    const w = Math.min(partWidth, width - left) * each;
    const step = channels / each;
    for (let y = 0; y < Math.min(rows, height - top); y++) {
      const from = y * partWidth * each;
      const to = ((top + y) * width + left) * channels + plane;
      if (step === 1) out.set(samples.subarray(from, from + w), to);
      else for (let i = 0; i < w; i++) out[to + i * step] = samples[from + i];
    }
  }
  return out;
}

/** The page's samples, interleaved, floating-point ones as the bits that hold
 *  them; null when they don't fill it. */
export function readSamples(buffer: ArrayBuffer, page: UTIF.IFD, layout: SampleLayout): Samples | null {
  const { width, height, channels, bytesEach, float, littleEndian, predictor, planar, compression, depth } = layout;
  if (planar || isPacked(depth) || compression === COMPRESSION.jpeg || (float && predictor !== PREDICTOR.none)) {
    return gatherSamples(buffer, page, layout);
  }
  let bytes = predictor === PREDICTOR.none ? storedBytes(buffer, page, layout, width * channels * bytesEach) : null;
  if (bytes) {
    if (!littleEndian && bytesEach > 1) {
      if (bytes.buffer === buffer) bytes = bytes.slice();
      swapBytes(bytes, bytesEach);
    }
  } else {
    UTIF.decodeImage(buffer, page);
    bytes = page.data;
    // It turns 16-bit samples little-endian itself.
    if (bytesEach === 4 && !littleEndian) swapBytes(bytes, bytesEach);
  }
  const count = width * height * channels;
  return bytes.byteLength < count * bytesEach ? null : samplesIn(bytes, bytesEach, count);
}
