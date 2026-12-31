// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Which files a project's open takes for saved again while it was closed, from
// the sizes and times its listing gave (#496), and what it does about them.

import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  photos: [] as CatalogPhoto[],
  stored: [] as CatalogPhoto[],
  reads: [] as { ids: string[]; options: unknown }[],
}));

vi.mock("@/project/native-fs", () => ({
  nativeSizeOf: (handle: { size?: number } | null) => handle?.size,
  nativeModifiedOf: (handle: { modified?: number } | null) => handle?.modified,
}));
vi.mock("@/state/catalog-store", () => ({
  photoById: (photos: CatalogPhoto[], id: string) => photos.find((p) => p.id === id),
  useCatalogStore: {
    getState: () => ({
      photos: h.photos,
      relocatePhotos: async (updated: CatalogPhoto[]) => void h.stored.push(...updated),
    }),
  },
}));
vi.mock("./read-files-again", () => ({
  readFilesAgain: async (photos: CatalogPhoto[], _signal: unknown, options: unknown) => {
    h.reads.push({ ids: photos.map((p) => p.id), options });
    return { ok: photos.length, failed: 0 };
  },
}));

import { resizedRevision } from "@/catalog/file-revision";
import type { CatalogPhoto } from "@/catalog/types";
import { rawPhoto } from "@/raw/raw-photo.test-support";
import { CHECKS_PER_OPEN, changesWhileClosed, refreshChangedFiles } from "./changed-files";

const READ = Date.UTC(2026, 5, 1, 12);
const HOUR = 3_600_000;

/** A photo read when its file was written at READ, whose listing now gives `modified`. */
function photo(id: string, modified = READ, over: Partial<CatalogPhoto> = {}): CatalogPhoto {
  const base = rawPhoto(`${id}.NEF`);
  const record: CatalogPhoto = { ...base, id, folder: "", fileSize: 64, dateImported: READ + HOUR, fileModified: READ, ...over };
  return { ...record, fileHandle: { size: 64, modified } as unknown as FileSystemFileHandle, ...("fileHandle" in over ? { fileHandle: over.fileHandle! } : {}) };
}
const many = (n: number, make: (i: number) => CatalogPhoto) => Array.from({ length: n }, (_, i) => make(i));
const ids = (photos: CatalogPhoto[]) => photos.map((p) => p.id);
const found = (photos: CatalogPhoto[]) => {
  const { resaved, touched, restamped } = changesWhileClosed(photos);
  return { resaved: ids(resaved), touched: ids(touched), restamped: ids(restamped) };
};
const NONE = { resaved: [], touched: [], restamped: [] };

beforeEach(() => {
  h.photos = [];
  h.stored = [];
  h.reads = [];
});

describe("changesWhileClosed", () => {
  it("finds nothing in files as they were read, or listed without a time", () => {
    const listless = photo("web", READ, { fileHandle: {} as FileSystemFileHandle });
    expect(found([photo("a"), photo("gone", READ, { fileHandle: null }), listless])).toEqual(NONE);
  });

  it("takes a file the open found at another size for saved again, until it is read", () => {
    const resized = { fileRevision: resizedRevision(64), fileModified: undefined };
    expect(found([photo("a"), photo("b", READ + HOUR, resized)])).toEqual({ ...NONE, resaved: ["b"] });
    expect(found([photo("b", READ, { fileRevision: resizedRevision(64) })])).toEqual(NONE);
  });

  it("has a file of the same size and another time looked into, whether later or earlier", () => {
    const changed = [photo("late", READ + 70_000), photo("b"), photo("early", READ - 70_000)];
    expect(found(changed)).toEqual({ ...NONE, touched: ["late", "early"] });
  });

  it("compares a photo from an earlier version with its import", () => {
    const old = { fileModified: undefined };
    expect(found([photo("a", READ, old), photo("b", READ + 2 * HOUR, old)])).toEqual({ ...NONE, touched: ["b"] });
  });

  it("looks into one file once, whatever copies share it", () => {
    const at = READ + 70_000;
    expect(found([photo("a", at), photo("copy", at, { copyOf: "a" })]).touched).toEqual(["a"]);
  });

  it("takes many files moved by the same whole hours for a clock's change, but not the one beside them", () => {
    const shifted = many(40, (i) => photo(`p${i}`, READ - HOUR + (i % 3) * 700));
    const plan = found([...shifted, photo("edited", READ + 70_000)]);
    expect(plan).toEqual({ ...NONE, touched: ["edited"], restamped: ids(shifted) });
  });

  it("looks into a few files moved by whole hours", () => {
    expect(found([photo("a", READ + HOUR), ...many(5, (i) => photo(`p${i}`))]).touched).toEqual(["a"]);
  });

  // A folder copied, restored or synced again: new times throughout.
  it("looks into no more than a few files of a folder touched as a whole, the latest first", () => {
    const touched = many(3000, (i) => photo(`p${i}`, READ + HOUR + i * 61_000, { fileHash: "aa" }));
    const plan = found(touched);
    expect(plan.touched).toHaveLength(CHECKS_PER_OPEN);
    expect(plan.touched[0]).toBe("p2999");
    expect(plan.restamped).toEqual([]);
  });

  it("leaves the photos of such a folder as they are when nothing tells what their files held", () => {
    const touched = many(30, (i) => photo(`p${i}`, READ + HOUR + i * 61_000, { folder: "trip" }));
    const others = many(200, (i) => photo(`q${i}`));
    expect(found([...touched, ...others])).toEqual({ ...NONE, restamped: ids(touched) });
  });

  it("judges small folders by the project they are in", () => {
    const touched = many(60, (i) => photo(`p${i}`, READ + HOUR + i * 61_000, { folder: `day ${i % 12}` }));
    expect(found(touched)).toEqual({ ...NONE, restamped: ids(touched) });
  });

  it("looks into files touched here and there in a big folder", () => {
    const touched = many(25, (i) => photo(`p${i}`, READ + HOUR + i * 61_000));
    const others = many(200, (i) => photo(`q${i}`));
    expect(found([...touched, ...others]).touched).toHaveLength(25);
  });

  it("plans a project of ten thousand photos in no time", () => {
    const photos = many(10_000, (i) => photo(`p${i}`, READ + (i % 2) * (HOUR + i * 61_000), { folder: `f${i % 50}` }));
    const started = performance.now();
    changesWhileClosed(photos);
    expect(performance.now() - started).toBeLessThan(250);
  });
});

describe("refreshChangedFiles", () => {
  it("reads the resized files, then those whose contents may be the same, in the background", async () => {
    const resaved = photo("a", READ, { fileRevision: resizedRevision(64), fileModified: undefined });
    const touched = photo("b", READ + 70_000);
    await refreshChangedFiles(changesWhileClosed([resaved, touched, photo("c")]));
    expect(h.reads).toEqual([
      { ids: ["a"], options: { background: true } },
      { ids: ["b"], options: { background: true, ifChanged: true } },
    ]);
    expect(h.stored).toEqual([]);
  });

  it("keeps the new times of files a clock moved, on them and their copies as the catalogue holds them, and reads none", async () => {
    const at = READ + HOUR;
    const photos = many(30, (i) => photo(`p${i}`, at));
    const copy = photo("copy", at, { copyOf: "p0" });
    h.photos = [...photos.map((p) => ({ ...p, rating: 4 })), copy];
    await refreshChangedFiles(changesWhileClosed([...photos, copy]));
    expect(h.reads).toEqual([]);
    expect(h.stored).toHaveLength(31);
    expect(h.stored[0]).toMatchObject({ id: "p0", rating: 4, fileModified: at });
  });

  it("does nothing for a project left meanwhile", async () => {
    const left = AbortSignal.abort();
    await refreshChangedFiles(changesWhileClosed([photo("b", READ + 70_000)]), left);
    expect(h.reads).toEqual([]);
  });
});
