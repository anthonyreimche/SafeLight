// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// api.catalog.embeddedPreview: a RAW's camera JPEG, read only where the
// original is already readable.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { rawPhoto } from "@/raw/raw-photo.test-support";
import { extractRawPreview } from "@/raw/raw-preview";
import { readEmbeddedPreview } from "./embedded-preview";

vi.mock("@/raw/raw-preview", async (importActual) => ({
  ...(await importActual<typeof import("@/raw/raw-preview")>()),
  extractRawPreview: vi.fn(),
}));

const JPEG = new Blob(["jpeg"], { type: "image/jpeg" });

beforeEach(() => {
  vi.mocked(extractRawPreview).mockReset();
  vi.mocked(extractRawPreview).mockResolvedValue(JPEG);
});

describe("readEmbeddedPreview", () => {
  it("gives a RAW's embedded JPEG, extracted from the original", async () => {
    const photo = rawPhoto("DSC_0001.NEF");
    expect(await readEmbeddedPreview(photo)).toBe(JPEG);
    const file = vi.mocked(extractRawPreview).mock.calls[0]![0];
    expect(file.name).toBe("DSC_0001.NEF");
  });

  it("gives null for a file that isn't RAW", async () => {
    expect(await readEmbeddedPreview(rawPhoto("IMG_0001.JPG"))).toBeNull();
    expect(extractRawPreview).not.toHaveBeenCalled();
  });

  it("gives null for a format whose embedded preview is distrusted", async () => {
    expect(await readEmbeddedPreview(rawPhoto("IMG_0001.CRW"))).toBeNull();
    expect(extractRawPreview).not.toHaveBeenCalled();
  });

  it("gives null for a photo that is missing or has no file handle", async () => {
    expect(await readEmbeddedPreview(undefined)).toBeNull();
    expect(await readEmbeddedPreview({ fileHandle: null })).toBeNull();
    expect(extractRawPreview).not.toHaveBeenCalled();
  });

  it("gives null, without asking, while access isn't granted", async () => {
    const requestPermission = vi.fn(async () => "granted" as PermissionState);
    const getFile = vi.fn(async () => new File([new Uint8Array(8)], "DSC_0001.NEF"));
    const handle = {
      kind: "file",
      name: "DSC_0001.NEF",
      queryPermission: async () => "prompt" as PermissionState,
      requestPermission,
      getFile,
    } as unknown as FileSystemFileHandle;
    expect(await readEmbeddedPreview({ fileHandle: handle })).toBeNull();
    expect(requestPermission).not.toHaveBeenCalled();
    expect(getFile).not.toHaveBeenCalled();
  });

  it("gives null when the file won't open or nothing in it decodes", async () => {
    const photo = rawPhoto("DSC_0001.NEF");
    vi.mocked(extractRawPreview).mockResolvedValueOnce(null);
    expect(await readEmbeddedPreview(photo)).toBeNull();
    vi.mocked(extractRawPreview).mockRejectedValueOnce(new Error("bad"));
    expect(await readEmbeddedPreview(photo)).toBeNull();
    const unreadable = {
      fileHandle: {
        kind: "file",
        name: "DSC_0001.NEF",
        getFile: async () => {
          throw new Error("moved");
        },
      } as unknown as FileSystemFileHandle,
    };
    expect(await readEmbeddedPreview(unreadable)).toBeNull();
  });
});
