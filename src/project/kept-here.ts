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
import { MessageError } from "@/i18n/message-error";
import { isNotFound } from "./fs";
import { bindKept, KEPT_MARK, KEPT_RECORD, matchKept, stripSlash, type MatchBridge } from "./kept-match";
import { catalogVariantDir, MOVED_BACK_MARK, separateCatalogs } from "./separate-catalogs";

/** What finding and keeping a catalogue here asks of the desktop bridge. */
export type KeptBridge = MatchBridge & Pick<NativeFsBridge, "remove" | "getSpilloverPointer" | "clearSpilloverPointer">;

/** The working dir this computer keeps for the folder at `rootPath`, or null, also
 *  when it can't tell whether one it keeps is that folder's (kept-match.ts). */
export async function keptWorkingDir(
  fs: MatchBridge,
  rootPath: string,
  base: string | null,
): Promise<string | null> {
  const match = await matchKept(fs, rootPath, base);
  return match?.kind === "kept" ? match.kept.dir : null;
}

/** What the folder's own .safelight held when its catalogue was copied here, kept
 *  so a move back can tell what each changed since (move-back.ts): its catalog.json,
 *  if it had one, and the commit each of its history's branches named. */
export const AT_SPLIT = "at-split";
export const SPLIT_CATALOG = `${AT_SPLIT}/catalog.json`;
export const SPLIT_REFS = `${AT_SPLIT}/refs.json`;

/** Paths under a working dir that stay behind: the RAW cache (rebuilt from the
 *  photos), the catalogues saved before another replaced them (saved-catalogs.ts
 *  lists each where it is), the writer lock and git's lock files (another computer's), and the
 *  history's open marker, which would read as a crash on the next open. */
const LEFT_BEHIND = [
  /^raw$/,
  /^writer\.lock/,
  /\.lock$/,
  /^git\/safelight\/open$/,
  /^\.seeded$/,
  /^\.writetest$/,
  /^at-split$/,
  /^(catalog\.)?before-(merge|restore)-/,
  new RegExp(`^\\${KEPT_MARK}$|^\\${KEPT_RECORD}$|^\\${MOVED_BACK_MARK}$`),
];
const leftBehind = (rel: string) => LEFT_BEHIND.some((re) => re.test(rel));

/** The files under `dir` to copy, as paths relative to it; a folder left behind
 *  isn't walked. A `dir` that isn't there holds none. */
export async function filesToCopy(fs: Pick<NativeFsBridge, "list">, dir: string, rel = ""): Promise<string[]> {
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

/** Copy what `from` holds into `to`. With `missingOnly`, a file `to` already has
 *  stays; else what a copy cut short left there is written over. */
async function copyInto(fs: KeptBridge, from: string, to: string, missingOnly: boolean): Promise<void> {
  const files = (await filesToCopy(fs, from)).sort((a, b) => copyRank(a) - copyRank(b));
  for (const rel of files) {
    const target = `${to}/${rel}`;
    if (missingOnly && (await fs.exists(target))) continue;
    const { data } = await fs.read(`${from}/${rel}`);
    if (rel === "catalog.json") await fs.write(`${to}/${SPLIT_CATALOG}`, data);
    await fs.write(target, data);
  }
}

/** The commit each ref of the history in the working dir `sl` names, by its path
 *  under git/ ("refs/heads/main"), and what HEAD says; empty with no history. */
export async function historyRefs(
  fs: Pick<NativeFsBridge, "list" | "read">,
  sl: string,
): Promise<Record<string, string>> {
  const refs: Record<string, string> = {};
  const text = (rel: string) =>
    fs.read(`${sl}/git/${rel}`).then(
      ({ data }) => new TextDecoder().decode(data),
      (error: unknown) => {
        if (isNotFound(error)) return "";
        throw error;
      },
    );
  for (const line of (await text("packed-refs")).split("\n")) {
    const packed = /^([0-9a-f]{40}) (refs\/\S+)$/.exec(line.trim());
    if (packed) refs[packed[2]] = packed[1];
  }
  for (const rel of await filesToCopy(fs, `${sl}/git/refs`)) refs[`refs/${rel}`] = (await text(`refs/${rel}`)).trim();
  const head = (await text("HEAD")).trim();
  if (head) refs.HEAD = head;
  return refs;
}

/** Keep the folder at `rootPath` on this computer, and return its working dir.
 *  `openOn` is the separate catalogue the project is open on, or null when it is
 *  open on the folder's own .safelight. Open on the folder's: a new separate
 *  catalogue is made after the folder's last one (a read-only spell's is left as
 *  it is) and the folder's working folder copied into it. Open on a separate one:
 *  that one is kept, given what it lacks from the folder's, and a read-only
 *  spell's mark and pointer are dropped so it is never folded back. What the
 *  folder's held is kept for a move back (AT_SPLIT), and which folder it is
 *  recorded. The mark is written last. Nothing under `rootPath` is written. */
export async function keepHere(
  fs: KeptBridge,
  rootPath: string,
  base: string | null,
  openOn: string | null,
): Promise<string> {
  const already = await keptWorkingDir(fs, rootPath, base);
  if (already) return already;
  if (typeof fs.externalCatalogDir !== "function")
    throw new MessageError("project.error.keepNotInBuild");
  let dir = openOn;
  if (dir === null) {
    const kept = await separateCatalogs(fs, rootPath, base);
    const next = Math.max(0, ...kept.map((k) => k.variant)) + 1;
    dir = await catalogVariantDir(fs, rootPath, base, true, next);
    if (!dir) throw new MessageError("project.error.keepNoFolder");
  }
  dir = stripSlash(dir);
  const shared = `${stripSlash(rootPath)}/.safelight`;
  await fs.write(`${dir}/${SPLIT_REFS}`, new TextEncoder().encode(JSON.stringify(await historyRefs(fs, shared))));
  if (openOn === null) await copyInto(fs, shared, dir, false);
  else {
    const own = await fs.read(`${shared}/catalog.json`).catch((error: unknown) => {
      if (isNotFound(error)) return null;
      throw error;
    });
    if (own) await fs.write(`${dir}/${SPLIT_CATALOG}`, own.data);
    await copyInto(fs, shared, dir, true);
  }
  if (await fs.exists(`${dir}/.seeded`)) await fs.remove(`${dir}/.seeded`);
  const pointer = await fs.getSpilloverPointer?.(rootPath).catch(() => null);
  if (pointer && stripSlash(pointer) === dir) await fs.clearSpilloverPointer?.(rootPath);
  const record = { identity: null, refused: [], splitAt: Date.now(), seenAt: Date.now() };
  const here = (await fs.folderIdentity?.(rootPath)) ?? null;
  await bindKept(fs, { dir, path: rootPath, record }, rootPath, here);
  await fs.write(`${dir}/${KEPT_MARK}`, new TextEncoder().encode(rootPath));
  return dir;
}
