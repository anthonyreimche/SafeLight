// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The app's one project history service (git-service.ts) on the real catalogue,
// settings and bridge, its status for React, and the automatic commits the
// project's opening, leaving and batch changes ask for. The status is worked
// out only while something shows it, and the catch-up commit waits until the
// window is idle a while after an open, so neither touches the load path.

import { create } from "zustand";
import { catalogStorage, onHeldEditsChanged, type CatalogStorage } from "@/catalog/storage";
import { isMainWindow } from "@/project/catalog-file";
import { getSettings } from "@/state/settings-store";
import { useCatalogStore } from "@/state/catalog-store";
import { useLayoutStore, useUserLayouts } from "@/extensions/dock/layouts";
import { gitBridge } from "./git-bridge";
import { GitService, type GitStatus, type HistoryStorage } from "./git-service";
import { mirrorWorkspace } from "./mirror-format";
import { historySections } from "./sections";
import { restorePhotos } from "./write-back";
import { workspaceLock } from "./lock-api";
import { setHistoryHooks, type EditWriteNote } from "./hooks";
import { getExtensionName } from "@/extensions/param-registry";

function historyStorage(storage: CatalogStorage | null): HistoryStorage | null {
  const s = storage as Partial<HistoryStorage> | null;
  return s && typeof s.history === "function" && typeof s.heldRecords === "function" ? (s as HistoryStorage) : null;
}

const dataFileLimit = (): number => Math.max(0, getSettings().historyDataFileLimitMB) * 1024 * 1024;

export const history = new GitService({
  bridge: gitBridge,
  storage: () => historyStorage(catalogStorage()),
  isMainWindow,
  author: () => {
    const { personName, personEmail } = getSettings();
    return personName.trim() ? { name: personName.trim(), email: personEmail.trim() } : null;
  },
  workspace: () => {
    const active = useLayoutStore.getState().activeId;
    return mirrorWorkspace(active, useUserLayouts.getState().layouts[active] ?? null);
  },
  sections: historySections,
  blobLimitBytes: dataFileLimit,
  restore: restorePhotos,
  lock: workspaceLock,
  activePhotoId: () => useCatalogStore.getState().activePhotoId,
});

const EMPTY: GitStatus = {
  available: false, initialized: false, readOnly: false, branch: null, head: null,
  changedPhotos: 0, changedOther: [], leftOut: [], busy: false, author: null,
};

export const useHistoryStatus = create<GitStatus>(() => EMPTY);

const REFRESH_AFTER_MS = 1200;
let watchers = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let stopWatching: (() => void) | null = null;
let refreshing = false;
let again = false;

async function refresh(): Promise<void> {
  if (refreshing) {
    again = true;
    return;
  }
  refreshing = true;
  try {
    useHistoryStatus.setState(await history.status());
  } catch (e) {
    console.warn("[git] the history's status couldn't be read:", e);
  } finally {
    refreshing = false;
    if (again) {
      again = false;
      schedule();
    }
  }
}

function schedule(): void {
  if (watchers === 0) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void refresh();
  }, REFRESH_AFTER_MS);
}

/** Keep useHistoryStatus fresh while the returned call hasn't been made: a
 *  panel showing the status watches it as long as it is mounted. */
export function watchHistoryStatus(): () => void {
  if (watchers++ === 0) {
    const offEdits = onHeldEditsChanged(schedule);
    const offCatalog = useCatalogStore.subscribe((s, prev) => {
      if (s.photos !== prev.photos) schedule();
    });
    const offGit = gitBridge()?.onChanged(schedule) ?? (() => {});
    stopWatching = () => {
      offEdits();
      offCatalog();
      offGit();
    };
    void refresh();
  }
  return () => {
    if (--watchers > 0) return;
    stopWatching?.();
    stopWatching = null;
    if (timer) clearTimeout(timer);
    timer = null;
  };
}

/** Refresh the status now (after a call that changed the history). */
export const refreshHistoryStatus = (): void => {
  if (watchers > 0) void refresh();
};

// ── automatic commits ─────────────────────────────────────────────────────

/** Before Paste Settings or Sync changes `ids`: a snapshot, if the person
 *  wants one. Never fails the batch. */
export async function historyBeforeBatch(label: string, ids: readonly string[]): Promise<void> {
  if (!getSettings().historyCommitBeforeBatch) return;
  await history.beforeBatch(label, ids).catch(() => {});
}

/** The project whose storage this was has been left: its history is closed, after
 *  a snapshot if the person wants one and `snapshot` allows it. */
export function historyLeaving(storage: CatalogStorage, { snapshot }: { snapshot: boolean }): Promise<void> {
  const left = historyStorage(storage);
  if (!left || !gitBridge()) return Promise.resolve();
  return history.leaving(left, { commit: snapshot && getSettings().historyCommitOnClose }).catch(() => {});
}

const CATCH_UP_AFTER_MS = 15_000;

/** A project was opened: once the window has been idle a while, commit what
 *  changed since the history's last commit, if the person wants that. */
export function historyOpened(): void {
  if (!gitBridge() || !isMainWindow()) return;
  setTimeout(() => {
    const run = () => {
      if (getSettings().historyCommitOnClose) void history.catchUp();
    };
    if (typeof requestIdleCallback === "function") requestIdleCallback(run, { timeout: 30_000 });
    else run();
  }, CATCH_UP_AFTER_MS);
}

/** Edits an extension is about to store: a batch of them gets a snapshot
 *  first, if the person wants one (git-service noteEditWrites). */
function historyEditWrites(writes: readonly EditWriteNote[]): Promise<void> | undefined {
  if (!getSettings().historyCommitBeforeBatch || writes.length === 0) return undefined;
  return history.noteEditWrites(writes, getExtensionName(writes[0].source));
}

/** A file over the size limit stays out of the commits. Unsure of whether there
 *  are any, it counts as left out, which keeps the file. */
async function historyLeavesOut(bytes: number): Promise<boolean> {
  if (!gitBridge() || bytes <= dataFileLimit()) return false;
  return history.head().then(
    (head) => head.initialized,
    () => true,
  );
}

setHistoryHooks({
  opened: historyOpened,
  leaving: historyLeaving,
  beforeBatch: historyBeforeBatch,
  editWrites: historyEditWrites,
  leavesOut: historyLeavesOut,
});
