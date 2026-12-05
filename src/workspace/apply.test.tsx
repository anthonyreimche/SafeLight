// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The live workspace lock: when it asks, what it fetches and starts, and that
// leaving puts the installed versions back.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LockedCopy, LockedExtension, LockedRequest, WorkspaceLock } from "@/extensions/types";

const bridge = {
  install: vi.fn(async (e: LockedRequest): Promise<LockedCopy> => copyOf(e, "release")),
  list: vi.fn(async (): Promise<LockedCopy[]> => []),
  prune: vi.fn(async () => []),
  accept: vi.fn(async () => {}),
  discard: vi.fn(async () => {}),
  setLive: vi.fn(async () => {}),
  zip: vi.fn(),
  storeZip: vi.fn(),
};
const gate = vi.fn(async (_review: unknown, _opts: { fromFile?: boolean }): Promise<true | false | string> => true);
const review = { verified: true, stale: false, reviewedVersion: null, confirmed: true };

vi.mock("@/native/privileged", async (orig) => ({
  ...(await orig<typeof import("@/native/privileged")>()),
  privilegedPlugins: () => ({ locked: bridge }),
}));
vi.mock("@/extensions/install-gate", async (orig) => ({
  ...(await orig<typeof import("@/extensions/install-gate")>()),
  checkReview: vi.fn(async () => review),
  gateReviewed: (r: unknown, o: { fromFile?: boolean }) => gate(r, o),
}));
const launch: { read: null | (() => Promise<Record<string, LockedCopy>>) } = { read: null };
const refreshStoredThumbnails = vi.fn();
vi.mock("@/state/edited-thumbnail", async (orig) => ({
  ...(await orig<typeof import("@/state/edited-thumbnail")>()),
  refreshStoredThumbnails: (...a: unknown[]) => refreshStoredThumbnails(...a),
}));
const detached: { module: string | null } = { module: null };
vi.mock("@/state/detach", async (orig) => ({
  ...(await orig<typeof import("@/state/detach")>()),
  detachedModule: () => detached.module,
}));
vi.mock("@/extensions/loader", async (orig) => ({
  ...(await orig<typeof import("@/extensions/loader")>()),
  startLockedCopy: vi.fn(async () => {}),
  stopLockedCopy: vi.fn(async () => {}),
  provideLaunchLockedCopies: (read: () => Promise<Record<string, LockedCopy>>) => {
    launch.read = read;
  },
}));

const { applyDockLayout, CUSTOM_LAYOUT, setWorkspaceLockMode, useUserLayouts, workspaceLock } = await import(
  "@/extensions/dock"
);
const { applyWorkspaceLock, initWorkspaceLock, keepMineWhileOpen, releaseWorkspaceLock, useWorkspaceLock } =
  await import("./apply");
const { startLockedCopy, stopLockedCopy } = await import("@/extensions/loader");
const { updateSettings } = await import("@/state/settings-store");
const { useRunningPlugins } = await import("@/extensions/running-plugins");

function copyOf(e: LockedRequest, source: "release" | "archive", accepted?: boolean): LockedCopy {
  return {
    folder: `${e.id}@${e.version}`,
    manifest: { id: e.id, name: e.id, version: e.version, main: "index.js" },
    origin: {
      id: e.id,
      version: e.version,
      repo: source === "release" ? e.repo : null,
      sha256: e.sha256!,
      files: "f",
      source,
      ...(accepted ? { accepted } : {}),
    },
  };
}

const SHA = "a".repeat(64);
const film: LockedExtension = { version: "1.4.0", repo: "acme/film", sha256: SHA, from: "release", name: "Film Look", kind: "pixels" };
const lock = (over: Partial<WorkspaceLock> = {}): WorkspaceLock => ({ mode: "lock", extensions: { "acme.film": film }, ...over });

function seed(id: string, l: WorkspaceLock) {
  useUserLayouts.setState((s) => ({ layouts: { ...s.layouts, [id]: { id, name: id === "user.a" ? "Wedding" : "Other", modules: {}, lock: l } } }));
}

const settle = async () => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
};

beforeEach(async () => {
  localStorage.clear();
  updateSettings({ workspaceLockSwap: "ask", workspaceLockScope: "pixels", onlyVerifiedExtensions: false });
  window.safelightNative = { plugins: { list: async () => [{ id: "acme.film", version: "2.1.0" }] } } as unknown as typeof window.safelightNative;
  useRunningPlugins.setState({ ids: ["acme.film"], instances: [{ id: "acme.film", source: "installed", name: "Film Look", version: "2.1.0" }] });
  useUserLayouts.setState({ layouts: {} });
  initWorkspaceLock();
  await releaseWorkspaceLock();
  useWorkspaceLock.setState({ ask: null, live: null });
  applyDockLayout(CUSTOM_LAYOUT);
  await settle();
  vi.clearAllMocks();
  gate.mockImplementation(async () => true);
});

afterEach(() => {
  delete (window as { safelightNative?: unknown }).safelightNative;
});

describe("switching to a locked workspace", () => {
  it("asks, then fetches and runs the kept version, and remembers the yes", async () => {
    seed("user.a", lock());
    applyDockLayout("user.a");
    await settle();
    const ask = useWorkspaceLock.getState().ask;
    expect(ask?.name).toBe("Wedding");
    expect(ask?.swaps.map((s) => [s.id, s.installed])).toEqual([["acme.film", "2.1.0"]]);
    ask!.answer(true);
    await settle();
    expect(bridge.install).toHaveBeenCalledWith({ id: "acme.film", version: "1.4.0", repo: "acme/film", sha256: SHA });
    expect(startLockedCopy).toHaveBeenCalledWith(expect.objectContaining({ folder: "acme.film@1.4.0" }));
    expect(useWorkspaceLock.getState().live).toEqual({ key: "user.a", name: "Wedding", swaps: { "acme.film": "acme.film@1.4.0" } });
    expect(JSON.parse(localStorage.getItem("sl_ws_lock_live")!).swaps).toEqual({ "acme.film": "acme.film@1.4.0" });
    expect(bridge.setLive).toHaveBeenLastCalledWith({ "acme.film": "acme.film@1.4.0" }, "user.a");
    expect(bridge.accept).toHaveBeenCalledWith("acme.film@1.4.0");
    expect(workspaceLock(useUserLayouts.getState().layouts["user.a"]).accepted).toBe(true);
  });

  it("keeps mine without asking again until the workspace is left", async () => {
    seed("user.a", lock());
    applyDockLayout("user.a");
    await settle();
    useWorkspaceLock.getState().ask!.answer(false);
    await settle();
    expect(bridge.install).not.toHaveBeenCalled();
    applyDockLayout("user.a");
    await settle();
    expect(useWorkspaceLock.getState().ask).toBeNull();
    applyDockLayout(CUSTOM_LAYOUT);
    await settle();
    applyDockLayout("user.a");
    await settle();
    expect(useWorkspaceLock.getState().ask).not.toBeNull();
  });

  it("uses an accepted lock at once under Always, but still asks for one never accepted", async () => {
    updateSettings({ workspaceLockSwap: "always" });
    seed("user.a", lock({ accepted: true }));
    seed("user.b", lock());
    applyDockLayout("user.a");
    await settle();
    expect(useWorkspaceLock.getState().ask).toBeNull();
    expect(startLockedCopy).toHaveBeenCalledTimes(1);
    applyDockLayout("user.b");
    await settle();
    expect(useWorkspaceLock.getState().ask?.name).toBe("Other");
  });

  it("asks for a history checkout under Always, whatever the lock says it was", async () => {
    updateSettings({ workspaceLockSwap: "always" });
    void applyWorkspaceLock(lock({ accepted: true }), { source: "checkout", key: "checkout:abc", name: "a1b2c3" });
    await settle();
    expect(useWorkspaceLock.getState().ask?.name).toBe("a1b2c3");
  });

  it("does nothing under Never", async () => {
    updateSettings({ workspaceLockSwap: "never" });
    seed("user.a", lock({ accepted: true }));
    applyDockLayout("user.a");
    await settle();
    expect(useWorkspaceLock.getState().ask).toBeNull();
    expect(bridge.install).not.toHaveBeenCalled();
  });

  it("asks again before running a verified extension's zip that came from a file", async () => {
    bridge.install.mockImplementationOnce(async (e) => copyOf(e, "archive"));
    gate.mockImplementation(async (_r, o) => (o.fromFile ? false : true));
    seed("user.a", lock());
    applyDockLayout("user.a");
    await settle();
    useWorkspaceLock.getState().ask!.answer(true);
    await settle();
    expect(gate).toHaveBeenLastCalledWith(review, expect.objectContaining({ fromFile: true }));
    expect(startLockedCopy).not.toHaveBeenCalled();
    expect(bridge.discard).toHaveBeenCalledWith("acme.film@1.4.0");
    expect(bridge.accept).not.toHaveBeenCalled();
  });

  it("asks about a file's zip even when its repo isn't verified", async () => {
    bridge.install.mockImplementationOnce(async (e) => copyOf(e, "archive"));
    const { checkReview } = await import("@/extensions/install-gate");
    vi.mocked(checkReview).mockResolvedValueOnce({ ...review, verified: false });
    seed("user.a", lock());
    applyDockLayout("user.a");
    await settle();
    useWorkspaceLock.getState().ask!.answer(true);
    await settle();
    expect(gate.mock.calls.map(([, o]) => !!o.fromFile)).toEqual([true]);
    expect(startLockedCopy).toHaveBeenCalled();
  });

  it("starts nothing when the workspace is left while it asks", async () => {
    seed("user.a", lock());
    applyDockLayout("user.a");
    await settle();
    applyDockLayout(CUSTOM_LAYOUT);
    await settle();
    expect(useWorkspaceLock.getState().ask).toBeNull();
    expect(bridge.install).not.toHaveBeenCalled();
    expect(useWorkspaceLock.getState().live).toBeNull();
  });
});

describe("leaving", () => {
  async function locked() {
    updateSettings({ workspaceLockSwap: "always" });
    seed("user.a", lock({ accepted: true }));
    applyDockLayout("user.a");
    await settle();
    expect(useWorkspaceLock.getState().live?.swaps).toEqual({ "acme.film": "acme.film@1.4.0" });
  }

  it("puts the installed versions back when another layout is picked", async () => {
    await locked();
    applyDockLayout(CUSTOM_LAYOUT);
    await settle();
    expect(stopLockedCopy).toHaveBeenCalledWith("acme.film");
    expect(useWorkspaceLock.getState().live).toBeNull();
    expect(localStorage.getItem("sl_ws_lock_live")).toBeNull();
    expect(bridge.setLive).toHaveBeenLastCalledWith({}, "");
  });

  it("puts them back when the workspace stops locking", async () => {
    await locked();
    await setWorkspaceLockMode("user.a", "record");
    await settle();
    expect(stopLockedCopy).toHaveBeenCalledWith("acme.film");
    expect(useWorkspaceLock.getState().live).toBeNull();
  });

  it("Put mine back keeps the workspace open without its versions", async () => {
    await locked();
    await keepMineWhileOpen();
    expect(stopLockedCopy).toHaveBeenCalledWith("acme.film");
    expect(useWorkspaceLock.getState().live).toEqual({ key: "user.a", name: "Wedding", swaps: {}, declined: true });
  });
});

describe("launch", () => {
  it("starts the open workspace's kept versions, and never a checkout's", async () => {
    seed("user.a", lock({ accepted: true }));
    applyDockLayout("user.a");
    await settle();
    useWorkspaceLock.getState().ask?.answer(false);
    await settle();
    const kept = copyOf({ id: "acme.film", version: "1.4.0", repo: "acme/film", sha256: SHA }, "release", true);
    bridge.list.mockResolvedValue([kept]);
    localStorage.setItem("sl_ws_lock_live", JSON.stringify({ key: "user.a", name: "Wedding", swaps: { "acme.film": "acme.film@1.4.0" } }));
    expect(await launch.read!()).toEqual({ "acme.film": kept });
    localStorage.setItem("sl_ws_lock_live", JSON.stringify({ key: "checkout:abc", name: "x", swaps: { "acme.film": "acme.film@1.4.0" } }));
    expect(await launch.read!()).toEqual({});
    expect(localStorage.getItem("sl_ws_lock_live")).toBeNull();
  });
});

describe("only what the person agreed to starts elsewhere", () => {
  const live = (key: string) => JSON.stringify({ key, name: "Wedding", swaps: { "acme.film": "acme.film@1.4.0" } });

  it("never starts a folder at launch, or when following, that wasn't agreed to here", async () => {
    seed("user.a", lock({ accepted: true }));
    updateSettings({ workspaceLockSwap: "never" });
    applyDockLayout("user.a");
    await settle();
    const unagreed = copyOf({ id: "acme.film", version: "1.4.0", repo: "acme/film", sha256: SHA }, "archive");
    bridge.list.mockResolvedValue([unagreed]);
    localStorage.setItem("sl_ws_lock_live", live("user.a"));
    expect(await launch.read!()).toEqual({});
    window.dispatchEvent(new StorageEvent("storage", { key: "sl_ws_lock_live", newValue: live("user.b") }));
    await settle();
    expect(startLockedCopy).not.toHaveBeenCalled();
  });

  it("lets a pop-out opening leave the live lock alone", async () => {
    detached.module = "map";
    try {
      localStorage.setItem("sl_ws_lock_live", live("checkout:abc"));
      expect(await launch.read!()).toEqual({});
      expect(localStorage.getItem("sl_ws_lock_live")).toBe(live("checkout:abc"));
      expect(bridge.setLive).not.toHaveBeenCalled();
    } finally {
      detached.module = null;
    }
  });
});

describe("previews", () => {
  it("draw again, forced, only for edits holding the swapped extension's stage keys", async () => {
    const { useRegistry } = await import("@/extensions/registry");
    const { useCatalogStore } = await import("@/state/catalog-store");
    const stages = useRegistry.getState().processingStages;
    useRegistry.setState({ processingStages: { ...stages, film: { id: "film", extensionId: "acme.film" } as never } });
    const photos = useCatalogStore.getState().photos;
    useCatalogStore.setState({ photos: [{ id: "p1", previewEdit: "x" }, { id: "p2" }] as never });
    try {
      updateSettings({ workspaceLockSwap: "always" });
      seed("user.a", lock({ accepted: true }));
      applyDockLayout("user.a");
      await settle();
      expect(refreshStoredThumbnails).toHaveBeenCalledWith(["p1"], { force: true, bagPrefixes: ["film."] });
    } finally {
      useRegistry.setState({ processingStages: stages });
      useCatalogStore.setState({ photos });
    }
  });
});

describe("rig findings", () => {
  it("takes the previous workspace's refusal notice down on the next switch", async () => {
    const { useNotifications } = await import("@/state/notification-store");
    seed("user.a", lock({ extensions: { "acme.film": { ...film, minAppVersion: "9.0.0" } } }));
    seed("user.b", lock({ extensions: {} }));
    applyDockLayout("user.a");
    await settle();
    const refusals = () => useNotifications.getState().notices.filter((n) => n.owner === "safelight:workspace-lock-refused");
    expect(refusals()).toHaveLength(1);
    applyDockLayout("user.b");
    await settle();
    expect(refusals()).toHaveLength(0);
  });

  it("doesn't ask about a version again once its folder was agreed to, and asks a file's zip once", async () => {
    const kept = copyOf({ id: "acme.film", version: "1.4.0", repo: "acme/film", sha256: SHA }, "archive", true);
    bridge.list.mockResolvedValue([kept]);
    seed("user.a", lock({ accepted: true }));
    updateSettings({ workspaceLockSwap: "always" });
    applyDockLayout("user.a");
    await settle();
    expect(gate).not.toHaveBeenCalled();
    expect(startLockedCopy).toHaveBeenCalled();

    bridge.list.mockResolvedValue([]);
    await releaseWorkspaceLock();
    vi.clearAllMocks();
    gate.mockImplementation(async () => true);
    bridge.install.mockImplementationOnce(async (e) => copyOf(e, "archive"));
    const { checkReview } = await import("@/extensions/install-gate");
    vi.mocked(checkReview).mockResolvedValueOnce({ ...review, verified: false });
    applyDockLayout(CUSTOM_LAYOUT);
    await settle();
    applyDockLayout("user.a");
    await settle();
    expect(gate).toHaveBeenCalledTimes(1);
    expect(gate).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ fromFile: true }));
  });

  it("shows no progress notice while a question waits", async () => {
    const { useNotifications } = await import("@/state/notification-store");
    let seen: string[] = [];
    gate.mockImplementation(async () => {
      seen = useNotifications.getState().notices.map((n) => n.message);
      return true;
    });
    seed("user.a", lock());
    applyDockLayout("user.a");
    await settle();
    useWorkspaceLock.getState().ask!.answer(true);
    await settle();
    expect(gate).toHaveBeenCalled();
    expect(seen.some((m) => m.startsWith("Getting"))).toBe(false);
  });

  it("drops a stale live record at launch to what can still start", async () => {
    seed("user.a", lock({ accepted: true }));
    updateSettings({ workspaceLockSwap: "never" });
    applyDockLayout("user.a");
    await settle();
    const kept = copyOf({ id: "acme.film", version: "1.4.0", repo: "acme/film", sha256: SHA }, "release", true);
    bridge.list.mockResolvedValue([kept]);
    localStorage.setItem(
      "sl_ws_lock_live",
      JSON.stringify({ key: "user.a", name: "Wedding", swaps: { "acme.film": "acme.film@1.4.0", "acme.gone": "acme.gone@1.0.0" } }),
    );
    expect(Object.keys(await launch.read!())).toEqual(["acme.film"]);
    expect(JSON.parse(localStorage.getItem("sl_ws_lock_live")!).swaps).toEqual({ "acme.film": "acme.film@1.4.0" });
  });
});
