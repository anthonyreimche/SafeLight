// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The worker-side import pixel task: decode → orient → thumbnail encode for
// the formats the fast path covers. Bitmaps are stand-ins carrying geometry
// (as in import-photos.test), so the baked rotation and the true-frame-size
// bookkeeping are observable from the returned thumbnail and dimensions.

import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  /** What readFilePreview was asked for: the decoder and the long edge, in order. */
  previews: [] as [string, number][],
  /** What it answers: a bitmap's size and the full image's. */
  preview: null as { bitmap: [number, number]; full: [number, number] } | null,
  /** The size decodeNetpbm decodes to, or null for a file it can't read. */
  netpbm: null as [number, number] | null,
}));

vi.mock("@/raw/file-codes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/raw/file-codes")>()),
  readFilePreview: async (_file: ArrayBuffer, decoder: string, maxEdge: number) => {
    h.previews.push([decoder, maxEdge]);
    if (!h.preview) return null;
    const [width, height] = h.preview.full;
    return { bitmap: bitmapOf(...h.preview.bitmap), width, height };
  },
}));

vi.mock("@/raw/netpbm", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/raw/netpbm")>()),
  decodeNetpbm: async () => (h.netpbm ? bitmapOf(...h.netpbm) : null),
}));

import { runThumbTask, type ThumbTaskInput } from "./import-thumb-task";

const bytes = (...b: number[]) => new Uint8Array(b);

// A complete minimal baseline JPEG: 4000×3000 SOF0, one entropy pair, EOI.
const MINIMAL_JPEG = bytes(
  0xff, 0xd8,
  0xff, 0xe0, 0x00, 0x04, 0x00, 0x00,
  0xff, 0xc0, 0x00, 0x0b,
  0x08, 0x0b, 0xb8, 0x0f, 0xa0,
  0x01, 0x01, 0x11, 0x00,
  0xff, 0xda, 0x00, 0x02, 0x11, 0x22,
  0xff, 0xd9,
);

function bitmapOf(width: number, height: number): ImageBitmap {
  return { width, height, close() {} } as unknown as ImageBitmap;
}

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

beforeEach(() => {
  h.previews = [];
  h.preview = null;
  h.netpbm = null;
  vi.stubGlobal("OffscreenCanvas", FakeOffscreenCanvas);
  vi.stubGlobal(
    "createImageBitmap",
    async (source: unknown, opts?: ImageBitmapOptions): Promise<ImageBitmap> => {
      if (source instanceof FakeOffscreenCanvas)
        return bitmapOf(source.width, source.height);
      if (opts?.resizeWidth) return bitmapOf(opts.resizeWidth, opts.resizeHeight!);
      if (source instanceof File) return bitmapOf(800, 600); // non-JPEG image
      return bitmapOf(4000, 3000); // embedded JPEG candidate, unresized
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function input(over: Partial<ThumbTaskInput> = {}): ThumbTaskInput {
  return {
    buffer: MINIMAL_JPEG.slice().buffer,
    name: "a.NEF",
    type: "",
    lastModified: 1_600_000_000_000,
    orientation: undefined,
    previewSource: "auto",
    thumbMaxEdge: 640,
    ...over,
  };
}

const thumbTag = async (thumb: Blob) => thumb.text();

describe("runThumbTask — RAW embedded previews", () => {
  it("accepts a grid-sized preview: downscaled decode, true frame size", async () => {
    const r = await runThumbTask(input());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect({ width: r.width, height: r.height }).toEqual({ width: 4000, height: 3000 });
    await expect(thumbTag(r.thumb)).resolves.toBe("jpeg:640x480");
  });

  it("orients a sensor-native preview from the master EXIF quarter turn", async () => {
    const r = await runThumbTask(input({ orientation: 6 }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect({ width: r.width, height: r.height }).toEqual({ width: 3000, height: 4000 });
    await expect(thumbTag(r.thumb)).resolves.toBe("jpeg:480x640");
  });

  it("declines when the preview is too small for auto mode", async () => {
    const r = await runThumbTask(input({ thumbMaxEdge: 8000 }));
    expect(r).toEqual({ ok: false });
  });

  it("accepts a small preview outright in embedded mode", async () => {
    const r = await runThumbTask(
      input({ previewSource: "embedded", thumbMaxEdge: 8000 }),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.width).toBe(4000);
    await expect(thumbTag(r.thumb)).resolves.toBe("jpeg:4000x3000");
  });

  it("declines rendered mode and distrusted formats", async () => {
    expect(await runThumbTask(input({ previewSource: "rendered" }))).toEqual({ ok: false });
    expect(await runThumbTask(input({ name: "a.crw" }))).toEqual({ ok: false });
  });

  it("declines when the file holds no decodable preview", async () => {
    const r = await runThumbTask(input({ buffer: bytes(1, 2, 3, 4).buffer }));
    expect(r).toEqual({ ok: false });
  });
});

describe("runThumbTask — plain images", () => {
  it("decodes a JPEG straight to thumbnail scale and bakes the EXIF turn", async () => {
    const r = await runThumbTask(
      input({ name: "b.jpg", type: "image/jpeg", orientation: 8 }),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect({ width: r.width, height: r.height }).toEqual({ width: 3000, height: 4000 });
    await expect(thumbTag(r.thumb)).resolves.toBe("jpeg:480x640");
  });

  it("decodes a non-JPEG image at full size", async () => {
    const r = await runThumbTask(
      input({ buffer: bytes(1, 2, 3, 4).buffer, name: "c.png", type: "image/png" }),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect({ width: r.width, height: r.height }).toEqual({ width: 800, height: 600 });
    await expect(thumbTag(r.thumb)).resolves.toBe("jpeg:640x480");
  });

  it("hands a JPEG to the decoder without its Exif segment", async () => {
    const decoded: unknown[] = [];
    vi.stubGlobal(
      "createImageBitmap",
      async (source: unknown, opts?: ImageBitmapOptions): Promise<ImageBitmap> => {
        if (source instanceof FakeOffscreenCanvas) return bitmapOf(source.width, source.height);
        decoded.push(source);
        return bitmapOf(opts!.resizeWidth!, opts!.resizeHeight!);
      },
    );
    // MINIMAL_JPEG with an Exif APP1 (signature only) spliced in behind the SOI.
    const exifApp1 = bytes(0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00);
    const tagged = bytes(...MINIMAL_JPEG.subarray(0, 2), ...exifApp1, ...MINIMAL_JPEG.subarray(2));
    const r = await runThumbTask(
      input({ buffer: tagged.buffer, name: "b.jpg", type: "image/jpeg", orientation: 6 }),
    );
    expect(r.ok).toBe(true);
    const bytesDecoded = new Uint8Array(await (decoded[0] as Blob).arrayBuffer());
    expect(bytesDecoded).toEqual(MINIMAL_JPEG);
  });
});

describe("runThumbTask — TIFF and Netpbm", () => {
  it("thumbnails a TIFF from a copy big enough for the grid, sized by its full image", async () => {
    h.preview = { bitmap: [1600, 1200], full: [6400, 4800] };

    const r = await runThumbTask(input({ name: "scan.tif", type: "image/tiff", orientation: 6 }));

    expect(h.previews).toEqual([["tiff", 640]]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect({ width: r.width, height: r.height }).toEqual({ width: 4800, height: 6400 });
    await expect(thumbTag(r.thumb)).resolves.toBe("jpeg:480x640");
  });

  it("thumbnails a 16-bit PNG from its own codes, and leaves an 8-bit one to the browser", async () => {
    h.preview = { bitmap: [640, 480], full: [6400, 4800] };
    const header = (bits: number) =>
      bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0x19, 0, 0, 0, 0x12, 0xc0, bits, 2, 0, 0, 0, 0, 0, 0, 0);

    const deep = await runThumbTask(input({ buffer: header(16).buffer, name: "scan.png" }));
    expect(h.previews).toEqual([["browser", 640]]);
    expect(deep).toMatchObject({ ok: true, width: 6400, height: 4800 });

    expect(await runThumbTask(input({ buffer: header(8).buffer, name: "shot.png" }))).toMatchObject({ width: 800 });
    expect(h.previews).toHaveLength(1);
  });

  it("thumbnails a 16-bit Netpbm image from its own samples", async () => {
    h.preview = { bitmap: [640, 480], full: [6400, 4800] };
    const buffer = new TextEncoder().encode("P6 6400 4800 65535\n\0\0").buffer;

    expect(await runThumbTask(input({ buffer, name: "scan.ppm" }))).toMatchObject({ ok: true, width: 6400, height: 4800 });
    expect(h.previews).toEqual([["netpbm", 640]]);
  });

  it("thumbnails a Netpbm image and bakes the EXIF turn", async () => {
    h.netpbm = [800, 600];

    const r = await runThumbTask(input({ name: "frame.ppm", orientation: 3 }));

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect({ width: r.width, height: r.height }).toEqual({ width: 800, height: 600 });
    await expect(thumbTag(r.thumb)).resolves.toBe("jpeg:640x480");
  });

  it("declines a TIFF or Netpbm file it can't decode, for the inline chain", async () => {
    expect(await runThumbTask(input({ name: "bad.tiff" }))).toEqual({ ok: false });
    expect(await runThumbTask(input({ name: "bad.pgm" }))).toEqual({ ok: false });
  });
});
