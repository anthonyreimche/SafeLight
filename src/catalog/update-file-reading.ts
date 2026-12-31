// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Move photos edited on the older reading of their TIFF, PNG or netpbm file to the current
// one (file-reading.ts), for Update processing in Develop and in the Library. The
// edits stay as they are and render over the fuller source. It is one metadata
// step, so Undo gives the photos their older reading back.

import { refreshStoredThumbnails } from "@/state/edited-thumbnail";
import { useCatalogStore } from "@/state/catalog-store";
import { groupMetadataUndo } from "@/state/metadata-undo";
import { usesOlderFileReading } from "./file-reading";
import { UPDATE_PROCESSING_LABEL } from "./process-version";

/** Returns the ids, of those given, whose reading changed. */
export async function updateFileReading(ids: readonly string[]): Promise<string[]> {
  const wanted = new Set(ids);
  const older = useCatalogStore
    .getState()
    .photos.filter((p) => wanted.has(p.id) && usesOlderFileReading(p))
    .map((p) => p.id);
  if (older.length === 0) return older;
  // The preview names its edit, which hasn't changed: it is drawn regardless.
  const redraw = () => refreshStoredThumbnails(older, { force: true });
  await groupMetadataUndo(UPDATE_PROCESSING_LABEL, () => useCatalogStore.getState().readInFull(older), {
    onUndo: redraw,
    onRedo: redraw,
  });
  redraw();
  return older;
}
