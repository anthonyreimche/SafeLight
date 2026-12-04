// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { atrousCascade, atrousDrawCount, bilateralGrid, bilateralGridDraws } from "@/rendering/webgl/pass-helpers";

/** Core's pass helpers as api.develop.passes hands them out, frozen, so the
 *  extensions that share a pass draw it from one source. */
export const STAGE_PASSES = Object.freeze({
  atrousCascade,
  atrousDrawCount,
  bilateralGrid,
  bilateralGridDraws,
});
