// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What other windows write to the catalogue reaches this window's ProjectStorage
// (see project-storage). The catalogue store and Develop hold copies of their own
// and write them back on their next edit, so they take those records on as well.

import { catalogStorage } from "@/catalog/storage";
import { onDecodedAsNoted, onRemoteRecords } from "@/project/project-storage";
import { useCatalogStore } from "./catalog-store";
import { useDevelopStore } from "./develop-store";

/** Keep the catalogue store, and the photo open in Develop, in step with what other
 *  windows write to the catalogue, and the store with what its storage notes on a
 *  photo by itself. Returns the unsubscribe. */
export function followCatalogRecords(): () => void {
  const stopNoting = onDecodedAsNoted((notes, storage) => {
    if (storage === catalogStorage()) useCatalogStore.getState().showDecodedAs(notes);
  });
  const stopFollowing = onRemoteRecords((records, storage) => {
    // A storage this window doesn't show (one still opening) has no say here.
    if (storage !== catalogStorage()) return;
    useCatalogStore.getState().mergeRemoteRecords(records.photos, records.deletedIds);
    // The open photo takes the other window's steps on: reloaded, or with a
    // change still in progress, its history renewed under that change.
    const develop = useDevelopStore.getState();
    const open = develop.photoId;
    if (open && records.edits.some((editState) => editState.photoId === open))
      void develop.reloadEdit();
  });
  return () => {
    stopNoting();
    stopFollowing();
  };
}
