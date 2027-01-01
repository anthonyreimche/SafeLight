// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The repair pass runs when a project opens, alongside the "Cache all"
// pre-decode, and a photo the user opens in Develop meanwhile must not wait for
// either. The decode chain is real from import-photos.ts down to libraw's
// decoder, which is faked: a decode it starts never finishes, so the place it
// took stays taken. Time is fake.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogPhoto } from "@/catalog/types";

vi.mock("@/catalog/exif", () => ({
  parseExif: async () => ({}),
  parseXmp: async () => ({}),
  parseExifDate: () => undefined,
}));

vi.mock("@/raw/raw-preview", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/raw/raw-preview")>()),
  extractRawPreview: async () => null,
  extractRawPreviewDecoded: async () => null,
}));

vi.mock("./import-thumb-task", () => ({ createThumbnail: async () => new Blob(["thumb"]) }));
vi.mock("./import-thumb-pool", () => ({ processThumb: async () => ({ ok: false }) }));

vi.mock("@/raw/raw-cache", () => ({
  librawMarkerId: () => "libraw",
  decoderMarkerId: () => "libraw",
  cachedKeys: async () => new Set<string>(),
  cacheListing: async () => ({ done: new Set<string>(), stale: new Set<string>() }),
  deleteCachedPreview: async () => {},
  hasDecodeMarker: async () => false,
  rawCacheKey: (rel: string, size: number, rot: number) => `${rel}:${size}:${rot}`,
  rawCacheGeneration: () => 1,
  writeCachedPreview: async () => {},
}));

vi.mock("@/state/settings-store", () => ({
  getSettings: () => ({ previewSource: "auto", thumbMaxEdge: 768, rawCacheEnabled: true }),
}));

vi.mock("@/catalog/storage", () => ({ catalogStorage: () => ({ putPhoto: async () => {} }) }));
vi.mock("@/state/catalog-store", () => ({ useCatalogStore: { getState: () => ({ photos: [] }) } }));

import { repairMissingPreviews } from "./import-photos";
import { LIBRAW_PLACES, startLibRawPlaces, stopFakeLibRaw, type HeldPlace } from "@/raw/fake-libraw.test-support";
import { rawPhoto } from "@/raw/raw-photo.test-support";

/** Lets every chain already under way run as far as it can. */
const settle = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(0);
};

/** A RAW imported without a preview, big enough for libraw to take on. */
const unrepairedRaw = (): CatalogPhoto =>
  rawPhoto("DSC_0001.NEF", { bytes: 2 * 1024 * 1024, width: 0, height: 0 });

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  stopFakeLibRaw();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a photo opened while previews are repaired", () => {
  it("still gets a decoder while the Cache all pre-decode holds its share", async () => {
    let repairDecodes = 0;
    const libraw = startLibRawPlaces({ others: () => repairDecodes++ });
    // The pre-decode at the most the decoder lets background work hold.
    const preDecode: HeldPlace[] = [];
    for (let i = 0; i < LIBRAW_PLACES - 1; i++) {
      const place = await libraw.take({ background: true });
      if (!place) throw new Error("no place taken");
      preDecode.push(place);
    }
    let repairEnded = false;
    void repairMissingPreviews([unrepairedRaw()], undefined, new AbortController().signal).then(
      () => {
        repairEnded = true;
      },
    );
    await settle();

    let opened = false;
    void libraw.take().then(() => {
      opened = true;
    });
    await settle();

    expect(opened).toBe(true);
    expect(repairEnded).toBe(false);
    expect(repairDecodes).toBe(0);

    // Its decode was waiting its turn, not given up: it takes the next
    // place the pre-decode lets go of.
    preDecode[0].release();
    await settle();
    expect(repairDecodes).toBe(1);
  });
});
