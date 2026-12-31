// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Entries the person asked to keep (offline copies) stay until they are removed:
// neither the cache's limit nor Clear cache takes them.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { scopedKey } from "./cache-keys";
import { FakeIndexedDB, startCacheWorker } from "./cache-worker.test-support";

const pixels = (w: number, h: number) => new Float32Array(w * h * 4).fill(0.25);
const scopeTo = (scope: string | null) => ({ cmd: "setCacheDir", dir: null, scope }) as const;
const write = (id: number, key: string, keep = false) =>
  ({ cmd: "write", id, key, data: pixels(2, 2), width: 2, height: 2, maxEdge: 4096, keep }) as const;

let idb: FakeIndexedDB;
let send: Awaited<ReturnType<typeof startCacheWorker>>["send"];

beforeEach(async () => {
  idb = new FakeIndexedDB();
  ({ send } = await startCacheWorker(idb));
  await send(scopeTo("/a"));
});
afterEach(() => vi.unstubAllGlobals());

async function evictTo(limit: number): Promise<void> {
  const { evictLeastRecentlyUsed } = await import("./cache-worker");
  const db = await new Promise<IDBDatabase>((resolve) => {
    const req = idb.open("safelight-raw-cache", 7) as unknown as IDBOpenDBRequest;
    req.onsuccess = () => resolve(req.result);
  });
  await evictLeastRecentlyUsed(db, limit);
}

describe("cache worker, entries kept", () => {
  it("keeps an entry written to be kept past the cache's limit, and doesn't count it against it", async () => {
    await send(write(1, "copy", true));
    await send(write(2, "cached"));
    const bytes = (idb.meta.get(scopedKey("/a", "cached")) as unknown as { bytes: number }).bytes;

    await evictTo(bytes);
    expect([...idb.rows.keys()]).toEqual([scopedKey("/a", "copy"), scopedKey("/a", "cached")]);

    await evictTo(0);
    expect([...idb.rows.keys()]).toEqual([scopedKey("/a", "copy")]);
  });

  it("keeps the entries already there, saying which it has", async () => {
    await send(write(1, "a"));
    await send({ cmd: "mark", id: 2, key: "marked", value: "strike" });

    expect(await send({ cmd: "keep", id: 3, keys: ["a", "marked", "absent"] })).toEqual({ type: "keep", id: 3, kept: ["a"] });

    await evictTo(0);
    expect(idb.rows.has(scopedKey("/a", "a"))).toBe(true);
  });

  it("doesn't call an entry from before 3.1.0 a copy to keep: it lacks the photo's size", async () => {
    await send(write(1, "old"));
    const row = idb.rows.get(scopedKey("/a", "old")) as { key: string; fullWidth?: number };
    delete row.fullWidth;

    expect(await send({ cmd: "keep", id: 2, keys: ["old"] })).toMatchObject({ kept: [] });
  });

  it("still keeps an entry the cache writes again", async () => {
    await send(write(1, "a", true));
    await send(write(2, "a"));
    await evictTo(0);
    expect(idb.rows.size).toBe(1);
  });

  it("keeps an entry through a read that stamps it as used", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: 1 });
    await send(write(1, "a", true));
    vi.setSystemTime(3 * 24 * 60 * 60 * 1000);
    await send({ cmd: "read", id: 2, key: "a", sample: false });
    await new Promise((resolve) => setTimeout(resolve, 5));
    vi.useRealTimers();
    expect(idb.meta.get(scopedKey("/a", "a"))).toMatchObject({ kept: true, usedAt: 3 * 24 * 60 * 60 * 1000 });
  });

  it("lists what every project keeps, telling this one's apart", async () => {
    await send(write(1, "a", true));
    await send(write(2, "cached"));
    await send(scopeTo("/b"));
    await send(write(3, "b", true));

    const reply = await send({ cmd: "kept", id: 4 });

    expect(reply).toMatchObject({ type: "kept", here: [{ key: "b" }], elsewhere: { count: 1 } });
    const { here, elsewhere } = reply as unknown as { here: { bytes: number }[]; elsewhere: { bytes: number } };
    expect(here[0].bytes).toBeGreaterThan(0);
    expect(elsewhere.bytes).toBe(here[0].bytes);
  });

  it("leaves kept entries when the cache is cleared", async () => {
    await send(write(1, "copy", true));
    await send(write(2, "cached"));
    await send({ cmd: "mark", id: 3, key: "marked", value: "strike" });

    expect(await send({ cmd: "clear", id: 4 })).toEqual({ type: "clear", id: 4, failed: 0 });

    expect([...idb.rows.keys()]).toEqual([scopedKey("/a", "copy")]);
    expect([...idb.meta.keys()]).toEqual([scopedKey("/a", "copy")]);
  });

  it("removes this project's kept entries, or every project's", async () => {
    await send(write(1, "a", true));
    await send(write(2, "cached"));
    await send(scopeTo("/b"));
    await send(write(3, "b", true));

    await send({ cmd: "dropKept", id: 4, everywhere: false });
    expect([...idb.rows.keys()]).toEqual([scopedKey("/a", "a"), scopedKey("/a", "cached")]);

    await send({ cmd: "dropKept", id: 5, everywhere: true });
    expect([...idb.rows.keys()]).toEqual([scopedKey("/a", "cached")]);
  });

  it("leaves a kept entry where a delete spares those, and takes any other", async () => {
    await send(write(1, "copy", true));
    await send(write(2, "cached"));
    await send({ cmd: "delete", id: 3, key: "copy", spareKept: true });
    await send({ cmd: "delete", id: 4, key: "cached", spareKept: true });
    expect([...idb.rows.keys()]).toEqual([scopedKey("/a", "copy")]);

    await send({ cmd: "delete", id: 5, key: "copy" });
    expect([...idb.rows.keys()]).toEqual([]);
  });

  it("reads only kept entries when asked to, as with the cache switched off", async () => {
    await send(write(1, "copy", true));
    await send(write(2, "cached"));
    expect(await send({ cmd: "read", id: 3, key: "copy", sample: false, keptOnly: true })).toMatchObject({ width: 2 });
    expect(await send({ cmd: "read", id: 4, key: "cached", sample: false, keptOnly: true })).toMatchObject({ data: null });
  });

  it("keeps nothing for a project with no scope", async () => {
    await send(scopeTo(null));
    expect(await send({ cmd: "keep", id: 1, keys: ["a"] })).toMatchObject({ kept: [] });
    expect(await send({ cmd: "kept", id: 2 })).toMatchObject({ here: [] });
  });
});
