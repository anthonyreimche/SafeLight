// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The detail page's update states: a version this build can't run is explained
// without an Update button; one that failed to start here is explained and can
// be retried. No bridge is stubbed, so the GitHub fetches no-op.

import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ExtensionDetail, type DetailTarget, type RelatedLists } from "./ExtensionDetail";
import { useExtStoreUI, type ExtUpdateInfo } from "./store-ui";
import type { AiUse, ExtensionRelease, ExtensionSearchResult, RemoteManifest } from "./types";
import { usePins } from "./pins";
import { FALLBACK_VOCABULARY } from "./store-categories";
import { updateSettings, useSettings } from "@/state/settings-store";
import { textIn } from "@/i18n/i18n.test-support";
import { useTrust } from "./trust";
import { CORE_EXTENSION_ID } from "./core-extension";

const ID = "acme.widget";

const target: DetailTarget = {
  repo: "acme/widget",
  id: ID,
  name: "Widget",
  installed: true,
  manifest: { id: ID, name: "Widget", version: "1.0.0", main: "index.js" },
  enabled: true,
  locked: false,
  hasSettings: false,
};

const record = (over: Partial<ExtUpdateInfo>): ExtUpdateInfo => ({
  latestTag: "2.1.0",
  hasUpdate: true,
  failed: null,
  checkedAt: Date.now(),
  ...over,
});

const mount = (
  update: ExtUpdateInfo | null,
  t: DetailTarget = target,
  onInstall: Mock = vi.fn(),
) => {
  useExtStoreUI.setState({ updates: update ? { [ID]: update } : {} });
  render(
    <ExtensionDetail
      target={t}
      busy={null}
      onInstall={onInstall}
      onUpdate={vi.fn()}
      onUninstall={vi.fn()}
      onToggle={vi.fn()}
      onSettings={vi.fn()}
    />,
  );
  return { onInstall };
};

const rel = (version: string, notes = `Notes for ${version}`, prerelease = false): ExtensionRelease => ({
  version,
  tag: `v${version}`,
  prerelease,
  publishedAt: "2026-10-01T00:00:00Z",
  notes,
  htmlUrl: "",
});

let releasesBridge: Mock;
let manifestAt: Mock;
const withReleases = (list: ExtensionRelease[] | Error, manifest: RemoteManifest | null = null) => {
  releasesBridge = vi.fn(async () => {
    if (list instanceof Error) throw list;
    return list;
  });
  manifestAt = vi.fn(async () => manifest);
  vi.stubGlobal("safelightNative", { plugins: { releases: releasesBridge, manifestAt } });
};

beforeEach(() => {
  useExtStoreUI.setState({ updates: {}, meta: {}, readme: {}, releases: {} });
  usePins.setState({ pins: {} });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ExtensionDetail and a workspace's kept version", () => {
  it("says the workspace open now uses another version", async () => {
    const { useRunningPlugins } = await import("./running-plugins");
    useRunningPlugins.setState({ ids: [ID], instances: [{ id: ID, source: "locked", name: "Widget", version: "0.9.0" }] });
    try {
      mount(null);
      const badge = screen.getByText("Workspace 0.9.0");
      expect(badge.getAttribute("title")).toBe(
        "The workspace open now uses version 0.9.0 in place of 1.0.0 until you leave it",
      );
    } finally {
      useRunningPlugins.setState({ ids: [], instances: [] });
    }
  });
});

describe("ExtensionDetail icon", () => {
  const icon = () => document.querySelector("img")?.getAttribute("src");

  it("is the bulb for Safelight's own entry", () => {
    mount(null, { ...target, repo: null, id: CORE_EXTENSION_ID, name: "Safelight", manifest: undefined, locked: true });
    expect(icon()).toContain("safelight-icon");
  });

  it("keeps the shape of the cards for a picture, and a square for the author's avatar", () => {
    const frame = () => document.querySelector("img")?.parentElement?.className;
    mount(null, { ...target, manifest: { ...target.manifest!, icon: "https://example.com/icon.jpg" } });
    expect(frame()).toContain("aspect-[2/1]");
    cleanup();
    useExtStoreUI.setState({ meta: { "acme/widget": { status: "ready", data: { ownerAvatarUrl: "https://example.com/me.png" } } } } as never);
    mount(null);
    expect(icon()).toBe("https://example.com/me.png");
    expect(frame()).toContain("w-12");
    useExtStoreUI.setState({ meta: {} });
  });

  it("is left empty for another extension without a repository", () => {
    mount(null, { ...target, repo: null, id: "acme.local", manifest: undefined });
    expect(icon()).toBeUndefined();
  });
});

describe("ExtensionDetail and an extension's AI model", () => {
  const withManifest = (ai: unknown): DetailTarget => ({
    ...target,
    manifest: { ...target.manifest!, ai: ai as AiUse },
  });
  const listed = (ai?: AiUse): ExtensionSearchResult => ({
    fullName: "acme/widget",
    description: null,
    stars: 0,
    updatedAt: "",
    ai,
  });

  it("shows what an installed extension's manifest says", () => {
    mount(null, withManifest("server"));
    screen.getByText("Online AI");
  });

  it("shows what the registry says before install, and for an installed version from before the field", () => {
    mount(null, { ...target, installed: false, manifest: undefined, search: listed("local") });
    screen.getByText("Local AI");
    cleanup();
    mount(null, { ...target, search: listed("local") });
    screen.getByText("Local AI");
  });

  it("shows nothing when the author doesn't say, or says something else", () => {
    mount(null, { ...target, search: listed() });
    expect(screen.queryByText(/\bAI\b/)).toBeNull();
    cleanup();
    mount(null, withManifest({ runs: "local" }));
    expect(screen.queryByText(/\bAI\b/)).toBeNull();
  });

  it("follows Safelight's language", () => {
    act(() => updateSettings({ language: "de" }));
    try {
      mount(null, withManifest("local"));
      expect(screen.getByText(textIn("de", "extensions.ai.local")).title).toBe(textIn("de", "extensions.ai.local.tooltip"));
    } finally {
      act(() => updateSettings({ language: "system" }));
    }
  });
});

describe("ExtensionDetail update states", () => {
  it("offers an installable update", () => {
    mount(record({}));
    screen.getByRole("button", { name: "Update to 2.1.0" });
  });

  it("explains a failed start and still allows a retry", () => {
    mount(record({ failed: { version: "2.1.0", error: "boom" } }));
    screen.getByText("Version 2.1.0 didn't start on this build; 1.0.0 was restored.");
    screen.getByRole("button", { name: "Update to 2.1.0" });
  });
});

describe("ExtensionDetail Uninstall", () => {
  it("is a button like Disable beside it, and turns red under the pointer", async () => {
    const user = userEvent.setup();
    const onUninstall = vi.fn();
    render(
      <ExtensionDetail
        target={target}
        beside
        busy={null}
        onInstall={vi.fn()}
        onUpdate={vi.fn()}
        onUninstall={onUninstall}
        onToggle={vi.fn()}
        onSettings={vi.fn()}
      />,
    );
    const uninstall = screen.getByRole("button", { name: "Uninstall" });
    const disable = screen.getByRole("button", { name: "Disable" });
    const resting = (b: HTMLElement) => b.className.split(" ").filter((k) => !k.startsWith("hover:"));
    expect(resting(uninstall)).toEqual(resting(disable));
    expect(uninstall.className).toContain("hover:bg-danger");
    await user.click(uninstall);
    expect(onUninstall).toHaveBeenCalledWith(ID);
  });
});

describe("ExtensionDetail for Safelight itself", () => {
  it("says it is part of Safelight, in place of the project's README", () => {
    const readme = vi.fn();
    vi.stubGlobal("safelightNative", { github: { repoMeta: vi.fn(), readme } });
    useExtStoreUI.setState({
      meta: { "ann/app": { status: "ready", data: { defaultBranch: "main" } as never } },
      readme: { "ann/app": { status: "ready", data: '<p align="center">Make the editor your own</p>' } },
    });
    mount(null, { ...target, repo: "ann/app", id: CORE_EXTENSION_ID, manifest: undefined, version: "3.4.0", locked: true });
    screen.getByText("A built-in extension — part of Safelight's core.");
    expect(screen.queryByText(/Make the editor your own/)).toBeNull();
  });
});

describe("ExtensionDetail buttons", () => {
  const shown = (row: Element) => [...row.querySelectorAll("button")].map((b) => b.getAttribute("aria-label") ?? b.textContent);

  it("keeps Disable, Settings and Uninstall together on a line of their own, with Refresh last on the one above", async () => {
    withReleases([rel("2.1.0"), rel("1.0.0"), rel("0.9.0")], { version: "0.9.0" });
    const user = userEvent.setup();
    mount(record({}), { ...target, hasSettings: true });
    const refresh = await screen.findByRole("button", { name: "Refresh versions" });
    const versions = refresh.parentElement!;
    const manage = screen.getByRole("button", { name: "Uninstall" }).parentElement!;
    expect(shown(manage)).toEqual(["Disable", "Settings", "Uninstall"]);
    expect(manage.parentElement).toBe(versions.parentElement);
    expect(shown(versions).at(0)).toBe("Update to 2.1.0");
    expect(shown(versions).at(-1)).toBe("Refresh versions");

    await user.click(screen.getByRole("combobox", { name: "Version" }));
    await user.click(await screen.findByRole("option", { name: "0.9.0" }));
    await screen.findByRole("button", { name: "Switch to 0.9.0" });
    expect(shown(versions).at(-1)).toBe("Refresh versions");
  });

  it("has no empty line where there is nothing to manage", () => {
    mount(null, { ...target, installed: false, manifest: undefined, id: undefined });
    expect(screen.queryByRole("button", { name: "Uninstall" })).toBeNull();
    expect(document.querySelector("[data-manage]")).toBeNull();
  });
});

describe("ExtensionDetail release notes", () => {
  const notInstalled: DetailTarget = { ...target, installed: false, manifest: undefined, id: undefined };

  it("shows every release between the installed version and the update", async () => {
    withReleases([rel("2.1.0"), rel("2.0.0"), rel("1.0.0")]);
    mount(record({}));
    await screen.findByText("What's new");
    screen.getByText("Notes for 2.1.0");
    screen.getByText("Notes for 2.0.0");
    expect(screen.queryByText("Notes for 1.0.0")).toBeNull();
  });

  it("shows the latest release's notes before install", async () => {
    withReleases([rel("2.1.0"), rel("2.0.0")]);
    mount(null, notInstalled);
    await screen.findByText("Notes for 2.1.0");
    expect(screen.queryByText("Notes for 2.0.0")).toBeNull();
  });

  it("leaves the section out when the releases have no notes", async () => {
    withReleases([rel("2.1.0", ""), rel("2.0.0", "")]);
    mount(record({}));
    await waitFor(() =>
      expect(useExtStoreUI.getState().releases["acme/widget"]?.status).toBe("ready"),
    );
    expect(screen.queryByText("What's new")).toBeNull();
  });
});

describe("ExtensionDetail version picker", () => {
  const pick = async (user: ReturnType<typeof userEvent.setup>, label: string) => {
    await user.click(await screen.findByRole("combobox", { name: "Version" }));
    await user.click(screen.getByRole("option", { name: label }));
  };

  it("lists the versions and switches to an older one", async () => {
    withReleases([rel("2.1.0"), rel("2.0.0"), rel("1.0.0")]);
    const { onInstall } = mount(null);
    const user = userEvent.setup();
    await pick(user, "2.0.0");
    await user.click(await screen.findByRole("button", { name: "Switch to 2.0.0" }));
    expect(onInstall).toHaveBeenCalledWith("acme/widget", "2.0.0");
  });

  it("offers no switch to the version already installed", async () => {
    withReleases([rel("2.1.0"), rel("1.0.0")]);
    mount(null);
    const user = userEvent.setup();
    await pick(user, "1.0.0 · installed");
    expect(screen.queryByRole("button", { name: /^Switch to/ })).toBeNull();
  });

  it("blocks a version that needs a newer Safelight", async () => {
    withReleases([rel("2.1.0"), rel("2.0.0"), rel("1.0.0")], { version: "2.0.0", minAppVersion: "99.0.0" });
    mount(null);
    const user = userEvent.setup();
    await pick(user, "2.0.0");
    await screen.findByText("Needs Safelight 99.0.0 or newer");
    expect(screen.queryByRole("button", { name: "Switch to 2.0.0" })).toBeNull();
    expect(manifestAt).toHaveBeenCalledWith("acme/widget", "2.0.0");
  });

  it("blocks a release whose manifest disagrees with its tag", async () => {
    withReleases([rel("2.1.0"), rel("2.0.0"), rel("1.0.0")], { version: "1.9.0" });
    mount(null);
    const user = userEvent.setup();
    await pick(user, "2.0.0");
    await screen.findByText("This release's safelight.json says 1.9.0");
  });

  it("says a repo without releases installs from its branch", async () => {
    withReleases([]);
    mount(null);
    await screen.findByText("Installs from the main branch; this extension publishes no releases.");
    expect(screen.queryByRole("combobox", { name: "Version" })).toBeNull();
  });

  it("says why versions are unavailable", async () => {
    withReleases(
      new Error(
        "Error invoking remote method 'plugins:releases': Error: v1.3.0: safelight.json says 1.2.0",
      ),
    );
    mount(null);
    await screen.findByText("Versions unavailable: v1.3.0: safelight.json says 1.2.0");
  });

  it("shows the version an extension is kept at", () => {
    usePins.setState({ pins: { [ID]: "1.0.0" } });
    mount(null);
    screen.getByText("Kept at 1.0.0");
  });

  it("checks GitHub again on request", async () => {
    withReleases([rel("2.1.0"), rel("1.0.0")]);
    mount(null);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Refresh versions" }));
    expect(releasesBridge).toHaveBeenLastCalledWith("acme/widget", true);
  });

  // A first release is picked up by the same refresh.
  it("checks GitHub again for a repo that publishes from its branch", async () => {
    withReleases([]);
    mount(null);
    const user = userEvent.setup();
    await screen.findByText("Installs from the main branch; this extension publishes no releases.");
    await user.click(screen.getByRole("button", { name: "Refresh versions" }));
    expect(releasesBridge).toHaveBeenLastCalledWith("acme/widget", true);
  });
});

describe("ExtensionDetail Latest", () => {
  const installedAt = (version: string): DetailTarget => ({
    ...target,
    manifest: { ...target.manifest!, version },
  });

  it("switches an installed pre-release back to the latest full release", async () => {
    withReleases([rel("1.4.0-beta.1", "", true), rel("1.3.0"), rel("1.2.0")]);
    const { onInstall } = mount(null, installedAt("1.4.0-beta.1"));
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Switch to 1.3.0" }));
    expect(onInstall).toHaveBeenCalledWith("acme/widget", "1.3.0");
  });

  it("offers no switch when the latest full release is installed", async () => {
    withReleases([rel("1.3.0"), rel("1.2.0")]);
    mount(null, installedAt("1.3.0"));
    await screen.findByRole("combobox", { name: "Version" });
    expect(screen.queryByRole("button", { name: /^Switch to/ })).toBeNull();
  });

  it("leaves a pending update to the Update button", async () => {
    withReleases([rel("2.1.0"), rel("1.0.0")]);
    mount(record({}));
    await screen.findByRole("combobox", { name: "Version" });
    screen.getByRole("button", { name: "Update to 2.1.0" });
    expect(screen.queryByRole("button", { name: /^Switch to/ })).toBeNull();
  });
});

// An extension with no version this build can run has no way to install it.
describe("ExtensionDetail install blocks", () => {
  const notInstalled: DetailTarget = { ...target, installed: false, manifest: undefined, id: undefined };
  const installButton = () => screen.getByRole("button", { name: /^Install/ }) as HTMLButtonElement;
  const withRemote = (remote: RemoteManifest | null, atTag: RemoteManifest | null = null) => {
    withReleases([rel("2.1.0"), rel("1.0.0")], atTag);
    const remoteManifest = vi.fn(async () => remote);
    vi.stubGlobal("safelightNative", { plugins: { releases: releasesBridge, manifestAt, remoteManifest } });
    return remoteManifest;
  };

  it("has no Install when the registry's latest needs a newer Safelight", () => {
    mount(null, {
      ...notInstalled,
      search: {
        fullName: "acme/widget",
        description: null,
        stars: 0,
        updatedAt: "",
        versions: { latest: { version: "2.1.0", from: "release", minAppVersion: "99.0.0" } },
      },
    });
    expect(screen.queryByRole("button", { name: /^Install/ })).toBeNull();
    screen.getByText("Needs Safelight 99.0.0 or newer");
  });

  it("has no Install when the repo's latest needs a newer Safelight", async () => {
    const remoteManifest = withRemote({ version: "2.1.0", minAppVersion: "99.0.0" });
    mount(null, notInstalled);
    await screen.findByText("Needs Safelight 99.0.0 or newer");
    expect(screen.queryByRole("button", { name: /^Install/ })).toBeNull();
    expect(remoteManifest).toHaveBeenCalledWith("acme/widget");
  });

  it("shows only the versions that run here when the latest needs a newer Safelight", async () => {
    withRemote({ version: "2.1.0", minAppVersion: "99.0.0", compatible: "1.0.0" });
    mount(null, notInstalled);
    await screen.findByRole("combobox", { name: "Version" });
    expect(installButton().disabled).toBe(false);
    expect(installButton().textContent).toBe("Install (unverified)");
    expect(installButton().title).not.toMatch(/2\.1\.0|Safelight 99/);
    expect(screen.queryByText(/2\.1\.0/)).toBeNull();
    expect(screen.queryByText(/needs Safelight/i)).toBeNull();
  });

  it("hides an installed extension's releases this build can't run", async () => {
    withRemote({ version: "2.1.0", minAppVersion: "99.0.0", compatible: "1.0.0" });
    mount(null);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("combobox", { name: "Version" }));
    expect(screen.queryByText(/2\.1\.0/)).toBeNull();
    screen.getAllByText(/1\.0\.0/);
    expect(screen.queryByRole("button", { name: /^Switch to/ })).toBeNull();
  });

  it("has no Install when no version runs here", async () => {
    withRemote({ version: "2.1.0", minAppVersion: "99.0.0", compatible: null });
    mount(null, notInstalled);
    await screen.findByText("Needs Safelight 99.0.0 or newer");
    expect(screen.queryByRole("button", { name: /^Install/ })).toBeNull();
  });

  it("leaves Install on when this build runs the latest", async () => {
    withRemote({ version: "2.1.0", minAppVersion: "1.0.0" });
    mount(null, notInstalled);
    await screen.findByRole("combobox", { name: "Version" });
    expect(installButton().disabled).toBe(false);
    expect(screen.queryByText(/^Needs Safelight/)).toBeNull();
  });

  it("offers no switch to a latest release that needs a newer Safelight", async () => {
    withReleases([rel("1.4.0-beta.1", "", true), rel("1.3.0")], { version: "1.3.0", minAppVersion: "99.0.0" });
    mount(null, { ...target, manifest: { ...target.manifest!, version: "1.4.0-beta.1" } });
    await screen.findByText("Needs Safelight 99.0.0 or newer");
    expect(screen.queryByRole("button", { name: /^Switch to/ })).toBeNull();
  });
});

// What the store knows about an extension: its type badge and category chips,
// screenshots, the extensions it works with, and more from its author and its
// first category. Lists that offer an install follow "Only verified".
describe("ExtensionDetail store links", () => {
  const listing = (fullName: string, over: Partial<ExtensionSearchResult> = {}): ExtensionSearchResult => ({
    fullName,
    description: null,
    stars: 1,
    updatedAt: "2026-01-01T00:00:00Z",
    source: "registry",
    ...over,
  });
  const self = listing("acme/warp", {
    categories: ["detail", "tone"],
    type: "pipeline",
    screenshots: ["https://e.com/a.png"],
    worksWith: ["acme/gps", "other/map"],
  });
  const results = [
    self,
    listing("acme/gps", { categories: ["metadata"], stars: 5 }),
    listing("other/map", { categories: ["metadata"] }),
    listing("other/denoise", { categories: ["detail"], stars: 9 }),
    listing("acme/scopes", { categories: ["color"], stars: 2 }),
  ];
  const browseTarget: DetailTarget = {
    repo: "acme/warp",
    name: "warp",
    installed: false,
    enabled: false,
    locked: false,
    hasSettings: false,
    search: self,
  };
  const mountRelated = (over: Partial<RelatedLists> = {}, beside = false) => {
    const related: RelatedLists = {
      results,
      isInstalled: (r) => r.fullName === "acme/gps",
      onOpen: vi.fn(),
      onCategory: vi.fn(),
      onGroup: vi.fn(),
      onAuthor: vi.fn(),
      ...over,
    };
    render(
      <ExtensionDetail
        target={browseTarget}
        busy={null}
        onInstall={vi.fn()}
        onUpdate={vi.fn()}
        onUninstall={vi.fn()}
        onToggle={vi.fn()}
        onSettings={vi.fn()}
        related={related}
        beside={beside}
      />,
    );
    return related;
  };

  beforeEach(() => {
    useExtStoreUI.setState({ vocabulary: FALLBACK_VOCABULARY });
    useTrust.setState({
      list: { verified: ["acme/gps"], reviewed: {}, repos: [], owners: [], reason: {} },
      loadedAt: 1,
      flagged: [],
    });
  });

  afterEach(() => {
    useSettings.setState({ onlyVerifiedExtensions: false });
    useTrust.setState({ list: { verified: [], reviewed: {}, repos: [], owners: [], reason: {} }, loadedAt: 0, flagged: [] });
  });

  it("shows the type badge and category chips that open their category", async () => {
    const user = userEvent.setup();
    const related = mountRelated();
    screen.getByText("Processing");
    screen.getByRole("button", { name: "Detail and repair" });
    await user.click(screen.getByRole("button", { name: "Tone" }));
    expect(related.onCategory).toHaveBeenCalledWith("tone");
  });

  it("shows the screenshots", () => {
    mountRelated();
    screen.getByAltText("Screenshot 1");
  });

  it("lists companions, an installed one as Installed", () => {
    mountRelated();
    screen.getByText("Works with");
    screen.getByText("gps");
    screen.getByText("map");
    screen.getByText("Installed");
  });

  it("hides unverified companions under Only verified extensions", () => {
    useSettings.setState({ onlyVerifiedExtensions: true });
    mountRelated();
    screen.getByText("gps");
    expect(screen.queryByText("map")).toBeNull();
  });

  it("offers more from the author and the first category, without itself or one listed already", () => {
    mountRelated();
    screen.getByText("More from acme");
    screen.getByText("scopes");
    screen.getByText("More in Detail and repair");
    screen.getByText("denoise");
    expect(screen.getAllByText("warp")).toHaveLength(1);
    expect(screen.getAllByText("gps")).toHaveLength(1);
  });

  it("puts the author's work they don't have yet first, and opens all of it", async () => {
    const user = userEvent.setup();
    const more = ["one", "two", "three", "four"].map((n, i) => listing(`acme/${n}`, { stars: 50 - i }));
    const related = mountRelated({
      results: [...results, ...more],
      isInstalled: (r) => ["acme/one", "acme/gps"].includes(r.fullName),
    });
    const names = [...screen.getByText("More from acme").closest("section")!.querySelectorAll(".font-medium")];
    expect(names.map((n) => n.textContent)).toEqual(["two", "three", "four", "scopes"]);
    await user.click(screen.getByRole("button", { name: "See all 7" }));
    expect(related.onAuthor).toHaveBeenCalledWith("acme");
  });

  it("waits for the README before showing the screenshots, which its pictures replace", () => {
    vi.stubGlobal("safelightNative", { github: { repoMeta: vi.fn(() => new Promise(() => {})), readme: vi.fn() } });
    mountRelated();
    expect(screen.queryByAltText("Screenshot 1")).toBeNull();
    act(() =>
      useExtStoreUI.setState({
        meta: { "acme/warp": { status: "ready", data: { defaultBranch: "main" } as never } },
        readme: { "acme/warp": { status: "ready", data: "Only words." } },
      }),
    );
    screen.getByAltText("Screenshot 1");
  });

  it("shows its own icon on the full page before it is installed", () => {
    self.thumbnail = { url: "https://e.com/icon.webp", custom: true };
    try {
      useExtStoreUI.setState({
        meta: { "acme/warp": { status: "ready", data: { defaultBranch: "main", ogImageUrl: "https://e.com/card.png" } as never } },
      });
      mountRelated();
      expect(document.querySelector("img")?.getAttribute("src")).toBe("https://e.com/icon.webp");
    } finally {
      delete self.thumbnail;
    }
  });

  it("counts an author's work without an open page that isn't part of it", () => {
    mountRelated({ results: results.filter((r) => r !== self) });
    screen.getByRole("button", { name: "See all 2" });
  });

  it("has no picture over the description beside the list, and lets it bring its own", () => {
    useExtStoreUI.setState({
      meta: { "acme/warp": { status: "ready", data: { defaultBranch: "main", ownerAvatarUrl: "https://e.com/ann.png" } as never } },
      readme: { "acme/warp": { status: "ready", data: "# Warp for SafeLight\n\nBends things.\n\n![A clip](media/clip.webp)" } },
    });
    vi.stubGlobal("safelightNative", { github: { repoMeta: vi.fn(), readme: vi.fn() } });
    mountRelated({}, true);
    const above = [...document.querySelectorAll("img")].map((i) => i.getAttribute("alt"));
    expect(above[0]).toBe("A clip");
    expect(screen.queryByAltText("Screenshot 1")).toBeNull();
    screen.getByText("Bends things.");
    expect(screen.queryByText("Warp for SafeLight")).toBeNull();
  });

  it("keeps the badge and screenshots but no links without related lists", () => {
    render(
      <ExtensionDetail
        target={browseTarget}
        busy={null}
        onInstall={vi.fn()}
        onUpdate={vi.fn()}
        onUninstall={vi.fn()}
        onToggle={vi.fn()}
        onSettings={vi.fn()}
      />,
    );
    screen.getByText("Processing");
    screen.getByAltText("Screenshot 1");
    expect(screen.queryByRole("button", { name: "Tone" })).toBeNull();
    expect(screen.queryByText("Works with")).toBeNull();
  });

  it("resolves an installed extension's manifest screenshots against its repo", () => {
    render(
      <ExtensionDetail
        target={{
          ...target,
          manifest: { ...target.manifest!, screenshots: ["docs/shot.png"] },
        }}
        busy={null}
        onInstall={vi.fn()}
        onUpdate={vi.fn()}
        onUninstall={vi.fn()}
        onToggle={vi.fn()}
        onSettings={vi.fn()}
      />,
    );
    expect(screen.getByAltText("Screenshot 1").getAttribute("src")).toMatch(/acme\/widget.*docs\/shot\.png$/);
  });
});

describe("ExtensionDetail for a discontinued extension", () => {
  const discontinued = {
    message: "Use Framing / Border",
    replacement: { repo: "opg/safelight-mat-frame", name: "Framing / Border", installed: false },
  };
  const renderWith = (t: DetailTarget, onInstallReplacement = vi.fn(), onUninstall = vi.fn()) => {
    useExtStoreUI.setState({ updates: {} });
    render(
      <ExtensionDetail
        target={t}
        busy={null}
        onInstall={vi.fn()}
        onUpdate={vi.fn()}
        onUninstall={onUninstall}
        onToggle={vi.fn()}
        onSettings={vi.fn()}
        onInstallReplacement={onInstallReplacement}
      />,
    );
    return { onInstallReplacement, onUninstall };
  };

  it("offers the replacement and moves Uninstall into the bar", async () => {
    const { onInstallReplacement, onUninstall } = renderWith({ ...target, discontinued });
    const bar = screen.getByRole("note", { name: "Discontinued" });
    screen.getByText("Use Framing / Border");
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Install replacement" }));
    expect(onInstallReplacement).toHaveBeenCalledWith("opg/safelight-mat-frame");
    expect(screen.getAllByRole("button", { name: "Uninstall" })).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Uninstall" }));
    expect(onUninstall).toHaveBeenCalledWith(ID);
    expect(bar.textContent).toContain("Framing / Border");
  });

  it("has no Uninstall in the bar when the extension isn't installed", () => {
    renderWith({ ...target, installed: false, manifest: undefined, discontinued });
    screen.getByRole("note", { name: "Discontinued" });
    expect(screen.queryByRole("button", { name: "Uninstall" })).toBeNull();
  });

  it("says it is no longer maintained when the registry gives no message or replacement", () => {
    renderWith({ ...target, discontinued: { message: null, replacement: null } });
    const bar = screen.getByRole("note", { name: "Discontinued" });
    expect(bar.textContent).toContain("No longer maintained.");
    expect(screen.queryByRole("button", { name: "Install replacement" })).toBeNull();
  });
});
