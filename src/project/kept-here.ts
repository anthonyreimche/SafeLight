// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A project folder kept on this computer. When several computers open one shared
// folder (a NAS, a folder a sync tool keeps), each keeps the folder's working
// folder (catalogue, edits, project history, previews, RAW cache, writer lock) in
// its own data, so only the photos are shared. It is a separate catalogue keyed
// as the read-only redirect keys folders (working-dir.ts), marked with KEPT_MARK.
// The folder's own .safelight is only ever read: other computers may still use it.

import type { NativeFsBridge } from "@/extensions/api/native-bridge";
import { isNotFound } from "./fs";
import { catalogVariantDir, separateCatalogs } from "./separate-catalogs";

/** The file that marks a separate catalogue as the one this computer keeps for
 *  its folder; it holds the folder's path. */
export const KEPT_MARK = ".kept-here";

/** What finding and keeping a catalogue here asks of the desktop bridge. */
export type KeptBridge = Pick<
  NativeFsBridge,
  | "read"
  | "write"
  | "list"
  | "exists"
  | "remove"
  | "externalCatalogDir"
  | "externalCatalogVariants"
  | "getSpilloverPointer"
  | "clearSpilloverPointer"
>;

const stripSlash = (p: string) => p.replace(/[/\\]+$/, "");

/** The working dir this computer keeps for the folder at `rootPath`, or null: the
 *  marked one of its separate catalogues under `base`, else under the app's data,
 *  so a change of the separate catalogue location doesn't lose it. */
export async function keptWorkingDir(
  fs: KeptBridge,
  rootPath: string,
  base: string | null,
): Promise<string | null> {
  if (typeof fs.externalCatalogDir !== "function") return null;
  for (const b of base ? [base, null] : [null]) {
    for (const { dir } of await separateCatalogs(fs, rootPath, b))
      if (await fs.exists(`${stripSlash(dir)}/${KEPT_MARK}`)) return dir;
  }
  return null;
}

/** Paths under a working dir that stay behind: the RAW cache (rebuilt from the
 *  photos), the writer lock and git's lock files (another computer's), and the
 *  history's open marker, which would read as a crash on the next open. */
const LEFT_BEHIND = [/^raw$/, /^writer\.lock/, /\.lock$/, /^git\/safelight\/open$/, /^\.seeded$/, /^\.writetest$/];
const leftBehind = (rel: string) => LEFT_BEHIND.some((re) => re.test(rel));

/** The files under `dir` to copy, as paths relative to it; a folder left behind
 *  isn't walked. A `dir` that isn't there holds none. */
async function filesToCopy(fs: KeptBridge, dir: string, rel = ""): Promise<string[]> {
  const entries = await fs.list(rel ? `${dir}/${rel}` : dir).catch((error: unknown) => {
    if (isNotFound(error)) return [];
    throw error;
  });
  const files: string[] = [];
  for (const { name, kind } of entries) {
    const path = rel ? `${rel}/${name}` : name;
    if (leftBehind(path)) continue;
    if (kind === "directory") files.push(...(await filesToCopy(fs, dir, path)));
    else files.push(path);
  }
  return files;
}

/** History objects first, so the refs copied after them name objects already
 *  there; catalog.json last, so a copy cut short is never taken for a catalogue. */
const copyRank = (rel: string) => (rel.startsWith("git/objects/") ? 0 : rel === "catalog.json" ? 2 : 1);

/** Copy what `from` holds into `to`, but for files `to` already has. */
async function copyMissing(fs: KeptBridge, from: string, to: string): Promise<void> {
  const files = (await filesToCopy(fs, from)).sort((a, b) => copyRank(a) - copyRank(b));
  for (const rel of files) {
    const target = `${to}/${rel}`;
    if (await fs.exists(target)) continue;
    const { data } = await fs.read(`${from}/${rel}`);
    await fs.write(target, data);
  }
}

/** Keep the folder at `rootPath` on this computer, and return its working dir.
 *  `openOn` is the separate catalogue the project is open on, or null when it is
 *  open on the folder's own .safelight. Open on the folder's: a new separate
 *  catalogue is made after the folder's last one (a read-only spell's is left as
 *  it is) and the folder's working folder copied into it. Open on a separate one:
 *  that one is kept, given what it lacks from the folder's, and a read-only
 *  spell's mark and pointer are dropped so it is never folded back. The mark is
 *  written last. Nothing under `rootPath` is written. */
export async function keepHere(
  fs: KeptBridge,
  rootPath: string,
  base: string | null,
  openOn: string | null,
): Promise<string> {
  const already = await keptWorkingDir(fs, rootPath, base);
  if (already) return already;
  if (typeof fs.externalCatalogDir !== "function")
    throw new Error("This build of Safelight can't keep a catalogue on this computer.");
  let dir = openOn;
  if (dir === null) {
    const kept = await separateCatalogs(fs, rootPath, base);
    const next = Math.max(0, ...kept.map((k) => k.variant)) + 1;
    dir = await catalogVariantDir(fs, rootPath, base, true, next);
    if (!dir) throw new Error("Safelight couldn't make a catalogue folder in its data.");
  }
  dir = stripSlash(dir);
  await copyMissing(fs, `${stripSlash(rootPath)}/.safelight`, dir);
  if (await fs.exists(`${dir}/.seeded`)) await fs.remove(`${dir}/.seeded`);
  const pointer = await fs.getSpilloverPointer?.(rootPath).catch(() => null);
  if (pointer && stripSlash(pointer) === dir) await fs.clearSpilloverPointer?.(rootPath);
  await fs.write(`${dir}/${KEPT_MARK}`, new TextEncoder().encode(rootPath));
  return dir;
}
