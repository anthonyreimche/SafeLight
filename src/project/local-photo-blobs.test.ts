// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Data an extension keeps on this computer only: where its files lie, which
// keys count as such from then on, and what was kept in blobs/ under the same
// key moving over, whole, whenever a move is cut short.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryFs } from "./memory-fs.test-support";
import { LocalPhotoBlobs } from "./local-photo-blobs";
import { nativeDirectoryHandle } from "./native-fs";
import { PhotoBlobs } from "./photo-blobs";
import type { NativeFsBridge } from "@/extensions/types";

const h = vi.hoisted(() => ({ fs: null as NativeFsBridge | null }));
vi.mock("@/native/privileged", () => ({ privilegedFs: () => h.fs }));

const SL = "D:/shoot/.safelight";
const KEY = "people.faces";
const bytes = (...n: number[]) => new Uint8Array(n);

let disk: MemoryFs;
beforeEach(() => {
  disk = new MemoryFs();
  h.fs = disk;
});

function project({ mayWrite = true, mayMove = true } = {}) {
  const sl = nativeDirectoryHandle(SL);
  const shared = new PhotoBlobs(sl);
  return { shared, local: new LocalPhotoBlobs(sl, shared, { mayWrite: () => mayWrite, mayMove: () => mayMove }) };
}
const has = (rel: string) => disk.exists(`${SL}/${rel}`);
const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

describe("photo data kept on this computer", () => {
  it("lies in a folder of its own, and its key is known in every later session", async () => {
    const { local, shared } = project();
    expect(await local.keys()).toEqual(new Set());
    await local.put("a", KEY, bytes(1, 2));
    expect(await local.get("a", KEY)).toEqual(bytes(1, 2));
    expect(await has(`local-blobs/a.${KEY}.bin`)).toBe(true);
    expect(await shared.listNames()).toEqual([]);
    await local.put("a", KEY, null);
    expect(await local.get("a", KEY)).toBeNull();
    expect(await has(`local-blobs/a.${KEY}.bin`)).toBe(false);
    expect(await project().local.keys()).toEqual(new Set([KEY]));
  });

  it("takes over what was kept in blobs/ under the key, and nothing else there", async () => {
    const before = project();
    await before.shared.put("a", KEY, bytes(1));
    await before.shared.put("b", KEY, bytes(2));
    await before.shared.put("a", "people.faces.old", bytes(3));
    await before.shared.put("a", "x.faces", bytes(4));
    // A move cut short: written here, not yet removed there; what is here is newer.
    await before.shared.put("c", KEY, bytes(5));
    await new PhotoBlobs(nativeDirectoryHandle(SL), "local-blobs").put("c", KEY, bytes(6));

    const { local, shared } = project();
    expect(await local.get("a", KEY)).toEqual(bytes(1));
    await vi.waitFor(async () => expect((await shared.listNames()).sort()).toEqual(["a.people.faces.old.bin", "a.x.faces.bin"]));
    expect(await Promise.all(["a", "b", "c"].map((id) => local.get(id, KEY)))).toEqual([bytes(1), bytes(2), bytes(6)]);
  });

  it("loses nothing to a read, write or delete while it moves over", async () => {
    const before = project();
    const ids = Array.from({ length: 40 }, (_, i) => `p${i}`);
    for (const [i, id] of ids.entries()) await before.shared.put(id, KEY, bytes(i));
    const { local, shared } = project();
    void local.put("p3", KEY, bytes(99));
    void local.put("p4", KEY, null);
    const read = await Promise.all(ids.map((id) => local.get(id, KEY)));
    expect(read).toEqual(ids.map((_, i) => (i === 3 ? bytes(99) : i === 4 ? null : bytes(i))));
    await vi.waitFor(async () => expect(await shared.listNames()).toEqual([]));
    expect(await Promise.all(ids.map((id) => local.get(id, KEY)))).toEqual(read);
  });

  it("is read where it lies, and moved by no window that mustn't", async () => {
    await project().shared.put("a", KEY, bytes(1));
    for (const who of [{ mayMove: false }, { mayWrite: false, mayMove: false }]) {
      const { local, shared } = project(who);
      expect(await local.get("a", KEY)).toEqual(bytes(1));
      await settled();
      expect(await shared.listNames()).toEqual([`a.${KEY}.bin`]);
      expect(await local.keys()).toEqual(new Set([KEY]));
    }
    // A read-only project gets no file of any kind.
    disk = new MemoryFs();
    h.fs = disk;
    await project({ mayWrite: false, mayMove: false }).local.get("a", KEY);
    await settled();
    expect(await has(`local-keys/${KEY}`)).toBe(false);
  });

  it("stores nothing, and says so, when its key can't be kept", async () => {
    const write = disk.write.bind(disk);
    vi.spyOn(disk, "write").mockImplementation(async (file, data) => {
      if (/local-keys/.test(file)) throw new Error("ENOSPC: disk full");
      return write(file, data);
    });
    const { local } = project();
    await expect(local.put("a", KEY, bytes(1))).rejects.toThrow("disk full");
    expect(await has(`local-blobs/a.${KEY}.bin`)).toBe(false);
  });

  it("can't name its keys when they can't be read", async () => {
    await project().local.put("a", KEY, bytes(1));
    vi.spyOn(disk, "list").mockRejectedValue(new Error("EBUSY: in use"));
    await expect(project().local.keys()).rejects.toThrow("EBUSY");
  });

  it("goes with its photos", async () => {
    const { local } = project();
    await local.put("a", KEY, bytes(1));
    await local.put("b", KEY, bytes(2));
    await local.deletePhotoBlobs(["a"]);
    expect([await local.get("a", KEY), await local.get("b", KEY)]).toEqual([null, bytes(2)]);
  });
});
