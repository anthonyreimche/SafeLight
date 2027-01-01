// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What an extension's decoder reports of a RAW besides its pixels, as far as core
// can use it.

import type { RawImageInfo } from "@/extensions/api/library";
import { kelvinFromWhiteBalanceGains, whiteBalanceMultipliers } from "@/rendering/blackbody";
import type { RawFloatImage } from "./decode-result";

export const positive = (v: unknown): v is number => typeof v === "number" && v > 0 && Number.isFinite(v);

/** What an extension's decoder reported of the photo, as far as it is usable. */
export function reportedOf(
  image: Pick<RawImageInfo, "asShotMultipliers" | "colorTemperature" | "rawExposureBias">,
): Pick<RawFloatImage, "asShotMultipliers" | "colorTemperature" | "rawExposureBias"> {
  const m = image.asShotMultipliers;
  const bias = image.rawExposureBias;
  const multipliers = Array.isArray(m) && m.length === 3 && m.every(positive) ? whiteBalanceMultipliers(m[0], m[1], m[2]) : undefined;
  const kelvin = positive(image.colorTemperature)
    ? image.colorTemperature
    : multipliers && kelvinFromWhiteBalanceGains(...multipliers);
  return {
    ...(multipliers ? { asShotMultipliers: multipliers } : {}),
    ...(kelvin ? { colorTemperature: kelvin } : {}),
    ...(typeof bias === "number" && Number.isFinite(bias) && bias !== 0 ? { rawExposureBias: bias } : {}),
  };
}
