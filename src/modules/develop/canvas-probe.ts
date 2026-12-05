// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { encodePerceptual } from "@/rendering/stage-space";
import type { CanvasPoint } from "./pick-drag";

// The colour the develop canvas shows at a point in its pixels, read from the
// render worker's live frame, or null with no canvas or no frame. It is the
// linear colour the output stage receives, which the white-balance eyedropper
// neutralizes; shownColour turns it into what the screen shows. The mounted
// canvas lends its probe here (DevelopCanvas), so the eyedropper's
// convergence loop and extensions can ask by point.

type Probe = (point: CanvasPoint) => Promise<readonly [number, number, number] | null>;

let current: Probe | null = null;

/** Lend the canvas's probe while it is mounted; returns the release. */
export function lendCanvasProbe(probe: Probe): () => void {
  current = probe;
  return () => {
    if (current === probe) current = null;
  };
}

export function probeCanvas(point: CanvasPoint): Promise<readonly [number, number, number] | null> {
  return current ? current(point) : Promise.resolve(null);
}

/** A probed linear colour as the view shows it: sRGB-encoded and held to
 *  [0, 1], where the output stage clips or maps it into the screen's gamut. */
export function shownColour(linear: readonly [number, number, number]): [number, number, number] {
  const shown = (c: number) => Math.min(1, Math.max(0, encodePerceptual(c)));
  return [shown(linear[0]), shown(linear[1]), shown(linear[2])];
}
