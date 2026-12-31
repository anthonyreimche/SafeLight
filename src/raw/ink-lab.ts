// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Rows of samples that aren't RGB, read as linear colour: inks, through the
// file's CMYK profile, and CIELAB, which says what it looks like by itself.

import { labToXyz, type InkTransform } from "@/rendering/icc-lut";
import { PCS_TO_REC709, SRGB_INPUT } from "@/rendering/input-colour";

/** Reads a row's pixels, from the sample at `at` on, into `colours`: three
 *  linear values for each. */
export type RowReader = (data: ArrayLike<number>, at: number, colours: Float64Array) => void;

export interface MixedSamples {
  read: RowReader;
  /** What `read` gives to linear Rec.709, row-major. */
  toRec709: readonly number[];
}

interface SampleKind {
  /** Samples to a pixel, the colour's first. */
  channels: number;
  /** 32 for floating-point samples, whose full scale is 1. */
  bits: 8 | 16 | 32;
}

const INKS = 4;
const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0);
const fullScale = (bits: number): number => (bits === 32 ? 1 : 2 ** bits - 1);

/** `curve` at every code of `bits`; the curve itself for floating point. */
function atCodes(curve: (v: number) => number, bits: number): (code: number) => number {
  if (bits === 32) return curve;
  const top = fullScale(bits);
  const table = Float32Array.from({ length: top + 1 }, (_, code) => curve(code / top));
  return (code) => table[code];
}

/** Inks through their profile. */
function profiledInks({ channels, bits }: SampleKind, ink: InkTransform): MixedSamples {
  const [cyan, magenta, yellow, black] = ink.curves.map((curve) => atCodes(curve, bits));
  let inks = new Float64Array(0);
  return {
    read: (data, at, colours) => {
      const needed = (colours.length / 3) * INKS;
      if (inks.length !== needed) inks = new Float64Array(needed);
      for (let i = 0, s = at; i < needed; i += INKS, s += channels) {
        inks[i] = cyan(data[s]);
        inks[i + 1] = magenta(data[s + 1]);
        inks[i + 2] = yellow(data[s + 2]);
        inks[i + 3] = black(data[s + 3]);
      }
      ink.toXyz(inks, colours);
    },
    toRec709: PCS_TO_REC709,
  };
}

const SRGB_STEPS = 65535;

/** Inks without a profile: each taken from white and all of them by black, as the
 *  codes of sRGB, which is how the older reading took them (UTIF). */
function plainInks({ channels, bits }: SampleKind): MixedSamples {
  const scale = 1 / fullScale(bits);
  const light = Float32Array.from({ length: SRGB_STEPS + 1 }, (_, i) => SRGB_INPUT.curves[0](i / SRGB_STEPS));
  return {
    read: (data, at, colours) => {
      for (let i = 0, s = at; i < colours.length; i += 3, s += channels) {
        const paper = 1 - clamp01(data[s + 3] * scale);
        for (let c = 0; c < 3; c++) {
          colours[i + c] = light[Math.round((1 - clamp01(data[s + c] * scale)) * paper * SRGB_STEPS)];
        }
      }
    },
    toRec709: SRGB_INPUT.toRec709,
  };
}

export const inkSamples = (kind: SampleKind, ink: InkTransform | null): MixedSamples =>
  ink ? profiledInks(kind, ink) : plainInks(kind);

/** CIELAB under D50. `offset` says how a and b are held as integers: around the
 *  middle of the scale, as ICC profiles do, with L* 100 at 0xff00 in 16 bits, or
 *  as signed numbers. */
export function labSamples({ channels, bits }: SampleKind, offset: boolean): MixedSamples {
  const unit = bits === 16 ? 1 / 256 : 1;
  const signed = 32 - bits;
  const opponent = (code: number): number =>
    bits === 32 ? code : offset ? code * unit - 128 : ((code << signed) >> signed) * unit;
  const lightness = bits === 32 ? 1 : 100 / (offset && bits === 16 ? 0xff00 : fullScale(bits));
  return {
    read: (data, at, colours) => {
      for (let i = 0, s = at; i < colours.length; i += 3, s += channels) {
        colours[i] = data[s] * lightness;
        colours[i + 1] = opponent(data[s + 1]);
        colours[i + 2] = opponent(data[s + 2]);
      }
      labToXyz(colours);
    },
    toRec709: PCS_TO_REC709,
  };
}
