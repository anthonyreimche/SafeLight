// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Offline copies: small linear copies of RAWs, for editing while the photos' folder
// is away (its drive is unplugged). A copy is the photo's entry in the develop-
// preview cache (raw-cache.ts), which Develop draws from whether the RAW is there or
// not, so an edit looks the same on both. Unlike a cached entry it stays until the
// person removes it. The cache is in this computer's own data on the desktop, and a
// catalogue kept on this computer (kept-here.ts) is what opens without its folder,
// so copies are made only for a project with one.

import type { CatalogPhoto } from "@/catalog/types";
import { settleCameraMatch } from "@/catalog/load-image";
import { normalizeRotation } from "@/catalog/orient";
import { isNativeFS } from "@/project/native-fs";
import { projectPassSignal, useProjectStore } from "@/project/project-store";
import { workerDeleteCachedPreview, workerDropKept, workerKeep, workerKept } from "@/raw/cache-bridge";
import { photoCacheKey, recallDecoderVerdicts } from "@/raw/photo-cache-key";
import { rawCacheGeneration } from "@/raw/raw-cache";
import { isRawFile } from "@/raw/raw-preview";
import { useCatalogStore } from "@/state/catalog-store";
import { fillEntries } from "./cache-pass";
import { settlePendingMetadata } from "./import-passes";

export interface OfflineCopiesOptions {
  /** Copies made so far, of those that had to be decoded. */
  onProgress?: (done: number, total: number) => void;
  /** Stops after the photos being decoded; the copies made stay. */
  signal?: AbortSignal;
}

/** What came of each photo asked for, by id. One not reached before a stop is in
 *  no list. */
export interface OfflineCopiesMade {
  made: string[];
  /** Its file couldn't be read or decoded. */
  failed: string[];
  notRaw: string[];
  /** It stopped because the disk took no more. */
  full: boolean;
}

export interface OfflineCopies {
  /** The open project's photos that have a copy, virtual copies included. */
  ids: string[];
  count: number;
  bytes: number;
  /** The copies of every other project. */
  elsewhere: { count: number; bytes: number };
}

/** How long a photo being decoded for something else is left before it is tried again. */
const BUSY_MS = 1000;

const isRaw = (photo: CatalogPhoto) => isRawFile({ name: photo.filename } as File);

/** The keys of the photo's copy as it is turned now, then as it was before a turn. */
function keysOf(photo: CatalogPhoto): string[] {
  return [0, 90, 180, 270].map((turn) =>
    photoCacheKey({ ...photo, rotation: normalizeRotation((photo.rotation ?? 0) + turn) }),
  );
}

/** Know what a leading decoder that checks files first answered about each photo, as
 *  its key depends on it. */
async function recallKeys(photos: readonly CatalogPhoto[]): Promise<void> {
  await Promise.all(photos.flatMap((photo) => recallDecoderVerdicts(photo) ?? []));
}

function photosOf(ids: readonly string[]): CatalogPhoto[] {
  const wanted = new Set(ids);
  return useCatalogStore.getState().photos.filter((photo) => wanted.has(photo.id));
}

/** Make offline copies of the photos `ids`. One the cache holds already is kept as
 *  it is; the rest are decoded, a few at a time, behind any photo being opened.
 *  Rejects where copies can't be made: in the browser, with no project open, on a
 *  catalogue not kept on this computer, or with the folder away. */
export async function makeOfflineCopies(
  ids: readonly string[],
  { onProgress, signal }: OfflineCopiesOptions = {},
): Promise<OfflineCopiesMade> {
  const { root, keptOnThisComputer, folderAway } = useProjectStore.getState();
  const project = projectPassSignal();
  if (!isNativeFS()) throw new Error("Offline copies need the desktop app.");
  if (!root || !project) throw new Error("No project is open.");
  if (folderAway) throw new Error("The project's folder isn't available.");
  if (!keptOnThisComputer) throw new Error("Offline copies need the project's catalogue to be kept on this computer.");

  const generation = rawCacheGeneration();
  const stop = signal ? AbortSignal.any([project, signal]) : project;
  // Without it the browser may drop the whole store when the disk runs low.
  await globalThis.navigator?.storage?.persist?.().catch(() => false);
  // A copy is drawn from the photo's record alone: its as-shot white balance too.
  await settlePendingMetadata(ids);

  const asked = photosOf(ids);
  const raws = asked.filter(isRaw);
  await recallKeys(raws);
  const byKey = new Map(raws.map((photo) => [photoCacheKey(photo), photo]));
  const held = new Set(await workerKeep([...byKey.keys()]));
  for (const key of held) {
    if (stop.aborted) break;
    await settleCameraMatch(byKey.get(key)!);
  }
  const todo = [...byKey].flatMap(([key, photo]) => (!held.has(key) && photo.fileHandle ? [photo] : []));
  const taken: CatalogPhoto[] = [];
  const failed: CatalogPhoto[] = [];
  const report = (more: number) => onProgress?.(taken.length + failed.length + more, todo.length);
  let left = todo;
  let full = false;
  report(0);
  while (left.length > 0 && !stop.aborted && !full) {
    const round = await fillEntries(left, {
      generation,
      signal: stop,
      keep: true,
      onProgress: (done) => done > 0 && report(done),
    });
    taken.push(...round.taken);
    failed.push(...round.failed);
    full = round.full;
    if (round.busy.length === 0) break;
    // Their entries come from the decodes under way, or are made once those end.
    await new Promise((resolve) => setTimeout(resolve, BUSY_MS));
    const written = new Set(await workerKeep(round.busy.map(photoCacheKey)));
    left = [];
    for (const photo of round.busy) {
      if (!written.has(photoCacheKey(photo))) {
        left.push(photo);
        continue;
      }
      taken.push(photo);
      report(0);
    }
  }

  // Settled by the decode, a key may differ from the one it was asked under.
  const has = new Set([...held, ...taken.map(photoCacheKey)]);
  const failedKeys = new Set(failed.map(photoCacheKey));
  const made = raws.filter((photo) => has.has(photoCacheKey(photo)));
  if (!project.aborted) await dropTurned(made);
  return {
    made: made.map((photo) => photo.id),
    failed: raws.flatMap((photo) =>
      !has.has(photoCacheKey(photo)) && (!photo.fileHandle || failedKeys.has(photoCacheKey(photo))) ? [photo.id] : [],
    ),
    notRaw: asked.flatMap((photo) => (isRaw(photo) ? [] : [photo.id])),
    full,
  };
}

/** Drop the copies `photos` had before they were turned, but for those another photo
 *  (a virtual copy turned another way) is drawn from. */
async function dropTurned(photos: readonly CatalogPhoto[]): Promise<void> {
  const inUse = new Set(useCatalogStore.getState().photos.filter(isRaw).map(photoCacheKey));
  const { here } = await workerKept();
  const kept = new Set(here.map((entry) => entry.key));
  const before = new Set(photos.flatMap(keysOf).filter((key) => kept.has(key) && !inUse.has(key)));
  await Promise.all([...before].map(workerDeleteCachedPreview));
}

/** The offline copies there are, and the disk space they take. */
export async function offlineCopies(): Promise<OfflineCopies> {
  const { here, elsewhere } = await workerKept();
  const kept = new Set(here.map((entry) => entry.key));
  const raws = kept.size === 0 ? [] : useCatalogStore.getState().photos.filter(isRaw);
  await recallKeys(raws);
  return {
    ids: raws.flatMap((photo) => (keysOf(photo).some((key) => kept.has(key)) ? [photo.id] : [])),
    count: here.length,
    bytes: here.reduce((sum, entry) => sum + entry.bytes, 0),
    elsewhere,
  };
}

/** Remove the copies of the photos `ids`, or every one of the open project's. What
 *  Safelight cached by itself stays. */
export async function removeOfflineCopies(ids?: readonly string[]): Promise<void> {
  if (ids === undefined) return workerDropKept(false);
  const raws = photosOf(ids).filter(isRaw);
  await recallKeys(raws);
  const { here } = await workerKept();
  const kept = new Set(here.map((entry) => entry.key));
  const doomed = new Set(raws.flatMap(keysOf).filter((key) => kept.has(key)));
  await Promise.all([...doomed].map(workerDeleteCachedPreview));
}

/** Remove the copies of every project, those of folders that are gone too. */
export function removeEveryOfflineCopy(): Promise<void> {
  return workerDropKept(true);
}
