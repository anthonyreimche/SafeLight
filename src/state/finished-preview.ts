// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Which extensions finish a photo's grid preview (api.registerThumbnailFinisher),
// and how a preview they finished is named. Its name is the edit's fingerprint
// followed by a hash of what each of them did, so a preview never stands for
// more than it shows: one drawn without them, or finished under other settings,
// isn't the one the grid wants, and is drawn again when its photo is next
// edited or opened.

import type { DevelopParams } from "@/catalog/types";
import { editFingerprint, hash64 } from "@/catalog/edit-fingerprint";
import type { ThumbnailEdit } from "@/extensions/api/contributions";
import { guardCallback } from "@/extensions/guard";
import { normalizeParamBag } from "@/extensions/param-registry";
import { useRegistry, type RegisteredThumbnailFinisher } from "@/extensions/registry";
import { finishedName } from "./finished-name";

/** A finisher with a part in a photo's preview, and what it says it does there. */
export interface PreviewPart {
  finisher: RegisteredThumbnailFinisher;
  does: string;
}

// The look each finisher last failed on, by photo: asked again on every open, a
// photo it can't do would be drawn again each time for the same picture. Kept
// by registration, so an extension loaded or registered again is asked afresh.
const failed = new WeakMap<RegisteredThumbnailFinisher, Map<string, string>>();

// Finishers still at work on a photo core no longer waits for. One is asked for
// nothing more until it is done, so work that never ends can't pile up.
const busy = new WeakSet<RegisteredThumbnailFinisher>();

const lookOf = (fingerprint: string, does: string): string => `${fingerprint}\n${does}`;

/** The finishers with a part in the preview of `photoId` under an edit, in the
 *  order they run. */
export function previewParts(photoId: string, params: DevelopParams, paramBag: Record<string, unknown>): PreviewPart[] {
  const finishers = Object.values(useRegistry.getState().thumbnailFinishers).filter((f) => !busy.has(f));
  if (finishers.length === 0) return [];
  const edit: ThumbnailEdit = { params, paramBag: normalizeParamBag(paramBag) };
  const parts = finishers.flatMap((finisher) => {
    const does: unknown = guardCallback(finisher.extensionId, "thumbnail finisher", finisher.describe, null, finisher)(edit);
    return typeof does === "string" ? [{ finisher, does }] : [];
  });
  if (parts.length === 0) return [];
  const fingerprint = editFingerprint(params, paramBag);
  return parts.filter(({ finisher, does }) => failed.get(finisher)?.get(photoId) !== lookOf(fingerprint, does));
}

/** The name of a preview of the edit `fingerprint` names, finished by `parts`. */
export function finishedPreviewEdit(fingerprint: string, parts: readonly PreviewPart[]): string {
  return finishedName(fingerprint, hash64(JSON.stringify(parts.map(({ finisher, does }) => [finisher.id, does]))));
}

// The preview being finished for each photo, by the name it will have.
const coming = new Map<string, string>();

/** The name of the preview being finished for `photoId`, or undefined. */
export const comingPreview = (photoId: string): string | undefined => coming.get(photoId);

export function noteComingPreview(photoId: string, previewEdit: string | null): void {
  if (previewEdit === null) coming.delete(photoId);
  else coming.set(photoId, previewEdit);
}

/** `part` failed on `photoId` under the edit `fingerprint` names: the preview
 *  goes without it until the edit, or what it says it does, changes. */
export function noteFinishFailed({ finisher, does }: PreviewPart, photoId: string, fingerprint: string): void {
  const photos = failed.get(finisher) ?? new Map<string, string>();
  photos.set(photoId, lookOf(fingerprint, does));
  failed.set(finisher, photos);
}

/** `finisher` still runs `work` after core stopped waiting for it. */
export function noteFinisherBusy(finisher: RegisteredThumbnailFinisher, work: Promise<unknown>): void {
  busy.add(finisher);
  const done = () => void busy.delete(finisher);
  work.then(done, done);
}
