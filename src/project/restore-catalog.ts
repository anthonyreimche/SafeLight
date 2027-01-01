// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Goes back to a saved catalogue (saved-catalogs.ts). The ratings and edits it holds
// come back; what is known of the files since doesn't go: a photo renamed stays where
// it is, one added since stays with its edits, and one removed since comes back. The
// catalogue replaced is saved first with every file that changes (catalog-swap.ts),
// so the restore is undone by restoring that one.
//
// What was edited is stamped as changed now: to another window or computer that meets
// this catalogue later, going back is the newest change, not an old one.

import { pixelFile } from "@/catalog/pixel-layers";
import type { EditState, StoredPhoto } from "@/catalog/types";
import { catalogText } from "./catalog-json";
import {
  CatalogSwapError,
  dataFileOwner,
  folderWatch,
  lockForSwap,
  readIfThere,
  swapCatalog,
  type FileChange,
  type SwapBridge,
} from "./catalog-swap";
import { CATALOG, catalogIdOf, openSavedCopy, type OpenedCatalog } from "./catalog-file";
import { CATALOG_VERSION } from "./catalog-errors";
import {
  ChangeClock,
  changedGroups,
  latest,
  sameValue,
  stampAll,
  takeGroup,
  type ChangeStamps,
  type PhotoStamps,
} from "./change-stamps";
import { recoverInterruptedMove } from "./before-merge";
import { fileTimestamp } from "./fs";
import { stripSlash } from "./kept-match";
import { namesFoldCase, pathKey } from "./reattach";
import type { SavedCopy } from "./saved-catalogs";

export interface RestoredCatalog {
  photos: StoredPhoto[];
  edits: EditState[];
  removed: string[];
  changed: ChangeStamps;
  /** The photos in both whose rating, edit or another thing of the person's goes back. */
  goBack: Set<string>;
  /** The photos removed since, which come back. */
  comeBack: Set<string>;
  /** The photos added since, which stay. */
  stay: Set<string>;
  /** The photos whose edit is the saved one's, so its data files go along. */
  editsFromSaved: Set<string>;
}

/** An edit with nothing done to the photo yet (its first step alone) counts as none. */
const worked = (edit: EditState | undefined) => (edit && edit.stack.length > 1 ? edit : undefined);

/** `saved` as its photo is now: where the file is and what it holds, from `now`. */
function onFileNow(saved: StoredPhoto, now: StoredPhoto): StoredPhoto {
  const record = { ...saved };
  for (const group of ["location", "file", "decodeError", "created"] as const) takeGroup(record, now, group);
  const turned = ((saved.rotation ?? 0) - (now.rotation ?? 0)) % 180 !== 0;
  if (now.width > 0 && now.height > 0) {
    record.width = turned ? now.height : now.width;
    record.height = turned ? now.width : now.height;
  }
  return record;
}

/** The catalogue a restore of `saved` over `current` (null: none that can be read)
 *  leaves. A photo whose saved edit can't be read (`unreadEdits`) keeps the one it
 *  has. Pure. */
export function restoredCatalog(
  saved: OpenedCatalog["file"],
  current: OpenedCatalog["file"] | null,
  unreadEdits: ReadonlySet<string> = new Set(),
): RestoredCatalog {
  const foldCase = namesFoldCase();
  const fileKey = ({ relPath, fileSize }: StoredPhoto) => `${pathKey(relPath, foldCase)}\n${fileSize}`;
  const held = new Map(current?.photos.map((photo) => [photo.id, photo]));
  const heldEdits = new Map(current?.edits.map((edit) => [edit.photoId, edit]));
  const heldStamps = current?.changed ?? { photos: {}, edits: {} };
  const clock = new ChangeClock("restore");
  for (const stamps of Object.values(heldStamps.photos)) clock.observe(latest(stamps));
  for (const stamp of Object.values(heldStamps.edits)) clock.observe(stamp);
  const now = clock.next();

  const photos = new Map<string, StoredPhoto>();
  const edits = new Map<string, EditState>();
  const changed: ChangeStamps = { photos: {}, edits: {} };
  const goBack = new Set<string>();
  const comeBack = new Set<string>();
  const stay = new Set<string>();
  const editsFromSaved = new Set<string>();
  const savedEdits = new Map(saved.edits.map((edit) => [edit.photoId, edit]));

  for (const photo of saved.photos) {
    const { id } = photo;
    const mine = held.get(id);
    const edit = savedEdits.get(id);
    if (!mine) {
      const { previewEdit: _edit, previewRotation: _rotation, ...record } = photo;
      photos.set(id, record);
      if (edit) edits.set(id, edit);
      changed.photos[id] = stampAll(now);
      if (edit) changed.edits[id] = now;
      comeBack.add(id);
      editsFromSaved.add(id);
      continue;
    }
    // The preview on disk shows the photo as it was before the restore.
    const record: StoredPhoto = {
      ...onFileNow(photo, mine),
      previewEdit: mine.previewEdit,
      previewRotation: mine.previewRotation ?? mine.rotation ?? 0,
    };
    photos.set(id, record);
    const groups = changedGroups(mine, record);
    const stamps: PhotoStamps = { ...heldStamps.photos[id] };
    for (const group of groups) stamps[group] = now;
    if (Object.keys(stamps).length > 0) changed.photos[id] = stamps;

    const myEdit = heldEdits.get(id);
    const sameEdit = unreadEdits.has(id) || sameValue(worked(edit), worked(myEdit));
    const kept = sameEdit ? myEdit : edit;
    if (kept) edits.set(id, kept);
    const stamp = sameEdit ? heldStamps.edits[id] : now;
    if (kept && stamp) changed.edits[id] = stamp;
    if (!sameEdit) editsFromSaved.add(id);
    if (groups.length > 0 || !sameEdit) goBack.add(id);
  }

  // One file has one record: a photo removed since and imported again is the one that
  // comes back, and its virtual copies made since follow it.
  const byFile = new Map([...photos.values()].filter((photo) => !photo.copyOf).map((photo) => [fileKey(photo), photo.id]));
  const standsFor = new Map<string, string>();
  for (const photo of current?.photos ?? []) {
    if (photos.has(photo.id) || photo.copyOf) continue;
    const same = byFile.get(fileKey(photo));
    if (same !== undefined && comeBack.has(same)) standsFor.set(photo.id, same);
  }
  for (const photo of current?.photos ?? []) {
    const { id } = photo;
    if (photos.has(id) || standsFor.has(id)) continue;
    const master = photo.copyOf === undefined ? undefined : standsFor.get(photo.copyOf);
    photos.set(id, master === undefined ? photo : { ...photo, copyOf: master });
    const edit = heldEdits.get(id);
    if (edit) edits.set(id, edit);
    if (heldStamps.photos[id]) changed.photos[id] = heldStamps.photos[id];
    if (edit && heldStamps.edits[id]) changed.edits[id] = heldStamps.edits[id];
    stay.add(id);
  }

  const heldPaths = new Set([...photos.values()].map((photo) => photo.relPath));
  const removed = [...new Set([...(saved.removed ?? []), ...(current?.removed ?? [])])].filter((path) => !heldPaths.has(path));
  return {
    photos: [...photos.values()],
    edits: [...edits.values()],
    removed,
    changed,
    goBack,
    comeBack,
    stay,
    editsFromSaved,
  };
}

export interface RestorePlan {
  /** How many photos go back to what they were, come back, and stay though they
   *  were added since. */
  goBack: number;
  comeBack: number;
  stay: number;
  /** How many of its entries can't be read. */
  skipped: number;
}

async function openBoth(fs: SwapBridge, sl: string, bytes: Uint8Array) {
  const saved = openSavedCopy(bytes);
  if (!saved) throw new CatalogSwapError("unreadable", "the saved catalogue is damaged");
  const before = (await readIfThere(fs, `${sl}/${CATALOG}`))?.data ?? null;
  const current = before && openSavedCopy(before);
  return { saved, before, current };
}

/** What restoring the saved catalogue `bytes` in the working dir `sl` would do.
 *  Writes nothing. */
export async function planRestore(fs: SwapBridge, sl: string, bytes: Uint8Array): Promise<RestorePlan> {
  const { saved, current } = await openBoth(fs, stripSlash(sl), bytes);
  const { goBack, comeBack, stay } = restoredCatalog(saved.file, current?.file ?? null, saved.unreadEdits);
  return { goBack: goBack.size, comeBack: comeBack.size, stay: stay.size, skipped: saved.skipped };
}

/** The data files of the photos whose edit is the saved one's, as they were saved
 *  with it. A file only the catalogue replaced has is removed when `files` holds
 *  every one the saved one had. A pixel layer's are filed under its photo's
 *  original, whichever copy's edit names them, and hold what their name says: every
 *  one comes back and none goes. */
async function dataFileChanges(
  fs: SwapBridge,
  sl: string,
  files: NonNullable<SavedCopy["files"]>,
  { photos, editsFromSaved }: RestoredCatalog,
): Promise<FileChange[]> {
  const ownerOf = dataFileOwner(photos);
  const namesIn = async (dir: string) =>
    (await fs.list(`${dir}/blobs`)).flatMap(({ name, kind }) => (kind === "file" ? [`blobs/${name}`] : []));
  const restored = (rel: string) => {
    const owner = ownerOf(rel);
    return owner !== undefined && editsFromSaved.has(owner);
  };
  const saved = (await namesIn(files.dir)).filter((rel) => restored(rel) || (pixelFile(rel) && ownerOf(rel) !== undefined));
  const changes = saved.map((rel): FileChange => ({ rel, data: async () => (await fs.read(`${files.dir}/${rel}`)).data }));
  if (!files.whole) return changes;
  const held = new Set(saved);
  const extra = (await namesIn(sl)).filter((rel) => restored(rel) && !held.has(rel) && !pixelFile(rel));
  return [...changes, ...extra.map((rel): FileChange => ({ rel, data: async () => null }))];
}

/** Restore the saved catalogue `bytes` (readSavedCopy), with the data files saved
 *  with it, in the working dir `sl`, which no one may have open. Rejects with the
 *  catalogue there as it was, or, when its drive went away meanwhile, with it put
 *  right by its next open. Returns the photos whose edit changed. */
export async function restoreCatalog(
  fs: SwapBridge,
  workingDir: string,
  bytes: Uint8Array,
  files: SavedCopy["files"],
): Promise<string[]> {
  const sl = stripSlash(workingDir);
  const stillThere = await folderWatch(fs, sl);
  await stillThere();
  const held = await lockForSwap(fs, sl);
  const stillOurs = async () => {
    await stillThere();
    await held?.stillHeld();
  };
  try {
    if (await recoverInterruptedMove(fs, sl)) console.warn("[project] an earlier change of the catalogue was undone first");
    const { saved, before, current } = await openBoth(fs, sl, bytes);
    const restored = restoredCatalog(saved.file, current?.file ?? null, saved.unreadEdits);
    const { photos, edits, removed, changed } = restored;
    const text = catalogText({
      ...current?.extra,
      ...saved.extra,
      version: CATALOG_VERSION,
      id: catalogIdOf(current?.file ?? saved.file),
      photos,
      edits,
      removed,
      changed,
    });
    const changes = files ? await dataFileChanges(fs, sl, files, restored) : [];
    const catalog = new TextEncoder().encode(text);
    await swapCatalog(fs, sl, { time: fileTimestamp(), why: "restore", changes, before, catalog, stillOurs });
    return [...restored.editsFromSaved];
  } finally {
    await held?.release();
  }
}
