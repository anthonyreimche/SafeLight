// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The pass over a project from before 3.3.1: each TIFF, PNG and netpbm file gets its reading.
// An edited photo whose file reads otherwise now keeps the older one, so its
// edits look as they did; every other photo takes the current one, with a new
// grid preview where the reading shows. Files, codes and probes are real; bitmaps
// carry their size.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CURRENT_FILE_READING, LEGACY_FILE_READING } from "@/catalog/file-reading";
import { installMemoryStorage, photo as fixture, snapshot } from "@/catalog/stored-edit.fixtures";
import { catalogStorage, setCatalogStorage } from "@/catalog/storage";
import type { CatalogPhoto } from "@/catalog/types";
import { encodePng16 } from "@/modules/export/png16";
import { encodeTiff } from "@/modules/export/tiff";
import { startCarriedDecoders, stopCarriedDecoders } from "@/raw/carried-decoders.test-support";
import { buildIccProfile } from "@/rendering/color-space";
import { useCatalogStore, type RebuiltChange } from "@/state/catalog-store";

vi.mock("@/native/privileged", () => ({ privilegedFs: () => null }));
vi.mock("@/state/broadcast", () => ({ broadcast: vi.fn(), onBroadcast: () => () => {}, WINDOW_ID: "test-window" }));
vi.mock("@/state/edited-thumbnail", () => ({ regenerateEditedThumbnail: vi.fn(), refreshStoredThumbnails: vi.fn() }));

import { settleFileReadings } from "./import-passes";

const RGBA16 = Uint16Array.from({ length: 4 * 2 * 4 }, (_, i) => i * 999);
const tiff = (bitDepth: 8 | 16, space?: "srgb" | "prophoto-rgb") =>
  encodeTiff(bitDepth === 16 ? RGBA16 : Uint8Array.from(RGBA16, (v) => v >> 8), 4, 2, {
    bitDepth,
    icc: space && buildIccProfile(space),
  }).slice();

let reads = 0;

function photo(name: string, data: BlobPart, over: Partial<CatalogPhoto> = {}): CatalogPhoto {
  const file = new File([data], name);
  const handle = {
    kind: "file",
    name,
    getFile: async () => {
      reads++;
      return file;
    },
  } as FileSystemFileHandle;
  return { ...fixture(name), filename: name, relPath: name, fileHandle: handle, ...over };
}

async function settle(photos: CatalogPhoto[], ...edited: string[]): Promise<Map<string, RebuiltChange>> {
  installMemoryStorage(
    ...edited.map((photoId) => ({ photoId, stack: [snapshot("Exposure", { exposure: 1 })], currentIndex: 0 })),
  );
  useCatalogStore.setState({ photos });
  const changes = new Map<string, RebuiltChange>();
  await settleFileReadings(photos, (p, change) => changes.set(p.id, change));
  return changes;
}

beforeEach(async () => {
  await startCarriedDecoders();
  reads = 0;
  vi.stubGlobal("ImageData", class {
    width: number;
    height: number;
    constructor(_data: Uint8ClampedArray, width: number, height: number) {
      this.width = width;
      this.height = height;
    }
  });
  vi.stubGlobal("createImageBitmap", async ({ width, height }: ImageData) => ({ width, height, close() {} }));
  vi.stubGlobal("OffscreenCanvas", class {
    getContext = () => ({ translate() {}, rotate() {}, drawImage() {} });
    convertToBlob = async () => new Blob(["preview"]);
  });
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:new");
});

afterEach(() => {
  stopCarriedDecoders();
  setCatalogStorage(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("settleFileReadings", () => {
  it.each([
    ["16-bit", tiff(16)],
    ["8-bit with a ProPhoto profile", tiff(8, "prophoto-rgb")],
  ])("reads an unedited %s TIFF in full from now on, and draws its preview again", async (_, data) => {
    const changes = await settle([photo("a.tif", data)]);

    expect(changes.get("a.tif")).toMatchObject({ fileReading: CURRENT_FILE_READING, thumbnailBlob: expect.any(Blob) });
  });

  it("keeps an edited one on the older reading, its preview untouched", async () => {
    const png = await encodePng16(RGBA16, 4, 2, {});
    const changes = await settle([photo("a.tif", tiff(16)), photo("b.png", png)], "a.tif", "b.png");

    expect([...changes.values()]).toEqual([{ fileReading: LEGACY_FILE_READING }, { fileReading: LEGACY_FILE_READING }]);
  });

  it("does the same for a 16-bit netpbm file, which has the two readings too", async () => {
    const ppm = (white: number) => new Blob([`P5 4 2 ${white}\n`, new Uint8Array(16)]);
    const changes = await settle([photo("a.pgm", ppm(65535)), photo("b.ppm", ppm(65535)), photo("c.pnm", ppm(255))], "a.pgm", "c.pnm");

    expect(changes.get("a.pgm")).toEqual({ fileReading: LEGACY_FILE_READING });
    expect(changes.get("b.ppm")).toMatchObject({ fileReading: CURRENT_FILE_READING, thumbnailBlob: expect.any(Blob) });
    expect(changes.get("c.pnm")).toEqual({ fileReading: CURRENT_FILE_READING });
  });

  it("leaves alone, edited or not, the look of a file that reads the same either way", async () => {
    const changes = await settle(
      [photo("a.tif", tiff(8)), photo("b.tif", tiff(8, "srgb")), photo("c.png", new Uint8Array(40))],
      "a.tif",
    );

    expect([...changes.values()]).toEqual(Array(3).fill({ fileReading: CURRENT_FILE_READING }));
  });

  it("looks at no other format, and at no photo twice", async () => {
    const settled = photo("a.tif", tiff(16), { fileReading: LEGACY_FILE_READING });
    const changes = await settle([settled, photo("b.jpg", ""), photo("c.NEF", "")]);

    expect(changes.size).toBe(0);
    expect(reads).toBe(0);
  });

  it("sees an edit made while the preview was drawn", async () => {
    const scan = photo("a.tif", tiff(16));
    installMemoryStorage();
    useCatalogStore.setState({ photos: [scan] });
    vi.stubGlobal("createImageBitmap", async ({ width, height }: ImageData) => {
      await catalogStorage().putEditState({ photoId: "a.tif", stack: [snapshot("Exposure", { exposure: 1 })], currentIndex: 0 });
      return { width, height, close() {} };
    });
    const changes: RebuiltChange[] = [];

    await settleFileReadings([scan], (_p, change) => changes.push(change));

    expect(changes).toEqual([{ fileReading: LEGACY_FILE_READING }]);
  });

  it("leaves a file it can't read now for a later open, and goes on to the next", async () => {
    const locked = photo("a.tif", "");
    locked.fileHandle!.getFile = async () => {
      throw new Error("EBUSY");
    };
    const changes = await settle([locked, photo("b.tif", tiff(8))]);

    expect([...changes.keys()]).toEqual(["b.tif"]);
  });

  it("stops once the project is left", async () => {
    installMemoryStorage();
    const onSettled = vi.fn();

    await settleFileReadings([photo("a.tif", tiff(16))], onSettled, AbortSignal.abort());

    expect(onSettled).not.toHaveBeenCalled();
  });
});
