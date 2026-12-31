// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The masks a photo keeps, one per model: named by what they were made from
// (the model's file, how it reads the photo, the photo's source), packed small
// and read back only when whole.

import { describe, expect, it } from "vitest";
import { maskRev, packMasks, sourceKeyOf, unpackMasks, type KeptMask } from "./kept-masks";
import type { ImageModelSpec } from "@/extensions/api/image-models";

const SHA = "d39b897ceb16ae654c1731f3dba0cf9b368d9cae74b5a57459b455cc8bfec402";
const MODEL: ImageModelSpec = {
  url: "https://huggingface.co/m/resolve/abc/model.onnx",
  sha256: SHA,
  name: "Subject model",
  inputSize: 1024,
  mean: [0.485, 0.456, 0.406],
  std: [0.229, 0.224, 0.225],
  activation: "sigmoid",
};
const PHOTO = { id: "p1", relPath: "a/IMG_1.NEF", fileSize: 1234, rotation: 0 };

function mask(sha: string, fill: number, width = 30, height = 20): KeptMask {
  return { sha256: sha, rev: `rev-${sha.slice(0, 4)}`, width, height, data: new Uint8Array(width * height).fill(fill) };
}

describe("sourceKeyOf", () => {
  it("is shared by a virtual copy and changes with the file or a rotation", () => {
    const key = sourceKeyOf(PHOTO);
    expect(sourceKeyOf({ ...PHOTO, id: "p2", copyOf: "p1" })).toBe(key);
    expect(sourceKeyOf({ ...PHOTO, fileSize: 1235 })).not.toBe(key);
    expect(sourceKeyOf({ ...PHOTO, rotation: 90 })).not.toBe(key);
    expect(sourceKeyOf({ ...PHOTO, relPath: "b/IMG_1.NEF" })).not.toBe(key);
  });

  it("changes with contents saved over the file, and not when it was only read again", () => {
    const key = sourceKeyOf(PHOTO);
    expect(sourceKeyOf({ ...PHOTO, fileRevision: "aa.1" })).not.toBe(key);
    expect(sourceKeyOf({ ...PHOTO, fileRevision: "aa" })).toBe(key);
  });
});

describe("maskRev", () => {
  it("changes with the model's file, how it reads the photo, and the source", () => {
    const rev = maskRev(MODEL, "src");
    expect(maskRev({ ...MODEL }, "src")).toBe(rev);
    expect(maskRev({ ...MODEL, name: "Another name", url: "https://elsewhere/x" }, "src")).toBe(rev);
    expect(maskRev({ ...MODEL, sha256: "e".repeat(64) }, "src")).not.toBe(rev);
    expect(maskRev({ ...MODEL, inputSize: 512 }, "src")).not.toBe(rev);
    expect(maskRev({ ...MODEL, mean: [0.5, 0.5, 0.5] }, "src")).not.toBe(rev);
    expect(maskRev({ ...MODEL, activation: "linear" }, "src")).not.toBe(rev);
    expect(maskRev(MODEL, "other")).not.toBe(rev);
  });
});

describe("packing", () => {
  it("reads back what it packed", async () => {
    const entries = [mask(SHA, 200), mask("a".repeat(64), 7, 8, 4)];
    const back = await unpackMasks(await packMasks(entries));
    expect(back).toEqual(entries);
  });

  it("packs a soft mask small", async () => {
    const packed = await packMasks([mask(SHA, 0, 2048, 1365)]);
    expect(packed.length).toBeLessThan(20_000);
  });

  it("reads nothing from bytes it didn't pack whole", async () => {
    const packed = await packMasks([mask(SHA, 9)]);
    await expect(unpackMasks(packed.subarray(0, packed.length - 3))).resolves.toBeNull();
    await expect(unpackMasks(new Uint8Array([7, 1, 2, 3]))).resolves.toBeNull();
    await expect(unpackMasks(new Uint8Array())).resolves.toBeNull();
  });
});
