// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What the samples libraw-wasm answers hold, for the frame worker to make linear.

import type { SampleCurve } from "@/extensions/api/library";

// Rec.709's transfer, dcraw's default. libraw-wasm ignores the `gamm` setting —
// probed 2026-09-20 against native LibRaw: every spelling, and none, returned the
// same Rec.709-encoded samples — so its output always carries this one, and asking
// it for linear would only invite a double decode from a build that starts
// honouring the setting.
export const LIBRAW_CURVE: SampleCurve = { power: 0.45, toeSlope: 4.5 };

// Row-major 3×3 inverse by cofactors.
function invert3(m: readonly number[]): number[] {
  const [a, b, c, d, e, f, g, h, i] = m;
  const c0 = e * i - f * h;
  const c1 = f * g - d * i;
  const c2 = d * h - e * g;
  const s = 1 / (a * c0 + b * c1 + c * c2);
  return [
    c0 * s, (c * h - b * i) * s, (b * f - c * e) * s,
    c1 * s, (a * i - c * g) * s, (c * d - a * f) * s,
    c2 * s, (b * g - a * h) * s, (a * e - b * d) * s,
  ];
}

// Linear sRGB -> ACES AP0 (D65): aces_rgb, LibRaw 0.22 tables/colorconst.cpp.
const ACES_FROM_SRGB = [
  0.43968015, 0.38295299, 0.17736686,
  0.08978964, 0.81343316, 0.09677734,
  0.01754827, 0.11156156, 0.87089017,
];
/** libraw's ACES samples to linear sRGB. */
export const SRGB_FROM_ACES = invert3(ACES_FROM_SRGB);
