// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Small copies of RAWs kept on this computer, for editing while the photos' folder
// is away. The decode (cache-fill.ts) and the cache worker are faked.

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogPhoto } from "@/catalog/types";
import { photo } from "@/catalog/stored-edit.fixtures";

const h = vi.hoisted(() => ({
  native: true,
  project: { root: {} as object | null, keptOnThisComputer: true, folderAway: false },
  signal: new AbortController(),
  photos: [] as CatalogPhoto[],
  /** The cache's complete entries by key, and which are kept. */
  entries: new Map<string, { bytes: number; kept: boolean }>(),
  fills: [] as { id: string; keep: boolean }[],
  fill: (_photo: CatalogPhoto): "taken" | "refused" | "busy" | "nothing" => "taken",
  settled: [] as string[],
  metadataRead: [] as string[],
}));

const keyOf = (p: Pick<CatalogPhoto, "relPath" | "rotation" | "fileRevision">) =>
  `${p.relPath}${p.fileRevision ? `@${p.fileRevision}` : ""}:${p.rotation ?? 0}`;

vi.mock("@/project/native-fs", () => ({ isNativeFS: () => h.native }));
vi.mock("@/project/project-store", () => ({
  useProjectStore: { getState: () => h.project },
  projectPassSignal: () => h.signal.signal,
}));
vi.mock("@/state/catalog-store", () => ({
  useCatalogStore: { getState: () => ({ photos: h.photos, mergeRebuiltPhoto: () => {} }) },
}));
vi.mock("@/raw/photo-cache-key", () => ({
  photoCacheKey: (p: CatalogPhoto) => keyOf(p),
  isEarlierDecode: (key: string, p: CatalogPhoto) =>
    key.split(/[@:]/)[0] === p.relPath && key.split(":")[0] !== keyOf(p).split(":")[0],
  recallDecoderVerdicts: () => null,
}));
vi.mock("@/raw/raw-decoder", () => ({ rawDecodesAtOnce: () => 3, warmRawDecoder: async () => {} }));
vi.mock("@/raw/raw-cache", () => ({
  rawCacheGeneration: () => 1,
  cacheListing: async () => ({ done: new Set(), stale: new Set() }),
}));
vi.mock("@/raw/cache-bridge", () => ({
  workerKeep: async (keys: string[]) =>
    keys.filter((key) => {
      const entry = h.entries.get(key);
      if (entry) entry.kept = true;
      return entry !== undefined;
    }),
  workerKept: async () => ({
    here: [...h.entries].flatMap(([key, e]) => (e.kept ? [{ key, bytes: e.bytes }] : [])),
    elsewhere: { count: 2, bytes: 70 },
  }),
  workerDropKept: async () => {
    for (const [key, e] of [...h.entries]) if (e.kept) h.entries.delete(key);
  },
  workerDeleteCachedPreview: async (key: string) => void h.entries.delete(key),
}));
vi.mock("@/catalog/cache-fill", () => ({
  fillCacheEntry: async (p: CatalogPhoto, _generation: number, _signal: AbortSignal, keep: boolean) => {
    h.fills.push({ id: p.id, keep });
    const result = h.fill(p);
    if (result === "taken") h.entries.set(keyOf(p), { bytes: 40, kept: keep });
    return result;
  },
}));
vi.mock("@/catalog/load-image", () => ({ settleCameraMatch: async (p: CatalogPhoto) => void h.settled.push(p.id) }));
vi.mock("./import-passes", () => ({
  settlePendingMetadata: async (ids: string[]) =>
    void h.metadataRead.push(...h.photos.filter((p) => p.metadataPending && ids.includes(p.id)).map((p) => p.id)),
}));

import { makeOfflineCopies, offlineCopies, removeOfflineCopies } from "./offline-copies";

const raw = (id: string, over: Partial<CatalogPhoto> = {}): CatalogPhoto => ({
  ...photo(id),
  filename: `${id}.NEF`,
  relPath: `${id}.NEF`,
  fileHandle: {} as FileSystemFileHandle,
  ...over,
});

beforeEach(() => {
  h.native = true;
  h.project = { root: {}, keptOnThisComputer: true, folderAway: false };
  h.signal = new AbortController();
  h.photos = [raw("a"), raw("b"), raw("c")];
  h.entries = new Map();
  h.fills = [];
  h.fill = () => "taken";
  h.settled = [];
  h.metadataRead = [];
});

describe("makeOfflineCopies", () => {
  it("decodes the photos asked for into copies that are kept", async () => {
    const progress: [number, number][] = [];
    const made = await makeOfflineCopies(["a", "b"], { onProgress: (done, total) => progress.push([done, total]) });

    expect(made).toEqual({ made: ["a", "b"], failed: [], notRaw: [], full: false });
    expect(h.fills).toEqual([{ id: "a", keep: true }, { id: "b", keep: true }]);
    expect(progress).toEqual([[0, 2], [1, 2], [2, 2]]);
  });

  it("keeps a photo Develop already cached without decoding it, once it renders the same without its file", async () => {
    h.entries.set(keyOf(h.photos[0]), { bytes: 40, kept: false });
    expect(await makeOfflineCopies(["a"])).toMatchObject({ made: ["a"] });
    expect(h.fills).toEqual([]);
    expect(h.settled).toEqual(["a"]);
    expect(h.entries.get("a.NEF:0")?.kept).toBe(true);
  });

  it("makes one copy for a photo and its virtual copies", async () => {
    h.photos = [raw("a"), raw("a2", { relPath: "a.NEF", filename: "a.NEF", copyOf: "a" })];
    expect(await makeOfflineCopies(["a", "a2"])).toMatchObject({ made: ["a", "a2"] });
    expect(h.fills).toHaveLength(1);
  });

  it("says which photos aren't RAWs and which gave no copy", async () => {
    h.photos.push(raw("j", { filename: "j.jpg", relPath: "j.jpg" }), raw("gone", { fileHandle: null, missing: true }));
    h.fill = (p) => (p.id === "b" ? "nothing" : "taken");
    expect(await makeOfflineCopies(["a", "b", "j", "gone"])).toEqual({
      made: ["a"],
      failed: ["b", "gone"],
      notRaw: ["j"],
      full: false,
    });
  });

  it("reads what the import left pending first, as Develop needs it without the file", async () => {
    h.photos = [raw("a", { metadataPending: true }), raw("b")];
    await makeOfflineCopies(["a", "b"]);
    expect(h.metadataRead).toEqual(["a"]);
  });

  it("waits for a photo being decoded for Develop or the cache, keeping what that makes", async () => {
    vi.useFakeTimers();
    const asked = new Map<string, number>();
    h.fill = (p) => {
      const times = (asked.get(p.id) ?? 0) + 1;
      asked.set(p.id, times);
      if (p.id === "c") return "taken";
      if (p.id === "a" && times === 1) h.entries.set("a.NEF:0", { bytes: 40, kept: false });
      return p.id === "b" && times === 3 ? "taken" : "busy";
    };
    const progress: number[] = [];
    const making = makeOfflineCopies(["a", "b", "c"], { onProgress: (done) => progress.push(done) });
    await vi.advanceTimersByTimeAsync(10_000);
    vi.useRealTimers();

    expect(await making).toMatchObject({ made: ["a", "b", "c"], failed: [] });
    expect([...asked]).toEqual([["a", 1], ["b", 3], ["c", 1]]);
    expect(progress).toEqual([0, 1, 2, 3]);
  });

  it("stops and says so when the disk is full", async () => {
    h.photos = Array.from({ length: 9 }, (_, i) => raw(`p${i}`));
    h.fill = () => "refused";
    const made = await makeOfflineCopies(h.photos.map((p) => p.id));
    expect(made.full).toBe(true);
    expect(h.fills.length).toBeLessThan(9);
  });

  it("stops when asked, keeping the copies made", async () => {
    const stop = new AbortController();
    h.fill = () => {
      stop.abort();
      return "taken";
    };
    h.photos = Array.from({ length: 9 }, (_, i) => raw(`p${i}`));
    const { made, failed } = await makeOfflineCopies(h.photos.map((p) => p.id), { signal: stop.signal });
    expect(made.length).toBeLessThan(4);
    expect(failed).toEqual([]);
  });

  it("drops the copy of a photo as it was before it was turned", async () => {
    h.entries.set("a.NEF:0", { bytes: 40, kept: true });
    h.photos = [raw("a", { rotation: 90 })];
    await makeOfflineCopies(["a"]);
    expect([...h.entries.keys()]).toEqual(["a.NEF:90"]);
  });

  it("drops the copy of a photo's file as it was before it was read again, once the new one is made", async () => {
    h.entries.set("a.NEF:0", { bytes: 40, kept: true });
    h.entries.set("b.NEF:0", { bytes: 40, kept: true });
    h.photos = [raw("a", { fileRevision: "new.1" }), raw("b", { fileRevision: "new.1" })];
    h.fill = (p) => (p.id === "b" ? "nothing" : "taken");
    expect(await makeOfflineCopies(["a", "b"])).toMatchObject({ made: ["a"], failed: ["b"] });
    expect([...h.entries.keys()]).toEqual(["b.NEF:0", "a.NEF@new.1:0"]);
  });

  it.each([
    ["in the browser", () => void (h.native = false), /desktop app/],
    ["with no project open", () => void (h.project = { ...h.project, root: null }), /No project is open/],
    ["on a catalogue kept with the photos", () => void (h.project = { ...h.project, keptOnThisComputer: false }), /kept on this computer/],
    ["while the folder is away", () => void (h.project = { ...h.project, folderAway: true }), /isn't available/],
  ])("refuses %s", async (_when, set, why) => {
    set();
    await expect(makeOfflineCopies(["a"])).rejects.toThrow(why);
    expect(h.fills).toEqual([]);
  });
});

describe("offlineCopies and removeOfflineCopies", () => {
  it("tells which photos have a copy, turned since or not, and what they take", async () => {
    h.entries.set("a.NEF:0", { bytes: 40, kept: true });
    h.entries.set("b.NEF:0", { bytes: 30, kept: true });
    h.entries.set("c.NEF:0", { bytes: 30, kept: false });
    h.photos = [raw("a"), raw("a2", { relPath: "a.NEF", filename: "a.NEF", copyOf: "a" }), raw("b", { rotation: 90 }), raw("c")];
    expect(await offlineCopies()).toEqual({ ids: ["a", "a2", "b"], outdated: [], count: 2, bytes: 70, elsewhere: { count: 2, bytes: 70 } });
  });

  it("tells apart the photos whose copy was made before their file was read again", async () => {
    h.entries.set("a.NEF:0", { bytes: 40, kept: true });
    h.entries.set("b.NEF:0", { bytes: 30, kept: true });
    h.entries.set("b.NEF@new.1:0", { bytes: 30, kept: true });
    h.entries.set("c.NEF:0", { bytes: 30, kept: false });
    h.photos = ["a", "b", "c"].map((id) => raw(id, { fileRevision: "new.1" }));
    h.photos.push(raw("a2", { relPath: "a.NEF", filename: "a.NEF", copyOf: "a", fileRevision: "new.1" }));
    expect(await offlineCopies()).toMatchObject({ ids: ["b"], outdated: ["a", "a2"], count: 3 });
  });

  it("removes a photo's copy made before its file was read again too", async () => {
    h.entries.set("a.NEF:0", { bytes: 40, kept: true });
    h.photos = [raw("a", { fileRevision: "new.1" }), raw("b")];
    await removeOfflineCopies(["a"]);
    expect([...h.entries.keys()]).toEqual([]);
  });

  it("removes the copies of the photos named, and no cached one", async () => {
    h.entries.set("a.NEF:0", { bytes: 40, kept: true });
    h.entries.set("b.NEF:0", { bytes: 40, kept: true });
    h.entries.set("c.NEF:0", { bytes: 40, kept: false });
    await removeOfflineCopies(["a", "c"]);
    expect([...h.entries.keys()]).toEqual(["b.NEF:0", "c.NEF:0"]);
  });

  it("removes every copy of the project when none is named", async () => {
    h.entries.set("a.NEF:0", { bytes: 40, kept: true });
    h.entries.set("left.NEF:0", { bytes: 40, kept: true });
    h.entries.set("c.NEF:0", { bytes: 40, kept: false });
    await removeOfflineCopies();
    expect([...h.entries.keys()]).toEqual(["c.NEF:0"]);
  });
});
