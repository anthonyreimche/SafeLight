// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Project state: which folder is open, its folder tree, and the open/reopen
// flows. "Open Folder" is the only way photos enter Safelight — the folder IS
// the catalogue, with .safelight/ as its working directory.

import { create } from "zustand";
import type { CatalogPhoto } from "@/catalog/types";
import { settleDecodedAs } from "@/catalog/settle-decoded-as";
import { catalogStorage, setCatalogStorage } from "@/catalog/storage";
import { closeOpenPhoto } from "@/state/develop-store";
import { developView, holdDevelopView, type DevelopView } from "@/modules/develop/develop-view";
import { hasFileType } from "@/catalog/file-type-names";
import { onFileTypesChanged } from "@/catalog/file-types";
import { verifyPermission } from "@/catalog/permissions";
import { photoById, setLastProjectOpener, useCatalogStore } from "@/state/catalog-store";
import { useUIStore } from "@/state/ui-store";
import {
  isSupportedName,
  preDecodeRawsForCache,
  readMissingCaptureTimes,
  readPendingMetadata,
  repairMissingPreviews,
  settleFileReadings,
} from "@/modules/library/import-photos";
import { changesWhileClosed, refreshChangedFiles } from "@/modules/library/changed-files";
import { setRawCacheDir } from "@/raw/raw-cache";
import { warmRawDecoder } from "@/raw/raw-decoder";
import { detachedModule } from "@/state/detach";
import {
  ProjectStorage,
  flushLeftCopies,
  onLockLost,
  onSaveStatus,
  type CatalogRecovery,
} from "./project-storage";
import { storageDeps } from "./storage-deps";
import {
  CatalogDamagedError,
  CatalogTooNewError,
  CatalogUnreadableError,
  FolderAccessDeniedError,
  FolderUnavailableError,
} from "./catalog-errors";
import { fsErrorText, unended } from "./fs-errors";
import { shouldWarmDecodePool } from "./warm-decode";
import { ReadOnlyProjectError, type WorkingDirLocation } from "./working-dir";
import { APP_LOCK, ProjectHeldElsewhereError, type StorageLock } from "./storage-options";
import { alertDialog, choiceDialog } from "@/ui/components/ConfirmDialog";
import { dateTimeText, sentences, shownMessage, t } from "@/i18n";
import { workerDropKept } from "@/raw/cache-bridge";
import { keepHere, keptWorkingDir } from "./kept-here";
import {
  bindKept,
  KeptFolderUnsureError,
  refusedCatalogs,
  refuseKept,
  whereKeptFolderIs,
  type KeptCatalog,
  type RefusedCatalog,
} from "./kept-match";
import { moveBack, planMoveBack, type MovedBack } from "./move-back";
import { askMoveBack, tellMoveBackFailed, tellMoveBackRefused } from "./move-back-dialogs";
import {
  askRestore,
  askSameFolder,
  tellNothingToRestore,
  tellRestoreFailed,
  tellRestoreRefused,
  tellSameFolderFailed,
} from "./restore-dialogs";
import { planRestore, restoreCatalog } from "./restore-catalog";
import { lastChange, listSavedCopies, readSavedCopy, type SavedCopy } from "./saved-catalogs";
import { CATALOG, openSavedCopy } from "./catalog-file";
import { CatalogSwapError } from "./catalog-swap";
import { photoDataWritten } from "@/state/photo-blob-store";
import { refreshStoredThumbnails } from "@/state/edited-thumbnail";
import { watchFolderReturn } from "./folder-return";
import { SourceUnavailableError, onSourceBack, sourceOffline, sourceRefOf, stopSourceRoot, takenFrom } from "./library-sources";
import { getSettings } from "@/state/settings-store";
import {
  addRecentProject,
  getLastProject,
  lastRecentProject,
  listRecentProjects,
  recentHandle,
  removeRecentProject,
  whenRecentSource,
  type RecentProject,
} from "./recent";
import { namesFoldCase, pathKey } from "./reattach";
import { forgetRecentEdit, moveRecentEdits, showRecentEditsOf, type RecentEdit } from "./recent-edits";
import { isNativeFS, nativeDirectoryHandle, nativeFs, nativePathOf, pickNativeDirectory } from "./native-fs";
import { privilegedOsOpen } from "@/native/privileged";
import type { NativeOpenTarget } from "@/extensions/types";
import { scanProject, type FolderNode } from "./scan";
import { withMissingPhotos } from "./folder-counts";
import { visibleList } from "@/modules/library/photo-navigation";
import { historyHooks } from "@/git/hooks";
import { sweepLayerFilesSoon } from "@/state/layer-files";
import { isMainWindow } from "./catalog-file";
import { dropProjectNotices } from "@/state/notification-store";
import {
  adoptThumbnails,
  requestThumbnail,
  setThumbnailLoader,
  thumbnailGen,
} from "@/state/thumbnail-loader";

// Best-effort flush of the debounced catalogue on quit, so the last edits/imports
// in the final save window aren't lost (incremental saves cover the rest). The
// catalogues this window left go first, so the open one's write is asked for last.
if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", () => {
    flushLeftCopies();
    void catalogStorage().flush?.({ unloading: true });
  });
}

// How many photos the idle prefill reads ahead: the cells on screen read theirs on
// demand, so a bigger catalogue's rest is not worth holding in memory.
const PREFILL_LIMIT = 2000;

// Each append re-sorts and re-filters the whole catalogue for the grid, so once it
// holds this many photos an import appends at most every APPEND_SPACING ms.
const SPACED_APPEND_FROM = 2000;
const APPEND_SPACING = 250;

/** What an import finds, appended to the grid in batches: once per frame (`raf`),
 *  or at most every APPEND_SPACING ms once the catalogue holds SPACED_APPEND_FROM
 *  photos (`size`). `flush` appends what waits at once; `discard` drops it. */
export function createAppendBuffer<T>({
  append,
  size,
  raf,
  now,
}: {
  append: (items: T[]) => void;
  size: () => number;
  raf: (run: () => void) => void;
  now: () => number;
}): { push: (item: T) => void; flush: () => void; discard: () => void } {
  let waiting: T[] = [];
  let scheduled = false;
  let appendedAt = -Infinity;
  const flush = () => {
    if (waiting.length === 0) return;
    const items = waiting;
    waiting = [];
    appendedAt = now();
    append(items);
  };
  const frame = () => {
    scheduled = false;
    if (size() >= SPACED_APPEND_FROM && now() - appendedAt < APPEND_SPACING) schedule();
    else flush();
  };
  const schedule = () => {
    if (scheduled || waiting.length === 0) return;
    scheduled = true;
    raf(frame);
  };
  return {
    push(item) {
      waiting.push(item);
      schedule();
    },
    flush,
    discard() {
      waiting = [];
    },
  };
}

// Schedule low-priority work for when the main thread is idle (falls back to a
// short timeout where requestIdleCallback isn't available).
function onIdle(fn: () => void): void {
  const ric = (window as unknown as {
    requestIdleCallback?: (cb: () => void) => void;
  }).requestIdleCallback;
  if (ric) ric(fn);
  else setTimeout(fn, 200);
}

// Spin up the libraw decoder pool at idle, only in a window that decodes RAWs.
// Resolves once it is ready (immediately where it is not wanted), because the
// "Cache all" pre-decode sizes its concurrency from the warmed pool. A failed
// warm-up resolves too: decoding then runs on the pool's fallback size.
function warmDecoding(): Promise<void> {
  if (!shouldWarmDecodePool(detachedModule())) return Promise.resolve();
  return new Promise((resolve) => {
    onIdle(() => void warmRawDecoder().then(resolve, resolve));
  });
}

// Module-level abort controller for the current import, so stopImport() can
// cancel the expensive decode loop without touching Zustand (AbortController is
// mutable and shouldn't trigger re-renders).
let importAbort: AbortController | null = null;

/** The project an open under way is for, and its key (projectKey). */
let openingProject: { handle: FileSystemDirectoryHandle; key: string } | null = null;

/** What names a project, for the folder it last showed and to tell a second
 *  open of it: a source's extension, id and library, else the folder's path (its
 *  name in the browser). */
function projectKey(handle: FileSystemDirectoryHandle): string {
  const source = sourceRefOf(handle);
  return source
    ? `source:${source.extensionId}\n${source.id}\n${source.library}`
    : (nativePathOf(handle) ?? handle.name);
}

/** Leave the open under way, as closing it would: its walk stops, and a library
 *  source's listing with it. The caller bumps the generation, which keeps what
 *  the open finishes later out of the window. */
function leaveOpening(): void {
  importAbort?.abort();
  importAbort = null;
  if (openingProject) stopSourceRoot(openingProject.handle);
  openingProject = null;
}

// The open project's background passes (preview repair, Cache all pre-decode):
// stopped as the next project starts opening or this one closes, so they read,
// decode and write nothing more for a project the user has left.
let passesAbort: AbortController | null = null;

/** The open project's passes signal, for background work the user starts on it
 *  (Cache all now, Rebuild previews, Reimport): it aborts as the next project
 *  starts opening or this one closes. Undefined with no project open. */
export function projectPassSignal(): AbortSignal | undefined {
  return passesAbort?.signal;
}

// Generation counter — bumped on each openProject / closeProject so that an
// in-flight open whose generation no longer matches skips its finalization.
let openGen = 0;

/** Bumped by each tree refresh, so a walk that finishes after a later one started
 *  leaves the later one's tree in place. */
let treeRefreshSeq = 0;

/** The open project's folder tree as the last scan found it on disk; the tree
 *  shown also counts the photos whose original is missing (withMissingPhotos). */
let diskTree: FolderNode | null = null;

function shownTree(disk: FolderNode, photos: readonly CatalogPhoto[]): FolderNode {
  diskTree = disk;
  return withMissingPhotos(disk, photos);
}

/** Count the photos whose original is missing in the folder tree again, after one
 *  was relinked or removed: the disk is not walked again. */
export function recountMissingPhotos(): void {
  if (!diskTree || !useProjectStore.getState().tree) return;
  useProjectStore.setState({ tree: shownTree(diskTree, useCatalogStore.getState().photos) });
}

/** Whether the last open failed because the folder wasn't there; openRecent reads
 *  it to tell the banner which recent to offer removing. */
let folderUnavailable = false;

/** Stops waiting for the open project's folder to be back (folderAway). */
let stopFolderWatch: (() => void) | null = null;

function forgetFolderWatch(): void {
  stopFolderWatch?.();
  stopFolderWatch = null;
}

// The save of the catalogue the window last left. The next open waits for it to
// settle before reading catalog.json, as reopening that folder must find the save
// there; a failed save holds up no open.
let leftCatalogSaved: Promise<void> = Promise.resolve();

/** The name of the project each catalogue the window left belonged to. */
const leftProjects = new WeakMap<object, string>();

/** Leave the installed catalogue: Develop's open photo is committed to it and let go,
 *  what it holds is saved, and it is closed (setCatalogStorage) so it takes no more
 *  changes. The commit still reaches it, as a closed storage keeps what is written.
 *  Its history is closed; without `snapshot` it takes no snapshot of it first. */
function leaveCatalog({ snapshot = true }: { snapshot?: boolean } = {}): void {
  const storage = catalogStorage();
  leftProjects.set(storage, useProjectStore.getState().name);
  const committed = closeOpenPhoto(storage)
    ?.catch((error) => console.error("Couldn't save the edit left open on the project being closed", error))
    .then(() => storage.flush?.());
  const saving = storage.flush?.();
  const saved = Promise.all([saving, committed]).then(() => {}, () => {});
  if (saving || committed) leftCatalogSaved = saved;
  // The history's snapshot of the project left follows its last writes, and
  // holds up nothing: the next open doesn't wait for it. One whose catalogue
  // Safelight elsewhere took over takes none.
  const taken = storage === lockTakenFrom;
  lockTakenFrom = null;
  void saved.then(() => historyHooks.leaving(storage, { snapshot: snapshot && !taken }));
  setCatalogStorage(null);
  dropProjectNotices();
}

/** Photo formats a folder may hold that the importer can't read, by file extension.
 *  Other skipped files (notes, sidecars) are not photos and go unmentioned. */
const UNSUPPORTED_FORMATS: Record<string, string> = {
  ".jxl": "JXL",
  ".gif": "GIF",
  ".bmp": "BMP",
  ".psd": "PSD",
};

/** One line per unsupported photo format the scan skipped, the three most common. */
function describeSkippedFormats(skipped: Record<string, number>): string[] {
  const byFormat = new Map<string, number>();
  for (const [ext, n] of Object.entries(skipped)) {
    const format = UNSUPPORTED_FORMATS[ext];
    if (format) byFormat.set(format, (byFormat.get(format) ?? 0) + n);
  }
  return [...byFormat]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([format, count]) => t("project.notice.skippedFormat", { count, format }));
}

let hearingSaves = false;

/** Show why the open project's catalogue saves fail (saveError). A catalogue the window
 *  has left keeps saving for a while, unshown, and only tells this window if it
 *  gives up (storageNotice). Started by the first open: no catalogue saves before
 *  one. */
function hearSaves(): void {
  if (hearingSaves) return;
  hearingSaves = true;
  onLockLost((storage) => {
    if (storage === catalogStorage()) void answerLockTaken(storage);
  });
  onSaveStatus((status, storage) => {
    if (storage !== catalogStorage()) {
      const name = leftProjects.get(storage);
      if (!status.ok && status.gaveUp && name)
        useProjectStore.setState({
          storageNotice: t("project.saveFailed.left", { name, reason: status.reason }),
        });
      return;
    }
    useProjectStore.setState({
      saveError: status.ok
        ? null
        : t("project.saveFailed", { reason: status.reason }),
    });
  });
}

// Per-project persistence of the selected library folder, so a folder filter
// (and its non-recursive scope) survives an app restart — openProject runs on
// every launch via openLast and would otherwise reset the view to All Photos.
// Keyed by project so a different project never inherits a stale folder path.
const FOLDER_KEY = "sl_active_folder_v1";
let activeProjectKey = "";
let lastPersistedFolder: string | null | undefined;

function persistActiveFolder(folder: string | null): void {
  if (!activeProjectKey) return;
  try {
    localStorage.setItem(
      FOLDER_KEY,
      JSON.stringify({ project: activeProjectKey, folder }),
    );
  } catch {}
}

function restoreActiveFolder(project: string): string | null {
  try {
    const raw = localStorage.getItem(FOLDER_KEY);
    if (raw) {
      const v = JSON.parse(raw) as { project?: string; folder?: string | null };
      if (v && v.project === project) return v.folder ?? null;
    }
  } catch {}
  return null;
}

/** Whether a folder on this computer is there to open. One the bridge can't
 *  answer for counts as there: its open says otherwise. */
async function folderThere(handle: FileSystemDirectoryHandle): Promise<boolean> {
  const fs = nativeFs();
  const path = nativePathOf(handle);
  if (!fs || path === null) return true;
  return fs.exists(path).catch(() => true);
}

/** Whether this computer keeps a catalogue for a folder that isn't there, which
 *  opens without it. */
async function opensWithoutFolder(handle: FileSystemDirectoryHandle): Promise<boolean> {
  const fs = nativeFs();
  const path = nativePathOf(handle);
  if (!fs || path === null) return false;
  const base = getSettings().externalCatalogDir.trim() || null;
  return (await keptWorkingDir(fs, path, base).catch(() => null)) !== null;
}

/** Where the folder at `path`, which this computer keeps a catalogue for, is now:
 *  there, or under the letter its drive came back with; null when it is away. */
async function findKeptFolder(path: string): Promise<string | null> {
  const fs = nativeFs();
  return fs ? whereKeptFolderIs(fs, path, getSettings().externalCatalogDir.trim() || null) : null;
}

/** Turn an open failure into a verbose, actionable message for the error banner.
 *  The motivating case is a read-only source folder (a memory card) where the
 *  old code only console.error'd and left an unexplained empty library. */
function describeOpenError(e: unknown, name: string): string {
  if (e instanceof SourceUnavailableError)
    return t("project.openFailed.source", { name, reason: unended(shownMessage(e.cause)) });
  if (e instanceof ReadOnlyProjectError) {
    if (!e.redirectFailed) return t("project.openFailed.readOnly", { name });
    return e.cause instanceof Error
      ? t("project.openFailed.noStorageBecause", { name, reason: shownMessage(e.cause) })
      : t("project.openFailed.noStorage", { name });
  }
  if (e instanceof CatalogUnreadableError) return t("project.openFailed.unreadable", { name, reason: e.reason });
  if (e instanceof CatalogDamagedError) return t("project.openFailed.damaged", { name, reason: e.reason });
  if (e instanceof CatalogTooNewError) return t("project.openFailed.tooNew", { name });
  if (e instanceof FolderUnavailableError) return t("project.openFailed.away", { name });
  if (e instanceof FolderAccessDeniedError) return t("project.openFailed.macAccess", { name });
  return t("project.openFailed.other", { name, reason: unended(fsErrorText(e)) });
}

/** Tell the user how a catalogue that couldn't be used as saved was recovered. */
function describeRecovery(recovered: CatalogRecovery, name: string): string {
  const how = t(recovered.from === "backup" ? "project.recovered.backup" : "project.recovered.reimported", { name });
  return recovered.kept ? sentences([how, t("project.recovered.kept", { file: recovered.kept })]) : how;
}

interface ProjectState {
  root: FileSystemDirectoryHandle | null;
  name: string;
  tree: FolderNode | null;
  opening: boolean;
  /** The folder being opened, for the veil shown until its catalogue is read. */
  openingName: string;
  /** New-file import progress for the loading bar. total=0 when not importing. */
  importDone: number;
  importTotal: number;

  /** Blocking message shown when opening a folder failed (e.g. it's read-only
   *  and no writeable catalogue location could be established). null = no error. */
  openError: string | null;
  /** Whether openError is about a folder Safelight can't write to, which a
   *  separate catalogue location in Preferences can fix. */
  openErrorReadOnly: boolean;
  /** Non-blocking notice shown when a read-only folder's catalogue was redirected
   *  to a writeable location, so the user knows where their data lives. */
  storageNotice: string | null;
  /** Why the open project's last catalogue save failed, while its saves keep
   *  failing (the storage tries again by itself). null = the last save landed. */
  saveError: string | null;
  /** The recent project whose folder wasn't there when opened from the welcome
   *  grid, while openError says so. The banner offers to remove it. */
  openErrorRecentId: string | null;
  /** Bumped when a recent is removed from outside the welcome grid, so the grid
   *  reads the list again. */
  recentsRevision: number;
  /** Drop the recent behind openError from the recents list and clear the error. */
  removeFailedRecent: () => Promise<void>;
  /** Dismiss the current open error / storage notice banners. */
  dismissOpenError: () => void;
  dismissStorageNotice: () => void;

  /** Whether the open project's catalogue, history and previews are kept in this
   *  computer's own data rather than the folder's .safelight (kept-here.ts), or
   *  are a library source's, which always are. */
  keptOnThisComputer: boolean;
  /** Whether the open project's folder isn't there (its drive is unplugged) and the
   *  project is open on the catalogue this computer keeps for it: every photo is
   *  marked missing (CatalogPhoto.missing), and nothing on disk can be changed. The
   *  project opens again by itself once the folder is back. */
  folderAway: boolean;
  /** Keep the open project's catalogue on this computer: save and leave it, copy
   *  it into this computer's data, and open the project again on the copy. True
   *  once it is kept (already, or now); false with no project open or in a build
   *  with no data folder of its own. Rejects when the copy fails, the project open
   *  again as it was. Calls made while one runs share it. */
  keepOnThisComputer: () => Promise<boolean>;

  /** Move the open project's catalogue, kept on this computer, back into its folder,
   *  with what was changed here: the person is shown what changed in both places and
   *  asked, both are kept as they were (move-back.ts), and the project opens again on
   *  the folder's. True once it is moved; false when the project isn't kept here,
   *  they said no, or it couldn't be, which they are told. Calls made while one runs
   *  share it. */
  moveCatalogueToFolder: () => Promise<boolean>;

  /** Folder picker → open as project. Must run within a user gesture. */
  openProjectPicker: () => Promise<void>;
  openProject: (handle: FileSystemDirectoryHandle) => Promise<void>;
  /** Open a folder chosen from the welcome grid. Re-grants permission inside
   *  the click gesture (browser), then opens via the normal openProject path. */
  openRecent: (entry: RecentProject) => Promise<void>;
  /** Reopen the last project if its permission survived; otherwise flag the
   *  reconnect flow (re-granting needs a user gesture). */
  openLast: () => Promise<void>;
  /** Open what the OS handed the app: the folder as the project, and for a file
   *  its photo selected once the catalogue has it. Waits for a project that is
   *  still opening (the last one, at launch) rather than being dropped. */
  openFromOs: (target: NativeOpenTarget) => Promise<void>;
  /** Open the project a recently edited photo is in, unless it is open, and
   *  select the photo there (the Library's Recent scope). */
  openRecentEdit: (entry: RecentEdit) => Promise<void>;
  /** Called from the reconnect button: re-request permission, then open. */
  reconnectLast: () => Promise<boolean>;
  /** Cancel an in-progress import. Already-imported photos are kept; the rest
   *  will be picked up on the next folder open. */
  stopImport: () => void;
  /** Close the current project and return to the welcome screen. */
  closeProject: () => void;
  /** Re-walk the open folder and refresh the tree (after a folder op on disk).
   *  Cheap: lists directories only, never re-decodes photos. */
  refreshTree: () => Promise<void>;
}

/** The photos the window shows selected, and the one open, by id, with the view
 *  Develop shows it at. */
interface ShownPhotos {
  selectedIds: ReadonlySet<string>;
  activePhotoId: string | null;
  view: DevelopView | null;
}

function shownPhotos(): ShownPhotos {
  const { selectedIds, activePhotoId } = useCatalogStore.getState();
  const view = developView();
  return {
    selectedIds: new Set(selectedIds),
    activePhotoId,
    view: view !== null && view.photoId === activePhotoId ? view : null,
  };
}

/** Where `photo`'s file is, and which contents it is known by. */
const fileFields = ({
  filename, relPath, folder, directoryHandle, fileHandle, fileSize, fileRevision, fileModified, fileHash,
}: CatalogPhoto) => ({
  filename, relPath, folder, directoryHandle, fileHandle, fileSize, fileRevision, fileModified, fileHash,
});

/** Select and open `shown` again in the catalogue the window holds now, but for
 *  photos it doesn't hold, Develop showing the one open at the view it had. */
function showAgain(shown: ShownPhotos): void {
  const { photos, setActivePhoto } = useCatalogStore.getState();
  const held = new Set(photos.map((p) => p.id));
  const selectedIds = new Set([...shown.selectedIds].filter((id) => held.has(id)));
  if (selectedIds.size > 0) useCatalogStore.setState({ selectedIds });
  if (shown.activePhotoId === null || !held.has(shown.activePhotoId)) return;
  holdDevelopView(shown.view);
  setActivePhoto(shown.activePhotoId);
}

/** How the next openProject opens the project again, set for it by
 *  keepOnThisComputer or by the answer to a project open elsewhere, and taken by
 *  it: `beforeRead` runs once the catalogue left is saved and before the new one is
 *  read, and the history takes no snapshot of the catalogue left; `shown` is shown
 *  again once the new one is read; `lock` is the writer lock the open takes. */
let reopening: { beforeRead?: () => Promise<void>; shown?: ShownPhotos; lock?: StorageLock } | null = null;

/** Where the open project's catalogue is, as its open found it: null with none.
 *  `workingDir` is its .safelight, wherever that is; null in the browser build. */
let openOn: { location: WorkingDirLocation; externalPath: string | null; workingDir: string | null } | null = null;

/** The keepOnThisComputer run in progress. */
let keeping: Promise<boolean> | null = null;

/** The moveCatalogueToFolder run in progress. */
let movingBack: Promise<boolean> | null = null;

/** The restoreEarlierCatalogue run in progress. */
let restoring: Promise<boolean> | null = null;

/** The open project's storage once Safelight elsewhere took its catalogue over (Open
 *  anyway there): it saves nothing more to it, and a catalogue kept on this computer
 *  takes what it holds. */
let lockTakenFrom: ProjectStorage | null = null;

/** Resolves once no project is opening. */
function untilOpened(): Promise<void> {
  return new Promise((resolve) => {
    if (!useProjectStore.getState().opening) return resolve();
    const stop = useProjectStore.subscribe((state) => {
      if (state.opening) return;
      stop();
      resolve();
    });
  });
}

/** keepHere for the project folder `root`, given the separate catalogue it is open
 *  on (null for the folder's own); null in a build with no data folder of its own
 *  to keep it in. */
function keeperOf(root: FileSystemDirectoryHandle): ((openOn: string | null) => Promise<string>) | null {
  const fs = nativeFs();
  const rootPath = nativePathOf(root);
  if (!isNativeFS() || !fs || rootPath === null || typeof fs.externalCatalogDir !== "function") return null;
  const base = getSettings().externalCatalogDir.trim() || null;
  return (openOn) => keepHere(fs, rootPath, base, openOn);
}

/** The files the open project's scan left out, counted by extension. */
let leftOut: Record<string, number> = {};

/** Open the project again, showing what it shows now, once an extension covers
 *  files its scan left out (file-types.ts): one installed or turned on since. */
async function takeInFileTypes(): Promise<void> {
  await untilOpened();
  const { root, folderAway, openProject } = useProjectStore.getState();
  if (!root || folderAway || !Object.keys(leftOut).some((ext) => hasFileType(ext))) return;
  leftOut = {};
  reopening = { shown: shownPhotos() };
  await openProject(root);
}

async function keepOpenProject(): Promise<boolean> {
  await untilOpened();
  const { root, keptOnThisComputer, openProject } = useProjectStore.getState();
  if (!root || openOn === null) return false;
  if (keptOnThisComputer) return true;
  const keep = keeperOf(root);
  if (!keep) return false;
  const from = openOn.location === "in-folder" ? null : openOn.externalPath;
  const carry = lockTakenFrom !== null && lockTakenFrom === catalogStorage() ? lockTakenFrom : null;
  let failure: unknown = null;
  reopening = {
    beforeRead: async () => {
      try {
        const dir = await keep(from);
        await carry?.writeCatalogTo(nativeDirectoryHandle(dir));
      } catch (error) {
        failure = error;
      }
    },
    shown: shownPhotos(),
  };
  await openProject(root);
  if (failure !== null) throw failure;
  return useProjectStore.getState().keptOnThisComputer;
}

async function moveOpenProjectBack(): Promise<boolean> {
  await untilOpened();
  const { root, name, folderAway } = useProjectStore.getState();
  const fs = nativeFs();
  const rootPath = nativePathOf(root);
  if (!root || !fs || rootPath === null || openOn?.location !== "this-computer" || openOn.externalPath === null)
    return false;
  if (folderAway) return tellMoveBackRefused("away");
  // Another window saves what is changed in it to the catalogue kept here.
  if (useUIStore.getState().detached.size > 0) return tellMoveBackRefused("windows");
  const kept = openOn.externalPath;
  const gen = openGen;
  let moved: MovedBack | null = null;
  let failure: unknown = null;
  try {
    await catalogStorage().flush?.();
    const plan = await planMoveBack(fs, rootPath, kept);
    const prefer = await askMoveBack(name, plan);
    if (prefer === null || gen !== openGen) return false;
    reopening = {
      beforeRead: async () => {
        try {
          moved = await moveBack(fs, rootPath, kept, { expected: plan.folderBytes, prefer });
          // They let the project open without its folder, which it no longer does.
          await workerDropKept(false).catch(() => {});
        } catch (error) {
          failure = error;
        }
      },
      shown: shownPhotos(),
    };
  } catch (error) {
    return tellMoveBackFailed(error);
  }
  await useProjectStore.getState().openProject(root);
  if (failure !== null) return tellMoveBackFailed(failure);
  const done = moved as MovedBack | null;
  if (done === null) return false;
  const { storageNotice } = useProjectStore.getState();
  const notice = t(done.keptAs ? "dialogs.moveBack.done" : "dialogs.moveBack.doneNoFile", { name });
  useProjectStore.setState({ storageNotice: storageNotice ? sentences([notice, storageNotice]) : notice });
  return true;
}

const separateBase = () => getSettings().externalCatalogDir.trim() || null;

/** Whether another window shows the open project too, or this is that window. */
const inSeveralWindows = () => useUIStore.getState().detached.size > 0 || detachedModule() !== null;

/** The catalogues saved for the open project, for the person to go back to one
 *  (saved-catalogs.ts); none with no project open, or in the browser build. */
export async function earlierCatalogues(): Promise<SavedCopy[]> {
  const fs = nativeFs();
  const sl = openOn?.workingDir;
  if (!fs || !sl) return [];
  return listSavedCopies(fs, { sl, rootPath: nativePathOf(useProjectStore.getState().root), base: separateBase() });
}

/** How long a restore waits for the catalogue left to have written all it had to. */
const RETIRE_WITHIN_MS = 15_000;

/** Resolves once nothing more is written to the catalogue of `storage`, which the
 *  window has left; rejects when its last changes still can't be saved. */
async function retired(storage: ReturnType<typeof catalogStorage>): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new CatalogSwapError("saving", "the catalogue's last changes aren't saved yet")),
      RETIRE_WITHIN_MS,
    );
  });
  try {
    await Promise.race([Promise.all([storage.retire?.(), photoDataWritten()]), late]);
  } finally {
    clearTimeout(timer);
  }
}

async function restoreIntoOpenProject(copy: SavedCopy): Promise<boolean> {
  await untilOpened();
  const { root, name } = useProjectStore.getState();
  const fs = nativeFs();
  const sl = openOn?.workingDir;
  const storage = catalogStorage();
  if (!root || !fs || !sl || lockTakenFrom === storage) return false;
  if (inSeveralWindows()) return tellRestoreRefused("windows");
  const gen = openGen;
  let edited: string[] | null = null;
  let failure: unknown = null;
  try {
    // Before the save, which may write over a session's backup.
    const bytes = await readSavedCopy(fs, copy);
    await storage.flush?.();
    if (useProjectStore.getState().saveError !== null) return tellRestoreRefused("saving");
    const plan = await planRestore(fs, sl, bytes);
    if (plan.goBack + plan.comeBack === 0) {
      await tellNothingToRestore();
      return false;
    }
    if (!(await askRestore(name, copy.at, plan)) || gen !== openGen) return false;
    reopening = {
      beforeRead: async () => {
        try {
          await retired(storage);
          edited = await restoreCatalog(fs, sl, bytes, copy.files);
        } catch (error) {
          failure = error;
        }
      },
      shown: shownPhotos(),
    };
  } catch (error) {
    return tellRestoreFailed(error);
  }
  await useProjectStore.getState().openProject(root);
  if (failure !== null) return tellRestoreFailed(failure);
  const restored = edited as string[] | null;
  if (restored === null) return false;
  refreshStoredThumbnails(restored);
  const { storageNotice } = useProjectStore.getState();
  const notice = t("dialogs.restore.done", { name, date: dateTimeText(copy.at) });
  useProjectStore.setState({ storageNotice: storageNotice ? sentences([notice, storageNotice]) : notice });
  return true;
}

/** Go back to a catalogue saved for the open project (earlierCatalogues): the person
 *  is shown what that does and asked, the catalogue open now is saved among them
 *  (restore-catalog.ts), and the project opens again. True once it is restored;
 *  false when they said no or it couldn't be, which they are told. Calls made while
 *  one runs share it. */
export function restoreEarlierCatalogue(copy: SavedCopy): Promise<boolean> {
  restoring ??= restoreIntoOpenProject(copy).finally(() => (restoring = null));
  return restoring;
}

/** The catalogues this computer keeps that the person said aren't the open
 *  project's (answerKeptFolder), while the project isn't on one kept here. */
export async function differentFolderAnswers(): Promise<RefusedCatalog[]> {
  const fs = nativeFs();
  const { root, keptOnThisComputer, folderAway } = useProjectStore.getState();
  const path = nativePathOf(root);
  if (!fs || path === null || openOn === null || keptOnThisComputer || folderAway) return [];
  return refusedCatalogs(fs, path, separateBase());
}

/** Take back having said the open project's folder isn't the one `kept` is for: the
 *  person is told what that changes and asked, and the project opens again on that
 *  catalogue; its own stays as it is. False when they said no or it couldn't be,
 *  which they are told. */
export async function takeKeptCatalogue({ kept, here }: RefusedCatalog): Promise<boolean> {
  await untilOpened();
  const { root } = useProjectStore.getState();
  const fs = nativeFs();
  const path = nativePathOf(root);
  if (!root || !fs || path === null || openOn === null) return false;
  if (inSeveralWindows()) return tellSameFolderFailed("windows");
  const gen = openGen;
  try {
    const held = openSavedCopy((await fs.read(`${kept.dir}/${CATALOG}`)).data);
    if (!held) throw new CatalogSwapError("unreadable", "the kept catalogue is damaged");
    const yes = await askSameFolder({
      path,
      last: kept.path,
      photos: held.file.photos.length,
      changedAt: lastChange(held.file) || kept.record.seenAt,
      inFolder: openOn?.location === "in-folder",
    });
    if (!yes || gen !== openGen) return false;
    await bindKept(fs, kept, path, here);
  } catch (error) {
    return tellSameFolderFailed(error);
  }
  await openAsKept(root, kept);
  return useProjectStore.getState().keptOnThisComputer;
}

export const useProjectStore = create<ProjectState>((set, get) => ({
  root: null,
  name: "",
  keptOnThisComputer: false,
  keepOnThisComputer() {
    keeping ??= keepOpenProject().finally(() => (keeping = null));
    return keeping;
  },
  moveCatalogueToFolder() {
    movingBack ??= moveOpenProjectBack().finally(() => (movingBack = null));
    return movingBack;
  },
  folderAway: false,
  tree: null,
  opening: false,
  openingName: "",
  importDone: 0,
  importTotal: 0,
  openError: null,
  openErrorReadOnly: false,
  storageNotice: null,
  saveError: null,
  openErrorRecentId: null,
  recentsRevision: 0,
  async removeFailedRecent() {
    const id = get().openErrorRecentId;
    if (id === null) return;
    await removeRecentProject(id);
    set((s) => ({ openError: null, openErrorRecentId: null, recentsRevision: s.recentsRevision + 1 }));
  },
  dismissOpenError: () => set({ openError: null, openErrorRecentId: null }),
  dismissStorageNotice: () => set({ storageNotice: null }),

  async openProjectPicker() {
    // Electron: native folder picker → absolute path → path-backed handle, so
    // the folder reconnects on next launch without a permission gesture.
    if (isNativeFS()) {
      const path = await pickNativeDirectory();
      if (!path) return; // user cancelled
      await get().openProject(nativeDirectoryHandle(path));
      return;
    }
    let handle: FileSystemDirectoryHandle;
    try {
      handle = await window.showDirectoryPicker({
        mode: "readwrite",
        id: "safelight-project",
      });
    } catch {
      return; // user cancelled
    }
    await get().openProject(handle);
  },

  async openProject(handle) {
    hearSaves();
    const reopen = reopening;
    reopening = null;
    const key = projectKey(handle);
    // Asked again for the project already opening (a double click): nothing new.
    // Anything else leaves that open at once, as closing it would.
    if (get().opening && openingProject?.key === key) return;
    // A folder that isn't there, and that this computer keeps no catalogue for,
    // leaves the open project as it was, saying so. It
    // counts as opening meanwhile, for a double click and for what waits on an open.
    if (!get().opening && nativeFs() && nativePathOf(handle) !== null) {
      const checkGen = openGen;
      openingProject = { handle, key };
      set({ opening: true, openingName: handle.name });
      const path = nativePathOf(handle)!;
      const inPlace = await folderThere(handle);
      const elsewhere = inPlace ? null : await findKeptFolder(path).catch(() => null);
      const there = inPlace || elsewhere !== null || (await opensWithoutFolder(handle));
      if (checkGen !== openGen || openingProject?.key !== key) return;
      if (elsewhere !== null) {
        openingProject = null;
        set({ opening: false });
        reopening = reopen;
        return get().openProject(nativeDirectoryHandle(elsewhere));
      }
      if (!there) {
        openingProject = null;
        folderUnavailable = true;
        const missing = new FolderUnavailableError(`ENOENT: no such directory, scandir '${nativePathOf(handle)}'`);
        console.warn(`[project] “${handle.name}” isn't there to open; the open project stays`);
        set({
          opening: false,
          openError: describeOpenError(missing, handle.name),
          openErrorReadOnly: false,
          openErrorRecentId: null,
        });
        return;
      }
    }
    leaveOpening();
    forgetFolderWatch();
    openingProject = { handle, key };
    // The project being left is saved and takes no more changes. Until the new
    // one's catalogue is read, a change has no catalogue to go into.
    leaveCatalog({ snapshot: reopen?.beforeRead === undefined });
    openOn = null;
    const gen = ++openGen;
    importAbort = new AbortController();
    const signal = importAbort.signal;
    passesAbort?.abort();
    passesAbort = new AbortController();
    const passes = passesAbort.signal;
    // The tree goes with the project: folder actions resolve its paths against
    // the root, which the new project takes once its catalogue is read.
    set({
      opening: true,
      openingName: handle.name,
      importDone: 0,
      importTotal: 0,
      openError: null,
      openErrorReadOnly: false,
      openErrorRecentId: null,
      storageNotice: null,
      saveError: null,
      tree: null,
      keptOnThisComputer: false,
      folderAway: false,
    });
    folderUnavailable = false;
    let source: ReturnType<typeof sourceRefOf>;
    try {
      // Clear the old catalogue immediately so the grid shows photos as they arrive
      // rather than showing the previous folder until the new one is fully loaded.
      useCatalogStore.getState().replaceCatalog([]);
      // Restore the folder this project was last viewing (or null = All Photos for
      // a first/different project). Seed lastPersistedFolder first so the change
      // subscription below doesn't redundantly re-write what we just restored.
      source = sourceRefOf(handle);
      activeProjectKey = key;
      showRecentEditsOf({ key, name: handle.name, path: nativePathOf(handle) });
      const restoredFolder = restoreActiveFolder(activeProjectKey);
      lastPersistedFolder = restoredFolder;
      // A Recent scope stays on across the projects it opens.
      useUIStore.getState().setActiveFolder(restoredFolder, { keepRecent: true });
    } catch (err) {
      // The open ends here, so the veil shown while opening must go with it.
      if (gen === openGen) set({ opening: false });
      throw err;
    }
    // Started when this project's storage is installed, once its catalogue is read
    // (onSkeletons).
    let decoderWarm: Promise<void> | null = null;
    const warmOnce = () => (decoderWarm ??= warmDecoding());
    // Safelight on another system or computer has the catalogue open: the person
    // is asked once this open has ended.
    let heldElsewhere: ProjectHeldElsewhereError | null = null;
    // The folder may be one a catalogue is kept for here, or a copy of it: asked too.
    let unsure: KeptFolderUnsureError | null = null;
    try {
      // The storage the open hands over once the catalogue is read (onSkeletons).
      let importing: ProjectStorage | null = null;
      // Newly decoded photos are appended in batches, not one re-render per photo.
      // The previews they bring go to the grid's loader, which lets go of them past
      // its cache like the ones it read: the storage reads them back from disk.
      const found = createAppendBuffer<CatalogPhoto>({
        append: (photos) => {
          if (gen !== openGen) return;
          useCatalogStore.getState().appendPhotos(photos);
          adoptThumbnails(
            photos.flatMap(({ id, thumbnailBlob: blob }) =>
              blob && importing?.mayForgetPreview(id) ? [{ id, blob }] : [],
            ),
          );
        },
        size: () => useCatalogStore.getState().photos.length,
        raf: (run) => void requestAnimationFrame(run),
        now: () => performance.now(),
      });

      // Queue cached previews for loading: visible cells request first (via the
      // Thumbnail IntersectionObserver); when idle, enqueue the rest in view order.
      // A library source's previews come over the network, so only the cells on
      // screen ask for them.
      const kickThumbnails = (photos: CatalogPhoto[], thumbGen: number) => {
        if (source) return;
        const toLoad = photos.filter((p) => !p.thumbnailUrl);
        const inView = visibleList().filter((p) => !p.thumbnailUrl);
        const seen = new Set(inView.map((p) => p.id));
        const ordered = [...inView, ...toLoad.filter((p) => !seen.has(p.id))];
        onIdle(() => {
          if (thumbnailGen() !== thumbGen) return; // a newer folder was opened
          for (const p of ordered.slice(0, PREFILL_LIMIT)) requestThumbnail(p.id);
        });
      };

      // The grid's preview reader for a project; its storage drops what it held of a
      // preview once the grid lets that one go.
      const previewLoader = (storage: ProjectStorage) =>
        setThumbnailLoader((id, stop) => storage.readPreview(id, { signal: stop }), {
          onEvict: (ids) => storage.forgetPreviews(ids),
        });

      // Phase 1 — the instant the catalogue is read, before the disk scan: install
      // this project's storage, a first import's too, so every change from now on
      // is stored in it, and paint the grid from the saved photos, so skeletons
      // appear with the UI rather than after.
      let painted = false;
      // The grid loader's generation once onSkeletons installed it.
      let loaderGen: number | null = null;
      const onSkeletons = (
        storage: ProjectStorage,
        rawCacheDir: FileSystemDirectoryHandle,
        skeletons: CatalogPhoto[],
      ) => {
        if (gen !== openGen) return;
        painted = skeletons.length > 0;
        setRawCacheDir(rawCacheDir);
        setCatalogStorage(storage);
        historyHooks.opened();
        if (isMainWindow()) sweepLayerFilesSoon();
        set({ root: handle, name: handle.name });
        importing = storage;
        loaderGen = previewLoader(storage);
        if (painted) {
          useCatalogStore.getState().finalizeCatalog(skeletons);
          if (reopen?.shown) showAgain(reopen.shown);
          kickThumbnails(skeletons, loaderGen);
        }
        warmOnce();
      };

      // The files of the photos painted, found before any new file is imported: one
      // opened while a long import runs is read from its file, not its preview. Only
      // what says where the file is and which it is, so a rating given meanwhile stays.
      const onFilesFound = (attached: CatalogPhoto[]) => {
        if (gen !== openGen || !painted) return;
        const byId = new Map(attached.map((photo) => [photo.id, photo]));
        const { photos, reconcileCatalog } = useCatalogStore.getState();
        reconcileCatalog(
          photos.map((photo) => {
            const found = byId.get(photo.id);
            return found ? { ...photo, ...fileFields(found) } : photo;
          }),
        );
      };

      await leftCatalogSaved;
      await reopen?.beforeRead?.();
      const opened = await ProjectStorage.open(
        handle,
        storageDeps,
        (photo) => {
          if (gen === openGen) found.push(photo);
        },
        onSkeletons,
        (done, total) => {
          if (gen === openGen) set({ importDone: done, importTotal: total });
        },
        signal,
        { ...(reopen?.lock ? { lock: reopen.lock } : {}), onFilesFound },
      );
      if (gen !== openGen) {
        found.discard(); // discard any stragglers if cancelled
        opened.storage.close(); // no window shows it, so it stops following the others
        return;
      }
      found.flush(); // drain any photos buffered since the last frame
      // Each photo as the storage holds it now, with the preview the grid shows:
      // the grid's copy is the one its loader and other windows' thumbnails
      // replace (revoking the URL before), while the storage may still hold that.
      const shown = useCatalogStore.getState().photos;
      const photos = opened.photos.map((photo) => {
        const held = opened.storage.heldPhoto(photo.id) ?? photo;
        const current = photoById(shown, photo.id);
        return current
          ? { ...held, thumbnailBlob: current.thumbnailBlob, thumbnailUrl: current.thumbnailUrl, previewEdit: current.previewEdit }
          : held;
      });
      // The storage, raw cache and name went in once the catalogue was read
      // (onSkeletons); the folder tree is known only now.
      openOn = {
        location: opened.storageLocation,
        externalPath: opened.externalPath,
        workingDir: opened.workingDir,
      };
      set({
        tree: shownTree(opened.tree, photos),
        keptOnThisComputer: opened.storageLocation === "this-computer" || opened.storageLocation === "source",
        folderAway: opened.folderAway,
      });
      const path = nativePathOf(handle);
      if (opened.folderAway && path !== null)
        stopFolderWatch = watchFolderReturn(
          () => findKeptFolder(path),
          (at) => {
            if (gen !== openGen) return;
            reopening = { shown: shownPhotos() };
            void get().openProject(at === path ? handle : nativeDirectoryHandle(at));
          },
        );
      const notices: string[] = [];
      if (opened.folderAway)
        notices.push(t("project.notice.away", { name: handle.name }));
      if (opened.recovered) notices.push(describeRecovery(opened.recovered, handle.name));
      // The catalog/previews/cache landed in a separate location (a read-only
      // source can't host its own .safelight). Tell the user where their data
      // lives. In explicit "external" mode this is expected, so stay quiet there.
      if (
        opened.storageLocation === "external" &&
        getSettings().catalogLocation !== "external"
      ) {
        notices.push(t("project.notice.separate", { name: handle.name, path: opened.externalPath ?? "" }));
      } else if (opened.promotedFromExternal) {
        // The folder is writeable again; edits made while it was read-only have
        // been folded back into its in-folder catalogue and the separate copy
        // retired. The pre-merge catalogue is kept under its own name, which no
        // session's backup writes over (working-dir.ts).
        notices.push(t("project.notice.merged", { name: handle.name }));
      }
      if (opened.unreadable.length > 0) {
        notices.push(
          t("project.notice.unreadableFolders", { count: opened.unreadable.length, folder: opened.unreadable[0] }),
        );
      }
      const offline = sourceOffline(handle)
        ? t("project.notice.sourceOffline", { name: handle.name })
        : null;
      if (offline) notices.push(offline);
      leftOut = opened.skipped;
      notices.push(...describeSkippedFormats(opened.skipped));
      if (notices.length > 0) set({ storageNotice: sentences(notices) });
      if (offline) {
        const shown = get().storageNotice;
        onSourceBack(handle, () => {
          if (gen !== openGen || get().storageNotice !== shown) return;
          const rest = notices.filter((n) => n !== offline);
          set({ storageNotice: rest.length > 0 ? sentences(rest) : null });
        });
      }
      // Phase 2 — the scan finished: attach handles, add new, drop removed. If we
      // painted skeletons, reconcile (keeps already-loaded previews); otherwise
      // (first import / no cache) finalize and kick off loading normally.
      if (painted) {
        useCatalogStore.getState().reconcileCatalog(photos);
      } else {
        // The loader keeps the import's previews it was handed, to let them go.
        const thumbGen = loaderGen ?? previewLoader(opened.storage);
        useCatalogStore.getState().finalizeCatalog(photos);
        if (reopen?.shown) showAgain(reopen.shown);
        kickThumbnails(photos, thumbGen);
      }
      // Remember this folder for the welcome grid, with the first photo's grid
      // preview as the card cover. Reattached photos load previews lazily, so
      // fall back to reading the cover off disk when no blob is in memory yet; a
      // library source's is never fetched for it.
      const first = photos[0];
      const cover = first
        ? first.thumbnailBlob ?? (await opened.storage.readPreview(first.id, { build: !source }))
        : null;
      if (gen !== openGen) return;
      await addRecentProject(handle, cover);
      // Its drive has another letter now: the card and edits of the old one go along.
      if (opened.movedFrom && opened.movedFrom !== key) {
        await removeRecentProject(opened.movedFrom);
        await moveRecentEdits(opened.movedFrom, { key, name: handle.name, path });
        set((s) => ({ recentsRevision: s.recentsRevision + 1 }));
      }
      // Persist the final import state now (don't rely on the debounced save or
      // the best-effort beforeunload flush, which can be cut short on app quit),
      // so newly-imported records survive even an immediate close.
      // AWAIT it: the background pre-decode below now runs several files in
      // parallel and saturates disk/CPU; a fire-and-forget catalogue write could
      // lose that race and never land, re-importing everything on the next open.
      // Flushing first guarantees catalog.json is durable before any heavy work.
      await catalogStorage().flush?.();
      // A popped-out window shows the main window's project; that one runs them.
      if (detachedModule() === null) {
        // Background: read the files another program changed while the project was
        // closed. The other passes leave the ones certain to have changed alone, as
        // that read covers what each of them would do.
        const changed = changesWhileClosed(photos);
        const resaved = new Set(changed.resaved);
        const rest = photos.filter((p) => !resaved.has(p));
        const refreshed = refreshChangedFiles(changed, passes).catch((error: unknown) =>
          console.warn("[project] changed files weren't read again:", error),
        );
        // Background: fill in previews for any records imported without one (decode
        // failed at scan time), updating them in place so they're never re-imported.
        void repairMissingPreviews(
          rest,
          (p, change) => useCatalogStore.getState().mergeRebuiltPhoto(p.id, change),
          passes,
        );
        // Background: read the capture times an earlier version's import missed.
        const dated = readMissingCaptureTimes(
          rest,
          (p, change) => useCatalogStore.getState().mergeRebuiltPhoto(p.id, change),
          passes,
        );
        // Background: note the decoder version the edits of an earlier Safelight were made on.
        void settleDecodedAs(passes).catch((error: unknown) =>
          console.warn("[project] the decoder versions of edited photos couldn't be noted:", error),
        );
        // Background: settle how the TIFFs, PNGs, netpbm files and some RAWs of an earlier version are read.
        void settleFileReadings(
          rest,
          (p, change) => {
            useCatalogStore.getState().mergeRebuiltPhoto(p.id, change);
            // An edited photo turned another way keeps no preview made before.
            if (change.rotation !== undefined && !change.thumbnailBlob) refreshStoredThumbnails([p.id], { force: true });
          },
          passes,
        );
        // Background: once the capture times and the changed files are in, as all of
        // these write a photo's exif, read the RAW metadata the import left pending
        // (frame size, as-shot white balance), then pre-decode RAWs so first Develop
        // open is instant. A cached decode is served without libraw, so a photo is
        // cached only once its as-shot white balance is known. Pass the full set (not just
        // newPhotos) so any RAW left unread or uncached by an interrupted earlier
        // run is done now; the per-photo checks skip ones already done. The
        // warm-up can outlast this project: one left meanwhile starts no pass.
        void Promise.all([warmOnce(), dated, refreshed]).then(async () => {
          if (passes.aborted) return;
          await readPendingMetadata(
            photos,
            (p, change) => useCatalogStore.getState().mergeRebuiltPhoto(p.id, change),
            passes,
          );
          // As the catalogue holds them now: a changed file's decode has another key.
          if (!passes.aborted)
            await preDecodeRawsForCache(useCatalogStore.getState().photos, { signal: passes });
        });
      }
    } catch (e) {
      // An open the person left (they opened something else) failed because it was
      // stopped. The grid was cleared when the open began; no project stays named
      // over it, nor takes the changes made from here, nor runs passes for it.
      if (gen === openGen) {
        if (e instanceof ProjectHeldElsewhereError) heldElsewhere = e;
        else if (e instanceof KeptFolderUnsureError) unsure = e;
        else console.error("[project] open failed:", e);
        folderUnavailable = e instanceof FolderUnavailableError;
        setCatalogStorage(null);
        passesAbort?.abort();
        passesAbort = null;
        set({
          openError: heldElsewhere || unsure ? null : describeOpenError(e, handle.name),
          openErrorReadOnly: e instanceof ReadOnlyProjectError,
          saveError: null,
          root: null,
          tree: null,
        });
      }
    } finally {
      if (gen === openGen) {
        importAbort = null;
        openingProject = null;
        set({ opening: false, importDone: 0, importTotal: 0 });
      }
    }
    if (heldElsewhere) await answerHeldElsewhere(handle, heldElsewhere, gen);
    if (unsure) await answerKeptFolder(handle, unsure, gen);
  },

  async openRecent(entry) {
    const handle = recentHandle(entry);
    if (!handle) {
      // Its extension isn't running, signed out, or shows another library now.
      if (entry.source)
        set({
          openError: t("project.openFailed.sourceNotRunning", { name: entry.name }),
          openErrorReadOnly: false,
          openErrorRecentId: entry.id,
        });
      return;
    }
    // Native handles have no permission API (verifyPermission treats them as
    // readable); browser handles re-prompt here, which is allowed because this
    // runs inside the card's click gesture.
    if (await verifyPermission(handle, true, "readwrite")) {
      await get().openProject(handle);
      if (folderUnavailable && get().openError) set({ openErrorRecentId: entry.id });
    } else {
      useCatalogStore.setState({ needsReconnect: true });
      set({ name: handle.name });
    }
  },

  async openLast() {
    const gen = openGen;
    const last = await lastRecentProject();
    if (!last) return;
    const handle = recentHandle(last);
    if (!handle) {
      // A library source whose extension starts after this: it opens once the source
      // is registered, unless the person opened something meanwhile. The launch
      // doesn't wait for it.
      if (last.source)
        void whenRecentSource(last).then((source) => {
          if (source && gen === openGen && !get().root && !get().opening) void get().openProject(source);
        });
      return;
    }
    // Re-verify silently; readwrite is needed for the .safelight/ cache.
    if (await verifyPermission(handle, false, "readwrite")) {
      await get().openProject(handle);
    } else {
      useCatalogStore.setState({ needsReconnect: true });
      set({ name: handle.name });
    }
  },

  async openFromOs(requested) {
    let target = requested;
    if (get().opening) {
      // One slot: a request made meanwhile replaces this one, which is then left to it.
      const taken = queuedOsOpen !== null;
      queuedOsOpen = requested;
      if (taken) return;
      await openingDone();
      target = queuedOsOpen ?? requested;
      queuedOsOpen = null;
    }
    const { file } = target;
    const { path, folderRel } = await projectHolding(nativePathOf(get().root), target.folder);
    if (nativePathOf(get().root) !== path) await get().openProject(nativeDirectoryHandle(path));
    // A folder that failed to open leaves no root, and nothing to select in.
    if (!file || nativePathOf(get().root) !== path) return;
    const foldCase = namesFoldCase();
    const name = pathKey(folderRel ? `${folderRel}/${file}` : file, foldCase);
    const photo = useCatalogStore.getState().photos.find((p) => pathKey(p.relPath, foldCase) === name);
    if (photo) useCatalogStore.getState().select(photo.id);
  },

  async openRecentEdit(entry) {
    const { project, photo } = entry;
    const isOpen = () => {
      const root = get().root;
      return root !== null && projectKey(root) === project.key;
    };
    if (!isOpen()) {
      const recent = (await listRecentProjects()).find((r) => r.id === project.key);
      if (recent) await get().openRecent(recent);
      else if (project.path !== null && nativeFs()) await get().openProject(nativeDirectoryHandle(project.path));
      else {
        set({
          openError: t("project.openFailed.notRecent", { name: project.name }),
          openErrorReadOnly: false,
          openErrorRecentId: null,
        });
        return;
      }
      // A folder that failed to open, or another opened meanwhile, has nothing to select.
      if (!isOpen()) return;
    }
    const { photos, select } = useCatalogStore.getState();
    const foldCase = namesFoldCase();
    const at = pathKey(photo.relPath, foldCase);
    const found = photoById(photos, photo.id) ?? photos.find((p) => !p.copyOf && pathKey(p.relPath, foldCase) === at);
    if (found) select(found.id);
    else await forgetRecentEdit(entry.key);
  },

  async reconnectLast() {
    const handle = await getLastProject();
    if (!handle) return false;
    if (!(await verifyPermission(handle, true, "readwrite"))) return false;
    await get().openProject(handle);
    return true;
  },

  stopImport() {
    importAbort?.abort();
  },

  closeProject() {
    ++openGen;
    leaveOpening();
    passesAbort?.abort();
    passesAbort = null;
    forgetFolderWatch();
    leaveCatalog();
    openOn = null;
    leftOut = {};
    set({
      root: null,
      name: "",
      tree: null,
      keptOnThisComputer: false,
      folderAway: false,
      opening: false,
      importDone: 0,
      importTotal: 0,
      storageNotice: null,
      saveError: null,
    });
    useCatalogStore.getState().replaceCatalog([]);
    activeProjectKey = ""; // stop persisting folder changes under the closed project
    showRecentEditsOf(null);
  },

  async refreshTree() {
    const { root, folderAway } = get();
    if (!root || folderAway) return;
    const gen = openGen;
    const seq = ++treeRefreshSeq;
    try {
      const { tree } = await scanProject(root, takenFrom(root, isSupportedName));
      if (gen === openGen && seq === treeRefreshSeq && get().root === root)
        set({ tree: shownTree(tree, useCatalogStore.getState().photos) });
    } catch (e) {
      // The disk and catalogue work that asked for the refresh has already landed;
      // the tree catches up on the next refresh or open.
      console.warn("[project-store] folder tree refresh failed:", e);
    }
  },
}));

/** Ask the person whether the folder `handle` is the one a catalogue is kept for on
 *  this computer, or a copy of it (`unsure`), and open it as they say: on that
 *  catalogue, or on its own, not asking again. Dismissed, it stays closed. `gen` is
 *  the open that couldn't tell: once another open has started, nothing more is done. */
async function answerKeptFolder(
  handle: FileSystemDirectoryHandle,
  { kept, here }: KeptFolderUnsureError,
  gen: number,
): Promise<void> {
  const fs = nativeFs();
  const path = nativePathOf(handle);
  if (!fs || path === null) return;
  const choice = await choiceDialog({
    title: t("dialogs.keptFolder.title"),
    message: t("dialogs.keptFolder.message", { last: kept.path, path }),
    choices: [
      { value: "other", label: t("dialogs.keptFolder.different") },
      { value: "same", label: t("dialogs.keptFolder.same") },
    ],
  });
  if (choice === null || gen !== openGen) return;
  try {
    await (choice === "same" ? bindKept : refuseKept)(fs, kept, path, here);
  } catch (error) {
    useProjectStore.setState({ openError: describeOpenError(error, handle.name), openErrorReadOnly: false });
    return;
  }
  if (gen !== openGen) return;
  if (choice === "same") await openAsKept(handle, kept);
  else await useProjectStore.getState().openProject(handle);
}

/** Open the folder `handle` on the catalogue `kept`, which was just bound to it. */
async function openAsKept(handle: FileSystemDirectoryHandle, kept: KeptCatalog): Promise<void> {
  const path = nativePathOf(handle);
  const shown = useProjectStore.getState().root === handle ? shownPhotos() : null;
  if (shown) reopening = { shown };
  await useProjectStore.getState().openProject(handle);
  // The answer moved the catalogue to this path itself, so the open sees no move.
  if (path === null || kept.path === path || nativePathOf(useProjectStore.getState().root) !== path) return;
  await removeRecentProject(kept.path);
  await moveRecentEdits(kept.path, { key: path, name: handle.name, path });
}

/** Ask the person what to do about the project `handle`, which Safelight on another
 *  system or computer has open (`held`), and do it: keep a catalogue of it on this
 *  computer and open it on that, open it anyway on the shared catalogue, or leave it
 *  closed. `gen` is the open that found it held: once another open has started,
 *  nothing more is done. */
async function answerHeldElsewhere(
  handle: FileSystemDirectoryHandle,
  held: ProjectHeldElsewhereError,
  gen: number,
): Promise<void> {
  const choice = await choiceDialog({
    title: t("project.elsewhere.title"),
    message:
      held.holder === "other-system"
        ? t("project.elsewhere.otherSystem", { name: handle.name })
        : t("project.elsewhere.otherComputer", { name: handle.name, host: held.heldBy.host }),
    choices: [
      { value: "take", label: t("project.elsewhere.openAnyway") },
      { value: "keep", label: t("project.elsewhere.keepHere") },
    ],
  });
  if (choice === null || gen !== openGen) return;
  const { openProject } = useProjectStore.getState();
  if (choice === "take") {
    console.warn(`[project] opening “${handle.name}” though Safelight on ${held.heldBy.host} has it open, as chosen`);
    reopening = { lock: { ...APP_LOCK, takeFromElsewhere: true } };
    await openProject(handle);
    return;
  }
  const keep = keeperOf(handle);
  if (!keep) return;
  useProjectStore.setState({ opening: true, openingName: handle.name });
  try {
    await keep(held.externalPath);
  } catch (error) {
    if (gen !== openGen) return;
    console.error("[project] the catalogue couldn't be kept on this computer:", error);
    useProjectStore.setState({
      opening: false,
      openError: t("project.elsewhere.keepFailed", { name: handle.name, reason: unended(fsErrorText(error)) }),
      openErrorReadOnly: false,
      openErrorRecentId: null,
    });
    return;
  }
  if (gen === openGen) await openProject(handle);
}

/** Tell the person Safelight elsewhere took over the open project's catalogue (Open
 *  anyway there), which `storage` saves nothing more to, and do what they choose:
 *  keep a catalogue on this computer, which takes the changes made here, or close
 *  the project. */
async function answerLockTaken(storage: ProjectStorage): Promise<void> {
  lockTakenFrom = storage;
  const gen = openGen;
  const { root, name, keptOnThisComputer } = useProjectStore.getState();
  if (root === null || keptOnThisComputer || keeperOf(root) === null) {
    await alertDialog({
      title: t("project.taken.title"),
      message: t("project.taken.close", { name }),
      confirmLabel: t("project.taken.closeProject"),
    });
    if (gen === openGen) useProjectStore.getState().closeProject();
    return;
  }
  const choice = await choiceDialog({
    title: t("project.taken.title"),
    message: t("project.taken.keep", { name }),
    cancelLabel: t("project.taken.closeProject"),
    choices: [{ value: "keep", label: t("project.elsewhere.keepHere") }],
  });
  if (gen !== openGen) return;
  if (choice === null) {
    useProjectStore.getState().closeProject();
    return;
  }
  try {
    await useProjectStore.getState().keepOnThisComputer();
  } catch (error) {
    console.error("[project] the catalogue couldn't be kept on this computer:", error);
  }
}

setLastProjectOpener({
  openLast: () => useProjectStore.getState().openLast(),
  reconnectLast: () => useProjectStore.getState().reconnectLast(),
});

/** Where `folder` sits under the project folder `root`, "/"-separated ("" for the
 *  root itself), or null when it isn't under it. */
function pathUnder(root: string, folder: string): string | null {
  const foldCase = namesFoldCase();
  const key = (p: string) => pathKey(p.replace(/[/\\]+/g, "/").replace(/\/$/, ""), foldCase);
  const r = key(root);
  const f = key(folder);
  if (f === r) return "";
  return f.startsWith(`${r}/`) ? f.slice(r.length + 1) : null;
}

/** A drive or volume root, a network share, or a home folder: a project once
 *  opened there would otherwise take in every photo opened from anywhere under it. */
function holdsTooMuch(path: string): boolean {
  const p = path.replace(/\\/g, "/").replace(/(?!^)\/+/g, "/").replace(/\/$/, "");
  return (
    /^([A-Za-z]:)?$/.test(p) ||
    /^\/\/[^/]+\/[^/]+$/.test(p) ||
    /^([A-Za-z]:)?\/(home|Users)\/[^/]+$/i.test(p) ||
    /^\/(Volumes|mnt)\/[^/]+$/.test(p) ||
    /^\/(run\/)?media\/[^/]+\/[^/]+$/.test(p)
  );
}

/** The project to open `folder` in: the open one when it holds the folder, else
 *  the nearest recent one that does, else the folder itself, so a photo opened
 *  from a project's subfolder doesn't start a project of its own there. */
async function projectHolding(
  openRoot: string | null,
  folder: string,
): Promise<{ path: string; folderRel: string }> {
  const openRel = openRoot === null ? null : pathUnder(openRoot, folder);
  if (openRoot !== null && openRel !== null) return { path: openRoot, folderRel: openRel };
  let best: { path: string; folderRel: string } | null = null;
  for (const { path } of await listRecentProjects()) {
    const rel = path === null || holdsTooMuch(path) ? null : pathUnder(path, folder);
    if (path === null || rel === null) continue;
    if (!best || rel.length < best.folderRel.length) best = { path, folderRel: rel };
  }
  return best ?? { path: folder, folderRel: "" };
}

// The latest request the OS made while a project was opening.
let queuedOsOpen: NativeOpenTarget | null = null;

function openingDone(): Promise<void> {
  return new Promise((resolve) => {
    const stop = useProjectStore.subscribe((s) => {
      if (s.opening) return;
      stop();
      resolve();
    });
  });
}

/** Open what the OS hands the app, both what was waiting when this window came
 *  up and what it asks for later. Desktop app only. */
export function watchOsOpen(): void {
  const bridge = privilegedOsOpen();
  if (!bridge) return;
  const open = async () => {
    let target: NativeOpenTarget | null = null;
    try {
      target = await bridge.take();
      if (target) await useProjectStore.getState().openFromOs(target);
    } catch (e) {
      console.error("[project] opening what the OS asked for failed:", e);
      const folderName = target?.folder.replace(/[/\\]+$/, "").split(/[/\\]/).pop() || target?.folder;
      useProjectStore.setState({
        openError: folderName
          ? describeOpenError(e, folderName)
          : t("project.openFailed.sent"),
        openErrorReadOnly: false,
        openErrorRecentId: null,
      });
    }
  };
  bridge.onRequest(() => void open());
  void open();
}

onFileTypesChanged(() => void takeInFileTypes());

// Mirror folder-selection changes to localStorage (debounced by value) so the
// choice persists across restarts. Registered once, after the store exists; the
// value guard keeps unrelated UI-store updates (sort, filter, grid size) cheap.
useUIStore.subscribe((s) => {
  if (s.activeFolder !== lastPersistedFolder) {
    lastPersistedFolder = s.activeFolder;
    persistActiveFolder(s.activeFolder);
  }
});
