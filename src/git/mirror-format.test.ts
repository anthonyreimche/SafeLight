// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The history's text: the same value gives the same bytes whatever order its
// keys were made in, a slider move is one line, numbers come back exact, and a
// photo's file holds the edit as stored, so a new default changes no file.

import { describe, expect, it } from "vitest";
import type { CatalogPhoto, EditState } from "@/catalog/types";
import { stableText } from "./stable-json";
import {
  blobFileName,
  blobMirrorPath,
  mirrorPhoto,
  mirrorPhotoText,
  mirrorWorkspace,
  MirrorTooNewError,
  parseMirrorPhoto,
  parseMirrorWorkspace,
  photoPath,
} from "./mirror-format";
import { fileOf } from "@/project/edit-files";
import { registerComputedParams, unregisterStageParams } from "@/extensions/param-registry";

const record = (over: Partial<CatalogPhoto> = {}): CatalogPhoto =>
  ({
    id: "4f0c2b9e-0000-4000-8000-000000000001",
    filename: "IMG_001.NEF",
    relPath: "2024/trip/IMG_001.NEF",
    folder: "2024/trip",
    directoryHandle: null,
    fileHandle: null,
    thumbnailBlob: null,
    thumbnailUrl: null,
    width: 6000,
    height: 4000,
    fileSize: 1,
    mimeType: "image/x-nikon-nef",
    rating: 3,
    colorLabel: "red",
    flag: "pick",
    rotation: 0,
    keywords: ["fog", "coast"],
    dateCreated: 1,
    dateImported: 2,
    exif: { iso: 100 },
    ...over,
  }) as CatalogPhoto;

const edit = (params: Record<string, unknown>, paramBag: Record<string, unknown> = {}): EditState => ({
  photoId: record().id,
  currentIndex: 1,
  stack: [
    { timestamp: 1, label: "Original", params: {} as never, paramBag: {} },
    { timestamp: 2, label: "Exposure", params: params as never, paramBag },
  ],
});

describe("stable text", () => {
  it("is the same whatever order the keys were made in", () => {
    expect(stableText({ b: 1, a: { d: [1, 2], c: "x" } })).toBe(stableText({ a: { c: "x", d: [1, 2] }, b: 1 }));
  });

  it("puts a short plain array on one line and opens out longer ones, an item a line", () => {
    const text = stableText({
      v: [1, 2, 3],
      dabs: Array.from({ length: 9 }, (_, i) => ({ y: i, x: 0.5 })),
      masks: [{ id: "m", geo: { cx: 0.5 } }],
    });
    expect(text).toContain('"v": [1,2,3]');
    expect(text).toContain('    {"x":0.5,"y":3}');
    expect(text).toContain('      "geo": {\n        "cx": 0.5\n      },');
    expect(text.endsWith("}\n")).toBe(true);
    expect(text).not.toContain("\r");
  });

  it("writes numbers exactly, -0 as 0, and refuses one JSON can't hold", () => {
    expect(JSON.parse(stableText({ a: 0.1 + 0.2 })).a).toBe(0.1 + 0.2);
    expect(stableText(-0)).toBe("0\n");
    expect(() => stableText({ a: NaN })).toThrow();
    expect(stableText({ a: undefined, b: 1 })).toBe('{\n  "b": 1\n}\n');
  });
});

describe("a photo's file", () => {
  it("lies in the edit files' shard and name", () => {
    const id = record().id;
    const { shard, name } = fileOf(id);
    expect(photoPath(id)).toBe(`photos/${shard}/${name}.json`);
  });

  it("holds the person's work and the stamps' times, never the file's facts", () => {
    const photo = mirrorPhoto(
      record({ copyOf: "master", copyName: "copy 2", stackId: "s1", stackCover: true, sourceKey: "k" }),
      edit({ exposure: 0.35 }, { "denoise.amount": 20 }),
      { photo: { rating: [10, "w"], decodeError: [11, "w"], location: [12, "w"] }, edit: [13, "w"] },
    );
    expect(photo).toMatchObject({
      copyOf: "master",
      copyName: "copy 2",
      stack: { id: "s1", cover: true },
      file: { filename: "IMG_001.NEF", relPath: "2024/trip/IMG_001.NEF", sourceKey: "k" },
      edit: { params: { exposure: 0.35 }, paramBag: { "denoise.amount": 20 } },
      changed: { rating: 10, edit: 13 },
    });
    const text = mirrorPhotoText(photo);
    for (const left of ["exif", "width", "fileSize", "dateImported", "decodeError", "previewEdit", "Original"]) expect(text).not.toContain(left);
    expect(text.indexOf('"format"')).toBeLessThan(text.indexOf('"id"'));
    expect(text.indexOf('"edit"')).toBeLessThan(text.indexOf('"changed"'));
  });

  it("holds the edit as stored, so the text doesn't depend on today's defaults", () => {
    const stored = edit({ exposure: 0.35 });
    const text = mirrorPhotoText(mirrorPhoto(record(), stored, { photo: undefined, edit: undefined }));
    expect(JSON.parse(text).edit.params).toEqual({ exposure: 0.35 });
  });

  it("follows the history's cursor, and is null for a photo never edited or with every step undone", () => {
    const state = { ...edit({ exposure: 1 }), currentIndex: 0 };
    expect(mirrorPhoto(record(), state, { photo: undefined, edit: undefined }).edit).toBeNull();
    expect(mirrorPhoto(record(), undefined, { photo: undefined, edit: undefined }).edit).toBeNull();
    expect(mirrorPhoto(record(), edit({ exposure: 1 }), { photo: undefined, edit: undefined }).edit).toEqual({ params: { exposure: 1 }, paramBag: {} });
  });

  it("leaves out the values extensions work out for each photo", () => {
    registerComputedParams("capture-sharpening", "ext.cs", ["autoRadius"]);
    try {
      const photo = mirrorPhoto(record(), edit({ exposure: 1 }, { "capture-sharpening.autoRadius": 1.3, "capture-sharpening.amount": 30 }), { photo: undefined, edit: undefined });
      expect(photo.edit!.paramBag).toEqual({ "capture-sharpening.amount": 30 });
    } finally {
      unregisterStageParams("capture-sharpening");
    }
  });

  it("reads back what it wrote, and refuses a newer format", () => {
    const photo = mirrorPhoto(record(), edit({ exposure: 0.1 + 0.2 }), { photo: { flag: [5, "x"] }, edit: undefined });
    expect(parseMirrorPhoto(mirrorPhotoText(photo))).toEqual(photo);
    expect(parseMirrorPhoto("not json")).toBeNull();
    expect(parseMirrorPhoto('{"format":1}')).toBeNull();
    expect(() => parseMirrorPhoto('{"format":2}')).toThrow(MirrorTooNewError);
  });
});

describe("per-photo data files", () => {
  it("map to the photo's folder and back to the same file name", () => {
    const id = record().id;
    const owner = (safe: string) => (safe === id ? id : undefined);
    const p = blobMirrorPath(`${id}.com.example.warp.field.bin`, owner)!;
    expect(p).toBe(`blobs/${fileOf(id).shard}/${fileOf(id).name}/com.example.warp.field.bin`);
    expect(blobFileName(p, id)).toBe(`${id}.com.example.warp.field.bin`);
    expect(blobMirrorPath("stranger.key.bin", owner)).toBeNull();
    expect(blobMirrorPath("nodot", owner)).toBeNull();
    expect(blobFileName("blobs/aa/x/..%2F..%2Fevil", id)).toBeNull();
  });
});

describe("the workspace", () => {
  it("leaves out a lock's consent and its recording time", () => {
    const ws = mirrorWorkspace("user.a", {
      id: "user.a",
      name: "Wedding",
      lock: { mode: "lock", accepted: true, recorded: { at: 5, extensions: { x: "1.0.0" } } },
    });
    expect(ws.layout).toEqual({ id: "user.a", name: "Wedding", lock: { mode: "lock", recorded: { extensions: { x: "1.0.0" } } } });
    expect(parseMirrorWorkspace(stableText({ active: "user.a", layout: { lock: { accepted: true } } }))?.layout).toEqual({ lock: {} });
    expect(mirrorWorkspace("custom", undefined)).toEqual({ active: "custom", layout: null });
  });
});

describe("a photo file from another machine", () => {
  const good = () => JSON.parse(mirrorPhotoText(mirrorPhoto(record(), undefined, { photo: undefined, edit: undefined })));
  it.each([
    ["a rating out of range", { rating: 99 }],
    ["a turn that isn't a quarter", { rotation: 45 }],
    ["a copy name that isn't text", { copyName: 5 }],
    ["an input profile that isn't text", { inputProfile: {} }],
    ["a stack cover that isn't true", { stack: { id: "s", cover: "yes" } }],
    ["a file without a path", { file: { filename: "a" } }],
    ["keywords that aren't text", { keywords: [1] }],
    ["an empty id", { id: "" }],
  ])("is refused for %s", (_what, change) => {
    expect(parseMirrorPhoto(JSON.stringify({ ...good(), ...change }))).toBeNull();
  });

  it("keeps none of the fields it doesn't know", () => {
    const read = parseMirrorPhoto(JSON.stringify({ ...good(), directoryHandle: "x", missing: true }))!;
    expect(Object.keys(read)).not.toContain("directoryHandle");
    expect(Object.keys(read)).not.toContain("missing");
  });
});
