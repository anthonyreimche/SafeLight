// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Bringing photos the catalogue holds up to date with their files on disk, for
// the photo menu's Re-import, api.library.importInPlace and an open that finds
// files saved since (changed-files.ts).

import type { CatalogPhoto } from "@/catalog/types";
import { useCatalogStore } from "@/state/catalog-store";
import { redrawEditedPreview } from "@/state/edited-thumbnail";
import { reimportPhotos, type ReadAgainOptions } from "./import-passes";

/** `photos` and every other photo of the same files: a file's virtual copies
 *  show its pixels too. */
function withSameFiles(photos: readonly CatalogPhoto[]): CatalogPhoto[] {
  const masterOf = (p: CatalogPhoto) => p.copyOf ?? p.id;
  const masters = new Set(photos.map(masterOf));
  return useCatalogStore.getState().photos.filter((p) => masters.has(masterOf(p)));
}

/** Read the files of `photos` again (reimportPhotos) and show what they hold
 *  now, in the grid and wherever one is open. A preview built from a file shows
 *  no edit, so an edited photo's is drawn with its edit again behind it. */
export function readFilesAgain(
  photos: readonly CatalogPhoto[],
  signal: AbortSignal | undefined,
  options?: ReadAgainOptions,
): ReturnType<typeof reimportPhotos> {
  return reimportPhotos(
    withSameFiles(photos),
    undefined,
    (photo, change) => {
      useCatalogStore.getState().mergeRebuiltPhoto(photo.id, change);
      if (change.thumbnailBlob) void redrawEditedPreview(photo.id);
    },
    signal,
    options,
  );
}
