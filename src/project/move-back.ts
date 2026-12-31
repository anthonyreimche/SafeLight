// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Moves a catalogue this computer keeps for a folder (kept-here.ts) back into the
// folder's own .safelight, with what the folder's changed since brought together
// with it (catalog-merge.ts). The folder may be on a drive that can go away at any
// moment, so:
//   • the folder's catalogue, and every file replaced, is copied beside it first;
//   • what is about to change is listed (before-merge.ts), so a move cut short is
//     undone by the next that opens the folder, on any computer;
//   • masks, previews and history go first, each read back once written, and
//     catalog.json last;
//   • the folder is checked to be the same one, and its writer lock still held,
//     before and after catalog.json;
//   • only then is this computer's catalogue marked as moved back. It is never
//     deleted: it stays among the stored catalogues, as it was.
// Until that mark is written the project opens on this computer's catalogue, so a
// failure anywhere before it loses nothing.

import type { NativeFsBridge } from "@/extensions/api/native-bridge";
import { MessageError } from "@/i18n/message-error";
import { catalogText } from "./catalog-json";
import { CATALOG, catalogIdOf, readSavedCatalog, type OpenedCatalog } from "./catalog-file";
import { CATALOG_VERSION } from "./catalog-errors";
import { mergeCatalogs, type CatalogMerge, type MergeInput, type MergeSide } from "./catalog-merge";
import {
  bytesEqual,
  keptCatalogName,
  keptFilesDir,
  MOVE_JOURNAL,
  pruneBeforeMergeCopies,
  recoverInterruptedMove,
  type MoveJournal,
} from "./before-merge";
import { fileTimestamp, isNotFound, isPlainObject, parseJSONObject, safeName } from "./fs";
import { AT_SPLIT, filesToCopy, historyRefs, SPLIT_CATALOG, SPLIT_REFS } from "./kept-here";
import { KEPT_MARK, KEPT_RECORD, stripSlash } from "./kept-match";
import { nativeDirectoryHandle } from "./native-fs";
import { MOVED_BACK_MARK } from "./separate-catalogs";
import type { LockInfo } from "./storage-options";

/** As often as the app refreshes a project's writer lock (project-storage.ts). */
const LOCK_REFRESH_MS = 5 * 60_000;

export type MoveBridge = Pick<
  NativeFsBridge,
  | "read"
  | "write"
  | "list"
  | "exists"
  | "remove"
  | "folderIdentity"
  | "lockProject"
  | "refreshProjectLock"
  | "releaseProjectLock"
>;

/** Why a catalogue wasn't moved back. Nothing of either was lost. */
export class MoveBackError extends Error {
  readonly reason: "held" | "changed" | "unreadable" | "gone";
  readonly heldBy: LockInfo | null;
  constructor(reason: MoveBackError["reason"], message: string, heldBy: LockInfo | null = null) {
    super(message);
    this.name = "MoveBackError";
    this.reason = reason;
    this.heldBy = heldBy;
  }
}

export interface MoveBackPlan {
  merge: CatalogMerge;
  /** The folder's catalog.json as the plan read it; null when it had none. */
  folderBytes: Uint8Array | null;
  /** The folder's catalogue is there but holds nothing that can be used. */
  folderDamaged: boolean;
}

interface Catalogs extends MoveBackPlan {
  here: OpenedCatalog;
  folder: OpenedCatalog | null;
}

const NOTHING: MergeInput = { photos: [], edits: [], removed: [], changed: { photos: {}, edits: {} } };
const inFolderSl = (rootPath: string) => `${stripSlash(rootPath)}/.safelight`;

async function bytesOf(fs: Pick<MoveBridge, "read">, path: string): Promise<{ data: Uint8Array; mtimeMs: number } | null> {
  return fs.read(path).catch((error: unknown) => {
    if (isNotFound(error)) return null;
    throw error;
  });
}

/** When the catalogue at `dir` left the folder's, in ms: what it recorded, else when
 *  it was marked as kept. */
async function splitTime(fs: MoveBridge, dir: string): Promise<number> {
  const record = await bytesOf(fs, `${dir}/${KEPT_RECORD}`);
  const at = record && parseJSONObject(record.data)?.splitAt;
  return typeof at === "number" ? at : ((await bytesOf(fs, `${dir}/${KEPT_MARK}`))?.mtimeMs ?? 0);
}

async function readCatalogs(fs: MoveBridge, rootPath: string, dir: string, prefer: MergeSide): Promise<Catalogs> {
  const read = (sl: string) => readSavedCatalog(nativeDirectoryHandle(sl), { readOnly: true });
  const mine = await read(dir);
  if (!mine.catalog || mine.recovered)
    throw new MoveBackError("unreadable", "the catalogue kept on this computer can't be read");
  const sl = inFolderSl(rootPath);
  const folderBytes = (await bytesOf(fs, `${sl}/${CATALOG}`))?.data ?? null;
  const theirs = await read(sl);
  // Without a record of the split, only the change stamps tell what is new.
  const split = (await fs.exists(`${dir}/${SPLIT_CATALOG}`))
    ? ((await read(`${dir}/${AT_SPLIT}`)).catalog?.file ?? null)
    : (await fs.exists(`${dir}/${SPLIT_REFS}`))
      ? NOTHING
      : null;
  const merge = mergeCatalogs({
    base: split,
    splitAt: await splitTime(fs, dir),
    here: mine.catalog.file,
    // A folder whose catalogue is gone changed nothing: this computer's replaces it.
    folder: theirs.catalog?.file ?? split ?? NOTHING,
    prefer,
  });
  return {
    merge,
    folderBytes,
    folderDamaged: folderBytes !== null && theirs.recovered !== null,
    here: mine.catalog,
    folder: theirs.catalog,
  };
}

/** What moving the catalogue kept at `keptDir` back into the folder at `rootPath`
 *  would bring together. Writes nothing. */
export async function planMoveBack(fs: MoveBridge, rootPath: string, keptDir: string): Promise<MoveBackPlan> {
  const { merge, folderBytes, folderDamaged } = await readCatalogs(fs, rootPath, stripSlash(keptDir), "here");
  return { merge, folderBytes, folderDamaged };
}

/** A file to change in the folder's working dir: new contents, or none (it goes). */
interface FileChange {
  rel: string;
  data: () => Promise<Uint8Array | null>;
}

const BLOB = /^blobs\//;
const PREVIEW = /^previews\/(.+)\.jpg$/;

/** The per-photo files, and any other but the catalogue and the history, that the
 *  merged catalogue takes from this computer's. */
async function fileChanges(
  fs: MoveBridge,
  dir: string,
  sl: string,
  { photos, editsFromHere, previewsFromHere }: CatalogMerge,
): Promise<FileChange[]> {
  const mine = (await filesToCopy(fs, dir)).filter((rel) => !rel.startsWith("git/") && !/^catalog\./.test(rel));
  const theirs = new Set((await filesToCopy(fs, sl)).filter((rel) => BLOB.test(rel)));
  // A photo's data files are named "<photo>.<key>.bin", either part with dots.
  const owners = new Map(photos.map((photo) => [safeName(photo.id), photo.id]));
  const ownerOf = (rel: string): string | undefined => {
    const name = rel.slice("blobs/".length);
    for (let dot = name.indexOf("."); dot >= 0; dot = name.indexOf(".", dot + 1)) {
      const id = owners.get(name.slice(0, dot));
      if (id !== undefined) return id;
    }
    return undefined;
  };
  const from = (rel: string): FileChange => ({ rel, data: async () => (await fs.read(`${dir}/${rel}`)).data });
  const newerHere = async (rel: string) => {
    const [own, other] = await Promise.all([bytesOf(fs, `${dir}/${rel}`), bytesOf(fs, `${sl}/${rel}`)]);
    return own !== null && (other === null || own.mtimeMs > other.mtimeMs);
  };

  const changes: FileChange[] = [];
  for (const rel of mine) {
    if (BLOB.test(rel)) {
      const owner = ownerOf(rel);
      if (owner !== undefined && (editsFromHere.has(owner) || (await newerHere(rel)))) changes.push(from(rel));
      continue;
    }
    const preview = PREVIEW.exec(rel);
    if (preview ? previewsFromHere.has(preview[1]) : await newerHere(rel)) changes.push(from(rel));
  }
  // A mask cleared here would come back with the folder's old file.
  const held = new Set(mine);
  for (const rel of theirs) {
    const owner = ownerOf(rel);
    if (owner !== undefined && editsFromHere.has(owner) && !held.has(rel)) changes.push({ rel, data: async () => null });
  }
  return changes;
}

/** Bring this computer's project history into the folder's. A branch only one side
 *  moved goes where that side has it; where both did, the folder's stays and this
 *  computer's is added as a branch of its own. The objects come first, so no branch
 *  ever names a commit that isn't there. */
async function historyChanges(fs: MoveBridge, dir: string, sl: string, time: string): Promise<FileChange[]> {
  const mine = await historyRefs(fs, dir);
  if (!mine.HEAD) return [];
  const theirs = await historyRefs(fs, sl);
  const files = (await filesToCopy(fs, `${dir}/git`)).map((rel) => `git/${rel}`);
  const from = (rel: string): FileChange => ({ rel, data: async () => (await fs.read(`${dir}/${rel}`)).data });
  const isObject = (rel: string) => rel.startsWith("git/objects/");
  const objects = files.filter(isObject).map(from);
  // It holds the sizes and times of this computer's files.
  const rest = files.filter((rel) => !isObject(rel) && rel !== "git/safelight/blob-stat.json");
  if (!theirs.HEAD) {
    const refsLast = [...rest].sort((a, b) => Number(/HEAD$|refs/.test(a)) - Number(/HEAD$|refs/.test(b)));
    return [...objects, ...refsLast.map(from)];
  }
  const splitBytes = await bytesOf(fs, `${dir}/${SPLIT_REFS}`);
  const split = splitBytes ? (parseJSONObject(splitBytes.data) ?? {}) : {};
  const refs: FileChange[] = [];
  const set = (ref: string, to: string) =>
    refs.push({ rel: `git/${ref}`, data: async () => new TextEncoder().encode(`${to}\n`) });
  for (const [ref, to] of Object.entries(mine)) {
    const other = theirs[ref];
    if (other === to || split[ref] === to) continue;
    if (other === split[ref]) set(ref, to);
    else if (ref !== "HEAD") set(`${ref}-from-this-computer-${time.slice(0, 10)}`, to);
  }
  return refs.length > 0 ? [...objects, ...refs] : [];
}

interface HeldLock {
  /** Rejects once Safelight elsewhere took it over. */
  stillHeld: () => Promise<void>;
  release: () => Promise<void>;
}

/** Take the writer lock on `sl`, waiting a little for this app's own copy, just
 *  left, to let go of it. Null on a bridge without locks. */
async function lock(fs: MoveBridge, sl: string): Promise<HeldLock | null> {
  if (!fs.lockProject) return null;
  const deadline = Date.now() + 3000;
  for (;;) {
    const got = await fs.lockProject(sl, "safelight");
    if (got.ok) {
      const refresh = async () => (await fs.refreshProjectLock?.(sl, got.token)) ?? true;
      const timer = setInterval(() => void refresh().catch(() => {}), LOCK_REFRESH_MS);
      return {
        async stillHeld() {
          if (!(await refresh())) throw new MoveBackError("changed", "the catalogue was opened elsewhere meanwhile");
        },
        async release() {
          clearInterval(timer);
          await fs.releaseProjectLock?.(sl, got.token).catch(() => {});
        },
      };
    }
    if (got.holder !== "this-system" || Date.now() >= deadline)
      throw new MoveBackError("held", `the catalogue is held by ${got.heldBy.app} on ${got.heldBy.host}`, got.heldBy);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

export interface MovedBack {
  /** The folder's catalogue as it was, by its name in .safelight; null when it had none. */
  keptAs: string | null;
}

/** Move the catalogue kept at `keptDir` back into the folder at `rootPath`, whose
 *  catalog.json must still be `expected` (what the person was shown); `prefer` is
 *  whose change stays where both changed the same thing. Rejects with both
 *  catalogues as they were, or, when the drive went away meanwhile, with the
 *  folder's put right by its next open. */
export async function moveBack(
  fs: MoveBridge,
  rootPath: string,
  keptDir: string,
  { expected, prefer }: { expected: Uint8Array | null; prefer: MergeSide },
): Promise<MovedBack> {
  const dir = stripSlash(keptDir);
  const sl = inFolderSl(rootPath);
  const identity = JSON.stringify((await fs.folderIdentity?.(rootPath)) ?? null);
  const locks: HeldLock[] = [];
  const stillOurs = async () => {
    if (JSON.stringify((await fs.folderIdentity?.(rootPath)) ?? null) !== identity || !(await fs.exists(rootPath)))
      throw new MoveBackError("gone", "the folder is no longer there");
    for (const held of locks) await held.stillHeld();
  };
  await stillOurs();
  const time = fileTimestamp();
  try {
    for (const at of [dir, sl]) {
      const held = await lock(fs, at);
      if (held) locks.push(held);
    }
    if (await recoverInterruptedMove(fs, sl)) console.warn("[project] an earlier move back was undone first");
    const catalogs = await readCatalogs(fs, rootPath, dir, prefer);
    const { merge, folderBytes, here, folder } = catalogs;
    const asShown = expected === null || folderBytes === null ? expected === folderBytes : bytesEqual(expected, folderBytes);
    if (!asShown) throw new MoveBackError("changed", "the folder's catalogue changed since it was read");

    const changes = [...(await fileChanges(fs, dir, sl, merge)), ...(await historyChanges(fs, dir, sl, time))];
    await writeInto(fs, sl, time, changes, folderBytes, catalogBytes(merge, here, folder), stillOurs);
  } finally {
    for (const held of locks.reverse()) await held.release();
  }
  await fs.write(`${dir}/${MOVED_BACK_MARK}`, new TextEncoder().encode(rootPath));
  await fs.remove(`${dir}/${KEPT_MARK}`).catch(() => {});
  await pruneBeforeMergeCopies(fs, sl).catch(() => {});
  return { keptAs: expected === null ? null : keptCatalogName(time) };
}

function catalogBytes(merge: CatalogMerge, here: OpenedCatalog, folder: OpenedCatalog | null): Uint8Array {
  const { photos, edits, removed, changed } = merge;
  const text = catalogText({
    ...folder?.extra,
    ...here.extra,
    version: CATALOG_VERSION,
    id: folder?.file.id ?? catalogIdOf(here.file),
    photos,
    edits,
    removed,
    changed,
  });
  return new TextEncoder().encode(text);
}

/** Make `changes` in the working dir `sl`, then write `catalog` as its catalog.json,
 *  each read back; on a failure, put back what was there. */
async function writeInto(
  fs: MoveBridge,
  sl: string,
  time: string,
  changes: FileChange[],
  before: Uint8Array | null,
  catalog: Uint8Array,
  stillOurs: () => Promise<void>,
): Promise<void> {
  const write = async (rel: string, data: Uint8Array) => {
    await fs.write(`${sl}/${rel}`, data);
    const landed = await bytesOf(fs, `${sl}/${rel}`);
    if (!landed || !bytesEqual(landed.data, data)) throw new MessageError("project.error.moveReadBack", { file: rel });
  };
  const journal: MoveJournal = { time, replaced: [], added: [], hadCatalog: before !== null };
  const needed: FileChange[] = [];
  if (before) await write(keptCatalogName(time), before);
  for (const change of changes) {
    const [data, there] = await Promise.all([change.data(), bytesOf(fs, `${sl}/${change.rel}`)]);
    if (data === null ? there === null : there !== null && bytesEqual(there.data, data)) continue;
    // A history object is named by what it holds: the folder's is the same one.
    if (there && change.rel.startsWith("git/objects/")) continue;
    if (there) await write(`${keptFilesDir(time)}/${change.rel}`, there.data);
    (there ? journal.replaced : journal.added).push(change.rel);
    needed.push(change);
  }
  await write(MOVE_JOURNAL, new TextEncoder().encode(JSON.stringify(journal)));
  try {
    for (const { rel, data } of needed) {
      const bytes = await data();
      if (bytes) await write(rel, bytes);
      else await fs.remove(`${sl}/${rel}`);
    }
    await stillOurs();
    await write(CATALOG, catalog);
    if (!isPlainObject(parseJSONObject(catalog))) throw new MessageError("project.error.moveMerged");
    await stillOurs();
    await fs.remove(`${sl}/${MOVE_JOURNAL}`);
    if (await fs.exists(`${sl}/${MOVE_JOURNAL}`)) throw new MessageError("project.error.moveUnfinished");
  } catch (error) {
    await recoverInterruptedMove(fs, sl);
    throw error;
  }
}
