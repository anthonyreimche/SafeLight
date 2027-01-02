// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// UI state for the Extensions "store" window: the search, the filters, the open
// extension, sort, and caches for the data
// the detail view and the update checker fetch from GitHub. Kept separate from
// the contribution registry and the enable/disable loader state. Lifting the
// caches here lets the background launch check (loader.ts) populate update info
// before the dialogue is ever opened, and avoids prop-drilling through the panel.

import { create } from "zustand";
import { useT, type Translate } from "@/i18n";
import { ALL, FALLBACK_VOCABULARY, shownVocabulary } from "./store-categories";
import { NO_FILTERS, updatesAlone, type StoreFilters } from "./store-filters";
import type { ExtensionRelease, ExtensionRepoMeta, StoreVocabulary } from "./types";
import type { StarterKit } from "@/modules/welcome/setup/kits";
import type { InstallRow } from "@/modules/welcome/setup/install-queue";

export type StoreSort = "popular" | "updated" | "name";
/** A search's order: the main process's ranking ("best") or a browse sort. */
export type StoreSearchSort = "best" | StoreSort;

/** A fetch that's in flight, resolved, or failed. */
export type Async<T> =
  | { status: "loading" }
  | { status: "ready"; data: T }
  | { status: "error"; error: string };

// localStorage mirror of the per-extension update checks. Without it the `updates`
// map starts empty every launch, so the 6h TTL in checkExtensionUpdate can never
// hit across restarts — the boot sweep and the panel both re-query GitHub for
// every installed extension on each launch (and burn the unauthenticated 60/hr
// budget). Seeding from disk makes those checks no-ops while fresh.
const LS_UPDATES = "sl_ext_updates";

function readLsUpdates(): Record<string, ExtUpdateInfo> {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_UPDATES) ?? "null");
    if (!raw || typeof raw !== "object") return {};
    const out: Record<string, ExtUpdateInfo> = {};
    for (const [id, v] of Object.entries(raw))
      if (
        v &&
        typeof v === "object" &&
        typeof (v as ExtUpdateInfo).checkedAt === "number"
      ) {
        const u = v as ExtUpdateInfo;
        // Builds before 3.2.10 stored a release this build can't run as a
        // blocked update; it doesn't exist here, so the record is forgotten.
        const forNewerApp = typeof (v as { requiresApp?: unknown }).requiresApp === "string";
        const failed =
          u.failed && typeof u.failed === "object" && typeof u.failed.version === "string"
            ? { version: u.failed.version, error: String(u.failed.error ?? "") }
            : null;
        out[id] = {
          latestTag: !forNewerApp && typeof u.latestTag === "string" ? u.latestTag : null,
          hasUpdate: !forNewerApp && !!u.hasUpdate,
          failed,
          checkedAt: u.checkedAt,
        };
      }
    return out;
  } catch {
    return {};
  }
}

function writeLsUpdates(updates: Record<string, ExtUpdateInfo>): void {
  try {
    localStorage.setItem(LS_UPDATES, JSON.stringify(updates));
  } catch {}
}

/** Latest-version check for one installed extension. */
export interface ExtUpdateInfo {
  /** The newest version that runs on this build, from the repo's safelight.json
   *  on GitHub; null if no repo, unreachable, or none runs here. (Named
   *  `latestTag` for history; it's a version now.) */
  latestTag: string | null;
  /** True when latestTag is strictly newer than the installed version. */
  hasUpdate: boolean;
  /** The newer version that last failed to start on this build (and was rolled
   *  back), with the error. Cleared once a different version is the latest. */
  failed: { version: string; error: string } | null;
  /** Epoch ms of the check, so we can skip re-checking too often. */
  checkedAt: number;
}

/** One line about a pending update: what's new, or why it didn't install
 *  here. Shared by the Updates tab and the detail page. */
export function updateNote(t: Translate, installedVersion: string, upd: ExtUpdateInfo): string {
  if (upd.failed)
    return t("store.updates.failed", { version: upd.failed.version, installed: installedVersion });
  return t("store.updates.new", { version: upd.latestTag ?? "" });
}

interface ExtStoreUI {
  /** What is typed in the search field. */
  query: string;
  /** What the window searches for as it opens, once. */
  pendingQuery: string | null;
  /** Counts the presses of Reload: each asks the registry and GitHub afresh. */
  reloads: number;
  /** "detail" while an extension is open beside the list. */
  view: "list" | "detail";
  /** Selected extension: a repo "owner/repo" or a built-in id like "core.hsl". */
  selected: string | null;
  /** The open extension fills the window, in place of standing beside the list. */
  fullPage: boolean;
  /** The extension page the Extensions window opens on next, instead of the
   *  list (openExtensionsOn); null for the list. */
  pendingDetail: string | null;
  sort: StoreSort;
  /** The order of search results, kept apart from the browse sort. */
  searchSort: StoreSearchSort;
  /** The home page, until something is chosen to filter by. A search lists
   *  results over it, and it is back once the field is empty. */
  home: boolean;
  filters: StoreFilters;
  /** The developer's own extensions folder (the Dev page) in the list's place. */
  dev: boolean;
  /** Categories and type badges from the registry index, or the fallback. */
  vocabulary: StoreVocabulary;
  /** Starter kits from the registry's kits.json; null until loaded, or when
   *  unavailable. */
  kits: StarterKit[] | null;
  /** The open kit page, by id; null on every other page. */
  kit: string | null;
  /** Install progress per kit id, kept while the app runs. */
  kitRuns: Record<string, InstallRow[]>;
  /** The kit whose Install all is running, also after the Extensions window
   *  closes; null when none is. */
  kitRunning: string | null;
  meta: Record<string, Async<ExtensionRepoMeta>>;
  readme: Record<string, Async<string | null>>;
  /** Each repo's GitHub releases, for the version picker and release notes. */
  releases: Record<string, Async<ExtensionRelease[]>>;
  updates: Record<string, ExtUpdateInfo>;

  openDetail: (selected: string) => void;
  back: () => void;
  setSort: (s: StoreSort) => void;
  setSearchSort: (s: StoreSearchSort) => void;
  setQuery: (query: string) => void;
  reload: () => void;
  setFilters: (change: StoreFilters | ((f: StoreFilters) => StoreFilters)) => void;
  /** List one category alone, everything for "all", or the home page for "home". */
  openCategory: (key: string) => void;
  /** List one developer's work alone. */
  openAuthor: (login: string) => void;
  goHome: () => void;
  openDev: () => void;
  setFullPage: (fullPage: boolean) => void;
  setVocabulary: (v: StoreVocabulary) => void;
  openKit: (id: string) => void;
  setUpdate: (id: string, info: ExtUpdateInfo) => void;
  clearUpdate: (id: string) => void;
  pruneUpdates: (installedIds: string[]) => void;
}

/** No extension open. */
const LIST = { view: "list", selected: null, fullPage: false } as const;

export const useExtStoreUI = create<ExtStoreUI>((set, get) => ({
  ...LIST,
  query: "",
  pendingDetail: null,
  pendingQuery: null,
  reloads: 0,
  sort: "popular",
  searchSort: "best",
  home: true,
  filters: NO_FILTERS,
  dev: false,
  vocabulary: FALLBACK_VOCABULARY,
  kits: null,
  kit: null,
  kitRuns: {},
  kitRunning: null,
  meta: {},
  readme: {},
  releases: {},
  updates: readLsUpdates(), // synchronous seed — keeps the TTL alive across launches

  openDetail: (selected) => set({ selected, view: "detail" }),
  back: () => set(LIST),
  setFullPage: (fullPage) => set({ fullPage }),
  setSort: (sort) => set({ sort }),
  setSearchSort: (searchSort) => set({ searchSort }),
  // A page over the whole window would hide the results; one beside the list doesn't.
  setQuery: (query) => set((s) => ({ ...(s.fullPage ? LIST : {}), query, dev: false, kit: null })),
  reload: () => set((s) => ({ reloads: s.reloads + 1 })),
  setFilters: (change) =>
    set((s) => ({
      ...LIST,
      filters: updatesAlone(s.filters, typeof change === "function" ? change(s.filters) : change),
      home: false,
      dev: false,
      kit: null,
    })),
  openCategory: (key) => {
    if (key === "home") get().goHome();
    else get().setFilters({ ...NO_FILTERS, categories: key === ALL.slug ? [] : [key] });
  },
  openAuthor: (author) => {
    get().setFilters({ ...NO_FILTERS, author });
    set({ query: "" });
  },
  goHome: () => set({ ...LIST, query: "", home: true, filters: NO_FILTERS, dev: false, kit: null }),
  openKit: (kit) => set({ ...LIST, query: "", home: false, filters: NO_FILTERS, dev: false, kit }),
  openDev: () => set({ ...LIST, query: "", home: false, filters: NO_FILTERS, dev: true, kit: null }),
  setVocabulary: (vocabulary) => set({ vocabulary }),
  setUpdate: (id, info) =>
    set((s) => {
      const updates = { ...s.updates, [id]: info };
      writeLsUpdates(updates); // mirror so the next launch starts warm
      return { updates };
    }),
  // Drop one extension's cached check on uninstall, so a later reinstall can't
  // surface a stale "update available" badge from the prior install.
  clearUpdate: (id) =>
    set((s) => {
      if (!(id in s.updates)) return {};
      const { [id]: _omit, ...updates } = s.updates;
      writeLsUpdates(updates);
      return { updates };
    }),
  // Forget cached checks for extensions that are no longer installed, so dead
  // entries don't accumulate across uninstalls.
  pruneUpdates: (installedIds) =>
    set((s) => {
      const ids = new Set(installedIds);
      const kept = Object.entries(s.updates).filter(([id]) => ids.has(id));
      if (kept.length === Object.keys(s.updates).length) return {};
      const updates = Object.fromEntries(kept);
      writeLsUpdates(updates);
      return { updates };
    }),
}));

/** An IPC rejection's own message, without Electron's "Error invoking remote
 *  method '…': Error: " wrapper. */
const ipcMessage = (e: unknown): string =>
  (e instanceof Error ? e.message : String(e)).replace(
    /^Error invoking remote method '[^']+': (?:Error: )?/,
    "",
  );

/** Fetch and cache normalized repo metadata for "owner/repo". No-op without the
 *  native github bridge (plain-browser / older Electron). */
export async function loadRepoMeta(fullName: string): Promise<void> {
  const gh = window.safelightNative?.github;
  if (!gh) return;
  const cur = useExtStoreUI.getState().meta[fullName];
  if (cur && cur.status !== "error") return; // already loading or loaded
  useExtStoreUI.setState((s) => ({
    meta: { ...s.meta, [fullName]: { status: "loading" } },
  }));
  try {
    const data = await gh.repoMeta(fullName);
    useExtStoreUI.setState((s) => ({
      meta: { ...s.meta, [fullName]: { status: "ready", data } },
    }));
  } catch (e) {
    useExtStoreUI.setState((s) => ({
      meta: {
        ...s.meta,
        [fullName]: { status: "error", error: ipcMessage(e) },
      },
    }));
  }
}

/** Fetch and cache the README for "owner/repo" at `branch`. */
export async function loadReadme(fullName: string, branch?: string): Promise<void> {
  const gh = window.safelightNative?.github;
  if (!gh) return;
  const cur = useExtStoreUI.getState().readme[fullName];
  if (cur && cur.status !== "error") return;
  useExtStoreUI.setState((s) => ({
    readme: { ...s.readme, [fullName]: { status: "loading" } },
  }));
  try {
    const data = await gh.readme(fullName, branch);
    useExtStoreUI.setState((s) => ({
      readme: { ...s.readme, [fullName]: { status: "ready", data } },
    }));
  } catch (e) {
    useExtStoreUI.setState((s) => ({
      readme: {
        ...s.readme,
        [fullName]: { status: "error", error: ipcMessage(e) },
      },
    }));
  }
}


/** Fetch and cache "owner/repo"'s releases ([] for a repo that publishes from
 *  its branch). `force` asks GitHub again instead of the main process's cache.
 *  No-op without the bridge. */
export async function loadReleases(fullName: string, force = false): Promise<void> {
  const releases = window.safelightNative?.plugins?.releases;
  if (!releases) return;
  const cur = useExtStoreUI.getState().releases[fullName];
  if (!force && cur && cur.status !== "error") return;
  // A forced refresh over a loaded list keeps that list on screen until the
  // fresh one arrives, and keeps it if the refresh fails.
  const keep = force && cur?.status === "ready";
  if (!keep)
    useExtStoreUI.setState((s) => ({
      releases: { ...s.releases, [fullName]: { status: "loading" } },
    }));
  try {
    const data = await releases(fullName, force);
    useExtStoreUI.setState((s) => ({
      releases: { ...s.releases, [fullName]: { status: "ready", data } },
    }));
  } catch (e) {
    if (keep) return;
    useExtStoreUI.setState((s) => ({
      releases: { ...s.releases, [fullName]: { status: "error", error: ipcMessage(e) } },
    }));
  }
}

let shown: { t: Translate; vocabulary: StoreVocabulary; result: StoreVocabulary } | null = null;

/** The vocabulary with its names in the language in use, worked out once for
 *  all the cards on a page. */
export function useStoreVocabulary(): StoreVocabulary {
  const t = useT();
  const vocabulary = useExtStoreUI((s) => s.vocabulary);
  if (shown?.t !== t || shown.vocabulary !== vocabulary)
    shown = { t, vocabulary, result: shownVocabulary(t, vocabulary) };
  return shown.result;
}

/** Take the registry index's vocabulary. Null, a failure or no bridge keeps
 *  the current one: the fallback until the first answer. */
export async function loadStoreVocabulary(): Promise<void> {
  const ask = window.safelightNative?.plugins?.vocabulary;
  if (!ask) return;
  try {
    const vocabulary = await ask();
    if (vocabulary && vocabulary.categories.length > 0)
      useExtStoreUI.getState().setVocabulary(vocabulary);
  } catch {}
}
