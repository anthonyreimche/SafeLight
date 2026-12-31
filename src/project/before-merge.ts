// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What a merge into a folder's own .safelight keeps of it first, so it can be put
// back: catalog.before-merge-<time>.json, and before-merge-<time>/ with the other
// files it replaced, at the paths they had. A move back (move-back.ts) also lists
// what it is about to change in MOVE_JOURNAL, and removes the list once the new
// catalogue has been read back: one found later is a move cut short (the drive was
// unplugged, the power went), and is undone before the folder's catalogue is used.

import type { NativeFsBridge } from "@/extensions/api/native-bridge";
import { isNotFound, parseJSONObject } from "./fs";

type MergeBridge = Pick<NativeFsBridge, "read" | "write" | "list" | "exists" | "remove">;

export const MOVE_JOURNAL = ".moving-back.json";

export interface MoveJournal {
  /** The time in the names of what was kept. */
  time: string;
  /** Files replaced or removed, kept under before-merge-<time>/. */
  replaced: string[];
  /** Files that weren't there. */
  added: string[];
  /** Whether the folder had a catalog.json. */
  hadCatalog: boolean;
}

export const keptCatalogName = (time: string) => `catalog.before-merge-${time}.json`;
export const keptFilesDir = (time: string) => `before-merge-${time}`;

export const bytesEqual = (a: Uint8Array, b: Uint8Array): boolean => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};

/** How many copies of the catalogues earlier merges replaced are kept. Each is a
 *  whole catalogue. */
const KEPT_BEFORE_MERGE = 3;

/** Remove all but the newest KEPT_BEFORE_MERGE catalog.before-merge-<time>.json in
 *  `dir`, and all but the newest KEPT_BEFORE_MERGE before-merge-<time>/ directories
 *  of replaced files; the time in the name sorts as written. */
export async function pruneBeforeMergeCopies(fs: MergeBridge, dir: string): Promise<void> {
  const entries = await fs.list(dir);
  const oldest = (match: (entry: (typeof entries)[number]) => boolean) =>
    entries
      .filter(match)
      .map((entry) => entry.name)
      .sort()
      .slice(0, -KEPT_BEFORE_MERGE);
  const catalogs = oldest(
    (entry) => entry.kind === "file" && /^catalog\.before-merge-.+\.json$/.test(entry.name),
  );
  const dirs = oldest((entry) => entry.kind === "directory" && /^before-merge-.+$/.test(entry.name));
  for (const name of [...catalogs, ...dirs]) await fs.remove(`${dir}/${name}`);
}

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];

/** A path inside the working dir: a journal comes from a folder others write to. */
const inside = (rel: string) => !/^[/\\]|:|(^|[/\\])\.\.([/\\]|$)/.test(rel) && rel !== "";

/** Undo a move back into the working dir `sl` that was cut short, if one was: the
 *  files it added go, then what it replaced is put back, the catalogue last. A
 *  folder that can't be written to right now is left for a later open. The caller
 *  holds the folder's writer lock, as the move itself does. Returns whether there
 *  was one and it is undone. */
export async function recoverInterruptedMove(fs: MergeBridge, sl: string): Promise<boolean> {
  try {
    const journalPath = `${sl}/${MOVE_JOURNAL}`;
    if (!(await fs.exists(journalPath))) return false;
    const { time, replaced, added, hadCatalog } = parseJSONObject((await fs.read(journalPath)).data) ?? {};
    if (typeof time !== "string" || !/^[\w-]+$/.test(time)) {
      await fs.remove(journalPath);
      return false;
    }
    for (const rel of strings(added).filter(inside)) await fs.remove(`${sl}/${rel}`);
    const putBack = async (from: string, to: string) => {
      const kept = await fs.read(`${sl}/${from}`).catch((error: unknown) => {
        if (isNotFound(error)) return null;
        throw error;
      });
      if (kept) await fs.write(`${sl}/${to}`, kept.data);
    };
    for (const rel of strings(replaced).filter(inside)) await putBack(`${keptFilesDir(time)}/${rel}`, rel);
    if (hadCatalog === true) await putBack(keptCatalogName(time), "catalog.json");
    else await fs.remove(`${sl}/catalog.json`);
    await fs.remove(journalPath);
    console.warn("[project] a move of the catalogue into this folder was cut short; it is as it was before");
    return true;
  } catch (error) {
    console.warn("[project] a move of the catalogue into this folder was cut short and couldn't be undone yet:", error);
    return false;
  }
}
