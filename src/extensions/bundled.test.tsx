// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The copies of extensions that come with Safelight: one runs while no other
// version is installed, an installed version takes its place, and it comes back
// when that one is uninstalled or won't start. Drives the real loader, with only
// the bundle import and the list of copies substituted.

import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import "./host";
import type { ExtensionManifest, ExtensionModule, NativePluginsBridge, SafelightAPI } from "./types";
import { useRegistry } from "./registry";
import { importPluginModule } from "./plugin-module";
import {
  installFromGitHub,
  loadExternalPlugins,
  setExtensionEnabled,
  uninstallPlugin,
  useDisabledExtensions,
  useExternalPluginsSettled,
  useInstalledPlugins,
} from "./loader";
import { listExtensions } from "./bundled";
import { isInstanceLive, stopInstances } from "./instance";
import { useStartFailures } from "./start-failures";
import { cleanup, render, screen } from "@testing-library/react";
import { ExtensionManagerPanel } from "./ExtensionManagerPanel";
import { useExtStoreUI } from "./store-ui";
import { getExtSetting, setExtSetting } from "./ext-settings";

const ID = "acme.reader";
const { bundled } = vi.hoisted(() => ({
  bundled: {
    id: "acme.reader",
    name: "Reader",
    version: "1.0.0",
    main: "dist/index.js",
    repository: "acme/reader",
  },
}));
vi.mock("./bundled-extensions.json", () => ({
  // One that comes with Safelight fits it, whatever version it says it needs.
  default: { extensions: [{ manifest: { ...bundled, minAppVersion: "99.0.0" }, release: { tag: "v1.0.0", asset: "reader.zip", sha256: "ab" } }] },
}));
vi.mock("./plugin-module", () => ({ importPluginModule: vi.fn() }));

let privilegedBridge: NativePluginsBridge | null = null;
vi.mock("@/native/privileged", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/native/privileged")>()),
  privilegedPlugins: () => privilegedBridge,
  privilegedMirror: () => null,
}));

const installed = (version: string, more: Partial<ExtensionManifest> = {}): ExtensionManifest => ({
  ...bundled,
  version,
  ...more,
});

let assets: string[];
const reader = (): ExtensionModule => ({
  activate: (api: SafelightAPI) => {
    api.registerStylesheet({ id: "reader.css", css: ".r{}" });
    assets.push(api.assetUrl("dist/worker.js"));
  },
});
const broken = (): Partial<ExtensionModule> => ({
  activate: () => {
    throw new Error("boom");
  },
});

const importer = vi.mocked(importPluginModule);
const serve = (modules: Record<string, Partial<ExtensionModule>>) =>
  importer.mockImplementation(async (url) => {
    const mod = modules[new URL(url).searchParams.get("v") ?? ""];
    if (!mod) throw new Error(`no bundle for ${url}`);
    return mod;
  });
const imported = () => importer.mock.calls.map(([url]) => new URL(url).pathname);

let list: ExtensionManifest[];
let install: Mock;
let settleUpdate: Mock;

const withBridge = (read: () => Promise<ExtensionManifest[]>) =>
  vi.stubGlobal("safelightNative", { plugins: { list: read } });

beforeEach(() => {
  localStorage.clear();
  assets = [];
  list = [];
  install = vi.fn();
  settleUpdate = vi.fn(async () => null);
  privilegedBridge = {
    install,
    uninstall: vi.fn(async (id: string) => {
      list = list.filter((m) => m.id !== id);
    }),
    settleUpdate,
  };
  withBridge(async () => list);
  useRegistry.setState({ stylesheets: {} });
  useDisabledExtensions.setState({ ids: [] });
  useExternalPluginsSettled.setState({ settled: false });
  useStartFailures.setState({}, true);
  importer.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  stopInstances("installed");
  stopInstances("bundled");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a copy that comes with Safelight", () => {
  it("runs from the app's own files while no version is installed", async () => {
    serve({ "1.0.0": reader() });
    await loadExternalPlugins();
    expect(isInstanceLive(ID, "bundled")).toBe(true);
    expect(imported()).toEqual(["/bundled-extensions/acme.reader/dist/index.js"]);
    expect(assets.map((url) => new URL(url).pathname)).toEqual(["/bundled-extensions/acme.reader/dist/worker.js"]);
    expect(useInstalledPlugins.getState().ids).toEqual([ID]);
  });

  it("runs in the browser build, which has no installed extensions", async () => {
    vi.stubGlobal("safelightNative", undefined);
    serve({ "1.0.0": reader() });
    await loadExternalPlugins();
    expect(isInstanceLive(ID, "bundled")).toBe(true);
  });

  it("runs when the installed extensions can't be listed", async () => {
    withBridge(async () => Promise.reject(new Error("no disk")));
    serve({ "1.0.0": reader() });
    await loadExternalPlugins();
    expect(isInstanceLive(ID, "bundled")).toBe(true);
  });

  it("leaves its place to an installed version, older or newer", async () => {
    list = [installed("0.9.0")];
    serve({ "0.9.0": reader(), "1.0.0": reader() });
    await loadExternalPlugins();
    expect(isInstanceLive(ID, "installed")).toBe(true);
    expect(imported()).toEqual(["/__plugins__/acme.reader/dist/index.js"]);
  });

  it("stands in for an installed version that won't start, which is still reported", async () => {
    list = [installed("2.0.0")];
    serve({ "2.0.0": broken(), "1.0.0": reader() });
    await loadExternalPlugins();
    expect(isInstanceLive(ID, "bundled")).toBe(true);
    expect(useStartFailures.getState()[ID]).toMatchObject({ reason: "threw", message: "boom" });
  });

  it("stands in for an installed version that needs a newer Safelight", async () => {
    list = [installed("2.0.0", { minAppVersion: "999.0.0" })];
    serve({ "1.0.0": reader() });
    await loadExternalPlugins();
    expect(isInstanceLive(ID, "bundled")).toBe(true);
    expect(useStartFailures.getState()[ID]).toMatchObject({ reason: "needs app" });
  });

  it("is turned off and on like any other", async () => {
    serve({ "1.0.0": reader() });
    await loadExternalPlugins();
    await setExtensionEnabled(ID, false);
    expect(isInstanceLive(ID)).toBe(false);
    await loadExternalPlugins();
    expect(isInstanceLive(ID)).toBe(false);
    await setExtensionEnabled(ID, true);
    expect(isInstanceLive(ID, "bundled")).toBe(true);
  });

  it("is replaced by a version installed while it runs", async () => {
    serve({ "1.0.0": reader(), "1.1.0": reader() });
    await loadExternalPlugins();
    install.mockResolvedValue(installed("1.1.0"));
    await installFromGitHub("acme/reader");
    expect(isInstanceLive(ID, "installed")).toBe(true);
  });

  it("comes back when the version installed first won't start", async () => {
    serve({ "1.0.0": reader(), "1.1.0": broken() });
    await loadExternalPlugins();
    install.mockResolvedValue(installed("1.1.0"));
    await expect(installFromGitHub("acme/reader")).rejects.toThrow("Reader 1.1.0 failed to start (boom); 1.0.0 was restored");
    expect(isInstanceLive(ID, "bundled")).toBe(true);
  });

  it("comes back when the installed version is uninstalled, with the settings they share", async () => {
    list = [installed("1.1.0")];
    serve({ "1.0.0": reader(), "1.1.0": reader() });
    await loadExternalPlugins();
    setExtSetting(ID, "quality", "best");
    await uninstallPlugin(ID);
    expect(isInstanceLive(ID, "bundled")).toBe(true);
    expect(getExtSetting(ID, "quality", undefined)).toBe("best");
  });

  it("is listed beside the installed extensions, but not under an installed version of itself", async () => {
    const other = installed("3.0.0", { id: "acme.other" });
    list = [other];
    expect((await listExtensions()).map((m) => m.id)).toEqual([ID, "acme.other"]);
    list = [installed("1.1.0"), other];
    expect((await listExtensions()).map((m) => m.version)).toEqual(["1.1.0", "3.0.0"]);
  });

  it("names the release it is from, so a workspace can keep its version", async () => {
    const [copy] = await listExtensions();
    expect(copy.installedFrom).toEqual({ repo: "acme/reader", tag: "v1.0.0", asset: "reader.zip", sha256: "ab", ref: null });
  });
});

describe("the Extensions window", () => {
  const openPage = async () => {
    useExtStoreUI.setState({ pendingDetail: "acme/reader", updates: {} });
    render(<ExtensionManagerPanel />);
    await screen.findByText("Reader");
  };
  afterEach(cleanup);

  it("shows the included copy with its switch, and nothing to uninstall", async () => {
    serve({ "1.0.0": reader() });
    await loadExternalPlugins();
    await openPage();
    screen.getByText("Included");
    screen.getByText("v1.0.0");
    expect(screen.queryByRole("button", { name: "Uninstall" })).toBeNull();
  });

  it("offers to uninstall an installed version", async () => {
    list = [installed("1.1.0")];
    await openPage();
    expect(screen.queryByText("Included")).toBeNull();
    screen.getByRole("button", { name: "Uninstall" });
  });
});
