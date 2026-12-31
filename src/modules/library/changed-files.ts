// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Files another program changed while their project was closed (#496). The open's
// folder listing gives each file's size and when it was last written; compared
// with what the catalogue keeps of its last read, they name the few files worth
// reading, without touching the rest. A listing without them (the browser build,
// a library source) finds nothing.
//
// A new time alone is weak evidence: a folder copied or restored, a drive synced
// again or a change of time zone gives one to every file at once. So a file of the
// same size is only looked into, against the hash kept of it, and a folder touched
// as a whole costs at most CHECKS_PER_OPEN reads an open.

import { awaitsRead, TIME_GRAIN, writtenSince } from "@/catalog/file-revision";
import type { CatalogPhoto } from "@/catalog/types";
import { nativeModifiedOf } from "@/project/native-fs";
import { photoById, useCatalogStore } from "@/state/catalog-store";
import { readFilesAgain } from "./read-files-again";

/** The most files of an unchanged size one open reads. The rest keep the time
 *  they had, so later opens go on with them. */
export const CHECKS_PER_OPEN = 100;

/** How many files must change alike before one cause is taken for all of them. */
const TOGETHER = 20;

const QUARTER_HOUR = 15 * 60_000;
/** The furthest apart two time zones are, in quarter hours. */
const ZONE_SPAN = 26 * 4;

export interface ClosedChanges {
  /** Another size: something else for certain. */
  resaved: CatalogPhoto[];
  /** The same size, written since: what they hold decides. The latest first, one
   *  photo per file. */
  touched: CatalogPhoto[];
  /** Another time that says nothing about what the file holds. */
  restamped: CatalogPhoto[];
}

/** The clock change, in quarter hours, that would explain a file read at one time
 *  now being listed at another; null when none would. Drives formatted as FAT keep
 *  local time, and some network drives and copies do. */
function clockShift(photo: CatalogPhoto, modified: number): number | null {
  if (photo.fileModified === undefined) return null;
  const moved = modified - photo.fileModified;
  const quarters = Math.round(moved / QUARTER_HOUR);
  const exact = Math.abs(moved - quarters * QUARTER_HOUR) <= TIME_GRAIN;
  return exact && quarters !== 0 && Math.abs(quarters) <= ZONE_SPAN ? quarters : null;
}

function countBy<T>(items: readonly T[], keyOf: (item: T) => string | number | null): Map<string | number, number> {
  const counts = new Map<string | number, number>();
  for (const item of items) {
    const key = keyOf(item);
    if (key !== null) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/** What the listing says of the files of `photos`, as the open attached them. */
export function changesWhileClosed(photos: readonly CatalogPhoto[]): ClosedChanges {
  const listed = photos.flatMap((photo) => {
    const modified = nativeModifiedOf(photo.fileHandle);
    return modified === undefined ? [] : [{ photo, modified }];
  });
  const resaved = listed.filter(({ photo }) => awaitsRead(photo)).map(({ photo }) => photo);
  const written = listed.filter(({ photo, modified }) => !awaitsRead(photo) && writtenSince(photo, modified));

  // Counted in files, so copies don't weigh in.
  const files = listed.filter(({ photo }) => !photo.copyOf);
  const writtenFiles = written.filter(({ photo }) => !photo.copyOf);
  const shifts = countBy(writtenFiles, ({ photo, modified }) => clockShift(photo, modified));
  const byClock = ({ photo, modified }: (typeof listed)[number]) => {
    const shift = clockShift(photo, modified);
    return shift !== null && (shifts.get(shift) ?? 0) >= TOGETHER;
  };

  const unexplained = writtenFiles.filter((entry) => !byClock(entry));
  const inFolder = countBy(files, ({ photo }) => photo.folder);
  const writtenInFolder = countBy(unexplained, ({ photo }) => photo.folder);
  const most = (some = 0, all = 0) => some >= TOGETHER && some > all / 2;
  const wholeProject = most(unexplained.length, files.length);
  const asAWhole = ({ folder }: CatalogPhoto) =>
    wholeProject || most(writtenInFolder.get(folder), inFolder.get(folder));

  const touched = new Map<string, (typeof listed)[number]>();
  const restamped: CatalogPhoto[] = [];
  for (const entry of written) {
    const { photo } = entry;
    // Without a hash, only reading a file and taking it for changed is left, and
    // nothing speaks for that where its whole folder has new times.
    if (byClock(entry) || (photo.fileHash === undefined && asAWhole(photo))) restamped.push(photo);
    else if (!touched.has(photo.copyOf ?? photo.id)) touched.set(photo.copyOf ?? photo.id, entry);
  }
  return {
    resaved,
    touched: [...touched.values()]
      .sort((a, b) => b.modified - a.modified)
      .slice(0, CHECKS_PER_OPEN)
      .map(({ photo }) => photo),
    restamped,
  };
}

/** Bring the photos of changed files up to date, and only those: each gets its
 *  preview, its metadata and a new fileRevision, with every virtual copy of it.
 *  Background work, stopped by the project's `signal`; what it didn't get to is
 *  found again by the next open. */
export async function refreshChangedFiles(
  { resaved, touched, restamped }: ClosedChanges,
  signal?: AbortSignal,
): Promise<void> {
  if (signal?.aborted) return;
  try {
    if (restamped.length > 0) await keepTimes(restamped);
  } catch (error) {
    console.warn("[import] the new times of unchanged files weren't kept:", error);
  }
  if (resaved.length > 0) await readFilesAgain(resaved, signal, { background: true });
  if (touched.length > 0 && !signal?.aborted)
    await readFilesAgain(touched, signal, { background: true, ifChanged: true });
}

async function keepTimes(photos: readonly CatalogPhoto[]): Promise<void> {
  const { photos: held, relocatePhotos } = useCatalogStore.getState();
  await relocatePhotos(
    photos.flatMap((photo) => {
      const current = photoById(held, photo.id);
      return current ? [{ ...current, fileModified: nativeModifiedOf(photo.fileHandle) }] : [];
    }),
  );
}
