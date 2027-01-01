// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// As a project opens, note on each photo edited without a note which version of
// its decoder the edits were made on (decoded-as.ts): one catalogue write for them
// all, and none once each has its note.

import { useCatalogStore } from "@/state/catalog-store";
import { settledNote } from "./decoded-as";
import { officialDecoderComing } from "./official-decoders";
import { catalogStorage } from "./storage";

export async function settleDecodedAs(signal?: AbortSignal): Promise<void> {
  const storage = catalogStorage();
  // A note that names no version takes the one that runs.
  await Promise.all([officialDecoderComing("libraw"), officialDecoderComing("heif")]);
  if (signal?.aborted || catalogStorage() !== storage) return;
  const notes = new Map<string, string>();
  for (const photo of useCatalogStore.getState().photos) {
    const note = settledNote(photo, storage.heldEditState?.(photo.id));
    if (note !== undefined) notes.set(photo.id, note);
  }
  if (notes.size > 0) await useCatalogStore.getState().noteDecodedAs(notes);
}
