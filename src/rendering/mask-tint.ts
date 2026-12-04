// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

/** The red core tints a mask's coverage in over the photo, display-encoded
 *  0 to 1; a brush tool's painted area (BrushMaskTint) shows in it too. */
export const MASK_TINT: readonly [number, number, number] = Object.freeze([0.9, 0.25, 0.25] as const);

/** How strongly the tint covers the photo where a mask fully covers it. */
export const MASK_TINT_STRENGTH = 0.5;
