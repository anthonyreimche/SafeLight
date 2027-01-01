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
import { hasCameraMatch } from "@/catalog/decode-learned";
import { installMemoryStorage, photo as fixture, snapshot } from "@/catalog/stored-edit.fixtures";
import { catalogStorage, setCatalogStorage } from "@/catalog/storage";
import type { CatalogPhoto } from "@/catalog/types";
import { encodePng16 } from "@/modules/export/png16";
import { encodeTiff } from "@/modules/export/tiff";
import { CAMERA_MATCH_VERSION } from "@/raw/camera-match";
import { isRawFile } from "@/raw/raw-preview";
import { buildIccProfile } from "@/rendering/color-space";
import { useCatalogStore, type RebuiltChange } from "@/state/catalog-store";

vi.mock("@/native/privileged", () => ({ privilegedFs: () => null }));
vi.mock("@/state/broadcast", () => ({ broadcast: vi.fn(), onBroadcast: () => () => {}, WINDOW_ID: "test-window" }));
vi.mock("@/state/edited-thumbnail", () => ({ regenerateEditedThumbnail: vi.fn(), refreshStoredThumbnails: vi.fn() }));

/** The frame libraw reports for any RAW; none while it can't be asked. */
let frame: { width: number; height: number } | undefined;
const dropped: string[] = [];
vi.mock("./import-decode", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./import-decode")>();
  return {
    ...actual,
    readRawMetadata: async () => frame && { frame },
    decodeImportBitmap: async (...args: Parameters<typeof actual.decodeImportBitmap>) =>
      isRawFile(args[0]) ? { bitmap: { width: 40, height: 20, close() {} }, oriented: false } : actual.decodeImportBitmap(...args),
  };
});
vi.mock("@/raw/photo-cache-key", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/raw/photo-cache-key")>()),
  deletePhotoDecodes: async ({ id, rotation }: CatalogPhoto) => void dropped.push(`${id} ${rotation ?? 0}`),
}));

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

beforeEach(() => {
  reads = 0;
  frame = { width: 3908, height: 2602 };
  dropped.length = 0;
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

// Shown a quarter turn to the left up to 3.3.0, and catalogued at that size.
describe("settleFileReadings on a RAW whose EXIF orientation is 0", () => {
  const unsaid = (rotation: number, size = { width: 2602, height: 3908 }) =>
    photo("a.CR2", "raw", { exif: { orientation: 0 }, rotation, ...size });

  it("turns an unedited one upright, with its size and a new preview", async () => {
    const changes = await settle([unsaid(0)]);

    expect(changes.get("a.CR2")).toMatchObject({
      fileReading: CURRENT_FILE_READING,
      width: 3908,
      height: 2602,
      thumbnailBlob: expect.any(Blob),
    });
    expect(useCatalogStore.getState().photos[0].rotation).toBe(0);
    expect(dropped).toContain("a.CR2 0");
  });

  it("leaves one turned upright by hand as it stands, without the turn", async () => {
    const changes = await settle([unsaid(90, { width: 3908, height: 2602 })]);

    expect(changes.get("a.CR2")).toMatchObject({ fileReading: CURRENT_FILE_READING, rotation: 0 });
    expect(changes.get("a.CR2")).not.toHaveProperty("width");
  });

  it("keeps an edited one as its person saw it, so nothing on it moves", async () => {
    const changes = await settle([unsaid(0)], "a.CR2");

    expect(changes.get("a.CR2")).toEqual({ fileReading: CURRENT_FILE_READING, rotation: 270 });
  });

  it("leaves one libraw can't be asked about for a later open", async () => {
    frame = undefined;

    expect((await settle([unsaid(0)])).size).toBe(0);
  });
});

describe("settleFileReadings on a RAW read otherwise now", () => {
  it.each([
    ["the four-colour Sony's", "DSC00001.SRF", { cameraModel: "DSC-F828" }, {}],
    ["a Fujifilm's that names no exposure shift", "DSCF0001.RAF", { rawExposureBias: -999 }, { exif: {} }],
  ])("keeps %s look where it was edited, and moves it on where it wasn't", async (_, name, exif, learned) => {
    const edited = await settle([photo(name, "raw", { exif })], name);
    const unedited = await settle([photo(name, "raw", { exif })]);

    expect(edited.get(name)).toEqual({ fileReading: LEGACY_FILE_READING, ...learned });
    expect(unedited.get(name)).toMatchObject({ ...learned, fileReading: CURRENT_FILE_READING, thumbnailBlob: expect.any(Blob) });
  });

  it("has the camera match follow the reading it was learned on", async () => {
    const exif = { cameraModel: "DSC-F828", baselineExposure: 0.57, baselineShadows: 88, cameraMatchVersion: CAMERA_MATCH_VERSION };
    const raw = () => photo("DSC00001.SRF", "raw", { exif });
    const edited = (await settle([raw()], "DSC00001.SRF")).get("DSC00001.SRF")!;
    const unedited = (await settle([raw()])).get("DSC00001.SRF")!;

    const kept = { ...raw(), ...edited };
    expect(kept.exif).toMatchObject({ baselineExposure: 0.57, baselineShadows: 88 });
    expect(hasCameraMatch(kept, "")).toBe(true);
    expect(hasCameraMatch({ ...kept, fileReading: CURRENT_FILE_READING }, "")).toBe(false);
    expect(unedited.exif).toEqual({ cameraModel: "DSC-F828" });
  });
});
