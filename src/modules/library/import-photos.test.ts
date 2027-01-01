// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { CatalogPhoto, ExifData } from "@/catalog/types";
import type { RawMetadata } from "@/raw/libraw-wasm-adapter";
import type { RebuiltChange } from "@/state/catalog-store";
import type { NativeFsBridge } from "@/extensions/types";
import { MemoryFs } from "@/project/memory-fs.test-support";
import { MiB, rawBytes, type EmbeddedPreview } from "@/raw/raw-bytes.test-support";

interface XmpFields {
  rating?: number;
  colorLabel?: string;
  keywords?: string[];
  title?: string;
}

const h = vi.hoisted(() => ({
  /** The desktop bridge native handles read through, or null in the browser build. */
  fs: null as NativeFsBridge | null,
  exif: {} as ExifData,
  xmp: {} as XmpFields,
  /** Date parseExifDate resolves dateTimeOriginal to, or undefined for "unset". */
  exifDate: undefined as number | undefined,
  previewSource: "auto" as "auto" | "embedded" | "rendered",
  thumbMaxEdge: 768,
  /** What the camera's embedded JPEG extractor finds, if anything. */
  embedded: null as Blob | null,
  /** Pixel dimensions createImageBitmap reports for a decoded blob. */
  blobSize: { width: 4000, height: 3000 },
  rawBitmap: null as { width: number; height: number; oriented: boolean } | null,
  rawFloat: null as {
    width: number;
    height: number;
    oriented?: boolean;
    colorTemperature?: number;
    asShotMultipliers?: [number, number, number];
    suspicious?: boolean;
  } | null,
  /** What the shared accept/reject check rules on a full decode. */
  verdict: { use: true, cache: true } as { use: boolean; cache: boolean },
  /** What that check was asked to judge, in order. */
  judged: [] as {
    suspicious: boolean | undefined;
    size: [number, number];
    preview: Blob | null;
  }[],
  /** How many times the embedded preview was extracted. */
  previewReads: 0,
  /** Entries handed to writeCachedPreview, as [key, width, height]. */
  cacheWrites: [] as [string, number, number][],
  /** How the full float decode fails when it gives no image. */
  floatFailure: "unsupported" as "unsupported" | "transient",
  /** Whether that decode was passed over as background work. */
  passedOver: false,
  /** What libraw's metadata-only open yields for a RAW; undefined = can't read it. */
  rawMeta: undefined as RawMetadata | undefined,
  /** How many times that metadata-only open ran. */
  libRawReads: 0,
  /** The priority each metadata-only open was asked for with, in order. */
  metaRequests: [] as unknown[],
  /** Whether each full float decode was asked for as background work. */
  floatDecodes: [] as (boolean | undefined)[],
  /** The project signal each full float decode was handed. */
  floatSignals: [] as (AbortSignal | undefined)[],
  /** RAW cache keys dropped, in order, and how many were by the last putPhoto. */
  dropped: [] as string[],
  /** Those of h.dropped that go even where the person asked to keep them. */
  droppedKept: [] as string[],
  droppedAtStore: 0,
  /** Photos handed to catalogStorage().putPhoto. */
  saved: [] as CatalogPhoto[],
  /** The catalogue's photos as the store holds them when a decode finishes. */
  catalog: [] as CatalogPhoto[],
  /** Changes merged into the catalogue store's photos, as [id, change]. */
  merged: [] as [string, RebuiltChange][],
  /** arrayBuffer() reads of a whole source file (see counted). */
  wholeReads: 0,
  /** The size of each file parseExif was handed, in order. */
  exifReads: [] as number[],
}));

vi.mock("@/native/privileged", () => ({ privilegedFs: () => h.fs }));

vi.mock("@/catalog/exif", () => ({
  EXIF_READER: 1,
  EXIF_HEAD_BYTES: 2 ** 20,
  parseExif: async (file: { size: number }): Promise<ExifData> => {
    h.exifReads.push(file.size);
    return { ...h.exif };
  },
  parseXmp: async (): Promise<XmpFields> => ({ ...h.xmp }),
  parseExifDate: (raw: string | undefined) => (raw ? h.exifDate : undefined),
}));

// Each decode fake reads the file whole unless it is handed the bytes, as the
// real one does.
vi.mock("@/raw/raw-preview", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/raw/raw-preview")>()),
  extractRawPreview: async (f: File, bytes?: ArrayBuffer) => {
    if (!bytes) await f.arrayBuffer();
    h.previewReads++;
    return h.embedded;
  },
  // Mirrors the real contract: an undecodable embedded JPEG (blobSize 0) means
  // no candidate survives; a targetLongEdge decodes the bitmap downscaled while
  // width/height report the true frame size.
  extractRawPreviewDecoded: async (
    f: File,
    opts?: { targetLongEdge?: number },
    bytes?: ArrayBuffer,
  ) => {
    if (!bytes) await f.arrayBuffer();
    if (!h.embedded || h.blobSize.width === 0) return null;
    const { width, height } = h.blobSize;
    const long = Math.max(width, height);
    const scale = opts?.targetLongEdge && long > opts.targetLongEdge ? opts.targetLongEdge / long : 1;
    return {
      blob: h.embedded,
      bitmap: bitmapOf(Math.round(width * scale), Math.round(height * scale)),
      width,
      height,
    };
  },
}));

vi.mock("@/raw/netpbm", () => ({
  isNetpbmName: (name: string) => /\.(ppm|pgm|pbm|pnm)$/i.test(name),
  decodeNetpbm: async () => null,
}));

vi.mock("@/raw/tiff-image", () => ({
  isTiffName: (name: string) => /\.tiff?$/i.test(name),
  decodeTiff: async () => null,
}));

vi.mock("@/raw/decode", () => ({
  decodeRawToBitmap: async (f: Blob, bytes?: ArrayBuffer) => {
    if (!bytes) await f.arrayBuffer();
    return h.rawBitmap
      ? { bitmap: bitmapOf(h.rawBitmap.width, h.rawBitmap.height), oriented: h.rawBitmap.oriented }
      : null;
  },
  decodeRawToFloat: async (
    f: Blob,
    priority?: { background?: boolean; signal?: AbortSignal },
    _path?: string,
    bytes?: ArrayBuffer,
  ) => {
    if (!bytes) await f.arrayBuffer();
    h.floatDecodes.push(priority?.background);
    h.floatSignals.push(priority?.signal);
    return h.rawFloat
      ? {
          data: new Float32Array(h.rawFloat.width * h.rawFloat.height * 4).fill(0.5),
          width: h.rawFloat.width,
          height: h.rawFloat.height,
          oriented: h.rawFloat.oriented ?? false,
          colorTemperature: h.rawFloat.colorTemperature,
          asShotMultipliers: h.rawFloat.asShotMultipliers,
          suspicious: h.rawFloat.suspicious,
        }
      : { failure: h.floatFailure, reason: "unsupported model", ...(h.passedOver ? { passedOver: true } : {}) };
  },
}));

// The colour check needs an image decoder and WebGL; accept-decode.test.ts
// pins what makes a decode acceptable, so here the ruling is a given.
vi.mock("@/raw/accept-decode", () => ({
  acceptDecode: async (
    decode: { suspicious?: boolean },
    upright: { width: number; height: number },
    preview: Blob | null,
  ) => {
    h.judged.push({
      suspicious: decode.suspicious,
      size: [upright.width, upright.height],
      preview,
    });
    return h.verdict;
  },
}));

vi.mock("@/raw/libraw-wasm-adapter", () => ({
  extractRawMetadata: async (_buffer: ArrayBuffer, request?: unknown) => {
    h.libRawReads++;
    h.metaRequests.push(request);
    return h.rawMeta;
  },
}));

vi.mock("@/raw/decode-pool", () => ({ decodePoolSize: () => 2, warmDecodePool: async () => {} }));

vi.mock("@/raw/raw-cache", () => ({
  librawMarkerId: () => "libraw",
  decoderMarkerId: () => "libraw",
  cachedKeys: async () => new Set<string>(),
  cacheListing: async () => ({ done: new Set<string>(), stale: new Set<string>() }),
  deleteCachedPreview: async (key: string, _decoders?: readonly string[], options?: { spareKept?: boolean }) => {
    h.dropped.push(key);
    if (!options?.spareKept) h.droppedKept.push(key);
  },
  hasDecodeMarker: async () => false,
  rawCacheKey: (rel: string, size: number, rot: number) => `${rel}:${size}:${rot}`,
  rawCacheGeneration: () => 0,
  writeCachedPreview: async (key: string, _data: Float32Array, w: number, ht: number) => {
    h.cacheWrites.push([key, w, ht]);
  },
  markDecode: async () => {},
}));

vi.mock("@/state/settings-store", () => ({
  getSettings: () => ({
    previewSource: h.previewSource,
    thumbMaxEdge: h.thumbMaxEdge,
    rawCacheEnabled: true,
  }),
}));

vi.mock("@/catalog/storage", () => ({
  catalogStorage: () => ({
    putPhoto: async (photo: CatalogPhoto) => {
      h.saved.push(photo);
      h.droppedAtStore = h.dropped.length;
    },
  }),
}));

vi.mock("@/state/catalog-store", () => ({
  photoById: (photos: CatalogPhoto[], id: string) => photos.find((p) => p.id === id),
  useCatalogStore: {
    getState: () => ({
      photos: h.catalog,
      mergeRebuiltPhoto: (id: string, change: RebuiltChange) => h.merged.push([id, change]),
    }),
  },
}));

import {
  buildPhoto,
  buildPreviewBlob,
  importPhoto,
  isSupportedName,
  preDecodeRawsForCache,
  readMissingCaptureTimes,
  readPendingMetadata,
  settlePendingMetadata,
  settleSelectedPhoto,
  rebuildThumbnails,
  reimportPhotos,
  repairMissingPreviews,
} from "./import-photos";
import { EXIF_READER } from "@/catalog/exif";
import { contentsRevision, hashContents } from "@/catalog/file-revision";
import { nativeDirectoryHandle } from "@/project/native-fs";

// ── canvas/bitmap stand-ins ──────────────────────────────────────────────────
// The decode chain is pure pixel plumbing here; what matters is the geometry it
// hands on, so a bitmap is its dimensions and a "JPEG" is the size it was drawn
// at. That makes the baked-in rotation observable from the thumbnail alone.

function bitmapOf(width: number, height: number): ImageBitmap {
  return { width, height, close() {} } as unknown as ImageBitmap;
}

function installCanvasStubs(): void {
  class FakeOffscreenCanvas {
    width: number;
    height: number;
    constructor(width: number, height: number) {
      this.width = width;
      this.height = height;
    }
    getContext() {
      return { translate() {}, rotate() {}, drawImage() {} };
    }
    async convertToBlob({ type }: { type: string }) {
      return new Blob([`jpeg:${this.width}x${this.height}`], { type });
    }
  }
  class FakeImageData {
    data: Uint8ClampedArray;
    width: number;
    height: number;
    constructor(width: number, height: number);
    constructor(data: Uint8ClampedArray, width: number, height: number);
    constructor(first: number | Uint8ClampedArray, second: number, third?: number) {
      this.width = typeof first === "number" ? first : second;
      this.height = typeof first === "number" ? second : (third ?? 0);
      this.data = typeof first === "number" ? new Uint8ClampedArray(first * second * 4) : first;
    }
  }
  vi.stubGlobal("OffscreenCanvas", FakeOffscreenCanvas);
  vi.stubGlobal("ImageData", FakeImageData);
  // The module only ever mints/releases object URLs; nothing here parses one.
  vi.stubGlobal("URL", {
    createObjectURL: (blob: Blob) => `blob:${blob.size}`,
    revokeObjectURL: () => {},
  });
  vi.stubGlobal("createImageBitmap", async (source: unknown): Promise<ImageBitmap> => {
    if (source instanceof FakeOffscreenCanvas || source instanceof FakeImageData)
      return bitmapOf(source.width, source.height);
    if (source instanceof Blob) {
      if (h.blobSize.width === 0) throw new Error("undecodable");
      return bitmapOf(h.blobSize.width, h.blobSize.height);
    }
    throw new Error("unexpected bitmap source");
  });
}

/** `f`, counting each read of it whole in h.wholeReads. A slice of it is a
 *  file of its own and goes uncounted. */
function counted(f: File): File {
  const read = f.arrayBuffer.bind(f);
  f.arrayBuffer = () => {
    h.wholeReads++;
    return read();
  };
  return f;
}

const file = (name: string, type = "", lastModified = 1_600_000_000_000): File =>
  counted(new File([new Uint8Array(64)], name, { type, lastModified }));

const thumbText = async (photo: CatalogPhoto) => photo.thumbnailBlob!.text();

const TEMPLATE: Omit<CatalogPhoto, "id" | "filename" | "relPath" | "folder"> = {
  directoryHandle: null,
  fileHandle: null,
  thumbnailBlob: null,
  thumbnailUrl: null,
  width: 0,
  height: 0,
  fileSize: 64,
  mimeType: "image/jpeg",
  rating: 0,
  colorLabel: "none",
  flag: "none",
  rotation: 0,
  keywords: [],
  dateCreated: 1,
  dateImported: 2,
  exif: {},
};

/** A catalogue record whose fileHandle serves `name` — the shape the repair and
 *  rebuild passes walk. It is in the catalogue (h.catalog) until a test says
 *  otherwise. */
function record(name: string, extra: Partial<CatalogPhoto> = {}): CatalogPhoto {
  const photo: CatalogPhoto = {
    ...TEMPLATE,
    id: `id:${name}`,
    filename: name,
    relPath: name,
    folder: "",
    fileHandle: {
      name,
      async getFile() {
        return file(name);
      },
    } as unknown as FileSystemFileHandle,
    ...extra,
  };
  h.catalog.push(photo);
  return photo;
}

/** The record the catalogue holds for `photo` changes, as it would while a decode
 *  runs: a rating here, or one taken on from another window. */
function changeInCatalog(photo: CatalogPhoto, change: Partial<CatalogPhoto>): void {
  h.catalog = h.catalog.map((p) => (p.id === photo.id ? { ...p, ...change } : p));
}

beforeEach(() => {
  h.fs = null;
  h.catalog = [];
  h.exif = {};
  h.exifReads = [];
  h.xmp = {};
  h.exifDate = undefined;
  h.previewSource = "auto";
  h.thumbMaxEdge = 768;
  h.embedded = null;
  h.blobSize = { width: 4000, height: 3000 };
  h.rawBitmap = null;
  h.rawFloat = null;
  h.verdict = { use: true, cache: true };
  h.judged = [];
  h.previewReads = 0;
  h.cacheWrites = [];
  h.rawMeta = undefined;
  h.libRawReads = 0;
  h.metaRequests = [];
  h.floatDecodes = [];
  h.floatSignals = [];
  h.floatFailure = "unsupported";
  h.passedOver = false;
  h.saved = [];
  h.dropped = [];
  h.droppedKept = [];
  h.droppedAtStore = 0;
  h.merged = [];
  h.wholeReads = 0;
  installCanvasStubs();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("isSupportedName", () => {
  it.each([
    "IMG_0001.jpg",
    "IMG_0001.JPEG",
    "shot.png",
    "shot.WEBP",
    "shot.avif",
    "scan.tif",
    "scan.TIFF",
    "render.ppm",
    "render.pnm",
    "DSC_0001.NEF",
    "IMG.cr3",
    "IMG.dng",
    "IMG.x3f",
    "sensor.raw",
  ])("accepts %s", (name) => {
    expect(isSupportedName(name)).toBe(true);
  });

  it.each([
    "notes.txt",
    "clip.mp4",
    "archive.zip",
    "IMG_0001.jpg.bak",
    "catalog.json",
    "Makefile",
    "IMG_0001",
  ])("rejects %s", (name) => {
    expect(isSupportedName(name)).toBe(false);
  });
});

describe("buildPhoto", () => {
  it("returns null for a file no decoder claims", async () => {
    await expect(buildPhoto(file("notes.txt", "text/plain"), null, null)).resolves.toBeNull();
  });

  it("builds an upright thumbnail and records the source dimensions", async () => {
    const photo = (await buildPhoto(file("a.jpg", "image/jpeg"), null, null))!;

    expect(photo).toMatchObject({
      filename: "a.jpg",
      mimeType: "image/jpeg",
      width: 4000,
      height: 3000,
      rotation: 0,
      fileSize: 64,
    });
    expect(await thumbText(photo)).toBe("jpeg:768x576"); // long edge = thumbMaxEdge
    expect(photo.thumbnailUrl).toMatch(/^blob:/);
    expect(photo.decodeError).toBeUndefined();
  });

  it("bakes EXIF orientation into the thumbnail and reports upright dimensions", async () => {
    h.exif = { orientation: 6 }; // 90° CW

    const photo = (await buildPhoto(file("a.jpg", "image/jpeg"), null, null))!;

    expect(photo).toMatchObject({ width: 3000, height: 4000, rotation: 90 });
    expect(await thumbText(photo)).toBe("jpeg:576x768");
  });

  it("keeps the canonical EXIF rotation even when the decoder pre-oriented the pixels", async () => {
    // load-image subtracts this EXIF portion, so storing 0 here would make the
    // develop view over-rotate relative to the grid thumbnail.
    h.exif = { orientation: 6 };
    h.rawBitmap = { width: 3000, height: 4000, oriented: true };

    const photo = (await buildPhoto(file("a.NEF"), null, null))!;

    expect(photo.rotation).toBe(90);
    expect(photo).toMatchObject({ width: 3000, height: 4000 });
    expect(await thumbText(photo)).toBe("jpeg:576x768"); // nothing baked on top
  });

  it("records a supported file that won't decode, marked for a later retry", async () => {
    // Dropping it would re-scan the file as "new" on every open and lose its id
    // along with any rating or edit attached to it.
    h.blobSize = { width: 0, height: 0 };
    h.exif = { orientation: 3 };

    const photo = (await buildPhoto(file("a.jpg", "image/jpeg"), null, null))!;

    expect(photo).toMatchObject({ width: 0, height: 0, rotation: 180, filename: "a.jpg" });
    expect(photo.thumbnailBlob).toBeNull();
    expect(photo.decodeError).toBe("No decoder could read this file.");
  });

  it("names the format in the failure reason so the grid can explain itself", async () => {
    h.blobSize = { width: 0, height: 0 };

    const raw = (await buildPhoto(file("a.NEF"), null, null))!;
    const tiff = (await buildPhoto(file("a.tif"), null, null))!;

    expect(raw.decodeError).toBe("This RAW file can't be decoded.");
    expect(tiff.decodeError).toBe("This kind of TIFF file isn't supported.");
  });

  it("says a RAW that failed for now couldn't be read this time", async () => {
    h.blobSize = { width: 0, height: 0 };
    h.floatFailure = "transient";

    const raw = (await buildPhoto(file("a.NEF"), null, null))!;

    expect(raw.decodeError).toBe("This RAW file couldn't be read this time.");
  });

  it("keeps the decoder's own reason for the console", async () => {
    h.blobSize = { width: 0, height: 0 };

    await buildPhoto(file("a.NEF"), null, null);

    expect(vi.mocked(console.warn)).toHaveBeenCalledWith(
      expect.stringContaining("a.NEF"),
      "unsupported model",
    );
  });

  it("falls back to the float decode when the bitmap decoder can't handle the RAW", async () => {
    h.rawBitmap = null;
    h.rawFloat = { width: 2000, height: 1000, colorTemperature: 5200, asShotMultipliers: [2.1, 1, 1.6] };

    const photo = (await buildPhoto(file("a.rw2"), null, null))!;

    expect(photo).toMatchObject({ width: 2000, height: 1000 });
    expect(photo.exif.colorTemperature).toBe(5200);
    expect(photo.exif.asShotMultipliers).toEqual([2.1, 1, 1.6]);
    expect(photo.decodeError).toBeUndefined();
  });

  it("falls back to the camera's embedded preview when every decode fails", async () => {
    h.previewSource = "rendered";
    h.embedded = new Blob(["embedded-jpeg"]);
    h.blobSize = { width: 1600, height: 1200 };

    const photo = (await buildPhoto(file("a.NEF"), null, null))!;

    expect(photo).toMatchObject({ width: 1600, height: 1200 });
    expect(photo.decodeError).toBeUndefined();
  });

  it("maps a RAW extension to a MIME type when the OS reports none", async () => {
    const nef = (await buildPhoto(file("a.NEF"), null, null))!;
    const crw = (await buildPhoto(file("a.crw"), null, null))!;

    expect(nef.mimeType).toBe("image/x-nikon-nef");
    expect(crw.mimeType).toBe("image/x-canon-crw");
  });

  it("prefers the OS-reported MIME type when there is one", async () => {
    const photo = (await buildPhoto(file("a.dng", "image/x-adobe-dng"), null, null))!;
    expect(photo.mimeType).toBe("image/x-adobe-dng");
  });

  it("seeds curation from XMP the camera or another editor wrote", async () => {
    h.xmp = { rating: 4, colorLabel: "Red", keywords: ["dawn", "iceland"], title: "Sunrise" };

    const photo = (await buildPhoto(file("a.jpg", "image/jpeg"), null, null))!;

    expect(photo).toMatchObject({ rating: 4, colorLabel: "red", keywords: ["dawn", "iceland"] });
    expect(photo.exif.imageDescription).toBe("Sunrise");
  });

  it("leaves an unrecognized XMP colour label unset", async () => {
    h.xmp = { colorLabel: "Chartreuse" };
    const photo = (await buildPhoto(file("a.jpg", "image/jpeg"), null, null))!;
    expect(photo.colorLabel).toBe("none");
  });

  it("never lets XMP overwrite a description the file already carries", async () => {
    h.exif = { imageDescription: "from exif" };
    h.xmp = { title: "from xmp" };
    const photo = (await buildPhoto(file("a.jpg", "image/jpeg"), null, null))!;
    expect(photo.exif.imageDescription).toBe("from exif");
  });

  it("dates a photo by EXIF capture time, falling back to the file's mtime", async () => {
    h.exif = { dateTimeOriginal: "2024:05:01 10:00:00" };
    h.exifDate = 1_714_557_600_000;
    expect((await buildPhoto(file("a.jpg", "image/jpeg"), null, null))!.dateCreated).toBe(
      1_714_557_600_000,
    );

    h.exif = {};
    expect((await buildPhoto(file("a.jpg", "image/jpeg"), null, null))!.dateCreated).toBe(
      1_600_000_000_000,
    );
  });

  it("pulls the as-shot white balance from libraw for RAW files that lack it", async () => {
    h.rawMeta = { colorTemperature: 4800, asShotMultipliers: [2.1, 1, 1.6] };
    h.rawBitmap = { width: 100, height: 100, oriented: false };

    const photo = (await buildPhoto(file("a.NEF"), null, null))!;

    expect(photo.exif.colorTemperature).toBe(4800);
    expect(photo.exif.asShotMultipliers).toEqual([2.1, 1, 1.6]);
  });

  it("records the exposure bias libraw reports for a Fujifilm DR-mode raw", async () => {
    h.rawMeta = { rawExposureBias: -2.72 };
    h.rawBitmap = { width: 100, height: 100, oriented: false };

    const photo = (await buildPhoto(file("a.RAF"), null, null))!;

    expect(photo.exif.rawExposureBias).toBe(-2.72);
  });

  it("keeps a white balance the file already declared", async () => {
    h.exif = { colorTemperature: 6100 };
    h.rawMeta = { colorTemperature: 4800 };
    h.rawBitmap = { width: 100, height: 100, oriented: false };

    const photo = (await buildPhoto(file("a.dng"), null, null))!;

    expect(photo.exif.colorTemperature).toBe(6100);
  });

  it("records the frame libraw decodes, not the camera preview it thumbnails from", async () => {
    // Fujifilm embeds a preview smaller than the sensor frame, and an in-camera
    // aspect setting crops it further: fine for the grid, wrong as the size.
    h.embedded = new Blob(["embedded-jpeg"]);
    h.blobSize = { width: 1920, height: 1280 };
    h.rawMeta = { frame: { width: 6240, height: 4160 } };

    const photo = (await buildPhoto(file("a.RAF"), null, null))!;

    expect(photo).toMatchObject({ width: 6240, height: 4160 });
    expect(await thumbText(photo)).toBe("jpeg:768x512"); // still the camera preview
  });

  it("keeps libraw's frame as reported for a portrait shot — it comes back upright", async () => {
    h.exif = { orientation: 6 };
    h.embedded = new Blob(["embedded-jpeg"]);
    h.blobSize = { width: 1920, height: 1280 }; // sensor-native preview, turned here
    h.rawMeta = { frame: { width: 4160, height: 6240 } };

    const photo = (await buildPhoto(file("a.RAF"), null, null))!;

    expect(photo).toMatchObject({ width: 4160, height: 6240, rotation: 90 });
    expect(await thumbText(photo)).toBe("jpeg:512x768");
  });

  it("sizes a DNG from libraw's frame even when its EXIF already gave the white balance", async () => {
    h.exif = { colorTemperature: 6100 };
    h.embedded = new Blob(["embedded-jpeg"]);
    h.blobSize = { width: 1024, height: 683 };
    h.rawMeta = { frame: { width: 6000, height: 4000 }, colorTemperature: 4800 };

    const photo = (await buildPhoto(file("a.dng"), null, null))!;

    expect(photo).toMatchObject({ width: 6000, height: 4000 });
    expect(photo.exif.colorTemperature).toBe(6100);
  });

  it("sizes a RAW libraw can't read from its preview, as before", async () => {
    h.embedded = new Blob(["embedded-jpeg"]);
    h.blobSize = { width: 1920, height: 1280 };
    h.rawMeta = undefined;

    const photo = (await buildPhoto(file("a.RAF"), null, null))!;

    expect(photo).toMatchObject({ width: 1920, height: 1280 });
  });

  it("never opens libraw for a file that isn't RAW", async () => {
    await buildPhoto(file("a.jpg", "image/jpeg"), null, null);
    expect(h.libRawReads).toBe(0);
  });

  // What an open compares the file with, to tell whether it changed meanwhile (#496).
  it.each(["a.jpg", "a.NEF"])("keeps the time and the hash of %s", async (name) => {
    h.fs = new MemoryFs().putBytes("/photos/any", new Uint8Array(1));
    const listed = await nativeDirectoryHandle("/photos").getFileHandle("any");
    const photo = (await buildPhoto(file(name, "", 7_000), null, listed))!;
    expect(photo).toMatchObject({ fileModified: 7_000, fileHash: await hashContents(new ArrayBuffer(64)) });
  });

  it("carries the handles it was opened with onto the record", async () => {
    const dir = { kind: "directory", name: "trip" } as unknown as FileSystemDirectoryHandle;
    const fh = { kind: "file", name: "a.jpg" } as unknown as FileSystemFileHandle;

    const photo = (await buildPhoto(file("a.jpg", "image/jpeg"), dir, fh))!;

    expect(photo.directoryHandle).toBe(dir);
    expect(photo.fileHandle).toBe(fh);
    expect(photo.relPath).toBe(""); // the project scan fills these in
    expect(photo.folder).toBe("");
  });

  it("gives every record its own id", async () => {
    const a = (await buildPhoto(file("a.jpg", "image/jpeg"), null, null))!;
    const b = (await buildPhoto(file("a.jpg", "image/jpeg"), null, null))!;
    expect(a.id).not.toBe(b.id);
  });
});

describe("importPhoto", () => {
  /** The grid-sized camera preview most RAWs carry near their start. */
  const PREVIEW = { width: 1620, height: 1080, payload: 500_000 };
  /** The sensor render a whole-file decode hands back: small, because the
   *  real float-to-sRGB bake visits every pixel. */
  const RENDER = { width: 960, height: 640 };

  /** A RAW of `size` bytes on the desktop bridge holding `previews`, and the
   *  native handles the project scan would hand the import. The preview the
   *  pixel stage decodes is the 1620×1080 one. */
  async function onDisk(name: string, size: number, previews: EmbeddedPreview[]) {
    const fs = new MemoryFs("/photos");
    fs.putBytes(`/photos/${name}`, rawBytes(size, previews));
    h.fs = fs;
    h.embedded = new Blob(["embedded-jpeg"]);
    h.blobSize = { width: PREVIEW.width, height: PREVIEW.height };
    const dir = nativeDirectoryHandle("/photos");
    const handle = await dir.getFileHandle(name);
    return { fs, dir, handle, read: () => fs.bytesRead(`/photos/${name}`) };
  }

  it("imports a RAW from the start of the file when its camera preview lies there", async () => {
    const raw = await onDisk("a.NEF", 5 * MiB, [{ at: 200_000, ...PREVIEW }]);

    const photo = (await importPhoto(raw.handle, raw.dir))!;

    expect(await thumbText(photo)).toBe("jpeg:768x512");
    expect(raw.read()).toBe(1 * MiB);
    // An X3F keeps its details past the picture data, so all of the file is in reach.
    expect(h.exifReads).toEqual([5 * MiB]);
  });

  it("reads on until the preview the grid needs is complete", async () => {
    const raw = await onDisk("a.NEF", 5 * MiB, [
      { at: 1.5 * MiB, ...PREVIEW, payload: 1.4 * MiB },
    ]);

    const photo = (await importPhoto(raw.handle, raw.dir))!;

    expect(await thumbText(photo)).toBe("jpeg:768x512");
    expect(raw.read()).toBe(4 * MiB);
  });

  it("reads past a preview too small for the grid to one that will do", async () => {
    const raw = await onDisk("a.NEF", 5 * MiB, [
      { at: 10_000, width: 160, height: 120, payload: 10_000 },
      { at: 1.5 * MiB, ...PREVIEW },
    ]);

    await importPhoto(raw.handle, raw.dir);

    expect(raw.read()).toBe(2 * MiB);
  });

  it("leaves libraw's metadata to the background pass, sized from the preview until then", async () => {
    const raw = await onDisk("a.RAF", 5 * MiB, [{ at: 200_000, ...PREVIEW }]);
    h.rawMeta = { frame: { width: 6240, height: 4160 }, colorTemperature: 4800 };

    const photo = (await importPhoto(raw.handle, raw.dir))!;

    expect(h.libRawReads).toBe(0);
    expect(photo).toMatchObject({ metadataPending: true, width: 1620, height: 1080 });
    expect(photo.exif.colorTemperature).toBeUndefined();
  });

  it("records the whole file's size, type and date, not the part it read", async () => {
    const raw = await onDisk("a.NEF", 5 * MiB, [{ at: 200_000, ...PREVIEW }]);
    const { mtimeMs } = await raw.fs.read("/photos/a.NEF", { start: 0, end: 0 });

    const photo = (await importPhoto(raw.handle, raw.dir))!;

    expect(photo).toMatchObject({
      filename: "a.NEF",
      fileSize: 5 * MiB,
      mimeType: "image/x-nikon-nef",
      dateCreated: mtimeMs,
    });
  });

  it("reads EXIF and XMP from the start of the file", async () => {
    const raw = await onDisk("a.NEF", 5 * MiB, [{ at: 200_000, ...PREVIEW }]);
    h.exif = { orientation: 6, cameraMake: "NIKON" };
    h.xmp = { rating: 4 };

    const photo = (await importPhoto(raw.handle, raw.dir))!;

    expect(photo).toMatchObject({ rating: 4, rotation: 90, exif: { cameraMake: "NIKON" } });
  });

  it("carries the handles it was given onto the record", async () => {
    const raw = await onDisk("a.NEF", 5 * MiB, [{ at: 200_000, ...PREVIEW }]);

    const photo = (await importPhoto(raw.handle, raw.dir))!;

    expect(photo.fileHandle).toBe(raw.handle);
    expect(photo.directoryHandle).toBe(raw.dir);
  });

  it("reads the whole file, and libraw, when no preview the grid can use lies in the first 16 MiB", async () => {
    const raw = await onDisk("a.PEF", 17 * MiB, [{ at: 16.5 * MiB, ...PREVIEW }]);
    h.rawMeta = { frame: { width: 6000, height: 4000 } };

    const photo = (await importPhoto(raw.handle, raw.dir))!;

    expect(raw.read()).toBe(17 * MiB);
    expect(h.libRawReads).toBe(1);
    expect(photo).toMatchObject({ width: 6000, height: 4000 });
    expect(photo.metadataPending).toBeUndefined();
  });

  it("reads the file again whole when the preview it found won't decode", async () => {
    const raw = await onDisk("a.NEF", 5 * MiB, [{ at: 200_000, ...PREVIEW }]);
    h.blobSize = { width: 0, height: 0 };
    h.rawFloat = RENDER;

    const photo = (await importPhoto(raw.handle, raw.dir))!;

    expect(raw.read()).toBe(1 * MiB + 5 * MiB);
    expect(await thumbText(photo)).toBe("jpeg:768x512");
    expect(h.libRawReads).toBe(1);
    expect(photo.metadataPending).toBeUndefined();
  });

  it.each([
    ["a RAW in rendered mode", "a.NEF", "rendered"],
    ["a CRW, whose embedded preview can't be trusted", "a.crw", "auto"],
    ["a JPEG", "a.jpg", "auto"],
  ] as const)("reads %s whole, as before", async (_what, name, mode) => {
    h.previewSource = mode;
    h.rawFloat = RENDER;
    const raw = await onDisk(name, 5 * MiB, [{ at: 200_000, ...PREVIEW }]);

    const photo = (await importPhoto(raw.handle, raw.dir))!;

    expect(raw.read()).toBe(5 * MiB);
    expect(photo.metadataPending).toBeUndefined();
  });

  it("reads a RAW from a browser handle the same way", async () => {
    const whole = new File([rawBytes(5 * MiB, [{ at: 200_000, ...PREVIEW }])], "a.NEF", {
      lastModified: 1_700_000_000_000,
    });
    h.embedded = new Blob(["embedded-jpeg"]);
    h.blobSize = { width: PREVIEW.width, height: PREVIEW.height };
    let sliced = 0;
    const file = new Proxy(whole, {
      get(target, key) {
        if (key === "slice")
          return (start = 0, end = target.size) => {
            sliced += Math.min(end, target.size) - start;
            return target.slice(start, end);
          };
        const value = Reflect.get(target, key, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    const handle = {
      kind: "file",
      name: "a.NEF",
      getFile: async () => file,
    } as unknown as FileSystemFileHandle;

    const photo = (await importPhoto(handle, null))!;

    expect(sliced).toBe(1 * MiB);
    expect(photo).toMatchObject({
      fileSize: 5 * MiB,
      dateCreated: 1_700_000_000_000,
      metadataPending: true,
    });
  });
});

describe("buildPreviewBlob", () => {
  it("returns null for a record with no live file handle", async () => {
    await expect(buildPreviewBlob(record("a.jpg", { fileHandle: null }))).resolves.toBeNull();
  });

  it("returns null when the file no longer decodes", async () => {
    h.blobSize = { width: 0, height: 0 };
    await expect(buildPreviewBlob(record("a.jpg"))).resolves.toBeNull();
  });

  it("rebuilds at the photo's canonical rotation", async () => {
    const blob = await buildPreviewBlob(record("a.jpg", { rotation: 90 }));
    expect(await blob!.text()).toBe("jpeg:576x768");
  });

  it("does not rotate twice when the decoder already oriented the pixels", async () => {
    h.exif = { orientation: 6 };
    h.rawBitmap = { width: 3000, height: 4000, oriented: true };

    const blob = await buildPreviewBlob(
      record("a.NEF", { rotation: 90, exif: { orientation: 6 } }),
    );

    expect(await blob!.text()).toBe("jpeg:576x768");
  });

  it("honours the current thumbnail-quality setting", async () => {
    h.thumbMaxEdge = 400;
    const blob = await buildPreviewBlob(record("a.jpg"));
    expect(await blob!.text()).toBe("jpeg:400x300");
  });

  // The grid asks for these while the user works: a photo opened meanwhile
  // goes first.
  it("decodes a RAW as background work, with the signal it is handed", async () => {
    h.rawFloat = { width: 20, height: 10 };
    const project = new AbortController();

    await buildPreviewBlob(record("a.NEF"));
    await buildPreviewBlob(record("b.NEF"), project.signal);

    expect(h.floatDecodes).toEqual([true, true]);
    expect(h.floatSignals).toEqual([undefined, project.signal]);
  });
});

describe("repairMissingPreviews", () => {
  it("retries only records that were imported without a preview", async () => {
    const broken = record("broken.jpg", { width: 0, height: 0, decodeError: "RAW decode failed" });
    const fine = record("fine.jpg", { width: 100, height: 80 });
    const handleless = record("gone.jpg", { width: 0, fileHandle: null });
    const repaired: CatalogPhoto[] = [];

    await repairMissingPreviews([broken, fine, handleless], (p) => repaired.push(p));

    expect(repaired.map((p) => p.id)).toEqual(["id:broken.jpg"]);
    expect(h.saved.map((p) => p.id)).toEqual(["id:broken.jpg"]);
    expect(repaired[0]).toMatchObject({ width: 4000, height: 3000 });
    expect(repaired[0].decodeError).toBeUndefined();
    expect(await thumbText(repaired[0])).toBe("jpeg:768x576");
  });

  it("leaves a record that still won't decode for the next open", async () => {
    h.blobSize = { width: 0, height: 0 };
    const broken = record("broken.jpg", { width: 0, decodeError: "RAW decode failed" });
    const repaired: CatalogPhoto[] = [];

    await repairMissingPreviews([broken], (p) => repaired.push(p));

    expect(repaired).toEqual([]);
    expect(h.saved).toEqual([]);
    expect(broken.decodeError).toBe("RAW decode failed");
  });

  it("keeps going after one record throws", async () => {
    const exploding = record("bad.jpg", { width: 0 });
    exploding.fileHandle = {
      name: "bad.jpg",
      getFile: async () => {
        throw new Error("EBUSY");
      },
    } as unknown as FileSystemFileHandle;

    await repairMissingPreviews([exploding, record("ok.jpg", { width: 0 })]);

    expect(h.saved.map((p) => p.id)).toEqual(["id:ok.jpg"]);
  });

  it("sizes a repaired RAW from libraw's frame, turned by its manual rotation", async () => {
    h.embedded = new Blob(["embedded-jpeg"]);
    h.blobSize = { width: 1920, height: 1280 };
    h.rawMeta = { frame: { width: 6240, height: 4160 } };
    const broken = record("a.RAF", { width: 0, height: 0, rotation: 90, decodeError: "RAW decode failed" });
    const repaired: CatalogPhoto[] = [];

    await repairMissingPreviews([broken], (p) => repaired.push(p));

    expect(repaired[0]).toMatchObject({ width: 4160, height: 6240, rotation: 90 });
    expect(await thumbText(repaired[0])).toBe("jpeg:512x768");
  });
});

describe("readPendingMetadata", () => {
  /** A RAW the import sized from its 1620×1080 camera preview. */
  const pending = (name: string, extra: Partial<CatalogPhoto> = {}) =>
    record(name, { metadataPending: true, width: 1620, height: 1080, ...extra });

  /** Counts the reads of `photo`'s file, running `during` inside each. */
  function countReads(photo: CatalogPhoto, during: () => void = () => {}): () => number {
    let reads = 0;
    photo.fileHandle = {
      name: photo.filename,
      getFile: async () => {
        reads++;
        during();
        return file(photo.filename);
      },
    } as unknown as FileSystemFileHandle;
    return () => reads;
  }

  it("stores libraw's frame, as-shot white balance and exposure bias, and clears the mark", async () => {
    h.rawMeta = {
      frame: { width: 6240, height: 4160 },
      colorTemperature: 4800,
      asShotMultipliers: [2.1, 1, 1.6],
      rawExposureBias: -1,
    };
    const photo = pending("a.RAF");
    const read: CatalogPhoto[] = [];

    await readPendingMetadata([photo], (p) => read.push(p));

    expect(h.saved).toHaveLength(1);
    expect(h.saved[0]).toMatchObject({
      width: 6240,
      height: 4160,
      exif: { colorTemperature: 4800, asShotMultipliers: [2.1, 1, 1.6], rawExposureBias: -1 },
    });
    expect(h.saved[0].metadataPending).toBeUndefined();
    expect(read.map((p) => p.id)).toEqual(["id:a.RAF"]);
  });

  it("keeps the hash of the file it reads whole, unless it was written since its import", async () => {
    const pending = (name: string, fileModified: number) => record(name, { metadataPending: true, fileModified });
    await readPendingMetadata([pending("a.RAF", 1_600_000_000_000), pending("b.RAF", 1_500_000_000_000)]);
    expect(h.saved.map((p) => p.fileHash)).toEqual([await hashContents(new ArrayBuffer(64)), undefined]);
  });

  it("hands on the fields it changed, the mark's clearing among them", async () => {
    h.rawMeta = { frame: { width: 6240, height: 4160 } };
    const changes: RebuiltChange[] = [];

    await readPendingMetadata([pending("a.RAF")], (_p, change) => changes.push(change));

    expect(changes[0]).toMatchObject({ width: 6240, height: 4160 });
    expect(changes[0]).toHaveProperty("metadataPending", undefined);
  });

  it("keeps a white balance the file's EXIF declared", async () => {
    h.rawMeta = { colorTemperature: 4800, asShotMultipliers: [2.1, 1, 1.6] };
    const photo = pending("a.dng", { exif: { colorTemperature: 6100, asShotMultipliers: [1.9, 1, 1.4] } });

    await readPendingMetadata([photo]);

    expect(h.saved[0].exif).toMatchObject({ colorTemperature: 6100, asShotMultipliers: [1.9, 1, 1.4] });
  });

  it("turns the upright frame by the photo's manual rotation", async () => {
    h.rawMeta = { frame: { width: 4160, height: 6240 } };
    const photo = pending("a.RAF", { exif: { orientation: 6 }, rotation: 180 });

    await readPendingMetadata([photo]);

    expect(h.saved[0]).toMatchObject({ width: 6240, height: 4160, rotation: 180 });
  });

  it("sizes the photo by the turn it has once libraw is done, not the one it had", async () => {
    h.rawMeta = { frame: { width: 6240, height: 4160 } };
    const photo = pending("a.RAF");
    countReads(photo, () => changeInCatalog(photo, { rotation: 90 }));

    await readPendingMetadata([photo]);

    expect(h.saved[0]).toMatchObject({ width: 4160, height: 6240, rotation: 90 });
  });

  it("keeps what changed on the photo while libraw read it", async () => {
    h.rawMeta = { frame: { width: 6240, height: 4160 } };
    const photo = pending("a.RAF");
    countReads(photo, () => changeInCatalog(photo, { rating: 5 }));

    await readPendingMetadata([photo]);

    expect(h.saved[0]).toMatchObject({ rating: 5, width: 6240 });
  });

  it("clears the mark when libraw can't read the RAW, keeping the preview's size", async () => {
    h.rawMeta = undefined;

    await readPendingMetadata([pending("a.RAF")]);

    expect(h.saved[0]).toMatchObject({ width: 1620, height: 1080 });
    expect(h.saved[0].metadataPending).toBeUndefined();
  });

  it("keeps the mark when the file can't be read now, for a later open to try", async () => {
    const photo = pending("a.RAF");
    photo.fileHandle = {
      name: "a.RAF",
      getFile: async () => {
        throw new Error("EBUSY");
      },
    } as unknown as FileSystemFileHandle;

    await readPendingMetadata([photo, pending("b.RAF")]);

    expect(h.saved.map((p) => p.id)).toEqual(["id:b.RAF"]);
  });

  it("reads no file whose metadata isn't pending", async () => {
    const done = record("a.RAF", { width: 6240, height: 4160 });
    const reads = countReads(done);

    await readPendingMetadata([done]);

    expect(reads()).toBe(0);
    expect(h.saved).toEqual([]);
  });

  it("reads no file whose mark the catalogue has cleared since", async () => {
    const photo = pending("a.RAF");
    const reads = countReads(photo);
    changeInCatalog(photo, { metadataPending: undefined });

    await readPendingMetadata([photo]);

    expect(reads()).toBe(0);
    expect(h.saved).toEqual([]);
  });

  it("reads no file of a photo that left the catalogue", async () => {
    const photo = pending("a.RAF");
    const reads = countReads(photo);
    h.catalog = [];

    await readPendingMetadata([photo]);

    expect(reads()).toBe(0);
  });

  it("asks libraw as background work, with the project's signal", async () => {
    const signal = new AbortController().signal;

    await readPendingMetadata([pending("a.RAF")], undefined, signal);

    expect(h.metaRequests).toEqual([{ background: true, signal }]);
  });

  it("reads and stores no more once the project is left", async () => {
    const leaving = new AbortController();
    const first = pending("a.RAF");
    const second = pending("b.RAF");
    countReads(first, () => leaving.abort());
    const secondReads = countReads(second);

    await readPendingMetadata([first, second], undefined, leaving.signal);

    expect(h.saved).toEqual([]);
    expect(secondReads()).toBe(0);
  });
});

describe("readMissingCaptureTimes", () => {
  const undated = (name: string, extra: Partial<CatalogPhoto> = {}) =>
    record(name, { width: 5776, height: 4336, ...extra });

  beforeEach(() => {
    h.exif = { cameraMake: "Panasonic", cameraModel: "DC-G9M2", dateTimeOriginal: "2026:06:11 20:33:49" };
    h.exifDate = 1_781_000_000_000;
  });

  it("stores the capture time and the camera, and leaves the preview alone", async () => {
    const changes: RebuiltChange[] = [];

    await readMissingCaptureTimes([undated("a.RW2")], (_p, change) => changes.push(change));

    expect(changes).toEqual([{ exif: h.exif, dateCreated: h.exifDate }]);
    expect(h.saved).toHaveLength(1);
    expect(h.saved[0]).toMatchObject({ exif: h.exif, dateCreated: h.exifDate, width: 5776, thumbnailBlob: null });
  });

  it("keeps what the photo already knows", async () => {
    await readMissingCaptureTimes([undated("a.dng", { exif: { cameraMake: "Mine", colorTemperature: 5480 }, rating: 4 })]);

    expect(h.saved[0]).toMatchObject({
      rating: 4,
      exif: { cameraMake: "Mine", colorTemperature: 5480, dateTimeOriginal: "2026:06:11 20:33:49" },
    });
  });

  it("leaves an orientation the photo was imported without to a re-import, which turns its preview too", async () => {
    h.exif = { ...h.exif, orientation: 6 };

    await readMissingCaptureTimes([undated("a.RW2")]);

    expect(h.saved[0].exif).not.toHaveProperty("orientation");
    expect(h.saved[0].rotation).toBe(0);
  });

  it("keeps the brightness of a photo whose decode found no camera match, now that its maker is known", async () => {
    await readMissingCaptureTimes([undated("a.RW2", { exif: { baselineExposure: null, baselineShadows: null } })]);

    expect(h.saved[0].exif.baselineExposure).toBe(0);
  });

  it("leaves that match null when the camera was known already", async () => {
    await readMissingCaptureTimes([undated("a.dng", { exif: { cameraMake: "Panasonic", baselineExposure: null } })]);

    expect(h.saved[0].exif.baselineExposure).toBeNull();
  });

  it("reads no dated photo, no photo that isn't a RAW, and none with metadata still pending", async () => {
    await readMissingCaptureTimes([
      undated("a.RW2", { exif: { dateTimeOriginal: "2020:01:01 00:00:00" } }),
      undated("scan.jpg"),
      undated("b.RW2", { metadataPending: true }),
    ]);

    expect(h.saved).toEqual([]);
  });

  it("marks a RAW that gives no capture time, and doesn't read it again", async () => {
    h.exif = {};
    await readMissingCaptureTimes([undated("a.CRW")]);
    expect(h.saved).toHaveLength(1);
    expect(h.saved[0].undatedBy).toBe(EXIF_READER);

    await readMissingCaptureTimes([h.saved[0]]);
    expect(h.saved).toHaveLength(1);
  });

  it("reads a RAW again that an earlier reader found no capture time in", async () => {
    await readMissingCaptureTimes([undated("a.RW2", { undatedBy: EXIF_READER - 1 })]);

    expect(h.saved[0].exif.dateTimeOriginal).toBe("2026:06:11 20:33:49");
    expect(h.saved[0].undatedBy).toBeUndefined();
  });

  it("hands on a file whose details lie past the start of it, such as a CRW's", async () => {
    const fs = new MemoryFs("/photos");
    fs.putBytes("/photos/a.CRW", new Uint8Array(3 * MiB));
    h.fs = fs;
    const photo = undated("a.CRW");
    photo.fileHandle = await nativeDirectoryHandle("/photos").getFileHandle("a.CRW");

    await readMissingCaptureTimes([photo]);

    expect(h.exifReads).toEqual([3 * MiB]);
    expect(fs.bytesRead("/photos/a.CRW")).toBe(1 * MiB);
  });

  it("leaves a file it can't read now for a later open, and goes on to the next", async () => {
    const locked = undated("a.RW2");
    locked.fileHandle = {
      name: "a.RW2",
      getFile: async () => {
        throw new Error("EBUSY");
      },
    } as unknown as FileSystemFileHandle;

    await readMissingCaptureTimes([locked, undated("b.RW2")]);

    expect(h.saved.map((p) => p.id)).toEqual(["id:b.RW2"]);
  });

  it("keeps what changed on the photo while its file was read", async () => {
    const photo = undated("a.RW2");
    const { fileHandle } = photo;
    photo.fileHandle = {
      name: "a.RW2",
      getFile: async () => {
        changeInCatalog(photo, { rating: 5 });
        return fileHandle!.getFile();
      },
    } as unknown as FileSystemFileHandle;

    await readMissingCaptureTimes([photo]);

    expect(h.saved[0].rating).toBe(5);
  });

  it("stops once the project is left", async () => {
    const left = new AbortController();
    left.abort();

    await readMissingCaptureTimes([undated("a.RW2")], undefined, left.signal);

    expect(h.saved).toEqual([]);
  });
});

describe("settlePendingMetadata", () => {
  const pending = (name: string) =>
    record(name, { metadataPending: true, width: 1620, height: 1080 });

  it("reads the pending photos among the ids now, as work the user waits on", async () => {
    h.rawMeta = { frame: { width: 6240, height: 4160 }, colorTemperature: 5200 };
    pending("a.RAF");
    pending("b.RAF");

    await settlePendingMetadata(["id:a.RAF"]);

    expect(h.saved.map((p) => p.id)).toEqual(["id:a.RAF"]);
    expect(h.saved[0].exif.colorTemperature).toBe(5200);
    expect(h.metaRequests).toEqual([{ background: false }]);
  });

  it("shows what it read on the photo in the catalogue", async () => {
    h.rawMeta = { colorTemperature: 5200 };
    pending("a.RAF");

    await settlePendingMetadata(["id:a.RAF"]);

    expect(h.merged).toHaveLength(1);
    expect(h.merged[0][0]).toBe("id:a.RAF");
    expect(h.merged[0][1].exif?.colorTemperature).toBe(5200);
  });

  it("reads nothing for photos whose metadata is known", async () => {
    record("a.RAF", { exif: { colorTemperature: 5600 } });

    await settlePendingMetadata(["id:a.RAF"]);

    expect(h.libRawReads).toBe(0);
  });
});

describe("settleSelectedPhoto", () => {
  /** A pending RAW whose file read waits for `gate`, logging each read in `reads`. */
  function pendingBehind(name: string, reads: string[], gate?: Promise<void>): CatalogPhoto {
    const photo = record(name, { metadataPending: true, width: 1620, height: 1080 });
    photo.fileHandle = {
      name,
      getFile: async () => {
        reads.push(name);
        await gate;
        return file(name);
      },
    } as unknown as FileSystemFileHandle;
    return photo;
  }

  function gate() {
    let open = () => {};
    const opened = new Promise<void>((resolve) => (open = resolve));
    return { open, opened };
  }

  it("reads the pending metadata of the photo selected", async () => {
    h.rawMeta = { frame: { width: 6240, height: 4160 } };
    const reads: string[] = [];
    pendingBehind("a.RAF", reads);

    await settleSelectedPhoto("id:a.RAF");

    expect(reads).toEqual(["a.RAF"]);
    expect(h.saved[0]).toMatchObject({ id: "id:a.RAF", width: 6240, height: 4160 });
  });

  it("reads only the photo selected last once the read under way is done", async () => {
    const reads: string[] = [];
    const first = gate();
    pendingBehind("a.RAF", reads, first.opened);
    pendingBehind("b.RAF", reads);
    pendingBehind("c.RAF", reads);

    const reading = settleSelectedPhoto("id:a.RAF");
    void settleSelectedPhoto("id:b.RAF");
    void settleSelectedPhoto("id:c.RAF");
    first.open();
    await reading;

    expect(reads).toEqual(["a.RAF", "c.RAF"]);
  });

  it("reads no more once the selection moves to a photo with nothing pending", async () => {
    const reads: string[] = [];
    const first = gate();
    pendingBehind("a.RAF", reads, first.opened);
    pendingBehind("b.RAF", reads);

    const reading = settleSelectedPhoto("id:a.RAF");
    void settleSelectedPhoto("id:b.RAF");
    void settleSelectedPhoto(null);
    first.open();
    await reading;

    expect(reads).toEqual(["a.RAF"]);
  });

  it("starts afresh after a run of reads has ended", async () => {
    const reads: string[] = [];
    pendingBehind("a.RAF", reads);
    pendingBehind("b.RAF", reads);

    await settleSelectedPhoto("id:a.RAF");
    await settleSelectedPhoto("id:b.RAF");

    expect(reads).toEqual(["a.RAF", "b.RAF"]);
  });
});

describe("rebuildThumbnails", () => {
  it("replaces a preview-sized record with libraw's frame", async () => {
    h.embedded = new Blob(["embedded-jpeg"]);
    h.blobSize = { width: 1920, height: 1280 };
    h.rawMeta = { frame: { width: 6240, height: 4160 } };
    const stale = record("a.RAF", { width: 1920, height: 1280 });
    const rebuilt: CatalogPhoto[] = [];

    await rebuildThumbnails([stale], undefined, (p) => rebuilt.push(p));

    expect(rebuilt[0]).toMatchObject({ width: 6240, height: 4160 });
    expect(await thumbText(rebuilt[0])).toBe("jpeg:768x512");
    expect(h.saved.map((p) => p.id)).toEqual(["id:a.RAF"]);
  });
});

describe("reimportPhotos", () => {
  it("refreshes a RAW's size and white balance from libraw", async () => {
    h.embedded = new Blob(["embedded-jpeg"]);
    h.blobSize = { width: 1920, height: 1280 };
    h.rawMeta = { frame: { width: 6240, height: 4160 }, colorTemperature: 4800 };
    const stale = record("a.RAF", { width: 1920, height: 1280 });
    const reimported: CatalogPhoto[] = [];

    const result = await reimportPhotos([stale], undefined, (p) => reimported.push(p));

    expect(result).toEqual({ ok: 1, failed: 0 });
    expect(reimported[0]).toMatchObject({ width: 6240, height: 4160 });
    expect(reimported[0].exif.colorTemperature).toBe(4800);
  });

  it("reads the metadata an import left pending, and clears the mark", async () => {
    h.embedded = new Blob(["embedded-jpeg"]);
    h.blobSize = { width: 1620, height: 1080 };
    h.rawMeta = { frame: { width: 6240, height: 4160 }, colorTemperature: 4800 };
    const pending = record("a.RAF", { metadataPending: true, width: 1620, height: 1080 });

    await reimportPhotos([pending]);

    expect(h.saved[0]).toMatchObject({ width: 6240, height: 4160 });
    expect(h.saved[0].metadataPending).toBeUndefined();
  });
});

// Another program saved the file again, often at the same size (#493).
describe("reimportPhotos on a file saved again", () => {
  /** A record whose file holds what `contents` says when it is read. */
  function saved(name: string, contents: () => number, extra: Partial<CatalogPhoto> = {}): CatalogPhoto {
    const getFile = async () => new File([new Uint8Array(64).fill(contents())], name, { lastModified: 5_000 });
    return record(name, { fileHandle: { name, getFile } as unknown as FileSystemFileHandle, ...extra });
  }
  const again = async (photo: CatalogPhoto) => {
    await reimportPhotos([h.catalog.find((p) => p.id === photo.id)!], undefined, (p, change) => changeInCatalog(p, change));
    return h.catalog.find((p) => p.id === photo.id)!.fileRevision;
  };

  it.each(["a.jpg", "a.NEF"])("names the new contents of %s, and keeps the name while they stay", async (name) => {
    h.embedded = new Blob(["embedded-jpeg"]);
    let contents = 1;
    const photo = saved(name, () => contents);

    const first = await again(photo);
    expect(first).toBeTruthy();
    expect(await again(photo)).toBe(first);
    contents = 2;
    expect(await again(photo)).not.toBe(first);
  });

  it("gives a photo and its virtual copy the same name", async () => {
    const master = saved("a.jpg", () => 1);
    const copy = saved("a.jpg", () => 1, { id: "copy", copyOf: master.id });

    await reimportPhotos([master, copy]);

    expect(h.saved[0].fileRevision).toBeTruthy();
    expect(h.saved[1].fileRevision).toBe(h.saved[0].fileRevision);
  });

  it.each([
    ["it decodes", new Blob(["embedded-jpeg"])],
    ["it doesn't", null],
  ])("drops what was decoded of the old contents while it read the new ones, when %s", async (_what, embedded) => {
    h.embedded = embedded;
    const photo = saved("a.NEF", () => 1);
    await reimportPhotos([photo]);
    expect(h.dropped.slice(h.droppedAtStore)).toContain("a.NEF:64:0");
  });

  it("leaves an offline copy of the old contents, which tells that the photo needs a new one", async () => {
    await reimportPhotos([saved("a.NEF", () => 1)]);
    expect(h.dropped).toContain("a.NEF:64:0");
    expect(h.droppedKept).toEqual([]);
  });

  it("keeps the time and the hash of what it read, for a later open to compare with", async () => {
    await reimportPhotos([saved("a.jpg", () => 1)]);
    expect(h.saved[0]).toMatchObject({ fileModified: 5_000, fileHash: await hashContents(new Uint8Array(64).fill(1).buffer) });
  });

  describe("asked to, if its contents changed", () => {
    const ifChanged = (photo: CatalogPhoto, changes: RebuiltChange[] = []) =>
      reimportPhotos([photo], undefined, (_p, change) => changes.push(change), undefined, { background: true, ifChanged: true });

    it("takes on the time alone of a file that holds what it did", async () => {
      const fileHash = (await hashContents(new Uint8Array(64).fill(1).buffer))!;
      const photo = saved("a.NEF", () => 1, { fileHash, fileModified: 1_000 });
      const changes: RebuiltChange[] = [];

      expect(await ifChanged(photo, changes)).toEqual({ ok: 1, failed: 0 });

      expect(changes).toEqual([{ fileModified: 5_000 }]);
      expect(h.dropped).toEqual([]);
      expect(h.libRawReads).toBe(0);
    });

    it("reads a file that holds something else, as a re-import does", async () => {
      h.embedded = new Blob(["embedded-jpeg"]);
      const changes: RebuiltChange[] = [];
      await ifChanged(saved("a.NEF", () => 2, { fileHash: "aa", fileModified: 1_000 }), changes);
      expect(contentsRevision(changes[0])).toBeDefined();
      expect(changes[0].thumbnailBlob).toBeDefined();
    });

    it("reads a file whose contents nothing tells of", async () => {
      const changes: RebuiltChange[] = [];
      await ifChanged(saved("a.jpg", () => 1), changes);
      expect(changes[0].thumbnailBlob).toBeDefined();
    });
  });

  it("leaves a RAW whose decode was passed over in the background for a later open", async () => {
    h.passedOver = true;
    h.floatFailure = "transient";
    const photo = saved("a.NEF", () => 1);

    expect(await reimportPhotos([photo], undefined, undefined, undefined, { background: true })).toEqual({ ok: 0, failed: 0 });

    expect(h.saved).toEqual([]);
    expect(h.floatDecodes).toEqual([true]);
  });

  it("stores nothing of a read that a later one of the same file overtook", async () => {
    let contents = 1;
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const photo = record("a.jpg", {
      fileHandle: {
        name: "a.jpg",
        async getFile() {
          const mine = contents;
          const f = new File([new Uint8Array(64).fill(mine)], "a.jpg", { lastModified: 5_000 });
          const read = f.arrayBuffer.bind(f);
          f.arrayBuffer = async () => {
            if (mine === 1) await held;
            return read();
          };
          return f;
        },
      } as unknown as FileSystemFileHandle,
    });

    const early = reimportPhotos([photo]);
    await new Promise((r) => setTimeout(r, 0));
    contents = 2;
    await reimportPhotos([photo]);
    const late = h.saved.length;
    release();

    expect(await early).toEqual({ ok: 1, failed: 0 });
    expect(late).toBe(1);
    expect(h.saved).toHaveLength(1);
  });
});

describe("a photo that changes while its preview is rebuilt", () => {
  // These passes walk a list read before their decodes, which take a while. What
  // they store goes onto the photo as the catalogue holds it by then.

  it("keeps a rating and keywords given meanwhile when a missing preview is repaired", async () => {
    const broken = record("broken.jpg", { width: 0, decodeError: "RAW decode failed" });
    changeInCatalog(broken, { rating: 4, keywords: ["dusk"] });
    const repaired: CatalogPhoto[] = [];

    await repairMissingPreviews([broken], (p) => repaired.push(p));

    expect(h.saved).toHaveLength(1);
    expect(h.saved[0]).toMatchObject({ rating: 4, keywords: ["dusk"], width: 4000 });
    expect(h.saved[0].decodeError).toBeUndefined();
    expect(repaired).toEqual(h.saved);
  });

  it("stores nothing for a photo that left the catalogue meanwhile", async () => {
    const broken = record("broken.jpg", { width: 0 });
    h.catalog = [];
    const repaired: CatalogPhoto[] = [];

    await repairMissingPreviews([broken], (p) => repaired.push(p));

    expect(h.saved).toEqual([]);
    expect(repaired).toEqual([]);
  });

  it("stores no preview built for a turn the photo no longer has", async () => {
    const broken = record("broken.jpg", { width: 0 });
    changeInCatalog(broken, { rotation: 90 });

    await repairMissingPreviews([broken]);

    expect(h.saved).toEqual([]);
  });

  it("keeps a change made meanwhile when every preview is rebuilt", async () => {
    const photo = record("a.jpg", { width: 100, height: 75 });
    changeInCatalog(photo, { flag: "pick" });

    await rebuildThumbnails([photo]);

    expect(h.saved[0]).toMatchObject({ flag: "pick", width: 4000 });
  });

  it("keeps a change made meanwhile when a photo is imported again", async () => {
    const photo = record("a.jpg", { width: 100, height: 75 });
    changeInCatalog(photo, { colorLabel: "red" });

    const result = await reimportPhotos([photo]);

    expect(result).toEqual({ ok: 1, failed: 0 });
    expect(h.saved[0]).toMatchObject({ colorLabel: "red", width: 4000 });
  });

  it("keeps a change made meanwhile when an imported-again photo won't decode", async () => {
    h.blobSize = { width: 0, height: 0 };
    const photo = record("a.jpg", { width: 100, height: 75 });
    changeInCatalog(photo, { colorLabel: "red" });

    const result = await reimportPhotos([photo]);

    expect(result).toEqual({ ok: 0, failed: 1 });
    expect(h.saved[0]).toMatchObject({ colorLabel: "red", width: 100 });
    expect(h.saved[0].decodeError).toBeTruthy();
  });

  it("counts a photo removed or turned meanwhile neither as re-imported nor as unreadable", async () => {
    const removed = record("gone.jpg", { width: 100, height: 75 });
    const turned = record("turned.jpg", { width: 100, height: 75 });
    h.catalog = h.catalog.filter((p) => p.id !== removed.id);
    changeInCatalog(turned, { rotation: 90 });

    const result = await reimportPhotos([removed, turned]);

    expect(result).toEqual({ ok: 0, failed: 0 });
    expect(h.saved).toEqual([]);
  });

  it("gives an imported-again RAW that won't decode its own decode's reason", async () => {
    h.blobSize = { width: 0, height: 0 };
    const photo = record("a.NEF", { width: 100, height: 75 });

    await reimportPhotos([photo]);

    expect(h.saved[0].decodeError).toBe("This RAW file can't be decoded.");
  });

  it("doesn't count an unreadable photo removed meanwhile as unreadable", async () => {
    h.blobSize = { width: 0, height: 0 };
    const removed = record("gone.jpg", { width: 100, height: 75 });
    h.catalog = [];

    const result = await reimportPhotos([removed]);

    expect(result).toEqual({ ok: 0, failed: 0 });
  });
});

describe("what a pass hands on to the catalogue", () => {
  // Only the fields it changed: the catalogue takes them onto the photo as it holds
  // it once the preview is written, and another window may have turned the photo
  // during that write.
  const keys = (changes: RebuiltChange[]) => changes.map((change) => Object.keys(change).sort());

  it("a repair hands on the preview, its size and the cleared reason", async () => {
    const broken = record("broken.jpg", { width: 0, height: 0, decodeError: "RAW decode failed" });
    const changes: RebuiltChange[] = [];

    await repairMissingPreviews([broken], (_photo, change) => changes.push(change));

    expect(keys(changes)).toEqual([
      ["decodeError", "height", "thumbnailBlob", "thumbnailUrl", "width"],
    ]);
    expect(changes[0]).toMatchObject({ width: 4000, height: 3000 });
  });

  it("a rebuild that keeps the size hands on the preview alone", async () => {
    const photo = record("a.jpg", { width: 4000, height: 3000 });
    const changes: RebuiltChange[] = [];

    await rebuildThumbnails([photo], undefined, (_photo, change) => changes.push(change));

    expect(keys(changes)).toEqual([["thumbnailBlob", "thumbnailUrl"]]);
  });

  it("a re-import hands on the details it read again and the new preview", async () => {
    const photo = record("a.jpg", { width: 4000, height: 3000, dateCreated: 1_600_000_000_000 });
    const changes: RebuiltChange[] = [];

    await reimportPhotos([photo], undefined, (_photo, change) => changes.push(change));

    expect(keys(changes)).toEqual([["exif", "fileHash", "fileModified", "fileRevision", "thumbnailBlob", "thumbnailUrl"]]);
  });

  // A preview built from the file shows no edit, whatever the one it replaces
  // showed, so Develop must not take it for the edited look.
  describe("of a photo whose preview showed its edit", () => {
    const EDIT = "0123456789abcdef";

    it("a repair hands on that the new preview shows no edit", async () => {
      const broken = record("broken.jpg", { width: 0, height: 0, previewEdit: EDIT });
      const changes: RebuiltChange[] = [];

      await repairMissingPreviews([broken], (_photo, change) => changes.push(change));

      expect(keys(changes)[0]).toContain("previewEdit");
      expect(changes[0].previewEdit).toBeUndefined();
      expect(h.saved[0].previewEdit).toBeUndefined();
    });

    it("a rebuild hands on that the new preview shows no edit", async () => {
      const photo = record("a.jpg", { width: 4000, height: 3000, previewEdit: EDIT });
      const changes: RebuiltChange[] = [];

      await rebuildThumbnails([photo], undefined, (_photo, change) => changes.push(change));

      expect(keys(changes)).toEqual([["previewEdit", "thumbnailBlob", "thumbnailUrl"]]);
      expect(changes[0].previewEdit).toBeUndefined();
      expect(h.saved[0].previewEdit).toBeUndefined();
    });

    it("a re-import hands on that the new preview shows no edit", async () => {
      const photo = record("a.jpg", { width: 4000, height: 3000, previewEdit: EDIT });
      const changes: RebuiltChange[] = [];

      await reimportPhotos([photo], undefined, (_photo, change) => changes.push(change));

      expect(keys(changes)[0]).toContain("previewEdit");
      expect(changes[0].previewEdit).toBeUndefined();
      expect(h.saved[0].previewEdit).toBeUndefined();
    });

    it("a re-import that keeps the preview keeps the edit it shows", async () => {
      h.blobSize = { width: 0, height: 0 };
      const photo = record("a.jpg", { width: 4000, height: 3000, previewEdit: EDIT });
      const changes: RebuiltChange[] = [];

      await reimportPhotos([photo], undefined, (_photo, change) => changes.push(change));

      expect(keys(changes)[0]).not.toContain("previewEdit");
      expect(h.saved[0].previewEdit).toBe(EDIT);
    });
  });
});

describe("preDecodeRawsForCache", () => {
  // The pre-fill shares libraw with Develop; it must not hold up the photo the
  // user opens while it runs.
  it("decodes as background work", async () => {
    await preDecodeRawsForCache([record("DSC_0001.NEF")], { force: true });
    expect(h.floatDecodes).toEqual([true]);
  });

  // A cached decode is served without libraw, so Develop could take the as-shot
  // white balance only from the photo's record.
  it("leaves a RAW whose as-shot white balance is still pending for a later pass", async () => {
    await preDecodeRawsForCache([record("DSC_0001.NEF", { metadataPending: true })], {
      force: true,
    });
    expect(h.floatDecodes).toEqual([]);
  });

  it("goes by the catalogue's record, which the metadata pass cleared since", async () => {
    const photo = record("DSC_0001.NEF", { metadataPending: true });
    changeInCatalog(photo, { metadataPending: undefined });

    await preDecodeRawsForCache([photo], { force: true });

    expect(h.floatDecodes).toEqual([true]);
  });
});

// Develop refuses to remember a marginal decode and rejects one whose colours
// disagree with the camera's own preview; the background pass has to hold the
// same line, or a bad frame is cached once and served on every later open.
describe("preDecodeRawsForCache choosing what to remember", () => {
  const key = "DSC_0001.NEF:64:0";

  beforeEach(() => {
    h.rawFloat = { width: 4, height: 2, oriented: true };
  });

  it("writes a decode the check accepts", async () => {
    await preDecodeRawsForCache([record("DSC_0001.NEF")], { force: true });
    expect(h.cacheWrites).toEqual([[key, 4, 2]]);
  });

  it("does not write a decode the check will not have cached (a suspicious one)", async () => {
    h.rawFloat = { width: 4, height: 2, oriented: true, suspicious: true };
    h.verdict = { use: true, cache: false };

    await preDecodeRawsForCache([record("DSC_0001.NEF")], { force: true });

    expect(h.cacheWrites).toEqual([]);
    expect(h.judged).toHaveLength(1);
  });

  it("does not write a decode whose colours the check rejected", async () => {
    h.verdict = { use: false, cache: false };

    await preDecodeRawsForCache([record("DSC_0001.NEF")], { force: true });

    expect(h.cacheWrites).toEqual([]);
    expect(h.judged).toHaveLength(1);
  });

  it("judges the decode as it will be cached, against the embedded preview", async () => {
    const preview = new Blob(["jpeg"], { type: "image/jpeg" });
    h.embedded = preview;
    h.rawFloat = { width: 4, height: 2, oriented: false, suspicious: true };

    await preDecodeRawsForCache([record("DSC_0001.NEF", { rotation: 90 })], { force: true });

    expect(h.judged).toEqual([{ suspicious: true, size: [2, 4], preview }]);
  });

  it("judges without a preview when the camera embedded none, and still writes", async () => {
    h.embedded = null;

    await preDecodeRawsForCache([record("DSC_0001.NEF")], { force: true });

    expect(h.judged).toEqual([{ suspicious: undefined, size: [4, 2], preview: null }]);
    expect(h.cacheWrites).toEqual([[key, 4, 2]]);
  });

  // libraw fails the same way on every pass for an unsupported body; the
  // preview is only worth reading once there is a decode to judge.
  it("leaves the embedded preview alone when libraw has no decode", async () => {
    h.rawFloat = null;

    await preDecodeRawsForCache([record("DSC_0001.NEF")], { force: true });

    expect(h.previewReads).toBe(0);
    expect(h.judged).toEqual([]);
    expect(h.cacheWrites).toEqual([]);
  });

  it("counts a rejected decode as done", async () => {
    h.verdict = { use: false, cache: false };
    const progress: [number, number][] = [];

    await preDecodeRawsForCache([record("DSC_0001.NEF")], {
      force: true,
      onProgress: (done, total) => progress.push([done, total]),
    });

    expect(progress).toEqual([[0, 1], [1, 1]]);
  });
});

// In Electron each arrayBuffer() of a file copies it whole, and in the browser
// it reads it off the disk again: a RAW's decode chain reads it once and hands
// the bytes on.
describe("whole-file reads per photo", () => {
  const PREVIEW = { width: 1620, height: 1080, payload: 500_000 };

  it("imports a RAW whose camera preview lies at its start without reading it whole", async () => {
    const whole = counted(new File([rawBytes(5 * MiB, [{ at: 200_000, ...PREVIEW }])], "a.NEF"));
    h.embedded = new Blob(["embedded-jpeg"]);
    h.blobSize = { width: PREVIEW.width, height: PREVIEW.height };
    const handle = { kind: "file", name: "a.NEF", getFile: async () => whole };

    const photo = await importPhoto(handle as unknown as FileSystemFileHandle, null);

    expect(photo?.metadataPending).toBe(true);
    expect(h.wholeReads).toBe(0);
  });

  it("reads a pending RAW whole once for its metadata", async () => {
    const photo = record("a.NEF", { metadataPending: true });

    await readPendingMetadata([photo]);

    expect(h.libRawReads).toBe(1);
    expect(h.wholeReads).toBe(1);
  });

  it("reads a RAW once when the pixel stage builds its preview", async () => {
    h.embedded = new Blob(["embedded-jpeg"]);
    h.blobSize = { width: 1620, height: 1080 };

    await buildPhoto(file("a.NEF"), null, null);

    expect(h.libRawReads).toBe(1);
    expect(h.wholeReads).toBe(1);
  });

  it("reads a RAW once when its preview falls through to the inline decode chain", async () => {
    h.blobSize = { width: 0, height: 0 };
    h.embedded = new Blob(["embedded-jpeg"]);
    h.rawFloat = { width: 960, height: 640 };

    const photo = await buildPhoto(file("a.NEF"), null, null);

    expect(await thumbText(photo!)).toBe("jpeg:768x512");
    expect(h.wholeReads).toBe(1);
  });

  it("reads a JPEG once, as before", async () => {
    await buildPhoto(file("a.jpg", "image/jpeg"), null, null);

    expect(h.wholeReads).toBe(1);
  });

  it("reads a RAW once to rebuild a preview through the whole decode chain", async () => {
    h.embedded = new Blob(["embedded-jpeg"]);
    h.blobSize = { width: 400, height: 300 }; // too small for the grid: rendered instead
    h.rawFloat = { width: 960, height: 640 };

    const blob = await buildPreviewBlob(record("a.NEF"));

    expect(blob).not.toBeNull();
    expect(h.floatDecodes).toHaveLength(1);
    expect(h.wholeReads).toBe(1);
  });

  it.each([
    ["repairs a missing preview", (p: CatalogPhoto) => repairMissingPreviews([p])],
    ["rebuilds a preview", (p: CatalogPhoto) => rebuildThumbnails([p])],
    ["re-imports a photo", (p: CatalogPhoto) => reimportPhotos([p])],
  ])("reads a RAW once when it %s, libraw's metadata included", async (_what, pass) => {
    h.embedded = new Blob(["embedded-jpeg"]);
    h.blobSize = { width: 400, height: 300 };
    h.rawFloat = { width: 960, height: 640 };

    await pass(record("a.NEF", { width: 0, height: 0 }));

    expect(h.libRawReads).toBe(1);
    expect(h.wholeReads).toBe(1);
  });
});
