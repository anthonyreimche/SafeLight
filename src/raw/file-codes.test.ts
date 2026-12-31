// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A TIFF's or 16-bit PNG's own codes, at the file's bit depth and with the
// colour its profile describes, and the frame and thumbnail made of them.

import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encodePng16 } from "@/modules/export/png16";
import { encodeTiff } from "@/modules/export/tiff";
import { buildIccProfile, pngChunk } from "@/rendering/color-space";
import { grayIccProfile } from "@/rendering/icc.test-support";
import { codesFrame, codesPicture, codesThumb, readFileCodes, readFilePreview, type FileCodes } from "./file-codes";
import { halfToFloat32 } from "./half-float";
import { field, TYPE, buildTiffWithTrailer, type Field } from "./tiff.test-support";

const srgbDecode = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

interface TiffSpec {
  width: number;
  height: number;
  /** Interleaved, `channels` to a pixel. */
  samples: number[];
  channels: number;
  bits: 8 | 16;
  photometric?: number;
  littleEndian?: boolean;
  extra?: Field[];
}

function tiffOf({ width, height, samples, channels, bits, photometric, littleEndian = true, extra = [] }: TiffSpec): Blob {
  const trailer = new Uint8Array(samples.length * (bits / 8));
  const view = new DataView(trailer.buffer);
  samples.forEach((v, i) => (bits === 16 ? view.setUint16(i * 2, v, littleEndian) : view.setUint8(i, v)));
  const fields = (offset: number) => [
    field(0x0100, TYPE.LONG, width),
    field(0x0101, TYPE.LONG, height),
    field(0x0102, TYPE.SHORT, ...Array<number>(channels).fill(bits)),
    field(0x0103, TYPE.SHORT, 1),
    field(0x0106, TYPE.SHORT, photometric ?? (channels >= 3 ? 2 : 1)),
    field(0x0111, TYPE.LONG, offset),
    field(0x0115, TYPE.SHORT, channels),
    field(0x0116, TYPE.LONG, height),
    field(0x0117, TYPE.LONG, trailer.length),
    ...extra,
  ];
  const { trailerOffset } = buildTiffWithTrailer([{ fields: fields(0) }], { littleEndian, trailer });
  return new Blob([buildTiffWithTrailer([{ fields: fields(trailerOffset) }], { littleEndian, trailer }).buffer]);
}

const icc = (bytes: Uint8Array): Field => field(34675, TYPE.UNDEFINED, ...bytes);
const EXTRA_SAMPLES = 338;
const SAMPLE_FORMAT = 339;

/** The frame's first pixels as [r, g, b], or a failure naming what was read. */
function pixels(codes: FileCodes | null): number[][] {
  if (!codes) throw new Error("no codes were read");
  const floats = halfToFloat32(codesFrame(codes, {}).data);
  return Array.from({ length: floats.length / 4 }, (_, i) => [...floats.subarray(i * 4, i * 4 + 3)]);
}

const near = (values: number[], digits = 3) => values.map((v) => expect.closeTo(v, digits));

describe("a TIFF's codes", () => {
  it("keeps 16-bit samples 8 bits can't tell apart", async () => {
    const samples = [0x1000, 0x1001, 0x1002, 0x1080, 0x10ff, 0x1100];
    const codes = await readFileCodes(tiffOf({ width: 2, height: 1, channels: 3, bits: 16, samples }), "tiff");

    expect(codes?.bits).toBe(16);
    expect([...(codes?.data ?? [])]).toEqual(samples);
    expect(pixels(codes)[0]).toEqual(near([0x1000, 0x1001, 0x1002].map((v) => srgbDecode(v / 65535)), 5));
  });

  it.each(["lzw", "deflate"] as const)("unpacks %s with a predictor as another encoder writes it", async (compression) => {
    const samples = Uint16Array.from({ length: 40 * 30 * 3 }, (_, i) => (i * 7919) % 65536);
    const file = await sharp(samples, { raw: { width: 40, height: 30, channels: 3 } })
      .toColourspace("rgb16")
      .tiff({ compression, predictor: "horizontal" })
      .toBuffer();
    const codes = await readFileCodes(new Blob([Uint8Array.from(file)]), "tiff");

    expect(codes).toMatchObject({ width: 40, height: 30, bits: 16 });
    expect([...(codes?.data ?? [])]).toEqual([...samples]);
  });

  it("reads big-endian samples", async () => {
    const samples = [0x1234, 0xabcd, 0x0001];
    const codes = await readFileCodes(
      tiffOf({ width: 1, height: 1, channels: 3, bits: 16, samples, littleEndian: false }),
      "tiff",
    );

    expect([...(codes?.data ?? [])]).toEqual(samples);
  });

  it.each(["prophoto-rgb", "adobe-rgb", "display-p3"] as const)("reads %s codes through the profile", async (space) => {
    // Equal codes are neutral in every one of them, whatever its curve.
    const samples = [0x8000, 0x8000, 0x8000, 0, 0xffff, 0];
    const codes = await readFileCodes(
      tiffOf({ width: 2, height: 1, channels: 3, bits: 16, samples, extra: [icc(buildIccProfile(space))] }),
      "tiff",
    );
    const [grey, green] = pixels(codes);

    expect(grey[0]).toBeCloseTo(grey[1], 3);
    expect(grey[2]).toBeCloseTo(grey[1], 3);
    if (space === "prophoto-rgb") expect(grey[1]).toBeCloseTo(0.5 ** 1.8, 3);
    // Their green lies outside sRGB, and nothing clips it.
    expect(green[0]).toBeLessThan(-0.05);
  });

  it("reads 8-bit codes through the profile too", async () => {
    const extra = [icc(buildIccProfile("prophoto-rgb"))];
    const codes = await readFileCodes(tiffOf({ width: 1, height: 1, channels: 3, bits: 8, samples: [128, 128, 128], extra }), "tiff");

    expect(codes?.bits).toBe(8);
    expect(pixels(codes)[0]).toEqual(near(Array<number>(3).fill((128 / 255) ** 1.8)));
  });

  it("reads greyscale at 16 bits, through its own curve when it has one", async () => {
    const spec = { width: 1, height: 1, channels: 1, bits: 16 as const, samples: [0x4001] };
    const plain = await readFileCodes(tiffOf(spec), "tiff");
    const tagged = await readFileCodes(tiffOf({ ...spec, extra: [icc(grayIccProfile(1.8))] }), "tiff");
    const inverted = await readFileCodes(tiffOf({ ...spec, photometric: 0 }), "tiff");

    expect(pixels(plain)[0]).toEqual(near(Array<number>(3).fill(srgbDecode(0x4001 / 65535)), 4));
    expect(pixels(tagged)[0]).toEqual(near(Array<number>(3).fill((0x4001 / 65535) ** 1.8), 3));
    expect(pixels(inverted)[0]).toEqual(near(Array<number>(3).fill(srgbDecode(0xbffe / 65535)), 3));
  });

  it.each([
    ["cut short", () => buildIccProfile("prophoto-rgb").subarray(0, 200)],
    ["for CMYK", () => {
      const cmyk = buildIccProfile("prophoto-rgb").slice();
      cmyk.set(new TextEncoder().encode("CMYK"), 16);
      return cmyk;
    }],
    ["of no profile at all", () => new Uint8Array(300).fill(7)],
  ])("reads codes with a profile %s as sRGB, at their bit depth", async (_, bytes) => {
    const codes = await readFileCodes(
      tiffOf({ width: 1, height: 1, channels: 3, bits: 16, samples: [0x8001, 0x4001, 0x2001], extra: [icc(bytes())] }),
      "tiff",
    );

    expect(codes?.colour).toBeNull();
    expect(pixels(codes)[0]).toEqual(near([0x8001, 0x4001, 0x2001].map((v) => srgbDecode(v / 65535))));
  });

  it("takes a profile that describes sRGB as no profile", async () => {
    const extra = [icc(buildIccProfile("srgb"))];
    const codes = await readFileCodes(tiffOf({ width: 1, height: 1, channels: 3, bits: 8, samples: [9, 9, 9], extra }), "tiff");

    expect(codes).toMatchObject({ bits: 8, colour: null });
  });

  it("shows a saved selection's pixels, and only an alpha channel's empty ones as black", async () => {
    const samples = [0x8000, 0x8000, 0x8000, 0, 0x8000, 0x8000, 0x8000, 0xffff];
    const of = (kind: number) =>
      readFileCodes(
        tiffOf({ width: 2, height: 1, channels: 4, bits: 16, samples, extra: [field(EXTRA_SAMPLES, TYPE.SHORT, kind)] }),
        "tiff",
      );
    const mid = srgbDecode(0x8000 / 65535);

    expect(pixels(await of(0)).map((p) => p[0])).toEqual(near([mid, mid]));
    expect(pixels(await of(2)).map((p) => p[0])).toEqual(near([0, mid]));
  });

  it("leaves floating-point and CMYK samples to the 8-bit reading, and their profile unused", async () => {
    const extra = [icc(buildIccProfile("prophoto-rgb"))];
    const half = tiffOf({
      width: 1, height: 1, channels: 3, bits: 16, samples: [0x3c00, 0, 0],
      extra: [field(SAMPLE_FORMAT, TYPE.SHORT, 3, 3, 3), ...extra],
    });
    const cmyk = tiffOf({ width: 1, height: 1, channels: 4, bits: 8, samples: [0, 0, 0, 0], photometric: 5, extra });

    expect(await readFileCodes(half, "tiff")).toMatchObject({ bits: 8, colour: null });
    // The decoder reads CMYK only where there is a window.
    vi.stubGlobal("window", {});
    expect(await readFileCodes(cmyk, "tiff")).toMatchObject({ bits: 8, colour: null });
    vi.unstubAllGlobals();
  });

  it("is null for a file that isn't a TIFF", async () => {
    expect(await readFileCodes(new Blob([new Uint8Array(16)]), "tiff")).toBeNull();
  });

  it("reads back Safelight's own 16-bit ProPhoto export", async () => {
    const rgba = Uint16Array.from([1000, 1001, 1002, 65535, 40000, 40001, 40002, 65535]);
    const file = encodeTiff(rgba, 2, 1, { bitDepth: 16, icc: buildIccProfile("prophoto-rgb") });
    const codes = await readFileCodes(new Blob([file.slice()]), "tiff");

    expect([...(codes?.data ?? [])]).toEqual([1000, 1001, 1002, 40000, 40001, 40002]);
    expect(codes?.colour).not.toBeNull();
  });
});

const WIDTH = 7;
const HEIGHT = 5;
const RGBA16 = Uint16Array.from({ length: WIDTH * HEIGHT * 4 }, (_, i) => (i % 4 === 3 ? 65535 : (i * 4099) % 65536));
const RGB16 = [...RGBA16].filter((_, i) => i % 4 !== 3);

/** A PNG of `rows`, each its filter byte and bytes, as the spec lays them out. */
async function pngOf(ihdr: number[], rows: number[][], chunks: Uint8Array[] = []): Promise<Blob> {
  const packed = await new Response(
    new Blob([Uint8Array.from(rows.flat())]).stream().pipeThrough(new CompressionStream("deflate")),
  ).arrayBuffer();
  return new Blob([
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", Uint8Array.from(ihdr)),
    ...chunks.map((c) => c.slice()),
    pngChunk("IDAT", new Uint8Array(packed)),
    pngChunk("IEND", new Uint8Array(0)),
  ]);
}

const ihdr = (w: number, h: number, bits: number, type: number, interlace = 0) => [0, 0, 0, w, 0, 0, 0, h, bits, type, 0, 0, interlace];

describe("a 16-bit PNG's codes", () => {
  it("reads back Safelight's own 16-bit PNG export, with its profile", async () => {
    const plain = await readFileCodes(await encodePng16(RGBA16, WIDTH, HEIGHT, {}), "browser");
    const tagged = await readFileCodes(
      await encodePng16(RGBA16, WIDTH, HEIGHT, { icc: buildIccProfile("adobe-rgb") }),
      "browser",
    );

    expect(plain).toMatchObject({ width: WIDTH, height: HEIGHT, channels: 3, bits: 16, colour: null });
    expect([...(plain?.data ?? [])]).toEqual(RGB16);
    expect([...(tagged?.data ?? [])]).toEqual(RGB16);
    expect(tagged?.colour).not.toBeNull();
  });

  it("undoes every row filter", async () => {
    // One grey pixel to a column; each row says the same samples its own way.
    const samples = [[0x0102, 0x0304, 0xff06], [0x1112, 0x0304, 0x0016], [0x2122, 0x8384, 0x0026], [0x3132, 0x0304, 0x9036], [0x0142, 0x7344, 0x0046]];
    const bytes = samples.map((row) => row.flatMap((v) => [v >> 8, v & 255]));
    const paeth = (a: number, b: number, c: number) => {
      const p = a + b - c;
      const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
      return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
    };
    const rows = bytes.map((row, y) => [
      y,
      ...row.map((v, i) => {
        const a = i >= 2 ? row[i - 2] : 0;
        const b = y > 0 ? bytes[y - 1][i] : 0;
        const c = y > 0 && i >= 2 ? bytes[y - 1][i - 2] : 0;
        const guess = [0, a, b, (a + b) >> 1, paeth(a, b, c)][y];
        return (v - guess) & 255;
      }),
    ]);

    const codes = await readFileCodes(await pngOf(ihdr(3, 5, 16, 0), rows), "browser");

    expect(codes).toMatchObject({ channels: 1, bits: 16 });
    expect([...(codes?.data ?? [])]).toEqual(samples.flat());
  });

  it("shows a fully transparent pixel as black", async () => {
    const pixel = (alpha: number) => [0x80, 0, 0x80, 0, 0x80, 0, alpha, alpha];
    const codes = await readFileCodes(await pngOf(ihdr(2, 1, 16, 6), [[0, ...pixel(0), ...pixel(255)]]), "browser");

    expect(pixels(codes).map((p) => p[1])).toEqual(near([0, srgbDecode(0x8000 / 65535)]));
  });

  it.each([
    ["8 bits a channel", () => pngOf(ihdr(1, 1, 8, 2), [[0, 1, 2, 3]])],
    ["interlaced", () => pngOf(ihdr(1, 1, 16, 2, 1), [[0, 1, 2, 3, 4, 5, 6]])],
    ["with colour codes of its own", () => pngOf(ihdr(1, 1, 16, 2), [[0, 1, 2, 3, 4, 5, 6]], [pngChunk("cICP", Uint8Array.of(9, 16, 0, 1))])],
    ["with a gamma that isn't sRGB's", () => pngOf(ihdr(1, 1, 16, 2), [[0, 1, 2, 3, 4, 5, 6]], [pngChunk("gAMA", Uint8Array.of(0, 1, 0x86, 0xa0))])],
    ["cut short", async () => (await pngOf(ihdr(3, 3, 16, 2), [[0, 1, 2, 3, 4, 5, 6]]))],
  ])("leaves a PNG %s to the browser", async (_, file) => {
    expect(await readFileCodes(await file(), "browser")).toBeNull();
  });

  it("leaves a profile only the browser can convert to the browser", async () => {
    const lut = buildIccProfile("prophoto-rgb").slice();
    lut.set(new TextEncoder().encode("CMYK"), 16);

    expect(await readFileCodes(await encodePng16(RGBA16, WIDTH, HEIGHT, { icc: lut }), "browser")).toBeNull();
  });

  it("leaves any other file to the browser", async () => {
    expect(await readFileCodes(new Blob([Uint8Array.of(0xff, 0xd8, 0xff, 0xe0)]), "browser")).toBeNull();
    expect(await readFileCodes(new Blob([new Uint8Array(40)]), "netpbm")).toBeNull();
  });
});

describe("what is made of the codes", () => {
  const grey = (width: number, height: number, samples: number[]): FileCodes => ({
    data: Uint16Array.from(samples), width, height, channels: 1, bits: 16, colour: null,
  });

  it("averages a frame down in linear light and turns it upright", () => {
    const frame = codesFrame(grey(4, 2, [0, 65535, 0, 0, 65535, 0, 0, 0]), { targetEdge: 2, turn: 90 });

    expect([frame.width, frame.height, frame.fullWidth, frame.fullHeight]).toEqual([1, 2, 2, 4]);
    expect([...halfToFloat32(frame.data)]).toEqual([0.5, 0.5, 0.5, 1, 0, 0, 0, 1]);
  });

  it("applies a transform in place of the file's own colour", () => {
    const codes = { ...grey(1, 1, [0x4000]), colour: null };
    const trc = Float32Array.of(0, 2);
    const frame = codesFrame(codes, {}, { trc: [trc, trc, trc], toRec709: [1, 0, 0, 0, 1, 0, 0, 0, -1] });

    const [r, , b] = halfToFloat32(frame.data);
    expect(r).toBeCloseTo((2 * 0x4000) / 65535, 3);
    expect(b).toBeCloseTo((-2 * 0x4000) / 65535, 3);
  });

  describe("thumbnails", () => {
    beforeEach(() => {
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
      vi.stubGlobal("createImageBitmap", async (image: ImageData) => image);
    });
    afterEach(() => vi.unstubAllGlobals());

    it("are sRGB, no longer than asked", async () => {
      const codes = await readFileCodes(
        tiffOf({
          width: 4, height: 2, channels: 3, bits: 16,
          samples: Array<number>(24).fill(0x8000),
          extra: [icc(buildIccProfile("prophoto-rgb"))],
        }),
        "tiff",
      );
      const thumb = (await codesThumb(codes!, 2)) as unknown as ImageData;

      expect([thumb.width, thumb.height]).toEqual([2, 1]);
      // ProPhoto's 0.5 is linear 0.287, which sRGB encodes near 0.573.
      expect(Math.abs(thumb.data[1] - 146)).toBeLessThanOrEqual(1);
      expect(thumb.data[3]).toBe(255);
    });

    it("stand for the full image they were made from", async () => {
      const samples = Array<number>(24).fill(0x8000);
      const deep = tiffOf({ width: 4, height: 2, channels: 3, bits: 16, samples });
      const plain = tiffOf({ width: 4, height: 2, channels: 3, bits: 8, samples: samples.map((v) => v >> 8) });
      const png = await encodePng16(RGBA16, WIDTH, HEIGHT, {});

      expect(await readFilePreview(deep, "tiff", 2)).toMatchObject({ bitmap: { width: 2 }, width: 4, height: 2 });
      expect(await readFilePreview(await plain.arrayBuffer(), "tiff", 2)).toMatchObject({ bitmap: { width: 4 }, width: 4 });
      expect(await readFilePreview(png, "browser", 3)).toMatchObject({ bitmap: { width: 3 }, width: WIDTH, height: HEIGHT });
      expect(await readFilePreview(new Blob([new Uint8Array(40)]), "browser", 3)).toBeNull();
    });

    it("hand 8-bit sRGB on as the bitmap it is", async () => {
      const samples = [10, 20, 30, 40, 50, 60];
      const codes = await readFileCodes(tiffOf({ width: 2, height: 1, channels: 3, bits: 8, samples }), "tiff");
      const { bitmap } = await codesPicture(codes!, { targetEdge: 1 });

      expect([...(bitmap as unknown as ImageData).data]).toEqual([10, 20, 30, 255, 40, 50, 60, 255]);
    });
  });
});
