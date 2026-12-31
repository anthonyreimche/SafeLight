// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The saved catalogues of a project, for the person to return to one
// (restore-catalog.ts):
//   • what a restore, a move back or a merge replaced, beside catalog.json
//     (before-merge.ts), and damaged ones put aside (catalog-file.ts). These stay
//     until the person deletes them, however many there are and however old: each may
//     be the only one that holds some work;
//   • the backups of the last three sessions that changed something. A newer session
//     takes the oldest's place;
//   • this computer's catalogues that were moved back into the folder, and what was
//     saved beside them. The Stored catalogues list deletes those.

import { sha256, type ReplacedBy } from "./before-merge";
import { BACKUP, CATALOG, OLDER_BACKUPS, openSavedCopy, type OpenedCatalog } from "./catalog-file";
import { CatalogTooNewError } from "./catalog-errors";
import { CatalogSwapError, readIfThere } from "./catalog-swap";
import { latest } from "./change-stamps";
import { movedBackCatalogs, stripSlash, type MatchBridge } from "./kept-match";
import type { NativeFsBridge } from "@/extensions/api/native-bridge";

/** Why a catalogue was saved: a session backed it up as it opened it, it was damaged,
 *  this computer's was moved back to the folder, or something replaced it. */
export type SavedWhy = ReplacedBy | "session" | "damaged" | "movedBack";

export interface SavedCopy {
  path: string;
  why: SavedWhy;
  /** When it was saved, in ms; a session's backup, when it last changed. */
  at: number;
  bytes: number;
  /** The SHA-256 of its file. */
  hash: string;
  /** How many photos it holds; null when that can't be read. */
  photos: number | null;
  /** Whether it can be restored: it holds nothing that can be used ("damaged"), or a
   *  newer Safelight saved it. */
  state: "ok" | "damaged" | "tooNew";
  /** The folder with the photos' data files saved with it (blobs/), and whether that
   *  holds every one, or only those that were replaced; null when none were. */
  files: { dir: string; whole: boolean } | null;
  /** Whether it is the person's to delete here. */
  deletable: boolean;
}

type SavedBridge = MatchBridge & Pick<NativeFsBridge, "remove">;

const REPLACED = /^catalog\.before-(merge|restore)-(.+)\.json$/;
const DAMAGED = /^catalog\.(?:bak\.)?corrupt-(.+)\.json$/;

/** The time in a name made with fileTimestamp, or null. */
function timeIn(stamp: string): number | null {
  const at = Date.parse(stamp.replace(/^(\d{4}-\d\d-\d\dT\d\d)-(\d\d)-(\d\d)-(\d{3}Z)$/, "$1:$2:$3.$4"));
  return Number.isNaN(at) ? null : at;
}

/** When a catalogue last changed, in ms: its newest change stamp, step of an edit or
 *  import; 0 when it holds none. */
export function lastChange({ photos, edits, changed }: OpenedCatalog["file"]): number {
  let last = 0;
  const seen = (at: number | undefined) => {
    if (at !== undefined && at > last) last = at;
  };
  for (const stamps of Object.values(changed.photos)) seen(latest(stamps)?.[0]);
  for (const [at] of Object.values(changed.edits)) seen(at);
  for (const { stack } of edits) seen(stack.at(-1)?.timestamp);
  for (const { dateImported } of photos) seen(dateImported);
  return last;
}

/** Read the saved catalogue at `path`; null when it is gone. */
async function savedCopy(
  fs: SavedBridge,
  path: string,
  why: SavedWhy,
  { at, files = null, deletable = false }: { at: number | null; files?: SavedCopy["files"]; deletable?: boolean },
): Promise<SavedCopy | null> {
  const read = await readIfThere(fs, path);
  if (!read) return null;
  const { data, mtimeMs } = read;
  const copy = { path, why, at: at ?? Math.round(mtimeMs), bytes: data.length, hash: await sha256(data), files, deletable };
  try {
    const opened = openSavedCopy(data);
    if (!opened) return { ...copy, photos: null, state: "damaged" };
    // A backup is copied from name to name, so its file's time isn't its own.
    const changed = why === "session" ? lastChange(opened.file) : 0;
    return { ...copy, at: changed || copy.at, photos: opened.file.photos.length, state: "ok" };
  } catch (error) {
    if (error instanceof CatalogTooNewError) return { ...copy, photos: null, state: "tooNew" };
    throw error;
  }
}

/** What was saved in the working dir `sl` as something replaced its catalogue. */
async function replacedIn(fs: SavedBridge, sl: string, names: ReadonlySet<string>): Promise<(SavedCopy | null)[]> {
  const copies: (SavedCopy | null)[] = [];
  for (const name of names) {
    const [, why, time] = REPLACED.exec(name) ?? [];
    if (!time) continue;
    const dir = `before-${why}-${time}`;
    const files = names.has(dir) ? { dir: `${sl}/${dir}`, whole: false } : null;
    copies.push(await savedCopy(fs, `${sl}/${name}`, why as ReplacedBy, { at: timeIn(time), files, deletable: true }));
  }
  return copies;
}

const namesIn = async (fs: SavedBridge, dir: string) => new Set((await fs.list(dir)).map((entry) => entry.name));

/** The saved catalogues of the project whose working dir is `sl`, newest first.
 *  `rootPath` is its folder, and `base` the separate catalogue location; null for
 *  none. One that can't be read right now rejects. */
export async function listSavedCopies(
  fs: SavedBridge,
  { sl, rootPath, base }: { sl: string; rootPath: string | null; base: string | null },
): Promise<SavedCopy[]> {
  const dir = stripSlash(sl);
  const names = await namesIn(fs, dir);
  const copies = await replacedIn(fs, dir, names);
  for (const name of names) {
    const damaged = DAMAGED.exec(name);
    if (damaged) copies.push(await savedCopy(fs, `${dir}/${name}`, "damaged", { at: timeIn(damaged[1]), deletable: true }));
  }
  for (const name of [BACKUP, ...OLDER_BACKUPS])
    if (names.has(name)) copies.push(await savedCopy(fs, `${dir}/${name}`, "session", { at: null }));
  for (const moved of rootPath === null ? [] : await movedBackCatalogs(fs, rootPath, base)) {
    const from = stripSlash(moved.dir);
    if (from === dir) continue;
    copies.push(
      await savedCopy(fs, `${from}/${CATALOG}`, "movedBack", { at: moved.at, files: { dir: from, whole: true } }),
      ...(await replacedIn(fs, from, await namesIn(fs, from))).map((copy) => copy && { ...copy, deletable: false }),
    );
  }
  return copies.filter((copy) => copy !== null).sort((a, b) => b.at - a.at);
}

/** The file of a saved catalogue the person was shown. A restore works from these
 *  bytes: saving the open project first may write over a session's backup. A backup
 *  that a session begun since moved down a place is found there. */
export async function readSavedCopy(
  fs: Pick<NativeFsBridge, "read">,
  { path, hash, why }: Pick<SavedCopy, "path" | "hash" | "why">,
): Promise<Uint8Array> {
  const dir = path.slice(0, path.lastIndexOf("/"));
  const places = why === "session" ? [path, ...[BACKUP, ...OLDER_BACKUPS].map((name) => `${dir}/${name}`)] : [path];
  for (const place of places) {
    const read = await readIfThere(fs, place);
    if (read && (await sha256(read.data)) === hash) return read.data;
  }
  throw new CatalogSwapError("changed", "the saved catalogue changed since it was listed");
}

/** Delete a saved catalogue, and the data files saved with it, for good. */
export async function deleteSavedCopy(fs: Pick<NativeFsBridge, "remove">, { path, files, deletable }: SavedCopy): Promise<void> {
  if (!deletable) throw new Error(`${path} isn't deleted here`);
  if (files) await fs.remove(files.dir);
  await fs.remove(path);
}
