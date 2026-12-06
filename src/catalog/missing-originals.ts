// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The actions on a photo's file (Rename, Show in folder, Re-import, Delete from
// disk) have nothing to act on for a photo whose original is missing
// (CatalogPhoto.missing). The photo menu turns them off with these words as its
// tooltip; a key that asks for one says them in a notice.

import { useCatalogStore } from "@/state/catalog-store";
import { notifyCore } from "@/state/notification-store";

export const ORIGINAL_UNAVAILABLE = "The original isn't available.";
export const ORIGINALS_UNAVAILABLE = "The originals aren't available.";

/** Why a file action can't run on `count` photos whose originals are missing. */
export const unavailableReason = (count: number): string => (count > 1 ? ORIGINALS_UNAVAILABLE : ORIGINAL_UNAVAILABLE);

export function originalMissing(id: string): boolean {
  return useCatalogStore.getState().photos.some((p) => p.id === id && p.missing === true);
}

/** `ids` without the photos whose originals are missing, in their order. */
export function withOriginals(ids: readonly string[]): string[] {
  const gone = new Set(useCatalogStore.getState().photos.flatMap((p) => (p.missing ? [p.id] : [])));
  return ids.filter((id) => !gone.has(id));
}

/** Tell the person a file action asked of by key had no original to act on. */
export function noteOriginalsUnavailable(count: number): void {
  notifyCore("original-unavailable", unavailableReason(count));
}
