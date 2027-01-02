// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The live workspace lock (#332): opening a locked workspace brings back the
// extension versions it keeps, in place of the installed ones, for as long as
// it is open, and leaving it puts the installed ones back. Nothing on disk under
// plugins/ changes, nor the disabled list or kept versions.
//
// One window asks (the one the person switched in); the others follow what it
// decided through `sl_ws_lock_live`, from folders already on disk. A workspace's
// swap survives a restart while it stays open; a history checkout's never does.

import { create } from "zustand";
import type { LockedCopy, WorkspaceLock } from "@/extensions/types";
import { readLock } from "./lock-model";
import { planLock, type LockRefusal, type LockSwap } from "./plan";
import { getSettings } from "@/state/settings-store";
import { notifyCore, type NoticeHandle } from "@/state/notification-store";
import { privilegedPlugins } from "@/native/privileged";
import { trackDownload } from "@/state/downloads";
import { useRunningPlugins } from "@/extensions/running-plugins";
import { bannedReason } from "@/extensions/trust";
import { checkReview, gateReviewed } from "@/extensions/install-gate";
import {
  isExtensionDisabled,
  provideLaunchLockedCopies,
  startLockedCopy,
  stopLockedCopy,
} from "@/extensions/loader";
import {
  markWorkspaceLockAccepted,
  onLayoutPicked,
  useUserLayouts,
  workspaceLock,
  workspaceShowing,
} from "@/extensions/dock";
import { sentences, shownMessage, t } from "@/i18n";
import { moduleEntry, useRegistry } from "@/extensions/registry";
import { isPlainObject } from "@/project/fs";
import { detachedModule } from "@/state/detach";
import { useCatalogStore } from "@/state/catalog-store";
import { refreshStoredThumbnails } from "@/state/edited-thumbnail";

export type LockSource = "switch" | "import" | "checkout";

const LIVE_KEY = "sl_ws_lock_live";
const NOTICE = "workspace-lock";

/** What a window runs from a lock: by extension id, the kept folder in use. */
export interface LiveLock {
  key: string;
  name: string;
  swaps: Record<string, string>;
  /** The person kept their own versions: not asked again until it is left. */
  declined?: boolean;
}

export interface LockAsk {
  name: string;
  swaps: LockSwap[];
  refusals: LockRefusal[];
  answer(use: boolean): void;
}

export const useWorkspaceLock = create<{ ask: LockAsk | null; live: LiveLock | null }>(() => ({
  ask: null,
  live: null,
}));

function readLive(raw: string | null): LiveLock | null {
  try {
    const v: unknown = JSON.parse(raw ?? "null");
    if (!isPlainObject(v)) return null;
    const { key, name, swaps, declined } = v;
    if (typeof key !== "string" || typeof name !== "string" || !isPlainObject(swaps)) return null;
    const clean = Object.fromEntries(
      Object.entries(swaps).filter((e): e is [string, string] => typeof e[1] === "string" && e[1].startsWith(`${e[0]}@`)),
    );
    return { key, name, swaps: clean, ...(declined === true ? { declined: true } : {}) };
  } catch {
    return null;
  }
}

function storedLive(): LiveLock | null {
  try {
    return readLive(localStorage.getItem(LIVE_KEY));
  } catch {
    return null;
  }
}

function persistLive(live: LiveLock | null): void {
  useWorkspaceLock.setState({ live });
  try {
    if (live) localStorage.setItem(LIVE_KEY, JSON.stringify(live));
    else localStorage.removeItem(LIVE_KEY);
  } catch {}
  void privilegedPlugins()?.locked?.setLive(live?.swaps ?? {}, live?.key ?? "").catch(() => {});
}

const isCheckout = (key: string) => key.startsWith("checkout:");

/** The bag-key prefixes of what `ids` register that draws into photos: their
 *  processing stages and display transforms, as running now. */
function pixelPrefixes(ids: readonly string[]): string[] {
  const { processingStages, pipelines } = useRegistry.getState();
  return [...Object.values(processingStages), ...Object.values(pipelines)]
    .filter((c) => ids.includes(c.extensionId))
    .map((c) => `${c.id}.`);
}

/** The previews of edited photos that use what `ids` draw are drawn again:
 *  another version of a stage may draw them differently, which their stored
 *  fingerprint can't show. Call it once the swapped versions run. */
function redrawPreviewsUsing(ids: readonly string[], also: readonly string[] = []): void {
  const prefixes = [...new Set([...pixelPrefixes(ids), ...also])];
  if (prefixes.length === 0) return;
  const edited = useCatalogStore.getState().photos.filter((p) => p.previewEdit !== undefined);
  refreshStoredThumbnails(
    edited.map((p) => p.id),
    { force: true, bagPrefixes: prefixes },
  );
}

async function stopSwaps(swaps: Record<string, string>): Promise<void> {
  const ids = Object.keys(swaps);
  const before = pixelPrefixes(ids);
  for (const id of ids) {
    try {
      await stopLockedCopy(id);
    } catch (e) {
      console.error(`[workspace] couldn't put ${id} back:`, e);
    }
  }
  if (ids.length) redrawPreviewsUsing(ids, before);
}

// An apply asked for later makes an earlier one stop where it is: a download
// that finishes for a workspace already left starts nothing.
let generation = 0;
let inflight: Promise<void> = Promise.resolve();

// The question still waiting, answered "no" by whatever is asked for next.
let pendingAnswer: ((use: boolean) => void) | null = null;

function queue(run: (gen: number) => Promise<void>): Promise<void> {
  const gen = ++generation;
  pendingAnswer?.(false);
  const next = inflight.catch(() => {}).then(() => (gen === generation ? run(gen) : undefined));
  inflight = next.catch(() => {});
  return next;
}

function ask(name: string, swaps: LockSwap[], refusals: LockRefusal[]): Promise<boolean> {
  return new Promise((resolve) => {
    const answer = (use: boolean) => {
      if (pendingAnswer !== answer) return;
      pendingAnswer = null;
      useWorkspaceLock.setState({ ask: null });
      resolve(use);
    };
    pendingAnswer = answer;
    useWorkspaceLock.setState({ ask: { name, swaps, refusals, answer } });
  });
}

// What the last workspace couldn't use: taken down when another is opened.
let refusedNotice: NoticeHandle | null = null;

function clearRefusals(): void {
  refusedNotice?.close();
  refusedNotice = null;
}

async function applyNow(lock: WorkspaceLock, source: LockSource, key: string, name: string, gen: number): Promise<void> {
  clearRefusals();
  const current = useWorkspaceLock.getState().live;
  if (current && current.key !== key) {
    await stopSwaps(current.swaps);
    persistLive(null);
  }
  if (lock.mode !== "lock") return;
  const here = useWorkspaceLock.getState().live;
  if (here?.key === key && (here.declined || Object.keys(here.swaps).length > 0)) return;

  const bridge = privilegedPlugins()?.locked;
  if (!bridge) return;
  let installedList: { id: string; version: string }[] = [];
  try {
    installedList = (await window.safelightNative?.plugins.list()) ?? [];
  } catch {}
  const plan = planLock({
    lock,
    scope: getSettings().workspaceLockScope,
    appVersion: __APP_VERSION__,
    installed: Object.fromEntries(installedList.map((m) => [m.id, m.version])),
    running: Object.fromEntries(
      useRunningPlugins.getState().instances.map((i) => [i.id, { version: i.version, source: i.source }]),
    ),
    isDisabled: isExtensionDisabled,
    bannedReason,
  });
  const refused = (texts: string[]) => {
    if (texts.length)
      refusedNotice = notifyCore(`${NOTICE}-refused`, {
        tone: "warning",
        message: t("workspace.refused.some", { name, reasons: sentences(texts) }),
      });
  };
  if (plan.swaps.length === 0) {
    refused(plan.refusals.map((r) => r.text));
    persistLive({ key, name, swaps: {} });
    return;
  }
  const preference = getSettings().workspaceLockSwap;
  if (preference === "never") {
    persistLive({ key, name, swaps: {}, declined: true });
    return;
  }
  const mustAsk = preference === "ask" || source !== "switch" || !lock.accepted;
  if (mustAsk) {
    const use = await ask(name, plan.swaps, plan.refusals);
    if (gen !== generation) return;
    if (!use) {
      persistLive({ key, name, swaps: {}, declined: true });
      return;
    }
    if (!isCheckout(key) && moduleEntry(useUserLayouts.getState().layouts, key)) markWorkspaceLockAccepted(key);
  }

  const swaps: Record<string, string> = {};
  const problems = plan.refusals.map((r) => r.text);
  const agreed = await bridge.list().catch((): LockedCopy[] => []);
  for (const [i, swap] of plan.swaps.entries()) {
    const { entry, id } = swap;
    const label = `${entry.name} ${entry.version}`;
    try {
      // A folder the person already agreed to here runs without asking again.
      let copy =
        agreed.find((c) => c.folder === `${id}@${entry.version}` && c.origin.sha256 === entry.sha256 && c.origin.accepted) ??
        null;
      if (!copy) {
        const review = await checkReview(entry.repo, entry.version);
        if (gen !== generation) break;
        const progress = notifyCore(NOTICE, { tone: "info", message: t("workspace.getting", { extension: label }), progress: i / plan.swaps.length });
        try {
          copy = await trackDownload(id, bridge.install({ id, version: entry.version, repo: entry.repo, sha256: entry.sha256 }));
        } finally {
          progress.close();
        }
        if (gen !== generation) break;
        // One question, once the files are on disk and before any of them runs:
        // what an install asks, and for a zip from a file, that it is one.
        const answer = copy.origin.accepted
          ? true
          : await gateReviewed(review, {
              label: entry.name,
              version: entry.version,
              onlyVerified: getSettings().onlyVerifiedExtensions,
              fromFile: copy.origin.source === "archive",
            });
        if (answer !== true) {
          const declined = copy.folder;
          await bridge.discard(declined).catch(() => {});
          if (answer) problems.push(t("workspace.refused", { extension: label, reason: answer }));
          continue;
        }
        if (gen !== generation) break;
      }
      await startLockedCopy(copy);
      swaps[id] = copy.folder;
      const folder = copy.folder;
      await bridge.accept(folder).catch((e) => console.warn(`[workspace] couldn't note the yes for ${folder}:`, e));
    } catch (e) {
      const said = { extension: label, reason: shownMessage(e) };
      problems.push(
        swap.installed
          ? t("workspace.refused.failedStays", { ...said, installed: swap.installed })
          : t("workspace.refused.failed", said),
      );
    }
  }
  if (gen !== generation) {
    await stopSwaps(swaps);
    return;
  }
  persistLive({ key, name, swaps });
  const count = Object.keys(swaps).length;
  if (count) {
    redrawPreviewsUsing(Object.keys(swaps));
    notifyCore(`${NOTICE}-done`, {
      tone: "success",
      message: t("workspace.using", { count, name }),
    });
  }
  refused(problems);
}

/** Bring back the versions `lock` keeps, in place of the installed ones, until
 *  another workspace is picked or `releaseWorkspaceLock` is called. `key` is a
 *  saved layout's id, or `checkout:<commit>` for a history checkout. A lock
 *  from history or a file always asks first; one this computer recorded asks
 *  as Preferences ▸ Extensions says. */
export function applyWorkspaceLock(
  lock: WorkspaceLock,
  options: { source: LockSource; key: string; name: string },
): Promise<void> {
  const clean = readLock(lock, { trusted: options.source === "switch" });
  return queue((gen) => applyNow(clean, options.source, options.key, options.name, gen));
}

/** Put the installed versions back and forget the live lock, after any apply
 *  under way stops. */
export function releaseWorkspaceLock(): Promise<void> {
  return queue(async () => {
    clearRefusals();
    const live = useWorkspaceLock.getState().live;
    if (!live) return;
    await stopSwaps(live.swaps);
    persistLive(null);
  });
}

/** "Put mine back" while a lock is in use: the installed versions come back,
 *  and the workspace doesn't ask again until it is left. */
export function keepMineWhileOpen(): Promise<void> {
  return queue(async () => {
    const live = useWorkspaceLock.getState().live;
    if (!live) return;
    await stopSwaps(live.swaps);
    persistLive(isCheckout(live.key) ? null : { key: live.key, name: live.name, swaps: {}, declined: true });
  });
}

// ── Following, launching, tidying ───────────────────────────────────────────

/** Swap to what another window decided, from folders already on disk. */
async function follow(next: LiveLock | null): Promise<void> {
  const prev = useWorkspaceLock.getState().live;
  useWorkspaceLock.setState({ live: next });
  const before = prev?.swaps ?? {};
  const after = next?.swaps ?? {};
  for (const id of Object.keys(before)) if (after[id] !== before[id]) await stopLockedCopy(id).catch(() => {});
  const wanted = Object.entries(after).filter(([id, folder]) => before[id] !== folder);
  if (wanted.length === 0) return;
  const copies = (await privilegedPlugins()?.locked?.list().catch(() => [])) ?? [];
  for (const [, folder] of wanted) {
    // Only what the person agreed to in this profile: the key any extension can
    // write names folders, it doesn't grant them.
    const copy = copies.find((c) => c.folder === folder && c.origin.accepted);
    if (copy) await startLockedCopy(copy).catch((e) => console.error(`[workspace] couldn't follow ${folder}:`, e));
  }
}

/** The kept versions to start at launch: those of the workspace still open.
 *  A checkout's, or one for a workspace no longer open or locked, is dropped. */
async function launchCopies(): Promise<Record<string, LockedCopy>> {
  const live = storedLive();
  if (!live) return {};
  const layout = moduleEntry(useUserLayouts.getState().layouts, live.key);
  const stillOpen = !isCheckout(live.key) && workspaceShowing() === live.key && workspaceLock(layout).mode === "lock";
  if (!stillOpen) {
    // Only the main window drops it: a pop-out opening mustn't end the lock
    // every other window follows.
    if (detachedModule() === null) persistLive(null);
    return {};
  }
  useWorkspaceLock.setState({ live });
  if (live.declined || Object.keys(live.swaps).length === 0) return {};
  const copies = (await privilegedPlugins()?.locked?.list()) ?? [];
  const out: Record<string, LockedCopy> = {};
  const valid: Record<string, string> = {};
  for (const [id, folder] of Object.entries(live.swaps)) {
    const copy = copies.find((c) => c.folder === folder && c.origin.accepted);
    if (!copy) continue;
    out[id] = copy;
    valid[id] = folder;
  }
  // A folder gone, changed or never agreed to leaves the record; the main
  // window writes back what can still start, so it agrees with main's.
  if (detachedModule() === null && Object.keys(valid).length !== Object.keys(live.swaps).length)
    persistLive({ ...live, swaps: valid });
  return out;
}

/** The kept folders any locked workspace still names, and those in use, and
 *  the zips those workspaces record (a file's zips wait there for the first
 *  switch). */
function kept(): { folders: string[]; zips: string[] } {
  const folders = new Set(Object.values(useWorkspaceLock.getState().live?.swaps ?? {}));
  const zips = new Set<string>();
  for (const layout of Object.values(useUserLayouts.getState().layouts)) {
    const lock = workspaceLock(layout);
    if (lock.mode !== "lock") continue;
    for (const [id, e] of Object.entries(lock.extensions)) {
      folders.add(`${id}@${e.version}`);
      if (e.sha256) zips.add(e.sha256);
    }
  }
  return { folders: [...folders], zips: [...zips] };
}

/** Remove kept versions no locked workspace names any more. Main window only. */
export function pruneKeptVersions(): Promise<void> {
  const { folders, zips } = kept();
  return (privilegedPlugins()?.locked?.prune(folders, zips) ?? Promise.resolve([])).then(
    () => undefined,
    () => undefined,
  );
}

let started = false;

/** Wire the lock to the dock and to other windows. Call once at boot, before
 *  the installed extensions load. */
export function initWorkspaceLock(): void {
  if (started) return;
  started = true;
  provideLaunchLockedCopies(launchCopies);
  onLayoutPicked((id) => {
    const layout = moduleEntry(useUserLayouts.getState().layouts, id);
    const lock = workspaceLock(layout);
    if (layout && lock.mode === "lock")
      void applyWorkspaceLock(lock, { source: "switch", key: id, name: layout.name });
    else if (useWorkspaceLock.getState().live || useWorkspaceLock.getState().ask) void releaseWorkspaceLock();
  });
  useUserLayouts.subscribe((s, prev) => {
    if (s.layouts === prev.layouts) return;
    const live = useWorkspaceLock.getState().live;
    if (!live || isCheckout(live.key)) return;
    if (workspaceLock(moduleEntry(s.layouts, live.key)).mode !== "lock") void releaseWorkspaceLock();
  });
  window.addEventListener("storage", (e) => {
    if (e.key === LIVE_KEY) void follow(readLive(e.newValue));
  });
}
