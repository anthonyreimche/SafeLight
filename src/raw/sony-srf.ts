// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The white balance a Sony DSC-F828 took a photo at. Its sensor sees four colours,
// red, green, blue and emerald, and its SRF files give the balance for three.
// LibRaw takes no balance from the file for that reason and has the scene average
// to grey instead, which turns a warm one blue (#581). The file's red, on the
// other hand, is on the footing of LibRaw's matrix for the camera: on a sheet of
// paper under warm light it comes within a tenth of the camera's own preview. So
// it says which light the camera saw, and the matrix what the four colours are
// worth in that light.

import { blackbodyLinear } from "@/rendering/blackbody";
import { TIFF_TAG, TiffReader } from "./tiff";

const MODEL = "DSC-F828";
const EXIF_IFD = 0x8769;
const MAKER_NOTE = 0x927c;
/** Where in the file the way to the key of its private directories starts. */
const KEY_TABLE_AT = 0x310c0;
/** The tag of the second directory's key, in the first. */
const SECOND_KEY = 0;
const AS_SHOT = { red: 0xd0, green: 0xd1 } as const;
const ENTRY_BYTES = 12;
const SHORT = 3;

/** LibRaw's XYZ (D65) to the camera's red, green, blue and emerald, after linear
 *  sRGB to XYZ: each colour's response to linear sRGB. */
const CAMERA_FROM_SRGB = (() => {
  const fromXyz = [
    [0.7924, -0.191, -0.0777],
    [-0.8226, 1.5459, 0.2998],
    [-0.1517, 0.2199, 0.6818],
    [-0.7242, 1.1401, 0.3481],
  ];
  const xyzFromSrgb = [
    [0.4124564, 0.3575761, 0.1804375],
    [0.2126729, 0.7151522, 0.072175],
    [0.0193339, 0.119192, 0.9503041],
  ];
  return fromXyz.map((row) => [0, 1, 2].map((c) => row.reduce((sum, v, i) => sum + v * xyzFromSrgb[i][c], 0)));
})();

/** Gains for red, green, blue and the second green or, here, emerald. */
export type FourGains = [number, number, number, number];

/** What makes the light of a black body at `kelvin` neutral, green at 1. */
function gainsAt(kelvin: number): FourGains {
  const light = blackbodyLinear(kelvin);
  const [red, green, blue, emerald] = CAMERA_FROM_SRGB.map((row) => row.reduce((sum, v, i) => sum + v * light[i], 0));
  return [green / red, 1, green / blue, green / emerald];
}

const WARMEST_K = 2000;
const COOLEST_K = 12000;

/** The gains in the light whose red gain is `red`: it grows as the light cools. */
export function gainsForRed(red: number): FourGains {
  let [warm, cool] = [WARMEST_K, COOLEST_K];
  for (let i = 0; i < 24; i++) {
    const middle = (warm + cool) / 2;
    if (gainsAt(middle)[0] < red) warm = middle;
    else cool = middle;
  }
  return gainsAt(warm);
}

/** Sony's cipher over `words` big-endian words from `at` on; run again, it undoes itself. */
export function cipherSrf(view: DataView, at: number, words: number, key: number): void {
  const pad = new Uint32Array(128);
  for (let i = 0; i < 4; i++) pad[i] = key = Math.imul(key, 48828125) + 1;
  pad[3] = (pad[3] << 1) | ((pad[0] ^ pad[2]) >>> 31);
  for (let i = 4; i < 127; i++) {
    pad[i] = ((pad[i - 4] ^ pad[i - 2]) << 1) | ((pad[i - 3] ^ pad[i - 1]) >>> 31);
  }
  for (let i = 0, p = 127; i < words; i++, p++) {
    pad[p & 127] = pad[(p + 1) & 127] ^ pad[(p + 65) & 127];
    view.setUint32(at + i * 4, view.getUint32(at + i * 4) ^ pad[p & 127]);
  }
}

/** A directory's short and long values by tag, as far as they lie in it, and
 *  where the file says the next directory is. */
function directoryAt(view: DataView, at: number): { values: Map<number, number>; next: number } {
  const count = view.getUint16(at, true);
  const values = new Map<number, number>();
  for (let i = 0; i < count; i++) {
    const entry = at + 2 + i * ENTRY_BYTES;
    const short = view.getUint16(entry + 2, true) === SHORT;
    values.set(view.getUint16(entry, true), short ? view.getUint16(entry + 8, true) : view.getUint32(entry + 8, true));
  }
  return { values, next: view.getUint32(at + 2 + count * ENTRY_BYTES, true) };
}

/** The camera's as-shot red gain, green at 1, from its maker note: three
 *  directories, the second ciphered and the third within it once more. */
function asShotRed(buffer: ArrayBuffer): number | null {
  const reader = new TiffReader(buffer);
  const [main] = reader.ifds;
  if (!reader.le || reader.ascii(main?.get(TIFF_TAG.Model)) !== MODEL) return null;
  const file = new DataView(buffer);
  const exif = directoryAt(file, reader.first(main.get(EXIF_IFD)) ?? buffer.byteLength);
  const start = exif.values.get(MAKER_NOTE);
  if (start === undefined || start >= KEY_TABLE_AT) return null;

  const length = KEY_TABLE_AT - start;
  const key = file.getUint32(KEY_TABLE_AT + file.getUint8(KEY_TABLE_AT) * 4);
  const note = new DataView(buffer.slice(start, KEY_TABLE_AT));
  const first = directoryAt(note, 0).next - start;
  cipherSrf(note, first, (length - first) >> 2, key);
  const { values, next } = directoryAt(note, first);
  const second = next - start;
  cipherSrf(note, second, (length - second) >> 2, values.get(SECOND_KEY) ?? 0);
  const balance = directoryAt(note, second).values;
  const red = (balance.get(AS_SHOT.red) ?? 0) / (balance.get(AS_SHOT.green) ?? 0);
  return red > 0 && Number.isFinite(red) ? red : null;
}

/** The gains the photo in an F828's SRF was taken at; null for any other file,
 *  and for one whose maker note can't be followed. */
export function srfGains(buffer: ArrayBuffer): FourGains | null {
  try {
    const red = asShotRed(buffer);
    return red === null ? null : gainsForRed(red);
  } catch {
    return null;
  }
}
