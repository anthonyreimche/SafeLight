// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// How much of the transformed image a crop can keep: no part of the crop may
// map outside the source, or the frame shows empty corners. The geometry is
// projective (keystone), so a crop fits when its four corners do.

import type { CropRect } from "@/catalog/types";
import { mat3Apply } from "./transform";

// The fit test's slack: a crop shrunk onto an image edge parks a corner
// exactly on it, and a test without slack rejects the crop it was handed.
const EDGE_EPS = 1e-7;
// Halvings of the shrink factor: well under a pixel of the largest source.
const FIT_STEPS = 24;

function inside(inverse: readonly number[], x: number, y: number): boolean {
  const u = mat3Apply(inverse, x, y);
  return u.x >= -EDGE_EPS && u.x <= 1 + EDGE_EPS && u.y >= -EDGE_EPS && u.y <= 1 + EDGE_EPS;
}

/** Whether every corner of `crop` (transformed-image coordinates) lands on the
 *  source through `inverse`. */
function cropFits(crop: CropRect, inverse: readonly number[]): boolean {
  const right = crop.x + crop.width;
  const bottom = crop.y + crop.height;
  return (
    inside(inverse, crop.x, crop.y) &&
    inside(inverse, right, crop.y) &&
    inside(inverse, crop.x, bottom) &&
    inside(inverse, right, bottom)
  );
}

const positive = (n: number): boolean => n > 0 && Number.isFinite(n);

/** The largest crop of `ratio` (width to height, in pixels) centred on an
 *  image of `imageAspect`. */
function centredCrop(ratio: number, imageAspect: number): CropRect {
  const r = ratio / imageAspect;
  const width = r >= 1 ? 1 : r;
  const height = r >= 1 ? 1 / r : 1;
  return { x: (1 - width) / 2, y: (1 - height) / 2, width, height };
}

/** The largest crop centred on the transformed image that `inverse` (the
 *  transformed image to the source) leaves without empty corners. A positive
 *  `cropAspect` (width to height, in pixels) keeps that ratio; anything else,
 *  or an `imageAspect` (the image's own width to height) that isn't positive,
 *  shrinks the whole frame evenly. */
export function maxCropForTransform(inverse: readonly number[], cropAspect: number, imageAspect: number): CropRect {
  const full = positive(cropAspect) && positive(imageAspect) ? centredCrop(cropAspect, imageAspect) : { x: 0, y: 0, width: 1, height: 1 };
  if (cropFits(full, inverse)) return full;
  const at = (scale: number): CropRect => {
    const width = full.width * scale;
    const height = full.height * scale;
    return { x: 0.5 - width / 2, y: 0.5 - height / 2, width, height };
  };
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < FIT_STEPS; i++) {
    const mid = (lo + hi) / 2;
    if (cropFits(at(mid), inverse)) lo = mid;
    else hi = mid;
  }
  return at(lo);
}
