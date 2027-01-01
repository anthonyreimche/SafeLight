// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A PNG's thumbnail goes to the import worker and a TIFF's to its decoder's, and
// whole-file decodes of big non-RAW images run two at a time however many files the import reads
// at once. Files are stand-ins carrying a name and a size.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ThumbTaskInput, ThumbTaskResult } from "./import-thumb-task";

const h = vi.hoisted(() => ({
  /** Names handed to the worker pool, in order. */
  toWorker: [] as string[],
  /** Decodes under way at once, and the most there ever were. */
  running: 0,
  peak: 0,
  /** Lets every decode that has started finish. */
  release: [] as (() => void)[],
}));

async function decoding<T>(result: T): Promise<T> {
  h.running++;
  h.peak = Math.max(h.peak, h.running);
  await new Promise<void>((resolve) => h.release.push(resolve));
  h.running--;
  return result;
}

const bitmap = { width: 4, height: 3, close() {} } as unknown as ImageBitmap;

vi.mock("./import-thumb-pool", () => ({
  processThumb: (input: ThumbTaskInput): Promise<ThumbTaskResult> => {
    h.toWorker.push(input.name);
    return decoding({ ok: true, thumb: new Blob(["thumb"]), width: 4, height: 3 });
  },
}));

vi.mock("@/state/settings-store", () => ({
  getSettings: () => ({ previewSource: "auto", thumbMaxEdge: 640 }),
  useSettings: { subscribe: () => () => {} },
}));

import { dropImageDecoders, registerImageDecoder } from "@/catalog/image-decoders";
import { decodeImportBitmap, workerThumb } from "./import-decode";

const MIB = 2 ** 20;

function fileOf(name: string, size: number): File {
  return {
    name,
    size,
    type: "",
    lastModified: 0,
    arrayBuffer: async () => new ArrayBuffer(8),
  } as unknown as File;
}

// Lets every decode started so far finish, until all of `pending` settle.
async function drain<T>(pending: Promise<T>[]): Promise<T[]> {
  let settled = false;
  const all = Promise.all(pending).finally(() => {
    settled = true;
  });
  while (!settled) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    for (const release of h.release.splice(0)) release();
  }
  return all;
}

beforeEach(() => {
  const codes = { kind: "codes" as const, width: 4, height: 3, channels: 4, bitDepth: 8, oriented: false };
  registerImageDecoder("safelight.tiff", {
    id: "tiff",
    label: "TIFF",
    extensions: [".tif"],
    concurrency: 8,
    decode: () => decoding({ ...codes, data: new Uint8ClampedArray(4 * 3 * 4) }),
  });
  vi.stubGlobal("ImageData", class {});
  vi.stubGlobal("createImageBitmap", async () => bitmap);
  h.toWorker = [];
  h.running = 0;
  h.peak = 0;
  h.release = [];
});

afterEach(() => {
  dropImageDecoders("safelight.tiff");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("workerThumb", () => {
  it("hands a PNG to the import worker, and leaves a TIFF or Netpbm file to its decoder", async () => {
    const results = await drain([
      workerThumb(fileOf("shot.png", MIB), undefined),
      workerThumb(fileOf("scan.tif", MIB), undefined),
      workerThumb(fileOf("frame.ppm", MIB), undefined),
    ]);

    expect(h.toWorker).toEqual(["shot.png"]);
    expect(results.map((r) => r?.ok)).toEqual([true, undefined, undefined]);
  });

  it("hands over big non-RAW files two at a time", async () => {
    const files = Array.from({ length: 8 }, (_, i) => fileOf(`scan-${i}.png`, 200 * MIB));

    const results = await drain(files.map((f) => workerThumb(f, undefined)));

    expect(h.peak).toBe(2);
    expect(results.every((r) => r?.ok)).toBe(true);
  });

  it("leaves small files unthrottled", async () => {
    const files = Array.from({ length: 4 }, (_, i) => fileOf(`small-${i}.png`, MIB));

    await drain(files.map((f) => workerThumb(f, undefined)));

    expect(h.peak).toBe(4);
  });
});

describe("decodeImportBitmap", () => {
  it("decodes big non-RAW files inline two at a time", async () => {
    const files = Array.from({ length: 8 }, (_, i) => fileOf(`scan-${i}.tif`, 200 * MIB));

    const results = await drain(files.map((f) => decodeImportBitmap(f, undefined, undefined, undefined, undefined, undefined, false)));

    expect(h.peak).toBe(2);
    expect(results).toEqual(files.map(() => ({ bitmap, oriented: false })));
  });
});
