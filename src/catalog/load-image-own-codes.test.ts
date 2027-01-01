// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A TIFF or 16-bit PNG in Develop: read at its own bit depth and through the
// profile it carries, unless the photo keeps the reading its edits were made on
// (file-reading.ts). An input profile resolver's transform takes the place of the
// file's profile, never on top of it. The decoders and the pixel work are real;
// bitmaps are stand-ins.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InputTransform } from "@/extensions/api/develop";
import { encodePng16 } from "@/modules/export/png16";
import { encodeTiff } from "@/modules/export/tiff";
import { startCarriedDecoders, stopCarriedDecoders } from "@/raw/carried-decoders.test-support";
import { halfToFloat32 } from "@/raw/half-float";
import { buildIccProfile } from "@/rendering/color-space";
import { CURRENT_FILE_READING, LEGACY_FILE_READING } from "./file-reading";
import { dropInputProfiles, registerInputProfiles } from "./input-profiles";
import type { CatalogPhoto } from "./types";

vi.mock("./permissions", () => ({ verifyPermission: async () => true }));
vi.mock("./storage", () => ({ catalogStorage: () => ({ putPhoto: async () => {} }) }));
vi.mock("@/state/catalog-store", () => ({ useCatalogStore: { getState: () => ({ photos: [] }) } }));

import { loadPhotoImage, photoSourceKey, type DecodedImage } from "./load-image";

const GREY = 0x8001;
const SRGB_GREY = (((GREY / 65535 + 0.055) / 1.055) ** 2.4);
const PROPHOTO_GREY = (GREY / 65535) ** 1.8;

function photo(name: string, data: BlobPart, over: Partial<CatalogPhoto> = {}): CatalogPhoto {
  const file = new File([data], name);
  return {
    id: "p1",
    filename: name,
    relPath: name,
    folder: "",
    directoryHandle: null,
    fileHandle: { kind: "file", name, getFile: async () => file } as FileSystemFileHandle,
    thumbnailBlob: null,
    thumbnailUrl: null,
    width: 4,
    height: 2,
    fileSize: file.size,
    mimeType: "",
    rating: 0,
    colorLabel: "none",
    flag: "none",
    rotation: 0,
    keywords: [],
    dateCreated: 0,
    dateImported: 0,
    exif: {},
    fileReading: CURRENT_FILE_READING,
    ...over,
  };
}

const rgba16 = Uint16Array.from({ length: 4 * 2 * 4 }, (_, i) => (i % 4 === 3 ? 65535 : GREY));
const tiff16 = (icc?: Uint8Array) => encodeTiff(rgba16, 4, 2, { bitDepth: 16, icc }).slice();
const tiff8 = (icc?: Uint8Array) =>
  encodeTiff(Uint8Array.from(rgba16, (v) => v >> 8), 4, 2, { bitDepth: 8, icc }).slice();
const PROPHOTO = buildIccProfile("prophoto-rgb");

let colourSpaceConversions: (string | undefined)[] = [];

beforeEach(async () => {
  await startCarriedDecoders();
  colourSpaceConversions = [];
  vi.stubGlobal("createImageBitmap", async (source: ImageData | Blob, options?: ImageBitmapOptions) => {
    colourSpaceConversions.push(options?.colorSpaceConversion);
    const { width, height } = source instanceof Blob ? { width: 4, height: 2 } : source;
    return { width, height, close() {} };
  });
  vi.stubGlobal("ImageData", class {
    data: Uint8ClampedArray;
    width: number;
    height: number;
    constructor(data: Uint8ClampedArray, width: number, height: number) {
      this.data = data;
      this.width = width;
      this.height = height;
    }
  });
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  stopCarriedDecoders();
  dropInputProfiles("ext.profiles");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function firstPixel(image: DecodedImage | null): number[] {
  if (image?.kind !== "float16") throw new Error(`expected a float16 source, not ${image?.kind}`);
  return [...halfToFloat32(image.data.subarray(0, 3))];
}

const near = (v: number) => [v, v, v].map((x) => expect.closeTo(x, 3));

describe("a photo read at its file's own bit depth", () => {
  it("hands a 16-bit TIFF over as display-referred halves, turned and capped", async () => {
    const image = await loadPhotoImage(photo("a.tif", tiff16(), { rotation: 90 }), { targetEdge: 2 });

    expect(image).toMatchObject({ kind: "float16", displayReferred: true, width: 1, height: 2, fullWidth: 2, fullHeight: 4 });
    expect(firstPixel(image)).toEqual(near(SRGB_GREY));
  });

  it("reads a ProPhoto TIFF through its profile, 16-bit or 8-bit", async () => {
    expect(firstPixel(await loadPhotoImage(photo("a.tif", tiff16(PROPHOTO))))).toEqual(near(PROPHOTO_GREY));
    expect(firstPixel(await loadPhotoImage(photo("a.tif", tiff8(PROPHOTO))))).toEqual(near((128 / 255) ** 1.8));
  });

  it("reads a 16-bit PNG at its bit depth", async () => {
    const png = await encodePng16(rgba16, 4, 2, { icc: PROPHOTO });

    expect(firstPixel(await loadPhotoImage(photo("a.png", png)))).toEqual(near(PROPHOTO_GREY));
  });

  it("keeps an 8-bit sRGB TIFF a bitmap", async () => {
    expect(await loadPhotoImage(photo("a.tif", tiff8()))).toMatchObject({ kind: "bitmap", bitmap: { width: 4 } });
    expect(await loadPhotoImage(photo("a.tif", tiff8(buildIccProfile("srgb"))))).toMatchObject({ kind: "bitmap" });
  });

  it("leaves other pictures to the browser", async () => {
    expect(await loadPhotoImage(photo("a.png", new Uint8Array(40)))).toMatchObject({ kind: "bitmap" });
    expect(await loadPhotoImage(photo("a.jpg", new Uint8Array(40)))).toMatchObject({ kind: "bitmap" });
  });
});

const pgm16 = () => new Blob(["P5 4 2 65535\n", Uint8Array.from({ length: 16 }, (_, i) => (i % 2 ? GREY & 255 : GREY >> 8))]);

describe("a 16-bit netpbm photo", () => {
  it("is read at its bit depth, and at 8 bits where it was edited so", async () => {
    expect(firstPixel(await loadPhotoImage(photo("a.pgm", pgm16())))).toEqual(near(SRGB_GREY));
    expect(await loadPhotoImage(photo("a.pgm", pgm16(), { fileReading: LEGACY_FILE_READING }))).toMatchObject({ kind: "bitmap" });
  });

  it("stays a bitmap at 8 bits", async () => {
    const eight = new Blob(["P5 4 2 255\n", new Uint8Array(8).fill(9)]);

    expect(await loadPhotoImage(photo("a.pgm", eight))).toMatchObject({ kind: "bitmap", bitmap: { width: 4 } });
  });
});

// At 8 bits, its profile passed over, the photo would look and export otherwise.
describe("without the memory to read a file in full", () => {
  const refuse = () => {
    const Whole = globalThis.Uint16Array;
    vi.stubGlobal("Uint16Array", new Proxy(Whole, {
      construct(target, args: [number], newTarget) {
        if (args[0] === 4 * 2 * 4) throw new RangeError("Array buffer allocation failed");
        return Reflect.construct(target, args, newTarget) as Uint16Array;
      },
    }));
  };

  it("falls back on the stored preview, saying why, and not on 8 bits", async () => {
    const taken = photo("a.tif", tiff16(PROPHOTO), { thumbnailBlob: new Blob(["preview"]) });
    refuse();

    expect(await loadPhotoImage(taken)).toMatchObject({
      kind: "bitmap",
      fallback: { from: "stored", offline: false, outOfMemory: true },
    });
  });

  it("says so too where the file itself couldn't be brought across", async () => {
    const taken = photo("a.tif", tiff16(), { thumbnailBlob: new Blob(["preview"]) });
    // How Electron words an answer the page has no room for.
    const getFile = () => Promise.reject(new Error("Uncaught Error: Unable to deserialize cloned data."));
    const image = await loadPhotoImage({ ...taken, fileHandle: { ...taken.fileHandle, getFile } as FileSystemFileHandle });

    expect(image).toMatchObject({ kind: "bitmap", fallback: { from: "stored", outOfMemory: true } });
  });

  it("gives nothing without one", async () => {
    const taken = photo("a.tif", tiff16(PROPHOTO));
    refuse();

    expect(await loadPhotoImage(taken)).toBeNull();
  });
});

describe("a file whose own reading breaks off", () => {
  it("is read at 8 bits, saying so", async () => {
    const taken = photo("a.tif", tiff16(PROPHOTO));
    const Whole = globalThis.Uint16Array;
    vi.stubGlobal("Uint16Array", new Proxy(Whole, {
      construct(target, args: [number], newTarget) {
        if (args[0] === 4 * 2 * 4) throw new Error("frame worker failed");
        return Reflect.construct(target, args, newTarget) as Uint16Array;
      },
    }));

    expect(await loadPhotoImage(taken)).toMatchObject({ kind: "bitmap", standIn: { by: "decoder", reason: "frame worker failed" } });
  });
});

describe("a photo edited on the older reading", () => {
  it.each([LEGACY_FILE_READING, undefined])("keeps its 8-bit bitmap (fileReading %s)", async (fileReading) => {
    const old = (name: string, data: BlobPart) => photo(name, data, { fileReading });

    expect(await loadPhotoImage(old("a.tif", tiff16(PROPHOTO)))).toMatchObject({ kind: "bitmap" });
    expect(await loadPhotoImage(old("a.png", await encodePng16(rgba16, 4, 2, {})))).toMatchObject({ kind: "bitmap" });
  });

  it("has a source of its own on the graphics card, so updating it decodes again", () => {
    const old = photo("a.tif", "", { fileReading: LEGACY_FILE_READING });

    expect(photoSourceKey(old)).toBe(photoSourceKey({ ...old, fileReading: undefined }));
    expect(photoSourceKey({ ...old, fileReading: CURRENT_FILE_READING })).not.toBe(photoSourceKey(old));
  });

  it("means nothing for a file with one reading only", () => {
    const jpeg = photo("a.jpg", "", { fileReading: undefined });

    expect(photoSourceKey({ ...jpeg, fileReading: CURRENT_FILE_READING })).toBe(photoSourceKey(jpeg));
  });
});

describe("with an input profile resolver", () => {
  const DOUBLE: InputTransform = {
    trc: [Float32Array.of(0, 2), Float32Array.of(0, 2), Float32Array.of(0, 2)],
    toRec709: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  };

  it("applies its transform to the 16-bit codes, in place of the file's profile", async () => {
    registerInputProfiles("ext.profiles", { resolve: async () => DOUBLE });

    const image = await loadPhotoImage(photo("a.tif", tiff16(PROPHOTO)));

    expect(firstPixel(image)).toEqual(near((2 * GREY) / 65535));
  });

  it("reads the file through its own profile when the resolver leaves it to Safelight", async () => {
    registerInputProfiles("ext.profiles", { resolve: async () => null });

    expect(firstPixel(await loadPhotoImage(photo("a.tif", tiff16(PROPHOTO))))).toEqual(near(PROPHOTO_GREY));
  });
});
