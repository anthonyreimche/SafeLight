// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The band curve editor's edits as plain maths, kept apart from the component
// so each is tested on its own and an extension's weighting stays exact.

/** How much of a pull reaches a band `distance` (in plot widths) from the
 *  pointer, for a reach of `radius`: 1 at the pointer, falling toward 0.
 *  Needs Safelight 3.2.10. */
export type BandWeight = (distance: number, radius: number) => number;

/** e^(−d²/r²): the noise and wavelet equalizers' pull. Needs Safelight 3.2.10. */
export const gaussianWeight: BandWeight = (d, r) => Math.exp(-(d * d) / (r * r));

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Every band moved toward `target` by its weight around `centre`:
 *  v′ = (1 − w)·v + w·target, kept inside `range`. */
export function pullBands(
  values: readonly number[],
  positions: readonly number[],
  centre: number,
  target: number,
  radius: number,
  weight: BandWeight = gaussianWeight,
  range: readonly [number, number] = [0, 1],
): number[] {
  return values.map((v, k) => {
    const w = weight(centre - positions[k], radius);
    return clamp((1 - w) * v + w * target, range[0], range[1]);
  });
}

/** Band `band` moved by `delta` and the others by their weight from it, so a
 *  key press shapes the curve as a short drag on that band would. */
export function nudgeBands(
  values: readonly number[],
  positions: readonly number[],
  band: number,
  delta: number,
  radius: number,
  weight: BandWeight = gaussianWeight,
  range: readonly [number, number] = [0, 1],
): number[] {
  return values.map((v, j) => clamp(v + weight(positions[j] - positions[band], radius) * delta, range[0], range[1]));
}

/** Band `band` moved to `to`, held `gap` short of its neighbours. The first
 *  and last bands stay where they are. */
export function moveBandPosition(positions: readonly number[], band: number, to: number, gap: number): number[] {
  const next = [...positions];
  if (band <= 0 || band >= positions.length - 1) return next;
  next[band] = Math.min(positions[band + 1] - gap, Math.max(positions[band - 1] + gap, to));
  return next;
}

/** The reach after `steps` wheel steps (positive up): a tenth wider a step up,
 *  a tenth narrower a step down, inside `bounds`. */
export function scaleRadius(radius: number, steps: number, bounds: readonly [number, number]): number {
  return clamp(radius * (1 + 0.1 * steps), bounds[0], bounds[1]);
}

/** The band nearest x; of two as near, the first. */
export function nearestBand(positions: readonly number[], x: number): number {
  let best = 0;
  for (let k = 1; k < positions.length; k++) {
    if (Math.abs(positions[k] - x) < Math.abs(positions[best] - x)) best = k;
  }
  return best;
}
