// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What replacing a working dir's catalogue keeps of it first, so it can be put back:
// catalog.before-<why>-<time>.json, and before-<why>-<time>/ with the other files that
// were replaced, at the paths they had. The person finds each among the project's
// saved catalogues (saved-catalogs.ts), and only they delete one. A move back
// (move-back.ts) and a restore (restore-catalog.ts) also list what they are about to
// change in MOVE_JOURNAL, and remove the list once the new catalogue has been read
// back: one found later is a change cut short (the drive was unplugged, the power
// went), and is undone before the catalogue is used.

import type { NativeFsBridge } from "@/extensions/api/native-bridge";
import { isNotFound, parseJSONObject } from "./fs";

type MergeBridge = Pick<NativeFsBridge, "read" | "write" | "exists" | "remove">;

export const MOVE_JOURNAL = ".moving-back.json";

/** What replaced a catalogue: edits made outside its folder brought in (a move back,
 *  or a read-only spell's), or a saved catalogue restored. */
export type ReplacedBy = "merge" | "restore";

export interface MoveJournal {
  /** The time in the names of what was kept, and why it was. */
  time: string;
  why: ReplacedBy;
  /** Files replaced or removed, kept under keptFilesDir. */
  replaced: string[];
  /** Files that weren't there. */
  added: string[];
  /** Whether the folder had a catalog.json. */
  hadCatalog: boolean;
  /** The SHA-256 of the catalog.json being written in its place. */
  writes: string;
}

export const keptCatalogName = (time: string, why: ReplacedBy = "merge") => `catalog.before-${why}-${time}.json`;
export const keptFilesDir = (time: string, why: ReplacedBy = "merge") => `before-${why}-${time}`;

export async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes.slice());
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export const bytesEqual = (a: Uint8Array, b: Uint8Array): boolean => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];

/** A path inside the working dir: a journal comes from a folder others write to. */
const inside = (rel: string) => !/^[/\\]|:|(^|[/\\])\.\.([/\\]|$)/.test(rel) && rel !== "";

/** Undo a move back into the working dir `sl`, or a restore in it, that was cut
 *  short, if one was: the files it added go, then what it replaced is put back, the
 *  catalogue last. A catalogue saved since (by a version that knows no journal, or
 *  by whoever took the folder over) stays, with the files beside it. A folder that
 *  can't be written to right now is left for a later open. The caller holds the
 *  folder's writer lock, as the change itself does. Returns whether there was one
 *  and it is undone. */
export async function recoverInterruptedMove(fs: MergeBridge, sl: string): Promise<boolean> {
  try {
    const journalPath = `${sl}/${MOVE_JOURNAL}`;
    if (!(await fs.exists(journalPath))) return false;
    const { time, why: reason, replaced, added, hadCatalog, writes } =
      parseJSONObject((await fs.read(journalPath)).data) ?? {};
    if (typeof time !== "string" || !/^[\w-]+$/.test(time)) {
      await fs.remove(journalPath);
      return false;
    }
    const why: ReplacedBy = reason === "restore" ? "restore" : "merge";
    const ifThere = (rel: string) =>
      fs.read(`${sl}/${rel}`).catch((error: unknown) => {
        if (isNotFound(error)) return null;
        throw error;
      });
    const [now, before] = await Promise.all([
      ifThere("catalog.json"),
      hadCatalog === true ? ifThere(keptCatalogName(time, why)) : null,
    ]);
    const unchanged = now !== null && before !== null && bytesEqual(now.data, before.data);
    const savedSince =
      now !== null &&
      !unchanged &&
      typeof writes === "string" &&
      parseJSONObject(now.data) !== null &&
      (await sha256(now.data)) !== writes;
    if (savedSince) {
      await fs.remove(journalPath);
      console.warn("[project] a change of this catalogue was cut short, and it was saved again since; it stays");
      return false;
    }
    for (const rel of strings(added).filter(inside)) await fs.remove(`${sl}/${rel}`);
    const putBack = async (from: string, to: string) => {
      const kept = await ifThere(from);
      if (kept) await fs.write(`${sl}/${to}`, kept.data);
    };
    for (const rel of strings(replaced).filter(inside)) await putBack(`${keptFilesDir(time, why)}/${rel}`, rel);
    if (hadCatalog !== true) await fs.remove(`${sl}/catalog.json`);
    else if (before && !unchanged) await fs.write(`${sl}/catalog.json`, before.data);
    await fs.remove(journalPath);
    console.warn("[project] a change of this catalogue was cut short; it is as it was before");
    return true;
  } catch (error) {
    console.warn("[project] a change of this catalogue was cut short and couldn't be undone yet:", error);
    return false;
  }
}
