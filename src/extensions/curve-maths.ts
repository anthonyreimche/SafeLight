// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { isDefaultToneCurves } from "@/catalog/types";
import { buildMaskCurveLUT, buildMaskCurveLUTFloat, makeCurveEvaluator } from "@/rendering/curve";

/** Core's tone-curve maths as api.develop.curves hands it out, frozen, so a
 *  curve an extension builds a table from renders as core's editor draws it. */
export const CURVE_MATHS = Object.freeze({
  makeEvaluator: makeCurveEvaluator,
  buildLUT: buildMaskCurveLUT,
  buildLUTFloat: buildMaskCurveLUTFloat,
  isIdentity: isDefaultToneCurves,
});
