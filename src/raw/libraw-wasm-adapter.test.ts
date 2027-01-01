// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { kelvinFromWhiteBalanceGains } from "@/rendering/blackbody";

const h = vi.hoisted(() => ({
  /** What the pooled libraw instance answers from metadata(); undefined is
   *  how LibRaw's own C++ errors arrive. */
  metadata: {} as Record<string, unknown> | undefined,
  /** What imageData() hands back: libraw's processed 16-bit frame. */
  pixels: undefined as Uint16Array | undefined,
  /** Makes open() reject, the way a crashed instance does. */
  openError: null as Error | null,
  /** Bytes handed to open(), in order. */
  opened: [] as Uint8Array[],
  /** Settings handed to open(), in order. */
  settings: [] as (Record<string, unknown> | undefined)[],
  acquired: 0,
  /** Whether each pool request asked to wait as background work. */
  background: [] as (boolean | undefined)[],
  released: [] as unknown[],
  /** Instances handed back broken, for the pool to replace. */
  discarded: [] as unknown[],
}));

vi.mock("./decode-pool", () => {
  const instance = {
    async open(bytes: Uint8Array, settings?: Record<string, unknown>) {
      h.opened.push(bytes);
      h.settings.push(settings);
      if (h.openError) throw h.openError;
    },
    async metadata() {
      return h.metadata;
    },
    async imageData() {
      return h.pixels;
    },
  };
  return {
    acquireInstance: async (priority?: { background?: boolean }) => {
      h.acquired++;
      h.background.push(priority?.background);
      return instance;
    },
    decodePoolFailure: () => undefined,
    releaseInstance: (inst: unknown) => {
      h.released.push(inst);
    },
    discardInstance: (inst: unknown) => {
      h.discarded.push(inst);
    },
  };
});

vi.mock("./sony-srf", () => ({ srfGains: vi.fn(() => null) }));

import { decodeRawFloatViaLibRaw, extractRawMetadata } from "./libraw-wasm-adapter";
import type { DecodeFailure, RawFloatImage } from "./decode";
import { srfGains, type FourGains } from "./sony-srf";
import { buildTiff, field, TYPE } from "./tiff.test-support";

const MIB = 1024 * 1024;
const rawBytes = (size = 2 * MIB): ArrayBuffer => new ArrayBuffer(size);

/** The decode of a 2 MiB file, failing the test when it gave no image. */
async function decodedImage(): Promise<RawFloatImage> {
  const result = await decodeRawFloatViaLibRaw(rawBytes());
  if ("failure" in result) throw new Error(`no image: ${result.failure}`);
  return result;
}

/** The smallest frame the adapter accepts: 2×2 three-channel 16-bit, with the
 *  first pixel lit to `level` in every channel and the rest black. */
function litPixelFrame(level: number): Uint16Array {
  const px = new Uint16Array(2 * 2 * 3);
  px[0] = px[1] = px[2] = level;
  return px;
}

/** The 16-bit code libraw-wasm emits for a linear value: its output is Rec.709
 *  encoded (dcraw's default transfer, power 0.45 with a 4.5 toe) whatever
 *  gamma the settings ask for. */
function code(linear: number): number {
  const y = linear < 0.018 ? linear * 4.5 : 1.099 * Math.pow(linear, 0.45) - 0.099;
  return Math.min(65535, Math.round(y * 65536));
}

/** LibRaw's linear sRGB -> ACES AP0 (D65) matrix, LibRaw_constants::aces_rgb. */
const ACES_FROM_SRGB = [
  [0.43968015, 0.38295299, 0.17736686],
  [0.08978964, 0.81343316, 0.09677734],
  [0.01754827, 0.11156156, 0.87089017],
];

/** The frame libraw hands back when asked for ACES output of a scene whose
 *  first pixel is `srgb` in linear sRGB: encoded, after the matrix. */
function acesPixelFrame(srgb: readonly number[]): Uint16Array {
  const px = new Uint16Array(2 * 2 * 3);
  ACES_FROM_SRGB.forEach((row, i) => {
    px[i] = code(row[0] * srgb[0] + row[1] * srgb[1] + row[2] * srgb[2]);
  });
  return px;
}

function firstPixel(image: RawFloatImage | DecodeFailure): number[] {
  return "failure" in image ? [] : Array.from(image.data.subarray(0, 3));
}

beforeEach(() => {
  h.metadata = {};
  h.pixels = undefined;
  h.openError = null;
  h.opened = [];
  h.settings = [];
  h.acquired = 0;
  h.background = [];
  h.released = [];
  h.discarded = [];
  // libraw runs in a Worker on shared memory; Node has the latter, not the former.
  vi.stubGlobal("Worker", class {});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("extractRawMetadata", () => {
  it("reports the frame libraw decodes and the as-shot white balance", async () => {
    h.metadata = {
      width: 6240,
      height: 4160,
      raw_width: 6384,
      raw_height: 4182,
      color_data: { cam_mul: [4.2, 2, 3.2, 2] },
    };

    await expect(extractRawMetadata(rawBytes())).resolves.toEqual({
      frame: { width: 6240, height: 4160 },
      colorTemperature: kelvinFromWhiteBalanceGains(2.1, 1, 1.6),
      asShotMultipliers: [2.1, 1, 1.6],
    });
  });

  it("takes the frame as libraw reports it — a portrait shot comes back already upright", async () => {
    h.metadata = { width: 4160, height: 6240 };

    expect((await extractRawMetadata(rawBytes()))?.frame).toEqual({ width: 4160, height: 6240 });
  });

  it("never sizes the frame from the raw sensor readout", async () => {
    // raw_width/raw_height include the masked borders — larger than any image.
    h.metadata = { width: 0, height: 0, raw_width: 6384, raw_height: 4182 };

    expect((await extractRawMetadata(rawBytes()))?.frame).toBeUndefined();
  });

  it("leaves the white balance unset when libraw exposes no camera multipliers", async () => {
    h.metadata = { width: 10, height: 10, color_data: {} };

    const meta = await extractRawMetadata(rawBytes());

    expect(meta?.frame).toEqual({ width: 10, height: 10 });
    expect(meta?.colorTemperature).toBeUndefined();
    expect(meta?.asShotMultipliers).toBeUndefined();
  });

  it("reports the exposure bias a Fujifilm DR mode left in the raw", async () => {
    h.metadata = { width: 1, height: 1, metadata_common: { ExposureCalibrationShift: -0.72 } };

    expect((await extractRawMetadata(rawBytes()))?.rawExposureBias).toBe(-0.72);
  });

  // LibRaw's own errors resolve undefined (see vendor/libraw-wasm/PATCHES.md),
  // so a call that rejects is a crash: a trap or an abort leaves the instance's
  // module unusable, and its slot goes back to the pool as a fresh instance.
  it("answers undefined when the instance crashes opening a file, and has it replaced", async () => {
    h.openError = new Error("RuntimeError: unreachable");

    await expect(extractRawMetadata(rawBytes())).resolves.toBeUndefined();
    expect(h.discarded).toHaveLength(1);
    expect(h.released).toEqual([]);
  });

  it("hands the instance back for reuse when LibRaw can't read the file's metadata", async () => {
    h.metadata = undefined;

    await expect(extractRawMetadata(rawBytes())).resolves.toBeUndefined();
    expect(h.released).toHaveLength(1);
    expect(h.discarded).toEqual([]);
  });

  it("frees the pooled instance after a successful read", async () => {
    h.metadata = { width: 1, height: 1 };

    await extractRawMetadata(rawBytes());

    expect(h.acquired).toBe(1);
    expect(h.released).toHaveLength(1);
  });

  it("skips a file below the size floor without touching the pool", async () => {
    await expect(extractRawMetadata(rawBytes(512 * 1024))).resolves.toBeUndefined();
    expect(h.acquired).toBe(0);
  });

  it("hands libraw a copy so the caller's buffer survives the transfer", async () => {
    const buffer = rawBytes();
    h.metadata = { width: 1, height: 1 };

    await extractRawMetadata(buffer);

    expect(h.opened[0].buffer).not.toBe(buffer);
    expect(h.opened[0].byteLength).toBe(buffer.byteLength);
  });

  it("hands libraw the caller's buffer itself when the caller is done with it", async () => {
    const buffer = rawBytes();
    h.metadata = { width: 1, height: 1 };

    await extractRawMetadata(buffer, undefined, true);

    expect(h.opened[0].buffer).toBe(buffer);
  });
});

describe("decodeRawFloatViaLibRaw and the caller's buffer", () => {
  beforeEach(() => {
    h.metadata = { width: 2, height: 2, color_data: { cam_mul: [1, 1, 1, 1] } };
    h.pixels = litPixelFrame(code(0.18));
  });

  it("hands libraw a copy so the caller's buffer survives the transfer", async () => {
    const buffer = rawBytes();

    await decodeRawFloatViaLibRaw(buffer);

    expect(h.opened[0].buffer).not.toBe(buffer);
    expect(h.opened[0].byteLength).toBe(buffer.byteLength);
  });

  it("hands libraw the caller's buffer itself when the caller is done with it", async () => {
    const buffer = rawBytes();

    await decodeRawFloatViaLibRaw(buffer, undefined, true);

    expect(h.opened[0].buffer).toBe(buffer);
  });
});

describe("decodeRawFloatViaLibRaw", () => {
  // LibRaw answering a file with nothing is the file's fault, not the
  // instance's: the instance is as good as before.
  it("hands the instance back for reuse after a file it can't use", async () => {
    h.metadata = { width: 2, height: 2, color_data: { cam_mul: [1, 1, 1, 1] } };
    h.pixels = undefined;

    expect(await decodeRawFloatViaLibRaw(rawBytes())).toMatchObject({ failure: "unsupported" });
    expect(h.released).toHaveLength(1);
    expect(h.discarded).toEqual([]);
  });

  it("hands the instance back for reuse when LibRaw's metadata came back empty", async () => {
    h.metadata = undefined;
    h.pixels = undefined;

    expect(await decodeRawFloatViaLibRaw(rawBytes())).toMatchObject({ failure: "unsupported" });
    expect(h.released).toHaveLength(1);
    expect(h.discarded).toEqual([]);
  });

  // The pool serves the photo being opened before background work, so the
  // decode has to say which it is.
  it("asks the pool for a background slot when the decode is background work", async () => {
    h.metadata = { width: 2, height: 2, color_data: { cam_mul: [1, 1, 1, 1] } };
    h.pixels = litPixelFrame(code(0.18));

    await decodeRawFloatViaLibRaw(rawBytes(), { background: true });
    await decodeRawFloatViaLibRaw(rawBytes());

    expect(h.background).toEqual([true, undefined]);
  });

  // libraw-wasm ignores the gamma it is asked for and always hands back
  // Rec.709-encoded samples; the float image must be scene-linear.
  it("linearizes the Rec.709 transfer libraw-wasm bakes into its samples", async () => {
    h.metadata = { width: 2, height: 2, color_data: { cam_mul: [1, 1, 1, 1] } };
    h.pixels = litPixelFrame(code(0.222));

    expect((await decodedImage()).data[1]).toBeCloseTo(0.222, 3);
  });

  it("reports the camera's as-shot multipliers with the image", async () => {
    h.metadata = { width: 2, height: 2, color_data: { cam_mul: [4.2, 2, 3.2, 0] } };
    h.pixels = litPixelFrame(code(0.222));

    const image = await decodedImage();

    expect(image.asShotMultipliers).toEqual([2.1, 1, 1.6]);
    expect(image.colorTemperature).toBe(kelvinFromWhiteBalanceGains(2.1, 1, 1.6));
  });

  it("linearizes the toe of that transfer too", async () => {
    h.metadata = { width: 2, height: 2, color_data: { cam_mul: [1, 1, 1, 1] } };
    h.pixels = litPixelFrame(code(0.01));

    expect((await decodedImage()).data[1]).toBeCloseTo(0.01, 3);
  });

  // libraw clips its output to the gamut it is asked for. ACES encloses every
  // visible colour, so the decode asks for it and converts to linear sRGB in
  // float, where a colour outside sRGB keeps a channel below black.
  it("asks libraw for ACES output", async () => {
    h.metadata = { width: 2, height: 2, color_data: { cam_mul: [1, 1, 1, 1] } };
    h.pixels = litPixelFrame(code(0.18));

    await decodeRawFloatViaLibRaw(rawBytes());

    expect(h.settings[0]).toMatchObject({ outputColor: 6 });
  });

  it("converts libraw's ACES samples to linear sRGB, then restores the white point", async () => {
    h.metadata = { width: 2, height: 2, color_data: { cam_mul: [2, 1, 1.5, 1] } };
    h.pixels = acesPixelFrame([0.15, 0.1, 0.05]);

    const [r, g, b] = firstPixel(await decodeRawFloatViaLibRaw(rawBytes()));

    expect(r).toBeCloseTo(0.3, 3);
    expect(g).toBeCloseTo(0.2, 3);
    expect(b).toBeCloseTo(0.1, 3);
  });

  it("keeps a colour outside the sRGB primaries as a channel below black", async () => {
    h.metadata = { width: 2, height: 2, color_data: { cam_mul: [1, 1, 1, 1] } };
    h.pixels = acesPixelFrame([-0.05, 0.4, 0.5]);

    const [r, g, b] = firstPixel(await decodeRawFloatViaLibRaw(rawBytes()));

    expect(r).toBeLessThan(0);
    expect(r).toBeCloseTo(-0.05, 3);
    expect(g).toBeCloseTo(0.4, 3);
    expect(b).toBeCloseTo(0.5, 3);
  });

  it("keeps a neutral pixel neutral through the conversion", async () => {
    h.metadata = { width: 2, height: 2, color_data: { cam_mul: [1, 1, 1, 1] } };
    h.pixels = litPixelFrame(code(0.18));

    const [r, g, b] = firstPixel(await decodeRawFloatViaLibRaw(rawBytes()));

    expect(Math.abs(r / g - 1)).toBeLessThan(1e-6);
    expect(Math.abs(b / g - 1)).toBeLessThan(1e-6);
  });

  it("leaves a single-channel frame grey, with no colour conversion", async () => {
    h.metadata = { width: 2, height: 2, color_data: { cam_mul: [1, 1, 1, 1] } };
    h.pixels = new Uint16Array([code(0.3), 0, 0, 0]);

    const [r, g, b] = firstPixel(await decodeRawFloatViaLibRaw(rawBytes()));

    expect(r).toBeCloseTo(0.3, 3);
    expect(g).toBe(r);
    expect(b).toBe(r);
  });

  // libraw's blend highlight mode normalizes the WB multipliers to the largest
  // one so no channel can clip, which parks green sensor-white at 1 / 2.1
  // instead of 1.0. The float image has to put it back at 1.0.
  it("restores the white point libraw lowers to keep blended highlights unclipped", async () => {
    h.metadata = { width: 2, height: 2, color_data: { cam_mul: [2.1, 1, 1.6, 1] } };
    h.pixels = litPixelFrame(code(1 / 2.1));

    const image = await decodedImage();

    expect(image?.data[1]).toBeCloseTo(1, 2);
  });

  it("ignores the absent second green of a three-colour sensor", async () => {
    h.metadata = { width: 2, height: 2, color_data: { cam_mul: [579, 302, 485, 0] } };
    h.pixels = litPixelFrame(code(302 / 579));

    expect((await decodedImage()).data[1]).toBeCloseTo(1, 2);
  });

  it("falls back to the daylight multipliers when the camera set is unusable", async () => {
    h.metadata = {
      width: 2,
      height: 2,
      color_data: { cam_mul: [0, 0, 0, 0], pre_mul: [2.4, 1, 1.3, 1] },
    };
    h.pixels = litPixelFrame(code(1 / 2.4));

    expect((await decodedImage()).data[1]).toBeCloseTo(1, 2);
  });

  // Fujifilm's DR modes expose the sensor below the tagged ISO and let the
  // camera JPEG push it back; the RAF records by how much (RawExposureBias:
  // -0.72 EV at DR100, -1.72 at DR200, -2.72 at DR400). libraw reports the tag
  // but never applies it.
  it("pushes a Fujifilm raw back up by the exposure bias libraw reports", async () => {
    h.metadata = {
      width: 2,
      height: 2,
      color_data: { cam_mul: [1, 1, 1, 1] },
      metadata_common: { ExposureCalibrationShift: -2.72 },
    };
    h.pixels = litPixelFrame(code(1 / 2 ** 2.72));

    const image = await decodedImage();

    expect(image?.data[1]).toBeCloseTo(1, 2);
    expect(image?.rawExposureBias).toBe(-2.72);
  });

  it("derives the bias from the auto-selected DR mode on bodies that predate the tag", async () => {
    h.metadata = {
      width: 2,
      height: 2,
      color_data: { cam_mul: [1, 1, 1, 1] },
      metadata_common: { ExposureCalibrationShift: 0 },
      fuji: { DynamicRangeSetting: 0, AutoDynamicRange: 200 },
    };
    h.pixels = litPixelFrame(code(0.5));

    const image = await decodedImage();

    expect(image?.data[1]).toBeCloseTo(1, 2);
    expect(image?.rawExposureBias).toBe(-1);
  });

  it("ignores the 65535 sentinel libraw reports for an unset DR tag", async () => {
    h.metadata = {
      width: 2,
      height: 2,
      color_data: { cam_mul: [1, 1, 1, 1] },
      fuji: { DynamicRangeSetting: 0, DevelopmentDynamicRange: 65535, AutoDynamicRange: 100 },
    };
    h.pixels = litPixelFrame(code(1));

    const image = await decodedImage();

    expect(image?.data[1]).toBeCloseTo(1, 2);
    expect(image?.rawExposureBias).toBeUndefined();
  });

  it("derives the bias from a manually developed DR mode", async () => {
    h.metadata = {
      width: 2,
      height: 2,
      color_data: { cam_mul: [1, 1, 1, 1] },
      fuji: { DynamicRangeSetting: 1, DevelopmentDynamicRange: 400 },
    };
    h.pixels = litPixelFrame(code(0.25));

    const image = await decodedImage();

    expect(image?.data[1]).toBeCloseTo(1, 2);
    expect(image?.rawExposureBias).toBe(-2);
  });
});

/** A 2 MiB RAW whose EXIF orientation is `orientation`. */
function oriented(orientation: number): ArrayBuffer {
  const bytes = new Uint8Array(2 * MIB);
  bytes.set(new Uint8Array(buildTiff([{ fields: [field(0x0112, TYPE.SHORT, orientation)] }])));
  return bytes.buffer;
}

// LibRaw reads the 0 as a quarter turn to the left.
describe("a RAW whose EXIF orientation is 0", () => {
  const quarterTurned = { width: 2602, height: 3908, raw_width: 3944, raw_height: 2622 };
  const flips = () => h.settings.map((settings) => settings?.userFlip);

  it("has the frame its sensor does", async () => {
    h.metadata = quarterTurned;

    expect((await extractRawMetadata(oriented(0)))?.frame).toEqual({ width: 3908, height: 2602 });
    expect((await extractRawMetadata(oriented(8)))?.frame).toEqual({ width: 2602, height: 3908 });
  });

  it("is decoded as its sensor lies, and the next file as its own EXIF says", async () => {
    await decodeRawFloatViaLibRaw(oriented(0));
    await decodeRawFloatViaLibRaw(oriented(8));

    expect(flips()).toEqual([0, -1]);
  });

  it("stays turned for a photo edited that way", async () => {
    await decodeRawFloatViaLibRaw(oriented(0), { olderReading: true });

    expect(flips()).toEqual([-1]);
  });
});

describe("a Fujifilm RAW that names no exposure shift", () => {
  beforeEach(() => {
    h.metadata = { width: 2, height: 2, fuji: { ExpoMidPointShift: -999, DevelopmentDynamicRange: 65535, AutoDynamicRange: 65535 } };
    h.pixels = litPixelFrame(code(0.5));
  });

  it("is decoded as it was exposed", async () => {
    const image = await decodedImage();

    expect(firstPixel(image)).toEqual([0.5, 0.5, 0.5].map((v) => expect.closeTo(v, 2)));
    expect(image.rawExposureBias).toBeUndefined();
    expect(await extractRawMetadata(rawBytes())).not.toHaveProperty("rawExposureBias", -999);
  });

  it("comes out as it did for a photo edited on the camera's preview, whose look nothing of it can change", async () => {
    const image = await decodeRawFloatViaLibRaw(rawBytes(), { olderReading: true });

    expect(firstPixel(image).every(Number.isFinite)).toBe(false);
    expect(image).not.toHaveProperty("rawExposureBias", -999);
  });
});

describe("a RAW whose four-colour balance the file gives", () => {
  const gains: FourGains = [1.5, 1, 2, 1.4];

  beforeEach(() => {
    vi.mocked(srfGains).mockReturnValue(gains);
    h.metadata = { width: 2, height: 2, color_data: { cam_mul: [0, 1, 0, 0], pre_mul: [2.1, 0.9, 1.2, 1.2] } };
    h.pixels = litPixelFrame(code(0.25));
  });
  afterEach(() => {
    vi.mocked(srfGains).mockReturnValue(null);
  });

  it("is balanced by it, the white point it lowers restored", async () => {
    expect(firstPixel(await decodedImage())).toEqual([0.5, 0.5, 0.5].map((v) => expect.closeTo(v, 2)));
    expect(h.settings[0]).toMatchObject({ useCameraWb: false, userMul: gains });
  });

  it("is left to libraw for a photo edited on that, and the next file to its camera", async () => {
    await decodeRawFloatViaLibRaw(rawBytes(), { olderReading: true });
    vi.mocked(srfGains).mockReturnValue(null);
    await decodeRawFloatViaLibRaw(rawBytes());

    for (const settings of h.settings) expect(settings).toMatchObject({ useCameraWb: true, userMul: [0, 0, 0, 0] });
  });
});
