// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Extension lifecycle: loads built-in (pre-installed) and external extensions,
// and owns the enable/disable state. External plugins live in
// <userData>/plugins/<id>/ on disk, are served by the Electron app:// protocol
// under /__plugins__/, and are dynamic-imported as ESM. They never bundle
// React — they use api.react.
//
// Some extensions come with Safelight (bundled.ts): that copy runs while no
// version is installed, and in place of an installed one that won't start.
//
// Disabling an extension deactivates it and sweeps its registry contributions
// (panels, themes, layouts, settings) but keeps its files and stored settings.
// Uninstalling (external only) deletes both.

import { create } from "zustand";
import { bundledFolder, pluginFileUrl } from "./plugin-url";
import { bundledManifest, isBundledCopy, listExtensions, withBundled } from "./bundled";
import type { ExtensionManifest, ExtensionModule, LockedCopy, ModuleId, RemoteManifest } from "./types";
import { lockedManifests, noteLockedCopy } from "@/workspace/locked-copies";
import { fallbackModule, moduleEntry, useRegistry } from "./registry";
import { ExtensionTimeoutError } from "./guard";
import { useUIStore } from "@/state/ui-store";
import { applySavedTheme } from "./themes";
import { shownMessage } from "@/i18n";
import { MessageError } from "@/i18n/message-error";
import { deleteExtensionSettings } from "./ext-settings";
import { setExtensionName } from "./param-registry";
import { BUILTIN_EXTENSIONS } from "./builtin";
import { isReservedExtensionId } from "./core-extension";
import { CORE_MODULE_IDS, manifestIdRefusal, officialExtension } from "./official-extensions";
import { isNewer, isPrerelease } from "@/update/semver";
import { updateRepoFor } from "./sources";
import { useExtStoreUI, type ExtUpdateInfo } from "./store-ui";
import { importPluginModule } from "./plugin-module";
import { getSettings } from "@/state/settings-store";
import { privilegedPlugins } from "@/native/privileged";
import { trackDownload } from "@/state/downloads";
import {
  loadTrustList,
  bannedReasonForManifest,
  flagBannedExtension,
} from "./trust";
import {
  type ExtensionKind,
  extensionKinds,
  forgetExtension,
  noteExtensionRunning,
} from "./extension-kinds";
import {
  builtinExtension,
  isBuiltinActive,
  isInstanceLive,
  startBuiltin,
  startInstance,
  stopBuiltin,
  stopInstance,
  takeDisplaced,
} from "./instance";
import { keptVersion, setKept } from "./pins";
import { neededApp, runnableVersion } from "./release-picks";
import { useRunningPlugins } from "./running-plugins";
import { noteExtensionsStarting, useExternalPluginsSettled } from "./startup";
import { recordAppBlock, useStartFailures } from "./start-failures";
import { noteCommandPermission } from "./command-permissions";
import { noteGitPermission } from "./git-permission";
import { followSupersededNotes, noteSuperseded, takeSuperseded } from "./supersedes";

export { useExternalPluginsSettled, useRunningPlugins };

/** Whether an installed extension is running in this window. */
export const isPluginRunning = (id: string): boolean => isInstanceLive(id);

/** React hook: whether an installed extension is running in this window, that
 *  is installed, turned on and started. */
export const usePluginRunning = (id: string): boolean =>
  useRunningPlugins((s) => s.ids.includes(id));

// ─── Enable / disable state (persisted, synced across windows) ──────────────

const DISABLED_KEY = "sl_ext_disabled";

function parseDisabled(raw: string | null): string[] {
  try {
    const v = JSON.parse(raw ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function loadDisabled(): string[] {
  return parseDisabled(localStorage.getItem(DISABLED_KEY));
}

export const useDisabledExtensions = create<{ ids: string[] }>(() => ({
  ids: loadDisabled(),
}));

/** The ids of the installed external plugins and of those that come with
 *  Safelight, as the launch pass listed them; null until it has. */
export const useInstalledPlugins = create<{ ids: string[] | null }>(() => ({
  ids: null,
}));

export const isExtensionDisabled = (id: string): boolean =>
  useDisabledExtensions.getState().ids.includes(id);

// The list also lives in a file the main process keeps (extension-state.json),
// which `slu` reads and writes. localStorage stays the copy boot reads at once;
// the file wins when they differ, read before the installed extensions start.
// Changes go to the file as changes, not as the whole list, so one `slu` made
// while the app runs is kept for the next launch rather than overwritten.

interface DisabledFile {
  read(): Promise<string[] | null>;
  write(ids: string[]): Promise<void>;
}

let disabledFileQueue: Promise<unknown> = Promise.resolve();

/** Run `op` on the file after the ones asked for before it; undefined without
 *  the bridge (the browser build, an older Electron build). */
function withDisabledFile<T>(op: (file: DisabledFile) => Promise<T>): Promise<T | undefined> {
  const plugins = privilegedPlugins();
  const read = plugins?.readDisabled;
  const write = plugins?.writeDisabled;
  if (!read || !write) return Promise.resolve(undefined);
  const run = disabledFileQueue.then(() => op({ read, write }));
  disabledFileQueue = run.catch(() => {});
  return run;
}

const sameIds = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((id) => b.includes(id));

function writeDisabledChange(prev: readonly string[], next: readonly string[]): void {
  const added = next.filter((id) => !prev.includes(id));
  const removed = prev.filter((id) => !next.includes(id));
  if (added.length === 0 && removed.length === 0) return;
  withDisabledFile(async (file) => {
    const current = await file.read();
    const base = current ?? prev;
    const ids = [...base.filter((id) => !removed.includes(id)), ...added.filter((id) => !base.includes(id))];
    if (!current || !sameIds(current, ids)) await file.write(ids);
  }).catch((e: unknown) => console.warn("[extensions] could not save the turned-off extensions:", e));
}

/** The file's list once the changes queued before have reached it, or null
 *  when there is none to follow: no bridge, an unreadable file, or no file yet,
 *  which this window's list then starts. */
async function readDisabledFile(): Promise<string[] | null> {
  try {
    const ids = await withDisabledFile(async (file) => {
      const listed = await file.read();
      if (listed === null) await file.write(useDisabledExtensions.getState().ids);
      return listed;
    });
    return ids ?? null;
  } catch (e) {
    console.warn("[extensions] could not read the turned-off extensions; using this window's list:", e);
    return null;
  }
}

/** Make the file's list this window's, stopping what it turns off and starting
 *  the built-ins it turns on. Installed extensions it turns on start in the
 *  launch pass that follows. */
async function adoptDisabled(ids: string[]): Promise<void> {
  const prev = useDisabledExtensions.getState().ids;
  if (sameIds(prev, ids)) return;
  useDisabledExtensions.setState({ ids });
  try {
    localStorage.setItem(DISABLED_KEY, JSON.stringify(ids));
  } catch {}
  for (const id of ids.filter((x) => !prev.includes(x)))
    if (!builtinExtension(id)?.locked) await applyEnablement(id, false);
  for (const id of prev.filter((x) => !ids.includes(x))) {
    const builtin = builtinExtension(id);
    if (builtin && !builtin.locked) await applyEnablement(id, true);
  }
}

/** Record `ids` as the extensions turned off: in this window, in localStorage
 *  for the other windows and the next launch, and in the file `slu` shares. */
export function persistDisabled(ids: string[]): void {
  const prev = useDisabledExtensions.getState().ids;
  useDisabledExtensions.setState({ ids });
  try {
    localStorage.setItem(DISABLED_KEY, JSON.stringify(ids));
  } catch {}
  writeDisabledChange(prev, ids);
}

/** A manifest the trust list bans is flagged, logged as `verdict` and refused;
 *  true when it is. */
function refuseIfBanned(manifest: ExtensionManifest, verdict: string): boolean {
  const banned = bannedReasonForManifest(manifest);
  if (!banned) return false;
  flagBannedExtension({ id: manifest.id, name: manifest.name, reason: banned });
  console.warn(`[extensions] ${verdict} ${manifest.id}: ${banned}`);
  return true;
}

/** Activate/deactivate in this window (state is already persisted). An
 *  extension already in the requested state is left as it is. */
async function applyEnablement(id: string, enabled: boolean): Promise<void> {
  const builtin = builtinExtension(id);
  if (!enabled) {
    if (builtin) stopBuiltin(builtin);
    else {
      stopOwnCopy(id);
      // Turned off is off, whichever copy a workspace had running.
      if (isInstanceLive(id, "locked")) {
        stopInstance(id, "locked");
        noteLockedCopy(id, null);
      }
    }
    return;
  }
  if (builtin) {
    if (isBuiltinActive(id)) return;
    startBuiltin(builtin);
  } else {
    const installed = await listExtensions();
    const manifest = installed.find((m) => m.id === id);
    if (!manifest) return;
    if (refuseIfBanned(manifest, "blocked")) return;
    await loadOwnCopy(manifest);
    await retireSuperseded(manifest, installed);
  }
  applySavedTheme(); // the saved theme may belong to the re-enabled extension
}

/** Turn off the installed extensions `successor` replaces (its manifest's
 *  `supersedes`), once per pair, and leave a notice. Runs inside a queued
 *  change, so it switches them directly rather than queueing behind itself. */
async function retireSuperseded(
  successor: ExtensionManifest,
  installed: readonly ExtensionManifest[],
): Promise<void> {
  const retiring = takeSuperseded(successor, installed, isExtensionDisabled);
  if (retiring.length === 0) return;
  const ids = retiring.map((m) => m.id);
  persistDisabled([...useDisabledExtensions.getState().ids.filter((x) => !ids.includes(x)), ...ids]);
  const kinds = extensionKinds();
  for (const id of ids) {
    if (layoutSwitches(id, kinds)) recordLayoutExtension?.(id, false);
    await applyEnablement(id, false);
  }
  noteSuperseded(retiring.map((m) => ({ id: m.id, name: m.name, by: successor.name })));
}

/** retireSuperseded for every installed extension that is on and may run. */
async function retireAllSuperseded(installed: readonly ExtensionManifest[]): Promise<void> {
  for (const m of installed) {
    if (isExtensionDisabled(m.id) || bannedReasonForManifest(m) || manifestIdRefusal(m)) continue;
    try {
      await retireSuperseded(m, installed);
    } catch (e) {
      console.error(`[extensions] could not turn off what ${m.id} replaces:`, e);
    }
  }
}

// Changes run one at a time, in the order they were asked for. Starting an
// external extension waits on its import, so a change overlapping one still in
// flight could leave the extension running while it is recorded as off, or
// start it twice.
let enablementQueue: Promise<unknown> = Promise.resolve();
let queuedChanges = 0;

function queueEnablement<T>(change: () => Promise<T>): Promise<T> {
  queuedChanges++;
  const run = enablementQueue
    .then(() => change())
    .finally(() => {
      queuedChanges--;
    });
  enablementQueue = run.catch(() => {});
  return run;
}

/** True while a change asked for earlier hasn't finished: the disabled list
 *  may not yet say what extensions will end up on. */
export const enablementPending = (): boolean => queuedChanges > 0;

let recordLayoutExtension: ((id: string, enabled: boolean) => void) | null = null;

/** The dock sets how a layout showing remembers a change made to an extension
 *  outside it. The dock imports this module, so it supplies the call. */
export function onLayoutExtensionToggled(record: (id: string, enabled: boolean) => void): void {
  recordLayoutExtension = record;
}

export async function setExtensionEnabled(
  id: string,
  enabled: boolean,
): Promise<void> {
  if (builtinExtension(id)?.locked) return;
  const ids = useDisabledExtensions.getState().ids.filter((x) => x !== id);
  if (!enabled) ids.push(id);
  persistDisabled(ids);
  if (layoutSwitches(id, extensionKinds())) recordLayoutExtension?.(id, enabled);
  await queueEnablement(() => applyEnablement(id, enabled));
}

/** Follow enable/disable made in other windows. Call once at boot. */
export function initEnablement(): void {
  followSupersededNotes();
  const follow = (id: string, enabled: boolean) =>
    queueEnablement(() => applyEnablement(id, enabled)).catch((e: unknown) => {
      console.warn(
        `[extensions] following ${enabled ? "enable" : "disable"} of ${id} from another window failed:`,
        e,
      );
    });
  window.addEventListener("storage", (e) => {
    if (e.key !== DISABLED_KEY || e.newValue == null) return;
    const next = parseDisabled(e.newValue);
    const prev = useDisabledExtensions.getState().ids;
    useDisabledExtensions.setState({ ids: next });
    for (const id of next.filter((x) => !prev.includes(x))) void follow(id, false);
    for (const id of prev.filter((x) => !next.includes(x))) void follow(id, true);
  });
}

// ─── Saved layouts ─────────────────────────────────────────────────────────
// A saved layout the user lets switch extensions turns the ones they tick on
// and the rest off, for room and memory. Only extensions that just add
// interface (panels, tools, themes) can be ticked: never the locked core, a
// built-in kept across layouts, or an extension that renders into photos, nor
// one never seen running, which could be either.

/** Why a saved layout never switches an extension. */
export type LayoutExtensionHold = "pixels" | "unseen" | "kept";

/** Whether saved layouts leave `id` as the user set it: a built-in that says
 *  so, or an official extension whose list row does. A manifest can't claim it. */
export function keepsAcrossLayouts(id: string): boolean {
  const builtin = builtinExtension(id);
  if (builtin) return !!builtin.keepAcrossLayouts;
  return officialExtension(id)?.keepAcrossLayouts ?? false;
}

/** Why a saved layout never switches `id`, given what each extension has been
 *  seen doing, or null when it may. */
function layoutHold(
  id: string,
  kinds: Record<string, ExtensionKind>,
): LayoutExtensionHold | null {
  if (builtinExtension(id)?.locked || keepsAcrossLayouts(id)) return "kept";
  if (!Object.hasOwn(kinds, id)) return "unseen";
  return kinds[id] === "pixels" ? "pixels" : null;
}

function layoutSwitches(id: string, kinds: Record<string, ExtensionKind>): boolean {
  return layoutHold(id, kinds) === null;
}

export interface LayoutExtensionChoice {
  id: string;
  name: string;
  hold: LayoutExtensionHold | null;
}

/** Every extension a layout's checklist lists, by name: the built-ins but the
 *  locked core, and `installed` but banned ones. */
export function layoutExtensionChoices(
  installed: ExtensionManifest[],
): LayoutExtensionChoice[] {
  const kinds = extensionKinds();
  const choice = (id: string, name: string): LayoutExtensionChoice => ({
    id,
    name,
    hold: layoutHold(id, kinds),
  });
  const external = installed.filter(
    (m) => !bannedReasonForManifest(m) && !builtinExtension(m.id),
  );
  return [
    ...BUILTIN_EXTENSIONS.filter((b) => !b.locked).map((b) => choice(b.id, b.name)),
    ...external.map((m) => choice(m.id, m.name)),
  ].sort((a, b) => a.name.localeCompare(b.name));
}

/** On/off, as the user has them now, for every extension a layout switches. */
export function captureLayoutExtensions(): Record<string, boolean> {
  const kinds = extensionKinds();
  const states: Record<string, boolean> = {};
  for (const id of Object.keys(kinds))
    if (layoutSwitches(id, kinds)) states[id] = !isExtensionDisabled(id);
  return states;
}

/** The entries of `states` a layout may switch that differ from the user's. */
function layoutChanges(states: Record<string, boolean>): [string, boolean][] {
  const kinds = extensionKinds();
  return Object.entries(states).filter(
    (e): e is [string, boolean] =>
      typeof e[1] === "boolean" &&
      layoutSwitches(e[0], kinds) &&
      e[1] !== !isExtensionDisabled(e[0]),
  );
}

/** True when applying `states` would switch nothing. */
export function layoutExtensionsMatch(states: Record<string, boolean>): boolean {
  return layoutChanges(states).length === 0;
}

/** Switch extensions to the states a saved layout remembers, after any change
 *  already under way, and resolve once they are running or stopped. One no
 *  longer installed, or banned since, is left alone. The disabled list is
 *  written once, so other windows follow the whole switch from one change; an
 *  extension that fails to start is logged and the rest still switch. */
export function applyLayoutExtensions(states: Record<string, boolean>): Promise<void> {
  return queueEnablement(async () => {
    const changes = layoutChanges(states);
    if (changes.length === 0) return;
    let installed: ExtensionManifest[] = [];
    try {
      installed = await listExtensions();
    } catch {}
    const switchable = changes.filter(([id]) => {
      if (builtinExtension(id)) return true;
      const m = installed.find((x) => x.id === id);
      return !!m && !bannedReasonForManifest(m);
    });
    if (switchable.length === 0) return;
    const on = switchable.filter(([, enabled]) => enabled).map(([id]) => id);
    const off = switchable.filter(([, enabled]) => !enabled).map(([id]) => id);
    persistDisabled([
      ...useDisabledExtensions.getState().ids.filter((x) => !on.includes(x)),
      ...off,
    ]);
    const turn = async (id: string, enabled: boolean) => {
      try {
        await applyEnablement(id, enabled);
      } catch (e) {
        console.error(`[extensions] the layout could not switch ${id}:`, e);
      }
    };
    // Stop first, so what starts next has the memory the others gave back.
    for (const id of off) await turn(id, false);
    for (const id of on) await turn(id, true);
  });
}

// ─── Disabled-by-default seeding ───────────────────────────────────────────
// A built-in can ship inactive (disabledByDefault). It can't simply be added
// to the disabled list at build time: that would disable it again every launch
// after the user enables it. Instead we seed each such id into
// the disabled list exactly once and remember that we did, so the user's later
// choice is what sticks. New default-off built-ins added in future versions are
// seeded on the first launch that includes them.

const SEEDED_KEY = "sl_ext_default_seeded";

function loadSeeded(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(SEEDED_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function seedDefaultDisabled(): void {
  const seeded = loadSeeded();
  const newlySeeded = BUILTIN_EXTENSIONS.filter(
    (b) => b.disabledByDefault && !b.locked && !seeded.includes(b.id),
  ).map((b) => b.id);
  if (newlySeeded.length === 0) return;

  const disabled = useDisabledExtensions.getState().ids;
  const nextDisabled = [...disabled];
  for (const id of newlySeeded)
    if (!nextDisabled.includes(id)) nextDisabled.push(id);
  persistDisabled(nextDisabled);
  try {
    localStorage.setItem(SEEDED_KEY, JSON.stringify([...seeded, ...newlySeeded]));
  } catch {}
}

// ─── Loading ─────────────────────────────────────────────────────────────────

/** Activate every built-in extension that isn't disabled. */
export function loadBuiltins(): void {
  seedDefaultDisabled(); // default-off built-ins start disabled on first launch
  for (const ext of BUILTIN_EXTENSIONS) {
    if (ext.locked || !isExtensionDisabled(ext.id)) {
      setExtensionName(ext.id, ext.name);
      startBuiltin(ext);
    }
  }
}

/** The newer Safelight `manifest` needs to start, or null. The copy that comes with
 *  Safelight fits it, also in a build from before its version was raised. */
const appRefusal = (manifest: ExtensionManifest): string | null =>
  isBundledCopy(manifest) ? null : neededApp(manifest.minAppVersion, __APP_VERSION__);

/** Import and activate an installed extension. Every caller goes through here, so
 *  the refusal of a reserved or unofficial official-only id
 *  (official-extensions.ts), or of one that needs a newer Safelight, comes
 *  before the bundle is even imported. */
async function loadPlugin(
  manifest: ExtensionManifest,
  ahead?: BundleAhead,
  place?: { folder: string },
): Promise<void> {
  const refusal = manifestIdRefusal(manifest);
  if (refusal) throw new Error(refusal);
  const { id } = manifest;
  if (isInstanceLive(id)) return;
  const needs = appRefusal(manifest);
  if (needs) throw recordAppBlock(id, needs);
  noteCommandPermission(manifest);
  noteGitPermission(manifest);
  const folder = place?.folder ?? (isBundledCopy(manifest) ? bundledFolder(id) : undefined);
  const url = bundleUrl(manifest, folder);
  await startInstance({
    id,
    source: place ? "locked" : isBundledCopy(manifest) ? "bundled" : "installed",
    name: manifest.name,
    version: manifest.version,
    ...(folder !== undefined && { folder }),
    languages: manifest.languages,
    bundle: url,
    read: async () => ({ load: ahead?.load ?? (() => importPluginModule(url)) }),
    // The user may turn the extension off while its bundle is still on the way.
    stillWanted: ahead && (() => !isExtensionDisabled(id)),
  });
  if (isInstanceLive(id)) noteExtensionRunning(id);
}

const bundleUrl = (manifest: ExtensionManifest, folder = isBundledCopy(manifest) ? bundledFolder(manifest.id) : manifest.id): string =>
  pluginFileUrl(location.origin, folder, manifest.main, manifest.version);

/** startOwnCopy, and once more by itself after a start that ran out of time: as
 *  soon as that start ends, late, as it does on a busy computer. Only once, so
 *  an extension that is always too slow isn't started for ever, and never for
 *  one that hangs, since its start never ends. */
async function loadOwnCopy(manifest: ExtensionManifest, ahead?: BundleAhead): Promise<void> {
  try {
    await startOwnCopy(manifest, ahead);
  } catch (e) {
    if (e instanceof ExtensionTimeoutError) void e.ended.then(() => startAgain([manifest.id], startOwnCopy));
    throw e;
  }
}

/** loadPlugin, with the copy that comes with Safelight, when there is one, in
 *  place of an installed version that can't start. Why that one didn't stays on
 *  record. */
async function startOwnCopy(manifest: ExtensionManifest, ahead?: BundleAhead): Promise<void> {
  try {
    await loadPlugin(manifest, ahead);
  } catch (e) {
    const { id } = manifest;
    const bundled = bundledManifest(id);
    if (!bundled || bundled === manifest) throw e;
    console.error(`[extensions] ${id} ${manifest.version} didn't start; ${bundled.version}, which comes with Safelight, runs instead:`, e);
    const failure = useStartFailures.getState()[id];
    await loadPlugin(bundled);
    if (failure) useStartFailures.setState({ [id]: failure });
  }
}

/** How many bundles are imported at once while the installed extensions start. */
const IMPORT_CONCURRENCY = 6;

/** A bundle already being imported for a start that comes later. */
interface BundleAhead {
  /** Its import. A bundle still waiting its turn to import starts now, so one
   *  that never finishes can't keep those after it from starting. */
  load(): Promise<Partial<ExtensionModule>>;
}

/** Begin importing `manifests`' bundles, up to IMPORT_CONCURRENCY at a time and
 *  in list order, ahead of the starts that wait on them. A failed import is
 *  reported when its extension's turn comes, not before. */
function importAhead(manifests: ExtensionManifest[]): Map<ExtensionManifest, BundleAhead> {
  const ahead = new Map<ExtensionManifest, BundleAhead>();
  const waiting: (() => void)[] = [];
  let importing = 0;
  const startWaiting = () => {
    while (importing < IMPORT_CONCURRENCY && waiting.length > 0) waiting.shift()?.();
  };
  for (const manifest of manifests) {
    let begin = () => {};
    const imported = new Promise<Partial<ExtensionModule>>((resolve, reject) => {
      let begun = false;
      begin = () => {
        if (begun) return;
        begun = true;
        importing++;
        new Promise<Partial<ExtensionModule>>((started) => started(importPluginModule(bundleUrl(manifest))))
          .then(resolve, reject)
          .finally(() => {
            importing--;
            startWaiting();
          });
      };
    });
    imported.catch(() => {});
    waiting.push(begin);
    ahead.set(manifest, {
      load: () => {
        begin();
        return imported;
      },
    });
  }
  startWaiting();
  return ahead;
}

function stopOwnCopy(id: string): void {
  stopInstance(id, isInstanceLive(id, "bundled") ? "bundled" : "installed");
}

/** Stop a running installed extension, or the copy of it that comes with
 *  Safelight, and sweep its contributions; a copy of the id loaded from the dev
 *  folder keeps running. A reserved id is never one: it
 *  is Safelight's own, so sweeping it would take Safelight's contributions with
 *  it. */
function teardown(id: string): void {
  if (isReservedExtensionId(id)) return;
  stopOwnCopy(id);
}

/** Start again the installed extensions a dev-folder copy stopped, now that the
 *  copy has unloaded. */
export const restoreDisplacedPlugins = (): Promise<void> => startAgain(takeDisplaced(), loadOwnCopy);

/** Start the installed extensions `stopped` again with `start`, after any change
 *  under way. One the user turned off meanwhile stays off. */
function startAgain(stopped: string[], start: (manifest: ExtensionManifest) => Promise<void>): Promise<void> {
  const ids = stopped.filter((id) => !isExtensionDisabled(id));
  if (ids.length === 0) return Promise.resolve();
  return queueEnablement(async () => {
    let list: ExtensionManifest[];
    try {
      list = await listExtensions();
    } catch {
      return;
    }
    for (const manifest of list) {
      if (!ids.includes(manifest.id) || isExtensionDisabled(manifest.id)) continue;
      if (refuseIfBanned(manifest, "blocked")) continue;
      try {
        await start(manifest);
      } catch (e) {
        console.error(`[extensions] failed to start ${manifest.id} again:`, e);
      }
    }
    applySavedTheme();
  });
}

/** After a background trust refresh, retire any loaded external extension the
 *  list now bans — the remote kill-switch taking effect on its own schedule.
 *  Only touches banned extensions; everything else keeps running untouched. */
async function enforceBansOnLoaded(): Promise<void> {
  const native = window.safelightNative;
  if (!native) return;
  let list: ExtensionManifest[];
  try {
    list = await native.plugins.list();
  } catch {
    return;
  }
  for (const m of list) {
    if (isInstanceLive(m.id, "installed") && refuseIfBanned(m, "disabling now-banned"))
      teardown(m.id);
  }
  for (const [id, m] of Object.entries(lockedManifests())) {
    if (isInstanceLive(id, "locked") && refuseIfBanned(m, "disabling now-banned")) {
      stopInstance(id, "locked");
      noteLockedCopy(id, null);
    }
  }
}

// ─── Versions a workspace keeps ─────────────────────────────────────────────
// A kept version runs from its own folder under plugins-locked/ in place of the
// installed copy, in this window only, and nothing on disk or in the disabled
// list changes. What it may do follows the origin record main wrote for its
// folder, never its manifest's own word: it runs under the repository it was
// downloaded from, and under none when its zip came from a file.

/** The manifest a kept version runs under. */
export function lockedRunManifest(copy: LockedCopy): ExtensionManifest {
  const { repository: _claimed, installedFrom: _ignored, ...rest } = copy.manifest;
  const { origin } = copy;
  const repo = origin.repo ?? origin.claimed ?? null;
  return {
    ...rest,
    ...(origin.source === "release" && origin.repo ? { repository: origin.repo } : {}),
    ...(repo ? { installedFrom: { repo, tag: null, asset: copy.folder, sha256: origin.sha256, ref: null } } : {}),
  };
}

/** Start the installed copy of `id` again, if it is installed, on and allowed. */
async function restoreInstalled(id: string): Promise<void> {
  if (isExtensionDisabled(id)) return;
  let installed: ExtensionManifest[] = [];
  try {
    installed = await listExtensions();
  } catch {}
  const manifest = installed.find((m) => m.id === id);
  if (!manifest || refuseIfBanned(manifest, "blocked")) return;
  try {
    await loadOwnCopy(manifest);
  } catch (e) {
    console.error(`[extensions] couldn't start ${id} again:`, e);
  }
}

/** Run the kept version `copy` in place of whatever copy of its id runs here,
 *  after any change under way. When it fails to start, the copy that ran
 *  before comes back and the failure is thrown. */
export function startLockedCopy(copy: LockedCopy): Promise<void> {
  return queueEnablement(async () => {
    const manifest = lockedRunManifest(copy);
    const { id } = manifest;
    if (isInstanceLive(id, "dev")) throw new MessageError("workspace.devCopyRunning", { name: manifest.name });
    if (refuseIfBanned(manifest, "blocked")) throw new MessageError("workspace.isBlocked", { name: manifest.name });
    const shown = shownModuleOf(id);
    const hadInstalled = isInstanceLive(id, "installed") || isInstanceLive(id, "bundled");
    stopInstance(id);
    noteLockedCopy(id, null);
    try {
      await loadPlugin(manifest, undefined, { folder: copy.folder });
      noteLockedCopy(id, manifest);
    } catch (e) {
      if (hadInstalled) await restoreInstalled(id);
      throw e;
    } finally {
      returnToModule(shown);
      applySavedTheme();
    }
  });
}

/** Stop the kept version of `id` running here, and start the installed copy
 *  again if it is installed and on. */
export function stopLockedCopy(id: string): Promise<void> {
  return queueEnablement(async () => {
    const running = isInstanceLive(id, "locked");
    noteLockedCopy(id, null);
    if (!running) return;
    const shown = shownModuleOf(id);
    stopInstance(id, "locked");
    await restoreInstalled(id);
    returnToModule(shown);
    applySavedTheme();
  });
}

/** The kept versions to start at launch in place of the installed copies:
 *  those of the workspace still open from the last session. */
let launchLockedCopies: () => Promise<Record<string, LockedCopy>> = async () => ({});

export function provideLaunchLockedCopies(read: () => Promise<Record<string, LockedCopy>>): void {
  launchLockedCopies = read;
}

/** Let queued input and paint run: activations that settle from cached bundles
 *  would otherwise chain in microtasks into one long task. */
function yieldToEventLoop(): Promise<void> {
  const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (scheduler?.yield) return scheduler.yield();
  // Not a timer: fake and throttled timers would stretch the yield.
  if (typeof MessageChannel === "undefined") return new Promise((resolve) => setTimeout(resolve, 0));
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
}

/** `list` with the Library and Develop modules ahead of the rest, each group in
 *  the order given. The window shows only its top bar until its module registers,
 *  and what a module registers is ordered by its tab, not by when it started. */
function modulesFirst(list: ExtensionManifest[]): ExtensionManifest[] {
  const rank = (manifest: ExtensionManifest) => {
    const at = CORE_MODULE_IDS.indexOf(manifest.id);
    return at === -1 ? CORE_MODULE_IDS.length : at;
  };
  return [...list].sort((a, b) => rank(a) - rank(b));
}

export async function loadExternalPlugins(): Promise<void> {
  const pass = queueEnablement(loadExternalPluginsOnce);
  noteExtensionsStarting(pass);
  try {
    await pass;
  } finally {
    useExternalPluginsSettled.setState({ settled: true });
  }
}

/** Start a kept version while the installed extensions start (already on the
 *  enablement queue, so not through startLockedCopy). */
async function startKeptAtLaunch(copy: LockedCopy): Promise<void> {
  const manifest = lockedRunManifest(copy);
  if (isExtensionDisabled(manifest.id) || refuseIfBanned(manifest, "blocked")) return;
  await loadPlugin(manifest, undefined, { folder: copy.folder });
  noteLockedCopy(manifest.id, manifest);
}

async function loadExternalPluginsOnce(): Promise<void> {
  const native = window.safelightNative;
  const fileIds = readDisabledFile();
  let own: ExtensionManifest[] = [];
  try {
    own = (await native?.plugins.list()) ?? [];
  } catch (e) {
    console.error("[extensions] couldn't list the installed extensions:", e);
  }
  const list = withBundled(own);
  const disabled = await fileIds;
  if (disabled) {
    try {
      await adoptDisabled(disabled);
    } catch (e) {
      console.error("[extensions] could not apply the turned-off extensions:", e);
    }
  }
  useInstalledPlugins.setState({ ids: list.map((m) => m.id) });
  let kept: Record<string, LockedCopy> = {};
  try {
    kept = await launchLockedCopies();
  } catch (e) {
    console.warn("[extensions] couldn't read the workspace's kept versions:", e);
  }
  // Before anything starts, so an extension replaced by another never does.
  await retireAllSuperseded(list);
  const starting = modulesFirst(list);
  // Bundles import side by side; the extensions still activate one at a time, the
  // two modules and then list order, so what they register lands in the same
  // order on every launch.
  const ahead = importAhead(
    starting.filter(
      (m) =>
        !isExtensionDisabled(m.id) &&
        !bannedReasonForManifest(m) &&
        !manifestIdRefusal(m) &&
        !appRefusal(m) &&
        !isInstanceLive(m.id) &&
        !Object.hasOwn(kept, m.id),
    ),
  );
  let first = true;
  for (const manifest of starting) {
    if (isExtensionDisabled(manifest.id)) continue;
    // Kill-switch check against the cached trust list (seeded synchronously from
    // localStorage) — no fetch to await, so themes and panels activate at once.
    // A banned extension is never activated; we flag it (banner + console) rather
    // than silently dropping it, so the user knows why it stopped working.
    if (refuseIfBanned(manifest, "blocked")) continue;
    if (!first) await yieldToEventLoop();
    first = false;
    const copy = Object.hasOwn(kept, manifest.id) ? kept[manifest.id] : undefined;
    try {
      if (copy) await startKeptAtLaunch(copy);
      else await loadOwnCopy(manifest, ahead.get(manifest));
    } catch (e) {
      console.error(`[extensions] failed to load ${manifest.id}:`, e);
      if (copy) await loadOwnCopy(manifest).catch(() => {});
    }
    // The saved theme may belong to the one that just started: the window wears
    // it from here, not once the rest have started too.
    applySavedTheme();
  }
  // Kept versions of extensions that aren't installed here.
  for (const [id, copy] of Object.entries(kept)) {
    if (list.some((m) => m.id === id)) continue;
    try {
      await startKeptAtLaunch(copy);
    } catch (e) {
      console.error(`[extensions] failed to load the kept ${copy.folder}:`, e);
    }
  }
  // Refresh the trust list from the network in the background (force: bypass the
  // cache TTL so registry edits — new bans, new verifications — show up on the
  // next launch, not up to a TTL later), then retire anything it now bans. This
  // is off the hot path: activation above already happened from the cached list.
  // Deliberately not gated on checkExtensionUpdates: a kill-switch is not an
  // update check, and the cache it corrects lives in localStorage, which the
  // extensions themselves can write.
  if (own.length > 0) void loadTrustList(true).then(enforceBansOnLoaded);
}

// ─── Install / update ───────────────────────────────────────────────────────
// Both paths put the new files on disk first (the main process keeps the version
// being replaced aside), then swap the live instance, then settle: "keep" drops
// the previous copy, "rollback" restores it. Nothing in the renderer changes
// until the download and validation have succeeded, so a failed update leaves
// the running extension exactly as it was.

const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

const asError = (e: unknown): Error => (e instanceof Error ? e : new Error(String(e)));

const settle = (
  id: string,
  outcome: "keep" | "rollback",
): Promise<ExtensionManifest | null> =>
  privilegedPlugins()?.settleUpdate(id, outcome) ?? Promise.resolve(null);

/** The record for an installed version with nothing newer known. */
const upToDate = (version: string): ExtUpdateInfo => ({
  latestTag: version,
  hasUpdate: false,
  failed: null,
  checkedAt: Date.now(),
});

/** The module the main window is showing, if `extensionId` contributed it. */
function shownModuleOf(extensionId: string): ModuleId | null {
  const active = useUIStore.getState().activeModule;
  return moduleEntry(useRegistry.getState().modules, active)?.extensionId === extensionId
    ? active
    : null;
}

/** Tearing an extension down sends the main window from its module to the
 *  first other tab (ModuleView), or leaves it there when there is none. Once a
 *  version of the extension has registered the module again, go back to it,
 *  unless the user has moved on from that tab since. */
function returnToModule(module: ModuleId | null): void {
  if (!module) return;
  const ui = useUIStore.getState();
  const fellBackTo = fallbackModule(module) ?? module;
  if (ui.activeModule === fellBackTo && moduleEntry(useRegistry.getState().modules, module))
    ui.setActiveModule(module);
}

/** Drop the previous copy after a successful swap. Failing to do so is not a
 *  failed update: the next launch's sweep treats the leftover as unsettled and
 *  puts the previous version back, and the update is offered again. */
async function keepSettled(id: string): Promise<void> {
  try {
    await settle(id, "keep");
  } catch (e) {
    console.warn(`[extensions] could not settle the update of ${id}:`, e);
  }
}

/** When an install was asked for, and the id it installs once that is known. */
interface InstallTicket {
  asked: number;
  id?: string;
}

interface InflightInstall {
  version?: string;
  ticket: InstallTicket;
  /** Settles once this request's own download and swap have. */
  done: Promise<ExtensionManifest>;
  /** What its callers get: its own outcome, or that of a newer install of the
   *  repo that superseded it. */
  result: Promise<ExtensionManifest>;
}

/** The latest install requested for each repo. */
const inflight = new Map<string, InflightInstall>();

/** Orders install and uninstall requests, so an install can tell whether its
 *  extension was uninstalled after it was asked for. */
let changeRequests = 0;
const uninstalledAt = new Map<string, number>();

const uninstalledSince = ({ asked, id }: InstallTicket): boolean =>
  id !== undefined && (uninstalledAt.get(id) ?? 0) > asked;

/** Why a downloaded install no longer goes live. */
type Superseded = "uninstalled" | "newer";

/** An install that downloaded but was not started: the extension was
 *  uninstalled, or a newer install of it asked for, while it downloaded. Its
 *  callers see "uninstalled" only; one superseded by a newer install answers
 *  with that install's outcome instead. */
export class InstallSupersededError extends MessageError {
  readonly reason: Superseded;
  constructor(manifest: ExtensionManifest, reason: Superseded) {
    super(reason === "uninstalled" ? "extensions.failure.uninstalledMeanwhile" : "extensions.failure.newerInstall", {
      name: manifest.name,
      version: manifest.version,
    });
    this.name = "InstallSupersededError";
    this.reason = reason;
  }
}

/** Download `spec` and put it live. `enable` clears the disabled flag first (a
 *  fresh install always starts enabled); an update leaves the user's choice
 *  alone, so a disabled extension gets the new files and stays off. One install
 *  per repo at a time, since they write the same folder: a request for the
 *  version already in flight (or queued) joins it, unless the extension was
 *  uninstalled since, and a different version waits until the install ahead of
 *  it settles, success or failure, then supersedes it. The download runs beside
 *  other changes; the swap waits its turn on the enablement queue. */
function installAndActivate(
  spec: string,
  enable: boolean,
  version?: string,
  expectedId?: string,
): Promise<ExtensionManifest> {
  const key = spec.trim().toLowerCase();
  const prior = inflight.get(key);
  if (prior && prior.version === version && !uninstalledSince(prior.ticket)) return prior.result;
  const ticket: InstallTicket = { asked: ++changeRequests, id: expectedId };
  const isLatest = () => inflight.get(key) === entry;
  const perform = () => performInstall(spec, enable, ticket, isLatest, version, expectedId);
  const done = prior ? prior.done.catch(() => undefined).then(perform) : perform();
  const result = done.catch((e: unknown) => {
    const newer = inflight.get(key);
    if (e instanceof InstallSupersededError && e.reason === "newer" && newer && newer !== entry)
      return newer.result;
    throw e;
  });
  const entry: InflightInstall = { version, ticket, done, result };
  inflight.set(key, entry);
  const forget = () => {
    if (inflight.get(key) === entry) inflight.delete(key);
  };
  done.then(forget, forget);
  return result;
}

/** Drop a download that won't go live. An uninstalled extension keeps no files;
 *  otherwise the copy from before the download is put back (or, for a first
 *  install, nothing is), for the newer install to replace. */
async function discardDownload(id: string, reason: Superseded): Promise<void> {
  try {
    if (reason === "uninstalled") {
      await settle(id, "keep");
      await privilegedPlugins()?.uninstall(id);
    } else {
      await settle(id, "rollback");
    }
  } catch (e) {
    console.warn(`[extensions] could not discard the download of ${id}:`, e);
  }
}

async function performInstall(
  spec: string,
  enable: boolean,
  ticket: InstallTicket,
  isLatest: () => boolean,
  version?: string,
  expectedId?: string,
): Promise<ExtensionManifest> {
  const plugins = privilegedPlugins();
  if (!plugins) throw new MessageError("extensions.failure.needsDesktop");
  const manifest = await trackDownload(spec, version ? plugins.install(spec, version) : plugins.install(spec));
  const { id } = manifest;
  ticket.id = id;
  if (expectedId !== undefined && id !== expectedId) {
    // The files landed under the other id: put back what that id had.
    const found = { spec, id, expected: expectedId };
    try {
      await settle(id, "rollback");
    } catch (settleError) {
      throw new MessageError("extensions.failure.otherIdNoRollback", { ...found, rollbackError: asError(settleError) });
    }
    throw new MessageError("extensions.failure.otherId", found);
  }
  return queueEnablement(async () => {
    const reason: Superseded | null = uninstalledSince(ticket)
      ? "uninstalled"
      : isLatest()
        ? null
        : "newer";
    if (reason) {
      await discardDownload(id, reason);
      throw new InstallSupersededError(manifest, reason);
    }
    return swapIn(manifest, enable);
  });
}

/** Put a downloaded version live in place of the running one, rolling back to
 *  the previous version when it fails to start. */
async function swapIn(manifest: ExtensionManifest, enable: boolean): Promise<ExtensionManifest> {
  const { id } = manifest;
  if (enable)
    persistDisabled(useDisabledExtensions.getState().ids.filter((x) => x !== id));
  const store = useExtStoreUI.getState();
  // A version a workspace keeps stays running: the update is used once the
  // workspace is left.
  if (isExtensionDisabled(id) || isInstanceLive(id, "locked")) {
    await keepSettled(id);
    store.setUpdate(id, upToDate(manifest.version));
    return manifest;
  }
  const shown = shownModuleOf(id);
  teardown(id);
  try {
    await loadPlugin(manifest);
  } catch (e) {
    const failed = { name: manifest.name, version: manifest.version, error: asError(e) };
    let failure = new MessageError("extensions.failure.start", failed);
    let restored: ExtensionManifest | null = null;
    let removed = false;
    try {
      restored = (await settle(id, "rollback")) ?? bundledManifest(id) ?? null;
      removed = restored === null;
    } catch (settleError) {
      // The previous copy is still in the work area; the next launch puts it back.
      failure = new MessageError("extensions.failure.startNoRollback", { ...failed, rollbackError: asError(settleError) });
    }
    if (restored) {
      try {
        await loadOwnCopy(restored);
        returnToModule(shown);
        applySavedTheme();
        failure = new MessageError("extensions.failure.startRestored", { ...failed, restored: restored.version });
      } catch (restoreError) {
        failure = new MessageError("extensions.failure.startNotRestored", {
          ...failed,
          restored: restored.version,
          restoreError: asError(restoreError),
        });
      }
    }
    if (removed) {
      store.clearUpdate(id); // nothing is installed any more
    } else {
      store.setUpdate(id, {
        latestTag: manifest.version,
        hasUpdate: true,
        failed: { version: manifest.version, error: errorText(e) },
        checkedAt: Date.now(),
      });
    }
    throw failure;
  }
  returnToModule(shown);
  await keepSettled(id);
  applySavedTheme(); // the saved theme may belong to the extension just loaded
  store.setUpdate(id, upToDate(manifest.version));
  await retireSupersededBy(manifest);
  return manifest;
}

/** retireSuperseded for an extension just installed or updated, against the
 *  installed list read now. Never fails the install it follows. */
async function retireSupersededBy(manifest: ExtensionManifest): Promise<void> {
  if (!Array.isArray(manifest.supersedes)) return;
  try {
    const installed = await listExtensions();
    await retireSuperseded(manifest, installed);
  } catch (e) {
    console.error(`[extensions] could not turn off what ${manifest.id} replaces:`, e);
  }
}

/** Install `spec` from GitHub: its latest release (or its branch when it
 *  publishes no releases), or the release `version` when given. `enable: false`
 *  keeps a disabled id disabled: the files land, the extension stays off. */
export const installFromGitHub = (
  spec: string,
  version?: string,
  options: { enable?: boolean } = {},
): Promise<ExtensionManifest> => installAndActivate(spec, options.enable ?? true, version);

/** Reinstall an installed extension at `version` (the one its update check
 *  offered), keeping its settings and its enabled/disabled state. Updating
 *  stops keeping an older version. Given `id`, a download that holds another
 *  extension is rolled back instead of started. */
export async function updateExtension(
  fullName: string,
  version?: string,
  id?: string,
): Promise<ExtensionManifest> {
  const manifest = await installAndActivate(fullName, false, version, id);
  setKept(manifest.id, null);
  return manifest;
}

/** Stop and delete an installed extension, after any change already under way:
 *  a start of it still importing would otherwise go live once it is gone. The
 *  copy that comes with Safelight, when there is one, then runs with the settings
 *  they share. */
export function uninstallPlugin(id: string): Promise<void> {
  uninstalledAt.set(id, ++changeRequests);
  return queueEnablement(async () => {
    const bundled = bundledManifest(id);
    teardown(id);
    // A dev-folder copy of the id, still running, keeps the settings it shares.
    if (!isInstanceLive(id) && !bundled) deleteExtensionSettings(id); // forget its persisted settings too
    useExtStoreUI.getState().clearUpdate(id); // and its cached update check
    setKept(id, null); // and any version it was kept at
    if (!bundled) forgetExtension(id); // and what it was seen doing, for saved layouts
    persistDisabled(useDisabledExtensions.getState().ids.filter((x) => x !== id));
    await privilegedPlugins()?.uninstall(id); // deletes <userData>/plugins/<id>/
    if (bundled && !isInstanceLive(id)) await loadPlugin(bundled);
  });
}

// ─── Updates ───────────────────────────────────────────────────────────────
// An extension's latest version is its newest GitHub release, or the `version`
// in its default-branch safelight.json when it publishes no releases; the main
// process reads both from the registry index when that lists the repo. Someone
// on a pre-release is also offered newer pre-releases. The remote minAppVersion
// travels with it: a release this build can't run doesn't exist here, so it is
// neither offered nor named, and the newest one that does run is offered.

// How long a per-extension check is reused before we re-query GitHub. Kept short
// so opening the store (or relaunching) surfaces a freshly-pushed version quickly;
// the persisted cache still paints the last-known badge instantly while the
// refresh runs, so a short TTL costs latency only on the network round-trip.
const UPDATE_CHECK_TTL = 30 * 60 * 1000; // 30 min

// Re-run the whole sweep on this cadence so a version bumped while the app is
// left open is noticed without a restart. host.ts owns the interval.
export const EXT_UPDATE_POLL_MS = 3 * 60 * 60 * 1000; // 3h

/** The update record for an installed version given what the repo publishes.
 *  A failure recorded in `prior` is kept only while the same version is still
 *  the latest, so a fixed release clears it on its own. */
export function classifyUpdate(
  installed: string,
  remote: RemoteManifest | null,
  appVersion: string,
  prior: ExtUpdateInfo | undefined,
  now: number,
): ExtUpdateInfo {
  const latestTag = runnableVersion(remote, appVersion);
  return {
    latestTag,
    hasUpdate: !!latestTag && isNewer(installed, latestTag),
    failed: prior?.failed && prior.failed.version === latestTag ? prior.failed : null,
    checkedAt: now,
  };
}

/** Check one installed extension for a newer version and cache the result.
 *  Returns the cached result when checked within the TTL (unless `force`). */
export async function checkExtensionUpdate(
  manifest: ExtensionManifest,
  force = false,
): Promise<ExtUpdateInfo | null> {
  const repo = updateRepoFor(manifest);
  if (!repo) {
    // Built-in, custom import with no known repo, or a remembered source that
    // disagrees with the manifest: nothing to offer, so drop any older offer.
    useExtStoreUI.getState().clearUpdate(manifest.id);
    return null;
  }
  const cached = useExtStoreUI.getState().updates[manifest.id];
  if (!force && cached && Date.now() - cached.checkedAt < UPDATE_CHECK_TTL)
    return cached;
  const fetchRemote = window.safelightNative?.plugins?.remoteManifest;
  if (!fetchRemote) return null;
  let remote: RemoteManifest | null;
  try {
    remote = await (isPrerelease(manifest.version)
      ? fetchRemote(repo, { prerelease: true })
      : fetchRemote(repo));
  } catch {
    return cached ?? null; // network hiccup — keep any prior result
  }
  const info = classifyUpdate(manifest.version, remote, __APP_VERSION__, cached, Date.now());
  useExtStoreUI.getState().setUpdate(manifest.id, info);
  return info;
}

/** Auto-update maintains what the user is running: it skips a version this
 *  build can't host, one that already failed to start here, an extension kept
 *  at an older version, and any extension the user has turned off. */
const autoInstallable = (m: ExtensionManifest, info: ExtUpdateInfo): boolean =>
  info.hasUpdate &&
  !!info.latestTag &&
  info.failed?.version !== info.latestTag &&
  !keptVersion(m.id) &&
  !isExtensionDisabled(m.id) &&
  !isInstanceLive(m.id, "locked");

/** Refresh update info for every installed extension, and auto-update the ones
 *  autoInstallable allows when the user has opted in. Gated by the
 *  checkExtensionUpdates setting. Pass `force` to bypass the per-extension TTL
 *  (used by the periodic poll so it always re-checks). Checks run eight at a
 *  time, so the sweep finishes in roughly one round-trip. */
export async function checkAllExtensionUpdates(force = false): Promise<void> {
  const native = window.safelightNative;
  if (!native?.plugins?.remoteManifest) return;
  const settings = getSettings();
  if (!settings.checkExtensionUpdates) return;
  let list: ExtensionManifest[];
  try {
    list = await listExtensions();
  } catch {
    return;
  }
  await inPool(list, 8, async (m) => {
    const info = await checkExtensionUpdate(m, force);
    if (!settings.autoUpdateExtensions || !info || !autoInstallable(m, info)) return;
    const repo = updateRepoFor(m);
    if (!repo) return;
    try {
      await updateExtension(repo, info.latestTag ?? undefined, m.id);
    } catch (e) {
      console.error(`[extensions] auto-update failed for ${m.id}:`, e);
    }
  });
}

/** Run `task` over `items`, at most `limit` at a time. A worker pool rather than
 *  fixed batches: one slow item never holds up the rest. */
async function inPool<T>(
  items: readonly T[],
  limit: number,
  task: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await task(items[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

export interface UpdateTarget {
  id: string;
  repo: string;
  version: string;
}

export interface UpdateAllResult {
  updated: ExtensionManifest[];
  failed: { id: string; error: string }[];
}

/** Update each target to the version its check offered, a few at a time. One
 *  failing doesn't stop the rest; `onSettled` fires as each one finishes. */
export async function updateExtensions(
  targets: readonly UpdateTarget[],
  onSettled?: (settled: number) => void,
): Promise<UpdateAllResult> {
  const result: UpdateAllResult = { updated: [], failed: [] };
  let settled = 0;
  await inPool(targets, 4, async (t) => {
    try {
      result.updated.push(await updateExtension(t.repo, t.version, t.id));
    } catch (e) {
      result.failed.push({ id: t.id, error: shownMessage(e) });
    }
    onSettled?.(++settled);
  });
  return result;
}
