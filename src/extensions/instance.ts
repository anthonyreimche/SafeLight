// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The one answer to "which copy of extension X is running in this window". A
// built-in is activated from the app's own list; an installed extension and a
// dev-folder one are imported from a bundle. Either kind of bundle goes through
// the same sequence here: import, activate under the guard, record, and later
// deactivate and sweep. The loader and the dev-folder loader choose what to
// start and where its bundle comes from; neither keeps a list of its own.

import type { ExtensionLanguages, ExtensionModule, SafelightAPI } from "./types";
import { unregisterExtension } from "./registry";
import { setExtensionName } from "./param-registry";
import { BUILTIN_EXTENSIONS, type BuiltinExtension } from "./builtin";
import { noteExtensionRunning } from "./extension-kinds";
import { activateFenced, createLoadTracker } from "./guard";
import { useRunningPlugins, type RunningInstance } from "./running-plugins";
import { forgetStartFailure, recordStartFailure } from "./start-failures";
import { mirrorExtensionDescriptors } from "./descriptor-mirror";
import { pluginFileUrl } from "./plugin-url";
import {
  declareExtensionLanguages,
  defineExtensionMessages,
  forgetExtensionMessages,
  loadExtensionMessages,
  sanitizeLanguages,
} from "@/i18n/extension-messages";

type MakeScopedAPI = (id: string, version?: string, folder?: string) => SafelightAPI;

let scopedAPI: MakeScopedAPI | null = null;

/** The host hands over the maker of each extension's API as it loads, so this
 *  module, which the host's own imports reach, never imports the host back. */
export function provideScopedAPI(make: MakeScopedAPI): void {
  scopedAPI = make;
}

function makeScopedAPI(id: string, version?: string, folder?: string): SafelightAPI {
  if (!scopedAPI) throw new Error(`${id}: the extension host has not loaded`);
  return scopedAPI(id, version, folder);
}

/** The built-in extension `id` names, if it is one. core-extension.ts keeps the
 *  ids alone, for the modules that can't import this list. */
export const builtinExtension = (id: string): BuiltinExtension | undefined =>
  BUILTIN_EXTENSIONS.find((b) => b.id === id);

/** Call an extension's deactivate. One that throws is logged, so stopping it,
 *  and an update's swap or rollback after that, still go ahead. */
export function deactivateGuarded(id: string, deactivate: () => void): void {
  try {
    deactivate();
  } catch (e) {
    console.warn(`[extensions] ${id} deactivate threw:`, e);
  }
}

// ─── Built-ins ──────────────────────────────────────────────────────────────

// A built-in's activate() isn't safe to run twice, so turning on one that is
// already running leaves it alone.
const activeBuiltins = new Set<string>();

export const isBuiltinActive = (id: string): boolean => activeBuiltins.has(id);

/** Start a built-in. One that throws is swept and logged like an installed
 *  extension that fails to start, so the built-ins after it and the rest of
 *  boot go ahead. */
export function startBuiltin(ext: BuiltinExtension): void {
  if (ext.messages) defineExtensionMessages(ext.id, ext.messages);
  try {
    ext.activate(makeScopedAPI(ext.id));
  } catch (e) {
    unregisterExtension(ext.id);
    recordStartFailure(ext.id, e);
    console.error(`[extensions] failed to start ${ext.id}:`, e);
    return;
  }
  forgetStartFailure(ext.id);
  activeBuiltins.add(ext.id);
  publishRunning();
  noteExtensionRunning(ext.id);
}

/** Stop a built-in, tearing down side effects (e.g. console patches), and sweep
 *  its contributions. */
export function stopBuiltin(ext: BuiltinExtension): void {
  if (activeBuiltins.delete(ext.id)) {
    deactivateGuarded(ext.id, () => ext.deactivate?.());
    publishRunning();
  }
  unregisterExtension(ext.id);
}

// ─── Bundles ────────────────────────────────────────────────────────────────

/** Where a running extension came from: installed under the plugins folder,
 *  loaded from the developer's folder, a version a workspace keeps, from its
 *  folder under plugins-locked, or the copy that comes with Safelight. */
export type InstanceSource = "installed" | "dev" | "locked" | "bundled";

interface Started {
  mod: ExtensionModule;
  /** Frees what the bundle was imported from, once it stops. */
  release?: () => void;
  /** What this activation subscribed to, to drop if it ends up stopped late. */
  subscriptions: Set<() => void>;
}

interface Live extends Started {
  source: InstanceSource;
  name: string;
  version: string;
}

/** A bundle read and ready to import. */
export interface BundleRead {
  load(): Promise<Partial<ExtensionModule>>;
  release?(): void;
}

export interface InstanceStart {
  id: string;
  source: InstanceSource;
  /** Shown as the extension's name wherever its contributions are listed. */
  name?: string;
  /** The manifest version of an installed extension, which names the file its
   *  registrations are recorded in for `slu` once it has started. */
  version?: string;
  /** The folder its files are served from (plugin-url.ts): its id, `id@version`
   *  for a version a workspace keeps, or bundledFolder's. Also names what it was
   *  allowed (network, sockets, programs), so a kept version is asked again. */
  folder?: string;
  /** The manifest's `languages`: its locale files are read, from `folder`,
   *  before it activates, so api.i18n speaks from the start. */
  languages?: ExtensionLanguages;
  /** Names the bundle, so a start of the same bundle joins the one under way and
   *  one of another takes the id over (see createLoadTracker). */
  bundle: string;
  read(signal: AbortSignal): Promise<BundleRead>;
  /** Asked once the bundle has imported, before it activates: false drops the
   *  start quietly, as for an extension turned off while its bundle was on the
   *  way. */
  stillWanted?(): boolean;
}

/** A start dropped because it was no longer wanted: nothing to report. */
class DroppedStart extends Error {}

const live = new Map<string, Live>();
// Installed extensions a dev-folder copy of the same id stopped, to start again
// once nothing holds the id.
const displaced = new Set<string>();
// The id a dev-folder copy is taking over while the running copy deactivates.
let replacing: string | null = null;
const loadTracked = createLoadTracker<Started>();

// Every built-in is Safelight's own, so it is listed under the app's name and
// version rather than the placeholder ones its entry carries.
function publishRunning(): void {
  const instances: RunningInstance[] = [
    ...[...activeBuiltins].map((id): RunningInstance => ({
      id,
      source: "builtin",
      name: "Safelight",
      version: __APP_VERSION__,
    })),
    ...[...live].map(([id, { source, name, version }]): RunningInstance => ({ id, source, name, version })),
  ];
  useRunningPlugins.setState({ ids: [...live.keys()], instances });
}

/** Whether a bundle-loaded extension is running as `id`, from `source` when
 *  given, from either otherwise. */
export const isInstanceLive = (id: string, source?: InstanceSource): boolean => {
  const instance = live.get(id);
  return !!instance && (source === undefined || instance.source === source);
};

/** Whether `id` is deactivating only to be replaced by its dev-folder copy, so
 *  whatever it would tear down for good is the copy's to keep. */
export const isBeingReplaced = (id: string): boolean => replacing === id;

/** The installed extensions a dev-folder copy stopped whose ids are free again,
 *  forgotten as they are handed over. */
export function takeDisplaced(): string[] {
  const free = [...displaced].filter((id) => !live.has(id));
  for (const id of free) displaced.delete(id);
  return free;
}

/** Declare `start`'s languages and read the locale files the app's language
 *  needs. Never rejects: a file that can't be read leaves its keys to the
 *  next language in line. */
async function readMessages(start: InstanceStart): Promise<void> {
  const languages = start.languages === undefined ? null : sanitizeLanguages(start.languages);
  if (!languages) return;
  const folder = start.folder ?? start.id;
  declareExtensionLanguages(start.id, languages, async (path) => {
    const response = await fetch(pluginFileUrl(location.origin, folder, path, start.version));
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  });
  await loadExtensionMessages(start.id);
}

/** Import, activate and record an extension. Rejects when it can't start, with
 *  whatever it registered before failing swept. */
export async function startInstance(start: InstanceStart): Promise<void> {
  const { id, source } = start;
  if (source === "dev") {
    // The developer's copy takes the id over; an installed one it stops is
    // started again when the dev copy unloads.
    if (isInstanceLive(id, "installed") || isInstanceLive(id, "bundled")) displaced.add(id);
    if (isInstanceLive(id)) {
      replacing = id;
      try {
        stopInstance(id);
      } finally {
        replacing = null;
      }
    }
  }
  let started: Started;
  try {
    started = await loadTracked(
      id,
      start.bundle,
      async (signal) => {
        const { load, release } = await start.read(signal);
        const subscriptions = new Set<() => void>();
        const messages = readMessages(start);
        try {
          const imported = await load();
          if (start.stillWanted && !start.stillWanted()) throw new DroppedStart(`${id}: no longer wanted`);
          if (typeof imported.activate !== "function")
            throw new Error(`${id}: bundle has no activate(api) export`);
          const mod = imported as ExtensionModule;
          signal.throwIfAborted();
          if (start.name) setExtensionName(id, start.name);
          await messages;
          signal.throwIfAborted();
          await activateFenced(mod, makeScopedAPI(id, start.version, start.folder), signal, subscriptions);
          return { mod, release, subscriptions };
        } catch (e) {
          if (signal.aborted) subscriptions.forEach((unsubscribe) => unsubscribe());
          // An aborted start was overtaken by one that now owns the id's messages.
          if (!signal.aborted) forgetExtensionMessages(id);
          release?.();
          throw e;
        }
      },
      {
        sweep: () => unregisterExtension(id), // whatever it registered before it failed
        stop: (late) => {
          deactivateGuarded(id, () => late.mod.deactivate?.());
          late.subscriptions.forEach((unsubscribe) => unsubscribe());
          late.release?.();
        },
      },
    );
  } catch (e) {
    if (e instanceof DroppedStart) return;
    // A start overtaken by one that has since gone live has nothing to report.
    if (!live.has(id)) recordStartFailure(id, e);
    throw e;
  }
  forgetStartFailure(id);
  live.set(id, { ...started, source, name: start.name ?? id, version: start.version ?? "" });
  publishRunning();
  if (source === "installed" && start.version) mirrorExtensionDescriptors(id, start.version, start.name ?? id);
}

function unsubscribeGuarded(unsubscribe: () => void): void {
  try {
    unsubscribe();
  } catch {
    // One extension's faulty unsubscribe must not keep the rest listening.
  }
}

/** Stop a running bundle-loaded extension and sweep its contributions. Given
 *  `only`, a copy that came from another source is left running. */
export function stopInstance(id: string, only?: InstanceSource): void {
  const instance = live.get(id);
  if (instance && only !== undefined && instance.source !== only) return;
  deactivateGuarded(id, () => instance?.mod.deactivate?.());
  if (live.delete(id)) publishRunning();
  unregisterExtension(id);
  forgetExtensionMessages(id);
  instance?.subscriptions.forEach(unsubscribeGuarded);
  instance?.subscriptions.clear();
  instance?.release?.();
}

/** Stop every running extension that came from `source`. */
export function stopInstances(source: InstanceSource): void {
  for (const [id, instance] of [...live])
    if (instance.source === source) stopInstance(id);
}
