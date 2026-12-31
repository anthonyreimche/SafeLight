// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NativeFsBridge } from "@/extensions/types";
import { MemoryFs, fsaDirectoryHandle } from "@/project/memory-fs.test-support";
import { encodeCacheEntry } from "./cache-encode";
import type { CacheRequest, CacheResponse } from "./cache-worker";

const h = vi.hoisted(() => ({ fs: null as NativeFsBridge | null }));

vi.mock("@/native/privileged", () => ({ privilegedFs: () => h.fs }));

/** Handles the fake host can clone, as a browser clones real File System
 *  Access handles. Anything else throws DataCloneError, like Electron's
 *  path-backed handles do. */
const browserHandles = new WeakSet<FileSystemDirectoryHandle>();

class FakeWorker {
  static last: FakeWorker | null = null;
  onmessage: ((e: MessageEvent<CacheResponse>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  readonly delivered: CacheRequest[] = [];
  readonly transfers: Transferable[][] = [];
  terminated = false;

  constructor() {
    FakeWorker.last = this;
    setTimeout(() =>
      this.onmessage?.(new MessageEvent("message", { data: { type: "ready" } })),
    );
  }

  postMessage(msg: CacheRequest, transfer: Transferable[] = []): void {
    if (msg.cmd === "setCacheDir" && msg.dir && !browserHandles.has(msg.dir))
      throw new DOMException("The handle could not be cloned.", "DataCloneError");
    this.delivered.push(msg);
    this.transfers.push(transfer);
  }

  terminate(): void {
    this.terminated = true;
  }
}

// Loaded ahead of the tests, so the first doesn't time what reading it in takes.
await import("./cache-bridge");

// The bridge keeps its worker in module scope, and native-fs brands handles
// with a module-local symbol, so both load fresh, together, for each case.
async function load() {
  vi.resetModules();
  const nativeFs = await import("@/project/native-fs");
  const bridge = await import("./cache-bridge");
  return { ...nativeFs, ...bridge };
}

async function delivered(): Promise<CacheRequest[]> {
  await vi.waitFor(() => expect(FakeWorker.last?.delivered.length).toBeGreaterThan(0));
  return FakeWorker.last?.delivered ?? [];
}

/** The worker's reply to a message the bridge sent. */
function answer(reply: CacheResponse): void {
  FakeWorker.last?.onmessage?.(new MessageEvent("message", { data: reply }));
}

beforeEach(() => {
  FakeWorker.last = null;
  h.fs = null;
  vi.stubGlobal("Worker", FakeWorker);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("setCacheDirOnWorker", () => {
  it("scopes the shared cache to the folder's path when its handle can't be cloned", async () => {
    h.fs = new MemoryFs("D:/A/.safelight/raw");
    const { nativeDirectoryHandle, setCacheDirOnWorker } = await load();

    setCacheDirOnWorker(nativeDirectoryHandle("D:/A/.safelight/raw"));

    expect(await delivered()).toEqual([
      { cmd: "setCacheDir", dir: null, scope: "D:/A/.safelight/raw" },
    ]);
  });

  // Every project's cache folder is named "raw", so the name can't tell two
  // projects apart: with no path, the worker must cache nothing at all.
  it("turns the cache off when an uncloneable handle has no path to scope by", async () => {
    const { setCacheDirOnWorker } = await load();
    const dir = fsaDirectoryHandle(new MemoryFs("/p/.safelight/raw"), "/p/.safelight/raw");

    setCacheDirOnWorker(dir);

    expect(await delivered()).toEqual([{ cmd: "setCacheDir", dir: null, scope: null }]);
  });

  it("hands a cloneable folder straight to the worker", async () => {
    const { setCacheDirOnWorker } = await load();
    const dir = fsaDirectoryHandle(new MemoryFs("/p/.safelight/raw"), "/p/.safelight/raw");
    browserHandles.add(dir);

    setCacheDirOnWorker(dir);

    expect(await delivered()).toEqual([{ cmd: "setCacheDir", dir, scope: "" }]);
  });

  it("uses the no-project scope when no folder is open", async () => {
    const { setCacheDirOnWorker } = await load();

    setCacheDirOnWorker(null);

    expect(await delivered()).toEqual([{ cmd: "setCacheDir", dir: null, scope: "" }]);
  });
});

describe("setCacheDirOnWorker when the worker is gone", () => {
  it("warns once, not once per folder", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { setCacheDirOnWorker } = await load();

    setCacheDirOnWorker(null);
    FakeWorker.last?.onerror?.({ message: "boom" } as ErrorEvent);
    await vi.waitFor(() => expect(warn).toHaveBeenCalledTimes(1));
    expect(warn.mock.calls[0].join(" ")).toContain("boom");

    setCacheDirOnWorker(null);
    FakeWorker.last?.onerror?.({ message: "boom" } as ErrorEvent);
    await new Promise((r) => setTimeout(r, 0));
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe("a worker that replaces a failed one", () => {
  async function respawned(first: FakeWorker | null): Promise<FakeWorker> {
    await vi.waitFor(() => expect(FakeWorker.last).not.toBe(first));
    const next = FakeWorker.last;
    if (!next) throw new Error("no worker");
    return next;
  }

  // Otherwise every request after a crash lands in the no-project scope: reads
  // miss and writes go to a space every project shares.
  it("is pointed at the project's folder before it serves anything", async () => {
    h.fs = new MemoryFs("D:/A/.safelight/raw");
    const { nativeDirectoryHandle, setCacheDirOnWorker, workerReadCachedPreview } = await load();
    setCacheDirOnWorker(nativeDirectoryHandle("D:/A/.safelight/raw"));
    await delivered();
    const first = FakeWorker.last;

    first?.onerror?.({ message: "boom" } as ErrorEvent);
    void workerReadCachedPreview("k", false);
    const next = await respawned(first);

    expect(first?.terminated).toBe(true);
    await vi.waitFor(() => expect(next.delivered).toHaveLength(2));
    expect(next.delivered[0]).toEqual({ cmd: "setCacheDir", dir: null, scope: "D:/A/.safelight/raw" });
    expect(next.delivered[1]).toMatchObject({ cmd: "read", key: "k" });
  });

  it("gets nothing extra when no folder was ever set", async () => {
    const { workerReadCachedPreview } = await load();
    workerReadCachedPreview("a", false).catch(() => {});
    await delivered();
    const first = FakeWorker.last;

    first?.onerror?.({ message: "boom" } as ErrorEvent);
    void workerReadCachedPreview("k", false);
    const next = await respawned(first);

    await vi.waitFor(() => expect(next.delivered.length).toBeGreaterThan(0));
    expect(next.delivered[0]).toMatchObject({ cmd: "read", key: "k" });
  });
});

describe("workerWriteCachedPreview", () => {
  it("says whether the worker stored the entry", async () => {
    const { workerWriteCachedPreview } = await load();
    const writing = workerWriteCachedPreview("k", new Float32Array(4), 1, 1, 3072);
    const [msg] = await delivered();
    if (msg.cmd !== "write") throw new Error("not a write");
    answer({ type: "write", id: msg.id, ok: false });
    expect(await writing).toBe(false);
  });

  it("sends an entry built off the main thread as it is, without copying the frame", async () => {
    const { workerWriteCachedPreview } = await load();
    const frame = new Float32Array(32 * 32 * 4);
    const entry = encodeCacheEntry(frame, 32, 32, 16);

    const writing = workerWriteCachedPreview("k", frame, 32, 32, 3072, entry);

    const [msg] = await delivered();
    expect(msg).toEqual({ cmd: "store", id: expect.any(Number), key: "k", entry });
    expect(FakeWorker.last?.transfers[0]).toEqual([entry.preview.data.buffer, entry.sample.data.buffer]);
    expect(frame.buffer.byteLength).toBeGreaterThan(0);
    if (msg.cmd !== "store") throw new Error("not a store");
    answer({ type: "write", id: msg.id, ok: true });
    expect(await writing).toBe(true);
  });
});

describe("workerReadCachedPreview", () => {
  it("asks for the sample only when told to, and hands the entry back whole", async () => {
    const { workerReadCachedPreview } = await load();
    const reading = workerReadCachedPreview("k", true);
    const [msg] = await delivered();
    expect(msg).toEqual({ cmd: "read", id: expect.any(Number), key: "k", sample: true });
    if (msg.cmd !== "read") throw new Error("not a read");
    const sample = { data: new Uint16Array(4), width: 1, height: 1, x: 2, y: 3, sourceWidth: 6, sourceHeight: 4 };
    answer({ type: "read", id: msg.id, data: new Uint16Array(8), width: 2, height: 1, full: { width: 6, height: 4 }, sample });
    expect(await reading).toEqual({ data: new Uint16Array(8), width: 2, height: 1, full: { width: 6, height: 4 }, sample });
  });

  it("is null for a miss", async () => {
    const { workerReadCachedPreview } = await load();
    const reading = workerReadCachedPreview("k", false);
    const [msg] = await delivered();
    if (msg.cmd !== "read") throw new Error("not a read");
    expect(msg.sample).toBe(false);
    answer({ type: "read", id: msg.id, data: null, width: 0, height: 0, full: null, sample: null });
    expect(await reading).toBeNull();
  });
});

describe("workerCachedKeys", () => {
  it("hands back each entry with whether it is complete", async () => {
    const { workerCachedKeys } = await load();
    const listing = workerCachedKeys();
    const [msg] = await delivered();
    if (msg.cmd !== "keys") throw new Error("not a listing");
    answer({ type: "keys", id: msg.id, entries: [{ key: "a", complete: true }, { key: "b", complete: false }] });
    expect(await listing).toEqual([{ key: "a", complete: true }, { key: "b", complete: false }]);
  });
});
