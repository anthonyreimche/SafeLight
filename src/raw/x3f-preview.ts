// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The camera's preview in an X3F that keeps it as pixels rather than as a JPEG:
// the Sigma SD9's as they are, the SD10's with each colour's step from the pixel
// before it Huffman-coded.

import { X3F_IMAGE_HEADER, X3F_PREVIEW, isX3f, x3fSections } from "./camera-records";

const FORMAT = { plain: 3, huffman: 11 } as const;
const CHANNELS = 3;
/** One Huffman code for each step a byte can take. */
const CODES = 256;
const LONGEST_CODE = 27;
/** Larger than any of these previews by far. */
const MAX_PIXELS = 1 << 24;

interface Picture {
  width: number;
  height: number;
  /** Red, green and blue bytes, rows top-down. */
  rgb: Uint8Array;
}

function plainPixels(data: DataView, width: number, height: number, rowBytes: number): Uint8Array {
  const rgb = new Uint8Array(width * height * CHANNELS);
  for (let y = 0; y < height; y++) {
    rgb.set(new Uint8Array(data.buffer, data.byteOffset + y * rowBytes, width * CHANNELS), y * width * CHANNELS);
  }
  return rgb;
}

/** The code table first, each entry a code's length in its top five bits; then the
 *  rows, each beginning on a byte; then where each row starts. */
function huffmanPixels(data: DataView, width: number, height: number): Uint8Array {
  const steps = new Map<number, number>();
  const codeKey = (length: number, code: number) => length * 2 ** LONGEST_CODE + code;
  for (let step = 0; step < CODES; step++) {
    const entry = data.getUint32(step * 4, true);
    if (entry >>> LONGEST_CODE) steps.set(codeKey(entry >>> LONGEST_CODE, entry & (2 ** LONGEST_CODE - 1)), step);
  }
  const rows = CODES * 4;
  const starts = data.byteLength - height * 4;
  const rgb = new Uint8Array(width * height * CHANNELS);
  for (let y = 0, o = 0; y < height; y++) {
    let bit = (rows + data.getUint32(starts + y * 4, true)) * 8;
    const pixel = [0, 0, 0];
    for (let i = 0; i < width * CHANNELS; i++) {
      let step: number | undefined;
      for (let length = 1, code = 0; step === undefined; length++) {
        if (length > LONGEST_CODE) throw new Error("not one of the codes");
        code = (code << 1) | ((data.getUint8(bit >> 3) >> (7 - (bit & 7))) & 1);
        bit++;
        step = steps.get(codeKey(length, code));
      }
      const c = i % CHANNELS;
      pixel[c] = (pixel[c] + step) & 255;
      rgb[o++] = pixel[c];
    }
  }
  return rgb;
}

const BMP_HEADER = 54;

/** The picture as a BMP, which holds it exactly and the browser reads. */
function bmpOf({ width, height, rgb }: Picture): Blob {
  const rowBytes = Math.ceil((width * CHANNELS) / 4) * 4;
  const bytes = new Uint8Array(BMP_HEADER + rowBytes * height);
  const view = new DataView(bytes.buffer);
  bytes.set([0x42, 0x4d]);
  view.setUint32(2, bytes.length, true);
  view.setUint32(10, BMP_HEADER, true);
  view.setUint32(14, BMP_HEADER - 14, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true);
  view.setUint16(26, 1, true);
  view.setUint16(28, CHANNELS * 8, true);
  for (let y = 0, i = 0; y < height; y++) {
    // Its rows go bottom-up, its colours blue first.
    let o = BMP_HEADER + (height - 1 - y) * rowBytes;
    for (let x = 0; x < width; x++, i += CHANNELS) {
      bytes[o++] = rgb[i + 2];
      bytes[o++] = rgb[i + 1];
      bytes[o++] = rgb[i];
    }
  }
  return new Blob([bytes], { type: "image/bmp" });
}

/** The largest preview `file`, an X3F, keeps as pixels; null for any other file,
 *  for one that keeps none, and for one whose structure can't be followed. */
export async function x3fPicture(file: Uint8Array<ArrayBuffer>): Promise<{ blob: Blob; width: number; height: number } | null> {
  if (!isX3f(file)) return null;
  const parts = {
    size: file.length,
    slice: (start: number, end: number) => ({ arrayBuffer: async () => file.slice(start, end).buffer }),
  };
  try {
    let best: { format: number; width: number; height: number; rowBytes: number; data: DataView } | null = null;
    for (const { type, at, length } of await x3fSections(parts)) {
      if (type !== "IMA2" && type !== "IMAG") continue;
      const header = new DataView(file.buffer, file.byteOffset + at, X3F_IMAGE_HEADER);
      const [kind, format, width, height, rowBytes] = [8, 12, 16, 20, 24].map((field) => header.getUint32(field, true));
      if (kind !== X3F_PREVIEW || (format !== FORMAT.plain && format !== FORMAT.huffman)) continue;
      const pixels = width * height;
      if (pixels === 0 || pixels > MAX_PIXELS || pixels <= (best ? best.width * best.height : 0)) continue;
      const data = new DataView(file.buffer, file.byteOffset + at + X3F_IMAGE_HEADER, length - X3F_IMAGE_HEADER);
      best = { format, width, height, rowBytes, data };
    }
    if (!best) return null;
    const { format, width, height, rowBytes, data } = best;
    const rgb = format === FORMAT.plain ? plainPixels(data, width, height, rowBytes) : huffmanPixels(data, width, height);
    return { blob: bmpOf({ width, height, rgb }), width, height };
  } catch {
    return null;
  }
}
