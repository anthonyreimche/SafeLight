// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// How a decoded file's RGB codes become linear Rec.709 (D65): a decode curve
// a channel, then a matrix from the file's primaries. The file describes its
// colour by code points (an NCLX colr box, ITU-T H.273) or by an ICC
// matrix/TRC profile, whose D50 colorants are adapted to D65 by Bradford, or by
// the lookup tables of one that has no matrix (icc-lut.ts), as scanners write.
// Codes it doesn't describe, or describes as PQ or HLG, read as sRGB.

import type { Xyz } from "./color-space";
import { plausiblePrimaries, readCurve, readTagTable, readXyz } from "./display-profile";
import { readInkTransform, readLutTransform, type InkTransform } from "./icc-lut";

export type DecodeCurve = (encoded: number) => number;

export interface InputColour {
  /** Encoded [0, 1] to linear: red, green, blue. */
  curves: readonly [DecodeCurve, DecodeCurve, DecodeCurve];
  /** For a profile made of lookup tables: what the curves give, as RGB triples,
   *  to the linear colour `toRec709` takes, in place. */
  grid?: (rgb: Float64Array) => void;
  /** Linear source RGB to linear Rec.709 (D65), row-major. */
  toRec709: readonly number[];
  /** PQ or HLG codes, read as sRGB: the photo shows without its HDR. */
  hdr: boolean;
}

const SLOPE_STEP = 1 / 256;

/** `curve` for values floating-point samples can hold outside [0, 1]: mirrored
 *  below black, and past white as the curve itself goes on, or along the line
 *  it arrives on where it stops there, as one held in a table does. */
export function unboundedCurve(curve: DecodeCurve): DecodeCurve {
  const white = curve(1);
  const slope = (white - curve(1 - SLOPE_STEP)) / SLOPE_STEP;
  const goesOn = curve(2) > white;
  const above: DecodeCurve = (v) => (v <= 1 || goesOn ? curve(v) : white + (v - 1) * slope);
  return (v) => (v < 0 ? -above(-v) : above(v));
}

export interface NclxCodes {
  primaries: number;
  transfer: number;
}

type Mat3 = number[];
type Xy = readonly [number, number];

const D65: Xy = [0.3127, 0.329];
// The ICC profile connection space's illuminant, as the header states it.
const D50_XYZ: Xyz = [0.9642, 1, 0.8249];

const PRIMARIES: Record<number, readonly [Xy, Xy, Xy]> = {
  1: [[0.64, 0.33], [0.3, 0.6], [0.15, 0.06]],
  5: [[0.64, 0.33], [0.29, 0.6], [0.15, 0.06]],
  6: [[0.63, 0.34], [0.31, 0.595], [0.155, 0.07]],
  7: [[0.63, 0.34], [0.31, 0.595], [0.155, 0.07]],
  9: [[0.708, 0.292], [0.17, 0.797], [0.131, 0.046]],
  12: [[0.68, 0.32], [0.265, 0.69], [0.15, 0.06]],
};

const srgb: DecodeCurve = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const bt709: DecodeCurve = (v) => (v < 0.081 ? v / 4.5 : Math.pow((v + 0.099) / 1.099, 1 / 0.45));
const gamma = (g: number): DecodeCurve => (v) => Math.pow(v, g);
const linear: DecodeCurve = (v) => v;

const TRANSFERS: Record<number, DecodeCurve> = {
  1: bt709,
  4: gamma(2.2),
  5: gamma(2.8),
  6: bt709,
  8: linear,
  13: srgb,
  14: bt709,
  15: bt709,
};

const PQ = 16;
const HLG = 18;

function multiply(a: Mat3, b: Mat3): Mat3 {
  const out: Mat3 = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      out.push(a[row * 3] * b[col] + a[row * 3 + 1] * b[3 + col] + a[row * 3 + 2] * b[6 + col]);
    }
  }
  return out;
}

function invert(m: Mat3): Mat3 | null {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = f * g - d * i;
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (!(Math.abs(det) > 1e-9)) return null;
  return [
    A / det, (c * h - b * i) / det, (b * f - c * e) / det,
    B / det, (a * i - c * g) / det, (c * d - a * f) / det,
    C / det, (b * g - a * h) / det, (a * e - b * d) / det,
  ];
}

const xyz = ([x, y]: Xy): Xyz => [x / y, 1, (1 - x - y) / y];

const columns = (r: Xyz, g: Xyz, b: Xyz): Mat3 => [r[0], g[0], b[0], r[1], g[1], b[1], r[2], g[2], b[2]];

/** Linear RGB to XYZ for primaries `p` with white D65. */
function rgbToXyz(p: readonly [Xy, Xy, Xy]): Mat3 {
  const m = columns(xyz(p[0]), xyz(p[1]), xyz(p[2]));
  const [X, Y, Z] = xyz(D65);
  const inv = invert(m) ?? [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const s = [inv[0] * X + inv[1] * Y + inv[2] * Z, inv[3] * X + inv[4] * Y + inv[5] * Z, inv[6] * X + inv[7] * Y + inv[8] * Z];
  return m.map((v, i) => v * s[i % 3]);
}

const XYZ_TO_REC709 = invert(rgbToXyz(PRIMARIES[1])) ?? [1, 0, 0, 0, 1, 0, 0, 0, 1];
const IDENTITY: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

const BRADFORD: Mat3 = [0.8951, 0.2664, -0.1614, -0.7502, 1.7135, 0.0367, 0.0389, -0.0685, 1.0296];

function bradford(from: Xyz, to: Xyz): Mat3 {
  const cone = (w: Xyz) => [0, 1, 2].map((r) => BRADFORD[r * 3] * w[0] + BRADFORD[r * 3 + 1] * w[1] + BRADFORD[r * 3 + 2] * w[2]);
  const a = cone(from);
  const b = cone(to);
  const scale = [b[0] / a[0], 0, 0, 0, b[1] / a[1], 0, 0, 0, b[2] / a[2]];
  return multiply(invert(BRADFORD) ?? IDENTITY, multiply(scale, BRADFORD));
}

const D50_TO_D65 = bradford(D50_XYZ, xyz(D65));
/** XYZ under D50, a profile's connection space, to linear Rec.709. */
export const PCS_TO_REC709: readonly number[] = multiply(XYZ_TO_REC709, D50_TO_D65);

export const SRGB_INPUT: InputColour = { curves: [srgb, srgb, srgb], toRec709: IDENTITY, hdr: false };

/** The colour an NCLX box describes. */
export function nclxInputColour({ primaries, transfer }: NclxCodes): InputColour {
  const p = PRIMARIES[primaries];
  const toRec709 = !p || primaries === 1 ? IDENTITY : multiply(XYZ_TO_REC709, rgbToXyz(p));
  const curve = TRANSFERS[transfer] ?? srgb;
  return { curves: [curve, curve, curve], toRec709, hdr: transfer === PQ || transfer === HLG };
}

const fourcc = (bytes: Uint8Array, at: number): string =>
  String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);

/** The tags of the ICC profile `bytes` for images in `space` ("RGB ", "GRAY"),
 *  or null when it isn't one. */
function profileTags(bytes: Uint8Array, space: string) {
  if (bytes.length < 132) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const size = view.getUint32(0);
  if (fourcc(bytes, 36) !== "acsp" || fourcc(bytes, 16) !== space || size < 132 || size > bytes.length) return null;
  const tags = readTagTable(bytes, view, size);
  return tags && { view, tags };
}

interface MatrixColour extends InputColour {
  /** The red, green and blue primaries in XYZ, as the profile gives them. */
  colorants: readonly [Xyz, Xyz, Xyz];
}

function matrixColour(bytes: Uint8Array): MatrixColour | null {
  try {
    const profile = profileTags(bytes, "RGB ");
    if (!profile) return null;
    const { view, tags } = profile;
    const colorants: Xyz[] = [];
    const curves: DecodeCurve[] = [];
    for (const channel of ["r", "g", "b"]) {
      const colorantTag = tags.get(`${channel}XYZ`);
      const curveTag = tags.get(`${channel}TRC`);
      if (!colorantTag || !curveTag) return null;
      const colorant = readXyz(bytes, view, colorantTag);
      const curve = readCurve(bytes, view, curveTag);
      if (!colorant || typeof curve === "string") return null;
      colorants.push(colorant);
      curves.push(curve);
    }
    const [r, g, b] = colorants;
    const toXyz = columns(r, g, b);
    if (!invert(toXyz)) return null;
    const toRec709 = multiply(XYZ_TO_REC709, multiply(D50_TO_D65, toXyz));
    if (!toRec709.every(Number.isFinite)) return null;
    return { curves: [curves[0], curves[1], curves[2]], toRec709, hdr: false, colorants: [r, g, b] };
  } catch {
    return null;
  }
}

/** The colour an ICC matrix/TRC profile describes, or null when `bytes`
 *  isn't one. */
export function iccInputColour(bytes: Uint8Array): InputColour | null {
  const colour = matrixColour(bytes);
  return colour && { curves: colour.curves, toRec709: colour.toRec709, hdr: colour.hdr };
}

/** The colour a greyscale ICC profile describes: its one curve for all three
 *  channels. */
function greyColour(bytes: Uint8Array): InputColour | null {
  try {
    const profile = profileTags(bytes, "GRAY");
    const tag = profile?.tags.get("kTRC");
    const curve = profile && tag ? readCurve(bytes, profile.view, tag) : null;
    return typeof curve === "function" ? { curves: [curve, curve, curve], toRec709: IDENTITY, hdr: false } : null;
  } catch {
    return null;
  }
}

/** The colour an RGB profile's lookup tables describe: the colorimetric ones
 *  where it has them, as its matrix would be, else the perceptual ones, which a
 *  scanner's profile carries alone. */
function lutColour(bytes: Uint8Array): InputColour | null {
  try {
    const profile = profileTags(bytes, "RGB ");
    const tag = profile?.tags.get("A2B1") ?? profile?.tags.get("A2B0");
    const lut = profile && tag ? readLutTransform(bytes, profile.view, tag, fourcc(bytes, 20)) : null;
    if (!lut) return null;
    const ends = Float64Array.from([0, 0, 0, 1, 1, 1], (v, i) => lut.curves[i % 3](v));
    lut.toXyz(ends);
    // A scanner's white can fall well short of the paper's.
    const sound = ends.every(Number.isFinite) && ends[1] < 0.25 && ends[4] > 0.5 && ends[4] < 1.25;
    return sound ? { curves: lut.curves, grid: lut.toXyz, toRec709: PCS_TO_REC709, hdr: false } : null;
  } catch {
    return null;
  }
}

/** What the lookup tables of the CMYK profile inside a TIFF make of its inks, or
 *  null for bytes that aren't such a profile, or a damaged one: the colorimetric
 *  ones, as lutColour takes them. */
export function embeddedInkColour(bytes: Uint8Array): InkTransform | null {
  try {
    const profile = profileTags(bytes, "CMYK");
    const tag = profile?.tags.get("A2B1") ?? profile?.tags.get("A2B0");
    const ink = profile && tag ? readInkTransform(bytes, profile.view, tag, fourcc(bytes, 20)) : null;
    if (!ink) return null;
    const ends = new Float64Array(6);
    ink.toXyz(Float64Array.from([0, 0, 0, 0, 1, 1, 1, 1], (v, i) => ink.curves[i % 4](v)), ends);
    const [, paper, , , black] = ends;
    return ends.every(Number.isFinite) && paper > 0.5 && paper < 1.25 && black < 0.25 ? ink : null;
  } catch {
    return null;
  }
}

/** Whether a curve takes black to near black and white to near white: a damaged
 *  profile's can send a whole photo to one value. */
const spansBlackToWhite = (curve: DecodeCurve): boolean => curve(0) < 0.25 && curve(1) > 0.75 && curve(1) < 1.25;

/** The colour the ICC profile inside a TIFF or PNG describes, or null when it
 *  can't be converted from here: a damaged one, one for CMYK or Lab, or one whose
 *  primaries aren't a red, green and blue. */
export function embeddedInputColour(bytes: Uint8Array): InputColour | null {
  const matrix = matrixColour(bytes);
  if (matrix && !plausiblePrimaries(...matrix.colorants)) return null;
  const colour = matrix ? { curves: matrix.curves, toRec709: matrix.toRec709, hdr: false } : greyColour(bytes);
  return colour?.curves.every(spansBlackToWhite) ? colour : lutColour(bytes);
}

// Within these a profile gives every 8-bit code to a fraction of a step of what
// sRGB gives.
const MATRIX_TOLERANCE = 2e-3;
const CURVE_TOLERANCE = 1e-3;

/** Whether `colour` is sRGB in all but its rounding. */
export function readsAsSrgb(colour: InputColour): boolean {
  if (colour.grid) return false;
  if (colour.toRec709.some((v, i) => Math.abs(v - IDENTITY[i]) > MATRIX_TOLERANCE)) return false;
  for (let code = 0; code <= 255; code++) {
    const v = code / 255;
    if (colour.curves.some((curve) => !(Math.abs(curve(v) - srgb(v)) <= CURVE_TOLERANCE))) return false;
  }
  return true;
}

/** A HEIF's colour: its ICC profile when readable, else its NCLX codes, else
 *  sRGB. PQ or HLG codes in the NCLX are flagged whichever describes the colour. */
export function heifInputColour(colour: { nclx: NclxCodes | null; icc: Uint8Array | null }): InputColour {
  const fromNclx = colour.nclx ? nclxInputColour(colour.nclx) : SRGB_INPUT;
  const fromIcc = colour.icc ? iccInputColour(colour.icc) : null;
  return fromIcc ? { ...fromIcc, hdr: fromNclx.hdr } : fromNclx;
}
