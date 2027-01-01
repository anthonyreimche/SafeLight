// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Move photos edited on the older reading of their TIFF, PNG or netpbm file to the
// current one (file-reading.ts), and RAWs edited on an earlier version of their decoder
// to the one that runs (decoded-as.ts), for Update processing in Develop and in the
// Library. The edits stay as they are and render over the new source. It is one
// metadata step, so Undo gives the photos their older reading back.

import { refreshStoredThumbnails } from "@/state/edited-thumbnail";
import { useCatalogStore } from "@/state/catalog-store";
import { groupMetadataUndo } from "@/state/metadata-undo";
import { usesOlderDecoder } from "./decoded-as";
import { usesOlderFileReading } from "./file-reading";
import { UPDATE_PROCESSING_LABEL } from "./process-version";
import type { CatalogPhoto } from "./types";

/** Returns the ids, of those given, whose reading changed. */
export async function updateFileReading(ids: readonly string[]): Promise<string[]> {
  const wanted = new Set(ids);
  const older = useCatalogStore
    .getState()
    .photos.filter((p) => wanted.has(p.id) && (usesOlderFileReading(p) || usesOlderDecoder(p)));
  if (older.length === 0) return [];
  const idsOf = (uses: (photo: CatalogPhoto) => boolean) => older.filter(uses).map((p) => p.id);
  const [readings, decoders, all] = [idsOf(usesOlderFileReading), idsOf(usesOlderDecoder), idsOf(() => true)];
  // The preview names its edit, which hasn't changed: it is drawn regardless.
  const redraw = () => refreshStoredThumbnails(all, { force: true });
  const update = async () => {
    const { readInFull, readByCurrentDecoder } = useCatalogStore.getState();
    if (readings.length > 0) await readInFull(readings);
    if (decoders.length > 0) await readByCurrentDecoder(decoders);
  };
  await groupMetadataUndo(UPDATE_PROCESSING_LABEL, update, { onUndo: redraw, onRedo: redraw });
  redraw();
  return all;
}
