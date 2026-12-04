// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Core's models as api.develop hands them out, read-only: what an extension
// gets back is frozen or its own copy, so nothing it does reaches core's
// tables or the geometry the canvas maps through.

import type { DevelopParams } from "@/catalog/types";
import { DEVELOP_CONTROLS, controlDefault, developControl, type DevelopControl } from "@/catalog/develop-controls";
import { UPDATE_PROCESSING_LABEL } from "@/catalog/process-version";
import {
  TEMPERATURE_MAX_K,
  TEMPERATURE_MIN_K,
  TINT_RANGE,
  blackbodyLinear,
  kelvinForGainRatio,
  kelvinFromWhiteBalanceGains,
  tintForGreenGain,
  tintGain,
  whiteBalanceGain,
  whiteBalanceGains,
} from "@/rendering/blackbody";
import { geometryOf } from "@/rendering/photo-geometry";
import { useDevelopStore } from "@/state/develop-store";
import type { DevelopControlInfo, PhotoGeometry, WhiteBalanceModel } from "./api/develop";

export const WHITE_BALANCE_MODEL: WhiteBalanceModel = Object.freeze({
  TEMPERATURE_MIN: TEMPERATURE_MIN_K,
  TEMPERATURE_MAX: TEMPERATURE_MAX_K,
  TINT_RANGE,
  blackbodyLinear,
  gain: whiteBalanceGain,
  gains: whiteBalanceGains,
  tintGain,
  tintForGreenGain,
  kelvinForGainRatio,
  kelvinFromGains: kelvinFromWhiteBalanceGains,
});

export const DEVELOP_LABELS: { readonly updateProcessing: string } = Object.freeze({
  updateProcessing: UPDATE_PROCESSING_LABEL,
});

function controlInfo(c: DevelopControl): DevelopControlInfo {
  const value = controlDefault(c, useDevelopStore.getState().asShotTemperature);
  const { choices, ...rest } = c;
  return {
    ...rest,
    ...(choices && { choices: Object.freeze(choices.map((choice) => Object.freeze({ ...choice }))) }),
    default: typeof value === "number" || typeof value === "boolean" || typeof value === "string" ? value : undefined,
  };
}

export const developControls = {
  list: (): DevelopControlInfo[] => DEVELOP_CONTROLS.map(controlInfo),
  get: (key: string): DevelopControlInfo | undefined => {
    const c = developControl(key);
    return c && controlInfo(c);
  },
};

/** The geometry the registered geometry stage derives from `params`, for an
 *  image of `imageAspect`, as Develop draws it; uncached, so the canvas keeps
 *  its object, and copied, since the whole image's values are shared. */
export function geometryFor(params: DevelopParams, imageAspect: number): PhotoGeometry {
  const { region, inverse, forward } = geometryOf(params, imageAspect);
  return { region: { ...region }, inverse: [...inverse], forward: [...forward] };
}
