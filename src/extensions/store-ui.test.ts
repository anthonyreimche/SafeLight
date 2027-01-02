// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Covers the Extensions-store UI state: the update-check cache and its
// localStorage mirror (the thing that keeps the 6h TTL alive across launches),
// and the fetch-once-per-repo caching in loadRepoMeta / loadReadme. Run with
// `npm test`.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tEnglish } from "@/i18n";
import {
  loadReadme,
  loadReleases,
  loadRepoMeta,
  loadStoreVocabulary,
  updateNote,
  useExtStoreUI,
  type ExtUpdateInfo,
} from "./store-ui.ts";
import { FALLBACK_VOCABULARY } from "./store-categories.ts";
import { NO_FILTERS } from "./store-filters.ts";
import type { ExtensionRelease, ExtensionRepoMeta, StoreVocabulary } from "./types.ts";

const LS_UPDATES = "sl_ext_updates";

function memoryStorage(seed: Record<string, string> = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  } satisfies Pick<Storage, "getItem" | "setItem" | "removeItem">;
}

const update = (over: Partial<ExtUpdateInfo> = {}): ExtUpdateInfo => ({
  latestTag: "2.0.0",
  hasUpdate: true,
  failed: null,
  checkedAt: 1_700_000_000_000,
  ...over,
});

const repoMeta = (over: Partial<ExtensionRepoMeta> = {}): ExtensionRepoMeta => ({
  fullName: "acme/tool",
  description: "A tool",
  stars: 12,
  openIssues: 1,
  updatedAt: "2026-01-01T00:00:00Z",
  license: "GPL-3.0",
  topics: ["safelight-panel"],
  homepage: null,
  htmlUrl: "https://github.com/acme/tool",
  defaultBranch: "main",
  ownerLogin: "acme",
  ownerAvatarUrl: null,
  hasIssues: true,
  hasDiscussions: false,
  ogImageUrl: "https://example.test/og.png",
  ...over,
});

/** Only the slice of the Electron bridge store-ui.ts reaches for. */
interface GithubBridge {
  repoMeta: (repo: string) => Promise<ExtensionRepoMeta>;
  readme: (repo: string, ref?: string) => Promise<string | null>;
}

function stubGithub(github?: GithubBridge): void {
  vi.stubGlobal("window", { safelightNative: github ? { github } : {} });
}

/** Only the slice of the plugins bridge loadReleases reaches for. */
interface PluginsBridge {
  releases: (repo: string, force?: boolean) => Promise<ExtensionRelease[]>;
  vocabulary: () => Promise<StoreVocabulary | null>;
}

function stubPlugins(plugins?: Partial<PluginsBridge>): void {
  vi.stubGlobal("window", { safelightNative: plugins ? { plugins } : {} });
}

let storage: ReturnType<typeof memoryStorage>;

beforeEach(() => {
  storage = memoryStorage();
  vi.stubGlobal("localStorage", storage);
  useExtStoreUI.setState({
    view: "list",
    selected: null,
    sort: "popular",
    meta: {},
    readme: {},
    releases: {},
    updates: {},
    query: "",
    home: true,
    filters: NO_FILTERS,
    vocabulary: FALLBACK_VOCABULARY,
    kits: null,
    kit: null,
    kitRuns: {},
    kitRunning: null,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("updateNote", () => {
  it("announces an installable update", () => {
    expect(updateNote(tEnglish, "1.0.0", update())).toBe("New version 2.0.0 available");
  });


  it("says which version was restored after a failed start", () => {
    expect(updateNote(tEnglish, "1.0.0", update({ failed: { version: "2.0.0", error: "boom" } }))).toBe(
      "Version 2.0.0 didn't start on this build; 1.0.0 was restored.",
    );
  });
});

describe("navigation state", () => {
  it("opens and closes the detail view", () => {
    useExtStoreUI.getState().openDetail("acme/tool");
    expect(useExtStoreUI.getState()).toMatchObject({ view: "detail", selected: "acme/tool" });

    useExtStoreUI.getState().back();
    expect(useExtStoreUI.getState()).toMatchObject({ view: "list", selected: null });
  });

  it("keeps the sort across a detail round-trip", () => {
    const { setSort, openDetail, back } = useExtStoreUI.getState();
    setSort("name");
    openDetail("acme/tool");
    back();
    expect(useExtStoreUI.getState().sort).toBe("name");
  });
});

describe("update cache", () => {
  it("records a check and mirrors it to localStorage", () => {
    const info = update();
    useExtStoreUI.getState().setUpdate("acme.tool", info);

    expect(useExtStoreUI.getState().updates).toEqual({ "acme.tool": info });
    expect(JSON.parse(storage.getItem(LS_UPDATES) ?? "null")).toEqual({ "acme.tool": info });
  });

  it("overwrites an earlier check for the same extension", () => {
    const { setUpdate } = useExtStoreUI.getState();
    setUpdate("acme.tool", update({ latestTag: "2.0.0" }));
    setUpdate("acme.tool", update({ latestTag: "3.0.0", checkedAt: 1_700_000_001_000 }));

    expect(useExtStoreUI.getState().updates["acme.tool"].latestTag).toBe("3.0.0");
  });

  it("clears one extension's check on uninstall so a reinstall starts cold", () => {
    const { setUpdate, clearUpdate } = useExtStoreUI.getState();
    setUpdate("acme.tool", update());
    setUpdate("other.ext", update());

    clearUpdate("acme.tool");

    expect(Object.keys(useExtStoreUI.getState().updates)).toEqual(["other.ext"]);
    expect(JSON.parse(storage.getItem(LS_UPDATES) ?? "null")).toEqual({
      "other.ext": update(),
    });
  });

  it("leaves the cache untouched when clearing an id that was never checked", () => {
    const before = useExtStoreUI.getState().updates;
    useExtStoreUI.getState().clearUpdate("ghost.ext");

    expect(useExtStoreUI.getState().updates).toBe(before);
    expect(storage.getItem(LS_UPDATES)).toBeNull();
  });

  it("prunes checks for extensions that are no longer installed", () => {
    const { setUpdate, pruneUpdates } = useExtStoreUI.getState();
    setUpdate("kept.ext", update());
    setUpdate("gone.ext", update());

    pruneUpdates(["kept.ext"]);

    expect(Object.keys(useExtStoreUI.getState().updates)).toEqual(["kept.ext"]);
    expect(JSON.parse(storage.getItem(LS_UPDATES) ?? "null")).toEqual({ "kept.ext": update() });
  });

  it("does not rewrite the mirror when pruning drops nothing", () => {
    useExtStoreUI.getState().setUpdate("kept.ext", update());
    const before = useExtStoreUI.getState().updates;

    useExtStoreUI.getState().pruneUpdates(["kept.ext", "not.installed.yet"]);

    expect(useExtStoreUI.getState().updates).toBe(before);
  });
});

describe("update-cache seed from the localStorage mirror", () => {
  async function bootWith(cached: string | null) {
    vi.resetModules();
    vi.stubGlobal(
      "localStorage",
      memoryStorage(cached === null ? {} : { [LS_UPDATES]: cached }),
    );
    return import("./store-ui.ts");
  }

  it("restores well-formed entries so the TTL survives a restart", async () => {
    const info = update();
    const mod = await bootWith(JSON.stringify({ "acme.tool": info }));
    expect(mod.useExtStoreUI.getState().updates).toEqual({ "acme.tool": info });
  });

  it("starts empty when the mirror is missing or unreadable", async () => {
    for (const cached of [null, "{ not json", "null", '"a string"']) {
      const mod = await bootWith(cached);
      expect(mod.useExtStoreUI.getState().updates).toEqual({});
    }
  });

  it("drops entries with no usable timestamp, since the TTL cannot be judged", async () => {
    const mod = await bootWith(
      JSON.stringify({
        good: update(),
        noTimestamp: { latestTag: "2.0.0", hasUpdate: true },
        stringTimestamp: { latestTag: "2.0.0", hasUpdate: true, checkedAt: "yesterday" },
        notAnObject: 7,
      }),
    );
    expect(Object.keys(mod.useExtStoreUI.getState().updates)).toEqual(["good"]);
  });

  it("coerces the stored fields back into shape", async () => {
    const mod = await bootWith(
      JSON.stringify({ "acme.tool": { latestTag: 42, hasUpdate: "yes", checkedAt: 1 } }),
    );
    expect(mod.useExtStoreUI.getState().updates["acme.tool"]).toEqual({
      latestTag: null,
      hasUpdate: true,
      failed: null,
      checkedAt: 1,
    });
  });

  it("forgets a stored update this build can't run, restores a failure, and drops a malformed one", async () => {
    const mod = await bootWith(
      JSON.stringify({
        blocked: { latestTag: "2.0.0", hasUpdate: true, requiresApp: "3.0.0", checkedAt: 1 },
        failed: {
          latestTag: "2.0.0",
          hasUpdate: true,
          failed: { version: "2.0.0", error: "boom" },
          checkedAt: 1,
        },
        garbage: { latestTag: "2.0.0", hasUpdate: true, failed: "yes", checkedAt: 1 },
      }),
    );
    const { updates } = mod.useExtStoreUI.getState();
    expect(updates.blocked).toMatchObject({ latestTag: null, hasUpdate: false });
    expect(updates.blocked).not.toHaveProperty("requiresApp");
    expect(updates.failed.failed).toEqual({ version: "2.0.0", error: "boom" });
    expect(updates.garbage.failed).toBeNull();
  });
});

describe("loadRepoMeta", () => {
  it("records a failure without Electron's remote-method wrapper, for details and README alike", async () => {
    const wrapped = () =>
      Promise.reject(
        new Error("Error invoking remote method 'github:repoMeta': Error: GitHub's limit for requests without sign-in is reached; try again after 01:14."),
      );
    stubGithub({ repoMeta: wrapped, readme: wrapped });

    await loadRepoMeta("acme/tool");
    await loadReadme("acme/tool");

    const limit = "GitHub's limit for requests without sign-in is reached; try again after 01:14.";
    expect(useExtStoreUI.getState().meta["acme/tool"]).toEqual({ status: "error", error: limit });
    expect(useExtStoreUI.getState().readme["acme/tool"]).toEqual({ status: "error", error: limit });
  });

  it("does nothing without the github bridge", async () => {
    stubGithub();
    await loadRepoMeta("acme/tool");
    expect(useExtStoreUI.getState().meta).toEqual({});
  });

  it("caches the fetched metadata under the repo name", async () => {
    const data = repoMeta();
    stubGithub({ repoMeta: () => Promise.resolve(data), readme: () => Promise.resolve(null) });

    await loadRepoMeta("acme/tool");

    expect(useExtStoreUI.getState().meta["acme/tool"]).toEqual({ status: "ready", data });
  });

  it("fetches each repo once, even when two views ask at the same time", async () => {
    const fetchMeta = vi.fn((repo: string) => Promise.resolve(repoMeta({ fullName: repo })));
    stubGithub({ repoMeta: fetchMeta, readme: () => Promise.resolve(null) });

    await Promise.all([loadRepoMeta("acme/tool"), loadRepoMeta("acme/tool")]);
    await loadRepoMeta("acme/tool");

    expect(fetchMeta).toHaveBeenCalledTimes(1);
  });

  it("records the failure message and allows a later retry", async () => {
    const fetchMeta = vi
      .fn<(repo: string) => Promise<ExtensionRepoMeta>>()
      .mockRejectedValueOnce(new Error("rate limited"))
      .mockResolvedValueOnce(repoMeta());
    stubGithub({ repoMeta: fetchMeta, readme: () => Promise.resolve(null) });

    await loadRepoMeta("acme/tool");
    expect(useExtStoreUI.getState().meta["acme/tool"]).toEqual({
      status: "error",
      error: "rate limited",
    });

    await loadRepoMeta("acme/tool");
    expect(useExtStoreUI.getState().meta["acme/tool"]).toMatchObject({ status: "ready" });
  });

  it("stringifies a non-Error rejection rather than losing it", async () => {
    stubGithub({
      repoMeta: () => Promise.reject("boom"),
      readme: () => Promise.resolve(null),
    });

    await loadRepoMeta("acme/tool");

    expect(useExtStoreUI.getState().meta["acme/tool"]).toEqual({
      status: "error",
      error: "boom",
    });
  });
});

describe("loadReadme", () => {
  it("caches the README against the repo and passes the branch through", async () => {
    const fetchReadme = vi.fn(() => Promise.resolve("# Acme Tool"));
    stubGithub({ repoMeta: () => Promise.resolve(repoMeta()), readme: fetchReadme });

    await loadReadme("acme/tool", "trunk");

    expect(fetchReadme).toHaveBeenCalledWith("acme/tool", "trunk");
    expect(useExtStoreUI.getState().readme["acme/tool"]).toEqual({
      status: "ready",
      data: "# Acme Tool",
    });
  });

  it("caches a missing README so the detail view stops re-asking", async () => {
    const fetchReadme = vi.fn(() => Promise.resolve(null));
    stubGithub({ repoMeta: () => Promise.resolve(repoMeta()), readme: fetchReadme });

    await loadReadme("acme/tool");
    await loadReadme("acme/tool");

    expect(fetchReadme).toHaveBeenCalledTimes(1);
    expect(useExtStoreUI.getState().readme["acme/tool"]).toEqual({ status: "ready", data: null });
  });

  it("does nothing without the github bridge", async () => {
    stubGithub();
    await loadReadme("acme/tool");
    expect(useExtStoreUI.getState().readme).toEqual({});
  });
});

describe("loadReleases", () => {
  const release = (version: string, prerelease = false): ExtensionRelease => ({
    version,
    tag: `v${version}`,
    prerelease,
    publishedAt: "",
    notes: "",
    htmlUrl: "",
  });
  const list = [release("1.3.0"), release("1.2.0")];

  it("does nothing without the plugins bridge", async () => {
    stubPlugins();
    await loadReleases("acme/tool");
    stubPlugins({});
    await loadReleases("acme/tool");
    expect(useExtStoreUI.getState().releases).toEqual({});
  });

  it("caches the bridge's releases under the repo name", async () => {
    stubPlugins({ releases: () => Promise.resolve(list) });

    await loadReleases("acme/tool");

    expect(useExtStoreUI.getState().releases["acme/tool"]).toEqual({ status: "ready", data: list });
  });

  it("makes no second bridge call while loading or once ready", async () => {
    const fetchReleases = vi.fn(() => Promise.resolve(list));
    stubPlugins({ releases: fetchReleases });

    const first = loadReleases("acme/tool");
    expect(useExtStoreUI.getState().releases["acme/tool"]).toEqual({ status: "loading" });
    await loadReleases("acme/tool");
    await first;
    await loadReleases("acme/tool");

    expect(fetchReleases).toHaveBeenCalledTimes(1);
  });

  it("ends in error with Electron's invoke wrapper stripped", async () => {
    stubPlugins({
      releases: () =>
        Promise.reject(
          new Error(
            "Error invoking remote method 'plugins:releases': Error: v1.3.0: safelight.json says 1.2.0",
          ),
        ),
    });

    await loadReleases("acme/tool");

    expect(useExtStoreUI.getState().releases["acme/tool"]).toEqual({
      status: "error",
      error: "v1.3.0: safelight.json says 1.2.0",
    });
  });

  it("stringifies a non-Error rejection rather than losing it", async () => {
    stubPlugins({ releases: () => Promise.reject("rate limited") });

    await loadReleases("acme/tool");

    expect(useExtStoreUI.getState().releases["acme/tool"]).toEqual({
      status: "error",
      error: "rate limited",
    });
  });

  it("retries a non-forced call after an error", async () => {
    const fetchReleases = vi
      .fn<(repo: string, force?: boolean) => Promise<ExtensionRelease[]>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(list);
    stubPlugins({ releases: fetchReleases });

    await loadReleases("acme/tool");
    expect(useExtStoreUI.getState().releases["acme/tool"]).toMatchObject({ status: "error" });

    await loadReleases("acme/tool");

    expect(fetchReleases).toHaveBeenCalledTimes(2);
    expect(useExtStoreUI.getState().releases["acme/tool"]).toEqual({ status: "ready", data: list });
  });

  it("forces a fresh fetch and keeps the old data visible until it arrives", async () => {
    const fresh = [release("1.4.0"), ...list];
    let resolveFresh!: (data: ExtensionRelease[]) => void;
    const fetchReleases = vi
      .fn<(repo: string, force?: boolean) => Promise<ExtensionRelease[]>>()
      .mockResolvedValueOnce(list)
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFresh = resolve; }));
    stubPlugins({ releases: fetchReleases });
    await loadReleases("acme/tool");

    const refresh = loadReleases("acme/tool", true);

    expect(fetchReleases).toHaveBeenLastCalledWith("acme/tool", true);
    expect(useExtStoreUI.getState().releases["acme/tool"]).toEqual({ status: "ready", data: list });
    resolveFresh(fresh);
    await refresh;
    expect(useExtStoreUI.getState().releases["acme/tool"]).toEqual({ status: "ready", data: fresh });
  });

  it("keeps the old data when a forced refresh fails", async () => {
    const fetchReleases = vi
      .fn<(repo: string, force?: boolean) => Promise<ExtensionRelease[]>>()
      .mockResolvedValueOnce(list)
      .mockRejectedValueOnce(new Error("rate limited"));
    stubPlugins({ releases: fetchReleases });
    await loadReleases("acme/tool");

    await loadReleases("acme/tool", true);

    expect(useExtStoreUI.getState().releases["acme/tool"]).toEqual({ status: "ready", data: list });
  });
});

describe("finding your way", () => {
  const state = () => useExtStoreUI.getState();
  beforeEach(() => state().goHome());

  it("starts on the home page with nothing chosen", async () => {
    vi.resetModules();
    const fresh = (await import("./store-ui.ts")).useExtStoreUI.getState();
    expect(fresh).toMatchObject({ home: true, filters: NO_FILTERS, query: "", dev: false, kit: null });
    expect(fresh.vocabulary).toEqual(FALLBACK_VOCABULARY);
  });

  it("leaves Home and the open extension as something is chosen to filter by", () => {
    state().openDetail("acme/tool");
    state().setFullPage(true);
    state().setFilters((f) => ({ ...f, types: ["panel"] }));
    expect(state()).toMatchObject({ home: false, view: "list", selected: null, fullPage: false });
    expect(state().filters).toEqual({ ...NO_FILTERS, types: ["panel"] });
  });

  it("lists updates alone: choosing them drops the rest, and choosing anything else leaves them", () => {
    state().openCategory("tone");
    state().setFilters((f) => ({ ...f, show: "updates" }));
    expect(state().filters).toEqual({ ...NO_FILTERS, show: "updates" });
    state().setFilters((f) => ({ ...f, types: ["panel"] }));
    expect(state().filters).toEqual({ ...NO_FILTERS, types: ["panel"] });
  });

  it("stays on the list when the last filter is taken off", () => {
    state().openCategory("tone");
    state().setFilters(NO_FILTERS);
    expect(state().home).toBe(false);
  });

  it("opens one category, everything, or Home by name", () => {
    state().setFilters({ ...NO_FILTERS, withoutAi: true });
    state().openCategory("tone");
    expect(state().filters).toEqual({ ...NO_FILTERS, categories: ["tone"] });
    state().openCategory("all");
    expect(state()).toMatchObject({ home: false, filters: NO_FILTERS });
    state().openCategory("home");
    expect(state().home).toBe(true);
  });

  it("lists a developer's work alone, the search cleared", () => {
    state().setQuery("grain");
    state().setFilters({ ...NO_FILTERS, show: "installed" });
    state().openAuthor("ann");
    expect(state()).toMatchObject({ query: "", home: false, filters: { ...NO_FILTERS, author: "ann" } });
  });

  it("clears the filters and the search on the way Home", () => {
    state().setQuery("grain");
    state().openCategory("tone");
    state().goHome();
    expect(state()).toMatchObject({ home: true, query: "", filters: NO_FILTERS });
  });

  it("keeps the filters across an extension's page", () => {
    state().openCategory("look");
    state().openDetail("acme/tool");
    state().back();
    expect(state().filters.categories).toEqual(["look"]);
  });

  it("opens a kit page from an extension, and leaves it for a filter, a search or Home", () => {
    state().openDetail("acme/tool");
    state().openKit("film");
    expect(state()).toMatchObject({ kit: "film", home: false, view: "list", selected: null });
    state().openCategory("tone");
    expect(state().kit).toBeNull();
    state().openKit("film");
    state().setQuery("grain");
    expect(state().kit).toBeNull();
    state().openKit("film");
    state().goHome();
    expect(state()).toMatchObject({ home: true, kit: null });
  });

  it("leaves a page that fills the window for a search's results, and keeps one beside the list", () => {
    state().openDetail("acme/tool");
    state().setQuery("grain");
    expect(state()).toMatchObject({ query: "grain", view: "detail", selected: "acme/tool" });
    state().setFullPage(true);
    state().setQuery("grainy");
    expect(state()).toMatchObject({ query: "grainy", view: "list", selected: null, fullPage: false });
  });

  it("keeps the open kit across an extension's page", () => {
    state().openKit("film");
    state().openDetail("acme/tool");
    state().back();
    expect(state().kit).toBe("film");
  });
});

describe("loadStoreVocabulary", () => {
  const remote: StoreVocabulary = {
    categories: [{ slug: "tone", label: "Tone", description: "" }],
    types: [],
  };

  it("takes the registry's vocabulary", async () => {
    stubPlugins({ vocabulary: async () => remote });
    await loadStoreVocabulary();
    expect(useExtStoreUI.getState().vocabulary).toEqual(remote);
  });

  it("keeps the current vocabulary on null, on a failure, and without the bridge", async () => {
    stubPlugins({ vocabulary: async () => null });
    await loadStoreVocabulary();
    expect(useExtStoreUI.getState().vocabulary).toBe(FALLBACK_VOCABULARY);

    stubPlugins({
      vocabulary: async () => {
        throw new Error("offline");
      },
    });
    await loadStoreVocabulary();
    expect(useExtStoreUI.getState().vocabulary).toBe(FALLBACK_VOCABULARY);

    stubPlugins();
    await loadStoreVocabulary();
    expect(useExtStoreUI.getState().vocabulary).toBe(FALLBACK_VOCABULARY);
  });
});
