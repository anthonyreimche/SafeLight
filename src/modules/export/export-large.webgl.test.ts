// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Chromium gives a canvas past 5760² pixels a smaller buffer without a word, and
// a photo drawn into it loses its top and right edges. Here photos that large go
// through the whole export and the files are read back, with nothing faked.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { photo } from "@/catalog/stored-edit.fixtures";
import { setCatalogStorage, type CatalogStorage } from "@/catalog/storage";
import { CURRENT_PROCESS_VERSION, LEGACY_PROCESS_VERSION, normalizeParams, type CatalogPhoto, type EditState } from "@/catalog/types";
import { LARGE, WHOLE, cornersAt, cornersOf, largePicture } from "@/rendering/webgl/large-frame.test-support";
import { getDefaultExportSettings, renderPhotosToBlobs, type ExportSettings } from "./export-image";

let large: CatalogPhoto;
let processVersion = CURRENT_PROCESS_VERSION;

beforeAll(async () => {
  const file = new File([await largePicture().convertToBlob({ type: "image/png" })], "large.png", { type: "image/png" });
  large = {
    ...photo("large"),
    ...LARGE,
    filename: "large.png",
    relPath: "large.png",
    mimeType: "image/png",
    fileHandle: { kind: "file", name: "large.png", getFile: async () => file } as unknown as FileSystemFileHandle,
  };
  const edit = (): EditState => ({
    photoId: "large",
    stack: [{ timestamp: 0, label: "Original", params: normalizeParams({ processVersion }), paramBag: {} }],
    currentIndex: 0,
  });
  setCatalogStorage({
    getEditState: async () => edit(),
    getCachedImage: async () => null,
    putCachedImage: async () => {},
  } as unknown as CatalogStorage);
});

afterAll(() => setCatalogStorage(null));

async function exported(settings: Partial<ExportSettings>, version = CURRENT_PROCESS_VERSION): Promise<Blob> {
  processVersion = version;
  const [rendered] = await renderPhotosToBlobs([large], { ...getDefaultExportSettings(), longEdge: null, sharpenAmount: 0, ...settings });
  expect(rendered.failure).toBeUndefined();
  if (!rendered.blob) throw new Error("nothing was exported");
  expect([rendered.width, rendered.height]).toEqual([LARGE.width, LARGE.height]);
  return rendered.blob;
}

async function cornersOfPicture(blob: Blob) {
  const bitmap = await createImageBitmap(blob);
  try {
    return { width: bitmap.width, height: bitmap.height, corners: cornersOf(bitmap) };
  } finally {
    bitmap.close();
  }
}

/** An uncompressed 8-bit TIFF's size and corners, by its first directory. */
async function cornersOfTiff(blob: Blob) {
  const view = new DataView(await blob.arrayBuffer());
  const little = view.getUint16(0) === 0x4949;
  const directory = view.getUint32(4, little);
  const tag = (wanted: number): number => {
    for (let i = 0; i < view.getUint16(directory, little); i++) {
      const entry = directory + 2 + i * 12;
      if (view.getUint16(entry, little) !== wanted) continue;
      const short = view.getUint16(entry + 2, little) === 3 && view.getUint32(entry + 4, little) === 1;
      return short ? view.getUint16(entry + 8, little) : view.getUint32(entry + 8, little);
    }
    throw new Error(`no tag ${wanted}`);
  };
  const [width, height, strips, samples] = [256, 257, 273, 277].map(tag);
  const corners = cornersAt({ width, height }, (x, y) => new Uint8Array(view.buffer, strips + (y * width + x) * samples, 3));
  return { width, height, corners };
}

const SHARPENED = { sharpenAmount: 50, sharpenRadius: 1 };

describe("a photo past the largest canvas, exported at 8 bits", { timeout: 120_000 }, () => {
  it.each<[string, Partial<ExportSettings>, number?]>([
    ["a JPEG", { format: "image/jpeg" }],
    ["a sharpened JPEG", { format: "image/jpeg", ...SHARPENED }],
    ["a sharpened JPEG of an older edit", { format: "image/jpeg", ...SHARPENED }, LEGACY_PROCESS_VERSION],
  ])("is whole as %s", async (_name, settings, version) => {
    expect(await cornersOfPicture(await exported(settings, version))).toEqual({ ...LARGE, corners: WHOLE });
  });

  it.each<[string, Partial<ExportSettings>]>([
    ["a TIFF", {}],
    ["a sharpened TIFF", SHARPENED],
  ])("is whole as %s", async (_name, settings) => {
    const file = await exported({ format: "image/tiff", tiffBitDepth: 8, ...settings });
    expect(await cornersOfTiff(file)).toEqual({ ...LARGE, corners: WHOLE });
  });
});
