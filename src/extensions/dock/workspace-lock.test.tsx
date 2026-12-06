// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A saved layout's lock: kept through every other write, recorded on Update,
// copied on Duplicate, and taken from a file only as something to ask about.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addUserLayout,
  applyDockLayout,
  CUSTOM_LAYOUT,
  duplicateUserLayout,
  initModule,
  recordWorkspaceVersions,
  renameUserLayout,
  saveUserLayout,
  setLayoutExtensions,
  setWorkspaceLockMode,
  updateUserLayout,
  useUserLayouts,
  workspaceLock,
  workspaceShowing,
} from "./layouts";
import { useDockStore } from "./store";
import { useRegistry } from "../registry";
import { registerEssentialModules } from "@/test/essential-modules.test-support";
import { useRunningPlugins } from "../running-plugins";
import { noteExtensionRunning, noteRendersPixels } from "../extension-kinds";
import type { ExtensionManifest, WorkspaceLock } from "../types";

const SHA = "c".repeat(64);
const film: ExtensionManifest = {
  id: "acme.film",
  name: "Film Look",
  version: "1.4.0",
  main: "index.js",
  installedFrom: { repo: "acme/film", tag: "v1.4.0", asset: "film.zip", sha256: SHA, ref: null },
};

function runFilm(version = "1.4.0") {
  useRunningPlugins.setState({
    ids: ["acme.film"],
    instances: [{ id: "acme.film", source: "installed", name: "Film Look", version }],
  });
}

const layout = (id: string) => useUserLayouts.getState().layouts[id];
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  localStorage.clear();
  useRegistry.setState({ panels: {}, modules: {}, layouts: {} });
  registerEssentialModules();
  useUserLayouts.setState({ layouts: {} });
  useDockStore.setState({ module: null, rails: [], floating: {}, zOrder: [], collapsed: {}, open: [] });
  applyDockLayout(CUSTOM_LAYOUT);
  initModule("develop");
  window.safelightNative = { plugins: { list: async () => [film] } } as unknown as typeof window.safelightNative;
  noteExtensionRunning("acme.film");
  noteRendersPixels("acme.film");
  runFilm();
});

afterEach(() => {
  localStorage.clear();
  delete (window as { safelightNative?: unknown }).safelightNative;
  vi.restoreAllMocks();
});

describe("workspace lock", () => {
  it("reads Off for a layout saved before locks", () => {
    const id = addUserLayout("Cull");
    expect(workspaceLock(layout(id))).toEqual({ mode: "off", extensions: {} });
  });

  it("records the running versions when turned on while it shows", async () => {
    const id = addUserLayout("Cull");
    expect(workspaceShowing()).toBe(id);
    await setWorkspaceLockMode(id, "lock");
    expect(workspaceLock(layout(id))).toEqual({
      mode: "lock",
      extensions: {
        "acme.film": {
          version: "1.4.0",
          repo: "acme/film",
          sha256: SHA,
          from: "release",
          name: "Film Look",
          kind: "pixels",
        },
      },
      recorded: { app: __APP_VERSION__ },
      accepted: true,
    });
  });

  it("waits for an Update to record a layout that isn't showing", async () => {
    const other = addUserLayout("Other");
    addUserLayout("Showing");
    await setWorkspaceLockMode(other, "record");
    expect(workspaceLock(layout(other))).toEqual({ mode: "record", extensions: {} });
  });

  it("records again on Update, and never while Off", async () => {
    const id = addUserLayout("Cull");
    await setWorkspaceLockMode(id, "record");
    runFilm("1.5.0");
    updateUserLayout(id);
    await flush();
    await flush();
    expect(workspaceLock(layout(id)).extensions["acme.film"].version).toBe("1.5.0");
    await setWorkspaceLockMode(id, "off");
    runFilm("2.0.0");
    await recordWorkspaceVersions(id);
    expect(workspaceLock(layout(id)).extensions["acme.film"].version).toBe("1.5.0");
  });

  it("is kept through rename, arrangement saves and ticks", async () => {
    const id = addUserLayout("Cull");
    await setWorkspaceLockMode(id, "lock");
    const before = layout(id).lock;
    renameUserLayout(id, "Cull 2");
    saveUserLayout({ id, name: "Cull 3", modules: {} });
    await setLayoutExtensions(id, { "acme.panel": false });
    expect(layout(id).lock).toEqual(before);
  });

  it("copies the arrangements, ticks and lock on Duplicate, without picking the copy", async () => {
    const id = addUserLayout("Cull");
    await setWorkspaceLockMode(id, "lock");
    await setLayoutExtensions(id, { "acme.panel": false });
    const copy = duplicateUserLayout(id, "Cull copy");
    expect(copy).not.toBe(id);
    expect(layout(copy)).toEqual({ ...layout(id), id: copy, name: "Cull copy" });
    expect(workspaceShowing()).toBe(id);
    expect(() => duplicateUserLayout("user.nope")).toThrow(/no saved layout/);
  });

  it("takes a lock from a new layout's input only as unaccepted, and never on an existing one", () => {
    const lock = {
      mode: "lock",
      extensions: { "acme.film": { version: "1.0.0", repo: "acme/film", sha256: SHA, from: "release", name: "Film", kind: "pixels" } },
      accepted: true,
    } as WorkspaceLock;
    const id = saveUserLayout({ name: "From a file", modules: {}, lock });
    expect(layout(id).lock).toEqual({ mode: "lock", extensions: lock.extensions });
    saveUserLayout({ id, name: "From a file", modules: {}, lock: { mode: "off", extensions: {} } });
    expect(layout(id).lock?.mode).toBe("lock");
  });
});
