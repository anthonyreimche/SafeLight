// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Preferences ▸ Library ▸ Cropped photos (thumbnailCrop): a cropped photo's grid
// preview shows the crop's result, or the whole frame with the crop marked on it.
// A whole-frame preview is named by its edit's fingerprint followed by the crop it
// marks, so the crop travels wherever previewEdit does (the catalogue record, the
// preview files, other windows), and Develop never takes it for a preview of the
// edit it opens: its framing isn't the edit's.

import type { CatalogPhoto, CropRect, DevelopParams } from "@/catalog/types";
import { editFingerprint } from "@/catalog/edit-fingerprint";
import type { OpenEdit } from "@/hooks/preview-shows-edit";
import { useRegistry } from "@/extensions/registry";
import { WHOLE_IMAGE, geometryKeys, imageGeometry } from "@/rendering/geometry";
import { deriveStageValues } from "@/rendering/stage-derive";
import { paramsForDerive, windowDeriveContext } from "@/rendering/window-derive";
import { comingPreview, finishedPreviewEdit, previewParts } from "./finished-preview";
import { lacksDrawablePart } from "./drawn-without";
import { withoutLacks } from "./finished-name";
import { getSettings } from "./settings-store";

const MARK = "|crop:";
const EPSILON = 1e-6;

const round = (n: number): number => Math.round(n * 1e5) / 1e5;

/** The name of a whole-frame preview of the edit `fingerprint` names, marking `crop`. */
export function framedPreviewEdit(fingerprint: string, crop: CropRect): string {
  return `${fingerprint}${MARK}${[crop.x, crop.y, crop.width, crop.height].map(round).join(",")}`;
}

/** The crop a stored preview marks on its whole frame, or null for a preview that
 *  shows the crop's result or no edit. */
export function previewFrameCrop(previewEdit: string | undefined): CropRect | null {
  const at = previewEdit?.indexOf(MARK) ?? -1;
  if (!previewEdit || at < 0) return null;
  const n = previewEdit.slice(at + MARK.length).split(",").map(Number);
  if (n.length !== 4 || !n.every(Number.isFinite)) return null;
  return { x: n[0], y: n[1], width: n[2], height: n[3] };
}

const isWhole = (r: CropRect): boolean =>
  Math.abs(r.x) < EPSILON &&
  Math.abs(r.y) < EPSILON &&
  Math.abs(r.width - 1) < EPSILON &&
  Math.abs(r.height - 1) < EPSILON;

/** The crop a grid preview of `params` marks on the whole frame, or null when it
 *  shows the crop's result: the preference asks for that, nothing is cropped, or
 *  no geometry stage is installed to crop it. The region is the geometry stage's,
 *  in the transformed image a whole-frame render shows. */
export function frameCropFor(params: DevelopParams): CropRect | null {
  if (getSettings().thumbnailCrop !== "frame") return null;
  const stages = Object.values(useRegistry.getState().processingStages);
  const stage = stages.find((s) => s.geometry);
  const keys = geometryKeys(stages);
  if (!stage || !keys) return null;
  // As photoGeometry derives it, without its cache, which follows the live view.
  const bag = deriveStageValues(paramsForDerive(params, stages), [stage], windowDeriveContext);
  const { region } = imageGeometry(bag, keys, 1);
  return isWhole(region) ? null : { ...region };
}

/** The params a whole-frame preview of `params` is drawn with. */
export const wholeFrame = (params: DevelopParams): DevelopParams => ({ ...params, crop: { ...WHOLE_IMAGE } });

/** The name of the preview the grid wants for an edit of `photoId`: finished by
 *  the extensions with a part in it, which work on the crop's result, or else
 *  framed as the preference asks. */
export function wantedPreviewEdit(photoId: string, params: DevelopParams, paramBag: Record<string, unknown>): string {
  const fingerprint = editFingerprint(params, paramBag);
  const parts = previewParts(photoId, params, paramBag);
  if (parts.length > 0) return finishedPreviewEdit(fingerprint, parts);
  const crop = frameCropFor(params);
  return crop ? framedPreviewEdit(fingerprint, crop) : fingerprint;
}

/** Whether `photo`'s stored preview, or the one being finished for it, is the
 *  one the grid wants for an edit. One drawn without an extension that was off
 *  is, until that extension is back. */
export function previewNamesEdit(photo: CatalogPhoto, params: DevelopParams, paramBag: Record<string, unknown>): boolean {
  const wanted = wantedPreviewEdit(photo.id, params, paramBag);
  if (comingPreview(photo.id) === wanted) return true;
  const stored = photo.previewEdit;
  return stored !== undefined && withoutLacks(stored) === wanted && !lacksDrawablePart(stored);
}

/** Whether `photo`'s stored preview is the one the grid wants for `edit`: one
 *  rendered with it, framed as the preference asks, or one built from the file
 *  while the history sits at its Original. */
export function previewIsWanted(photo: CatalogPhoto, edit: OpenEdit): boolean {
  if (photo.previewEdit === undefined) return edit.historyIndex === 0;
  return previewNamesEdit(photo, edit.params, edit.paramBag);
}
