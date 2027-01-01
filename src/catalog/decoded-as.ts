// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Which version of Safelight's own decoder a photo is read as (#566). Another
// version can develop a RAW a little differently, so a photo keeps the one its
// edits were made on until its person updates it (Update processing); a photo
// without edits is read by the version that runs. The catalogue holds which
// (CatalogPhoto.decodedAs), noted with the photo's first edit, as the source is
// decoded before any edit is known. An edit without a note was made on the version
// core last held: here up to 3.3, or in such a Safelight since.

import { formatOf } from "./decoder-formats";
import {
  earlierVersion,
  isOfficialDecoder,
  officialDecoder,
  unnamedVersionOf,
  versionOf,
  type OfficialDecoderId,
} from "./official-decoders";
import { catalogStorage } from "./storage";
import type { CatalogPhoto, EditState } from "./types";

type DecodedPhoto = Pick<CatalogPhoto, "relPath"> & Partial<Pick<CatalogPhoto, "id" | "decodedAs">>;

const decoderOf = (photo: Pick<CatalogPhoto, "relPath">): OfficialDecoderId | null => {
  const id = formatOf(photo.relPath)?.core;
  return id !== undefined && isOfficialDecoder(id) ? id : null;
};

const note = (id: OfficialDecoderId, version: string): string => `${id}@${version}`;

/** The version `decodedAs` notes for decoder `id`; null for a note without one, made
 *  where the decoder doesn't run (the command line): whichever version runs next. */
function notedVersion(decodedAs: string | undefined, id: OfficialDecoderId): string | null | undefined {
  if (decodedAs === id) return null;
  return decodedAs?.startsWith(`${id}@`) ? decodedAs.slice(id.length + 1) : undefined;
}

/** Whether the history holds an edit: more than the look the photo opened on. */
export const holdsEdits = (edit: EditState | undefined): boolean =>
  edit !== undefined && (edit.stack.length > 1 || (edit.stack.length === 1 && edit.stack[0].label !== "Original"));

/** The version the photo's edits were made on; undefined for a photo that follows
 *  whichever runs. */
function editedOn(photo: DecodedPhoto, id: OfficialDecoderId): string | undefined {
  const noted = notedVersion(photo.decodedAs, id);
  if (noted !== undefined) return noted ?? undefined;
  const edit = photo.id === undefined ? undefined : catalogStorage().heldEditState?.(photo.id);
  return holdsEdits(edit) ? unnamedVersionOf(id) : undefined;
}

/** The version the photo's file is read as: the one its edits were made on, or the
 *  one that runs, for a photo without edits and where that can't read as it.
 *  Undefined for a format no decoder extension of Safelight's reads. */
export function decodedVersion(photo: DecodedPhoto): string | undefined {
  const id = decoderOf(photo);
  if (!id) return undefined;
  const wanted = editedOn(photo, id);
  if (wanted === undefined || !officialDecoder(id)) return wanted ?? versionOf(id);
  return earlierVersion(id, wanted) ?? versionOf(id);
}

/** decodedVersion, where it is an earlier one than the one that runs. */
export function olderVersion(photo: DecodedPhoto): string | undefined {
  const id = decoderOf(photo);
  const version = decodedVersion(photo);
  return id && version !== versionOf(id) ? version : undefined;
}

/** Whether the photo's edits were made on the version of its decoder that core last
 *  held, as 3.3 and earlier read it. */
export function editedOnFirst(photo: DecodedPhoto): boolean {
  const id = decoderOf(photo);
  return id !== null && editedOn(photo, id) === unnamedVersionOf(id);
}

/** Whether the RAW decoder that runs reads files otherwise than core's did. */
export const decoderReadsAnew = (): boolean => versionOf("libraw") !== unnamedVersionOf("libraw");

/** What a decode of the photo's file asks for: the version its edits were made on,
 *  which the decode drops when that is the one that runs, or that one can't read as
 *  it. The decoder may still be starting here, so nothing is settled yet. */
export function readAsOf(photo: DecodedPhoto): { readAs?: string } {
  const id = decoderOf(photo);
  const readAs = id ? editedOn(photo, id) : undefined;
  return readAs === undefined ? {} : { readAs };
}

/** Whether the photo is read as an earlier version than the one that runs: when
 *  Update processing has something to do. */
export function usesOlderDecoder(photo: DecodedPhoto): boolean {
  const id = decoderOf(photo);
  return id !== null && earlierVersion(id, editedOn(photo, id)) !== undefined;
}

/** The decoder and version the photo's edits were made on when the version that runs
 *  can't read as it (the person went back to an earlier one), or null. */
export function unreadVersion(photo: DecodedPhoto): { decoder: OfficialDecoderId; version: string } | null {
  const id = decoderOf(photo);
  const wanted = id ? editedOn(photo, id) : undefined;
  if (!id || wanted === undefined || !officialDecoder(id) || versionOf(id) === wanted) return null;
  return earlierVersion(id, wanted) === undefined ? { decoder: id, version: wanted } : null;
}

/** What Update processing notes on the photo: the version that runs. */
export function decodedByCurrent(photo: DecodedPhoto): string | undefined {
  const id = decoderOf(photo);
  return id ? note(id, versionOf(id)) : undefined;
}

/** What to note on a photo that holds no note as `edit` is stored for it, in place
 *  of `held`, or undefined for nothing. A virtual copy of an edited photo looks as
 *  its `master` does. */
export function noteForEdit(
  photo: DecodedPhoto,
  held: EditState | undefined,
  edit: EditState,
  master?: { photo: DecodedPhoto; edit: EditState | undefined },
): string | undefined {
  const id = decoderOf(photo);
  if (!id || photo.decodedAs !== undefined || !holdsEdits(edit)) return undefined;
  if (holdsEdits(held)) return note(id, unnamedVersionOf(id));
  if (master && holdsEdits(master.edit)) return master.photo.decodedAs ?? note(id, unnamedVersionOf(id));
  return officialDecoder(id) ? note(id, versionOf(id)) : id;
}

/** What an open notes on an edited photo: the version core last held where nothing
 *  is, and the one that runs where the note names none. Undefined for nothing. */
export function settledNote(photo: DecodedPhoto, edit: EditState | undefined): string | undefined {
  const id = decoderOf(photo);
  if (!id || !holdsEdits(edit)) return undefined;
  const noted = notedVersion(photo.decodedAs, id);
  if (noted === undefined) return note(id, unnamedVersionOf(id));
  return noted === null && officialDecoder(id) ? note(id, versionOf(id)) : undefined;
}
