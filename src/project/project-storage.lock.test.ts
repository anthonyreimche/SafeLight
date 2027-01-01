// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The writer lock ProjectStorage.open takes on a catalogue (storage-options), so
// the app and `slu` never write one catalog.json at once: the real storage over
// the desktop fs bridge and its lock files, on temp folders.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NativeFsBridge } from "@/extensions/types";
import { createFsBridge } from "../../electron/fs-bridge.cjs";
import { REFRESH_MS, STALE_MS } from "../../electron/file-lock.cjs";

const h = vi.hoisted(() => ({ fs: null as NativeFsBridge | null }));

vi.mock("@/native/privileged", () => ({ privilegedFs: () => h.fs }));
vi.mock("@/state/settings-store", () => ({
  getSettings: () => ({
    persistPreviews: true,
    thumbMaxEdge: 768,
    catalogLocation: "in-folder",
    externalCatalogDir: "",
  }),
}));

import { LOCK_CHECK_MS, ProjectStorage, onLockLost, type ProjectStorageDeps } from "./project-storage";
import { ProjectHeldElsewhereError, ProjectLockedError, type StorageOpenOptions } from "./storage-options";
import { nativeDirectoryHandle } from "./native-fs";

class FakeChannel {
  postMessage(message: unknown): void {
    structuredClone(message);
  }
  addEventListener(): void {}
  removeEventListener(): void {}
  close(): void {}
}

let temp: string;
let project: string;
let workingDir: string;
let lockFile: string;
let bridge: NativeFsBridge;
const storages: ProjectStorage[] = [];

const writer = {
  write: async (file: string, data: Uint8Array) => {
    await fs.promises.mkdir(path.dirname(file), { recursive: true });
    await fs.promises.writeFile(file, data);
  },
};

const deps: ProjectStorageDeps = {
  isSupportedName: (name) => /\.jpe?g$/i.test(name),
  importPhoto: async () => null,
  buildPreviewBlob: async () => null,
  persistPreviews: () => true,
  emitPhotoImport: async () => null,
};

const holder = () => JSON.parse(fs.readFileSync(lockFile, "utf8")) as { app: string; token: string };

async function open(options?: StorageOpenOptions) {
  const opened = await ProjectStorage.open(
    nativeDirectoryHandle(project),
    deps,
    undefined,
    undefined,
    undefined,
    undefined,
    options,
  );
  storages.push(opened.storage);
  return opened;
}

async function closeAll() {
  for (const storage of storages.splice(0)) {
    storage.close();
    await storage.released();
  }
}

beforeEach(() => {
  temp = fs.mkdtempSync(path.join(os.tmpdir(), "safelight-lock-"));
  project = path.join(temp, "shoot");
  workingDir = path.join(project, ".safelight");
  lockFile = path.join(workingDir, "writer.lock");
  fs.mkdirSync(workingDir, { recursive: true });
  fs.writeFileSync(path.join(project, "a.jpg"), "A");
  fs.writeFileSync(
    path.join(workingDir, "catalog.json"),
    JSON.stringify({
      version: 2,
      id: "cat-1",
      photos: [{ id: "a", relPath: "a.jpg", filename: "a.jpg", folder: "", fileSize: 1 }],
      edits: [],
    }),
  );
  bridge = {
    ...createFsBridge({ userData: path.join(temp, "userData"), writer }),
    pickDirectory: async () => null,
    reveal: async () => false,
  };
  h.fs = bridge;
  vi.stubGlobal("BroadcastChannel", FakeChannel);
});

afterEach(async () => {
  await closeAll();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fs.rmSync(temp, { recursive: true, force: true });
});

describe("the writer lock", () => {
  it("is taken by the app's open and given back once it has closed", async () => {
    const opened = await open();

    expect(holder().app).toBe("safelight");
    opened.storage.close();
    await opened.storage.released();

    expect(fs.existsSync(lockFile)).toBe(false);
  });

  it("is given back by the flush of a window that is closing", async () => {
    const opened = await open();
    await opened.storage.putPhoto({ ...opened.photos[0], rating: 4 });

    await opened.storage.flush({ unloading: true });

    expect(fs.existsSync(lockFile)).toBe(false);
    expect(fs.readFileSync(path.join(workingDir, "catalog.json"), "utf8")).toContain('"rating":4');
  });

  it("is kept through a close that is called off, and given back once the page really leaves", async () => {
    vi.stubGlobal("window", new EventTarget());
    const opened = await open();
    await opened.storage.putPhoto({ ...opened.photos[0], rating: 4 });

    await opened.storage.flush({ unloading: true });

    expect(fs.readFileSync(path.join(workingDir, "catalog.json"), "utf8")).toContain('"rating":4');
    expect(holder().app).toBe("safelight");
    window.dispatchEvent(new Event("pagehide"));
    await vi.waitFor(() => expect(fs.existsSync(lockFile)).toBe(false));
  });

  it("is given back as the page leaves after a flush with nothing to write", async () => {
    vi.stubGlobal("window", new EventTarget());
    const opened = await open();

    await opened.storage.flush({ unloading: true });

    expect(holder().app).toBe("safelight");
    window.dispatchEvent(new Event("pagehide"));
    await vi.waitFor(() => expect(fs.existsSync(lockFile)).toBe(false));
  });

  it("fails an open asked to fail while the app holds it", async () => {
    const held = await bridge.lockProject!(workingDir, "safelight");

    const failed = open({ recordsOnly: true, lock: { owner: "slu", whenHeld: "fail", waitMs: 0 } });

    await expect(failed).rejects.toBeInstanceOf(ProjectLockedError);
    await expect(failed).rejects.toMatchObject({ heldBy: { app: "safelight" } });
    expect(held.ok && holder().token === held.token).toBe(true);
  });

  it("waits for `slu` to let go", async () => {
    const held = await bridge.lockProject!(workingDir, "slu");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    setTimeout(() => void bridge.releaseProjectLock!(workingDir, held.ok ? held.token : ""), 300);

    const started = Date.now();
    await open({ recordsOnly: true, lock: { owner: "safelight", whenHeld: "wait-then-take", waitMs: 3000 } });

    expect(Date.now() - started).toBeGreaterThanOrEqual(250);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(holder().app).toBe("safelight");
    expect(warn).not.toHaveBeenCalled();
  });

  it("takes it over from `slu` once the wait runs out, with a warning", async () => {
    await bridge.lockProject!(workingDir, "slu");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const started = Date.now();
    await open({ recordsOnly: true, lock: { owner: "safelight", whenHeld: "wait-then-take", waitMs: 400 } });

    expect(Date.now() - started).toBeGreaterThanOrEqual(380);
    expect(holder().app).toBe("safelight");
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/slu/));
  });

  it("is taken over at once from the app's own earlier copy", async () => {
    await bridge.lockProject!(workingDir, "safelight");
    const tried = vi.spyOn(bridge, "lockProject");

    const opened = await open();

    // Refused, then taken over: one that waits for its holder asks every LOCK_POLL_MS.
    expect(tried).toHaveBeenCalledTimes(2);
    opened.storage.close();
    await opened.storage.released();
    expect(fs.existsSync(lockFile)).toBe(false);
  });

  describe("held by Safelight on another computer", () => {
    const elsewhere = (over: object = {}) =>
      fs.writeFileSync(
        lockFile,
        JSON.stringify({
          app: "safelight", pid: 4321, host: "studio-mac", machine: "darwin",
          since: Date.now(), refreshedAt: Date.now(), token: "theirs", ...over,
        }),
      );

    it("isn't taken: the open stops at once, saying who holds it", async () => {
      elsewhere();
      const tried = vi.spyOn(bridge, "lockProject");

      const failed = open();

      await expect(failed).rejects.toBeInstanceOf(ProjectHeldElsewhereError);
      await expect(failed).rejects.toMatchObject({ heldBy: { host: "studio-mac" }, holder: "other-computer", externalPath: null });
      expect(tried).toHaveBeenCalledTimes(1);
      expect(holder().token).toBe("theirs");
    });

    it("isn't taken from another system on this computer that answers the same host name", async () => {
      elsewhere({ host: os.hostname(), machine: "linux:another-distribution", pid: process.pid });

      await expect(open()).rejects.toMatchObject({ holder: "other-system" });
      expect(holder().token).toBe("theirs");
    });

    it("is taken when the person chose to open anyway, and the take is logged with the computer's name", async () => {
      elsewhere();
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

      await open({ lock: { owner: "safelight", whenHeld: "wait-then-take", waitMs: 3000, takeFromElsewhere: true } });

      expect(holder().app).toBe("safelight");
      expect(holder().token).not.toBe("theirs");
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/studio-mac/));
    });

    it("is taken over as before once nobody has refreshed it for a while", async () => {
      elsewhere({ refreshedAt: Date.now() - STALE_MS - 60_000 });
      const old = new Date(Date.now() - STALE_MS - 60_000);
      fs.utimesSync(lockFile, old, old);
      vi.spyOn(console, "warn").mockImplementation(() => {});

      await open();

      expect(holder().token).not.toBe("theirs");
    });

    it("fails `slu` as before", async () => {
      elsewhere();

      const failed = open({ recordsOnly: true, lock: { owner: "slu", whenHeld: "fail", waitMs: 0 } });

      await expect(failed).rejects.toBeInstanceOf(ProjectLockedError);
      await expect(failed).rejects.not.toBeInstanceOf(ProjectHeldElsewhereError);
    });
  });

  it("isn't taken by a pop-out window, nor by a bridge without it", async () => {
    vi.stubGlobal("location", { search: "?detached=library" });
    await open();
    expect(fs.existsSync(lockFile)).toBe(false);
    await closeAll();
    vi.unstubAllGlobals();
    vi.stubGlobal("BroadcastChannel", FakeChannel);

    const { lockProject: _l, refreshProjectLock: _r, releaseProjectLock: _u, ...older } = bridge;
    h.fs = older;
    await open();
    expect(fs.existsSync(lockFile)).toBe(false);
  });

  it("is kept fresh while open, as often as `slu` refreshes its locks, and the refresh stops on close", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const refresh = vi.spyOn(bridge, "refreshProjectLock");
    const opened = await open({ recordsOnly: true });

    vi.advanceTimersByTime(REFRESH_MS - 1);
    expect(refresh).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    opened.storage.close();
    await opened.storage.released();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(STALE_MS);

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(fs.existsSync(lockFile)).toBe(false);
  });
});

describe("a writer lock Safelight on another computer took over (Open anyway there)", () => {
  const catalogue = () => fs.readFileSync(path.join(workingDir, "catalog.json"), "utf8");
  /** What the other computer does as it opens anyway: replaces the lock with its
   *  own, and saves its catalogue. */
  const takeOver = () => {
    fs.rmSync(lockFile, { force: true });
    fs.writeFileSync(
      lockFile,
      JSON.stringify({
        app: "safelight", pid: 4321, host: "studio-mac", machine: "darwin",
        since: Date.now(), refreshedAt: Date.now(), token: "theirs",
      }),
    );
    fs.writeFileSync(
      path.join(workingDir, "catalog.json"),
      JSON.stringify({
        version: 2,
        id: "cat-1",
        photos: [{ id: "a", relPath: "a.jpg", filename: "a.jpg", folder: "", fileSize: 1, rating: 1 }],
        edits: [],
      }),
    );
  };
  const lost = vi.fn();
  let stopHearing: () => void = () => {};

  beforeEach(() => {
    lost.mockReset();
    stopHearing = onLockLost(lost);
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => stopHearing());

  it("is noticed within a check, which tells the window and leaves their lock alone", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const opened = await open({ recordsOnly: true });
    takeOver();

    vi.advanceTimersByTime(LOCK_CHECK_MS);

    await vi.waitFor(() => expect(lost).toHaveBeenCalledWith(opened.storage));
    expect(lost).toHaveBeenCalledOnce();
    expect(holder().token).toBe("theirs");
  });

  it("is checked often enough to be noticed in under a minute", () => {
    expect(LOCK_CHECK_MS).toBeLessThanOrEqual(60_000);
    expect(LOCK_CHECK_MS).toBeLessThan(REFRESH_MS);
  });

  it("is checked by reading it: nothing is written to a lock still this window's", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const refresh = vi.spyOn(bridge, "refreshProjectLock");
    await open({ recordsOnly: true });
    const before = fs.readFileSync(lockFile, "utf8");

    vi.advanceTimersByTime(LOCK_CHECK_MS * 3);
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(refresh).not.toHaveBeenCalled();
    expect(fs.readFileSync(lockFile, "utf8")).toBe(before);
    expect(lost).not.toHaveBeenCalled();
  });

  it("stops this window writing the shared catalogue at its next save, before any check", async () => {
    const opened = await open();
    takeOver();

    await opened.storage.putPhoto({ ...opened.photos[0], rating: 5 });
    await opened.storage.flush();

    expect(catalogue()).toContain('"rating":1');
    expect(catalogue()).not.toContain('"rating":5');
    expect(lost).toHaveBeenCalledWith(opened.storage);
  });

  it("writes nothing more once noticed, and the window's open stays open", async () => {
    const opened = await open();
    takeOver();
    await opened.storage.putPhoto({ ...opened.photos[0], rating: 5 });
    await opened.storage.flush();

    await opened.storage.putPhoto({ ...opened.photos[0], rating: 3 });
    await expect(opened.storage.flush()).resolves.toBeUndefined();

    expect(catalogue()).toContain('"rating":1');
    expect(lost).toHaveBeenCalledOnce();
  });

  it("hands the catalogue as this window holds it to a catalogue kept on this computer", async () => {
    const opened = await open();
    takeOver();
    await opened.storage.putPhoto({ ...opened.photos[0], rating: 5 });
    await opened.storage.flush();
    const kept = path.join(temp, "kept");
    fs.mkdirSync(kept);

    await opened.storage.writeCatalogTo(nativeDirectoryHandle(kept));

    expect(fs.readFileSync(path.join(kept, "catalog.json"), "utf8")).toContain('"rating":5');
    expect(catalogue()).not.toContain('"rating":5');
  });
});
