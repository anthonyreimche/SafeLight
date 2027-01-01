// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A file an extension gives a still of is imported from that still: the record
// has the still's size in pixels, and the file's own size, type and date.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/state/settings-store", () => ({
  getSettings: () => ({ thumbMaxEdge: 768, previewSource: "auto" }),
}));
vi.mock("./import-thumb-task", () => ({
  createThumbnail: async () => new Blob(["jpeg"], { type: "image/jpeg" }),
}));
vi.mock("./import-thumb-pool", () => ({
  processThumb: async ({ buffer }: { buffer: ArrayBuffer }) =>
    buffer.byteLength === 0 ? { ok: false } : { ok: true, thumb: new Blob(["jpeg"]), width: 1920, height: 1080 },
}));

import { dropFileTypes, registerFileType } from "@/catalog/file-types";
import type { FileStill } from "@/extensions/api/library";
import { importPhoto } from "./import-record";

const MODIFIED = 1_700_000_000_000;
let still: FileStill | null;

const handle = {
  kind: "file",
  name: "MVI_1.MOV",
  getFile: async () => new File([new Uint8Array(900)], "MVI_1.MOV", { lastModified: MODIFIED }),
} as unknown as FileSystemFileHandle;

beforeEach(() => {
  still = { image: new Blob(["png"], { type: "image/png" }), mimeType: "video/quicktime", taken: 1_600_000_000_000, exif: { cameraModel: "EOS R6" } };
  registerFileType("ext", { id: "clips", label: "Video", extensions: [".mov"], still: async () => still });
  vi.stubGlobal("window", {});
  vi.stubGlobal("createImageBitmap", async () => {
    throw new Error("nothing to decode");
  });
});

afterEach(() => {
  dropFileTypes("ext");
  vi.unstubAllGlobals();
});

describe("the import of a file an extension gives a still of", () => {
  it("records the file, shown by its still", async () => {
    const photo = await importPhoto(handle, null);
    expect(photo).toMatchObject({
      filename: "MVI_1.MOV",
      fileHandle: handle,
      fileSize: 900,
      mimeType: "video/quicktime",
      width: 1920,
      height: 1080,
      dateCreated: 1_600_000_000_000,
      fileModified: MODIFIED,
    });
    expect(photo?.exif.cameraModel).toBe("EOS R6");
    expect(photo?.thumbnailBlob).toBeInstanceOf(Blob);
    expect(photo?.fileHash).toBeUndefined();
  });

  it("records one no still could be made of, without a picture", async () => {
    still = { image: null, mimeType: "video/quicktime" };
    const photo = await importPhoto(handle, null);
    expect(photo).toMatchObject({ fileSize: 900, width: 0, dateCreated: MODIFIED, thumbnailBlob: null });
    expect(photo?.decodeError).toBeTruthy();
  });
});
