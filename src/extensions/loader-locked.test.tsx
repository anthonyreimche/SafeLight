// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A version a workspace keeps runs from its own folder in place of the
// installed copy, under the repository its origin record names, and the
// installed copy comes back when it stops. Updates and the disabled list
// leave it be.

import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import "./host";
import type { ExtensionManifest, LockedCopy, NativePluginsBridge } from "./types";
import { importPluginModule } from "./plugin-module";
import {
  isPluginRunning,
  loadExternalPlugins,
  lockedRunManifest,
  provideLaunchLockedCopies,
  setExtensionEnabled,
  startLockedCopy,
  stopLockedCopy,
  updateExtension,
} from "./loader";
import { isInstanceLive, stopInstances } from "./instance";
import { lockedManifest } from "@/workspace/locked-copies";
import { useRunningPlugins } from "./running-plugins";

vi.mock("./plugin-module", () => ({ importPluginModule: vi.fn() }));

let privilegedBridge: Partial<NativePluginsBridge> | null = null;
vi.mock("@/native/privileged", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/native/privileged")>()),
  privilegedPlugins: () => privilegedBridge,
}));

const installed: ExtensionManifest = { id: "acme.film", name: "Film Look", version: "2.1.0", main: "index.js" };
const SHA = "a".repeat(64);

const copy = (source: "release" | "archive", over: Partial<ExtensionManifest> = {}): LockedCopy => ({
  folder: `${over.id ?? "acme.film"}@1.4.0`,
  manifest: { ...installed, version: "1.4.0", repository: "someone/else", ...over },
  origin: {
    id: over.id ?? "acme.film",
    version: "1.4.0",
    repo: source === "release" ? "acme/film" : null,
    ...(source === "archive" ? { claimed: "acme/film" } : {}),
    sha256: SHA,
    files: "f",
    source,
  },
});

const urls = () => (importPluginModule as Mock).mock.calls.map((c) => String(c[0]));

beforeEach(() => {
  localStorage.clear();
  (importPluginModule as Mock).mockReset();
  (importPluginModule as Mock).mockImplementation(async () => ({ activate: () => {} }));
  window.safelightNative = { plugins: { list: async () => [installed] } } as unknown as typeof window.safelightNative;
  privilegedBridge = {
    install: vi.fn(),
    settleUpdate: vi.fn(async () => null),
  };
});

afterEach(() => {
  stopInstances("installed");
  stopInstances("locked");
  delete (window as { safelightNative?: unknown }).safelightNative;
  provideLaunchLockedCopies(async () => ({}));
});

describe("lockedRunManifest", () => {
  it("runs under the repo it was downloaded from, and under none for a file's zip", () => {
    expect(lockedRunManifest(copy("release")).repository).toBe("acme/film");
    expect(lockedRunManifest(copy("archive")).repository).toBeUndefined();
    expect(lockedRunManifest(copy("archive")).installedFrom).toEqual({
      repo: "acme/film",
      tag: null,
      asset: "acme.film@1.4.0",
      sha256: SHA,
      ref: null,
    });
  });
});

describe("startLockedCopy and stopLockedCopy", () => {
  it("swap the installed copy for the kept one from its folder, and back", async () => {
    await loadExternalPlugins();
    expect(isInstanceLive("acme.film", "installed")).toBe(true);
    await startLockedCopy(copy("release"));
    expect(isInstanceLive("acme.film", "locked")).toBe(true);
    expect(urls().at(-1)).toMatch(/\/__plugins__\/acme\.film@1\.4\.0\/index\.js\?v=1\.4\.0$/);
    expect(lockedManifest("acme.film")?.version).toBe("1.4.0");
    expect(useRunningPlugins.getState().instances.find((i) => i.id === "acme.film")?.source).toBe("locked");
    await stopLockedCopy("acme.film");
    expect(isInstanceLive("acme.film", "installed")).toBe(true);
    expect(lockedManifest("acme.film")).toBeNull();
  });

  it("refuse an official id from a file's zip, and the installed copy keeps running", async () => {
    await loadExternalPlugins();
    const official = copy("archive", { id: "safelight.develop", repository: "anthonyreimche/develop" });
    window.safelightNative = {
      plugins: { list: async () => [installed, { ...installed, id: "safelight.develop", repository: "anthonyreimche/develop" }] },
    } as unknown as typeof window.safelightNative;
    await expect(startLockedCopy(official)).rejects.toThrow(/reserved for Safelight's official extensions/);
    expect(isInstanceLive("safelight.develop", "locked")).toBe(false);
  });

  it("put the installed copy back when the kept one fails to start", async () => {
    await loadExternalPlugins();
    (importPluginModule as Mock).mockImplementationOnce(async () => {
      throw new Error("boom");
    });
    await expect(startLockedCopy(copy("release"))).rejects.toThrow(/boom/);
    expect(isInstanceLive("acme.film", "installed")).toBe(true);
  });
});

describe("while a kept version runs", () => {
  it("an update lands on disk but leaves the kept copy running", async () => {
    await loadExternalPlugins();
    await startLockedCopy(copy("release"));
    (privilegedBridge!.install as Mock).mockResolvedValue({ ...installed, version: "2.2.0" });
    await updateExtension("acme/film", "2.2.0", "acme.film");
    expect(isInstanceLive("acme.film", "locked")).toBe(true);
    expect(privilegedBridge!.settleUpdate).toHaveBeenCalledWith("acme.film", "keep");
  });

  it("turning the extension off stops the kept copy too", async () => {
    await loadExternalPlugins();
    await startLockedCopy(copy("release"));
    await setExtensionEnabled("acme.film", false);
    expect(isPluginRunning("acme.film")).toBe(false);
    expect(lockedManifest("acme.film")).toBeNull();
    await setExtensionEnabled("acme.film", true);
  });
});

describe("launch", () => {
  it("starts the open workspace's kept version instead of the installed copy", async () => {
    provideLaunchLockedCopies(async () => ({ "acme.film": copy("release") }));
    await loadExternalPlugins();
    expect(isInstanceLive("acme.film", "locked")).toBe(true);
    expect(urls().some((u) => u.includes("/__plugins__/acme.film/"))).toBe(false);
  });
});
