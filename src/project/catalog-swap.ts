// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Puts another catalogue in a working dir's place, so that whatever stops it (a full
// disk, a drive pulled out, a crash) the working dir ends up with one catalogue or
// the other, whole: the one there and every file replaced are copied beside it first
// (before-merge.ts), what is about to change is listed, and catalog.json is written
// last. Everything written is read back.

import type { NativeFsBridge } from "@/extensions/api/native-bridge";
import { MessageError } from "@/i18n/message-error";
import {
  bytesEqual,
  keptCatalogName,
  keptFilesDir,
  MOVE_JOURNAL,
  recoverInterruptedMove,
  sha256,
  type MoveJournal,
  type ReplacedBy,
} from "./before-merge";
import { CATALOG } from "./catalog-file";
import { isNotFound, parseJSONObject, safeName } from "./fs";
import type { LockInfo } from "./storage-options";

/** As often as the app refreshes a project's writer lock (project-storage.ts). */
const LOCK_REFRESH_MS = 5 * 60_000;

export type SwapBridge = Pick<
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

/** Why a catalogue wasn't replaced. Neither it nor the other lost anything. */
export class CatalogSwapError extends Error {
  readonly reason: "held" | "changed" | "unreadable" | "gone" | "saving";
  readonly heldBy: LockInfo | null;
  constructor(reason: CatalogSwapError["reason"], message: string, heldBy: LockInfo | null = null) {
    super(message);
    this.name = "CatalogSwapError";
    this.reason = reason;
    this.heldBy = heldBy;
  }
}

/** A file's contents and time, or null when it isn't there. */
export async function readIfThere(
  fs: Pick<NativeFsBridge, "read">,
  path: string,
): Promise<{ data: Uint8Array; mtimeMs: number } | null> {
  return fs.read(path).catch((error: unknown) => {
    if (isNotFound(error)) return null;
    throw error;
  });
}

/** A file to change in a working dir: new contents, or none (it goes). */
export interface FileChange {
  rel: string;
  data: () => Promise<Uint8Array | null>;
}

/** Tells which of `photos` the data file at `rel` ("blobs/<photo>.<key>.bin" or the
 *  same in local-blobs/, either part with dots) is of. */
export function dataFileOwner(photos: readonly { id: string }[]): (rel: string) => string | undefined {
  const owners = new Map(photos.map((photo) => [safeName(photo.id), photo.id]));
  return (rel) => {
    const name = rel.slice(rel.indexOf("/") + 1);
    for (let dot = name.indexOf("."); dot >= 0; dot = name.indexOf(".", dot + 1)) {
      const id = owners.get(name.slice(0, dot));
      if (id !== undefined) return id;
    }
    return undefined;
  };
}

export interface HeldLock {
  /** Rejects once Safelight elsewhere took it over. */
  stillHeld: () => Promise<void>;
  release: () => Promise<void>;
}

/** Take the writer lock on `sl`, waiting a little for this app's own copy, just
 *  left, to let go of it. Null on a bridge without locks. */
export async function lockForSwap(fs: SwapBridge, sl: string): Promise<HeldLock | null> {
  if (!fs.lockProject) return null;
  const deadline = Date.now() + 3000;
  for (;;) {
    const got = await fs.lockProject(sl, "safelight");
    if (got.ok) {
      const refresh = async () => (await fs.refreshProjectLock?.(sl, got.token)) ?? true;
      const timer = setInterval(() => void refresh().catch(() => {}), LOCK_REFRESH_MS);
      return {
        async stillHeld() {
          if (!(await refresh())) throw new CatalogSwapError("changed", "the catalogue was opened elsewhere meanwhile");
        },
        async release() {
          clearInterval(timer);
          await fs.releaseProjectLock?.(sl, got.token).catch(() => {});
        },
      };
    }
    if (got.holder !== "this-system" || Date.now() >= deadline)
      throw new CatalogSwapError("held", `the catalogue is held by ${got.heldBy.app} on ${got.heldBy.host}`, got.heldBy);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

/** Resolves while the folder at `path` is the one that was there when this was
 *  called; rejects once it is gone or another took its place. */
export async function folderWatch(fs: SwapBridge, path: string): Promise<() => Promise<void>> {
  const identify = async () => JSON.stringify((await fs.folderIdentity?.(path)) ?? null);
  const before = await identify();
  return async () => {
    if ((await identify()) !== before || !(await fs.exists(path)))
      throw new CatalogSwapError("gone", "the folder is no longer there");
  };
}

export interface CatalogSwap {
  /** Names the copies kept of what is replaced (keptCatalogName, keptFilesDir). */
  time: string;
  why: ReplacedBy;
  changes: readonly FileChange[];
  /** catalog.json as it is now; null when there is none. */
  before: Uint8Array | null;
  /** The catalog.json to write. */
  catalog: Uint8Array;
  /** Rejects when the working dir may no longer be written. */
  stillOurs: () => Promise<void>;
}

/** Make the swap in the working dir `sl`, whose writer lock the caller holds; on a
 *  failure, put back what was there and keep no copy of it. */
export async function swapCatalog(fs: SwapBridge, sl: string, swap: CatalogSwap): Promise<void> {
  const { time, why, changes, before, catalog, stillOurs } = swap;
  if (!parseJSONObject(catalog)) throw new MessageError("project.error.moveMerged");
  const write = async (rel: string, data: Uint8Array) => {
    await fs.write(`${sl}/${rel}`, data);
    const landed = await readIfThere(fs, `${sl}/${rel}`);
    if (!landed || !bytesEqual(landed.data, data)) throw new MessageError("project.error.moveReadBack", { file: rel });
  };
  const journal: MoveJournal = {
    time,
    why,
    replaced: [],
    added: [],
    hadCatalog: before !== null,
    writes: await sha256(catalog),
  };
  try {
    const needed: FileChange[] = [];
    if (before) await write(keptCatalogName(time, why), before);
    for (const change of changes) {
      const [data, there] = await Promise.all([change.data(), readIfThere(fs, `${sl}/${change.rel}`)]);
      if (data === null ? there === null : there !== null && bytesEqual(there.data, data)) continue;
      // A history object is named by what it holds: the folder's is the same one.
      if (there && change.rel.startsWith("git/objects/")) continue;
      if (there) await write(`${keptFilesDir(time, why)}/${change.rel}`, there.data);
      (there ? journal.replaced : journal.added).push(change.rel);
      needed.push(change);
    }
    await write(MOVE_JOURNAL, new TextEncoder().encode(JSON.stringify(journal)));
    for (const { rel, data } of needed) {
      const bytes = await data();
      if (bytes) await write(rel, bytes);
      else await fs.remove(`${sl}/${rel}`);
    }
    await stillOurs();
    await write(CATALOG, catalog);
    await stillOurs();
    await fs.remove(`${sl}/${MOVE_JOURNAL}`);
    if (await fs.exists(`${sl}/${MOVE_JOURNAL}`)) throw new MessageError("project.error.moveUnfinished");
  } catch (error) {
    await recoverInterruptedMove(fs, sl);
    await dropNeedlessCopies(fs, sl, journal, before).catch(() => {});
    throw error;
  }
}

/** Remove the copies a failed swap kept, once everything they are copies of is in
 *  its place as it was: among the saved catalogues they would be this one again. */
async function dropNeedlessCopies(
  fs: SwapBridge,
  sl: string,
  { time, why, replaced }: MoveJournal,
  before: Uint8Array | null,
): Promise<void> {
  if (await fs.exists(`${sl}/${MOVE_JOURNAL}`)) return;
  const same = async (a: string, b: string) => {
    const [one, other] = await Promise.all([readIfThere(fs, `${sl}/${a}`), readIfThere(fs, `${sl}/${b}`)]);
    return one !== null && other !== null && bytesEqual(one.data, other.data);
  };
  const now = await readIfThere(fs, `${sl}/${CATALOG}`);
  if (before === null ? now !== null : now === null || !bytesEqual(now.data, before)) return;
  for (const rel of replaced) if (!(await same(rel, `${keptFilesDir(time, why)}/${rel}`))) return;
  await fs.remove(`${sl}/${keptCatalogName(time, why)}`);
  await fs.remove(`${sl}/${keptFilesDir(time, why)}`);
}
