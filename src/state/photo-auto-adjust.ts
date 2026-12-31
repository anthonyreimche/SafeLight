// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Auto Tone and Auto White Balance for any catalogue photo, off-screen: the
// steps the Auto buttons take (auto-adjust.ts), each measured on a headless
// frame of the values the step before set (headless-frame.ts), so a batch tool
// lands where the buttons would without opening each photo. Nothing is
// committed: the caller applies what comes back.

import { NEUTRAL_TEMPERATURE_K, type DevelopParams } from "@/catalog/types";
import { loadSavedEdit } from "@/catalog/edit-params";
import { autoToneStep, autoWhiteBalanceStep } from "@/rendering/auto-adjust";
import { computeHistogram, type HistogramData } from "@/rendering/histogram";
import type { StartedBy } from "@/extensions/photo-work";
import { renderPhotoFrame } from "./headless-frame";
import { settlePendingMetadata } from "@/modules/library/import-passes";
import { useCatalogStore } from "./catalog-store";
import { useDevelopStore } from "./develop-store";

export interface PhotoAutoAdjustOptions {
  /** Auto Tone: Exposure, Highlights, Shadows, Whites and Blacks. */
  tone?: boolean;
  /** Auto White Balance (grey world): Temp and Tint. */
  whiteBalance?: boolean;
  /** Where the run starts. By default the photo's edit as it stands: Develop's
   *  live values for the open photo, its saved edit for any other. */
  params?: DevelopParams;
  /** The extension-stage values drawn under `params`, by qualified key. By
   *  default the photo's own, from where `params` defaults from. The bag is
   *  open-ended: every installed extension's stage values live in it. */
  paramBag?: Record<string, unknown>;
}

export type AutoToneValues = Pick<DevelopParams, "exposure" | "contrast" | "highlights" | "shadows" | "whites" | "blacks">;
export type AutoWhiteBalanceValues = Pick<DevelopParams, "temperature" | "tint">;
/** The values a run settled on, for the adjustments it was asked for. */
export type PhotoAutoAdjustResult = Partial<AutoToneValues & AutoWhiteBalanceValues>;

const TONE_KEYS = ["exposure", "contrast", "highlights", "shadows", "whites", "blacks"] as const;
const WHITE_BALANCE_KEYS = ["temperature", "tint"] as const;
/** As the Auto buttons' cap; both together get a little longer, since each
 *  moves what the other measures. */
const MAX_PASSES = 8;
const MAX_PASSES_BOTH = 10;

async function measure(
  photoId: string,
  params: DevelopParams,
  paramBag: Record<string, unknown>,
  startedBy: string | undefined,
): Promise<HistogramData | null> {
  const frame = await renderPhotoFrame(photoId, params, paramBag, { startedBy });
  if (!frame) return null;
  try {
    return computeHistogram(frame);
  } finally {
    frame.close();
  }
}

async function startingPoint(
  photoId: string,
  options: PhotoAutoAdjustOptions,
  asShot: number,
): Promise<{ params: DevelopParams; paramBag: Record<string, unknown> }> {
  if (options.params && options.paramBag) return { params: options.params, paramBag: options.paramBag };
  const develop = useDevelopStore.getState();
  const own =
    develop.photoId === photoId
      ? { params: develop.params, paramBag: develop.paramBag }
      : await loadSavedEdit(photoId, asShot);
  return { params: options.params ?? own.params, paramBag: options.paramBag ?? own.paramBag };
}

/** Run Auto Tone, Auto White Balance or both on photo `photoId` to
 *  convergence, measuring each step on a headless frame (renderPhotoFrame) of
 *  the values the last step set, and hand back the values reached for the keys
 *  asked for. Null for a photo the catalogue doesn't hold, or when any frame
 *  can't be rendered, so nothing that wasn't measured comes back. */
export async function autoAdjustPhoto(photoId: string, options: PhotoAutoAdjustOptions & StartedBy): Promise<PhotoAutoAdjustResult | null> {
  // A RAW's import may have left its as-shot white balance to be read later.
  await settlePendingMetadata([photoId]);
  const photo = useCatalogStore.getState().photos.find((p) => p.id === photoId);
  if (!photo) return null;
  const tone = options.tone === true;
  const whiteBalance = options.whiteBalance === true;
  if (!tone && !whiteBalance) return {};
  // The as-shot the headless frame is drawn with, so the solve inverts the gains it applies.
  const asShot = photo.exif.colorTemperature ?? NEUTRAL_TEMPERATURE_K;
  const start = await startingPoint(photoId, options, asShot);

  let params = start.params;
  let toneDone = !tone;
  let whiteBalanceDone = !whiteBalance;
  const passes = tone && whiteBalance ? MAX_PASSES_BOTH : MAX_PASSES;
  for (let i = 0; i < passes && !(toneDone && whiteBalanceDone); i++) {
    const histogram = await measure(photoId, params, start.paramBag, options.startedBy);
    if (!histogram) return null;
    const before = params;
    if (!toneDone) {
      const { done, ...values } = autoToneStep(histogram, params);
      params = { ...params, ...values };
      toneDone = done;
    }
    if (!whiteBalanceDone) {
      const { done, ...values } = autoWhiteBalanceStep(histogram, params, asShot);
      params = { ...params, ...values };
      whiteBalanceDone = done;
    }
    // A step that moved nothing would only measure the same frame again.
    const keys = [...(tone ? TONE_KEYS : []), ...(whiteBalance ? WHITE_BALANCE_KEYS : [])];
    if (keys.every((key) => params[key] === before[key])) break;
  }

  const out: PhotoAutoAdjustResult = {};
  if (tone) for (const key of TONE_KEYS) out[key] = params[key];
  if (whiteBalance) for (const key of WHITE_BALANCE_KEYS) out[key] = params[key];
  return out;
}
