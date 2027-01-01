// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A project's history, as core runs it: the catalogue's mirror (mirror.ts)
// compared with the commit HEAD names, commits of what changed, checkouts and
// merges written back as ordinary edits (write-back.ts), and the automatic
// commits. The main process keeps the repository (electron/ipc/git.cjs); this
// decides what goes in it.
//
// Only the main window writes a history: it holds the catalogue's writer lock,
// and its storage already holds every other window's changes. A read-only folder
// or open reads its history and writes none. Every write runs in turn, one at a
// time, so a commit can't land between a merge's start and its commit. Anything
// that would overwrite the catalogue (a checkout, a branch switch, a merge)
// commits what changed first, and stops before writing anything if that commit
// fails; a branch moves only once its state is written back.
//
// Extension data files larger than the Preferences' limit are never committed,
// and so never touched by a write-back either: one the history can't bring
// back is never removed or written over.
//
// Data an extension keeps on this computer only (putLocalPhotoData) is in no
// commit, and a commit that holds some, from before it was kept so or from
// another computer, never brings it back: see Snapshot.localKeys.

import type { CatalogPhoto, EditState, StoredPhoto } from "@/catalog/types";
import { freshParams, NEUTRAL_TEMPERATURE_K } from "@/catalog/types";
import type { ChangeStamp, PhotoStamps } from "@/project/change-stamps";
import type { HistoryDirs } from "@/project/project-storage";
import type { GitAutoReason, GitNameProblem } from "@/extensions/api/git";
import { safeName } from "@/project/fs";
import { historyCursor } from "@/catalog/history-cursor";
import { pixelIdOfFile, pixelIdsIn } from "@/catalog/pixel-layers";
import { dataFileRest } from "@/project/photo-blobs";
import { GitError, type GitBridge } from "./git-bridge";
import { blobOid, contentText, PhotoMirror } from "./mirror";
import {
  blobFileName,
  blobMirrorPath,
  catalogMarkerText,
  isLocalDataPath,
  MirrorTooNewError,
  parseMirrorPhoto,
  parseMirrorWorkspace,
  photoPath,
  type MirrorEdit,
  type MirrorPhoto,
  type MirrorWorkspace,
} from "./mirror-format";
import { applyPicks, diffPhotos, mergePhoto, settingValue, type PhotoConflict, type SettingChange } from "./merge";
import { stableText } from "./stable-json";
import type { RegisteredSection } from "./sections";
import type { WorkspaceLockApi } from "./lock-api";

export interface GitPerson {
  name: string;
  email: string;
}

/** What the history needs of the catalogue's storage (ProjectStorage). */
export interface HistoryStorage {
  history(): HistoryDirs & { catalogId: string };
  heldRecords(): readonly (CatalogPhoto | StoredPhoto)[];
  heldEditState(id: string): EditState | undefined;
  changeStampsOf(id: string): { photo: PhotoStamps | undefined; edit: ChangeStamp | undefined };
  listPhotoBlobFiles(): Promise<string[]>;
  /** The keys whose per-photo data stays on this computer. Rejects when that
   *  can't be told. */
  localPhotoDataKeys(): Promise<ReadonlySet<string>>;
  putPhotoBlobFile(name: string, data: Uint8Array | null): Promise<void>;
}

export interface GitServiceDeps {
  bridge(): GitBridge | null;
  storage(): HistoryStorage | null;
  isMainWindow(): boolean;
  author(): GitPerson | null;
  workspace(): MirrorWorkspace;
  sections(): RegisteredSection[];
  /** Per-photo data files larger than this are left out of commits. */
  blobLimitBytes(): number;
  restore(photos: readonly MirrorPhoto[], label: string): Promise<{ restored: string[]; notInCatalogue: string[] }>;
  lock(): WorkspaceLockApi;
  /** How long a write-back waits for each onWillWriteBack listener (ms). */
  writeBackWaitMs?: number;
  /** How close one extension's edit writes follow each other to be one batch (ms). */
  batchWindowMs?: number;
  /** The photo the person has in front of them (the catalogue's active photo). */
  activePhotoId?(): string | null;
}

/** What a history is about to write back into the catalogue, or just has:
 *  a branch switch, a whole or partial checkout, a fast-forward or merge, or a
 *  restore of picked conflict sides. */
export interface WriteBackEvent {
  kind: "switch" | "checkout" | "merge" | "fast-forward" | "restore";
  /** The branch, commit or ref written back from; none for a restore. */
  ref?: string;
  /** The photos it writes, when it names them (a partial checkout, a restore). */
  photoIds?: string[];
}

export type WillWriteBack = (e: WriteBackEvent) => void | Promise<void>;
export type DidWriteBack = (e: WriteBackEvent & { ok: boolean }) => void | Promise<void>;

const WRITE_BACK_WAIT_MS = 5000;
/** Writes of one extension closer together than this are one batch. */
const BATCH_WINDOW_MS = 10_000;

/** A photo's edit as it stood before a write. */
export interface EditBefore {
  edit: EditState | undefined;
  editStamp: ChangeStamp | undefined;
}

/** An edit an extension is about to store (ProjectStorage.putEditStates). */
export interface EditWrite {
  photoId: string;
  source: string;
  before: EditState | undefined;
  beforeStamp: ChangeStamp | undefined;
}

export interface GitStatus {
  available: boolean;
  initialized: boolean;
  readOnly: false | "read-only-folder" | "read-only-open" | "main-window-only";
  branch: string | null;
  head: string | null;
  changedPhotos: number;
  /** Other parts that differ from HEAD: "blobs", "sections/<ext>/<id>.json". The
   *  workspace is the profile's, not the project's, so it never counts. */
  changedOther: string[];
  /** Extension data files over the size limit, by history path. */
  leftOut: string[];
  busy: boolean;
  author: GitPerson | null;
}

export interface GitCommitInfo {
  oid: string;
  message: string;
  auto?: GitAutoReason;
  author: GitPerson & { timestamp: number; timezoneOffset: number };
  parents: string[];
}

export interface GitWriteResult {
  savedFirst: string | null;
  restored: string[];
  notInCatalogue: string[];
  notInCommit: string[];
  leftOut: string[];
}

export interface GitMergeResult extends GitWriteResult {
  kind: "up-to-date" | "fast-forward" | "merged";
  commit: string | null;
  conflicts: PhotoConflict[];
}

export interface GitPhotoDiff {
  photoId: string;
  kind: "added" | "removed" | "changed";
  changes: SettingChange[];
}

export interface GitConflictPick {
  photoId: string;
  setting: string;
  take: "ours" | "theirs" | "base";
}

interface Tree {
  commit: string;
  files: Record<string, string>;
}

interface Snapshot {
  storage: HistoryStorage;
  dirs: HistoryDirs & { catalogId: string };
  /** photo id → its key, path and oid now. */
  photos: Map<string, { key: string; path: string; oid: string }>;
  /** blobs path → its file under blobs/. */
  blobs: Map<string, string>;
  /** The keys whose data no commit takes in and no write-back brings back. */
  localKeys: ReadonlySet<string>;
  /** sections path → text now. */
  sections: Map<string, { text: string; section: RegisteredSection }>;
}

interface Changes {
  dirtyPhotos: Set<string>;
  blobSet: Record<string, string>;
  /** Each data file's blob id now (null: no file, or over the limit). */
  blobOids: Record<string, string | null>;
  leftOut: string[];
  sectionTexts: Map<string, string>;
  removed: string[];
}

type Progress = (p: { phase: string; loaded: number; total: number | null }) => void;

const PUT_CHUNK = 400;
const PHOTOS = "photos/";
const BLOBS = "blobs/";

const lastName = (p: string): string => p.slice(p.lastIndexOf("/") + 1);

/** The pixel files the photos' edits name as they are shown now. A history holds
 *  those alone, as it holds the edits alone: the files of other undo steps are
 *  neither a change nor its to remove (state/layer-files.ts sweeps them). */
function shownPixels(storage: HistoryStorage): () => ReadonlySet<string> {
  let ids: ReadonlySet<string> | null = null;
  return () =>
    (ids ??= pixelIdsIn(
      storage.heldRecords().flatMap(({ id }) => {
        const edit = storage.heldEditState(id);
        return edit?.stack[historyCursor(edit.currentIndex, edit.stack.length)] ?? [];
      }),
    ));
}
const SECTIONS = "sections/";
const AUTO_TRAILER = "Safelight-Auto";
const AUTO_REASONS: readonly GitAutoReason[] = ["closed", "caught-up", "before-batch", "before-restore", "before-switch", "before-merge"];

/** A commit's message without its `Safelight-Auto:` trailer, and the reason it names. */
export function readAutoTrailer(message: string): { message: string; auto?: GitAutoReason } {
  const match = new RegExp(`\\n\\n${AUTO_TRAILER}: ([a-z-]+)\\s*$`).exec(message);
  const reason = match?.[1] as GitAutoReason | undefined;
  if (!match || !reason || !AUTO_REASONS.includes(reason)) return { message };
  return { message: message.slice(0, match.index), auto: reason };
}

/** A ref as a label shows it: a commit id cut to 7 characters, a name as it is. */
const shortRef = (ref: string): string => (/^[0-9a-f]{40}$/.test(ref) ? ref.slice(0, 7) : ref);

const withAutoTrailer = (message: string, auto: GitAutoReason | undefined) =>
  auto ? `${message}\n\n${AUTO_TRAILER}: ${auto}` : message;

export class GitService {
  private readonly deps: GitServiceDeps;
  private readonly mirror = new PhotoMirror();
  private trees = new Map<string, Tree>();
  private opened = new Map<string, Promise<{ initialized: boolean }>>();
  private lastMerge: PhotoConflict[] = [];
  private busy = 0;
  private requests = 0;
  /** The writes, one at a time. */
  private queue: Promise<unknown> = Promise.resolve();
  private readonly willWriteBack = new Set<WillWriteBack>();
  private readonly didWriteBack = new Set<DidWriteBack>();

  /** Called before a write-back touches the catalogue, each awaited (up to
   *  writeBackWaitMs): Studio Collab pauses its sync here. */
  onWillWriteBack(cb: WillWriteBack): () => void {
    this.willWriteBack.add(cb);
    return () => void this.willWriteBack.delete(cb);
  }

  /** Called once a write-back has ended, `ok` false when it failed. */
  onDidWriteBack(cb: DidWriteBack): () => void {
    this.didWriteBack.add(cb);
    return () => void this.didWriteBack.delete(cb);
  }

  /** Each listener in turn's place, at once: a throw is logged, and a listener
   *  that takes longer than the wait is left to finish on its own. */
  private async tell<E>(listeners: Iterable<(e: E) => void | Promise<void>>, event: E): Promise<void> {
    const wait = this.deps.writeBackWaitMs ?? WRITE_BACK_WAIT_MS;
    await Promise.all(
      [...listeners].map(async (cb) => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          await Promise.race([
            Promise.resolve().then(() => cb(event)),
            new Promise<void>((resolve) => (timer = setTimeout(resolve, wait))),
          ]);
        } catch (e) {
          console.warn("[git] a write-back listener failed:", e);
        } finally {
          clearTimeout(timer);
        }
      }),
    );
  }

  /** Run `write`, a write-back into the catalogue, between the listeners'
   *  will and did. */
  private async writingBack<T>(event: WriteBackEvent, write: () => Promise<T>): Promise<T> {
    await this.tell(this.willWriteBack, event);
    let ok = false;
    try {
      const result = await write();
      ok = true;
      return result;
    } finally {
      await this.tell(this.didWriteBack, { ...event, ok });
    }
  }

  constructor(deps: GitServiceDeps) {
    this.deps = deps;
  }

  // ── where, and whether it may be written ─────────────────────────────────

  private bridge(): GitBridge {
    const bridge = this.deps.bridge();
    if (!bridge) throw new GitError("unavailable", "A project's history needs the desktop app.");
    return bridge;
  }

  private storageOf(storage?: HistoryStorage | null): HistoryStorage {
    this.bridge();
    const s = storage ?? this.deps.storage();
    if (!s) throw new GitError("no-project", "No project is open.");
    return s;
  }

  private readDir(storage: HistoryStorage): string {
    const dir = storage.history().read;
    if (!dir) throw new GitError("unavailable", "This project's catalogue has no folder a history can live in.");
    return dir;
  }

  /** Whether this window may write `storage`'s history. */
  private mayWrite(storage: HistoryStorage): boolean {
    const dirs = storage.history();
    return !!dirs.write && !dirs.readOnly && this.deps.isMainWindow();
  }

  /** The working dir to write the history in, or why it can't be written. */
  private writeDir(storage: HistoryStorage): string {
    const dirs = storage.history();
    if (dirs.readOnly) throw new GitError(dirs.readOnly, "This project is open read-only, so its history can be read but not written.");
    if (!this.deps.isMainWindow()) throw new GitError("main-window-only", "Only the main window writes a project's history.");
    if (!dirs.write) throw new GitError("unavailable", "This project's catalogue has no folder a history can live in.");
    return dirs.write;
  }

  private open(dir: string, create = false): Promise<{ initialized: boolean }> {
    let opening = this.opened.get(dir);
    if (!opening || create) {
      const storage = this.deps.storage();
      const readOnly = !storage || !this.mayWrite(storage);
      opening = this.bridge()
        .call<{ initialized: boolean }>("open", dir, create ? { create: true, catalog: storage?.history().catalogId ?? null } : { readOnly })
        .catch((e: unknown) => {
          this.opened.delete(dir);
          throw e;
        });
      this.opened.set(dir, opening);
    }
    return opening;
  }

  private async initialized(dir: string): Promise<void> {
    if (!(await this.open(dir)).initialized) throw new GitError("not-initialized", "This project has no history yet.");
  }

  /** Run a write after every write before it. */
  private write<T>(work: () => Promise<T>): Promise<T> {
    const run = this.queue.catch(() => {}).then(async () => {
      this.busy++;
      try {
        return await work();
      } finally {
        this.busy--;
      }
    });
    this.queue = run;
    return run;
  }

  // ── the mirror against HEAD ──────────────────────────────────────────────

  private async tree(dir: string, ref = "HEAD"): Promise<Tree | null> {
    const head = await this.bridge().call<string>("resolve", dir, ref).catch((e: unknown) => {
      if (e instanceof GitError && e.code === "not-found") return null;
      throw e;
    });
    if (!head) return null;
    const key = `${dir}\n${head}`;
    let tree = this.trees.get(key);
    if (!tree) {
      tree = await this.bridge().call<Tree>("tree", dir, head);
      if (this.trees.size > 4) this.trees.clear();
      this.trees.set(key, tree);
    }
    return tree;
  }

  private async snapshot(storage: HistoryStorage): Promise<Snapshot> {
    const photos = await this.mirror.build(storage);
    const owners = new Map([...photos].map(([id, { key }]) => [safeName(id), key] as const));
    const blobs = new Map<string, string>();
    const names = await storage.listPhotoBlobFiles();
    // Asked after the listing: a key first used meanwhile counts for what was listed.
    const localKeys = await storage.localPhotoDataKeys();
    const shown = shownPixels(storage);
    for (const name of names) {
      const p = blobMirrorPath(name, (safe) => owners.get(safe));
      const pixels = p && pixelIdOfFile(lastName(p));
      if (pixels && !shown().has(pixels)) continue;
      if (p && !isLocalDataPath(p, localKeys)) blobs.set(p, `blobs/${name}`);
    }
    const sections = new Map<string, { text: string; section: RegisteredSection }>();
    for (const section of this.deps.sections()) {
      try {
        const value = section.section.read();
        if (value !== null && value !== undefined) sections.set(section.path, { text: stableText(value), section });
      } catch (e) {
        console.warn(`[git] ${section.extensionId}'s ${section.section.id} couldn't be read:`, e);
      }
    }
    return { storage, dirs: storage.history(), photos, blobs, localKeys, sections };
  }

  /** What differs from `tree`. Blob ids of data files come from the main
   *  process, which stores them as it hashes them: only a history this window
   *  may write compares them. */
  private async changes(dir: string, snap: Snapshot, tree: Tree | null): Promise<Changes> {
    const files = tree?.files ?? {};
    const dirtyPhotos = new Set<string>();
    for (const [id, { path, oid }] of snap.photos) if (files[path] !== oid) dirtyPhotos.add(id);
    if (tree) await this.dropTimesOnly(snap, tree, dirtyPhotos);
    const writable = this.mayWrite(snap.storage);
    const { oids: blobOids, leftOut } =
      writable && snap.blobs.size
        ? await this.bridge().call<{ oids: Record<string, string | null>; leftOut: string[] }>(
            "putFiles",
            dir,
            [...snap.blobs].map(([path, file]) => ({ path, file })),
            { limit: this.deps.blobLimitBytes() },
          )
        : { oids: {}, leftOut: [] };
    const blobSet: Record<string, string> = {};
    for (const [path, oid] of Object.entries(blobOids)) if (oid && files[path] !== oid) blobSet[path] = oid;
    const sectionTexts = new Map<string, string>();
    for (const [path, { text }] of snap.sections) {
      if (files[path] !== (await blobOid(text))) sectionTexts.set(path, text);
    }
    const photoPaths = new Set([...snap.photos.values()].map((p) => p.path));
    // A data file over the limit keeps the version the history last had: only a
    // file gone from disk counts as removed.
    const removed = Object.keys(files).filter(
      (p) =>
        (p.startsWith(PHOTOS) && !photoPaths.has(p)) ||
        (writable && p.startsWith(BLOBS) && !snap.blobs.has(p)) ||
        (p.startsWith(SECTIONS) && !snap.sections.has(p)),
    );
    return { dirtyPhotos, blobSet, blobOids, leftOut, sectionTexts, removed };
  }

  /** Whether two photo files differ only in their change times, by the pair
   *  of blob ids: a change made and taken back (an undo) restamps the photo. */
  private timesOnly = new Map<string, boolean>();

  /** Take out of `dirty` the photos whose file differs from `tree`'s only in
   *  its change times: nothing the person can see changed, so there is
   *  nothing to count or commit. */
  private async dropTimesOnly(snap: Snapshot, tree: Tree, dirty: Set<string>): Promise<void> {
    const unknown: string[] = [];
    for (const id of dirty) {
      const { path, oid } = snap.photos.get(id)!;
      const head = tree.files[path];
      if (!head) continue;
      const known = this.timesOnly.get(`${head}:${oid}`);
      if (known === true) dirty.delete(id);
      else if (known === undefined) unknown.push(id);
    }
    if (unknown.length === 0) return;
    const now = this.mirror.texts(snap.storage, new Set(unknown));
    const paths = unknown.map((id) => snap.photos.get(id)!.path);
    const dir = this.readDir(snap.storage);
    for (let i = 0; i < paths.length; i += PUT_CHUNK) {
      const held = await this.bridge().call<Record<string, string | null>>("read", dir, tree.commit, paths.slice(i, i + PUT_CHUNK));
      for (const id of unknown.slice(i, i + PUT_CHUNK)) {
        const { path, oid } = snap.photos.get(id)!;
        const before = held[path] ? parseMirrorPhoto(held[path]!) : null;
        const after = now.has(id) ? parseMirrorPhoto(now.get(id)!) : null;
        const same = !!before && !!after && contentText(before) === contentText(after);
        if (this.timesOnly.size > 20_000) this.timesOnly.clear();
        this.timesOnly.set(`${tree.files[path]}:${oid}`, same);
        if (same) dirty.delete(id);
      }
    }
  }

  // ── status ───────────────────────────────────────────────────────────────

  async status(): Promise<GitStatus> {
    const author = this.deps.author();
    const unavailable: GitStatus = {
      available: false, initialized: false, readOnly: false, branch: null, head: null,
      changedPhotos: 0, changedOther: [], leftOut: [], busy: this.busy > 0, author,
    };
    const bridge = this.deps.bridge();
    const storage = this.deps.storage();
    if (!bridge || !storage || !storage.history().read) return unavailable;
    const dir = this.readDir(storage);
    const dirs = storage.history();
    const readOnly = dirs.readOnly || (this.deps.isMainWindow() ? false : "main-window-only");
    if (!(await this.open(dir)).initialized) return { ...unavailable, available: true, readOnly };
    const info = await bridge.call<{ branch: string | null; head: string | null }>("info", dir);
    const tree = await this.tree(dir);
    const { dirtyPhotos, blobSet, sectionTexts, removed, leftOut } = await this.changes(dir, await this.snapshot(storage), tree);
    const removedPhotos = removed.filter((p) => p.startsWith(PHOTOS)).length;
    const changedOther = [
      ...(Object.keys(blobSet).length || removed.some((p) => p.startsWith(BLOBS)) ? ["blobs"] : []),
      ...new Set([...sectionTexts.keys(), ...removed.filter((p) => p.startsWith(SECTIONS))]),
    ];
    return {
      available: true,
      initialized: true,
      readOnly,
      branch: info.branch,
      head: info.head,
      changedPhotos: dirtyPhotos.size + removedPhotos,
      changedOther,
      leftOut,
      busy: this.busy > 0,
      author,
    };
  }

  /** Where HEAD is, without comparing the catalogue: one quick call to the
   *  main process, for a start-up check. */
  async head(): Promise<{ initialized: boolean; branch: string | null; head: string | null }> {
    const bridge = this.deps.bridge();
    const storage = this.deps.storage();
    const dir = storage?.history().read;
    if (!bridge || !dir) return { initialized: false, branch: null, head: null };
    if (!(await this.open(dir)).initialized) return { initialized: false, branch: null, head: null };
    const { branch, head } = await bridge.call<{ branch: string | null; head: string | null }>("info", dir);
    return { initialized: true, branch, head };
  }

  // ── commits ──────────────────────────────────────────────────────────────

  init(): Promise<GitCommitInfo> {
    return this.write(async () => {
      const storage = this.storageOf();
      const dir = this.writeDir(storage);
      if (!this.deps.author()?.name) throw new GitError("author-needed", "Give a name for the history's commits first.");
      await this.open(dir, true);
      const oid = await this.commitIn(storage, "Start of history", { marker: true });
      const [info] = await this.log({ limit: 1 });
      if (!oid || !info) throw new GitError("damaged", "The first commit couldn't be made.");
      return info;
    });
  }

  /** Commit the catalogue as it is now; null when nothing changed. */
  commit(message?: string): Promise<GitCommitInfo | null> {
    return this.write(async () => {
      const storage = this.storageOf();
      const dir = this.writeDir(storage);
      await this.initialized(dir);
      const oid = await this.commitIn(storage, message?.trim() || "Snapshot");
      if (!oid) return null;
      return (await this.log({ limit: 1 }))[0] ?? null;
    });
  }

  private async author(dir: string, auto: boolean): Promise<GitPerson> {
    const named = this.deps.author();
    if (named?.name) return named;
    if (auto) {
      const [last] = await this.bridge().call<GitCommitInfo[]>("log", dir, { limit: 1 });
      if (last) return { name: last.author.name, email: last.author.email };
    }
    throw new GitError("author-needed", "Give a name for the history's commits first.");
  }

  /** Commit what changed in `storage`'s catalogue. `parents` makes a merge
   *  commit even when the tree is unchanged, and `expect` is the commit the
   *  branch must still be on (default: the one the commit starts from). */
  private async commitIn(
    storage: HistoryStorage,
    message: string,
    {
      auto,
      marker = false,
      parents,
      expect,
      editsBefore,
    }: { auto?: GitAutoReason; marker?: boolean; parents?: string[]; expect?: string; editsBefore?: ReadonlyMap<string, EditBefore> } = {},
  ): Promise<string | null> {
    const dir = this.writeDir(storage);
    const bridge = this.bridge();
    const author = await this.author(dir, auto !== undefined || !!parents);
    const tree = await this.tree(dir);
    const snap = await this.snapshot(storage);
    const { dirtyPhotos, blobSet, sectionTexts, removed } = await this.changes(dir, snap, tree);
    // Photos whose edit is committed as it stood before (a batch already under
    // way): their files are made from that edit.
    const earlier = new Map<string, string>();
    for (const [id, before] of editsBefore ?? []) {
      const at = snap.photos.get(id);
      const text = this.mirror.text(storage, id, before);
      if (!at || text === null) continue;
      dirtyPhotos.delete(id);
      if (tree?.files[at.path] !== (await blobOid(text))) earlier.set(id, text);
    }
    const texts: { path: string; text: string }[] = [];
    const photoTexts = this.mirror.texts(storage, dirtyPhotos);
    for (const [id, text] of photoTexts) texts.push({ path: snap.photos.get(id)!.path, text });
    for (const [id, text] of earlier) texts.push({ path: snap.photos.get(id)!.path, text });
    for (const [path, text] of sectionTexts) texts.push({ path, text });
    const changed = texts.length > 0 || Object.keys(blobSet).length > 0 || removed.length > 0;
    if (!changed && !marker && !parents) return null;
    texts.push({ path: "workspace.json", text: stableText(this.deps.workspace()) });
    if (marker || !tree?.files["safelight.json"]) texts.push({ path: "safelight.json", text: catalogMarkerText(snap.dirs.catalogId) });
    const set: Record<string, string> = { ...blobSet };
    for (let i = 0; i < texts.length; i += PUT_CHUNK)
      Object.assign(set, await bridge.call<Record<string, string>>("putTexts", dir, texts.slice(i, i + PUT_CHUNK)));
    const oid = await bridge.call<string | null>("commit", dir, {
      set,
      removed,
      message: withAutoTrailer(message, auto),
      author,
      expect: expect ?? tree?.commit ?? null,
      ...(parents ? { parents } : {}),
    });
    if (oid) for (const id of photoTexts.keys()) this.mirror.committed(id, set[snap.photos.get(id)!.path]);
    return oid;
  }

  private async dirty(storage: HistoryStorage, dir: string): Promise<boolean> {
    const tree = await this.tree(dir);
    const { dirtyPhotos, blobSet, sectionTexts, removed } = await this.changes(dir, await this.snapshot(storage), tree);
    return dirtyPhotos.size > 0 || Object.keys(blobSet).length > 0 || sectionTexts.size > 0 || removed.length > 0;
  }

  /** Commit first if anything changed, so a write that follows loses nothing.
   *  A failure stops the caller before it writes. */
  private async saveFirst(storage: HistoryStorage, what: string, auto: GitAutoReason): Promise<string | null> {
    const dir = this.writeDir(storage);
    if (!(await this.dirty(storage, dir))) return null;
    return this.commitIn(storage, `Before ${what}`, { auto });
  }

  // ── reading ──────────────────────────────────────────────────────────────

  /** Photo `id`'s history path: its key's, as the catalogue holds it now. */
  private async pathOf(storage: HistoryStorage, id: string): Promise<string | null> {
    return (await this.mirror.build(storage)).get(id)?.path ?? null;
  }

  async log(options: { ref?: string; photoId?: string; limit?: number } = {}): Promise<GitCommitInfo[]> {
    const storage = this.storageOf();
    const dir = this.readDir(storage);
    await this.initialized(dir);
    const filepath = options.photoId ? await this.pathOf(storage, options.photoId) : null;
    if (options.photoId && !filepath) return [];
    const entries = await this.bridge().call<GitCommitInfo[]>("log", dir, {
      ref: options.ref ?? "HEAD",
      limit: options.limit ?? 50,
      ...(filepath ? { filepath } : {}),
    });
    return entries.map((entry) => ({ ...entry, ...readAutoTrailer(entry.message) }));
  }

  /** The photo files at `paths` of `ref`, checked: one whose key doesn't
   *  match its path, or that isn't a photo file, is left out. A file keeps the
   *  id it was written with, which may be another computer's: see localIds. */
  private async readPhotos(dir: string, ref: string, paths: string[]): Promise<Map<string, MirrorPhoto>> {
    const out = new Map<string, MirrorPhoto>();
    for (let i = 0; i < paths.length; i += PUT_CHUNK) {
      const texts = await this.bridge().call<Record<string, string | null>>("read", dir, ref, paths.slice(i, i + PUT_CHUNK));
      for (const [path, text] of Object.entries(texts)) {
        if (text === null) continue;
        let photo: MirrorPhoto | null;
        try {
          photo = parseMirrorPhoto(text);
        } catch (e) {
          if (e instanceof MirrorTooNewError) throw new GitError("too-new", e.message);
          throw e;
        }
        if (photo && photoPath(photo.key) === path) out.set(path, photo);
        else console.warn(`[git] ${path} of ${ref.slice(0, 7)} isn't a photo file Safelight can read; it was left out`);
      }
    }
    return out;
  }

  private currentPhotos(storage: HistoryStorage, ids: Iterable<string>): Map<string, MirrorPhoto> {
    const out = new Map<string, MirrorPhoto>();
    for (const [id, text] of this.mirror.texts(storage, new Set(ids))) {
      const photo = parseMirrorPhoto(text);
      if (photo) out.set(id, photo);
    }
    return out;
  }

  /** Photos read from a commit with the ids this catalogue gives the photos
   *  at their paths: a commit made on another computer names its own. A photo
   *  this catalogue lacks keeps the id it came with. */
  private localIds(read: Map<string, MirrorPhoto>, byPath: Map<string, { id: string }>): Map<string, MirrorPhoto> {
    const out = new Map<string, MirrorPhoto>();
    for (const [path, photo] of read) {
      const id = byPath.get(path)?.id;
      out.set(path, id && id !== photo.id ? { ...photo, id } : photo);
    }
    return out;
  }

  private async byPath(storage: HistoryStorage): Promise<Map<string, { id: string; oid: string }>> {
    return new Map([...(await this.mirror.build(storage))].map(([id, { path, oid }]) => [path, { id, oid }] as const));
  }

  async readPhoto(ref: string, photoId: string): Promise<MirrorPhoto | null> {
    const storage = this.storageOf();
    const dir = this.readDir(storage);
    await this.initialized(dir);
    const path = await this.pathOf(storage, photoId);
    if (!path) return null;
    const read = this.localIds(await this.readPhotos(dir, ref, [path]), await this.byPath(storage));
    return read.get(path) ?? null;
  }

  async readWorkspace(ref: string): Promise<MirrorWorkspace | null> {
    const dir = this.readDir(this.storageOf());
    await this.initialized(dir);
    const { "workspace.json": text } = await this.bridge().call<Record<string, string | null>>("read", dir, ref, ["workspace.json"]);
    return text ? parseMirrorWorkspace(text) : null;
  }

  /** Photo ids whose file differs between `ref` and the catalogue now. */
  async changedSince(ref: string): Promise<string[]> {
    const storage = this.storageOf();
    const dir = this.readDir(storage);
    await this.initialized(dir);
    const tree = await this.tree(dir, ref);
    const photos = await this.mirror.build(storage);
    return [...photos].filter(([, { path, oid }]) => tree?.files[path] !== oid).map(([id]) => id);
  }

  async diff(options: { from: string; to?: string; photoIds?: string[] }): Promise<GitPhotoDiff[]> {
    const storage = this.storageOf();
    const dir = this.readDir(storage);
    await this.initialized(dir);
    const from = await this.tree(dir, options.from);
    const fromFiles = from?.files ?? {};
    let toFiles: Record<string, string>;
    let toPhotos: (paths: string[]) => Promise<Map<string, MirrorPhoto>>;
    const ids = new Map<string, string>();
    if (options.to) {
      toFiles = (await this.tree(dir, options.to))?.files ?? {};
      const to = options.to;
      toPhotos = (paths) => this.readPhotos(dir, to, paths);
    } else {
      const now = await this.mirror.build(storage);
      toFiles = {};
      for (const [id, { path, oid }] of now) {
        toFiles[path] = oid;
        ids.set(path, id);
      }
      toPhotos = async (paths) => {
        const wanted = paths.flatMap((p) => (ids.has(p) ? [ids.get(p)!] : []));
        const current = this.currentPhotos(storage, wanted);
        const pathOfId = new Map([...ids].map(([path, id]) => [id, path] as const));
        return new Map([...current].map(([id, photo]) => [pathOfId.get(id)!, photo] as const));
      };
    }
    const now = await this.mirror.build(storage);
    const only = options.photoIds ? new Set(options.photoIds.flatMap((id) => (now.has(id) ? [now.get(id)!.path] : []))) : null;
    const paths = [...new Set([...Object.keys(fromFiles), ...Object.keys(toFiles)])].filter(
      (p) => p.startsWith(PHOTOS) && fromFiles[p] !== toFiles[p] && (!only || only.has(p)),
    );
    const local = await this.byPath(storage);
    const before = this.localIds(await this.readPhotos(dir, options.from, paths.filter((p) => fromFiles[p])), local);
    const after = this.localIds(await toPhotos(paths.filter((p) => toFiles[p])), local);
    return paths.flatMap((p): GitPhotoDiff[] => {
      const a = before.get(p) ?? null;
      const b = after.get(p) ?? null;
      const photoId = (b ?? a)?.id;
      if (!photoId) return [];
      if (!a) return [{ photoId, kind: "added", changes: [] }];
      if (!b) return [{ photoId, kind: "removed", changes: [] }];
      const changes = diffPhotos(a, b);
      return changes.length ? [{ photoId, kind: "changed", changes }] : [];
    });
  }

  // ── writing back ─────────────────────────────────────────────────────────

  /** Write `target`'s state back for its photos (`photoIds`: those only), its
   *  per-photo data files and, for a whole checkout, its extension sections.
   *  `pin`: the target is about to be HEAD (a branch switch, a fast-forward),
   *  so a restored photo counts as the target's own file (mirror.ts pin). */
  private async restoreFrom(storage: HistoryStorage, dir: string, target: Tree, label: string, { photoIds, pin = false }: { photoIds?: string[]; pin?: boolean } = {}) {
    const head = await this.tree(dir);
    const now = await this.mirror.build(storage);
    const wanted = photoIds ? new Set(photoIds) : null;
    const byPath = new Map([...now].map(([id, { path, oid }]) => [path, { id, oid }] as const));
    const wantedPaths = wanted ? new Set([...wanted].flatMap((id) => (now.has(id) ? [now.get(id)!.path] : []))) : null;
    const paths = Object.keys(target.files).filter(
      (p) => p.startsWith(PHOTOS) && (!wantedPaths || wantedPaths.has(p)) && byPath.get(p)?.oid !== target.files[p],
    );
    const read = this.localIds(await this.readPhotos(dir, target.commit, paths), byPath);
    // An edit names data files (a pixel layer's), and is drawn as soon as it is back.
    const { leftOut, unnamed } = await this.restoreBlobs(storage, dir, target, head, now, wanted);
    const { restored, notInCatalogue } = await this.deps.restore([...read.values()], label);
    for (const file of unnamed) await storage.putPhotoBlobFile(file, null);
    if (pin) for (const [p, photo] of read) this.mirror.pin(photo.id, target.files[p], photo);
    const inCommit = new Set(Object.keys(target.files));
    const notInCommit = [...now]
      .filter(([id, { path }]) => (!wanted || wanted.has(id)) && !inCommit.has(path))
      .map(([id]) => id);
    if (!wanted) await this.restoreSections(dir, target);
    return { restored, notInCatalogue, notInCommit, leftOut };
  }

  /** Put `target`'s data files back. A file this history can't bring back is
   *  never removed or written over: one over the size limit, or one changed
   *  since `head` (HEAD before the write-back). Those are listed in `leftOut`, and
   *  the files `target` lacks, to remove once its edits are back, in `unnamed`. */
  private async restoreBlobs(
    storage: HistoryStorage,
    dir: string,
    target: Tree,
    head: Tree | null,
    now: Map<string, { path: string; oid: string }>,
    wanted: Set<string> | null,
  ): Promise<{ leftOut: string[]; unnamed: string[] }> {
    const folderOf = new Map<string, string>();
    for (const [id, { path }] of now) {
      if (wanted && !wanted.has(id)) continue;
      folderOf.set(path.slice(PHOTOS.length, -".json".length), safeName(id));
    }
    const ownerOf = (p: string) => folderOf.get(p.slice(BLOBS.length, p.lastIndexOf("/")));
    const snap = await this.snapshot(storage);
    const { blobOids: current, leftOut: overLimit } = await this.changes(dir, snap, head);
    const tooLarge = new Set(overLimit);
    const headFiles = head?.files ?? {};
    const leftOut: string[] = [];
    for (const [p, oid] of Object.entries(target.files)) {
      if (!p.startsWith(BLOBS) || !ownerOf(p) || current[p] === oid || isLocalDataPath(p, snap.localKeys)) continue;
      const unsaved = snap.blobs.has(p) && (tooLarge.has(p) || current[p] !== headFiles[p]);
      if (unsaved) {
        leftOut.push(p);
        continue;
      }
      const name = blobFileName(p, ownerOf(p)!);
      if (!name) continue;
      const bytes = await this.bridge().call<Uint8Array | null>("readBytes", dir, target.commit, p);
      if (bytes) await storage.putPhotoBlobFile(name, bytes);
    }
    const unnamed: string[] = [];
    for (const [p, file] of snap.blobs) {
      if (p in target.files || !ownerOf(p) || pixelIdOfFile(lastName(p))) continue;
      // Only a file the history holds as it is on disk may go.
      if (tooLarge.has(p) || !current[p] || current[p] !== headFiles[p]) {
        leftOut.push(p);
        continue;
      }
      unnamed.push(file.slice(BLOBS.length));
    }
    return { leftOut, unnamed };
  }

  private async restoreSections(dir: string, target: Tree) {
    const sections = this.deps.sections();
    if (!sections.length) return;
    const texts = await this.bridge().call<Record<string, string | null>>("read", dir, target.commit, sections.map((s) => s.path));
    for (const { path, section, extensionId } of sections) await this.writeSection(extensionId, section, texts[path] ?? null);
  }

  private async writeSection(extensionId: string, section: RegisteredSection["section"], text: string | null): Promise<void> {
    try {
      await section.write(text ? JSON.parse(text) : null);
    } catch (e) {
      console.warn(`[git] ${extensionId}'s ${section.id} couldn't take its history back:`, e);
    }
  }

  private async resolvedTree(dir: string, ref: string): Promise<Tree> {
    const tree = await this.tree(dir, ref);
    if (!tree) throw new GitError("not-found", `There is no ${ref} in this history.`, ref);
    return tree;
  }

  /** Write `ref`'s state back as ordinary edits, every photo or `photoIds`; HEAD stays. */
  checkout({ ref, photoIds }: { ref: string; photoIds?: string[] }): Promise<GitWriteResult> {
    return this.write(async () => {
      const storage = this.storageOf();
      const dir = this.writeDir(storage);
      await this.initialized(dir);
      const oid = await this.bridge().call<string>("resolve", dir, ref);
      const head = await this.bridge().call<string | null>("resolve", dir, "HEAD").catch(() => null);
      const savedFirst = await this.saveFirst(storage, `restoring ${oid.slice(0, 7)}`, "before-restore");
      const target = await this.resolvedTree(dir, oid);
      const event: WriteBackEvent = { kind: "checkout", ref: oid, ...(photoIds ? { photoIds: [...photoIds] } : {}) };
      const result = await this.writingBack(event, () =>
        this.restoreFrom(storage, dir, target, `Restore from ${oid.slice(0, 7)}`, { photoIds }),
      );
      if (!photoIds) {
        // A checkout lock lasts until the next whole checkout, which first lets it go.
        await this.deps.lock().releaseWorkspaceLock();
        if (head !== oid) {
          const lock = (await this.readWorkspace(oid))?.layout?.lock;
          if (lock) {
            const [commit] = await this.log({ ref: oid, limit: 1 });
            await this.deps.lock().applyWorkspaceLock(lock, { source: "checkout", key: `checkout:${oid}`, name: commit?.message ?? oid.slice(0, 7) });
          }
        }
      }
      return { savedFirst, ...result };
    });
  }

  /** Commit first if needed, write the branch's state back, then move HEAD to
   *  it. A write-back that fails leaves HEAD where it was. */
  switchBranch(name: string): Promise<GitWriteResult> {
    return this.write(async () => {
      const storage = this.storageOf();
      const dir = this.writeDir(storage);
      await this.initialized(dir);
      const target = await this.resolvedTree(dir, `refs/heads/${name}`);
      const savedFirst = await this.saveFirst(storage, `switching to ${name}`, "before-switch");
      await this.deps.lock().releaseWorkspaceLock();
      const result = await this.writingBack({ kind: "switch", ref: name }, async () => {
        const written = await this.restoreFrom(storage, dir, target, `Switch to ${name}`, { pin: true });
        await this.bridge().call("switchBranch", dir, name);
        return written;
      });
      return { savedFirst, ...result };
    });
  }

  /** The starting look of photo `id` in the catalogue: the base for edits two
   *  sides both made on a photo the base had none of. */
  private emptyEdit(storage: HistoryStorage, id: string): MirrorEdit {
    const record = storage.heldRecords().find((r) => r.id === id);
    return { params: { ...freshParams(record?.exif?.colorTemperature ?? NEUTRAL_TEMPERATURE_K) }, paramBag: {} };
  }

  merge(ref: string, options: { message?: string } = {}): Promise<GitMergeResult> {
    return this.write(async () => {
      const storage = this.storageOf();
      const dir = this.writeDir(storage);
      await this.initialized(dir);
      const info = await this.bridge().call<{ branch: string | null }>("info", dir);
      if (!info.branch) throw new GitError("not-found", "Switch to a branch before merging into it.");
      const named = shortRef(ref);
      const savedFirst = await this.saveFirst(storage, `merging ${named}`, "before-merge");
      const { ours, theirs, base } = await this.bridge().call<{ ours: string; theirs: string; base: string | null }>("mergeBase", dir, "HEAD", ref);
      const empty = { savedFirst, restored: [], notInCatalogue: [], notInCommit: [], leftOut: [], conflicts: [] };
      if (base === theirs || ours === theirs) return { ...empty, kind: "up-to-date", commit: null };
      if (base === ours) {
        const target = await this.resolvedTree(dir, theirs);
        const branch = info.branch;
        const result = await this.writingBack({ kind: "fast-forward", ref }, async () => {
          const written = await this.restoreFrom(storage, dir, target, `Merge ${named}`, { pin: true });
          await this.bridge().call("moveBranch", dir, branch, theirs, ours);
          return written;
        });
        return { ...empty, ...result, kind: "fast-forward", commit: theirs };
      }
      const [b, o, t] = await Promise.all([base ? this.tree(dir, base) : null, this.tree(dir, ours), this.tree(dir, theirs)]);
      const bf = b?.files ?? {};
      const of = o?.files ?? {};
      const tf = t?.files ?? {};
      const paths = Object.keys(tf).filter((p) => p.startsWith(PHOTOS) && tf[p] !== bf[p] && tf[p] !== of[p]);
      const local = await this.byPath(storage);
      const [bp, op, tp] = (
        await Promise.all([
          base ? this.readPhotos(dir, base, paths.filter((p) => bf[p])) : new Map<string, MirrorPhoto>(),
          this.readPhotos(dir, ours, paths.filter((p) => of[p])),
          this.readPhotos(dir, theirs, paths),
        ])
      ).map((read) => this.localIds(read, local));
      const merged: MirrorPhoto[] = [];
      const conflicts: PhotoConflict[] = [];
      for (const p of paths) {
        const theirsPhoto = tp.get(p) ?? null;
        const result = mergePhoto(bp.get(p) ?? null, op.get(p) ?? null, theirsPhoto, {
          emptyEdit: theirsPhoto ? this.emptyEdit(storage, theirsPhoto.id) : undefined,
        });
        conflicts.push(...result.conflicts);
        if (result.changed && result.result) merged.push(result.result);
      }
      const { restored, notInCatalogue, whole, commit } = await this.writingBack({ kind: "merge", ref }, async () => {
        const files = await this.mergeWholeFiles(storage, dir, bf, of, tf, theirs);
        const back = await this.deps.restore(merged, `Merge ${named}`);
        const made = await this.commitIn(storage, options.message?.trim() || `Merge ${named}`, { parents: [ours, theirs], expect: ours });
        return { ...back, whole: files, commit: made };
      });
      conflicts.push(...whole.conflicts);
      this.lastMerge = conflicts;
      return { savedFirst, restored, notInCatalogue, notInCommit: [], leftOut: whole.leftOut, kind: "merged", commit, conflicts };
    });
  }

  /** Per-photo data files and sections merge as whole files: theirs where only
   *  theirs changed one. Where both changed one, ours is kept and the file is
   *  listed. A data file this history can't bring back is never written over. */
  private async mergeWholeFiles(storage: HistoryStorage, dir: string, bf: Record<string, string>, of: Record<string, string>, tf: Record<string, string>, theirs: string) {
    const conflicts: PhotoConflict[] = [];
    const leftOut: string[] = [];
    const ids = new Map([...(await this.mirror.build(storage))].map(([id, { path }]) => [path.slice(PHOTOS.length, -".json".length), safeName(id)] as const));
    const snap = await this.snapshot(storage);
    const { blobOids: current, leftOut: overLimit } = await this.changes(dir, snap, null);
    const conflict = (path: string): PhotoConflict => ({
      photoId: "", setting: `file:${path}`, base: undefined, ours: undefined, theirs: undefined,
      picked: "ours", oursChangedAt: null, theirsChangedAt: null,
    });
    for (const p of new Set([...Object.keys(tf), ...Object.keys(bf)])) {
      if (!p.startsWith(BLOBS) || tf[p] === bf[p] || tf[p] === of[p] || isLocalDataPath(p, snap.localKeys)) continue;
      if (!tf[p] && pixelIdOfFile(lastName(p))) continue;
      if (of[p] !== bf[p]) {
        conflicts.push(conflict(p));
        continue;
      }
      const owner = ids.get(p.slice(BLOBS.length, p.lastIndexOf("/")));
      const name = owner ? blobFileName(p, owner) : null;
      if (!name) continue;
      if (overLimit.includes(p) || (snap.blobs.has(p) && current[p] !== of[p])) {
        leftOut.push(p);
        continue;
      }
      const bytes = tf[p] ? await this.bridge().call<Uint8Array | null>("readBytes", dir, theirs, p) : null;
      await storage.putPhotoBlobFile(name, bytes);
    }
    const sections = this.deps.sections();
    const takeTheirs = sections.filter((s) => tf[s.path] !== bf[s.path] && tf[s.path] !== of[s.path] && of[s.path] === bf[s.path]);
    for (const s of sections) if (tf[s.path] !== bf[s.path] && tf[s.path] !== of[s.path] && of[s.path] !== bf[s.path]) conflicts.push(conflict(s.path));
    if (takeTheirs.length) {
      const texts = await this.bridge().call<Record<string, string | null>>("read", dir, theirs, takeTheirs.map((s) => s.path));
      for (const { path, section, extensionId } of takeTheirs) await this.writeSection(extensionId, section, texts[path] ?? null);
    }
    return { conflicts, leftOut };
  }

  /** Take other sides of the last merge's conflicts, and commit them. */
  resolve(picks: GitConflictPick[], options: { message?: string } = {}): Promise<GitWriteResult> {
    return this.write(async () => {
      const storage = this.storageOf();
      const dir = this.writeDir(storage);
      await this.initialized(dir);
      const byPhoto = new Map<string, { setting: string; value: unknown }[]>();
      for (const pick of picks) {
        const conflict = this.lastMerge.find((c) => c.photoId === pick.photoId && c.setting === pick.setting);
        if (!conflict || !conflict.photoId) throw new GitError("not-found", `The last merge left no conflict on ${pick.setting} of ${pick.photoId}.`, pick.photoId);
        const value = pick.take === "base" ? conflict.base : pick.take === "theirs" ? conflict.theirs : conflict.ours;
        byPhoto.set(pick.photoId, [...(byPhoto.get(pick.photoId) ?? []), { setting: pick.setting, value }]);
      }
      const current = this.currentPhotos(storage, byPhoto.keys());
      const photos = [...current].map(([id, photo]) => applyPicks(photo, byPhoto.get(id)!));
      const { restored, notInCatalogue } = await this.writingBack({ kind: "restore", photoIds: [...byPhoto.keys()] }, async () => {
        const back = await this.deps.restore(photos, "Resolve merge");
        await this.commitIn(storage, options.message?.trim() || "Resolve merge");
        return back;
      });
      return { savedFirst: null, restored, notInCatalogue, notInCommit: [], leftOut: [] };
    });
  }

  // ── data that stays on this computer ─────────────────────────────────────

  /** The data file's name for `key`, once `key`'s data stays on this computer:
   *  anything else would go into the next commit again. */
  private async localDataName(storage: HistoryStorage, key: string): Promise<string> {
    if (!(await storage.localPhotoDataKeys()).has(safeName(key)))
      throw new GitError("bad-path", "Only data that is kept on this computer can be taken out of a history.", key);
    return dataFileRest(key);
  }

  /** How many saved versions hold `key`'s data; none without a history. */
  async versionsHolding(key: string): Promise<number> {
    const storage = this.storageOf();
    const dir = this.writeDir(storage);
    if (!(await this.open(dir)).initialized) return 0;
    const name = await this.localDataName(storage, key);
    return this.write(() => this.bridge().call<number>("countData", dir, [name]));
  }

  /** Take `key`'s data out of every saved version, which gives those and the
   *  ones after them new ids. Resolves with how many held it. */
  takeOutOfHistory(key: string): Promise<number> {
    return this.write(async () => {
      const storage = this.storageOf();
      const dir = this.writeDir(storage);
      await this.initialized(dir);
      const name = await this.localDataName(storage, key);
      this.trees.clear();
      return this.bridge().call<number>("dropData", dir, [name]);
    });
  }

  // ── refs ─────────────────────────────────────────────────────────────────

  private refWrite<T>(name: Parameters<GitBridge["call"]>[0], ...args: unknown[]): Promise<T> {
    return this.write(async () => {
      const storage = this.storageOf();
      const dir = this.writeDir(storage);
      await this.initialized(dir);
      return this.bridge().call<T>(name, dir, ...args);
    });
  }

  async branches(): Promise<{ name: string; head: string; current: boolean }[]> {
    const dir = this.readDir(this.storageOf());
    await this.initialized(dir);
    return this.bridge().call("branches", dir);
  }

  /** Why createBranch would refuse `name`, asked before anything is made. */
  async branchNameProblem(name: string): Promise<GitNameProblem | null> {
    const dir = this.readDir(this.storageOf());
    await this.initialized(dir);
    return this.bridge().call("branchNameProblem", dir, name);
  }

  createBranch = (name: string, from?: string) => this.refWrite<void>("createBranch", name, from ?? "HEAD");
  renameBranch = (from: string, to: string) => this.refWrite<void>("renameBranch", from, to);
  removeBranch = (name: string) => this.refWrite<void>("deleteBranch", name);
  removeTag = (name: string) => this.refWrite<void>("deleteTag", name);

  createTag(name: string, options: { ref?: string; message?: string } = {}): Promise<void> {
    return this.write(async () => {
      const storage = this.storageOf();
      const dir = this.writeDir(storage);
      await this.initialized(dir);
      await this.bridge().call("createTag", dir, name, { ref: options.ref ?? "HEAD", message: options.message, author: options.message ? await this.author(dir, true) : undefined });
    });
  }

  async tags(): Promise<{ name: string; target: string; message: string | null }[]> {
    const dir = this.readDir(this.storageOf());
    await this.initialized(dir);
    return this.bridge().call("tags", dir);
  }

  // ── remotes ──────────────────────────────────────────────────────────────

  async remotes(): Promise<{ name: string; url: string; usable: boolean }[]> {
    const dir = this.readDir(this.storageOf());
    await this.initialized(dir);
    return this.bridge().call("remotes", dir);
  }

  addRemote = (extensionId: string, name: string, url: string) => this.refWrite<void>("addRemote", extensionId, name, url);
  removeRemote = (name: string) => this.refWrite<void>("removeRemote", name);

  private async withRequest<T>(signal: AbortSignal | undefined, onProgress: Progress | undefined, run: (requestId: string) => Promise<T>): Promise<T> {
    const bridge = this.bridge();
    const requestId = `git-${++this.requests}-${Date.now()}`;
    if (signal?.aborted) throw new GitError("cancelled", "Stopped.");
    const stop = () => void bridge.call("cancel", requestId).catch(() => {});
    signal?.addEventListener("abort", stop, { once: true });
    const unlisten = onProgress
      ? bridge.onProgress((e) => {
          if (e.requestId === requestId) onProgress({ phase: e.phase, loaded: e.loaded, total: e.total });
        })
      : () => {};
    try {
      return await run(requestId);
    } finally {
      unlisten();
      signal?.removeEventListener("abort", stop);
    }
  }

  fetch(extensionId: string, name: string, options: { signal?: AbortSignal; onProgress?: Progress } = {}): Promise<void> {
    return this.write(() => this.fetchNow(extensionId, name, options));
  }

  private async fetchNow(extensionId: string, name: string, options: { signal?: AbortSignal; onProgress?: Progress }): Promise<void> {
    const storage = this.storageOf();
    const dir = this.writeDir(storage);
    await this.initialized(dir);
    await this.withRequest(options.signal, options.onProgress, (requestId) => this.bridge().call("fetch", dir, extensionId, name, requestId));
  }

  push(extensionId: string, name: string, options: { branch?: string; signal?: AbortSignal; onProgress?: Progress } = {}): Promise<void> {
    return this.write(async () => {
      const storage = this.storageOf();
      const dir = this.writeDir(storage);
      await this.initialized(dir);
      const branch = options.branch ?? (await this.bridge().call<{ branch: string | null }>("info", dir)).branch;
      if (!branch) throw new GitError("not-found", "Switch to a branch, or name one, to push.");
      await this.withRequest(options.signal, options.onProgress, (requestId) => this.bridge().call("push", dir, extensionId, name, { branch }, requestId));
    });
  }

  async pull(extensionId: string, name: string, options: { signal?: AbortSignal; onProgress?: Progress } = {}): Promise<GitMergeResult> {
    await this.fetch(extensionId, name, options);
    const dir = this.readDir(this.storageOf());
    const { branch } = await this.bridge().call<{ branch: string | null }>("info", dir);
    if (!branch) throw new GitError("not-found", "Switch to a branch before pulling into it.");
    return this.merge(`refs/remotes/${name}/${branch}`);
  }

  // ── carrying commits without a remote ────────────────────────────────────

  async pack(options: { ref: string; have?: string[] }): Promise<{ bytes: Uint8Array; head: string; ref: string }> {
    const dir = this.readDir(this.storageOf());
    await this.initialized(dir);
    const { bytes, head } = await this.bridge().call<{ bytes: Uint8Array; head: string }>("pack", dir, { ref: options.ref, have: options.have ?? [] });
    return { bytes, head, ref: options.ref };
  }

  unpack(pack: { bytes: Uint8Array; head: string }, options: { as: string }): Promise<{ ref: string; head: string }> {
    return this.refWrite("unpack", pack.bytes, { head: pack.head, as: options.as });
  }

  // ── automatic commits ────────────────────────────────────────────────────

  /** Before a change to many photos at once (Paste Settings, Sync): commit
   *  what changed, so the batch can be taken back from the history. */
  async beforeBatch(label: string, ids: readonly string[]): Promise<void> {
    if (ids.length < 2) return;
    await this.autoCommit(this.deps.storage(), `Before ${label}`, "before-batch");
  }

  /** The edits an extension is writing, and the run of them it is part of. */
  private batch: { source: string; at: number; photos: Set<string>; before: Map<string, EditBefore>; offActive: boolean; taken: boolean } | null = null;

  /** An extension (`writes[].source`) is about to store edits, each with the
   *  photo's edit as it stands before. Writes of one extension that follow
   *  each other closely are one batch; once a batch reaches a second photo, a
   *  snapshot is taken of the catalogue as it stood before the batch's first
   *  write, so a batch an extension makes (Sync, one photo at a time) can be
   *  taken back whether or not it called beforeBatch. Editing by hand isn't a
   *  batch, though the panels are extensions too: only a run that writes a
   *  photo other than the one the person has open counts. Resolves when the
   *  write may go on, or is undefined when it may at once. `label` names the
   *  extension. */
  noteEditWrites(writes: readonly EditWrite[], label: string): Promise<void> | undefined {
    if (writes.length === 0) return undefined;
    const now = Date.now();
    const source = writes[0].source;
    const ongoing = this.batch && this.batch.source === source && now - this.batch.at < (this.deps.batchWindowMs ?? BATCH_WINDOW_MS);
    if (!ongoing) this.batch = { source, at: now, photos: new Set(), before: new Map(), offActive: false, taken: false };
    const batch = this.batch!;
    batch.at = now;
    const active = this.deps.activePhotoId?.() ?? null;
    for (const w of writes) {
      batch.photos.add(w.photoId);
      if (w.photoId !== active) batch.offActive = true;
      if (!batch.before.has(w.photoId)) batch.before.set(w.photoId, { edit: w.before, editStamp: w.beforeStamp });
    }
    // A history write under way made its own snapshot first (and may be the
    // writer: a write-back's listener).
    if (batch.taken || batch.photos.size < 2 || !batch.offActive || this.busy > 0) return undefined;
    batch.taken = true;
    const storage = this.deps.storage();
    if (!storage || !this.deps.bridge() || !this.mayWrite(storage)) return undefined;
    const dir = storage.history().write!;
    const before = new Map(batch.before);
    return (async () => {
      try {
        if (!(await this.open(dir)).initialized) return;
        await this.write(() => this.commitIn(storage, `Before ${label} changed several photos`, { auto: "before-batch", editsBefore: before }));
      } catch (e) {
        console.warn("[git] the snapshot before a batch wasn't taken:", e);
      }
    })();
  }

  /** When a project is left: commit what changed (unless `commit` is false),
   *  let a checkout's lock go, and close its history. */
  async leaving(storage: HistoryStorage | null, { commit = true }: { commit?: boolean } = {}): Promise<void> {
    if (commit) await this.autoCommit(storage, "Closed the project", "closed");
    await this.deps.lock().releaseWorkspaceLock().catch(() => {});
    const dir = storage?.history().read;
    if (dir && this.opened.has(dir)) {
      this.opened.delete(dir);
      await this.deps.bridge()?.call("close", dir).catch(() => {});
    }
  }

  /** Commit what changed while the history wasn't looking: the app quit, the
   *  command line wrote, or a read-only spell was folded back. */
  async catchUp(): Promise<void> {
    await this.autoCommit(this.deps.storage(), "Changes since the last snapshot", "caught-up");
  }

  private async autoCommit(storage: HistoryStorage | null, message: string, auto: GitAutoReason): Promise<void> {
    if (!storage || !this.deps.bridge() || !this.mayWrite(storage)) return;
    const dir = storage.history().write!;
    try {
      if (!(await this.open(dir)).initialized) return;
      await this.write(() => this.commitIn(storage, message, { auto }));
    } catch (e) {
      console.warn(`[git] "${message}" wasn't committed:`, e);
    }
  }

  /** The conflicts the last merge picked a side for. */
  lastConflicts = (): PhotoConflict[] => [...this.lastMerge];

  /** A setting's value in a photo as a history holds it (for the panel). */
  static settingValue = settingValue;
}
