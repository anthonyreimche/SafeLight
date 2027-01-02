// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Pluggable catalogue persistence. Safelight is project-based: opening a folder
// installs a ProjectStorage backed by that folder's .safelight/ directory.
// With no project open, the catalogue is empty and writes are no-ops.

import type { CatalogPhoto, EditState } from "./types";

export interface PutOptions {
  /** The records hold only what a pass can derive again, so the catalogue save may
   *  wait (about 10 s) instead of following within a second or two. Other windows
   *  hear of the change at once, and any flush or later save writes it. */
  lazy?: boolean;
}

export interface CatalogStorage {
  putPhoto(photo: CatalogPhoto, options?: PutOptions): Promise<void>;
  /** Store the records, then their previews that changed. A preview that can't be
   *  written doesn't reject: the records are stored either way, and the next put
   *  that carries the preview writes it again. */
  putPhotos(photos: CatalogPhoto[], options?: PutOptions): Promise<void>;
  /** Remove several photos at once: one save and one message to the other windows,
   *  where a deletePhoto per photo would send and save each. */
  deletePhotos(ids: readonly string[]): Promise<void>;
  getEditState(photoId: string): Promise<EditState | undefined>;
  /** getEditState returns the new state once this call returns, before its save
   *  settles: a caller may reload Develop then (extension host, stored-edit). */
  putEditState(editState: EditState): Promise<void>;
  /** Store every given edit state, then persist once. A bulk action uses this
   *  instead of one putEditState per photo, each of which rewrites the whole
   *  catalogue. An empty list writes nothing. As with putEditState, the states are
   *  held once the call returns, before the save settles. */
  putEditStates(editStates: EditState[]): Promise<void>;
  /** The record this copy holds for a photo it shows, as it stands now, or
   *  undefined when it holds none. A write that changes only part of a record
   *  builds on this, not on a copy taken earlier. */
  heldPhoto?(photoId: string): CatalogPhoto | undefined;
  /** The edit state this copy holds for a photo, as it stands now: getEditState
   *  without the wait, for a read over the whole catalogue. A storage that has it
   *  calls heldEditsChanged whenever what it holds changes. */
  heldEditState?(photoId: string): EditState | undefined;
  /** Read a photo's grid preview (JPEG), or null when it has none and none can be
   *  built. By default the storage keeps what it read, to tell later whether a put
   *  carries a new preview; `hold: false` is for a caller that reads many previews
   *  and keeps none, such as a scan of the whole catalogue. */
  readPreview?(photoId: string, options?: { hold?: boolean }): Promise<Blob | null>;
  /** Remove the grid previews kept for these photos, so each is built again
   *  when it is next read. */
  dropStoredPreviews?(photoIds: string[]): Promise<void>;
  /** Read an opaque per-photo binary blob (e.g. an extension's warp field),
   *  or null if none was stored. `key` is the caller-namespaced blob key. */
  getPhotoBlob?(photoId: string, key: string): Promise<Uint8Array | null>;
  /** Store (or, with null, delete) an opaque per-photo binary blob. These live
   *  outside catalog.json as individual sidecar files so large payloads don't
   *  bloat the whole-file JSON rewrite on every save. */
  putPhotoBlob?(photoId: string, key: string, data: Uint8Array | null): Promise<void>;
  /** The file names of the per-photo blobs, "{photo}.{key}.bin" (project/photo-blobs.ts). */
  listPhotoBlobFiles?(): Promise<string[]>;
  /** Every edit state this copy holds, those of photos it doesn't show too. */
  getAllEditStates?(): Promise<EditState[]>;
  /** Which of `ids` (32 hex digits each) any catalogue file in the working dir
   *  holds: the project's as last saved, its backups and those kept as something
   *  replaced or damaged it, which the person can go back to. Rejects when one
   *  can't be read. */
  savedCatalogsNaming?(ids: ReadonlySet<string>): Promise<ReadonlySet<string>>;
  /** getPhotoBlob and putPhotoBlob for data that stays on this computer: no
   *  project history holds it (project/local-photo-blobs.ts). */
  /** Count `key`'s data as staying here, before any of it is read or stored. */
  keepPhotoDataLocal?(key: string): Promise<void>;
  getLocalPhotoBlob?(photoId: string, key: string): Promise<Uint8Array | null>;
  putLocalPhotoBlob?(photoId: string, key: string, data: Uint8Array | null): Promise<void>;
  /** Write any pending (debounced) changes now. With `unloading` (the window is
   *  closing), the write starts at once even beside one still running, since a
   *  closing page won't run a write queued behind it. */
  flush?(options?: { unloading?: boolean }): Promise<void>;
  /** The window has left this catalogue: nothing the storage takes on is reported
   *  any more, and it stops following the other windows once it has nothing left
   *  to write. Writes made through it still persist. Closing it again does nothing.
   *  setCatalogStorage closes the storage it replaces. */
  close?(): void;
  /** Resolves once this storage is closed and has written all it had to, after
   *  which it writes no catalogue any more: another takes that one's place. */
  retire?(): Promise<void>;
}

const empty: CatalogStorage = {
  putPhoto: async () => {},
  putPhotos: async () => {},
  deletePhotos: async () => {},
  getEditState: async () => undefined,
  putEditState: async () => {},
  putEditStates: async () => {},
};

let active: CatalogStorage = empty;

const heldEditsListeners = new Set<(storage: CatalogStorage) => void>();

/** Hear that the edit states a storage holds changed: through its own writes,
 *  another window's, or by its becoming the storage this window shows. Returns
 *  the unsubscribe. */
export function onHeldEditsChanged(listener: (storage: CatalogStorage) => void): () => void {
  heldEditsListeners.add(listener);
  return () => void heldEditsListeners.delete(listener);
}

/** Tell the listeners that the edit states `storage` holds changed. */
export function heldEditsChanged(storage: CatalogStorage): void {
  for (const listener of [...heldEditsListeners]) listener(storage);
}

export function setCatalogStorage(s: CatalogStorage | null): void {
  const next = s ?? empty;
  if (next === active) return;
  active.close?.();
  active = next;
  heldEditsChanged(next);
}

export function catalogStorage(): CatalogStorage {
  return active;
}
