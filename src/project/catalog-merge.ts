// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Brings two catalogues of one folder together: the one a computer kept for itself
// and the folder's own, from what both held when they parted. Each change is judged
// on its own (a rating, a flag, an edit history), as the change stamps group them:
// where one side changed it, that side's is taken; where both did, the side the
// person picked. A photo one side removed and the other worked on since stays. What
// can't be settled without losing work isn't: a photo each side imported for itself
// and worked on is kept as the folder's, with this computer's as its virtual copy.
// Pure: nothing is read or written.

import type { EditState, StoredPhoto } from "@/catalog/types";
import { mergeKeywords } from "@/git/merge";
import type { CatalogFile } from "./catalog-file";
import {
  changedGroups,
  newer,
  PHOTO_GROUPS,
  sameValue,
  takeGroup,
  type ChangeStamp,
  type ChangeStamps,
  type PhotoGroup,
  type PhotoStamps,
} from "./change-stamps";
import { namesFoldCase, pathKey } from "./reattach";

export type MergeSide = "here" | "folder";

/** What the merge takes of a catalogue. */
export type MergeInput = Pick<CatalogFile, "photos" | "edits" | "removed"> & { changed: ChangeStamps };

/** How many photos a side changed since the two parted, as the person would count. */
export interface SideChanges {
  edited: number;
  added: number;
  removed: number;
}

export interface CatalogMerge {
  photos: StoredPhoto[];
  edits: EditState[];
  removed: string[];
  changed: ChangeStamps;
  /** The photos whose edit is this computer's, so its data files (masks) go along. */
  editsFromHere: Set<string>;
  /** The photos whose grid preview is this computer's. */
  previewsFromHere: Set<string>;
  here: SideChanges;
  folder: SideChanges;
  /** The file names of the photos both sides changed the same thing of. */
  clashes: string[];
}

export interface MergeOptions {
  /** What both held when they parted; null when that wasn't kept, and the change
   *  stamps after `splitAt` tell instead. */
  base: MergeInput | null;
  splitAt: number;
  here: MergeInput;
  folder: MergeInput;
  /** Whose change stays where both changed the same thing. */
  prefer: MergeSide;
}

/** What the app works out by itself or reads from the file, so neither side's is a
 *  choice of the person's: the newer is taken. */
const DERIVED: ReadonlySet<PhotoGroup> = new Set(["location", "file", "decodeError", "fileReading", "decodedAs", "created"]);

/** Whether what differs in `group` between two versions of a photo was worked out by
 *  the app. The shape is the person's only when they turned the photo: the frame
 *  size alone is read from the file. */
const isDerived = (group: PhotoGroup, a: StoredPhoto, b: StoredPhoto) =>
  DERIVED.has(group) || (group === "shape" && (a.rotation ?? 0) === (b.rotation ?? 0));

/** An edit with nothing done to the photo yet (its first step alone) counts as none. */
const worked = (edit: EditState | undefined) => (edit && edit.stack.length > 1 ? edit : undefined);

const hasWork = (photo: StoredPhoto, edit: EditState | undefined) =>
  worked(edit) !== undefined ||
  photo.rating > 0 ||
  photo.flag !== "none" ||
  photo.colorLabel !== "none" ||
  photo.keywords.length > 0;

class Side {
  readonly photos: Map<string, StoredPhoto>;
  readonly edits: Map<string, EditState>;
  readonly removed: Set<string>;
  readonly stamps: ChangeStamps;
  readonly changes: SideChanges = { edited: 0, added: 0, removed: 0 };
  private readonly base: Side | null;
  private readonly splitAt: number;

  constructor(input: MergeInput, base: Side | null, splitAt: number) {
    this.photos = new Map(input.photos.map((photo) => [photo.id, photo]));
    this.edits = new Map(input.edits.map((edit) => [edit.photoId, edit]));
    this.removed = new Set(input.removed);
    this.stamps = input.changed;
    this.base = base;
    this.splitAt = splitAt;
  }

  private since(stamp: ChangeStamp | undefined): boolean {
    return stamp !== undefined && stamp[0] > this.splitAt;
  }

  /** The groups of `id`'s record this side changed since the two parted. */
  groups(id: string): Set<PhotoGroup> {
    const photo = this.photos.get(id)!;
    const before = this.base?.photos.get(id);
    if (before) return new Set(changedGroups(before, photo));
    return new Set(PHOTO_GROUPS.filter((group) => this.since(this.stamps.photos[id]?.[group])));
  }

  editChanged(id: string): boolean {
    if (this.base) return !sameValue(worked(this.edits.get(id)), worked(this.base.edits.get(id)));
    return this.since(this.stamps.edits[id]);
  }

  /** Whether the person did something to the photo since the two parted. */
  workedOn(id: string): boolean {
    const photo = this.photos.get(id)!;
    const before = this.base?.photos.get(id);
    return this.editChanged(id) || [...this.groups(id)].some((group) => !isDerived(group, before ?? photo, photo));
  }
}

export function mergeCatalogs({ base, splitAt, here, folder, prefer }: MergeOptions): CatalogMerge {
  const parted = base ? new Side(base, null, splitAt) : null;
  const sides = { here: new Side(here, parted, splitAt), folder: new Side(folder, parted, splitAt) };
  const photos = new Map<string, StoredPhoto>();
  const edits = new Map<string, EditState>();
  const changed: ChangeStamps = { photos: {}, edits: {} };
  const editsFromHere = new Set<string>();
  const previewsFromHere = new Set<string>();
  const clashes = new Set<string>();

  const takeWhole = (side: MergeSide, id: string) => {
    const { photos: from, edits: fromEdits, stamps } = sides[side];
    photos.set(id, from.get(id)!);
    const edit = fromEdits.get(id);
    if (edit) edits.set(id, edit);
    if (stamps.photos[id]) changed.photos[id] = stamps.photos[id];
    if (edit && stamps.edits[id]) changed.edits[id] = stamps.edits[id];
    if (side === "here") {
      editsFromHere.add(id);
      previewsFromHere.add(id);
    }
  };

  const mergeBoth = (id: string) => {
    const mine = sides.here.photos.get(id)!;
    const theirs = sides.folder.photos.get(id)!;
    const mineChanged = sides.here.groups(id);
    const theirsChanged = sides.folder.groups(id);
    const mineStamps = sides.here.stamps.photos[id];
    const theirsStamps = sides.folder.stamps.photos[id];
    let clash = false;

    const pick = (iDid: boolean, theyDid: boolean): MergeSide => {
      if (iDid !== theyDid) return iDid ? "here" : "folder";
      clash = true;
      return prefer;
    };

    const mineEdit = sides.here.edits.get(id);
    const theirsEdit = sides.folder.edits.get(id);
    const editSide = sameValue(worked(mineEdit), worked(theirsEdit))
      ? "folder"
      : pick(sides.here.editChanged(id), sides.folder.editChanged(id));
    const edit = editSide === "here" ? mineEdit : theirsEdit;
    const editStamp = sides[editSide].stamps.edits[id];
    if (edit) edits.set(id, edit);
    if (edit && editStamp) changed.edits[id] = editStamp;
    if (editSide === "here") editsFromHere.add(id);

    const differ = new Set(changedGroups(theirs, mine));
    const record: StoredPhoto = { ...theirs };
    const stamps: PhotoStamps = {};
    const from = new Map<PhotoGroup, MergeSide>();
    for (const group of PHOTO_GROUPS) {
      let side: MergeSide = "folder";
      if (differ.has(group)) {
        if (isDerived(group, mine, theirs) && mineChanged.has(group) === theirsChanged.has(group))
          side = newer(mineStamps?.[group], theirsStamps?.[group]) ? "here" : "folder";
        else if (group === "keywords" && mineChanged.has(group) === theirsChanged.has(group))
          record.keywords = mergeKeywords(parted?.photos.get(id)?.keywords ?? [], mine.keywords, theirs.keywords);
        else side = pick(mineChanged.has(group), theirsChanged.has(group));
      }
      from.set(group, side);
      if (side === "here") takeGroup(record, mine, group);
      const stamp = (side === "here" ? mineStamps : theirsStamps)?.[group];
      if (stamp) stamps[group] = stamp;
    }
    // The grid preview shows the edit, turned as the photo is.
    if (editSide === "here" || from.get("shape") === "here") {
      previewsFromHere.add(id);
      record.previewEdit = mine.previewEdit;
      record.previewRotation = mine.previewRotation;
    }
    photos.set(id, record);
    if (Object.keys(stamps).length > 0) changed.photos[id] = stamps;
    if (differ.size > 0 || !sameValue(worked(mineEdit), worked(theirsEdit))) {
      if (sides.here.workedOn(id)) sides.here.changes.edited++;
      if (sides.folder.workedOn(id)) sides.folder.changes.edited++;
    }
    if (clash) clashes.add(theirs.filename);
  };

  /** A photo only `side` holds: made there, or removed from the other since. */
  const settleAlone = (side: MergeSide, id: string) => {
    const other = side === "here" ? "folder" : "here";
    const photo = sides[side].photos.get(id)!;
    const removedThere = parted
      ? parted.photos.has(id)
      : sides[other].removed.has(photo.relPath) && !sides[side].workedOn(id);
    if (!removedThere) {
      sides[side].changes.added++;
      takeWhole(side, id);
      return;
    }
    sides[other].changes.removed++;
    if (!sides[side].workedOn(id)) return;
    sides[side].changes.edited++;
    takeWhole(side, id);
  };

  for (const id of sides.folder.photos.keys()) {
    if (sides.here.photos.has(id)) mergeBoth(id);
    else settleAlone("folder", id);
  }
  for (const id of sides.here.photos.keys()) if (!sides.folder.photos.has(id)) settleAlone("here", id);

  // A virtual copy kept needs its master, though the other side removed it.
  for (const { copyOf } of [...photos.values()]) {
    if (!copyOf || photos.has(copyOf)) continue;
    const side = sides.folder.photos.has(copyOf) ? "folder" : sides.here.photos.has(copyOf) ? "here" : null;
    if (side) takeWhole(side, copyOf);
  }

  // One file each side imported for itself has a record of each: an open would keep
  // one and drop the other, with its edits.
  const foldCase = namesFoldCase();
  const byFile = new Map<string, StoredPhoto>();
  const standsFor = new Map<string, string>();
  for (const photo of [...photos.values()]) {
    if (photo.copyOf) continue;
    const key = pathKey(photo.relPath, foldCase);
    const first = byFile.get(key);
    const oneSideEach =
      first &&
      !(sides.here.photos.has(first.id) && sides.here.photos.has(photo.id)) &&
      !(sides.folder.photos.has(first.id) && sides.folder.photos.has(photo.id));
    if (!oneSideEach) {
      if (!first) byFile.set(key, photo);
      continue;
    }
    // The folder's come first in `photos`, so `first` is the folder's.
    const kept = hasWork(photo, edits.get(photo.id)) && !hasWork(first, edits.get(first.id)) ? photo : first;
    const other = kept === photo ? first : photo;
    byFile.set(key, kept);
    standsFor.set(other.id, kept.id);
    if (hasWork(other, edits.get(other.id))) {
      photos.set(other.id, { ...other, copyOf: kept.id, copyName: "copy" });
      continue;
    }
    photos.delete(other.id);
    edits.delete(other.id);
    delete changed.photos[other.id];
    delete changed.edits[other.id];
    editsFromHere.delete(other.id);
    previewsFromHere.delete(other.id);
  }
  for (const [id, photo] of photos) {
    const master = photo.copyOf === undefined ? undefined : standsFor.get(photo.copyOf);
    if (master !== undefined) photos.set(id, { ...photo, copyOf: master });
  }

  const heldPaths = new Set([...photos.values()].flatMap((photo) => (photo.copyOf ? [] : [photo.relPath])));
  const removed = [...new Set([...sides.folder.removed, ...sides.here.removed])].filter((path) => {
    if (heldPaths.has(path)) return false;
    // Taken back into the catalogue, or its file deleted, on the side without it.
    return !parted?.removed.has(path) || (sides.here.removed.has(path) && sides.folder.removed.has(path));
  });

  return {
    photos: [...photos.values()],
    edits: [...edits.values()].filter((edit) => photos.has(edit.photoId)),
    removed,
    changed,
    editsFromHere,
    previewsFromHere,
    here: sides.here.changes,
    folder: sides.folder.changes,
    clashes: [...clashes],
  };
}
