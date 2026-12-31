// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Which contents of its file a photo's pixels are (CatalogPhoto.fileRevision):
// a file saved again keeps its photo's id, and often its size too, so every key
// of decoded pixels carries this beside them. It is set as the file is read
// again (Re-import, api.library.importInPlace, modules/library/changed-files.ts),
// or when an open finds it at another size. A photo without one keeps the keys it
// always had. It is a hash of the contents, then a dot and the time once they are
// known to have changed: contents that come back are a new revision too, since a
// load begun meanwhile may have read others under the old one.
//
// What a file is compared with is kept beside it: when it was last written
// (fileModified) and, where it was read whole, a hash of what it held (fileHash).

import type { CatalogPhoto } from "./types";

type RevisedPhoto = Pick<CatalogPhoto, "fileRevision">;

/** A short hash naming `contents`; null where the page has no hashing (a web
 *  build served without https), or can't hold them at once. */
export async function hashContents(contents: Blob | ArrayBuffer): Promise<string | null> {
  try {
    const bytes = contents instanceof Blob ? await contents.arrayBuffer() : contents;
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-1", bytes));
    return Array.from(digest.subarray(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return null;
  }
}

/** How far apart two times of one file may be, in ms: FAT keeps even seconds, and
 *  copying to or from it rounds. */
export const TIME_GRAIN = 2_000;

/** Whether a file last written at `modified` was written since `photo` was read
 *  from it. Earlier counts too: an older version may have been put back. A photo
 *  from before 3.3.1 has only its import to go by. */
export function writtenSince(
  photo: Pick<CatalogPhoto, "fileModified" | "dateImported">,
  modified: number,
): boolean {
  if (photo.fileModified === undefined) return modified > photo.dateImported;
  return Math.abs(modified - photo.fileModified) > TIME_GRAIN;
}

/** Whether an open found the photo's file at another size and nothing has read it
 *  since, so its preview and metadata are of the file before. */
export function awaitsRead(photo: Pick<CatalogPhoto, "fileRevision" | "fileModified" | "fileSize">): boolean {
  return photo.fileModified === undefined && photo.fileRevision === resizedRevision(photo.fileSize);
}

/** The revision of `photo` now that its file was read again: the one it has
 *  while the contents are the same, unless they gave no picture last time, or
 *  while it is the one an open just gave them. `hash`: hashContents of what was
 *  read. `at`: when. A first read again of a file neither resized nor written
 *  since finds nothing to compare with, and is marked as probably the same
 *  (contentsRevision). */
export function nextFileRevision(
  photo: Pick<
    CatalogPhoto,
    "fileRevision" | "fileSize" | "dateImported" | "decodeError" | "fileModified" | "fileHash"
  >,
  file: { size: number; lastModified: number },
  hash: string | null,
  at: number,
): string {
  const held = photo.fileRevision;
  if (held !== undefined && file.size === photo.fileSize && awaitsRead(photo)) return held;
  if (hash !== null && !photo.decodeError) {
    const known = photo.fileHash ?? held?.split(".")[0];
    if (known === hash) return held ?? hash;
    const unwritten = file.size === photo.fileSize && !writtenSince(photo, file.lastModified);
    if (known === undefined && unwritten) return hash;
  }
  return `${hash ?? "read"}.${at.toString(36)}`;
}

/** The revision of a photo whose file a listing gives as `size` bytes, another
 *  size than before. Of the size alone, so every window that opens the project,
 *  and every open of one that can't be written to, comes to the same. */
export function resizedRevision(size: number): string {
  return `size.${size.toString(36)}`;
}

/** The revision once the file is known to hold something else than when it was
 *  imported, else undefined: for what is costly to make again from the same
 *  pixels (a model's mask). api.catalog.contentsRevision. */
export function contentsRevision({ fileRevision }: RevisedPhoto): string | undefined {
  return fileRevision?.includes(".") ? fileRevision : undefined;
}
