// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A cache entry holds its photo as it was turned when it was made. While the
// original is missing no new one can be, so a photo turned meanwhile is drawn from
// that entry, turned the rest of the way.

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CachedPreview } from "@/raw/cache-encode";
import type { CatalogPhoto } from "./types";

const h = vi.hoisted(() => ({ entries: new Map<string, unknown>(), reads: [] as string[], extract: vi.fn() }));

vi.mock("@/raw/raw-cache", () => ({
  rawCacheKey: (rel: string, size: number, rot: number) => `${rel}:${size}:${rot}`,
  rawCacheGeneration: () => 0,
  readCachedPreview: async (key: string) => {
    h.reads.push(key);
    return h.entries.get(key) ?? null;
  },
  writeCachedPreview: async () => true,
  hasDecodeMarker: async () => false,
  markDecode: async () => {},
}));
vi.mock("@/state/settings-store", () => ({ getSettings: () => ({ rawCacheMaxEdge: 3072 }) }));
vi.mock("./decode-learned", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./decode-learned")>()),
  rememberLearned: () => {},
}));

import { loadPhotoImage } from "./load-image";

const photo = (extra: Partial<CatalogPhoto> = {}): CatalogPhoto => ({
  id: "p1",
  filename: "a.NEF",
  relPath: "a.NEF",
  folder: "",
  directoryHandle: null,
  fileHandle: null,
  thumbnailBlob: null,
  thumbnailUrl: null,
  width: 3,
  height: 2,
  fileSize: 4,
  mimeType: "",
  rating: 0,
  colorLabel: "none",
  flag: "none",
  rotation: 0,
  keywords: [],
  dateCreated: 0,
  dateImported: 0,
  exif: {},
  missing: true,
  ...extra,
});

/** 3 × 2 pixels numbered 1 to 6 in their red. */
const entry = (): CachedPreview => ({
  data: Uint16Array.from([1, 2, 3, 4, 5, 6].flatMap((n) => [n, 0, 0, 9])),
  width: 3,
  height: 2,
  full: { width: 6, height: 4 },
  sample: { data: new Uint16Array(4), width: 1, height: 1, x: 0, y: 0, sourceWidth: 6, sourceHeight: 4 },
});

const reds = (data: Uint16Array) => [...data].filter((_, i) => i % 4 === 0);

beforeEach(() => {
  h.entries = new Map();
  h.reads = [];
});

describe("a missing photo turned since its cache entry was made", () => {
  it("is drawn from the entry, turned the rest of the way", async () => {
    h.entries.set("a.NEF:4:0", entry());

    const image = await loadPhotoImage(photo({ rotation: 90 }), { sample: true });

    expect(image).toMatchObject({ kind: "float16", width: 2, height: 3, fullWidth: 4, fullHeight: 6 });
    if (image?.kind !== "float16") throw new Error("not the entry");
    expect(reds(image.data)).toEqual([4, 1, 5, 2, 6, 3]);
    expect(image.sample).toBeUndefined();
  });

  it("keeps its full frame on a half turn", async () => {
    h.entries.set("a.NEF:4:90", entry());
    const image = await loadPhotoImage(photo({ rotation: 270 }));
    expect(image).toMatchObject({ kind: "float16", width: 3, height: 2, fullWidth: 6, fullHeight: 4 });
    if (image?.kind !== "float16") throw new Error("not the entry");
    expect(reds(image.data)).toEqual([6, 5, 4, 3, 2, 1]);
  });

  it("is left to its preview when the entry is smaller than was asked for", async () => {
    h.entries.set("a.NEF:4:0", entry());
    expect(await loadPhotoImage(photo({ rotation: 90 }), { minEdge: 100 })).toBeNull();
  });

  it("looks for no turned entry while the original is there", async () => {
    await loadPhotoImage(photo({ rotation: 90, missing: undefined }));
    expect(h.reads).toEqual(["a.NEF:4:90"]);
  });
});
