// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// How a RAW is read whose decode earlier versions turned down and this one takes:
// one taken in black and white, as of 3.4.0 (accept-decode.ts). Nothing in the
// catalogue tells these, so it is settled as such a decode comes in. A photo edited
// on its camera's preview stays on that until its person updates it (Update
// processing); any other takes the decode.

import { useCatalogStore } from "@/state/catalog-store";
import { CURRENT_FILE_READING, LEGACY_FILE_READING } from "./file-reading";
import { catalogStorage } from "./storage";
import type { CatalogPhoto } from "./types";

/** Whether `photo` stays on the older reading. Settles it on the photo and in the
 *  catalogue when nothing has yet. `decodeKept`: the RAW cache holds a decode of
 *  it, so its edits were made on that. */
export async function keepsOlderReading(photo: CatalogPhoto, decodeKept: boolean): Promise<boolean> {
  if (photo.fileReading === undefined) {
    const edited = !decodeKept && ((await catalogStorage().getEditState(photo.id))?.stack.length ?? 0) > 0;
    const fileReading = edited ? LEGACY_FILE_READING : CURRENT_FILE_READING;
    const { photos, mergeRebuiltPhoto } = useCatalogStore.getState();
    const current = photos.find((p) => p.id === photo.id);
    if (current) {
      // Lazy: the next decode settles it again if the save is lost.
      void catalogStorage().putPhoto({ ...current, fileReading }, { lazy: true });
      mergeRebuiltPhoto(photo.id, { fileReading });
    }
    photo.fileReading = fileReading;
  }
  return photo.fileReading === LEGACY_FILE_READING;
}
