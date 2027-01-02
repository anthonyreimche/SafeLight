// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Install-flow trust prompts. Native window.confirm suspends Electron's
// renderer and can desync window focus (keystrokes stop reaching inputs until
// refocus/restart — electron#31917), so the trust gates must run through the
// in-app confirmDialog. These tests drive the custom-repo import journey and
// pin that window.confirm is never invoked along the way. The seam is the
// Electron bridge (window.safelightNative and the privileged install bridge):
// the real loader runs, and reaching the privileged install is the "install
// proceeded" signal. The bundle activation
// that follows needs the app:// protocol and is out of jsdom's reach, so importing
// it fails at once here; each test ends with the installs it started.

import { afterEach, beforeEach, describe, expect, it, vi, type Mock, type MockInstance } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ConfirmDialogHost } from "@/ui/components/ConfirmDialog";
import { ExtensionManagerPanel } from "@/extensions/ExtensionManagerPanel";
import { StoreSearch } from "@/extensions/StoreSearch";
import { NO_FILTERS } from "@/extensions/store-filters";
import { useExtStoreUI } from "@/extensions/store-ui";
import { enablementPending, useDisabledExtensions, useRunningPlugins } from "@/extensions/loader";
import { FALLBACK_VOCABULARY } from "@/extensions/store-categories";
import { usePins } from "@/extensions/pins";
import { useTrust } from "@/extensions/trust";
import type {
  ExtensionManifest,
  ExtensionSearchResult,
  NativePluginsBridge,
  NativeUpdatesBridge,
  ProcessingStageContribution,
  TrustList,
} from "@/extensions/types";
import { registerProcessingStage, unregisterExtension } from "@/extensions/registry";
import { recordStageFailure, useStageFailures } from "@/rendering/render-bridge/stage-failures";
import { useCallbackFailures } from "./guard";
import { useStartFailures } from "./start-failures";
import { stageSignature } from "@/rendering/webgl/stage-injection";
import { useSettings } from "@/state/settings-store";
import { popEscapeHandler } from "@/ui/escape-stack";
import { usePreferencesStore } from "@/ui/preferences/preferences-store";
import { useCoreUpdate } from "@/update/update-checker";
import { resetSetupForTests } from "@/modules/welcome/setup/setup-store";
import { useCatalogStore } from "@/state/catalog-store";
import { catalogStorage, setCatalogStorage } from "@/catalog/storage";
import { defaultMaskAdjustments, type EditState, type Mask } from "@/catalog/types";
import { installMemoryStorage, photo, snapshot } from "@/catalog/stored-edit.fixtures";

const RISK_ACK_KEY = "sl_ext_risk_ack_v1";

vi.mock("./plugin-module", () => ({
  importPluginModule: async () => {
    throw new Error("There is no app:// here.");
  },
}));

let privilegedBridge: NativePluginsBridge | null = null;
let updatesBridge: NativeUpdatesBridge | null = null;
vi.mock("@/native/privileged", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/native/privileged")>()),
  privilegedPlugins: () => privilegedBridge,
  privilegedUpdates: () => updatesBridge,
}));

let installBridge: Mock;
let confirmSpy: MockInstance<Window["confirm"]>;

beforeEach(() => {
  localStorage.clear();
  useExtStoreUI.getState().goHome();
  useExtStoreUI.setState({ sort: "popular" });
  // Bridge present ⇒ the panel opens on Browse, where the custom-repo importer
  // lives. No trustList ⇒ nothing is verified, so the import takes the
  // unreviewed path under test.
  installBridge = vi.fn(async () => ({
    id: "acme.widget",
    name: "Widget",
    version: "1.0.0",
    main: "index.js",
  }));
  privilegedBridge = {
    install: installBridge,
    uninstall: async () => {},
    settleUpdate: async () => null,
  };
  vi.stubGlobal("safelightNative", {
    plugins: { list: async () => [] },
  });
  // Answering "yes" keeps the legacy native path observable rather than crashing
  // on jsdom's unimplemented confirm — the assertion is that it never runs.
  confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
});

afterEach(async () => {
  // Installs take turns, so one left running would hold up the next test's.
  await vi.waitFor(() => expect(enablementPending()).toBe(false));
  vi.unstubAllGlobals();
  confirmSpy.mockRestore();
});

const mountStore = () =>
  render(
    <>
      <StoreSearch />
      <ExtensionManagerPanel />
      <ConfirmDialogHost />
    </>,
  );

/** The store card or row an extension's name is shown on. */
const cardOf = (name: string) =>
  screen.getByText(name, { selector: "span, button" }).closest("div.border, div.rounded") as HTMLElement;

/** Updates in the filter column, and the count beside it. */
const updatesOption = () => screen.getByRole("radio", { name: "Updates" });
const updatesCount = () => updatesOption().closest("label")!.querySelector(".rounded-full")?.textContent ?? null;

/** The extension open beside the list. */
const openPanel = () => screen.findByRole("complementary");

const importRepo = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.type(
    screen.getByLabelText("Install extension from GitHub (owner/repo, branch, or URL)"),
    "acme/widget",
  );
  await user.click(screen.getByRole("button", { name: "Import" }));
};

describe("ExtensionManagerPanel install trust prompts", () => {
  it("runs both trust gates through the in-app dialogue, never window.confirm", async () => {
    const user = userEvent.setup();
    mountStore();
    await importRepo(user);

    const ack = await screen.findByRole("dialog");
    within(ack).getByText(/third-party software/);
    await user.click(within(ack).getByRole("button", { name: "I understand" }));

    const unreviewed = await screen.findByRole("dialog");
    within(unreviewed).getByText(/hasn't been reviewed/);
    await user.click(within(unreviewed).getByRole("button", { name: "Install anyway" }));

    await waitFor(() => expect(installBridge).toHaveBeenCalledWith("acme/widget"));
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(localStorage.getItem(RISK_ACK_KEY)).toBe("1");
  });

  it("cancelling the risk acknowledgment aborts the install", async () => {
    const user = userEvent.setup();
    mountStore();
    await importRepo(user);

    const ack = await screen.findByRole("dialog");
    await user.click(within(ack).getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(installBridge).not.toHaveBeenCalled();
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(localStorage.getItem(RISK_ACK_KEY)).toBeNull();
  });

  it("a recorded risk acknowledgment goes straight to the unreviewed prompt", async () => {
    localStorage.setItem(RISK_ACK_KEY, "1");
    const user = userEvent.setup();
    mountStore();
    await importRepo(user);

    const unreviewed = await screen.findByRole("dialog");
    within(unreviewed).getByText(/hasn't been reviewed/);
    await user.click(within(unreviewed).getByRole("button", { name: "Install anyway" }));

    await waitFor(() => expect(installBridge).toHaveBeenCalledWith("acme/widget"));
    expect(confirmSpy).not.toHaveBeenCalled();
  });
});

describe("ExtensionManagerPanel status footer", () => {
  it("shows a failed Browse install in a pinned status region outside the scroller", async () => {
    localStorage.setItem(RISK_ACK_KEY, "1");
    installBridge.mockRejectedValue(new Error("GitHub said no"));
    const user = userEvent.setup();
    mountStore();
    await importRepo(user);
    await user.click(
      await within(await screen.findByRole("dialog")).findByRole("button", { name: "Install anyway" }),
    );

    const status = await screen.findByRole("status");
    expect(status.textContent).toContain("GitHub said no");
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(status.className).toContain("text-danger");
    expect(status.closest(".overflow-y-auto")).toBeNull();
  });
});

// A window opened on an installed extension finds its page once the installed
// list has been read; Browse must not flash up in the meantime (#471).
describe("ExtensionManagerPanel opened on an installed extension", () => {
  it("waits for the installed list rather than showing Home first", async () => {
    let answer: (list: object[]) => void = () => {};
    vi.stubGlobal("safelightNative", {
      plugins: { list: () => new Promise((resolve) => (answer = resolve)) },
    });
    useExtStoreUI.setState({ pendingDetail: "acme.widget" });
    mountStore();
    expect(screen.queryByRole("button", { name: "Home" })).toBeNull();
    await act(async () =>
      answer([{ id: "acme.widget", name: "Widget", version: "1.0.0", main: "index.js" }]),
    );
    within(await openPanel()).getByRole("heading", { name: "Widget" });
  });
});

// The Updates tab must tell the user about a newer version this build can't run
// without offering a doomed Update button or a badge they cannot clear.
describe("ExtensionManagerPanel Updates tab", () => {
  const installed = {
    id: "acme.widget",
    name: "Widget",
    version: "1.0.0",
    main: "index.js",
    repository: "acme/widget",
  };

  beforeEach(() => {
    useExtStoreUI.setState({ updates: {} });
    vi.stubGlobal("safelightNative", {
      plugins: {
        list: async () => [installed],
        remoteManifest: async () => ({ version: "2.1.0", minAppVersion: "99.0.0" }),
      },
    });
  });

  // A release made for a newer Safelight doesn't exist on this build: older
  // builds must not learn of it, let alone offer it.
  it("shows no trace of an update this build can't run", async () => {
    const user = userEvent.setup();
    mountStore();
    await user.click(updatesOption());

    await screen.findByText(/All installed extensions are up to date/);
    expect(screen.queryByText(/2\.1\.0/)).toBeNull();
    expect(screen.queryByText(/newer Safelight|needs Safelight/i)).toBeNull();
    expect(screen.queryByRole("button", { name: "Update" })).toBeNull();
    expect(updatesCount()).toBeNull();
  });

  it("lists only the updates that run here", async () => {
    const runnable = { ...installed, id: "acme.gadget", name: "Gadget", repository: "acme/gadget" };
    vi.stubGlobal("safelightNative", {
      plugins: {
        list: async () => [installed, runnable],
        remoteManifest: async (repo: string) =>
          repo === "acme/gadget" ? { version: "1.1.0" } : { version: "2.1.0", minAppVersion: "99.0.0" },
      },
    });
    const user = userEvent.setup();
    mountStore();
    await user.click(updatesOption());

    await screen.findByText("1 update available", { selector: "div.uppercase" });
    screen.getByText("New version 1.1.0 available");
    expect(screen.queryByText(/2\.1\.0/)).toBeNull();
    expect(screen.queryByText(/newer Safelight|needs Safelight/i)).toBeNull();
    screen.getByRole("button", { name: "Update all (1)" });
  });
});

// "Only verified extensions" restricts the store to the allowlist: unverified
// results are hidden from the store (Home and the results alike), not merely
// refused at install. On a first launch the trust list can land after the search
// results, so the filter has to follow the trust store rather than read it once.
describe("ExtensionManagerPanel verified-only browse", () => {
  const result = (fullName: string): ExtensionSearchResult => ({
    fullName,
    description: null,
    stars: 1,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    source: "registry",
  });
  const results = [result("acme/reviewed-tool"), result("acme/random-tool")];
  const allowlist = (verified: string[]): TrustList => ({
    verified,
    reviewed: {},
    repos: [],
    owners: [],
    reason: {},
  });

  beforeEach(() => {
    useTrust.setState({
      list: allowlist(["acme/reviewed-tool"]),
      loadedAt: 1,
      flagged: [],
    });
    vi.stubGlobal("safelightNative", {
      plugins: {
        list: async () => [],
        search: async () => results,
      },
    });
  });

  afterEach(() => {
    useSettings.setState({ onlyVerifiedExtensions: false });
    useTrust.setState({ list: allowlist([]), loadedAt: 0, flagged: [] });
  });

  it("shows every result while the setting is off", async () => {
    mountStore();
    await screen.findAllByText("random-tool");
    screen.getAllByText("reviewed-tool");
    expect(screen.queryByText(/unverified extension/)).toBeNull();
  });

  it("hides unverified results from Home", async () => {
    useSettings.setState({ onlyVerifiedExtensions: true });
    mountStore();
    await screen.findAllByText("reviewed-tool");
    expect(screen.queryByText("random-tool")).toBeNull();
    screen.getByRole("heading", { name: "Featured" });
    screen.getByRole("heading", { name: "New" });
    screen.getByRole("heading", { name: "Most installed" });
    screen.getByText(/1 unverified extension hidden/);
  });

  it("hides unverified results from the search grid", async () => {
    useSettings.setState({ onlyVerifiedExtensions: true });
    const user = userEvent.setup();
    mountStore();
    await user.type(screen.getByLabelText("Search official extensions"), "tool");
    await screen.findByText("reviewed-tool");
    expect(screen.queryByText("random-tool")).toBeNull();
    screen.getByText(/1 unverified extension hidden/);
  });

  it("re-filters once the trust list lands after the results", async () => {
    useSettings.setState({ onlyVerifiedExtensions: true });
    useTrust.setState({ list: allowlist([]), loadedAt: 0, flagged: [] });
    let deliver!: (list: TrustList) => void;
    vi.stubGlobal("safelightNative", {
      plugins: {
        list: async () => [],
        search: async () => results,
        trustList: () =>
          new Promise<TrustList>((resolve) => {
            deliver = resolve;
          }),
      },
    });
    mountStore();
    await screen.findByText(/2 unverified extensions hidden/);
    expect(screen.queryByText("reviewed-tool")).toBeNull();

    deliver(allowlist(["acme/reviewed-tool"]));
    await screen.findAllByText("reviewed-tool");
    expect(screen.queryByText("random-tool")).toBeNull();
    screen.getByText(/1 unverified extension hidden/);
  });
});

// Starter kits are listed in the filter column, without those with nothing left
// to install, and open a kit page whose Install all goes
// through the same risk acknowledgement as any first install.
describe("ExtensionManagerPanel starter kits", () => {
  const listing = (fullName: string): ExtensionSearchResult => ({
    fullName,
    description: null,
    stars: 1,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    source: "registry",
  });
  const kitsJson = {
    schema: 1,
    kits: [
      {
        id: "film",
        name: "Film looks",
        description: "Film stock simulation.",
        icon: "film",
        extensions: [{ repo: "acme/reviewed-tool", name: "Reviewed Tool", summary: "Does film." }],
      },
      {
        id: "done",
        name: "Already done",
        description: "",
        icon: "style",
        extensions: [{ repo: "acme/installed-tool", name: "Installed Tool", summary: "" }],
      },
    ],
  };

  beforeEach(() => {
    resetSetupForTests();
    useExtStoreUI.setState({
      kit: null,
      kits: null,
      kitRuns: {},
      kitRunning: null,
      view: "list",
      selected: null,
    });
    useTrust.setState({
      list: { verified: ["acme/reviewed-tool", "acme/installed-tool"], reviewed: {}, repos: [], owners: [], reason: {} },
      loadedAt: 1,
      flagged: [],
    });
    localStorage.setItem("sl_ext_sources", JSON.stringify({ "acme.installed": "acme/installed-tool" }));
    vi.stubGlobal("safelightNative", {
      plugins: {
        list: async () => [{ id: "acme.installed", name: "Installed Tool", version: "1.0.0", main: "index.js" }],
        search: async () => [
          { ...listing("acme/reviewed-tool"), thumbnail: { url: "https://e.com/a.png", custom: true } },
          listing("acme/installed-tool"),
        ],
        kits: async () => kitsJson,
      },
    });
  });

  afterEach(() => useTrust.setState({ list: { verified: [], reviewed: {}, repos: [], owners: [], reason: {} }, loadedAt: 0, flagged: [] }));

  it("lists the kits in the filter column, without one that has nothing left to install", async () => {
    mountStore();
    await screen.findByRole("radio", { name: "Film looks" });
    await waitFor(() => expect(screen.queryByRole("radio", { name: "Already done" })).toBeNull());
  });

  it("opens a kit page whose Install all asks for the acknowledgement, then installs", async () => {
    const user = userEvent.setup();
    mountStore();
    await user.click(await screen.findByRole("radio", { name: "Film looks" }));
    screen.getByRole("heading", { name: "Film looks" });
    await user.click(screen.getByRole("button", { name: "Install all (1)" }));
    const ack = await screen.findByRole("dialog");
    await user.click(within(ack).getByRole("button", { name: "I understand" }));
    await waitFor(() => expect(installBridge).toHaveBeenCalledWith("acme/reviewed-tool"));
    expect(localStorage.getItem(RISK_ACK_KEY)).toBe("1");
  });

  it("holds installs while a kit run started before the window reopened continues", async () => {
    localStorage.setItem(RISK_ACK_KEY, "1");
    let finish!: (m: ExtensionManifest) => void;
    const install = vi.fn(
      () =>
        new Promise<ExtensionManifest>((resolve) => {
          finish = resolve;
        }),
    );
    const listed: ExtensionManifest[] = [{ id: "acme.installed", name: "Installed Tool", version: "1.0.0", main: "index.js" }];
    privilegedBridge = { install, uninstall: async () => {}, settleUpdate: async () => null };
    vi.stubGlobal("safelightNative", {
      plugins: {
        list: async () => [...listed],
        search: async () => [listing("acme/reviewed-tool"), listing("acme/installed-tool")],
        kits: async () => kitsJson,
      },
    });
    const user = userEvent.setup();
    const first = mountStore();
    await user.click(await screen.findByRole("radio", { name: "Film looks" }));
    await user.click(screen.getByRole("button", { name: "Install all (1)" }));
    await waitFor(() => expect(install).toHaveBeenCalled());
    first.unmount();

    mountStore();
    const running = await screen.findByRole("button", { name: "Installing…" });
    expect((running as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByRole("button", { name: "Home" }));
    const installs = await screen.findAllByRole("button", { name: "Install" });
    expect(installs.every((b) => (b as HTMLButtonElement).disabled)).toBe(true);

    // The run ends: the reopened window re-reads what's installed.
    listed.push({ id: "acme.reviewed", name: "Reviewed Tool", version: "1.0.0", main: "index.js" });
    localStorage.setItem(
      "sl_ext_sources",
      JSON.stringify({ "acme.installed": "acme/installed-tool", "acme.reviewed": "acme/reviewed-tool" }),
    );
    finish({ id: "acme.reviewed", name: "Reviewed Tool", version: "1.0.0", main: "index.js" });
    await waitFor(() => expect(useExtStoreUI.getState().kitRunning).toBeNull());
    // Home keeps what it showed, now as installed.
    await waitFor(() => screen.getByRole("switch", { name: "Enable reviewed-tool" }));
  });

  it("leaves the kit page when a category is picked in the column", async () => {
    const user = userEvent.setup();
    mountStore();
    await user.click(await screen.findByRole("radio", { name: "Film looks" }));
    await user.click(screen.getByRole("checkbox", { name: "Looks" }));
    expect(screen.queryByRole("heading", { name: "Film looks" })).toBeNull();
    screen.getByRole("button", { name: "Remove Looks" });
  });
});

describe("ExtensionManagerPanel kept versions and release notes", () => {
  const installed = {
    id: "acme.widget",
    name: "Widget",
    version: "1.0.0",
    main: "index.js",
    repository: "acme/widget",
  };
  let releases: Mock;

  beforeEach(() => {
    useExtStoreUI.setState({ updates: {}, releases: {} });
    usePins.setState({ pins: {} });
    releases = vi.fn(async () => [
      { version: "2.1.0", tag: "v2.1.0", prerelease: false, publishedAt: "", notes: "Faster grain.", htmlUrl: "" },
    ]);
    vi.stubGlobal("safelightNative", {
      plugins: {
        list: async () => [installed],
        remoteManifest: async () => ({ version: "2.1.0" }),
        releases,
      },
    });
  });

  afterEach(() => usePins.setState({ pins: {} }));

  it("lists a kept extension without counting it in the badge", async () => {
    usePins.setState({ pins: { "acme.widget": "1.0.0" } });
    const user = userEvent.setup();
    mountStore();
    await user.click(updatesOption());
    await screen.findByText("Kept at 1.0.0 · 2.1.0 is available");
    expect(updatesCount()).toBeNull();
  });

  it("counts an update that isn't kept", async () => {
    mountStore();
    await waitFor(() => expect(updatesCount()).toBe("1"));
  });

  it("shows the update's release notes on request", async () => {
    const user = userEvent.setup();
    mountStore();
    await user.click(updatesOption());
    await user.click(await screen.findByRole("button", { name: /What's new/ }));
    await screen.findByText("Faster grain.");
    expect(releases).toHaveBeenCalledWith("acme/widget", false);
  });

  it("updates to the version the check offered", async () => {
    const user = userEvent.setup();
    mountStore();
    await user.click(updatesOption());
    await user.click(await screen.findByRole("button", { name: "Update" }));
    await waitFor(() => expect(installBridge).toHaveBeenCalledWith("acme/widget", "2.1.0"));
  });
});

// The filter column lists the registry's categories, and a chosen one's groups
// under it; the results show its members.
describe("ExtensionManagerPanel categories", () => {
  const r = (fullName: string, over: Partial<ExtensionSearchResult> = {}): ExtensionSearchResult => ({
    fullName,
    description: null,
    stars: 1,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    source: "registry",
    ...over,
  });
  const catalog = [
    r("acme/warp", { categories: ["detail"], type: "pipeline" }),
    r("acme/denoise", { categories: ["detail"] }),
    r("acme/grade", { categories: ["color"] }),
    r("acme/mystery", { categories: [] }),
  ];
  let list: () => Promise<{ id: string; name: string; version: string; main: string; ai?: string }[]>;

  beforeEach(() => {
    useExtStoreUI.setState({
      vocabulary: FALLBACK_VOCABULARY,
      view: "list",
      selected: null,
    });
    list = async () => [];
    vi.stubGlobal("safelightNative", {
      plugins: {
        list: () => list(),
        search: async (q: string) => (q ? catalog.filter((x) => x.fullName.includes(q)) : catalog),
        vocabulary: async () => FALLBACK_VOCABULARY,
      },
    });
  });

  const pictured = (fullName: string, downloads: number): ExtensionSearchResult =>
    r(fullName, { categories: ["detail"], downloads, thumbnail: { url: `https://example.com/${fullName}.jpg`, custom: true } });
  const pictureOn = (name: string) => cardOf(name).querySelector(`img[src="https://example.com/acme/${name}.jpg"]`);

  it("shows an extension's picture on its card, on a category page and in a search", async () => {
    catalog.push(pictured("acme/pictured", 5));
    try {
      const user = userEvent.setup();
      mountStore();
      await openCategory(user, "Detail and repair");
      await screen.findByText("pictured");
      expect(pictureOn("pictured")).not.toBeNull();
      await user.type(screen.getByLabelText("Search official extensions"), "pictured");
      await vi.waitFor(() => expect(pictureOn("pictured")).not.toBeNull());
    } finally {
      catalog.pop();
    }
  });

  it("fetches a card's picture only as the card comes into view", async () => {
    catalog.push(pictured("acme/pictured", 5));
    try {
      const user = userEvent.setup();
      mountStore();
      await openCategory(user, "Detail and repair");
      await screen.findByText("pictured");
      expect(pictureOn("pictured")?.getAttribute("loading")).toBe("lazy");
      // Nothing may hold a loaded picture back: until it loads, the avatar behind it shows.
      expect((pictureOn("pictured") as HTMLElement).style.opacity).toBe("");
    } finally {
      catalog.pop();
    }
  });

  const openCategory = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
    await screen.findAllByText("warp");
    await user.click(screen.getByRole("checkbox", { name }));
  };

  it("lists the categories in the column, and Other while something has none", async () => {
    mountStore();
    await screen.findAllByText("warp");
    screen.getByRole("checkbox", { name: "Detail and repair" });
    screen.getByRole("checkbox", { name: "Other" });
  });

  it("shows a category's members only, with their number and a sort", async () => {
    const user = userEvent.setup();
    mountStore();
    await openCategory(user, "Detail and repair");
    screen.getByRole("heading", { name: "2 extensions" });
    screen.getByTitle("Sort");
    screen.getByText("warp");
    screen.getByText("denoise");
    expect(screen.queryByText("grade")).toBeNull();
  });

  it("adds a second category, and takes one off from the row over the results", async () => {
    const user = userEvent.setup();
    mountStore();
    await openCategory(user, "Detail and repair");
    await user.click(screen.getByRole("checkbox", { name: "Colour" }));
    screen.getByRole("heading", { name: "3 extensions" });
    await user.click(screen.getByRole("button", { name: "Remove Detail and repair" }));
    screen.getByText("grade");
    expect(screen.queryByText("warp")).toBeNull();
  });

  describe("with groups", () => {
    const vocabulary = {
      ...FALLBACK_VOCABULARY,
      groups: [
        { slug: "noise", label: "Noise", category: "detail" },
        { slug: "reshape", label: "Retouch and reshape", category: "detail" },
        { slug: "print", label: "Print", category: "export" },
      ],
    };

    beforeEach(() => {
      vi.stubGlobal("safelightNative", {
        plugins: {
          list: async () => [],
          search: async () => [
            r("acme/warp", { categories: ["detail"], groups: ["reshape"], downloads: 5 }),
            r("acme/denoise", { categories: ["detail"], groups: ["noise"], downloads: 900 }),
            r("acme/speckle", { categories: ["tone"], groups: ["noise"], downloads: 40 }),
          ],
          vocabulary: async () => vocabulary,
        },
      });
    });

    it("narrows a category to a group, whatever its extensions' own category", async () => {
      const user = userEvent.setup();
      mountStore();
      await screen.findAllByText("warp");
      await user.click(screen.getByRole("checkbox", { name: "Detail and repair" }));
      await user.click(screen.getByRole("checkbox", { name: "Noise" }));
      screen.getByText("denoise");
      screen.getByText("speckle");
      expect(screen.queryByText("warp")).toBeNull();
      await user.click(screen.getByRole("button", { name: "Remove Noise" }));
      screen.getByText("warp");
    });

    it("puts the most downloaded first under Popular", async () => {
      useExtStoreUI.setState({ sort: "popular" });
      mountStore();
      act(() => useExtStoreUI.getState().openCategory("all"));
      await screen.findByText("denoise");
      const names = screen.getAllByText(/^(warp|denoise|speckle)$/).map((b) => b.textContent);
      expect(names).toEqual(["denoise", "speckle", "warp"]);
    });
  });

  it("lists uncategorized extensions under Other", async () => {
    const user = userEvent.setup();
    mountStore();
    await openCategory(user, "Other");
    screen.getByText("mystery");
    expect(screen.queryByText("warp")).toBeNull();
  });

  it("says when a category has nothing yet", async () => {
    const user = userEvent.setup();
    mountStore();
    await openCategory(user, "Tone");
    await screen.findByText("No extensions match the filters.");
    await user.click(screen.getByRole("button", { name: "Clear the filters" }));
    screen.getByText("warp");
  });

  it("lists a category's installed extensions too, and says when Not installed leaves none", async () => {
    localStorage.setItem("sl_ext_sources", JSON.stringify({ "acme.grade": "acme/grade" }));
    list = async () => [{ id: "acme.grade", name: "Grade", version: "1.0.0", main: "index.js" }];
    const user = userEvent.setup();
    mountStore();
    await openCategory(user, "Colour");
    await screen.findByRole("button", { name: "Grade" });
    await user.click(screen.getByRole("radio", { name: "Not installed" }));
    await screen.findByText("No extensions match the filters.");
  });

  it("shows where an installed extension's model runs, from its own manifest", async () => {
    localStorage.setItem("sl_ext_sources", JSON.stringify({ "acme.grade": "acme/grade" }));
    list = async () => [{ id: "acme.grade", name: "Grade", version: "1.0.0", main: "index.js", ai: "local" }];
    const user = userEvent.setup();
    mountStore();
    await openCategory(user, "Colour");
    await screen.findByText("Grade");
    screen.getByText("Local AI");
  });

  it("searches within the open category, and everywhere on request", async () => {
    const user = userEvent.setup();
    mountStore();
    await openCategory(user, "Detail and repair");
    await user.type(screen.getByLabelText("Search official extensions"), "grade");
    await screen.findByText("No extensions match “grade” with these filters.");
    await user.click(screen.getByRole("button", { name: "Search everything" }));
    await screen.findByText("grade");
  });

  it("falls back to the home page when the open category is no longer in the vocabulary", async () => {
    useExtStoreUI.getState().openCategory("retired");
    mountStore();
    await screen.findAllByText("warp");
    await waitFor(() => expect(useExtStoreUI.getState().home).toBe(true));
    screen.getByRole("heading", { name: "Most installed" });
  });

  it("keeps the Other row while a search on Other matches nothing uncategorized", async () => {
    const user = userEvent.setup();
    mountStore();
    await openCategory(user, "Other");
    await user.type(screen.getByLabelText("Search official extensions"), "warp");
    await screen.findByText("No extensions match “warp” with these filters.");
    screen.getByRole("checkbox", { name: "Other" });
  });
});

// A Browse search finds installed extensions too, with their controls in place
// of the Install button; the unsearched home page still offers only new ones.
describe("ExtensionManagerPanel search includes installed", () => {
  const r = (fullName: string, over: Partial<ExtensionSearchResult> = {}): ExtensionSearchResult => ({
    fullName,
    description: null,
    stars: 1,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    source: "registry",
    ...over,
  });
  const catalog = [
    r("acme/warp", { categories: ["detail"] }),
    r("acme/grade", { categories: ["color"] }),
    r("other/unverified-installed", { categories: ["color"] }),
  ];

  beforeEach(() => {
    useExtStoreUI.setState({
      vocabulary: FALLBACK_VOCABULARY,
      view: "list",
      selected: null,
      kit: null,
      kits: null,
    });
    localStorage.setItem(
      "sl_ext_sources",
      JSON.stringify({ "acme.grade": "acme/grade", "other.uv": "other/unverified-installed" }),
    );
    vi.stubGlobal("safelightNative", {
      plugins: {
        list: async () => [
          { id: "acme.grade", name: "Grade", version: "1.0.0", main: "index.js" },
          { id: "other.uv", name: "UV", version: "1.0.0", main: "index.js" },
        ],
        search: async (q: string) => (q ? catalog.filter((x) => x.fullName.includes(q)) : catalog),
        vocabulary: async () => FALLBACK_VOCABULARY,
      },
    });
  });

  const cardOf = (name: string) => screen.getByText(name).closest("div.border") as HTMLElement;

  it("shows installed matches beside new ones, with their controls", async () => {
    const user = userEvent.setup();
    mountStore();
    await screen.findAllByText("warp");
    await user.type(screen.getByLabelText("Search official extensions"), "acme");
    await waitFor(() => within(cardOf("Grade")).getByRole("switch", { name: "Enable Grade" }));
    expect(within(cardOf("Grade")).queryByRole("button", { name: "Install" })).toBeNull();
    within(cardOf("warp")).getByRole("button", { name: "Install" });
  });

  it("keeps installed extensions off the unsearched home page", async () => {
    mountStore();
    await screen.findAllByText("warp");
    expect(screen.queryByText("Grade")).toBeNull();
  });

  it("finds an installed extension when it's the only match", async () => {
    const user = userEvent.setup();
    mountStore();
    await screen.findAllByText("warp");
    await user.type(screen.getByLabelText("Search official extensions"), "grade");
    await screen.findByText("Grade");
    within(cardOf("Grade")).getByRole("switch", { name: "Enable Grade" });
  });

  it("shows an installed unverified match while Only verified is on", async () => {
    useSettings.setState({ onlyVerifiedExtensions: true });
    try {
      const user = userEvent.setup();
      mountStore();
      await user.type(screen.getByLabelText("Search official extensions"), "other");
      await screen.findByText("UV");
      within(cardOf("UV")).getByRole("switch", { name: "Enable UV" });
    } finally {
      useSettings.setState({ onlyVerifiedExtensions: false });
    }
  });
});

// The main process ranks a search (store-search.cjs): Browse keeps its order
// by default, and installed extensions it matched show even when their own
// name and description don't contain the words typed.
describe("ExtensionManagerPanel search ranking", () => {
  const r = (fullName: string, over: Partial<ExtensionSearchResult> = {}): ExtensionSearchResult => ({
    fullName,
    description: null,
    stars: 1,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    source: "registry",
    ...over,
  });
  const catalog = [
    r("acme/popular", { stars: 90 }),
    r("acme/skin-brush", { stars: 2 }),
    r("acme/grade", { stars: 5 }),
  ];
  const ranked = [catalog[1], catalog[2], catalog[0]];

  beforeEach(() => {
    useExtStoreUI.setState({
      vocabulary: FALLBACK_VOCABULARY,
      view: "list",
      selected: null,
      kit: null,
      kits: null,
      sort: "popular",
      searchSort: "best",
    });
    localStorage.setItem("sl_ext_sources", JSON.stringify({ "acme.grade": "acme/grade" }));
    vi.stubGlobal("safelightNative", {
      plugins: {
        list: async () => [{ id: "acme.grade", name: "Grade", version: "1.0.0", main: "index.js" }],
        search: async (q: string) => (q ? ranked : catalog),
        vocabulary: async () => FALLBACK_VOCABULARY,
      },
    });
  });

  const shownOrder = () =>
    screen.getAllByText(/^(popular|skin-brush|Grade)$/).map((e) => e.textContent);

  it("lists a search's results best match first, installed ones included", async () => {
    const user = userEvent.setup();
    mountStore();
    await screen.findAllByText("popular");
    await user.type(screen.getByLabelText("Search official extensions"), "fix skin tone");
    await waitFor(() => expect(shownOrder()).toEqual(["skin-brush", "Grade", "popular"]));
    expect(screen.getByTitle("Sort").textContent).toContain("Best match");
  });

  it("keeps the browse sort apart from the search sort", async () => {
    useExtStoreUI.getState().setFilters({ ...NO_FILTERS, show: "installed" });
    mountStore();
    await screen.findByText("Grade");
    expect(screen.getByTitle("Sort").textContent).toContain("Popular");
  });
});

// The detail page's chips, Works with and More shelves draw on the whole
// catalogue, not on whatever the Browse search last matched.
describe("ExtensionManagerPanel detail page store sections", () => {
  const r = (fullName: string, over: Partial<ExtensionSearchResult> = {}): ExtensionSearchResult => ({
    fullName,
    description: null,
    stars: 1,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    source: "registry",
    ...over,
  });
  const catalog = [
    r("acme/warp", { categories: ["detail"], type: "pipeline", worksWith: ["other/map"] }),
    r("acme/denoise", { categories: ["detail"], stars: 3 }),
    r("other/map", { categories: ["metadata"], downloads: 1200 }),
    r("other/fix", { categories: ["detail"], stars: 2, downloads: 40 }),
    r("other/retired", { downloads: 7, deprecated: { replacedBy: null, message: null } }),
  ];
  let list: () => Promise<{ id: string; name: string; version: string; main: string }[]>;

  beforeEach(() => {
    useExtStoreUI.setState({
      vocabulary: FALLBACK_VOCABULARY,
      view: "list",
      selected: null,
      kit: null,
      kits: null,
    });
    list = async () => [];
    vi.stubGlobal("safelightNative", {
      plugins: {
        list: () => list(),
        search: async (q: string) => (q ? catalog.filter((x) => x.fullName.includes(q)) : catalog),
        vocabulary: async () => FALLBACK_VOCABULARY,
      },
    });
  });

  const installWarp = () => {
    localStorage.setItem("sl_ext_sources", JSON.stringify({ "acme.warp": "acme/warp" }));
    list = async () => [{ id: "acme.warp", name: "Warp", version: "1.0.0", main: "index.js" }];
  };

  it("lists Works with and More shelves from the catalogue after a search narrowed Browse", async () => {
    const user = userEvent.setup();
    mountStore();
    await screen.findAllByText("denoise");
    await user.type(screen.getByLabelText("Search official extensions"), "warp");
    await waitFor(() => expect(screen.queryByText("denoise")).toBeNull());
    await user.click(screen.getByText("warp"));
    const panel = within(await openPanel());
    panel.getByText("Works with");
    panel.getByText("map");
    panel.getByText("More in Detail and repair");
    panel.getByText("fix");
    panel.getByText("denoise");
    // All of acme's others are listed already, by what they do.
    expect(panel.queryByText("More from acme")).toBeNull();
  });

  it("opens a Works with card at the top of its own page", async () => {
    const user = userEvent.setup();
    mountStore();
    await user.click((await screen.findAllByText("warp"))[0]);
    const first = within(await openPanel()).getByText("Works with").closest(".overflow-y-auto") as HTMLElement;
    first.scrollTop = 200;
    await user.click(within(await openPanel()).getByText("map"));
    const next = within(await openPanel()).getByText("More from other").closest(".overflow-y-auto") as HTMLElement;
    expect(next.scrollTop).toBe(0);
  });

  it("re-reads the catalogue when ↻ is pressed with a search set", async () => {
    let served = catalog;
    vi.stubGlobal("safelightNative", {
      plugins: {
        list: () => list(),
        search: async (q: string) => (q ? served.filter((x) => x.fullName.includes(q)) : served),
        vocabulary: async () => FALLBACK_VOCABULARY,
      },
    });
    const user = userEvent.setup();
    mountStore();
    await screen.findAllByText("denoise");
    await user.type(screen.getByLabelText("Search official extensions"), "warp");
    await waitFor(() => expect(screen.queryByText("denoise")).toBeNull());
    served = [...catalog, r("acme/fresh", { categories: ["tone"] })];
    await user.click(screen.getByTitle("Reload the extension list and search results"));
    await user.click(screen.getByText("warp"));
    await screen.findByText("fresh");
  });

  it("keeps an installed extension's badge and chips when Browse holds a search that misses it", async () => {
    installWarp();
    const user = userEvent.setup();
    mountStore();
    await screen.findAllByText("denoise");
    await user.type(screen.getByLabelText("Search official extensions"), "map");
    await waitFor(() => expect(screen.queryByText("denoise")).toBeNull());
    act(() => useExtStoreUI.getState().openDetail("acme/warp"));
    await openPanel();
    const panel = within(await openPanel());
    panel.getByText("Processing");
    panel.getByRole("button", { name: "Detail and repair" });
    panel.getByText("Works with");
  });

  it("opens a chip's category in the list", async () => {
    installWarp();
    const user = userEvent.setup();
    mountStore();
    await screen.findAllByText("denoise");
    act(() => useExtStoreUI.getState().openDetail("acme/warp"));
    await openPanel();
    await user.click(within(await openPanel()).getByRole("button", { name: "Detail and repair" }));
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(screen.getByRole("button", { name: "Home" }).getAttribute("aria-current")).toBeNull();
    expect(screen.getByRole<HTMLInputElement>("checkbox", { name: "Detail and repair" }).checked).toBe(true);
    screen.getByText("denoise");
  });

  it("lists everything by a developer from their name", async () => {
    const user = userEvent.setup();
    mountStore();
    await user.click((await screen.findAllByText("fix"))[0]);
    await user.click(within(await openPanel()).getByRole("button", { name: "See all 2" }));
    screen.getByRole("button", { name: "Remove By other" });
    screen.getByText("2 extensions, installed 1,240 times");
    screen.getByRole("heading", { name: "2 extensions" });
    screen.getByText("map");
    expect(screen.queryByText("warp")).toBeNull();
  });

  it("steps through the list an extension was opened from, which keeps its place", async () => {
    const user = userEvent.setup();
    mountStore();
    await screen.findAllByText("denoise");
    await user.click(screen.getByRole("checkbox", { name: "Detail and repair" }));
    useExtStoreUI.setState({ sort: "name" });
    const list = (await screen.findByText("denoise")).closest(".overflow-y-auto") as HTMLElement;
    list.scrollTop = 150;
    await user.click(screen.getByText("denoise"));
    expect((await openPanel()).getAttribute("aria-label")).toBe("denoise");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Previous" }).disabled).toBe(true);
    await user.keyboard("{ArrowRight}");
    expect((await openPanel()).getAttribute("aria-label")).toBe("fix");
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect((await openPanel()).getAttribute("aria-label")).toBe("warp");
    expect(list.isConnected && list.scrollTop).toBe(150);
  });

  it("makes way for the results of a search typed over a full page", async () => {
    const user = userEvent.setup();
    mountStore();
    await screen.findAllByText("denoise");
    await user.click(screen.getByRole("checkbox", { name: "Detail and repair" }));
    await user.click(await screen.findByText("denoise"));
    await user.click(screen.getByRole("button", { name: "Full page" }));
    const search = screen.getByRole<HTMLInputElement>("textbox", { name: "Search official extensions" });
    await user.click(search);
    await user.keyboard("denoise");
    expect(search.value).toBe("denoise");
    expect(screen.queryByRole("complementary")).toBeNull();
    await screen.findByText("denoise");
  });

  it("fills the window on request, and closes before the window does", async () => {
    const user = userEvent.setup();
    mountStore();
    await user.click((await screen.findAllByText("warp"))[0]);
    await user.click(screen.getByRole("button", { name: "Full page" }));
    expect(useExtStoreUI.getState().fullPage).toBe(true);
    await user.click(screen.getByRole("button", { name: "Beside the list" }));
    act(() => void popEscapeHandler());
    expect(screen.queryByRole("complementary")).toBeNull();
  });
});

// Extensions ▸ Dev stays in core, beside the store, and shows while the
// Developer Tools extension is installed and on.
describe("ExtensionManagerPanel Dev tab", () => {
  afterEach(() => {
    useRunningPlugins.setState({ ids: [] });
    useDisabledExtensions.setState({ ids: [] });
  });

  it("shows while Developer Tools is running", () => {
    useRunningPlugins.setState({ ids: ["safelight.devtools"] });
    mountStore();
    screen.getByRole("button", { name: "Dev" });
  });

  it("is hidden while Developer Tools isn't running", () => {
    useDisabledExtensions.setState({ ids: [] });
    useRunningPlugins.setState({ ids: ["acme.widget"] });
    mountStore();
    expect(screen.queryByRole("button", { name: "Dev" })).toBeNull();
  });
});

// A stage the renderer quarantined (its GLSL wouldn't build) is named on its
// extension's row, with the first line of the log, until it is registered again.
describe("ExtensionManagerPanel stage failures", () => {
  const installed = {
    id: "acme.widget",
    name: "Widget",
    version: "1.0.0",
    main: "index.js",
    repository: "acme/widget",
  };
  const STAGE: ProcessingStageContribution = {
    id: "acme.widget.film",
    name: "Film",
    phase: "effects",
    glsl: "c = c *;",
    uniforms: [],
  };

  beforeEach(() => {
    vi.stubGlobal("safelightNative", { plugins: { list: async () => [installed] } });
    registerProcessingStage(installed.id, STAGE);
    recordStageFailure({
      stageId: STAGE.id,
      signature: stageSignature(STAGE),
      log: "Shader compile failed: ERROR: 0:823: ';' : syntax error\nERROR: 1 compilation errors.",
    });
  });

  afterEach(() => {
    unregisterExtension(installed.id);
    useStageFailures.setState({}, true);
  });

  it("names the stage that failed to compile on its extension's row", async () => {
    const user = userEvent.setup();
    mountStore();
    await user.click(screen.getByRole("radio", { name: "Installed" }));

    const note = await screen.findByText(/acme\.widget\.film/);
    expect(note.textContent).toContain("failed to compile");
    expect(note.textContent).toContain("syntax error");
    expect(note.textContent).not.toContain("compilation errors");
  });

  it("drops the note once the stage is registered again changed", async () => {
    registerProcessingStage(installed.id, { ...STAGE, glsl: "c *= 0.5;" });
    const user = userEvent.setup();
    mountStore();
    await user.click(screen.getByRole("radio", { name: "Installed" }));

    await screen.findByText("Widget", { exact: false });
    expect(screen.queryByText(/acme\.widget\.film/)).toBeNull();
  });
});

// A grid filter or sort that kept throwing is switched off and named on its
// extension's row; unloading the extension forgets it.
describe("ExtensionManagerPanel callback failures", () => {
  const installed = {
    id: "acme.search",
    name: "Search",
    version: "1.0.0",
    main: "index.js",
    repository: "acme/search",
  };

  beforeEach(() => {
    vi.stubGlobal("safelightNative", { plugins: { list: async () => [installed] } });
    useCallbackFailures.setState({ [installed.id]: { kind: "grid filter", error: "photo.exif is undefined" } }, true);
  });

  afterEach(() => {
    useCallbackFailures.setState({}, true);
  });

  it("names the callback that was switched off on its extension's row", async () => {
    const user = userEvent.setup();
    mountStore();
    await user.click(screen.getByRole("radio", { name: "Installed" }));

    const note = await screen.findByText(/grid filter/);
    expect(note.textContent).toContain("photo.exif is undefined");
  });

  it("forgets the failure once the extension is unloaded", () => {
    unregisterExtension(installed.id);
    expect(useCallbackFailures.getState()[installed.id]).toBeUndefined();
  });
});

describe("ExtensionManagerPanel search focus", () => {
  it("opens with the Browse search focused, so typing searches at once", () => {
    mountStore();
    expect(document.activeElement).toBe(screen.getByLabelText("Search official extensions"));
  });
});

// #308: there is one list. Show narrows it to what's installed or to what
// isn't; installed cards update, switch on and off,
// open their settings and versions, and uninstall in place.
describe("ExtensionManagerPanel Browse filters", () => {
  const manifest = (id: string, name: string, repository: string): ExtensionManifest => ({
    id,
    name,
    version: "1.0.0",
    main: "index.js",
    repository,
  });
  const r = (fullName: string, categories: string[]): ExtensionSearchResult => ({
    fullName,
    description: null,
    stars: 1,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    source: "registry",
    categories,
  });
  const catalog = [
    r("acme/zones", ["tone"]),
    r("acme/aperture", ["theme"]),
    r("acme/grain", ["look"]),
    r("acme/fresh", ["tone"]),
  ];

  beforeEach(() => {
    useExtStoreUI.setState({
      updates: {},
      sort: "name",
      vocabulary: FALLBACK_VOCABULARY,
      view: "list",
      selected: null,
      kit: null,
      kits: null,
    });
    usePins.setState({ pins: {} });
    vi.stubGlobal("safelightNative", {
      plugins: {
        list: async () => [
          manifest("acme.zones", "Zones", "acme/zones"),
          manifest("acme.aperture", "aperture", "acme/aperture"),
          manifest("acme.grain", "Grain", "acme/grain"),
        ],
        search: async (q: string) => (q ? catalog.filter((x) => x.fullName.includes(q)) : catalog),
        vocabulary: async () => FALLBACK_VOCABULARY,
        remoteManifest: async (repo: string) => ({ version: repo === "acme/zones" ? "2.0.0" : "1.0.0" }),
      },
    });
  });

  const cardNames = () =>
    screen
      .getAllByTitle(/ \d+\.\d+\.\d+(-\S+)?$/)
      .map((b) => b.textContent);

  it("opens on Home, with nothing chosen", async () => {
    mountStore();
    await screen.findAllByText("fresh");
    expect(screen.getByRole("button", { name: "Home" }).getAttribute("aria-current")).toBe("page");
    expect(screen.queryByRole("heading", { name: /extensions$/ })).toBeNull();
  });

  it("lists what's installed, the built-ins too, with updates first", async () => {
    const user = userEvent.setup();
    mountStore();
    await user.click(screen.getByRole("radio", { name: "Installed" }));
    await waitFor(() => within(cardOf("Zones")).getByRole("button", { name: "Update" }));
    expect(cardNames()).toEqual(["Zones", "aperture", "Grain", "Safelight Core"]);
    expect(screen.queryByText("fresh")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Safelight Core" }));
    await user.click(screen.getByRole("button", { name: "Full page" }));
    const icon = (await openPanel()).querySelector('img[src*="safelight-icon"]');
    expect(icon?.parentElement?.className).toContain("aspect-[2/1]");
  });

  it("lists what's installed while the registry can't be read", async () => {
    vi.stubGlobal("safelightNative", {
      plugins: { list: async () => [manifest("acme.grain", "Grain", "acme/grain")], search: () => new Promise(() => {}) },
    });
    const user = userEvent.setup();
    mountStore();
    await user.click(screen.getByRole("radio", { name: "Installed" }));
    await screen.findByRole("button", { name: "Grain" });
    screen.getByRole("button", { name: "Safelight Core" });
  });

  it("narrows the installed list with the search box", async () => {
    const user = userEvent.setup();
    mountStore();
    await user.click(screen.getByRole("radio", { name: "Installed" }));
    await user.type(screen.getByLabelText("Search official extensions"), "gra");
    await waitFor(() => expect(cardNames()).toEqual(["Grain"]));
  });

  it("shows only what isn't installed under Not installed, even for a search", async () => {
    const user = userEvent.setup();
    mountStore();
    await user.click(screen.getByRole("radio", { name: "Not installed" }));
    await user.type(screen.getByLabelText("Search official extensions"), "acme");
    await screen.findByText("fresh");
    expect(screen.queryByRole("button", { name: "Grain" })).toBeNull();
  });

  it("puts installed and new extensions in one category page, updates first", async () => {
    mountStore();
    act(() => useExtStoreUI.getState().openCategory("tone"));
    await waitFor(() => within(cardOf("Zones")).getByRole("button", { name: "Update" }));
    await screen.findByText("fresh");
    const cards = screen.getAllByRole("button", { name: /^(Zones|fresh)/ }).map((b) => b.textContent);
    expect(cards[0]).toMatch(/^Zones/);
  });

  it("doesn't offer an installed extension whose origin was never recorded", async () => {
    localStorage.removeItem("sl_ext_sources");
    const user = userEvent.setup();
    mountStore();
    await user.click(screen.getByRole("radio", { name: "Not installed" }));
    await screen.findByText("fresh");
    expect(screen.queryByRole("button", { name: "Grain" })).toBeNull();
    expect(screen.queryByText("grain")).toBeNull();
  });

  it("names the updates waiting on one line of Home, and opens them", async () => {
    const many = ["one", "two", "three", "four"].map((n) => manifest(`acme.${n}`, n, `acme/${n}`));
    vi.stubGlobal("safelightNative", {
      plugins: {
        list: async () => many,
        search: async () => many.map((m) => r(m.repository!, ["tone"])),
        vocabulary: async () => FALLBACK_VOCABULARY,
        remoteManifest: async () => ({ version: "2.0.0" }),
      },
    });
    const user = userEvent.setup();
    mountStore();
    await screen.findByText("4 updates: one, two, three and four");
    await user.click(screen.getByRole("button", { name: "See all 4" }));
    screen.getByText("4 updates available");
  });

  it("updates from that line when there is only one", async () => {
    const user = userEvent.setup();
    mountStore();
    await screen.findByText("1 update: Zones");
    await user.click(screen.getByRole("button", { name: "Update" }));
    await waitFor(() => expect(installBridge).toHaveBeenCalledWith("acme/zones", "2.0.0"));
  });

  it("updates, switches off and uninstalls from the card", async () => {
    const user = userEvent.setup();
    mountStore();
    await user.click(screen.getByRole("radio", { name: "Installed" }));
    await user.click(await within(cardOf("Zones")).findByRole("button", { name: "Update" }));
    await waitFor(() => expect(installBridge).toHaveBeenCalledWith("acme/zones", "2.0.0"));

    within(cardOf("Grain")).getByRole("switch", { name: "Enable Grain" });
    await user.click(within(cardOf("Grain")).getByRole("button", { name: "Grain options" }));
    await user.click(screen.getByRole("menuitem", { name: "Uninstall" }));
    const ask = await screen.findByRole("dialog", { name: "Uninstall Grain" });
    await user.click(within(ask).getByRole("button", { name: "Cancel" }));
  });

  it("manages an installed extension from its page", async () => {
    const user = userEvent.setup();
    mountStore();
    await user.click(screen.getByRole("radio", { name: "Installed" }));
    await user.click(await screen.findByRole("button", { name: "Grain" }));
    const panel = within(await openPanel());
    panel.getByRole("button", { name: "Disable" });
    await user.click(panel.getByRole("button", { name: "Uninstall" }));
    const ask = await screen.findByRole("dialog", { name: "Uninstall Grain" });
    await user.click(within(ask).getByRole("button", { name: "Cancel" }));
  });

  it("opens the extension's page to change its version", async () => {
    const user = userEvent.setup();
    mountStore();
    await user.click(screen.getByRole("radio", { name: "Installed" }));
    await user.click(await within(cardOf("Grain")).findByRole("button", { name: "Grain options" }));
    await user.click(screen.getByRole("menuitem", { name: "Change version…" }));
    expect(useExtStoreUI.getState().selected).toBe("acme/grain");
  });

  it("turns an extension off and on from its own page", async () => {
    const user = userEvent.setup();
    mountStore();
    await user.click(screen.getByRole("radio", { name: "Installed" }));
    await user.click(await screen.findByRole("button", { name: "Grain" }));
    await user.click(await screen.findByRole("button", { name: "Disable" }));
    await user.click(await screen.findByRole("button", { name: "Enable" }));
    await screen.findByRole("button", { name: "Disable" });
  });

  it("opens the same menu on a right-click", async () => {
    const user = userEvent.setup();
    mountStore();
    await user.click(screen.getByRole("radio", { name: "Installed" }));
    await user.pointer({ keys: "[MouseRight]", target: await screen.findByRole("button", { name: "Grain" }) });
    screen.getByRole("menuitem", { name: "Uninstall" });
  });
});

// The browser build has no store, but its built-ins are still managed under Browse.
// Safelight's own entry updates, goes back and opens its settings like the
// extensions around it.
describe("ExtensionManagerPanel Safelight's own entry", () => {
  const REPO = "anthonyreimche/SafeLight";
  const NEWER = "99.0.0";
  // The first release that opens today's catalogues is 3.2.5.
  const OLDER = "3.2.12";
  const TOO_OLD = "3.1.0";
  const ghRelease = (version: string) => ({
    tag_name: `v${version}`,
    html_url: `https://github.com/${REPO}/releases/tag/v${version}`,
    body: `Notes for ${version}`,
    draft: false,
    prerelease: false,
    assets: [{ name: `Safelight.Setup.${version}.exe` }],
  });
  const storeRelease = (version: string) => ({
    version,
    tag: `v${version}`,
    prerelease: false,
    publishedAt: "",
    notes: `Notes for ${version}`,
    htmlUrl: "",
  });
  const waiting = {
    update: {
      version: NEWER,
      tag: `v${NEWER}`,
      releasesUrl: ghRelease(NEWER).html_url,
      assetNames: [`Safelight.Setup.${NEWER}.exe`],
    },
    skipped: null,
  };

  let install: Mock;
  let versions: string[];
  beforeEach(() => {
    install = vi.fn(async () => {});
    updatesBridge = { install, support: async () => "install" };
    versions = [__APP_VERSION__, OLDER, TOO_OLD];
    useCoreUpdate.setState({ update: null, skipped: null });
    useExtStoreUI.setState({ updates: {}, releases: {}, meta: {}, readme: {} });
    usePreferencesStore.setState({ open: false, target: undefined });
    vi.stubGlobal("safelightNative", {
      plugins: {
        list: async () => [],
        search: async () => [],
        releases: async () => versions.map(storeRelease),
      },
      releases: { fetch: async () => versions.map(ghRelease) },
    });
    vi.stubGlobal("open", vi.fn());
  });
  afterEach(() => {
    updatesBridge = null;
    useCoreUpdate.setState({ update: null, skipped: null });
  });

  const mountInstalled = async () => {
    const user = userEvent.setup();
    mountStore();
    await user.click(screen.getByRole("radio", { name: "Installed" }));
    await screen.findByText("Safelight Core");
    return user;
  };
  const openVersions = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole("button", { name: "Safelight Core options" }));
    await user.click(screen.getByRole("menuitem", { name: "Change version…" }));
    return screen.findByRole("combobox", { name: "Version" });
  };

  it("names the running version, and has no Update while it is the latest", async () => {
    await mountInstalled();
    expect(screen.getByRole("button", { name: "Safelight Core" }).getAttribute("title")).toBe(
      `Safelight Core ${__APP_VERSION__}`,
    );
    expect(screen.queryByRole("button", { name: "Update" })).toBeNull();
  });

  it("opens its update settings from the card's menu", async () => {
    const user = await mountInstalled();
    const options = screen.getByRole("button", { name: "Safelight Core options" });
    expect(options.getAttribute("title")).toBe("Settings and versions");
    await user.click(options);
    await user.click(screen.getByRole("menuitem", { name: "Settings" }));
    expect(usePreferencesStore.getState()).toMatchObject({ open: true, target: "Updates" });
  });

  it("updates from its card, which says so while it downloads", async () => {
    let finish: () => void = () => {};
    install.mockImplementation(() => new Promise<void>((resolve) => (finish = resolve)));
    useCoreUpdate.setState(waiting);
    const user = await mountInstalled();
    const update = within(cardOf("Safelight Core")).getByRole("button", { name: "Update" });
    expect(update.getAttribute("title")).toBe(`v${NEWER} is available`);
    await user.click(update);
    await within(cardOf("Safelight Core")).findByText("Downloading…");
    expect(install).toHaveBeenCalledWith(REPO, `v${NEWER}`);
    expect(screen.queryByRole("button", { name: "Update" })).toBeNull();
    await act(async () => finish());
    await screen.findByText("Opened in your software installer");
  });

  it("updates from Home's first line when nothing else is waiting", async () => {
    useCoreUpdate.setState(waiting);
    const user = userEvent.setup();
    mountStore();
    await screen.findByText(`1 update: Safelight ${NEWER}`);
    await user.click(screen.getByRole("button", { name: "Update" }));
    await waitFor(() => expect(install).toHaveBeenCalledWith(REPO, `v${NEWER}`));
  });

  it("says why an update failed, and can try again", async () => {
    install.mockRejectedValue(new Error("The download stopped sending data."));
    useCoreUpdate.setState(waiting);
    const user = await mountInstalled();
    await user.click(screen.getByRole("button", { name: "Update" }));
    expect((await screen.findByRole("status")).textContent).toContain("The download stopped sending data.");
    screen.getByRole("button", { name: "Update" });
  });

  it("opens the release page where this copy can't install one", async () => {
    updatesBridge = { install, support: async () => "release-page" };
    useCoreUpdate.setState(waiting);
    const user = await mountInstalled();
    await user.click(screen.getByRole("button", { name: "Update" }));
    await waitFor(() =>
      expect(window.open).toHaveBeenCalledWith(waiting.update.releasesUrl, "_blank", "noopener,noreferrer"),
    );
    expect(install).not.toHaveBeenCalled();
  });

  it("is named among the updates on Home, and is listed and counted under Updates", async () => {
    versions = [NEWER, __APP_VERSION__];
    useCoreUpdate.setState(waiting);
    const user = userEvent.setup();
    mountStore();
    await screen.findByText(`1 update: Safelight ${NEWER}`);
    expect(updatesCount()).toBe("1");
    await user.click(updatesOption());
    screen.getByText("1 update available", { selector: "div.uppercase" });
    screen.getByText(`New version ${NEWER} available`);
    // Updating Safelight closes it, so it is never part of updating the rest.
    expect(screen.queryByRole("button", { name: /^Update all/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Update" }));
    await waitFor(() => expect(install).toHaveBeenCalledWith(REPO, `v${NEWER}`));
  });

  it("looks for a newer Safelight as Updates opens, and again when asked", async () => {
    const fetch = vi.fn(async (_repo: string, _fresh?: boolean) => [NEWER, __APP_VERSION__].map(ghRelease));
    vi.stubGlobal("safelightNative", { plugins: { list: async () => [] }, releases: { fetch } });
    const user = userEvent.setup();
    mountStore();
    await user.click(updatesOption());
    await screen.findByText(`New version ${NEWER} available`);
    expect(fetch).toHaveBeenLastCalledWith(REPO, false);
    await user.click(screen.getByRole("button", { name: "Check for updates" }));
    expect(fetch).toHaveBeenLastCalledWith(REPO, true);
  });

  it("lists a skipped version without counting it", async () => {
    versions = [NEWER, __APP_VERSION__];
    useCoreUpdate.setState({ ...waiting, skipped: NEWER });
    const user = userEvent.setup();
    mountStore();
    expect(updatesCount()).toBeNull();
    await user.click(updatesOption());
    screen.getByText(`New version ${NEWER} available`);
  });

  it("goes back to an earlier version from its page", async () => {
    const user = await mountInstalled();
    const picker = await openVersions(user);
    await user.click(picker);
    await user.click(await screen.findByRole("option", { name: OLDER }));
    await user.click(await screen.findByRole("button", { name: `Go back to v${OLDER}` }));
    await waitFor(() => expect(install).toHaveBeenCalledWith(REPO, `v${OLDER}`));
  });

  it("says when an earlier version can't open what this one saved, and doesn't offer it", async () => {
    const user = await mountInstalled();
    await user.click(await openVersions(user));
    await user.click(await screen.findByRole("option", { name: TOO_OLD }));
    await screen.findByText("Can't open your catalogues");
    expect(screen.queryByRole("button", { name: /^Go back/ })).toBeNull();
  });

  it("offers the newest version on its page, with what it brings", async () => {
    versions = [NEWER, __APP_VERSION__, OLDER];
    const user = await mountInstalled();
    await openVersions(user);
    await user.click(await screen.findByRole("button", { name: "Download" }));
    expect(install).toHaveBeenCalledWith(REPO, `v${NEWER}`);
    screen.getByText(`Notes for ${NEWER}`);
    expect(screen.queryByText(`Notes for ${OLDER}`)).toBeNull();
  });
});

describe("ExtensionManagerPanel without the desktop app", () => {
  beforeEach(() => {
    vi.stubGlobal("safelightNative", undefined);
    useExtStoreUI.getState().goHome();
  });

  it("lists the built-ins, with nothing to filter", () => {
    mountStore();
    screen.getByText("Safelight Core");
    expect(screen.queryByRole("radio", { name: "Installed" })).toBeNull();
  });
});

// An extension whose activate threw or timed out is named on its row, with why.
describe("ExtensionManagerPanel start failures", () => {
  const installed = {
    id: "acme.broken",
    name: "Broken",
    version: "1.0.0",
    main: "index.js",
    repository: "acme/broken",
  };

  beforeEach(() => {
    vi.stubGlobal("safelightNative", { plugins: { list: async () => [installed] } });
    useStartFailures.setState({ [installed.id]: { reason: "threw", message: "activate blew up" } }, true);
  });

  afterEach(() => {
    useStartFailures.setState({}, true);
  });

  it("says on its row that the extension didn't start, and why", async () => {
    const user = userEvent.setup();
    mountStore();
    await user.click(screen.getByRole("radio", { name: "Installed" }));

    const note = await screen.findByText(/Didn't start/);
    expect(note.textContent).toBe("Didn't start: activate blew up");
    expect(note.className).toContain("text-danger");
    expect(note.className).not.toContain("truncate");
  });

  it("says plainly that one which timed out took too long, without its id", async () => {
    useStartFailures.setState(
      { [installed.id]: { reason: "timed out", message: "acme.broken activate timed out after 10000 ms" } },
      true,
    );
    const user = userEvent.setup();
    mountStore();
    await user.click(screen.getByRole("radio", { name: "Installed" }));

    const note = await screen.findByText(/Didn't start/);
    expect(note.textContent).toBe("Didn't start: it took too long to start.");
  });

  it("says which Safelight one left unstarted needs", async () => {
    useStartFailures.setState(
      { [installed.id]: { reason: "needs app", message: "Needs Safelight 99.0.0 or newer", version: "99.0.0" } },
      true,
    );
    const user = userEvent.setup();
    mountStore();
    await user.click(screen.getByRole("radio", { name: "Installed" }));

    const note = await screen.findByText("Needs Safelight 99.0.0 or newer");
    expect(note.className).toContain("text-danger");
  });

  it("forgets the failure once the extension is unloaded", () => {
    unregisterExtension(installed.id);
    expect(useStartFailures.getState()[installed.id]).toBeUndefined();
  });
});

// Turning off or removing an extension changes how the photos that use its
// stages render and export, so the panel says how many before it goes ahead.
describe("ExtensionManagerPanel photos that use an extension", () => {
  const installed = {
    id: "acme.grain",
    name: "Grain",
    version: "1.0.0",
    main: "index.js",
    repository: "acme/grain",
  };
  const STAGE: ProcessingStageContribution = {
    id: "acme.grain.film",
    name: "Film",
    phase: "effects",
    glsl: "c *= u_amount;",
    uniforms: [{ key: "amount", glslType: "float", default: 0 }],
  };
  const uses = (id: string, amount: number): EditState => ({
    photoId: id,
    currentIndex: 0,
    stack: [snapshot("Edit", {}, { "acme.grain.film.amount": amount })],
  });

  beforeEach(() => {
    vi.stubGlobal("safelightNative", { plugins: { list: async () => [installed] } });
    registerProcessingStage(installed.id, STAGE);
    useDisabledExtensions.setState({ ids: [] });
  });

  afterEach(() => {
    unregisterExtension(installed.id);
    useCatalogStore.setState({ photos: [] });
    setCatalogStorage(null);
  });

  const openInstalled = async (user: ReturnType<typeof userEvent.setup>) => {
    mountStore();
    await user.click(screen.getByRole("radio", { name: "Installed" }));
    return screen.findByRole("switch", { name: "Enable Grain" });
  };
  const uninstallFromMenu = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole("button", { name: "Grain options" }));
    await user.click(screen.getByRole("menuitem", { name: "Uninstall" }));
  };

  it("asks before disabling, with the count of photos that use it", async () => {
    useCatalogStore.setState({ photos: [photo("a"), photo("b"), photo("c")] });
    installMemoryStorage(uses("a", 0.5), uses("b", 0.2), uses("c", 0));
    const user = userEvent.setup();
    await user.click(await openInstalled(user));

    const ask = await screen.findByRole("dialog", { name: "Disable Grain" });
    within(ask).getByText("2 photos use Grain. They'll render and export without it until it's enabled again.");
    await user.click(within(ask).getByRole("button", { name: "Cancel" }));
    expect(useDisabledExtensions.getState().ids).not.toContain(installed.id);

    await user.click(screen.getByRole("switch", { name: "Enable Grain" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Disable" }));
    await waitFor(() => expect(useDisabledExtensions.getState().ids).toContain(installed.id));
  });

  it("counts a photo that uses it only inside a mask", async () => {
    const masked: Mask = {
      id: "m1",
      name: "Sky",
      visible: true,
      invert: false,
      opacity: 100,
      adj: defaultMaskAdjustments(),
      panels: [],
      components: [{ id: "m1-c0", kind: "brush", mode: "add", invert: false, brush: { feather: 0.4, dabs: [] } }],
      bag: { "acme.grain.film.amount": 0.5 },
    };
    useCatalogStore.setState({ photos: [photo("a")] });
    installMemoryStorage({ photoId: "a", currentIndex: 0, stack: [snapshot("Edit", { masks: [masked] })] });
    const user = userEvent.setup();
    await user.click(await openInstalled(user));

    const ask = await screen.findByRole("dialog");
    within(ask).getByText("1 photo uses Grain. It'll render and export without it until it's enabled again.");
    await user.click(within(ask).getByRole("button", { name: "Cancel" }));
  });

  it("disables without asking when no photo uses it", async () => {
    useCatalogStore.setState({ photos: [photo("c")] });
    installMemoryStorage(uses("c", 0));
    const user = userEvent.setup();
    await user.click(await openInstalled(user));

    await waitFor(() => expect(useDisabledExtensions.getState().ids).toContain(installed.id));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("asks before uninstalling, and keeps it when cancelled", async () => {
    const uninstall = vi.fn(async () => {});
    privilegedBridge = { ...privilegedBridge!, uninstall };
    useCatalogStore.setState({ photos: [photo("a")] });
    installMemoryStorage(uses("a", 0.5));
    const user = userEvent.setup();
    await openInstalled(user);
    await uninstallFromMenu(user);

    const ask = await screen.findByRole("dialog", { name: "Uninstall Grain" });
    within(ask).getByText("1 photo uses Grain. It'll render and export without it until it's installed again.");
    expect(within(ask).getByRole("button", { name: "Uninstall" }).className).toContain("bg-danger");
    await user.click(within(ask).getByRole("button", { name: "Cancel" }));
    expect(uninstall).not.toHaveBeenCalled();

    await uninstallFromMenu(user);
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Uninstall" }));
    await waitFor(() => expect(uninstall).toHaveBeenCalledWith(installed.id));
  });

  it("asks before uninstalling one that is off, from the keys its stages left", async () => {
    unregisterExtension(installed.id);
    useDisabledExtensions.setState({ ids: [installed.id] });
    const uninstall = vi.fn(async () => {});
    privilegedBridge = { ...privilegedBridge!, uninstall };
    useCatalogStore.setState({ photos: [photo("a"), photo("b"), photo("c")] });
    installMemoryStorage(uses("a", 0.5), uses("b", 0), {
      photoId: "c",
      currentIndex: 0,
      stack: [snapshot("Edit", {}, { "acme.grainy.film.amount": 0.5 })],
    });
    const user = userEvent.setup();
    await openInstalled(user);
    await uninstallFromMenu(user);

    const ask = await screen.findByRole("dialog");
    within(ask).getByText("2 photos use Grain. They'll render and export without it until it's installed again.");
    await user.click(within(ask).getByRole("button", { name: "Cancel" }));
  });

  const failReads = (failing: (id: string) => boolean, onRead?: (id: string) => Promise<void>) => {
    const storage = catalogStorage();
    setCatalogStorage({
      ...storage,
      getEditState: async (id) => {
        await onRead?.(id);
        if (failing(id)) throw new Error("unreadable");
        return storage.getEditState(id);
      },
    });
  };

  it("skips a photo whose edit can't be read, and still asks about the rest", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    privilegedBridge = { ...privilegedBridge!, uninstall: vi.fn(async () => {}) };
    useCatalogStore.setState({ photos: [photo("a"), photo("b")] });
    installMemoryStorage(uses("a", 0.5), uses("b", 0.5));
    failReads((id) => id === "b");
    const user = userEvent.setup();
    await openInstalled(user);
    await uninstallFromMenu(user);

    const ask = await screen.findByRole("dialog", { name: "Uninstall Grain" });
    within(ask).getByText("1 photo uses Grain. It'll render and export without it until it's installed again.");
    expect(warn.mock.calls.some((c) => c.join(" ").includes("b"))).toBe(true);
    await user.click(within(ask).getByRole("button", { name: "Cancel" }));
    warn.mockRestore();
  });

  it("asks before deleting the files even when no photo uses it", async () => {
    const uninstall = vi.fn(async () => {});
    privilegedBridge = { ...privilegedBridge!, uninstall };
    useCatalogStore.setState({ photos: [photo("c")] });
    installMemoryStorage(uses("c", 0));
    const user = userEvent.setup();
    await openInstalled(user);
    await uninstallFromMenu(user);

    const ask = await screen.findByRole("dialog", { name: "Uninstall Grain" });
    within(ask).getByText("Its files are deleted from this computer. You can install it again from the open source extension library.");
    await user.click(within(ask).getByRole("button", { name: "Cancel" }));
    expect(uninstall).not.toHaveBeenCalled();
  });

  it("uninstalls when no photo's edit can be read, once confirmed", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const uninstall = vi.fn(async () => {});
    privilegedBridge = { ...privilegedBridge!, uninstall };
    useCatalogStore.setState({ photos: [photo("a"), photo("b")] });
    installMemoryStorage(uses("a", 0.5), uses("b", 0.5));
    failReads(() => true);
    const user = userEvent.setup();
    await openInstalled(user);
    await uninstallFromMenu(user);

    const ask = await screen.findByRole("dialog", { name: "Uninstall Grain" });
    await user.click(within(ask).getByRole("button", { name: "Uninstall" }));
    await waitFor(() => expect(uninstall).toHaveBeenCalledWith(installed.id));
    await screen.findByText("Uninstalled. Its files were deleted.");
    warn.mockRestore();
  });

  it("reads edits a few at a time", async () => {
    const ids = Array.from({ length: 20 }, (_, i) => `p${i}`);
    privilegedBridge = { ...privilegedBridge!, uninstall: vi.fn(async () => {}) };
    useCatalogStore.setState({ photos: ids.map((id) => photo(id)) });
    installMemoryStorage(...ids.map((id) => uses(id, 0.5)));
    let inFlight = 0;
    let peak = 0;
    failReads(
      () => false,
      async () => {
        inFlight++;
        peak = Math.max(peak, inFlight);
        await new Promise((r) => setTimeout(r, 1));
        inFlight--;
      },
    );
    const user = userEvent.setup();
    await openInstalled(user);
    await uninstallFromMenu(user);

    const ask = await screen.findByRole("dialog", { name: "Uninstall Grain" });
    within(ask).getByText("20 photos use Grain. They'll render and export without it until it's installed again.");
    expect(peak).toBeLessThanOrEqual(8);
    await user.click(within(ask).getByRole("button", { name: "Cancel" }));
  });
});

// An extension the registry marks discontinued says so wherever it is shown
// installed, offers its replacement, and drops out of what Browse offers.
describe("ExtensionManagerPanel discontinued extensions", () => {
  const r = (fullName: string, over: Partial<ExtensionSearchResult> = {}): ExtensionSearchResult => ({
    fullName,
    description: null,
    stars: 1,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    source: "registry",
    ...over,
  });
  const FRAME_REPO = "opg/safelight-mat-frame";
  const catalog = [
    r("opg/safelight-border", {
      name: "Old Border",
      stars: 9,
      deprecated: { replacedBy: FRAME_REPO, message: "Use Framing / Border" },
    }),
    r(FRAME_REPO, { name: "Framing / Border", stars: 2 }),
  ];
  const borderManifest = { id: "opg.border", name: "Old Border", version: "1.0.0", main: "index.js" };
  const frameManifest = { id: "opg.frame", name: "Framing / Border", version: "2.1.0", main: "index.js" };
  let installed: (typeof borderManifest)[];

  beforeEach(() => {
    useExtStoreUI.setState({
      vocabulary: FALLBACK_VOCABULARY,
      view: "list",
      selected: null,
      kit: null,
      kits: null,
    });
    localStorage.setItem(RISK_ACK_KEY, "1");
    localStorage.setItem(
      "sl_ext_sources",
      JSON.stringify({ "opg.border": "opg/safelight-border", "opg.frame": FRAME_REPO }),
    );
    installed = [borderManifest];
    installBridge.mockResolvedValue(frameManifest);
    vi.stubGlobal("safelightNative", {
      plugins: {
        list: async () => installed,
        search: async (q: string) =>
          q ? catalog.filter((x) => x.fullName.includes(q) || x.name?.includes(q)) : catalog,
        vocabulary: async () => FALLBACK_VOCABULARY,
      },
    });
  });

  const openInstalled = async (user: ReturnType<typeof userEvent.setup>) => {
    mountStore();
    await user.click(screen.getByRole("radio", { name: "Installed" }));
  };

  it("marks an installed one Discontinued with its message, Install replacement and one Uninstall", async () => {
    const user = userEvent.setup();
    await openInstalled(user);
    const bar = await screen.findByRole("note", { name: "Discontinued" });
    within(bar).getByText("Use Framing / Border");
    within(bar).getByRole("button", { name: "Install replacement" });
    within(bar).getByRole("button", { name: "Uninstall" });
    expect(screen.getAllByRole("button", { name: "Uninstall" })).toHaveLength(1);
  });

  it("installs the replacement from the bar", async () => {
    const user = userEvent.setup();
    await openInstalled(user);
    const bar = await screen.findByRole("note", { name: "Discontinued" });
    await user.click(within(bar).getByRole("button", { name: "Install replacement" }));
    const unreviewed = await screen.findByRole("dialog");
    await user.click(within(unreviewed).getByRole("button", { name: "Install anyway" }));
    await waitFor(() => expect(installBridge).toHaveBeenCalledWith(FRAME_REPO));
  });

  it("names the replacement instead of offering it once it is installed", async () => {
    installed = [borderManifest, frameManifest];
    const user = userEvent.setup();
    await openInstalled(user);
    const bar = await screen.findByRole("note", { name: "Discontinued" });
    within(bar).getByText(/Replaced by Framing \/ Border/);
    expect(within(bar).queryByRole("button", { name: "Install replacement" })).toBeNull();
  });

  it("shows the bar on the extension's own page", async () => {
    const user = userEvent.setup();
    await openInstalled(user);
    await screen.findByRole("note", { name: "Discontinued" });
    await user.click(screen.getByText("Old Border"));
    const panel = within(await openPanel());
    const bar = panel.getByRole("note", { name: "Discontinued" });
    within(bar).getByRole("button", { name: "Install replacement" });
    expect(panel.getAllByRole("button", { name: "Uninstall" })).toHaveLength(1);
  });

  it("keeps a discontinued extension off the Browse home page", async () => {
    installed = [];
    mountStore();
    await screen.findAllByText("Framing / Border");
    expect(screen.queryByText("Old Border")).toBeNull();
  });

  it("lists a discontinued extension last in search results, whatever the sort", async () => {
    installed = [];
    const user = userEvent.setup();
    mountStore();
    await screen.findAllByText("Framing / Border");
    await user.type(screen.getByLabelText("Search official extensions"), "opg");
    await screen.findByText("Old Border");
    const names = screen
      .getAllByText(/^(Old Border|Framing \/ Border)$/)
      .map((el) => el.textContent);
    expect(names).toEqual(["Framing / Border", "Old Border"]);
  });
});

// #565: an extension with no version this build can run is offered nowhere in
// the store; one with an older version that runs here is, and installs that.
describe("ExtensionManagerPanel extensions made for a newer Safelight", () => {
  const listed = (fullName: string, over: Partial<ExtensionSearchResult> = {}): ExtensionSearchResult => ({
    fullName,
    description: null,
    stars: 1,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    source: "registry",
    categories: ["tone"],
    ...over,
  });
  const tooNew = { latest: { version: "2.0.0", from: "release", minAppVersion: "99.0.0" } } as const;
  const runs = listed("acme/runs", { versions: { latest: { version: "1.0.0", from: "release" } } });
  const older = listed("acme/older", { versions: tooNew });
  const none = listed("acme/none", { versions: tooNew });
  let catalog: ExtensionSearchResult[];
  let remoteManifest: Mock;

  beforeEach(() => {
    useExtStoreUI.setState({ vocabulary: FALLBACK_VOCABULARY, kits: null, meta: {}, releases: {}, readme: {} });
    catalog = [runs, older, none];
    remoteManifest = vi.fn(async (repo: string) => ({
      version: "2.0.0",
      minAppVersion: "99.0.0",
      compatible: repo === "acme/older" ? "1.4.0" : null,
    }));
    vi.stubGlobal("safelightNative", {
      plugins: {
        list: async () => [],
        search: async (q: string) => catalog.filter((r) => r.fullName.includes(q)),
        remoteManifest,
      },
    });
  });

  it("offers only those with a version that runs here, on the shelves and in a search", async () => {
    const user = userEvent.setup();
    mountStore();
    await screen.findAllByText("older");
    screen.getAllByText("runs");
    expect(screen.queryByText("none")).toBeNull();
    expect(screen.queryByText(/99\.0\.0/)).toBeNull();
    expect(remoteManifest).not.toHaveBeenCalledWith("acme/runs");

    await user.type(screen.getByLabelText("Search official extensions"), "acme");
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Install" })).toHaveLength(2));
    expect(screen.queryByText("none")).toBeNull();
  });

  it("leaves no empty place for one it doesn't offer, and doesn't count it", async () => {
    useExtStoreUI.getState().setFilters({ ...NO_FILTERS, show: "available" });
    mountStore();
    const card = (await screen.findByText("older")).closest("div.border")!;
    expect(card.parentElement!.children).toHaveLength(2);
    within(screen.getByRole("radio", { name: "Not installed" }).closest("label")!).getByText("2");
  });

  it("offers nothing it can't be sure of when the repo can't be read", async () => {
    remoteManifest.mockRejectedValue(new Error("offline"));
    mountStore();
    await screen.findAllByText("runs");
    await waitFor(() => expect(remoteManifest).toHaveBeenCalledWith("acme/older"));
    expect(screen.queryByText("older")).toBeNull();
  });

  it("says why on the page a link opens, without an Install button", async () => {
    useExtStoreUI.setState({ pendingDetail: "acme/none" });
    mountStore();
    await screen.findByText("Needs Safelight 99.0.0 or newer");
    expect(screen.queryByRole("button", { name: "Install (unverified)" })).toBeNull();
  });

  it("has no Import button while the field names one", async () => {
    const user = userEvent.setup();
    mountStore();
    await screen.findAllByText("runs");
    const field = screen.getByLabelText("Install extension from GitHub (owner/repo, branch, or URL)");
    await user.type(field, "Acme/None{Enter}");
    screen.getByText("Needs Safelight 99.0.0 or newer");
    expect(screen.queryByRole("button", { name: "Import" })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.clear(field);
    await user.type(field, "acme/older");
    screen.getByRole("button", { name: "Import" });
  });

  it("doesn't offer a replacement that can't run here", async () => {
    catalog = [
      listed("acme/old", { name: "Old", deprecated: { replacedBy: "acme/none", message: "Retired" } }),
      none,
    ];
    vi.stubGlobal("safelightNative", {
      plugins: {
        list: async () => [
          { id: "acme.old", name: "Old", version: "1.0.0", main: "index.js", repository: "acme/old" },
        ],
        search: async () => catalog,
        remoteManifest,
      },
    });
    const user = userEvent.setup();
    mountStore();
    await user.click(screen.getByRole("radio", { name: "Installed" }));
    const bar = await screen.findByRole("note", { name: "Discontinued" });
    within(bar).getByText("Retired");
    within(bar).getByRole("button", { name: "Uninstall" });
    expect(within(bar).queryByRole("button", { name: "Install replacement" })).toBeNull();
  });
});
