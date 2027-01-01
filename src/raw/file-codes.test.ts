// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A TIFF's, 16-bit PNG's or 16-bit netpbm file's own codes, at the file's bit depth and with the
// colour its profile describes, and the frame and thumbnail made of them.

import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encodePng16 } from "@/modules/export/png16";
import { encodeTiff } from "@/modules/export/tiff";
import { buildIccProfile, pngChunk } from "@/rendering/color-space";
import { grayIccProfile, lutIccProfile } from "@/rendering/icc.test-support";
import { codesFrom } from "./carried-decoders.test-support";
import * as fileCodes from "./file-codes";
import { codesFrame, codesPicture, codesThumb, type FileCodes } from "./file-codes";
import { halfBits, halfToFloat32 } from "./half-float";
import { field, TYPE, buildTiffWithTrailer, type Field } from "./tiff.test-support";

type Decoder = Parameters<typeof codesFrom>[1];

/** A file's codes as its decoder and core read them together. */
async function readFileCodes(file: Blob, decoder: Decoder): Promise<FileCodes | null> {
  const from = await codesFrom(file, decoder);
  return from && fileCodes.readFileCodes(from);
}

async function readFilePreview(file: Blob | ArrayBuffer, decoder: Decoder, maxEdge: number): Promise<fileCodes.FilePreview | null> {
  const from = await codesFrom(file instanceof Blob ? file : new Blob([file]), decoder, { targetEdge: maxEdge });
  return from && fileCodes.readFilePreview(from, maxEdge);
}

const srgbDecode = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

interface TiffSpec {
  width: number;
  height: number;
  /** Interleaved, `channels` to a pixel. */
  samples: number[];
  channels: number;
  bits: 8 | 16 | 32;
  photometric?: number;
  littleEndian?: boolean;
  extra?: Field[];
  /** The stored bytes, for samples stored some other way than as they are. */
  stored?: Uint8Array;
  /** The rows of each strip, and the order the file holds the strips in. */
  strips?: { rows: number; order: number[] };
}

function tiffOf({ width, height, samples, channels, bits, photometric, littleEndian = true, extra = [], stored, strips }: TiffSpec): Blob {
  let trailer = new Uint8Array(samples.length * (bits / 8));
  const view = new DataView(trailer.buffer);
  samples.forEach((v, i) => {
    if (bits === 32) view.setFloat32(i * 4, v, littleEndian);
    else if (bits === 16) view.setUint16(i * 2, v, littleEndian);
    else view.setUint8(i, v);
  });
  trailer = stored?.slice() ?? trailer;
  const { rows, order } = strips ?? { rows: height, order: [0] };
  const stripBytes = (trailer.length / height) * rows;
  const pieces = order.map((_, i) => trailer.slice(i * stripBytes, (i + 1) * stripBytes));
  trailer = Uint8Array.from(order.flatMap((i) => [...pieces[i]]));
  const offsets = pieces.map((_, i) => order.slice(0, order.indexOf(i)).reduce((sum, j) => sum + pieces[j].length, 0));
  const fields = (offset: number) => [
    field(0x0100, TYPE.LONG, width),
    field(0x0101, TYPE.LONG, height),
    field(0x0102, TYPE.SHORT, ...Array<number>(channels).fill(bits)),
    field(0x0103, TYPE.SHORT, 1),
    field(0x0106, TYPE.SHORT, photometric ?? (channels >= 3 ? 2 : 1)),
    field(0x0111, TYPE.LONG, ...offsets.map((o) => o + offset)),
    field(0x0115, TYPE.SHORT, channels),
    field(0x0116, TYPE.LONG, rows),
    field(0x0117, TYPE.LONG, ...pieces.map((p) => p.length)),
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

  it.each([[[0, 1, 2]], [[2, 0, 1]]])("puts strips stored in the order %j together", async (order) => {
    const samples = Array.from({ length: 2 * 5 * 3 }, (_, i) => i * 1009);
    for (const littleEndian of [true, false]) {
      const file = tiffOf({ width: 2, height: 5, channels: 3, bits: 16, samples, littleEndian, strips: { rows: 2, order } });
      expect([...((await readFileCodes(file, "tiff"))?.data ?? [])]).toEqual(samples);
    }
  });

  it("shows what a file cut short still holds", async () => {
    const file = tiffOf({ width: 2, height: 2, channels: 3, bits: 16, samples: Array<number>(12).fill(9) });
    const codes = await readFileCodes(file.slice(0, file.size - 4), "tiff");

    expect([...(codes?.data ?? [])]).toEqual([...Array<number>(10).fill(9), 0, 0]);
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

  it("reads a scanner's profile of lookup tables, at either bit depth", async () => {
    const extra = [icc(lutIccProfile({ tag: "mft2", pcs: "Lab " }))];
    const of = (bits: 8 | 16, grey: number) =>
      readFileCodes(tiffOf({ width: 1, height: 1, channels: 3, bits, samples: [grey, grey, grey], extra }), "tiff");
    const [deep] = pixels(await of(16, 128 * 257));

    // The scanner's crosstalk leaves equal codes a little apart, and its gammas
    // are about 2.
    expect(deep[0]).not.toBeCloseTo(deep[2], 2);
    expect(deep[1]).toBeGreaterThan(0.18);
    expect(deep[1]).toBeLessThan(0.28);
    expect(pixels(await of(8, 128))[0]).toEqual(near(deep));
  });

  describe("in floating point", () => {
    const FLOAT = field(SAMPLE_FORMAT, TYPE.SHORT, 3, 3, 3);
    const samples = [0.18, 4.5, -0.25];

    it.each([true, false])("are light already, whites past 1 and all (little-endian %s)", async (littleEndian) => {
      const codes = await readFileCodes(
        tiffOf({ width: 1, height: 1, channels: 3, bits: 32, samples, littleEndian, extra: [FLOAT] }),
        "tiff",
      );

      expect(codes).toMatchObject({ bits: 32, colour: null });
      expect(pixels(codes)[0]).toEqual(near(samples));
    });

    it("go through the profile when there is one, past its white too", async () => {
      const through = async (profile: Uint8Array, values: number[]) =>
        pixels(
          await readFileCodes(
            tiffOf({ width: 1, height: 1, channels: 3, bits: 32, samples: values, extra: [FLOAT, icc(profile)] }),
            "tiff",
          ),
        )[0];

      expect(await through(buildIccProfile("prophoto-rgb"), [0.5, 0.5, 0.5])).toEqual(near([1, 1, 1].map(() => 0.5 ** 1.8)));
      expect((await through(buildIccProfile("prophoto-rgb"), [2, 2, 2]))[1]).toBeGreaterThan(1.5);
      const [r, , b] = await through(buildIccProfile("srgb"), [0.5, 1, -0.5]);
      expect(r).toBeCloseTo(srgbDecode(0.5), 3);
      expect(b).toBeCloseTo(-srgbDecode(0.5), 3);
    });

    it("read at half precision", async () => {
      const codes = await readFileCodes(
        tiffOf({ width: 1, height: 1, channels: 3, bits: 16, samples: samples.map(halfBits), extra: [FLOAT] }),
        "tiff",
      );

      expect(pixels(codes)[0]).toEqual(near(samples));
    });

    it.each([
      [16, true], [16, false], [32, true], [32, false],
    ] as const)("undo the floating-point predictor at %i bits (little-endian %s)", async (bits, littleEndian) => {
      const size = bits / 8;
      const values = [...samples, 0.5, 1.5, 7];
      const heaviestFirst = values.map((v) => {
        const view = new DataView(new ArrayBuffer(size));
        if (bits === 32) view.setFloat32(0, v);
        else view.setUint16(0, halfBits(v));
        return new Uint8Array(view.buffer);
      });
      const apart = Array.from({ length: size }, (_, b) => heaviestFirst.map((bytes) => bytes[b])).flat();
      const stored = Uint8Array.from(apart, (v, i) => v - (i >= 3 ? apart[i - 3] : 0));
      const extra = [FLOAT, field(317, TYPE.SHORT, 3)];
      const codes = await readFileCodes(
        tiffOf({ width: 2, height: 1, channels: 3, bits, samples: values, littleEndian, stored, extra }),
        "tiff",
      );

      expect(pixels(codes).flat()).toEqual(near(values));
    });

    it("read grey, and what isn't a number as black", async () => {
      const grey = { width: 2, height: 1, channels: 1, bits: 32 as const, extra: [field(SAMPLE_FORMAT, TYPE.SHORT, 3)] };
      const codes = await readFileCodes(tiffOf({ ...grey, samples: [NaN, 0.5] }), "tiff");

      expect(pixels(codes)).toEqual([near([0, 0, 0]), near([0.5, 0.5, 0.5])]);
    });

    it.each([
      ["none", "none"],
      ["lzw", "horizontal"],
      ["deflate", "float"],
      ["lzw", "float"],
    ] as const)("unpack %s with predictor %s as another encoder writes it", async (compression, predictor) => {
      const samples = Uint16Array.from({ length: 40 * 30 * 3 }, (_, i) => (i * 7919) % 65536);
      const file = await sharp(samples, { raw: { width: 40, height: 30, channels: 3 } })
        .pipelineColourspace("rgb16")
        .toColourspace("scrgb")
        .tiff({ compression, predictor })
        .toBuffer();
      const codes = await readFileCodes(new Blob([Uint8Array.from(file)]), "tiff");

      expect(codes).toMatchObject({ width: 40, height: 30, bits: 32 });
      const furthest = Math.max(...Array.from(codes?.data ?? [], (v, i) => Math.abs(v - srgbDecode(samples[i] / 65535))));
      expect(furthest).toBeLessThan(1e-5);
    });
  });

  it("leaves an RGB profile on CMYK samples unused", async () => {
    const extra = [icc(buildIccProfile("prophoto-rgb"))];
    const cmyk = tiffOf({ width: 1, height: 1, channels: 4, bits: 8, samples: [0, 0, 0, 0], photometric: 5, extra });
    const codes = await readFileCodes(cmyk, "tiff");

    expect(codes).toMatchObject({ bits: 8, colour: null });
    expect(pixels(codes)[0]).toEqual(near([1, 1, 1]));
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

  it.each([
    [1, 1], [2, 3], [5, 1], [1, 9], [4, 4], [40, 30],
  ])("puts an interlaced one of %i × %i together as another encoder writes it", async (width, height) => {
    const samples = Uint16Array.from({ length: width * height * 3 }, (_, i) => (i * 7919) % 65536);
    const file = await sharp(samples, { raw: { width, height, channels: 3 } })
      .toColourspace("rgb16")
      .png({ progressive: true })
      .toBuffer();
    expect(file[28]).toBe(1);
    const codes = await readFileCodes(new Blob([Uint8Array.from(file)]), "browser");

    expect(codes).toMatchObject({ width, height, bits: 16 });
    expect([...(codes?.data ?? [])]).toEqual([...samples]);
  });

  it("shows a fully transparent pixel as black", async () => {
    const pixel = (alpha: number) => [0x80, 0, 0x80, 0, 0x80, 0, alpha, alpha];
    const codes = await readFileCodes(await pngOf(ihdr(2, 1, 16, 6), [[0, ...pixel(0), ...pixel(255)]]), "browser");

    expect(pixels(codes).map((p) => p[1])).toEqual(near([0, srgbDecode(0x8000 / 65535)]));
  });

  it.each([
    ["8 bits a channel", () => pngOf(ihdr(1, 1, 8, 2), [[0, 1, 2, 3]])],
    ["interlaced some other way", () => pngOf(ihdr(1, 1, 16, 2, 2), [[0, 1, 2, 3, 4, 5, 6]])],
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

describe("a netpbm file's codes", () => {
  const binary = (header: string, samples: number[]) =>
    new Blob([header, Uint8Array.from(samples.flatMap((v) => [v >> 8, v & 255]))]);

  it("are its 16-bit samples", async () => {
    const samples = [0x1000, 0x1001, 0x10ff, 0xffff, 0, 0x8000];
    const colour = await readFileCodes(binary("P6\n# a scan\n2 1\n65535\n", samples), "netpbm");
    const grey = await readFileCodes(binary("P5 3 2 65535\n", samples), "netpbm");

    expect(colour).toMatchObject({ width: 2, height: 1, channels: 3, bits: 16, colour: null });
    expect([...(colour?.data ?? [])]).toEqual(samples);
    expect(grey).toMatchObject({ width: 3, height: 2, channels: 1 });
    expect([...(grey?.data ?? [])]).toEqual(samples);
  });

  it("stretch from the white the file names, and read as text too", async () => {
    const twelve = await readFileCodes(binary("P5 3 1 4095\n", [0, 1365, 4095]), "netpbm");
    const text = await readFileCodes(new Blob(["P2 3 1 4095\n0 1365\n4095\n"]), "netpbm");

    expect([...(twelve?.data ?? [])]).toEqual([0, 21845, 65535]);
    expect([...(text?.data ?? [])]).toEqual([0, 21845, 65535]);
  });

  it.each([
    ["holds 8 bits", () => new Blob(["P5 2 1 255\n", Uint8Array.of(1, 2)]), [1, 1, 1, 255, 2, 2, 2, 255]],
    ["is a bitmap", () => new Blob(["P1 2 1\n01"]), [255, 255, 255, 255, 0, 0, 0, 255]],
  ])("are opaque 8-bit RGBA where it %s", async (_, file, rgba) => {
    const codes = await readFileCodes(file(), "netpbm");
    expect(codes).toMatchObject({ channels: 4, bits: 8, colour: null });
    expect([...(codes?.data ?? [])]).toEqual(rgba);
  });

  it.each([
    ["is cut short", () => binary("P5 3 1 65535\n", [1, 2])],
    ["says something else", () => new Blob(["P2 2 1 65535\n12 x"])],
  ])("are none where it %s", async (_, file) => {
    expect(await readFileCodes(file(), "netpbm")).toBeNull();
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
