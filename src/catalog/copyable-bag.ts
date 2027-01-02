// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { withoutComputedParams } from "@/extensions/param-registry";
import { withoutLayers } from "./pixel-layers";

/** `bag` without what belongs to its photo alone: the values extensions compute
 *  for it and its pixel layers. What Copy Settings, Paste and presets carry from
 *  one photo to another. The very `bag` when it holds neither. */
export const copyableBag = (bag: Record<string, unknown>): Record<string, unknown> => withoutLayers(withoutComputedParams(bag));
