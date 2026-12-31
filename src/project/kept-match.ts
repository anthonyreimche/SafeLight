// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Which of the catalogues this computer keeps (kept-here.ts) is a folder's. The
// folder's path doesn't say: an external drive comes back under another letter, and
// another drive can take its letter. So each kept catalogue records which folder it
// is for, by the drive's own id and the folder's file id there (FolderIdentity),
// and is matched on that:
//   • the same folder under any path: this one, and it is known by the new path;
//   • the same path on the same drive, or on one that gives no id: this one, unless
//     the photos there are others;
//   • the same path on another drive, or a folder of that name with the same photos
//     where the recorded folder is no longer at its path: it may be the folder on a
//     new disk, or a copy of it. That can't be told, so the person is asked
//     (KeptFolderUnsureError), and a folder they said no to isn't asked about again.
// A copy opened while the original is in the computer, under any letter, is never
// matched.

import type { FolderIdentity, NativeFsBridge } from "@/extensions/api/native-bridge";
import { isNotFound, isPlainObject, parseJSONObject } from "./fs";
import { namesFoldCase, pathKey } from "./reattach";
import { MOVED_BACK_MARK, separateCatalogs } from "./separate-catalogs";
import { judgeVolume } from "./volume-print";

/** The file that marks a separate catalogue as the one this computer keeps for
 *  its folder; it holds the folder's path. */
export const KEPT_MARK = ".kept-here";
/** What the catalogue recorded of its folder (KeptRecord), beside the mark. */
export const KEPT_RECORD = ".kept-folder.json";

export type MatchBridge = Pick<
  NativeFsBridge,
  | "read"
  | "write"
  | "list"
  | "exists"
  | "externalCatalogDir"
  | "externalCatalogVariants"
  | "keptCatalogs"
  | "folderIdentity"
  | "findFolder"
>;

interface KeptRecord {
  identity: FolderIdentity | null;
  /** The folders the person said are not this one (refusalKey). */
  refused: string[];
  /** When the catalogue left the folder's own, in ms. */
  splitAt: number;
  /** When the folder was last opened, in ms. */
  seenAt: number;
}

/** A catalogue kept on this computer, and the folder it is for. */
export interface KeptCatalog {
  dir: string;
  /** Where the folder was last opened. */
  path: string;
  record: KeptRecord;
}

export interface KeptMatch {
  /** "ask": it may be the folder's, or that of a folder this one is a copy of. */
  kind: "kept" | "ask";
  kept: KeptCatalog;
  /** The folder at the path now; null when it isn't there, or can't be told. */
  here: FolderIdentity | null;
}

/** The folder may be the one this computer keeps the catalogue `kept` for, or a
 *  copy of it. Nothing was opened or written. */
export class KeptFolderUnsureError extends Error {
  readonly kept: KeptCatalog;
  readonly here: FolderIdentity | null;
  constructor({ kept, here }: Pick<KeptMatch, "kept" | "here">) {
    super(`the folder may be the one a catalogue is kept for on this computer, last at ${kept.path}`);
    this.name = "KeptFolderUnsureError";
    this.kept = kept;
    this.here = here;
  }
}

export const stripSlash = (p: string) => p.replace(/[/\\]+$/, "");
const keyOf = (path: string) => pathKey(stripSlash(path).replace(/[/\\]+/g, "/"), namesFoldCase());
const samePath = (a: string, b: string) => keyOf(a) === keyOf(b);
const leafOf = (path: string) => keyOf(path).split("/").pop()!.replace(/^[a-z]:$/i, "");

const isIdentity = (value: unknown): value is FolderIdentity =>
  isPlainObject(value) &&
  (value.volume === null || typeof value.volume === "string") &&
  typeof value.file === "string" &&
  typeof value.path === "string";

/** Surely one folder: the same drive and the same folder on it. */
const sameFolder = (a: FolderIdentity | null, b: FolderIdentity | null) =>
  a !== null && b !== null && a.volume !== null && a.volume === b.volume && a.file === b.file;

function recordOf(value: unknown, markedAt: number): KeptRecord {
  const { identity, refused, splitAt, seenAt } = isPlainObject(value) ? value : {};
  return {
    identity: isIdentity(identity) ? identity : null,
    refused: Array.isArray(refused) ? refused.filter((key): key is string => typeof key === "string") : [],
    splitAt: typeof splitAt === "number" ? splitAt : markedAt,
    seenAt: typeof seenAt === "number" ? seenAt : 0,
  };
}

const basesOf = (base: string | null) => (base ? [base, null] : [null]);

/** Every catalogue this computer keeps, under `base` and the app's data, so a
 *  change of the separate catalogue location loses none. A bridge that can't list
 *  them is asked for the one at `rootPath`. */
async function keptCatalogs(fs: MatchBridge, rootPath: string, base: string | null): Promise<KeptCatalog[]> {
  const bases = basesOf(base);
  const byDir = new Map<string, KeptCatalog>();
  for (const at of bases) {
    if (fs.keptCatalogs) {
      for (const { dir, path, folder, markedAt } of await fs.keptCatalogs(at))
        byDir.set(dir, { dir, path, record: recordOf(folder, markedAt) });
    } else if (fs.externalCatalogDir) {
      for (const { dir } of await separateCatalogs(fs, rootPath, at)) {
        const there = (file: string) => fs.exists(`${stripSlash(dir)}/${file}`);
        if ((await there(KEPT_MARK)) && !(await there(MOVED_BACK_MARK)))
          byDir.set(dir, { dir, path: rootPath, record: recordOf(null, 0) });
      }
    }
  }
  return [...byDir.values()];
}

/** What a refusal is kept under: the folder itself, or its path where the drive
 *  gives no id or two folders answer the same one (a cloned disk). */
const refusalKey = (kept: KeptCatalog, here: FolderIdentity | null, rootPath: string) =>
  here === null || here.volume === null || sameFolder(kept.record.identity, here)
    ? `path:${keyOf(rootPath)}`
    : `${here.volume}:${here.file}`;

/** Whether the folder `kept` is for is where it was last opened, or in the computer
 *  under another letter, so any other folder is not it. */
async function isElsewhere(fs: MatchBridge, kept: KeptCatalog): Promise<boolean> {
  const { identity } = kept.record;
  const there = await fs.folderIdentity!(kept.path);
  if (identity?.volume && sameFolder(identity, there)) return true;
  if (identity?.volume && (await fs.findFolder?.(identity))) return true;
  if (there === null || (identity?.volume && there.volume)) return false;
  return (await judgeVolume(fs, kept.path, kept.dir)) !== "other";
}

/** The catalogue this computer keeps for the folder at `rootPath`, or the one it
 *  may be, or null. Writes nothing. */
export async function matchKept(fs: MatchBridge, rootPath: string, base: string | null): Promise<KeptMatch | null> {
  const all = await keptCatalogs(fs, rootPath, base);
  if (all.length === 0) return null;
  const atPath = all
    .filter((kept) => samePath(kept.path, rootPath))
    .sort((a, b) => b.record.seenAt - a.record.seenAt);
  const here = (await fs.folderIdentity?.(rootPath)) ?? null;
  // Away, or an older bridge: the path is all there is to go by.
  if (here === null) return atPath.length > 0 ? { kind: "kept", kept: atPath[0], here } : null;

  const refused = (kept: KeptCatalog) => kept.record.refused.includes(refusalKey(kept, here, rootPath));
  for (const kept of [...atPath, ...all.filter((k) => !atPath.includes(k))]) {
    if (!sameFolder(kept.record.identity, here) || refused(kept)) continue;
    const alsoThere = !atPath.includes(kept) && sameFolder(await fs.folderIdentity!(kept.path), here);
    return { kind: alsoThere ? "ask" : "kept", kept, here };
  }
  for (const kept of atPath) {
    if (refused(kept)) continue;
    const before = kept.record.identity?.volume ?? null;
    const known = before !== null && here.volume !== null;
    const otherDrive = known && before !== here.volume;
    // Not the folder recorded, or the loop above had matched it. It may have been
    // put back from a backup, unless the one recorded is in the computer.
    if (known && (await isElsewhere(fs, kept))) continue;
    const unsure = otherDrive || (await judgeVolume(fs, rootPath, kept.dir)) === "other";
    return { kind: unsure ? "ask" : "kept", kept, here };
  }
  for (const kept of all) {
    const { identity } = kept.record;
    const samePlace = identity !== null && identity.volume === here.volume && identity.path === here.path;
    if (atPath.includes(kept) || refused(kept) || !(samePlace || leafOf(kept.path) === leafOf(rootPath))) continue;
    if (await isElsewhere(fs, kept)) continue;
    if ((await judgeVolume(fs, rootPath, kept.dir)) === "same") return { kind: "ask", kept, here };
  }
  return null;
}

/** A catalogue the person said isn't the folder's (refuseKept). */
export interface RefusedCatalog {
  kept: KeptCatalog;
  /** The folder it was said about, as it is now. */
  here: FolderIdentity | null;
  /** Where the folder the catalogue is for is, when that one is in the computer too:
   *  the answer then stands. */
  original: string | null;
}

/** The catalogues this computer keeps that the person said aren't those of the
 *  folder at `rootPath`, the one opened last first. */
export async function refusedCatalogs(
  fs: MatchBridge,
  rootPath: string,
  base: string | null,
): Promise<RefusedCatalog[]> {
  const here = (await fs.folderIdentity?.(rootPath)) ?? null;
  if (here === null) return [];
  const refused = (await keptCatalogs(fs, rootPath, base))
    .filter((kept) => kept.record.refused.includes(refusalKey(kept, here, rootPath)))
    .sort((a, b) => b.record.seenAt - a.record.seenAt);
  return Promise.all(
    refused.map(async (kept) => {
      const { identity } = kept.record;
      const found = identity?.volume && !sameFolder(identity, here) ? await fs.findFolder?.(identity) : null;
      if (found) return { kept, here, original: found };
      const atOldPath = !samePath(kept.path, rootPath) && (await isElsewhere(fs, kept));
      return { kept, here, original: atOldPath ? kept.path : null };
    }),
  );
}

/** The catalogues this computer kept for the folder at `rootPath` that were moved
 *  back into it (move-back.ts), and when each was, in ms. */
export async function movedBackCatalogs(
  fs: MatchBridge,
  rootPath: string,
  base: string | null,
): Promise<{ dir: string; at: number }[]> {
  if (!fs.keptCatalogs) return [];
  const here = (await fs.folderIdentity?.(rootPath)) ?? null;
  const byDir = new Map<string, number>();
  for (const under of basesOf(base))
    for (const { dir, path, folder, markedAt } of await fs.keptCatalogs(under, true)) {
      const { identity } = recordOf(folder, markedAt);
      const known = here !== null && here.volume !== null && identity !== null && identity.volume !== null;
      if (known ? sameFolder(identity, here) : samePath(path, rootPath)) byDir.set(dir, markedAt);
    }
  return [...byDir].map(([dir, at]) => ({ dir, at }));
}

/** Where the folder at `rootPath`, which this computer keeps a catalogue for, is
 *  now: its path, or the drive letter or mount name it came back under; null when
 *  it isn't there. */
export async function whereKeptFolderIs(
  fs: MatchBridge,
  rootPath: string,
  base: string | null,
): Promise<string | null> {
  const here = (await fs.folderIdentity?.(rootPath)) ?? null;
  const atPath = (await keptCatalogs(fs, rootPath, base)).filter((kept) => samePath(kept.path, rootPath));
  const identities = atPath.flatMap(({ record }) => (record.identity?.volume ? [record.identity] : []));
  if (here !== null && (identities.length === 0 || identities.some((known) => sameFolder(known, here)))) return rootPath;
  for (const known of identities) {
    const found = await fs.findFolder?.(known);
    if (found) return found;
  }
  return here !== null || (await fs.exists(rootPath)) ? rootPath : null;
}

const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

/** Know `kept` as the catalogue of the folder at `rootPath` from now on. */
export async function bindKept(
  fs: MatchBridge,
  kept: KeptCatalog,
  rootPath: string,
  here: FolderIdentity | null,
): Promise<void> {
  const dir = stripSlash(kept.dir);
  const key = refusalKey(kept, here, rootPath);
  const record: KeptRecord = {
    ...kept.record,
    identity: here ?? kept.record.identity,
    refused: kept.record.refused.filter((held) => held !== key),
    seenAt: Date.now(),
  };
  // The record first: it holds when the catalogue was split, which until then is
  // the mark's own time.
  await fs.write(`${dir}/${KEPT_RECORD}`, encode(record));
  if (samePath(kept.path, rootPath)) return;
  await fs.write(`${dir}/${KEPT_MARK}`, new TextEncoder().encode(rootPath));
  // The Stored catalogues list names each by the folder it is for.
  const source = `${dir.replace(/[/\\][^/\\]+$/, "")}/source.json`;
  const meta = await fs.read(source).then(
    ({ data }) => parseJSONObject(data),
    (error: unknown) => {
      if (isNotFound(error)) return null;
      throw error;
    },
  );
  await fs.write(source, encode({ ...meta, source: rootPath }));
}

/** The person said the folder at `rootPath` isn't the one `kept` is for. */
export async function refuseKept(
  fs: MatchBridge,
  kept: KeptCatalog,
  rootPath: string,
  here: FolderIdentity | null,
): Promise<void> {
  const refused = [...kept.record.refused, refusalKey(kept, here, rootPath)];
  await fs.write(`${stripSlash(kept.dir)}/${KEPT_RECORD}`, encode({ ...kept.record, refused }));
}
