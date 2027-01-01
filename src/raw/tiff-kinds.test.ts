// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// TIFFs of every kind through their decoder and core's colour: planes apart, floating
// point in tiles through a predictor, 10 to 14 bits a sample, and CMYK and Lab, each
// written out here strip by strip or tile by tile, or by another encoder (sharp).

import { deflateSync } from "node:zlib";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { lutIccProfile, inkXyz } from "@/rendering/icc.test-support";
import { buildIccProfile } from "@/rendering/color-space";
import { PCS_TO_REC709 } from "@/rendering/input-colour";
import { codesFrom } from "./carried-decoders.test-support";
import { codesFrame, readFileCodes, type FileCodes } from "./file-codes";
import { halfBits, halfToFloat32 } from "./half-float";
import { buildTiffWithTrailer, field, TYPE, type Field } from "./tiff.test-support";

type Kind = "u8" | "u10" | "u12" | "u14" | "u16" | "f16" | "f32";
const BITS: Record<Kind, number> = { u8: 8, u10: 10, u12: 12, u14: 14, u16: 16, f16: 16, f32: 32 };

interface PageSpec {
  width: number;
  height: number;
  channels: number;
  kind: Kind;
  /** Interleaved, `channels` to a pixel. */
  samples: readonly number[];
  photometric?: number;
  planar?: boolean;
  /** Tiles of this size, or strips of this many rows; one strip without either. */
  tile?: readonly [number, number];
  rows?: number;
  /** 3 for the floating-point predictor, 2 for the horizontal one. */
  predictor?: 2 | 3;
  littleEndian?: boolean;
  /** How many of the strips or tiles the file says it holds; all of them without. */
  listed?: number;
  extra?: Field[];
  compression?: "deflate";
}

/** A row's samples as they are stored, `stride` to a pixel. */
function storedRow(values: readonly number[], stride: number, { kind, predictor, littleEndian = true }: PageSpec): number[] {
  const bits = BITS[kind];
  if (bits % 8 !== 0) {
    // Packed end to end, the highest bit first, and each row filled up to a byte.
    const packed = values.map((v) => v.toString(2).padStart(bits, "0")).join("");
    return packed.match(/.{1,8}/g)!.map((byte) => parseInt(byte.padEnd(8, "0"), 2));
  }
  const size = bits / 8;
  const view = new DataView(new ArrayBuffer(values.length * size));
  const write = (i: number, v: number, le: boolean) => {
    if (kind === "f32") view.setFloat32(i * 4, v, le);
    else if (kind === "f16") view.setUint16(i * 2, halfBits(v), le);
    else if (kind === "u16") view.setUint16(i * 2, v, le);
    else view.setUint8(i, v);
  };
  if (predictor === 3) {
    values.forEach((v, i) => write(i, v, false));
    const apart = Array.from({ length: size }, (_, b) => values.map((_, i) => view.getUint8(i * size + b))).flat();
    return apart.map((v, i) => (v - (i >= stride ? apart[i - stride] : 0)) & 255);
  }
  values.forEach((v, i) => write(i, v, littleEndian));
  if (predictor === 2) {
    for (let i = values.length - 1; i >= stride; i--) {
      if (size === 4) view.setUint32(i * 4, view.getUint32(i * 4, littleEndian) - view.getUint32((i - stride) * 4, littleEndian), littleEndian);
      else if (size === 2) view.setUint16(i * 2, view.getUint16(i * 2, littleEndian) - view.getUint16((i - stride) * 2, littleEndian), littleEndian);
      else view.setUint8(i, view.getUint8(i) - view.getUint8(i - stride));
    }
  }
  return [...new Uint8Array(view.buffer)];
}

function pageOf(spec: PageSpec): Blob {
  const { width, height, channels, kind, samples, planar = false, tile, predictor, littleEndian = true, extra = [] } = spec;
  const [w, h] = tile ?? [width, spec.rows ?? height];
  const each = planar ? 1 : channels;
  const parts: number[][] = [];
  for (let plane = 0; plane < (planar ? channels : 1); plane++) {
    for (let top = 0; top < height; top += h) {
      for (let left = 0; left < width; left += w) {
        const part: number[] = [];
        for (let y = top; y < (tile ? top + h : Math.min(top + h, height)); y++) {
          const row: number[] = [];
          for (let x = left; x < left + w; x++) {
            // Past the picture's edge a tile holds padding, which mustn't show.
            const inside = x < width && y < height;
            for (let c = 0; c < each; c++) row.push(inside ? samples[(y * width + x) * channels + (planar ? plane : c)] : 77);
          }
          part.push(...storedRow(row, each, spec));
        }
        parts.push(spec.compression ? [...deflateSync(Uint8Array.from(part))] : part);
      }
    }
  }
  const starts = parts.map((_, i) => parts.slice(0, i).reduce((sum, p) => sum + p.length, 0));
  const offsets = (at: number) => starts.slice(0, spec.listed).map((s) => s + at);
  const layout = (at: number) =>
    tile
      ? [
          field(322, TYPE.SHORT, w),
          field(323, TYPE.SHORT, h),
          field(324, TYPE.LONG, ...offsets(at)),
          field(325, TYPE.LONG, ...parts.map((p) => p.length)),
        ]
      : [
          field(273, TYPE.LONG, ...offsets(at)),
          field(278, TYPE.LONG, h),
          field(279, TYPE.LONG, ...parts.map((p) => p.length)),
        ];
  const fields = (at: number) => [
    field(256, TYPE.LONG, width),
    field(257, TYPE.LONG, height),
    field(258, TYPE.SHORT, ...Array<number>(channels).fill(BITS[kind])),
    field(259, TYPE.SHORT, spec.compression ? 8 : 1),
    field(262, TYPE.SHORT, spec.photometric ?? (channels >= 3 ? 2 : 1)),
    field(277, TYPE.SHORT, channels),
    field(284, TYPE.SHORT, planar ? 2 : 1),
    ...(predictor ? [field(317, TYPE.SHORT, predictor)] : []),
    ...(kind[0] === "f" ? [field(339, TYPE.SHORT, ...Array<number>(channels).fill(3))] : []),
    ...layout(at),
    ...extra,
  ];
  const trailer = Uint8Array.from(parts.flat());
  const { trailerOffset } = buildTiffWithTrailer([{ fields: fields(0) }], { littleEndian, trailer });
  return new Blob([buildTiffWithTrailer([{ fields: fields(trailerOffset) }], { littleEndian, trailer }).buffer]);
}

/** A JPEG of one flat colour whose three channels are stored as they are, without
 *  a word on what they are: a quantization step of 8 at the mean alone, and Huffman
 *  tables that hold just what that takes. */
function flatJpeg(width: number, height: number, pixel: readonly number[]): number[] {
  const STEP = 8;
  const segment = (marker: number, ...body: number[]) => [0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255, ...body];
  // Codes of 4 bits for the lengths 0 to 11, and of one bit for the end of a block.
  const means = [0, 0, 0, 12, ...Array<number>(12).fill(0), ...Array.from({ length: 12 }, (_, i) => i)];
  const rest = [1, ...Array<number>(15).fill(0), 0];
  let bits = "";
  const last = [0, 0, 0];
  for (let block = 0; block < Math.ceil(width / 8) * Math.ceil(height / 8); block++) {
    pixel.forEach((v, c) => {
      const mean = Math.round(((v - 128) * 8) / STEP);
      const step = mean - last[c];
      last[c] = mean;
      const size = step === 0 ? 0 : Math.floor(Math.log2(Math.abs(step))) + 1;
      bits += size.toString(2).padStart(4, "0");
      if (size > 0) bits += (step > 0 ? step : step + 2 ** size - 1).toString(2).padStart(size, "0");
      bits += "0";
    });
  }
  const scan = bits.match(/.{1,8}/g)!.map((byte) => parseInt(byte.padEnd(8, "1"), 2)).flatMap((byte) => (byte === 255 ? [255, 0] : [byte]));
  return [
    ...[0xff, 0xd8],
    ...segment(0xdb, 0, ...Array<number>(64).fill(STEP)),
    ...segment(0xc0, 8, height >> 8, height & 255, width >> 8, width & 255, 3, ...[0, 1, 2].flatMap((id) => [id, 0x11, 0])),
    ...segment(0xc4, 0x00, ...means, 0x10, ...rest),
    ...segment(0xda, 3, ...[0, 1, 2].flatMap((id) => [id, 0]), 0, 63, 0),
    ...scan,
    ...[0xff, 0xd9],
  ];
}

function jpegPage(width: number, height: number, pixel: readonly number[], photometric: number): Blob {
  const trailer = Uint8Array.from(flatJpeg(width, height, pixel));
  const fields = (at: number) => [
    field(256, TYPE.LONG, width),
    field(257, TYPE.LONG, height),
    field(258, TYPE.SHORT, 8, 8, 8),
    field(259, TYPE.SHORT, 7),
    field(262, TYPE.SHORT, photometric),
    field(273, TYPE.LONG, at),
    field(277, TYPE.SHORT, 3),
    field(278, TYPE.LONG, height),
    field(279, TYPE.LONG, trailer.length),
  ];
  const { trailerOffset } = buildTiffWithTrailer([{ fields: fields(0) }], { littleEndian: true, trailer });
  return new Blob([buildTiffWithTrailer([{ fields: fields(trailerOffset) }], { littleEndian: true, trailer }).buffer]);
}

const read = async (file: Blob) => {
  const from = await codesFrom(file, "tiff");
  return from && readFileCodes(from);
};

/** The frame's pixels, linear Rec.709, as one run of r, g, b. */
function light(codes: FileCodes | null): number[] {
  if (!codes) throw new Error("no codes were read");
  return [...halfToFloat32(codesFrame(codes, {}).data)].filter((_, i) => i % 4 !== 3);
}

const furthest = (a: ArrayLike<number>, b: readonly number[]) =>
  b.reduce((most, v, i) => Math.max(most, Math.abs(v - a[i])), a.length === b.length ? 0 : Infinity);

const WIDTH = 21;
const HEIGHT = 19;
const ramp = (channels: number, top: number) =>
  Array.from({ length: WIDTH * HEIGHT * channels }, (_, i) => ((i * 7919) % 65536) * (top / 65535)).map((v) => (top > 9 ? Math.round(v) : Math.fround(v)));

const LAYOUTS: Pick<PageSpec, "tile" | "rows">[] = [{}, { rows: 4 }, { tile: [16, 16] }];

describe("a TIFF whose channels are planes apart", () => {
  it.each(LAYOUTS.flatMap((layout) => [true, false].flatMap((littleEndian) => [undefined, 2 as const].map((predictor) => ({ ...layout, littleEndian, predictor })))))(
    "keeps its 16 bits: $tile $rows little-endian $littleEndian predictor $predictor",
    async (layout) => {
      const samples = ramp(3, 65535);
      const codes = await read(pageOf({ ...layout, width: WIDTH, height: HEIGHT, channels: 3, kind: "u16", samples, planar: true }));

      expect(codes).toMatchObject({ width: WIDTH, height: HEIGHT, channels: 3, bits: 16 });
      expect([...codes!.data]).toEqual(samples);
    },
  );

  it.each(LAYOUTS.flatMap((layout) => (["f16", "f32"] as const).flatMap((kind) => [undefined, 2 as const, 3 as const].map((predictor) => ({ ...layout, kind, predictor })))))(
    "keeps its floating point: $kind $tile $rows predictor $predictor",
    async (layout) => {
      const samples = ramp(3, 2);
      for (const littleEndian of [true, false]) {
        const codes = await read(pageOf({ ...layout, littleEndian, width: WIDTH, height: HEIGHT, channels: 3, samples, planar: true }));

        expect(codes).toMatchObject({ channels: 3, bits: 32, colour: null });
        expect(furthest(codes!.data, samples)).toBeLessThan(layout.kind === "f16" ? 1e-3 : 1e-9);
      }
    },
  );

  it("is read at 8 bits too, through its profile, its fourth plane as its alpha", async () => {
    const samples = [10, 20, 30, 255, 200, 100, 50, 0];
    const extra = [field(338, TYPE.SHORT, 2), field(34675, TYPE.UNDEFINED, ...buildIccProfile("adobe-rgb"))];
    const codes = await read(pageOf({ width: 2, height: 1, channels: 4, kind: "u8", samples, planar: true, extra }));

    expect([...codes!.data]).toEqual(samples);
    expect(codes).toMatchObject({ bits: 8, alpha: 3 });
    expect(codes!.colour).not.toBeNull();
    expect(light(codes).slice(3)).toEqual([0, 0, 0]);
  });

  it("is null when a plane isn't there", async () => {
    const samples = [1, 2, 3, 4, 5, 6];

    expect(await read(pageOf({ width: 2, height: 1, channels: 3, kind: "u16", samples, planar: true, listed: 2 }))).toBeNull();
  });
});

describe("a TIFF of 10, 12 or 14 bits a sample", () => {
  const kinds = ["u10", "u12", "u14"] as const;

  it.each(
    LAYOUTS.flatMap((layout) => kinds.flatMap((kind) => [true, false].flatMap((littleEndian) => [true, false].map((planar) => ({ ...layout, kind, littleEndian, planar }))))),
  )("is read at its own depth, on the scale of 16 bits: %j", async (layout) => {
    const top = 2 ** BITS[layout.kind] - 1;
    const samples = ramp(3, top);
    const codes = await read(pageOf({ width: WIDTH, height: HEIGHT, channels: 3, samples, ...layout }));

    expect(codes).toMatchObject({ width: WIDTH, height: HEIGHT, channels: 3, bits: 16 });
    expect(furthest(codes!.data, samples.map((v) => (v * 65535) / top))).toBeLessThanOrEqual(0.5);
  });

  it("is grey too, its white where the file puts it", async () => {
    const page = (photometric: number) => pageOf({ width: 3, height: 1, channels: 1, kind: "u12", photometric, samples: [0, 2048, 4095] });

    expect([...(await read(page(1)))!.data]).toEqual([0, 32776, 65535]);
    expect([...(await read(page(0)))!.data]).toEqual([65535, 32759, 0]);
  });

  it("unpacks what is compressed", async () => {
    const samples = ramp(3, 4095);
    const page = pageOf({ width: WIDTH, height: HEIGHT, channels: 3, kind: "u12", samples, compression: "deflate" });

    expect(furthest((await read(page))!.data, samples.map((v) => (v * 65535) / 4095))).toBeLessThanOrEqual(0.5);
  });
});

describe("a tiled floating-point TIFF with a predictor", () => {
  it.each(
    (["f16", "f32"] as const).flatMap((kind) => ([2, 3] as const).flatMap((predictor) => [1, 3, 4].map((channels) => ({ kind, predictor, channels })))),
  )("keeps its samples: $kind predictor $predictor, $channels channels", async ({ kind, predictor, channels }) => {
    const samples = ramp(channels, 2);
    for (const littleEndian of [true, false]) {
      const codes = await read(pageOf({ kind, predictor, channels, littleEndian, samples, width: WIDTH, height: HEIGHT, tile: [16, 16] }));

      expect(codes).toMatchObject({ width: WIDTH, height: HEIGHT, channels, bits: 32 });
      expect(furthest(codes!.data, samples)).toBeLessThan(kind === "f16" ? 1e-3 : 1e-9);
    }
  });

  it.each([
    ["lzw", "horizontal"],
    ["lzw", "float"],
    ["deflate", "float"],
  ] as const)("unpacks %s with predictor %s as another encoder writes it", async (compression, predictor) => {
    const samples = Uint16Array.from({ length: 300 * 70 * 3 }, (_, i) => (i * 7919) % 65536);
    const file = await sharp(samples, { raw: { width: 300, height: 70, channels: 3 } })
      .pipelineColourspace("rgb16")
      .toColourspace("scrgb")
      .tiff({ compression, predictor, tile: true, tileWidth: 128, tileHeight: 64 })
      .toBuffer();
    const codes = await read(new Blob([Uint8Array.from(file)]));
    const decode = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

    expect(codes).toMatchObject({ width: 300, height: 70, bits: 32 });
    expect(furthest(codes!.data, Array.from(samples, (v) => decode(v / 65535)))).toBeLessThan(1e-5);
  });
});

const rec709 = ([x, y, z]: readonly number[]) =>
  [0, 3, 6].map((row) => PCS_TO_REC709[row] * x + PCS_TO_REC709[row + 1] * y + PCS_TO_REC709[row + 2] * z);

describe("a CMYK TIFF", () => {
  const CMYK = 5;
  const PROFILE = field(34675, TYPE.UNDEFINED, ...lutIccProfile({ tag: "mft2", pcs: "Lab ", inks: true, gridPoints: [9, 9, 9] }));
  const inks = [0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1];
  const expected = [0, 4, 8, 12].flatMap((at) => rec709(inkXyz(inks.slice(at, at + 4))));

  it.each([
    ["u8", false], ["u8", true], ["u16", false], ["u16", true], ["f32", false],
  ] as const)("shows its inks through its profile: %s, planes apart %s", async (kind, planar) => {
    const top = { u8: 255, u16: 65535, f32: 1 }[kind];
    const codes = await read(
      pageOf({ width: 4, height: 1, channels: 4, kind, photometric: CMYK, planar, samples: inks.map((v) => v * top), extra: [PROFILE] }),
    );

    expect(furthest(light(codes), expected)).toBeLessThan(2e-3);
  });

  it("tells 16-bit inks apart that 8 bits can't", async () => {
    const samples = [0x8000, 0, 0, 0, 0x8040, 0, 0, 0];
    const [first, , , second] = light(
      await read(pageOf({ width: 2, height: 1, channels: 4, kind: "u16", photometric: CMYK, samples, extra: [PROFILE] })),
    );

    expect(first).toBeGreaterThan(second);
  });

  it("takes each ink from white without a profile, as it did", async () => {
    const codes = await read(pageOf({ width: 1, height: 1, channels: 4, kind: "u8", photometric: CMYK, samples: [255, 51, 0, 128] }));
    const decode = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

    expect(furthest(light(codes), [0, decode(0.8 * (127 / 255)), decode(127 / 255)])).toBeLessThan(1e-3);
  });

  it("isn't put through an input profile's transform, which is for RGB", async () => {
    const page = pageOf({ width: 4, height: 1, channels: 4, kind: "u16", photometric: CMYK, samples: inks.map((v) => v * 65535), extra: [PROFILE] });
    const line = Float32Array.of(0, 1);
    const transform = { trc: [line, line, line] as [Float32Array, Float32Array, Float32Array], toRec709: [9, 0, 0, 0, 9, 0, 0, 0, 9] };
    const plain = codesFrame((await read(page))!, {});

    expect(codesFrame((await read(page))!, {}, transform as never).data).toEqual(plain.data);
  });

  it("reads the inks of one compressed as JPEG", async () => {
    const pixel = [20, 200, 120];
    const as = async (compression: "jpeg" | "lzw") => {
      const file = await sharp(Uint8Array.from({ length: 40 * 300 * 3 }, (_, i) => pixel[i % 3]), { raw: { width: 40, height: 300, channels: 3 } })
        .toColourspace("cmyk")
        .tiff({ compression, quality: 100 })
        .toBuffer();
      return read(new Blob([Uint8Array.from(file)]));
    };
    const [jpeg, whole] = [await as("jpeg"), await as("lzw")];

    expect(jpeg).toMatchObject({ width: 40, height: 300, channels: 4, bits: 8 });
    expect(new Set(whole!.data).size).toBeGreaterThan(2);
    expect(furthest(jpeg!.data, [...whole!.data])).toBeLessThanOrEqual(2);
  });

  it("with other inks is left to the 8-bit reading", async () => {
    const inkSet = field(332, TYPE.SHORT, 2);
    const page = pageOf({ width: 1, height: 1, channels: 4, kind: "u16", photometric: CMYK, samples: [0, 0, 0, 0], extra: [inkSet] });

    expect((await read(page))?.mixed).toBeUndefined();
  });
});

describe("a Lab TIFF", () => {
  // L* 50, a* 60, b* -40 under D50.
  const xyz = [0.9642 * (66 / 116 + 0.12) ** 3, (66 / 116) ** 3, 0.8249 * (66 / 116 + 0.2) ** 3];
  const CIELAB = 8;
  const ICCLAB = 9;

  it.each([
    ["u8", CIELAB, [127.5, 60, 256 - 40], 0.01],
    ["u8", ICCLAB, [127.5, 188, 88], 0.01],
    ["u16", CIELAB, [32767.5, 60 * 256, 65536 - 40 * 256], 1e-3],
    ["u16", ICCLAB, [0x7f80, 188 * 256, 88 * 256], 1e-3],
    ["f32", CIELAB, [50, 60, -40], 1e-3],
  ] as const)("is shown in its own colours: %s, kind %i", async (kind, photometric, samples, within) => {
    for (const planar of [false, true]) {
      const codes = await read(pageOf({ width: 1, height: 1, channels: 3, kind, photometric, planar, samples }));

      expect(furthest(light(codes), rec709(xyz))).toBeLessThan(within);
    }
  });

  it.each([CIELAB, ICCLAB])("is read when it is compressed as JPEG: kind %i", async (photometric) => {
    // Three channels no JPEG file says the meaning of, as TIFF writers store Lab.
    const pixel = photometric === CIELAB ? [128, 60, 30] : [128, 188, 88];
    const samples = Array.from({ length: 24 * 40 * 3 }, (_, i) => pixel[i % 3]);
    const whole = await read(pageOf({ width: 24, height: 40, channels: 3, kind: "u8", photometric, samples }));
    const jpeg = await read(jpegPage(24, 40, pixel, photometric));

    expect(jpeg).toMatchObject({ width: 24, height: 40, channels: 3, bits: 8 });
    expect(furthest(jpeg!.data, samples)).toBeLessThanOrEqual(1);
    expect(furthest(light(jpeg), light(whole))).toBeLessThan(0.01);
  });

  it("is read when its channels are said to be signed", async () => {
    const extra = [field(339, TYPE.SHORT, 2, 2, 2)];
    const codes = await read(pageOf({ width: 1, height: 1, channels: 3, kind: "u8", photometric: CIELAB, samples: [255, 0, 0], extra }));

    expect(furthest(light(codes), [1, 1, 1])).toBeLessThan(2e-3);
  });
});

describe("a frame made smaller", () => {
  it("is averaged in linear light, as any other's", async () => {
    const page = pageOf({ width: 2, height: 2, channels: 3, kind: "f32", photometric: 8, samples: [100, 0, 0, 0, 0, 0, 100, 0, 0, 0, 0, 0] });
    const codes = await read(page);
    const frame = codesFrame(codes!, { targetEdge: 1 });

    expect(halfToFloat32(frame.data)[1]).toBeCloseTo(0.5, 2);
  });
});
