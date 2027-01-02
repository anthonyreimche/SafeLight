// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The Extensions window's contents, a small store:
//   • Home      — featured extensions, the categories as pictures, the most
//                 installed and the newest. Shown until something is chosen.
//   • Results   — everything the filter column and the search allow, installed
//                 extensions (the built-ins too) beside the rest. An installed
//                 card updates, switches on and off, and opens its settings,
//                 versions and Uninstall from its ⚙ menu.
//   • Updates   — the filter that lists installed extensions with a newer
//                 GitHub release, each with its notes and an Update button, and
//                 Update all for the ones the badge counts.
//   • A starter kit's page, and the Dev page while Developer Tools runs.
// Clicking a card or row opens the extension beside the list (README +
// metadata). The search field is in the window's title bar (StoreSearch).
// Install / uninstall / search / update need the Electron bridge; the plain
// browser build lists and manages the built-ins only.

import { useContext, useEffect, useRef, useState } from "react";
import type {
  ExtensionManifest,
  ExtensionSearchResult,
  ExtensionThumbnail,
} from "./types";
import {
  checkExtensionUpdate,
  installFromGitHub,
  setExtensionEnabled,
  uninstallPlugin,
  updateExtension,
  updateExtensions,
  useDisabledExtensions,
  usePluginRunning,
} from "./loader";
import { bundledManifest, isBundledCopy, listExtensions } from "./bundled";
import { listed as inWords, shownMessage, useLanguage, useT, type CoreKey, type Translate } from "@/i18n";
import { DEVTOOLS_EXTENSION_ID } from "./official-extensions";
import { BUILTIN_EXTENSIONS } from "./builtin";
import { CORE_EXTENSION_ID } from "./core-extension";
import { countsAsUpdate } from "./seen-updates";
import {
  checkForUpdate,
  offeredCoreUpdate,
  REPO as CORE_REPO,
  takeUpdate,
  useCoreUpdate,
  useReleaseDownloading,
} from "@/update/update-checker";
import { useRegistry } from "./registry";
import { useSettings } from "@/state/settings-store";
import { Switch } from "@/ui/components/Switch";
import { openPreferences } from "@/ui/preferences/preferences-store";
import { closeExtensions } from "@/ui/components/extensions-dialog-store";
import { visibleKits } from "@/modules/welcome/setup/selection";
import { confirmDialog } from "@/ui/components/ConfirmDialog";
import {
  forgetSource,
  pruneSources,
  rememberSource,
  repoFor,
} from "./sources";
import {
  loadStoreVocabulary,
  updateNote,
  useExtStoreUI,
  useStoreVocabulary,
  type StoreSearchSort,
  type StoreSort,
} from "./store-ui";
import { byPopularity, inCategory, OTHER } from "./store-categories";
import {
  authorOf,
  countOptions,
  filterResults,
  isFiltered,
  knownFilters,
  NO_FILTERS,
  onlyGroup,
  type FilterContext,
  type StoreFilters,
} from "./store-filters";
import { ChosenFilters } from "./ChosenFilters";
import { DeveloperHead } from "./DeveloperHead";
import { StoreFilterColumn } from "./StoreFilterColumn";
import { StoreHome } from "./StoreHome";
import { StorePeek } from "./StorePeek";
import {
  loadTrustList,
  useTrust,
  isVerifiedIn,
  bannedReason,
  repoFromSpec,
  useVerificationStatus,
  useReviewedFor,
  useBannedReason,
} from "./trust";
import { checkReview, extensionsPlace, gateReviewed } from "./install-gate";
import { setKept, usePins } from "./pins";
import { keepAfterInstall } from "./release-picks";
import { useNoVersionHere } from "./use-latest-remote";
import { UpdateNotes } from "./ReleaseNotes";
import { aiUseOf } from "./ai-use";
import { VerifiedBadge, FlaggedBadge } from "./TrustBadges";
import { ExtensionDetail, type DetailTarget } from "./ExtensionDetail";
import { discontinuedFor, discontinuedLast, isDiscontinued } from "./discontinued";
import {
  EXPANDED_GRID,
  ExtensionCard,
  FailureNotes,
  NOTHING_PENDING,
  SectionLabel,
  shownNameOf,
  StoreExpanded,
  type CardManage,
} from "./StoreCards";
import type { ContextMenuEntry } from "@/ui/components/ContextMenu";
import { ShelfSkeleton } from "./StoreSkeletons";
import { loadStoreKits, shelfKits } from "./store-kits";
import { KitPage } from "./KitPage";
import { DevExtensionsTab } from "./devtools/DevExtensionsTab";
import { getParamDescriptor } from "./param-registry";
import { loadSavedEdit } from "@/catalog/edit-params";
import { useCatalogStore } from "@/state/catalog-store";
import { mapLimit } from "@/project/fs";

/** An installed extension, or a built-in, as Browse lists it. */
interface OwnedEntry {
  result: ExtensionSearchResult;
  id: string;
  version: string;
  repo: string | null;
  locked: boolean;
  /** Absent for a built-in. */
  manifest?: ExtensionManifest;
}

const SORTS: { id: StoreSort; label: CoreKey }[] = [
  { id: "popular", label: "store.sort.popular" },
  { id: "updated", label: "store.sort.updated" },
  { id: "name", label: "store.sort.name" },
];
const SEARCH_SORTS: { id: StoreSearchSort; label: CoreKey }[] = [
  { id: "best", label: "store.sort.best" },
  ...SORTS,
];

/** How many photos in the open catalogue set one of `extensionId`'s stage params,
 *  on the whole photo or inside a mask. A running extension's params count when
 *  away from their defaults. One that isn't running has no descriptors left, so
 *  any stored value under its id counts: stage ids, and so their param keys,
 *  start with the extension's id. */
async function photosUsing(extensionId: string): Promise<number> {
  const usesIt = (bag: Record<string, unknown>) =>
    Object.entries(bag).some(([key, value]) => {
      const d = getParamDescriptor(key);
      if (!d) return key.startsWith(`${extensionId}.`) && value != null;
      return d.extensionId === extensionId && JSON.stringify(value) !== JSON.stringify(d.default);
    });
  const edits = await mapLimit(useCatalogStore.getState().photos, 8, async (p) => {
    try {
      return await loadSavedEdit(p.id);
    } catch (e) {
      console.warn(`Couldn't read the edit of ${p.id} to check for ${extensionId}:`, e);
      return null;
    }
  });
  return edits.filter((e) => e && (usesIt(e.paramBag) || e.params.masks.some((m) => m.bag && usesIt(m.bag)))).length;
}

/** Photos that use an extension render and export without its stages while
 *  it is off or gone, so ask first. Disabling is undone with one click, so it
 *  goes ahead at once when no photo uses it; uninstalling deletes the files,
 *  so it always asks. */
async function confirmPhotosUsing(t: Translate, id: string, name: string, removing: boolean): Promise<boolean> {
  const count = await photosUsing(id);
  const bundled = removing ? bundledManifest(id) : undefined;
  if (count === 0 || bundled) {
    if (!removing) return true;
    return confirmDialog({
      title: t("store.uninstallNamed", { name }),
      message: bundled
        ? t("store.uninstall.included", { version: bundled.version })
        : t("store.uninstall.message"),
      confirmLabel: t("store.uninstall"),
      variant: "danger",
    });
  }
  return confirmDialog({
    title: t(removing ? "store.uninstallNamed" : "store.disableNamed", { name }),
    message: t(removing ? "store.uninstall.inUse" : "store.disable.inUse", { count, name }),
    confirmLabel: t(removing ? "store.uninstall" : "store.disable"),
    variant: removing ? "danger" : "default",
  });
}

export function ExtensionManagerPanel() {
  const t = useT();
  const native = window.safelightNative;
  const topic = useSettings((s) => s.extensionTopic);
  const checkUpdates = useSettings((s) => s.checkExtensionUpdates);
  const onlyVerified = useSettings((s) => s.onlyVerifiedExtensions);
  const disabledIds = useDisabledExtensions((s) => s.ids);
  // The Dev tab rides along with the Developer Tools extension: it only exists
  // while that extension is running, mirroring its top-bar bug button.
  const devtoolsEnabled = usePluginRunning(DEVTOOLS_EXTENSION_ID);
  const extSettings = useRegistry((s) => s.settings);
  const view = useExtStoreUI((s) => s.view);
  const selected = useExtStoreUI((s) => s.selected);
  const pendingDetail = useExtStoreUI((s) => s.pendingDetail);
  const query = useExtStoreUI((s) => s.query);
  const setQuery = useExtStoreUI((s) => s.setQuery);
  const reloads = useExtStoreUI((s) => s.reloads);
  const home = useExtStoreUI((s) => s.home);
  const filters = useExtStoreUI((s) => s.filters);
  const setFilters = useExtStoreUI((s) => s.setFilters);
  const dev = useExtStoreUI((s) => s.dev);
  const vocabulary = useStoreVocabulary();
  const kits = useExtStoreUI((s) => s.kits);
  const kitId = useExtStoreUI((s) => s.kit);
  const sort = useExtStoreUI((s) => s.sort);
  const searchSort = useExtStoreUI((s) => s.searchSort);
  const updates = useExtStoreUI((s) => s.updates);
  const openDetail = useExtStoreUI((s) => s.openDetail);
  const back = useExtStoreUI((s) => s.back);
  const fullPage = useExtStoreUI((s) => s.fullPage);
  const language = useLanguage();
  const scroller = useRef<HTMLDivElement>(null);
  const pins = usePins((s) => s.pins);
  const coreUpdate = useCoreUpdate((s) => s.update);
  const coreCounts = useCoreUpdate(offeredCoreUpdate) !== null;
  const coreDownloading = useReleaseDownloading(coreUpdate?.tag);
  const updateChannel = useSettings((s) => s.updateChannel);
  const expanded = useContext(StoreExpanded);
  // Update rows: one column in the pop-up, as many as fit when
  // the window is maximized.
  const rows = expanded
    ? "grid grid-cols-[repeat(auto-fill,minmax(22rem,1fr))] gap-1.5"
    : "flex flex-col gap-1.5";

  const [list, setList] = useState<ExtensionManifest[]>([]);
  const [listed, setListed] = useState(!native);
  const [allResults, setResults] = useState<ExtensionSearchResult[] | null>(null);
  // What an empty query returns, whatever Browse's query is now: the detail
  // page's chips, Works with and More shelves draw on it. `catalogFor` is the
  // topic and reload it was last asked for.
  const [allCatalog, setCatalog] = useState<ExtensionSearchResult[] | null>(null);
  const catalogFor = useRef<string | null>(null);
  // Best thumbnail per repo, resolved in one batched main-process call when the
  // results change (manifest icon → custom social preview → avatar). Search
  // results already carry a warm-cache thumbnail for instant first paint; this
  // upgrades any that were resolved cold. Keyed by "owner/repo".
  const [thumbs, setThumbs] = useState<Record<string, ExtensionThumbnail>>({});
  const [searching, setSearching] = useState(false);
  const [spec, setSpec] = useState("");
  const [localBusy, setBusy] = useState<string | null>(null);
  // The spec whose review check is running. Apart from busy, which locks every control:
  // the check can wait on the network, and only its own Install button should say so.
  const [pendingSpecs, setPendingSpecs] = useState<ReadonlySet<string>>(NOTHING_PENDING);
  const pendingRef = useRef(new Set<string>());
  // A kit's Install all outlives the window, so a reopened store stays busy
  // until that run ends.
  const kitRunning = useExtStoreUI((s) => s.kitRunning);
  const busy = localBusy ?? (kitRunning ? `kit:${kitRunning}` : null);
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const setMsg = (text: string | null, error = false) =>
    setNote(text === null ? null : { text, error });
  const failMsg = (e: unknown) => setMsg(shownMessage(e), true);
  const statusFooter = note && (
    <div
      role="status"
      aria-live="polite"
      className={`shrink-0 border-t border-border-subtle px-3 py-1.5 text-[11px] ${
        note.error ? "text-danger" : "text-text-secondary"
      }`}
    >
      {note.text}
    </div>
  );
  // The settings button deep-links into Preferences ▸ Extensions, or for
  // Safelight itself, Preferences ▸ Updates.
  const openSettings = (id: string) => {
    closeExtensions();
    openPreferences(id === CORE_EXTENSION_ID ? "Updates" : id);
  };
  const updatesOpen = !home && !dev && kitId === null && filters.show === "updates";
  const searchSeq = useRef(0);
  // Which reload the last search ran for, so an explicit reload force-bypasses
  // the main-process search cache while keystrokes keep using it.
  const lastSearchNonce = useRef(reloads);
  // Same idea for thumbnails: an explicit ↻ re-resolves icons/previews (bypassing
  // the icon/og caches) so a recently changed thumbnail isn't served stale.
  const lastThumbNonce = useRef(reloads);
  // The list the open extension was picked from, which its arrows step through.
  const [among, setAmong] = useState<readonly string[]>([]);

  // Open to the list, not a stale detail page from a previous session, or to
  // the page the window was opened on (openExtensionsOn).
  useEffect(() => {
    const { pendingDetail, openDetail: open } = useExtStoreUI.getState();
    if (pendingDetail === null) return back();
    useExtStoreUI.setState({ pendingDetail: null });
    open(pendingDetail);
  }, [back]);

  const pendingQuery = useExtStoreUI((s) => s.pendingQuery);
  useEffect(() => {
    if (pendingQuery === null) return;
    useExtStoreUI.setState({ pendingQuery: null });
    setQuery(pendingQuery);
  }, [pendingQuery, setQuery]);
  // A search belongs to the window it was typed in.
  useEffect(() => () => useExtStoreUI.setState({ query: "" }), []);

  // Pull the verified/banned lists so badges and install gating work even if the
  // window is opened before the boot-time load sweep. Non-forced: loadTrustList
  // fetches once per session (in-memory loadedAt), and the main process serves
  // that from its 6h disk cache, so opening the store costs no network when the
  // registry is fresh. A registry edit still appears on the next launch (or via
  // the panel's explicit refresh), without a round-trip on every open.
  useEffect(() => void loadTrustList(), []);

  // The registry's categories for the filters and Home; ↻ asks again.
  useEffect(() => void loadStoreVocabulary(), [reloads]);

  useEffect(() => {
    if (native) void loadStoreKits();
  }, [native, reloads]);

  // What was chosen and the registry no longer has is dropped; when that was all
  // of it, Home is back.
  useEffect(() => {
    const known = knownFilters(filters, vocabulary);
    if (known === filters) return;
    if (isFiltered(known)) setFilters(known);
    else useExtStoreUI.getState().goHome();
  }, [filters, vocabulary, setFilters]);

  // If Developer Tools is disabled while its page is open, fall back.
  useEffect(() => {
    if (dev && !devtoolsEnabled) useExtStoreUI.getState().goHome();
  }, [dev, devtoolsEnabled]);

  const refresh = () => {
    listExtensions()
      .then((l) => {
        setList(l);
        pruneSources(l);
      })
      .catch(() => setList([]))
      .finally(() => setListed(true));
  };
  // A kit run ending re-reads the list too, also one this window didn't start.
  useEffect(refresh, [reloads, kitRunning]); // eslint-disable-line react-hooks/exhaustive-deps

  // Refresh update badges for installed extensions (TTL-guarded, so cheap if the
  // launch check already ran). Catches the case where the dialogue is opened
  // before/without the boot check. Respects the user's update-check setting.
  useEffect(() => {
    if (!checkUpdates) return;
    for (const m of list) void checkExtensionUpdate(m);
  }, [list, checkUpdates]);

  // Opening Updates is an explicit ask, so check even when the automatic
  // update-check setting is off. Still TTL-guarded, so it's a no-op when fresh.
  useEffect(() => {
    if (!updatesOpen) return;
    for (const m of list) void checkExtensionUpdate(m);
  }, [updatesOpen, list]);
  useEffect(() => {
    if (updatesOpen && native?.releases) void checkForUpdate(updateChannel);
  }, [updatesOpen, native, updateChannel]);

  // Explicit refresh = "show me the latest registry".
  const openedAt = useRef(reloads);
  useEffect(() => {
    if (reloads === openedAt.current) return;
    setMsg(null);
    void loadTrustList(true);
  }, [reloads]);

  // Official-extension search: runs on open and (debounced) as you type. An
  // empty query's answer is also the catalogue, kept even once a keystroke has
  // superseded it. A query searched after ↻ asks for the catalogue again once its
  // own forced search has refreshed the main process's cache.
  useEffect(() => {
    if (!native?.plugins.search) return;
    const seq = ++searchSeq.current;
    const force = lastSearchNonce.current !== reloads;
    lastSearchNonce.current = reloads;
    const q = query.trim();
    const catalogKey = `${topic}\n${reloads}`;
    const keepCatalog = (r: ExtensionSearchResult[]) => {
      if (catalogFor.current === catalogKey) setCatalog(r);
    };
    setSearching(true);
    const timer = setTimeout(() => {
      if (!q) catalogFor.current = catalogKey;
      native.plugins
        .search(q, topic, force)
        .then((r) => {
          if (!q) keepCatalog(r);
          if (searchSeq.current !== seq) return;
          setResults(r);
          setMsg(null);
          if (q && catalogFor.current !== catalogKey) {
            catalogFor.current = catalogKey;
            native.plugins.search("", topic, false).then(keepCatalog, () => {});
          }
        })
        .catch((e) => {
          if (searchSeq.current !== seq) return;
          setResults([]);
          failMsg(e);
        })
        .finally(() => {
          if (searchSeq.current === seq) setSearching(false);
        });
    }, query ? 350 : 0);
    return () => clearTimeout(timer);
  }, [query, topic, native, reloads]);

  // Upgrade browse-card thumbnails via one batched main-process call (parallel,
  // per-fetch timeouts) rather than a round-trip per card. Cards paint instantly
  // from the avatar / warm-cache thumbnail carried in the search result; the main
  // process then pushes each real icon/preview as it resolves (onThumbnail), so a
  // slow repo never blocks the rest. The returned map is merged too, as a backstop
  // for anything an event missed.
  useEffect(() => {
    const gh = native?.github;
    if (!gh?.thumbnails || !allResults || allResults.length === 0) return;
    // Registry-backed results already carry a thumbnail baked by the index build,
    // so re-resolving them at runtime would add round-trips and nothing else —
    // only the live-search fallback path needs icon/og resolution here.
    const needs = allResults.filter((r) => r.source !== "registry");
    if (needs.length === 0) return;
    // Force a fresh resolution only when an explicit ↻ advanced the nonce; a new
    // results array from typing keeps using the caches.
    const force = lastThumbNonce.current !== reloads;
    lastThumbNonce.current = reloads;
    let alive = true;
    const merge = (map: Record<string, ExtensionThumbnail>) => {
      if (alive && map) setThumbs((prev) => ({ ...prev, ...map }));
    };
    const off = gh.onThumbnail?.(({ repo, thumb }) => merge({ [repo]: thumb }));
    gh.thumbnails(
      needs.map((r) => ({ repo: r.fullName, avatar: r.avatarUrl ?? null })),
      force,
    )
      .then(merge)
      .catch(() => {});
    return () => {
      alive = false;
      off?.();
    };
  }, [allResults, native, reloads]);

  const install = async (
    installSpec: string,
    fromSearch?: ExtensionSearchResult,
    version?: string,
  ) => {
    const repo = fromSearch?.fullName.toLowerCase() ?? repoFromSpec(installSpec);
    // Banned: hard stop. The main process refuses it too — this is the faster,
    // clearer path so the user never watches a doomed download spin.
    const banned = repo ? bannedReason(repo) : null;
    if (banned) {
      setMsg(t("store.done.blocked", { reason: banned }), true);
      return;
    }
    // A second click on the same card while it checks would run the gate twice.
    if (pendingRef.current.has(installSpec)) return;
    pendingRef.current.add(installSpec);
    setPendingSpecs(new Set(pendingRef.current));
    // A pinned "verified" entry only covers the version that was reviewed. If the
    // repo has since moved to a newer version, the code we'd install is past the
    // review point — drop the green-light and treat it as an unverified install.
    let review: Awaited<ReturnType<typeof checkReview>>;
    try {
      review = await checkReview(repo, version);
    } finally {
      pendingRef.current.delete(installSpec);
      setPendingSpecs(new Set(pendingRef.current));
    }
    const gate = await gateReviewed(review, { label: repo ?? installSpec, version, onlyVerified });
    if (gate !== true) {
      if (gate) setMsg(gate, true);
      return;
    }
    setBusy(installSpec);
    setMsg(null);
    try {
      // A repo that's already installed is reinstalled in place, so its settings
      // and enabled/disabled state survive a version switch; only a fresh install
      // starts enabled.
      const installedHere = repo
        ? list.find((m) => repoFor(m)?.toLowerCase() === repo.toLowerCase())
        : undefined;
      const manifest = installedHere
        ? await updateExtension(installSpec, version, installedHere.id)
        : await installFromGitHub(installSpec, version);
      if (fromSearch) rememberSource(manifest.id, fromSearch.fullName);
      else setSpec("");
      // An older version chosen on the detail page keeps the extension on it;
      // any other install follows new releases again.
      const known = useExtStoreUI.getState().releases[installSpec];
      const keep = keepAfterInstall(version, known?.status === "ready" ? known.data : null);
      setKept(manifest.id, keep ? manifest.version : null);
      if (version) void checkExtensionUpdate(manifest, true);
      const net = manifest.permissions?.network;
      setMsg(
        net && net.length
          ? t("store.done.installedNetwork", { name: manifest.name, origins: net.join(", ") })
          : t("store.done.installed", { name: manifest.name }),
      );
      refresh();
    } catch (e) {
      failMsg(e);
    } finally {
      setBusy(null);
    }
  };

  const nameOf = (id: string) =>
    list.find((m) => m.id === id)?.name ?? BUILTIN_EXTENSIONS.find((b) => b.id === id)?.name ?? id;

  const remove = async (id: string) => {
    setMsg(null);
    try {
      if (!(await confirmPhotosUsing(t, id, nameOf(id), true))) return;
      setBusy(id);
      await uninstallPlugin(id);
      forgetSource(id);
      setMsg(t("store.done.uninstalled"));
      if (view === "detail") back(); // leave the now-removed extension's page
      refresh();
    } catch (e) {
      failMsg(e);
    } finally {
      setBusy(null);
    }
  };

  const update = async (id: string, repo: string) => {
    setBusy(id);
    setMsg(null);
    try {
      const manifest = await updateExtension(repo, updates[id]?.latestTag ?? undefined, id);
      setMsg(t("store.done.updated", { name: manifest.name, version: manifest.version }));
      refresh();
    } catch (e) {
      failMsg(e);
    } finally {
      setBusy(null);
    }
  };

  const updateCore = async () => {
    if (!coreUpdate) return;
    setMsg(null);
    try {
      if ((await takeUpdate(coreUpdate)) === "installed") setMsg(t("prefs.updates.openedInInstaller"));
    } catch (e) {
      failMsg(e);
    }
  };

  const [updatingAll, setUpdatingAll] = useState<{ settled: number; total: number } | null>(null);
  const updateAll = async (targets: ExtensionManifest[]) => {
    const total = targets.length;
    setBusy("update-all");
    setUpdatingAll({ settled: 0, total });
    setMsg(null);
    try {
      const { updated, failed } = await updateExtensions(
        targets.map((m) => ({ id: m.id, repo: repoFor(m)!, version: updates[m.id]!.latestTag! })),
        (settled) => setUpdatingAll({ settled, total }),
      );
      if (failed.length === 0)
        setMsg(t("store.done.updatedAll", { count: updated.length }));
      else
        setMsg(
          t("store.done.updatedSome", {
            updated: updated.length,
            total,
            failures: failed
              .map((f) => t("store.done.failure", { name: nameOf(f.id), error: f.error }))
              .join(t("store.done.failureGap")),
          }),
          true,
        );
      refresh();
    } finally {
      setUpdatingAll(null);
      setBusy(null);
    }
  };

  const toggle = (id: string, enable: boolean) => {
    setMsg(null);
    void (async () => {
      if (!enable && !(await confirmPhotosUsing(t, id, nameOf(id), false))) return;
      await setExtensionEnabled(id, enable);
    })().catch(failMsg);
  };

  // By the repo it came from, or the one its manifest names when that was
  // never recorded; lowercase, as older records are mixed-case.
  const installedRepos = new Set(list.flatMap((m) => repoFor(m)?.toLowerCase() ?? []));
  const isInstalledRepo = (repo: string) => installedRepos.has(repo.toLowerCase());
  const isInstalled = (r: ExtensionSearchResult) => isInstalledRepo(r.fullName);
  const enabled = (id: string) => !disabledIds.includes(id);

  // An extension with no version for this Safelight isn't listed unless it's
  // installed; its own page, opened from a link, says why.
  const noVersion = useNoVersionHere(allCatalog, allResults);
  const listedHere = (r: ExtensionSearchResult) => isInstalled(r) || noVersion(r) === null;
  const catalog = allCatalog?.filter(listedHere) ?? null;
  const results = allResults?.filter(listedHere) ?? null;
  // The Import field can name one too. A branch is judged by the install.
  const specRepo = spec.includes("#") || spec.includes("/tree/") ? null : repoFromSpec(spec);
  const specListed = [...(allCatalog ?? []), ...(allResults ?? [])].find(
    (r) => r.fullName.toLowerCase() === specRepo,
  );
  const specBlocked = specListed ? noVersion(specListed) : null;

  // The registry's discontinued marks, read from the whole catalogue.
  const catalogList = allCatalog ?? allResults ?? [];
  const discontinuedOf = (repo: string | null) => discontinuedFor(repo, catalogList, isInstalledRepo, listedHere);
  const installReplacement = (repo: string) =>
    void install(
      repo,
      catalogList.find((r) => r.fullName.toLowerCase() === repo.toLowerCase()) ?? {
        fullName: repo,
        description: null,
        stars: 0,
        updatedAt: "",
      },
    );

  // Installed extensions with a newer version — drives the Updates tab. Needs a
  // known repo to update from (built-ins / custom imports without a source can't
  // be updated). One that already failed to start here, or one kept at an older
  // version, is listed so the user knows, but not counted in the badge or Update
  // all; auto-update skips them too (loader.ts). A release this build can't run
  // never gets here: the update check knows only the ones that run.
  const pending = list.filter((m) => {
    const upd = updates[m.id];
    return !!upd?.hasUpdate && !!upd.latestTag && !!repoFor(m);
  });
  const installable = pending.filter((m) => countsAsUpdate(updates[m.id]!, !!pins[m.id]));
  // Safelight's own update is listed and counted with them, but updating it
  // closes the app, so Update all leaves it out.
  const pendingCount = pending.length + (coreUpdate ? 1 : 0);
  const waitingCount = installable.length + (coreCounts ? 1 : 0);

  // Verified lookups for the grid subscribe to the trust store: on a first
  // launch the registry can land after the search results, and the filters
  // below must follow it rather than keep a one-off answer.
  const trust = useTrust((s) => s.list);
  const homeKits = kits ? shelfKits(kits, trust, installedRepos) : [];
  const openKit = kitId && kits ? (visibleKits(kits, trust).find((k) => k.id === kitId) ?? null) : null;
  const allowlisted = (r: ExtensionSearchResult) =>
    isVerifiedIn(trust, r.fullName);

  // Every installed extension as a store result, so Browse lists and manages it
  // beside the rest: its catalogue entry under its own name when the registry
  // lists it, else one made from its manifest (the built-ins, custom imports).
  const listing = new Map([...catalogList, ...(allResults ?? [])].map((r) => [r.fullName.toLowerCase(), r]));
  const localResult = (key: string, name: string, description?: string): ExtensionSearchResult => ({
    fullName: key,
    name,
    description: description ?? null,
    stars: 0,
    updatedAt: "",
  });
  const ownedEntries: OwnedEntry[] = [
    ...list.map((m) => {
      const repo = repoFor(m);
      const listed = repo ? listing.get(repo.toLowerCase()) : undefined;
      const result = listed
        ? { ...listed, name: m.name, description: listed.description ?? m.description ?? null }
        : localResult(repo ?? m.id, m.name, m.description);
      const ai = aiUseOf(m.ai) ?? result.ai;
      return { result: { ...result, ai }, id: m.id, version: m.version, repo, locked: false, manifest: m };
    }),
    ...BUILTIN_EXTENSIONS.map((b) => ({
      result: localResult(b.id, b.name, b.description),
      id: b.id,
      version: __APP_VERSION__, // built-ins are part of the app
      repo: null,
      locked: !!b.locked,
    })),
  ];
  const ownedByKey = new Map(ownedEntries.map((e) => [e.result.fullName.toLowerCase(), e]));
  const ownedOf = (r: ExtensionSearchResult) => ownedByKey.get(r.fullName.toLowerCase());
  const canUpdate = (e: OwnedEntry) => {
    if (e.id === CORE_EXTENSION_ID) return coreUpdate !== null;
    const upd = updates[e.id];
    return !!e.manifest && !!e.repo && !!upd?.hasUpdate && !!upd.latestTag;
  };
  const hasUpdate = (r: ExtensionSearchResult) => {
    const e = ownedOf(r);
    return !!e && canUpdate(e);
  };

  const manageFor = (r: ExtensionSearchResult): CardManage | undefined => {
    const e = ownedOf(r);
    if (!e) return undefined;
    const isCore = e.id === CORE_EXTENSION_ID;
    const on = e.locked || enabled(e.id);
    const removable = !!e.manifest && !e.locked && !isBundledCopy(e.manifest);
    const menu: ContextMenuEntry[] = [];
    if ((extSettings[e.id] || isCore) && on) menu.push({ label: t("store.settings"), onClick: () => openSettings(e.id) });
    const versionsOn = isCore && native ? e.id : e.repo;
    if (versionsOn) menu.push({ label: t("store.changeVersion"), onClick: () => openDetail(versionsOn) });
    if (removable) {
      if (menu.length > 0) menu.push("separator");
      menu.push({ label: t("store.uninstall"), danger: true, disabled: busy !== null, onClick: () => void remove(e.id) });
    }
    return {
      id: e.id,
      version: e.version,
      enabled: on,
      locked: e.locked,
      local: !e.repo,
      discontinued: discontinuedOf(e.repo),
      onUpdate: !canUpdate(e) ? undefined : isCore ? () => void updateCore() : () => void update(e.id, e.repo!),
      updateTip: isCore && coreUpdate ? t("prefs.updates.available", { version: coreUpdate.version }) : undefined,
      updating: isCore && coreDownloading,
      onToggle: () => toggle(e.id, !on),
      menu,
      onInstallReplacement: installReplacement,
      onUninstall: removable ? () => void remove(e.id) : undefined,
    };
  };

  // Everything that can be listed: the installed extensions, then what the
  // registry has for the search (the whole catalogue without one). An installed
  // one matches a search here, by name and description. With "Only verified
  // extensions" on, what the install gate would refuse is hidden, so the store
  // only ever offers what can be installed. The browser build has only its
  // built-ins to list.
  const searched = !!query.trim();
  const q = query.trim().toLowerCase();
  // The main process's ranking of the search, by repo: installed extensions
  // it matched count as matches here too, and "Best match" keeps its order.
  const rank = new Map((searched ? (results ?? []) : []).map((r, i) => [r.fullName.toLowerCase(), i]));
  const rankOf = (r: ExtensionSearchResult) => rank.get(r.fullName.toLowerCase()) ?? rank.size;
  const ownedMatching = ownedEntries
    .map((e) => e.result)
    .filter(
      (r) =>
        !q ||
        rank.has(r.fullName.toLowerCase()) ||
        [r.name, r.fullName, r.description].some((text) => text?.toLowerCase().includes(q)),
    );
  // Discontinued extensions are found by a search only, and listed last.
  const found = searched ? results : catalog ?? results;
  const newMatching = found?.filter((r) => !isInstalled(r) && (searched || !isDiscontinued(r))) ?? null;
  const offerable = (r: ExtensionSearchResult) => !onlyVerified || !!ownedOf(r) || allowlisted(r);
  // What's installed is known here, so Installed needn't wait for the registry.
  const listable =
    !native || filters.show === "installed"
      ? [...ownedMatching, ...(newMatching ?? [])]
      : newMatching && [...ownedMatching, ...newMatching];
  const offered = listable?.filter(offerable) ?? null;

  const context: FilterContext = {
    vocabulary,
    isInstalled: (r) => !!ownedOf(r),
    hasUpdate,
  };
  const counts = countOptions(offered ?? ownedMatching, filters, context);
  const showOther =
    filters.categories.includes(OTHER.slug) || inCategory(newMatching ?? [], OTHER.slug, vocabulary).length > 0;
  const atHome = !!native && home && !searched;
  const filtered = offered && filterResults(offered, filters, context);
  const hiddenUnverified = listable && filtered ? filterResults(listable, filters, context).length - filtered.length : 0;

  const shownSort: StoreSearchSort = searched ? searchSort : sort;
  const sortOptions = (searched ? SEARCH_SORTS : SORTS).map((s) => ({ value: s.id, label: t(s.label) }));
  const chooseSort = (v: string) => {
    const store = useExtStoreUI.getState();
    if (searched) store.setSearchSort(v as StoreSearchSort);
    else store.setSort(v as StoreSort);
  };
  // Waiting updates come first.
  const listedNow = (() => {
    if (!filtered) return null;
    const sorted = [...filtered];
    if (shownSort === "best") sorted.sort((a, b) => rankOf(a) - rankOf(b));
    else if (shownSort === "name")
      sorted.sort((a, b) => shownNameOf(a).localeCompare(shownNameOf(b)));
    else if (shownSort === "updated")
      sorted.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
    else sorted.sort(byPopularity);
    return discontinuedLast([...sorted.filter(hasUpdate), ...sorted.filter((r) => !hasUpdate(r))]);
  })();

  // A new list starts at its top; one returned to from an extension doesn't move.
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [filters, home, dev, kitId, searched]);

  /** What the detail page opens by: the repo, or the id of one without. */
  const keyOf = (r: ExtensionSearchResult) => ownedOf(r)?.repo ?? r.fullName;
  const openFrom = (selected: string, from: readonly string[]) => {
    setAmong(from);
    openDetail(selected);
  };

  // ── Detail target resolution ───────────────────────────────────────────────
  // `selected` is "owner/repo" for repo-backed extensions, or an id for built-ins
  // and installed extensions without a known repo.
  const buildTarget = (sel: string): DetailTarget | null => {
    if (sel.includes("/")) {
      const lower = sel.toLowerCase();
      const manifest = list.find((m) => repoFor(m)?.toLowerCase() === lower);
      // A live search can match a repo past the catalogue's first page.
      const matches = (r: ExtensionSearchResult) => r.fullName.toLowerCase() === lower;
      const search = allCatalog?.find(matches) ?? allResults?.find(matches);
      const name = manifest?.name ?? search?.name ?? sel.split("/")[1] ?? sel;
      return {
        repo: sel, // sel is the "owner/repo" we opened the detail with
        id: manifest?.id,
        name,
        description: manifest?.description ?? search?.description ?? undefined,
        author: manifest?.author,
        installed: !!manifest,
        bundled: !!manifest && isBundledCopy(manifest),
        manifest,
        enabled: manifest ? enabled(manifest.id) : false,
        locked: false,
        hasSettings: manifest ? !!extSettings[manifest.id] : false,
        search,
        discontinued: discontinuedOf(sel),
      };
    }
    const builtin = BUILTIN_EXTENSIONS.find((b) => b.id === sel);
    if (builtin) {
      const isCore = builtin.id === CORE_EXTENSION_ID;
      return {
        repo: isCore && native ? CORE_REPO : null,
        id: builtin.id,
        version: __APP_VERSION__,
        name: builtin.name,
        description: builtin.description,
        installed: true,
        enabled: builtin.locked || enabled(builtin.id),
        locked: !!builtin.locked,
        hasSettings: isCore || !!extSettings[builtin.id],
      };
    }
    const manifest = list.find((m) => m.id === sel);
    if (manifest) {
      const repo = repoFor(manifest);
      return {
        repo,
        id: manifest.id,
        name: manifest.name,
        description: manifest.description,
        author: manifest.author,
        installed: true,
        bundled: isBundledCopy(manifest),
        manifest,
        enabled: enabled(manifest.id),
        locked: false,
        hasSettings: !!extSettings[manifest.id],
        discontinued: discontinuedOf(repo),
      };
    }
    return null;
  };

  const target = view === "detail" && selected ? buildTarget(selected) : null;

  const updatesInOrder = [...(coreUpdate ? [CORE_EXTENSION_ID] : []), ...pending.map((m) => repoFor(m)!)];
  const updateRow = (m: ExtensionManifest) => {
    const upd = updates[m.id]!;
    const repo = repoFor(m)!;
    const keptHere = !!pins[m.id] && !upd.failed;
    return (
      <div key={m.id} className="flex flex-col gap-0.5">
        <ExtensionRow
          id={m.id}
          name={m.name}
          version={m.version}
          repo={repo}
          description={
            keptHere
              ? t("store.updates.kept", { version: m.version, latest: upd.latestTag ?? "" })
              : updateNote(t, m.version, upd)
          }
          enabled={enabled(m.id)}
          busy={busy !== null}
          hasSettings={!!extSettings[m.id]}
          onOpen={() => openFrom(repo, updatesInOrder)}
          onUpdate={() => void update(m.id, repo)}
          onSettings={() => openSettings(m.id)}
          onToggle={() => toggle(m.id, !enabled(m.id))}
          onUninstall={isBundledCopy(m) ? undefined : () => void remove(m.id)}
        />
        {upd.latestTag && <UpdateNotes repo={repo} version={upd.latestTag} />}
      </div>
    );
  };

  const coreRow = coreUpdate && (
    <div className="flex flex-col gap-0.5">
      <ExtensionRow
        id={CORE_EXTENSION_ID}
        name={nameOf(CORE_EXTENSION_ID)}
        version={__APP_VERSION__}
        description={t("store.updates.new", { version: coreUpdate.version })}
        enabled
        locked
        busy={busy !== null}
        hasSettings
        onOpen={() => openFrom(CORE_EXTENSION_ID, updatesInOrder)}
        onUpdate={() => void updateCore()}
        updating={coreDownloading}
        onSettings={() => openSettings(CORE_EXTENSION_ID)}
      />
      <UpdateNotes repo={CORE_REPO} version={coreUpdate.version} />
    </div>
  );

  // The page asked for may be an installed extension's, known once the list is
  // in: nothing until then, rather than a flash of Home.
  if (!listed && (pendingDetail !== null || (view === "detail" && selected)))
    return <div className="min-h-0 min-w-0 flex-1" />;

  const at = selected === null ? -1 : among.findIndex((s) => s.toLowerCase() === selected.toLowerCase());
  const peek = target && (
    <StorePeek
      name={target.name}
      expanded={expanded}
      previous={among[at - 1] ?? null}
      next={at < 0 ? null : (among[at + 1] ?? null)}
      onStep={openDetail}
    >
      <ExtensionDetail
        key={selected}
        target={target}
        beside={!fullPage}
        busy={busy}
        pending={pendingSpecs}
        onInstall={(s, version) => void install(s, target.search, version)}
        onUpdate={(id, repo) => void update(id, repo)}
        onUninstall={(id) => void remove(id)}
        onToggle={toggle}
        onSettings={openSettings}
        onInstallReplacement={installReplacement}
        related={{
          results: catalog ?? results ?? [],
          isInstalled,
          onOpen: openDetail,
          onCategory: useExtStoreUI.getState().openCategory,
          onGroup: (slug) => setFilters(onlyGroup(NO_FILTERS, slug)),
          onAuthor: useExtStoreUI.getState().openAuthor,
        }}
      />
    </StorePeek>
  );

  // One line, so the home page starts with what it is for.
  const updateNames = [
    ...(coreCounts && coreUpdate ? [`Safelight ${coreUpdate.version}`] : []),
    ...installable.map((m) => m.name),
  ];
  const updateOnly =
    waitingCount !== 1
      ? null
      : coreCounts
        ? () => void updateCore()
        : () => void update(installable[0].id, repoFor(installable[0])!);
  const updatesLine = waitingCount > 0 && (
    <div className="flex items-center gap-2 rounded border border-border-subtle bg-surface-2 py-1 pl-2.5 pr-1.5">
      <span className="min-w-0 flex-1 truncate text-text-primary">
        {t("store.updates.line", { count: waitingCount, names: inWords(updateNames, language) })}
      </span>
      {updateOnly && coreCounts && coreDownloading ? (
        <span className="shrink-0 text-[10px] text-text-muted">{t("prefs.updates.downloading")}</span>
      ) : (
        <button
          disabled={busy !== null}
          onClick={updateOnly ?? (() => setFilters({ ...NO_FILTERS, show: "updates" }))}
          className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium text-black hover:opacity-90 disabled:opacity-40"
          style={{ background: "var(--color-rating)" }}
        >
          {updateOnly ? t("store.update") : t("store.updates.seeAll", { count: waitingCount })}
        </button>
      )}
    </div>
  );

  // ── The window ─────────────────────────────────────────────────────────────
  return (
    <div
      data-store=""
      data-store-expanded={expanded || undefined}
      className="relative flex min-h-0 min-w-0 flex-1 flex-col"
    >
      <div className="relative flex min-h-0 flex-1">
        {(native || devtoolsEnabled) && (
          <StoreFilterColumn
            listing={!!native}
            counts={counts}
            kits={homeKits}
            updates={waitingCount}
            showOther={showOther}
            devPage={devtoolsEnabled}
            expanded={expanded}
          />
        )}
        <div
          ref={scroller}
          onClick={(e) => {
            if (target && !(e.target as Element).closest("button, a, input, label, select, [role]")) back();
          }}
          className={`min-h-0 min-w-0 flex-1 overflow-y-auto text-[11px] ${expanded ? "px-6 py-4" : "p-3"}`}
        >
          {dev && devtoolsEnabled ? (
            <DevExtensionsTab />
          ) : updatesOpen ? (
            // ── Updates: installed extensions with a newer release ──
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <SectionLabel>
                  {waitingCount > 0
                    ? t("store.updates.available", { count: waitingCount })
                    : t("store.nav.updates")}
                </SectionLabel>
                <div className="flex items-center gap-1.5">
                  {(updatingAll || installable.length > 0) && (
                    <button
                      onClick={() => void updateAll(installable)}
                      disabled={busy !== null}
                      title={t("store.updates.all.tooltip")}
                      className="shrink-0 rounded bg-slider-fill px-3 py-1 font-medium text-on-accent hover:opacity-90 disabled:opacity-40"
                    >
                      {updatingAll
                        ? t("store.updates.progress", { done: updatingAll.settled, total: updatingAll.total })
                        : t("store.updates.all", { count: installable.length })}
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setMsg(null);
                      for (const m of list) void checkExtensionUpdate(m, true);
                      if (native?.releases) void checkForUpdate(updateChannel, true);
                    }}
                    disabled={busy !== null}
                    title={t("store.updates.check")}
                    aria-label={t("store.updates.check.label")}
                    className="rounded px-1.5 text-[12px] leading-none text-text-muted hover:text-text-primary disabled:opacity-40"
                  >
                    ↻
                  </button>
                </div>
              </div>

              {pendingCount === 0 ? (
                <div className="text-text-muted">
                  {t("store.updates.none")}
                </div>
              ) : (
                <div className={rows}>
                  {coreRow}
                  {pending.map(updateRow)}
                </div>
              )}

            </div>
          ) : native && openKit ? (
            <KitPage
              kit={openKit}
              installed={installedRepos}
              busy={busy}
              onBusy={setBusy}
              onOpen={(repo) => openFrom(repo, openKit.extensions.map((e) => e.repo))}
              onDone={refresh}
            />
          ) : (
            <div className="flex flex-col gap-3">
              {/* Outside what loads below it, so a click on it is never lost. */}
              {atHome && updatesLine}
              {atHome ? (
                listed && catalog ? (
                  <StoreHome
                    results={catalog.filter((r) => !isDiscontinued(r) && offerable(r))}
                    isFeaturable={allowlisted}
                    isInstalled={isInstalled}
                    manageFor={manageFor}
                    thumbs={thumbs}
                    busy={busy}
                    pending={pendingSpecs}
                    expanded={expanded}
                    onOpen={openFrom}
                    onInstall={(repo, r) => void install(repo, r)}
                  />
                ) : searching || !listed ? (
                  <ShelfSkeleton expanded={expanded} />
                ) : (
                  <div className="text-text-muted">{t("store.empty.none", { topic })}</div>
                )
              ) : (
                <>
                  {native && (
                    <ChosenFilters
                      count={listedNow?.length ?? null}
                      sort={shownSort}
                      sorts={sortOptions}
                      onSort={chooseSort}
                    />
                  )}
                  {filters.author !== null && (
                    <DeveloperHead
                      login={filters.author}
                      work={(catalog ?? results ?? []).filter(
                        (r) => !isDiscontinued(r) && authorOf(r).toLowerCase() === filters.author?.toLowerCase(),
                      )}
                    />
                  )}
                  {listedNow === null ? (
                    searching && <ShelfSkeleton expanded={expanded} />
                  ) : listedNow.length === 0 ? (
                    <NothingListed query={searched ? query.trim() : null} filters={filters} topic={topic} />
                  ) : (
                    <div className={expanded ? EXPANDED_GRID : "grid grid-cols-4 gap-2"}>
                      {listedNow.map((r, i) => (
                        <ExtensionCard
                          key={r.fullName}
                          index={i}
                          result={r}
                          thumb={thumbs[r.fullName] ?? r.thumbnail ?? null}
                          installing={busy === r.fullName}
                          checking={pendingSpecs.has(r.fullName)}
                          installed={isInstalled(r)}
                          manage={manageFor(r)}
                          disabled={busy !== null}
                          onOpen={() => openFrom(keyOf(r), listedNow.map(keyOf))}
                          onInstall={() => void install(r.fullName, r)}
                        />
                      ))}
                    </div>
                  )}
                </>
              )}

              {hiddenUnverified > 0 && (
                <div className="text-text-muted">
                  {t("store.hiddenUnverified", {
                    count: hiddenUnverified,
                    setting: t("prefs.extensions.onlyVerified"),
                    place: extensionsPlace(t),
                  })}
                </div>
              )}

              {native ? (
                /* Import custom extension */
                <div className="border-t border-border-subtle pt-3">
                  <SectionLabel>{t("store.import.title")}</SectionLabel>
                  <div className="mt-1 flex gap-1.5">
                    <input
                      value={spec}
                      onChange={(e) => setSpec(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && spec.trim() && busy === null && !specBlocked)
                          void install(spec.trim());
                      }}
                      placeholder={t("store.import.placeholder")}
                      aria-label={t("store.import.label")}
                      spellCheck={false}
                      className="min-w-0 flex-1 rounded bg-surface-2 px-2 py-1 text-text-primary outline-none placeholder:text-text-muted focus:bg-surface-3"
                    />
                    {specBlocked ? (
                      <span className="self-center text-text-muted">{specBlocked}</span>
                    ) : (
                      <button
                        disabled={busy !== null || !spec.trim()}
                        onClick={() => void install(spec.trim())}
                        className="rounded bg-surface-3 px-2.5 py-1 font-medium text-text-secondary hover:bg-surface-4 hover:text-text-primary disabled:opacity-40"
                      >
                        {busy === spec.trim() ? "…" : t("store.import")}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="text-text-muted">
                  {t("store.needsDesktop")}
                </div>
              )}
            </div>
          )}
        </div>
        {peek}
      </div>
      {statusFooter}
    </div>
  );
}

/** Why nothing is listed, and the way back to something. */
function NothingListed({ query, filters, topic }: { query: string | null; filters: StoreFilters; topic: string }) {
  const t = useT();
  const setFilters = useExtStoreUI((s) => s.setFilters);
  const narrowed = isFiltered(filters);
  const installedOnly = narrowed && filters.show === "installed" && isOnlyShow(filters);
  const why = installedOnly
    ? query !== null
      ? t("store.empty.installedMatch", { query })
      : t("store.empty.installed")
    : narrowed
      ? query !== null
        ? t("store.empty.filteredMatch", { query })
        : t("store.empty.filtered")
      : query !== null
        ? t("store.empty.match", { query, topic })
        : t("store.empty.none", { topic });
  return (
    <div className="flex flex-wrap gap-x-2 text-text-muted">
      {why}
      {narrowed && (
        <button
          onClick={() => setFilters(NO_FILTERS)}
          className="text-text-primary underline underline-offset-2"
        >
          {t(query !== null ? "store.empty.everywhere" : "store.empty.clear")}
        </button>
      )}
    </div>
  );
}

const isOnlyShow = (f: StoreFilters) => !isFiltered({ ...f, show: "all" });

// One installed/built-in extension row: name, version, the description, then an
// Update button (when a newer release exists), settings, an enable toggle
// (hidden for locked core), and Uninstall (external only). Clicking the
// name/description opens the detail page.
function ExtensionRow({
  id,
  name,
  version,
  description,
  repo,
  enabled,
  locked,
  busy,
  hasSettings,
  onOpen,
  onUpdate,
  updating = false,
  onSettings,
  onToggle,
  onUninstall,
}: {
  id: string;
  name: string;
  version: string;
  description?: string;
  /** Source "owner/repo" for the verified/flagged badge; null for built-ins. */
  repo?: string | null;
  enabled: boolean;
  locked?: boolean;
  busy: boolean;
  hasSettings: boolean;
  onOpen: () => void;
  onUpdate?: () => void;
  /** The update is downloading: the row says so in the button's place. */
  updating?: boolean;
  onSettings: () => void;
  /** Absent for one that is always on. */
  onToggle?: () => void;
  onUninstall?: () => void;
}) {
  const t = useT();
  const vstatus = useVerificationStatus(repo, version);
  const reviewed = useReviewedFor(repo);
  const banned = useBannedReason(repo);
  return (
    <div
      className={`flex items-start justify-between gap-2 rounded bg-surface-2 px-2 py-1.5 ${
        enabled ? "" : "opacity-55"
      }`}
    >
      <button onClick={onOpen} className="min-w-0 flex-1 text-left">
        <div className="flex items-center gap-1.5">
          <span className="min-w-0 truncate text-text-primary">
            {name} <span className="text-text-muted">v{version}</span>
          </span>
          {locked && (
            <span className="shrink-0 rounded bg-surface-3 px-1 py-px text-[9px] uppercase tracking-wider text-text-muted">
              {t("store.core")}
            </span>
          )}
          {banned ? (
            <FlaggedBadge reason={banned} />
          ) : (
            vstatus !== "unverified" && (
              <VerifiedBadge
                reviewedVersion={reviewed?.version}
                stale={vstatus === "stale"}
              />
            )
          )}
        </div>
        {description && (
          <div className="truncate text-text-muted">{description}</div>
        )}
        <FailureNotes id={id} />
      </button>
      <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
        {updating && <span className="text-[10px] text-text-muted">{t("prefs.updates.downloading")}</span>}
        {onUpdate && !updating && (
          <button
            disabled={busy}
            onClick={onUpdate}
            title={t("store.update.tooltip")}
            className="rounded px-1.5 py-0.5 text-[10px] font-medium text-black hover:opacity-90 disabled:opacity-40"
            style={{ background: "var(--color-rating)" }}
          >
            {t("store.update")}
          </button>
        )}
        {hasSettings && enabled && (
          <button
            onClick={onSettings}
            title={t("store.settingsNamed", { name })}
            aria-label={t("store.settingsNamed", { name })}
            className="rounded px-1 py-0.5 text-text-muted hover:bg-surface-4 hover:text-text-primary"
          >
            ⚙
          </button>
        )}
        {onToggle && (
          <Switch
            checked={enabled}
            ariaLabel={t("store.enableNamed", { name })}
            disabled={busy}
            onChange={onToggle}
            title={t(enabled ? "store.disable.tooltip" : "store.enable")}
          />
        )}
        {onUninstall && (
          <button
            disabled={busy}
            onClick={onUninstall}
            title={t("store.uninstall.tooltip")}
            className="ml-2 rounded px-1.5 py-0.5 text-text-muted hover:bg-surface-4 hover:text-text-primary"
          >
            {t("store.uninstall")}
          </button>
        )}
      </div>
    </div>
  );
}
