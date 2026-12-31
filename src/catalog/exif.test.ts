// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The EXIF reader consumes raw camera bytes, so these tests assemble real TIFF
// structures instead of shipping binary fixtures via the typed builder in
// tiff-fixture.ts (shared with the export EXIF writer tests). Everything is
// asserted through the public parseExif / parseXmp / parseExifDate surface.
// Run with `npm test`.

import { describe, it, expect } from "vitest";
import { captureTimeMs, parseExif, shutterSeconds, parseExifDate, parseXmp, readExifEntries } from "./exif";
import type { ExifData } from "./types";
import {
  APP0,
  APP1,
  SOS,
  EXIF_IFD_TAG,
  HEADER_BYTES,
  ascii,
  blobOf,
  buildTiff,
  byte,
  concat,
  exifPayload,
  jfifPayload,
  jpeg,
  latin1,
  long,
  pointer,
  rational,
  segment,
  short,
  slong,
  srational,
  utf8,
  type Bytes,
  type Entry,
  type Field,
  type Ratio,
  type TiffSpec,
} from "./tiff-fixture";

const fromTiff = (spec: TiffSpec): Promise<ExifData> => parseExif(blobOf(buildTiff(spec)));

// ---------------------------------------------------------------------------
// Tags (mirrors the private tables in exif.ts)
// ---------------------------------------------------------------------------

const T = {
  ImageDescription: 0x010e,
  Make: 0x010f,
  Model: 0x0110,
  Orientation: 0x0112,
  Software: 0x0131,
  Artist: 0x013b,
  Xmp: 0x02bc,
  Copyright: 0x8298,
  ExposureTime: 0x829a,
  FNumber: 0x829d,
  ExposureProgram: 0x8822,
  ISO: 0x8827,
  DateTimeOriginal: 0x9003,
  SubSecTimeOriginal: 0x9291,
  ExposureBias: 0x9204,
  MaxAperture: 0x9205,
  SubjectDistance: 0x9206,
  MeteringMode: 0x9207,
  LightSource: 0x9208,
  Flash: 0x9209,
  FocalLength: 0x920a,
  ColorSpace: 0xa001,
  ExposureMode: 0xa402,
  WhiteBalance: 0xa403,
  FocalLength35mm: 0xa405,
  SceneCaptureType: 0xa406,
  BodySerial: 0xa431,
  LensMake: 0xa433,
  LensModel: 0xa434,
  LensSerial: 0xa435,
  ColorMatrix1: 0xc621,
  ColorMatrix2: 0xc622,
  AsShotNeutral: 0xc628,
  CalibrationIlluminant1: 0xc65a,
  CalibrationIlluminant2: 0xc65b,
} as const;

const G = {
  LatRef: 0x0001,
  Lat: 0x0002,
  LonRef: 0x0003,
  Lon: 0x0004,
  AltRef: 0x0005,
  Alt: 0x0006,
} as const;

// ---------------------------------------------------------------------------
// Byte-order-sensitive decoding
// ---------------------------------------------------------------------------

describe.each([
  { order: "little-endian (II)", le: true },
  { order: "big-endian (MM)", le: false },
])("parseExif — $order", ({ le }) => {
  it("reads IFD0 strings both inline and via the value block", async () => {
    const exif = await fromTiff({
      le,
      ifd0: [
        [T.Make, ascii("AB")], // 3 bytes with the NUL — fits in the offset field
        [T.Model, ascii("EOS R5")], // 7 bytes — IFD holds a pointer instead
        [T.Software, ascii("Safelight 2.5.0")],
        [T.Artist, ascii("Anthony Reimche")],
        [T.Copyright, ascii("(C) 2026")],
        [T.ImageDescription, ascii("  padded  ")],
      ],
    });
    expect(exif.cameraMake).toBe("AB");
    expect(exif.cameraModel).toBe("EOS R5");
    expect(exif.software).toBe("Safelight 2.5.0");
    expect(exif.artist).toBe("Anthony Reimche");
    expect(exif.copyright).toBe("(C) 2026");
    expect(exif.imageDescription).toBe("padded");
  });

  it("drops an ASCII tag that holds only the terminator", async () => {
    const exif = await fromTiff({ le, ifd0: [[T.Make, ascii("")], [T.Model, ascii("X100VI")]] });
    expect(exif.cameraMake).toBeUndefined();
    expect(exif.cameraModel).toBe("X100VI");
  });

  it("reads SHORT, LONG and SLONG integer tags", async () => {
    const exif = await fromTiff({
      le,
      ifd0: [[T.Orientation, short(6)]],
      exif: [
        [T.ISO, short(400)],
        [T.FocalLength35mm, long(35)],
      ],
    });
    expect(exif.orientation).toBe(6);
    expect(exif.iso).toBe(400);
    expect(exif.focalLength35mm).toBe(35);

    const slongIso = await fromTiff({ le, exif: [[T.ISO, slong(6400)]] });
    expect(slongIso.iso).toBe(6400);
  });

  it("follows the Exif sub-IFD pointer and converts its RATIONALs", async () => {
    const exif = await fromTiff({
      le,
      exif: [
        [T.FNumber, rational([71, 10])],
        [T.ExposureTime, rational([1, 250])],
        [T.FocalLength, rational([2350, 100])], // 23.5 mm — reported as a whole number
        [T.ExposureBias, srational([-1, 3])],
        [T.MaxAperture, rational([300, 100])], // APEX 3 -> f/2.8
        [T.SubjectDistance, rational([355, 100])],
        [T.DateTimeOriginal, ascii("2026:07:26 14:30:05")],
        [T.LensModel, ascii("RF 50mm F1.2 L USM")],
        [T.LensMake, ascii("Canon")],
        [T.LensSerial, ascii("LS-0001")],
        [T.BodySerial, ascii("BS-0002")],
      ],
    });
    expect(exif.aperture).toBe(7.1);
    expect(exif.shutterSpeed).toBe("1/250");
    expect(exif.focalLength).toBe(24);
    expect(exif.exposureCompensation).toBe(-0.33);
    expect(exif.maxAperture).toBe(2.8);
    expect(exif.subjectDistance).toBe(3.55);
    expect(exif.dateTimeOriginal).toBe("2026:07:26 14:30:05");
    expect(exif.lens).toBe("RF 50mm F1.2 L USM");
    expect(exif.lensMake).toBe("Canon");
    expect(exif.lensSerial).toBe("LS-0001");
    expect(exif.bodySerial).toBe("BS-0002");
  });

  it("reads SubSecTimeOriginal as trimmed digits", async () => {
    const exif = await fromTiff({
      le,
      exif: [
        [T.DateTimeOriginal, ascii("2026:07:26 14:30:05")],
        [T.SubSecTimeOriginal, ascii("87 ")],
      ],
    });
    expect(exif.subSecTimeOriginal).toBe("87");
    expect((await fromTiff({ le, exif: [[T.SubSecTimeOriginal, ascii("  ")]] })).subSecTimeOriginal).toBeUndefined();
  });

  it("reads the GPS sub-IFD and applies the hemisphere and altitude refs", async () => {
    const exif = await fromTiff({
      le,
      gps: [
        [G.LatRef, ascii("N")],
        [G.Lat, rational([37, 1], [48, 1], [30, 1])],
        [G.LonRef, ascii("W")],
        [G.Lon, rational([122, 1], [16, 1], [0, 1])],
        [G.AltRef, byte(1)], // 1 = below sea level
        [G.Alt, rational([1234, 100])],
      ],
    });
    expect(exif.gpsLatitude).toBe(37.808333);
    expect(exif.gpsLongitude).toBe(-122.266667);
    expect(exif.gpsAltitude).toBe(-12.3);
  });

  it("treats a missing hemisphere ref as north/east and altitude ref 0 as above sea level", async () => {
    const exif = await fromTiff({
      le,
      gps: [
        [G.Lat, rational([10, 1], [30, 1], [0, 1])],
        [G.Lon, rational([20, 1], [0, 1], [0, 1])],
        [G.AltRef, byte(0)],
        [G.Alt, rational([100, 1])],
      ],
    });
    expect(exif.gpsLatitude).toBe(10.5);
    expect(exif.gpsLongitude).toBe(20);
    expect(exif.gpsAltitude).toBe(100);
  });

  it("ignores a GPS coordinate with fewer than three RATIONALs", async () => {
    const exif = await fromTiff({
      le,
      gps: [
        [G.LatRef, ascii("N")],
        [G.Lat, rational([37, 1], [48, 1])],
      ],
    });
    expect(exif.gpsLatitude).toBeUndefined();
  });

  it("reads no GPS position from the 0/0 rationals a camera without a fix writes", async () => {
    const exif = await fromTiff({
      le,
      gps: [
        [G.LatRef, ascii("N")],
        [G.Lat, rational([0, 0], [0, 0], [0, 0])],
        [G.LonRef, ascii("E")],
        [G.Lon, rational([0, 0], [0, 0], [0, 0])],
      ],
    });
    expect(exif.gpsLatitude).toBeUndefined();
    expect(exif.gpsLongitude).toBeUndefined();
  });

  it("drops a GPS coordinate with any zero denominator or one out of range", async () => {
    const exif = await fromTiff({
      le,
      gps: [
        [G.Lat, rational([91, 1], [0, 1], [0, 1])],
        [G.Lon, rational([20, 1], [5, 0], [0, 1])],
      ],
    });
    expect(exif.gpsLatitude).toBeUndefined();
    expect(exif.gpsLongitude).toBeUndefined();

    const far = await fromTiff({
      le,
      gps: [
        [G.Lat, rational([4_000_000_000, 1], [0, 1], [0, 1])],
        [G.Lon, rational([181, 1], [0, 1], [0, 1])],
      ],
    });
    expect(far.gpsLatitude).toBeUndefined();
    expect(far.gpsLongitude).toBeUndefined();
  });

  it("keeps a GPS coordinate on the range's edge and a normal one as written", async () => {
    const exif = await fromTiff({
      le,
      gps: [
        [G.LatRef, ascii("N")],
        [G.Lat, rational([49, 1], [7, 1], [3000, 100])],
        [G.LonRef, ascii("W")],
        [G.Lon, rational([180, 1], [0, 1], [0, 1])],
      ],
    });
    expect(exif.gpsLatitude).toBe(49.125);
    expect(exif.gpsLongitude).toBe(-180);
  });

  it("estimates colour temperature from DNG AsShotNeutral without a colour matrix", async () => {
    const kelvin = async (r: number, g: number, b: number): Promise<number | undefined> =>
      (
        await fromTiff({
          le,
          ifd0: [[T.AsShotNeutral, rational([r, 10000], [g, 10000], [b, 10000])]],
        })
      ).colorTemperature;

    // An equal-channel neutral means unity WB gains, i.e. the 6500 K reference.
    expect(await kelvin(10000, 10000, 10000)).toBeCloseTo(6500, -2);
    // Red-heavy neutral = red-rich light = tungsten/warm-white.
    expect(await kelvin(9000, 5000, 3000)).toBeLessThan(4000);
    // Blue-heavy neutral = blue-rich light = shade/overcast.
    expect(await kelvin(5000, 5500, 6200)).toBeGreaterThan(7000);
  });

  it("keeps the multipliers a DNG's AsShotNeutral balances with, green at 1", async () => {
    const exif = await fromTiff({ le, ifd0: [[T.AsShotNeutral, rational([5, 10], [1, 1], [8, 10])]] });
    expect(exif.asShotMultipliers).toEqual([2, 1, 1.25]);
  });

  it("ignores AsShotNeutral with a zero channel or fewer than three values", async () => {
    const zeroed = await fromTiff({
      le,
      ifd0: [[T.AsShotNeutral, rational([1, 1], [0, 1], [1, 1])]],
    });
    expect(zeroed.colorTemperature).toBeUndefined();
    expect(zeroed.asShotMultipliers).toBeUndefined();

    const short2 = await fromTiff({ le, ifd0: [[T.AsShotNeutral, rational([1, 1], [1, 1])]] });
    expect(short2.colorTemperature).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// DNG colour temperature
// ---------------------------------------------------------------------------

// LibRaw's `adobe_coeff` table (src/tables/colordata.cpp, "All matrices are from
// Adobe DNG Converter"), which carries each body's ColorMatrix2 — the D65
// XYZ->camera matrix — scaled by 10000.
const CANON_1D_MK3_D65 = [6291, -540, -976, -8350, 16145, 2311, -1714, 1858, 7326];
const CANON_40D_D65 = [6071, -747, -856, -7653, 15365, 2441, -2025, 2553, 7315];

// sRGB's XYZ->RGB matrix (IEC 61966-2-1). A camera calibrated with it is, by
// definition, an sRGB device, so its neutral chromaticities are exactly D65's.
const SRGB_D65 = [32406, -15372, -4986, -9689, 18758, 415, 557, -2040, 10570];

const colorMatrix = (coefficients: readonly number[]): Field =>
  srational(...coefficients.map((c): Ratio => [c, 10000]));

// A Canon daylight AsShotNeutral: WB multipliers of roughly (2.10, 1.0, 1.35).
const DAYLIGHT_NEUTRAL = rational([4759, 10000], [10000, 10000], [7422, 10000]);
const UNITY_NEUTRAL = rational([1, 1], [1, 1], [1, 1]);

const D65 = 21;
const STANDARD_LIGHT_A = 17;

const temperatureOf = async (ifd0: readonly Entry[]): Promise<number | undefined> =>
  (await fromTiff({ le: true, ifd0 })).colorTemperature;

describe("parseExif — DNG colour temperature", () => {
  it("reads a real daylight neutral as a daylight temperature", async () => {
    expect(
      await temperatureOf([
        [T.AsShotNeutral, DAYLIGHT_NEUTRAL],
        [T.ColorMatrix2, colorMatrix(CANON_1D_MK3_D65)],
        [T.CalibrationIlluminant2, short(D65)],
      ]),
    ).toBe(5430);
  });

  it("puts an sRGB-calibrated unity neutral on the D65 white point", async () => {
    expect(
      await temperatureOf([
        [T.AsShotNeutral, UNITY_NEUTRAL],
        [T.ColorMatrix1, colorMatrix(SRGB_D65)],
        [T.CalibrationIlluminant1, short(D65)],
      ]),
    ).toBe(6500);
  });

  it("orders the neutrals it is given", async () => {
    const withMatrix = async (r: number, b: number): Promise<number | undefined> =>
      temperatureOf([
        [T.AsShotNeutral, rational([r, 10000], [10000, 10000], [b, 10000])],
        [T.ColorMatrix2, colorMatrix(CANON_1D_MK3_D65)],
        [T.CalibrationIlluminant2, short(D65)],
      ]);
    const tungsten = await withMatrix(6600, 4600);
    const daylight = await withMatrix(4759, 7422);
    const shade = await withMatrix(4200, 8800);
    expect(tungsten).toBeLessThan(3500);
    expect(daylight!).toBeGreaterThan(tungsten!);
    expect(shade!).toBeGreaterThan(daylight!);
  });

  it("interpolates between two calibrations by reciprocal temperature", async () => {
    // Pairing sRGB's matrix with a Canon body is synthetic — it exists to give
    // the two calibrations endpoints far enough apart to tell a blend from a pick.
    const tungstenOnly = await temperatureOf([
      [T.AsShotNeutral, DAYLIGHT_NEUTRAL],
      [T.ColorMatrix1, colorMatrix(SRGB_D65)],
      [T.CalibrationIlluminant1, short(STANDARD_LIGHT_A)],
    ]);
    const daylightOnly = await temperatureOf([
      [T.AsShotNeutral, DAYLIGHT_NEUTRAL],
      [T.ColorMatrix2, colorMatrix(CANON_1D_MK3_D65)],
      [T.CalibrationIlluminant2, short(D65)],
    ]);
    const blended = await temperatureOf([
      [T.AsShotNeutral, DAYLIGHT_NEUTRAL],
      [T.ColorMatrix1, colorMatrix(SRGB_D65)],
      [T.CalibrationIlluminant1, short(STANDARD_LIGHT_A)],
      [T.ColorMatrix2, colorMatrix(CANON_1D_MK3_D65)],
      [T.CalibrationIlluminant2, short(D65)],
    ]);
    expect(blended!).toBeGreaterThan(Math.min(tungstenOnly!, daylightOnly!));
    expect(blended!).toBeLessThan(Math.max(tungstenOnly!, daylightOnly!));
  });

  it("ignores the illuminant pair when both calibrations share a matrix", async () => {
    const single = await temperatureOf([
      [T.AsShotNeutral, DAYLIGHT_NEUTRAL],
      [T.ColorMatrix1, colorMatrix(CANON_1D_MK3_D65)],
      [T.CalibrationIlluminant1, short(D65)],
    ]);
    const duplicated = await temperatureOf([
      [T.AsShotNeutral, DAYLIGHT_NEUTRAL],
      [T.ColorMatrix1, colorMatrix(CANON_1D_MK3_D65)],
      [T.CalibrationIlluminant1, short(STANDARD_LIGHT_A)],
      [T.ColorMatrix2, colorMatrix(CANON_1D_MK3_D65)],
      [T.CalibrationIlluminant2, short(D65)],
    ]);
    expect(duplicated).toBe(single);
  });

  it("falls back to the first matrix when the pair cannot be interpolated", async () => {
    const first = await temperatureOf([
      [T.AsShotNeutral, DAYLIGHT_NEUTRAL],
      [T.ColorMatrix1, colorMatrix(CANON_40D_D65)],
      [T.CalibrationIlluminant1, short(D65)],
    ]);
    // No CalibrationIlluminant2 at all.
    expect(
      await temperatureOf([
        [T.AsShotNeutral, DAYLIGHT_NEUTRAL],
        [T.ColorMatrix1, colorMatrix(CANON_40D_D65)],
        [T.CalibrationIlluminant1, short(D65)],
        [T.ColorMatrix2, colorMatrix(CANON_1D_MK3_D65)],
      ]),
    ).toBe(first);
    // Illuminant 255 ("other") carries no temperature.
    expect(
      await temperatureOf([
        [T.AsShotNeutral, DAYLIGHT_NEUTRAL],
        [T.ColorMatrix1, colorMatrix(CANON_40D_D65)],
        [T.CalibrationIlluminant1, short(D65)],
        [T.ColorMatrix2, colorMatrix(CANON_1D_MK3_D65)],
        [T.CalibrationIlluminant2, short(255)],
      ]),
    ).toBe(first);
    // Both calibrated at the same temperature — nothing to interpolate across.
    expect(
      await temperatureOf([
        [T.AsShotNeutral, DAYLIGHT_NEUTRAL],
        [T.ColorMatrix1, colorMatrix(CANON_40D_D65)],
        [T.CalibrationIlluminant1, short(D65)],
        [T.ColorMatrix2, colorMatrix(CANON_1D_MK3_D65)],
        [T.CalibrationIlluminant2, short(D65)],
      ]),
    ).toBe(first);
  });

  it("falls back to the blackbody estimate on an unusable matrix", async () => {
    const noMatrix = await temperatureOf([[T.AsShotNeutral, DAYLIGHT_NEUTRAL]]);
    expect(noMatrix).toBeDefined();

    // Singular: row 3 is the sum of rows 1 and 2, so the matrix cannot be inverted.
    expect(
      await temperatureOf([
        [T.AsShotNeutral, DAYLIGHT_NEUTRAL],
        [T.ColorMatrix1, colorMatrix([10000, 0, 0, 0, 10000, 0, 10000, 10000, 0])],
        [T.CalibrationIlluminant1, short(D65)],
      ]),
    ).toBe(noMatrix);

    // A four-colour body writes a 4×3 matrix, which this 3×3 path cannot use.
    expect(
      await temperatureOf([
        [T.AsShotNeutral, DAYLIGHT_NEUTRAL],
        [T.ColorMatrix1, colorMatrix([...CANON_1D_MK3_D65, 1000, 1000, 1000])],
        [T.CalibrationIlluminant1, short(D65)],
      ]),
    ).toBe(noMatrix);
  });

  it("reports nothing when the neutral maps outside the slider's range", async () => {
    // A near-degenerate neutral pushes the solved chromaticity off the locus.
    expect(
      await temperatureOf([
        [T.AsShotNeutral, rational([1, 10000], [10000, 10000], [9999, 10000])],
        [T.ColorMatrix2, colorMatrix(CANON_1D_MK3_D65)],
        [T.CalibrationIlluminant2, short(D65)],
      ]),
    ).toBeUndefined();
  });
});

describe("parseExif — byte order equivalence", () => {
  const spec = (le: boolean): TiffSpec => ({
    le,
    ifd0: [
      [T.Make, ascii("Canon")],
      [T.Model, ascii("EOS R5")],
      [T.Orientation, short(8)],
      [T.AsShotNeutral, rational([5200, 10000], [10000, 10000], [7600, 10000])],
    ],
    exif: [
      [T.FNumber, rational([28, 10])],
      [T.ExposureTime, rational([1, 640])],
      [T.ISO, short(1600)],
      [T.ExposureBias, srational([-2, 3])],
      [T.Flash, short(0x19)],
    ],
    gps: [
      [G.LatRef, ascii("S")],
      [G.Lat, rational([33, 1], [51, 1], [54, 1])],
    ],
  });

  it("decodes II and MM encodings of the same file identically", async () => {
    const ii = await parseExif(blobOf(buildTiff(spec(true))));
    const mm = await parseExif(blobOf(buildTiff(spec(false))));
    expect(ii.cameraModel).toBe("EOS R5");
    expect(ii.gpsLatitude).toBeLessThan(0);
    expect(ii.colorTemperature).toBeGreaterThan(6500);
    expect(mm).toEqual(ii);
  });
});

// ---------------------------------------------------------------------------
// Value formatting (byte-order independent — exercised little-endian only)
// ---------------------------------------------------------------------------

const withExifIfd = (entries: readonly Entry[]): Promise<ExifData> =>
  fromTiff({ le: true, exif: entries });

describe("parseExif — shutter formatting", () => {
  it("renders sub-second times as a reciprocal and long times in seconds", async () => {
    expect((await withExifIfd([[T.ExposureTime, rational([1, 8000])]])).shutterSpeed).toBe("1/8000");
    expect((await withExifIfd([[T.ExposureTime, rational([1, 1])]])).shutterSpeed).toBe("1s");
    expect((await withExifIfd([[T.ExposureTime, rational([15, 10])]])).shutterSpeed).toBe("1.5s");
    expect((await withExifIfd([[T.ExposureTime, rational([30, 1])]])).shutterSpeed).toBe("30s");
  });

  it("emits an empty string for a zero exposure time", async () => {
    expect((await withExifIfd([[T.ExposureTime, rational([0, 1])]])).shutterSpeed).toBe("");
  });
});

describe("parseExif — enumerated fields", () => {
  it("maps exposure program, metering mode, exposure mode and scene type", async () => {
    const exif = await withExifIfd([
      [T.ExposureProgram, short(3)],
      [T.MeteringMode, short(5)],
      [T.ExposureMode, short(2)],
      [T.SceneCaptureType, short(1)],
    ]);
    expect(exif.exposureProgram).toBe("Aperture priority");
    expect(exif.meteringMode).toBe("Multi-segment");
    expect(exif.exposureMode).toBe("Auto bracket");
    expect(exif.sceneCaptureType).toBe("Landscape");
  });

  it("omits enum fields whose value is not in the lookup table", async () => {
    const exif = await withExifIfd([
      [T.ExposureProgram, short(99)],
      [T.MeteringMode, short(255)],
      [T.SceneCaptureType, short(9)],
      [T.ColorSpace, short(7)],
    ]);
    expect(exif.exposureProgram).toBeUndefined();
    expect(exif.meteringMode).toBeUndefined();
    expect(exif.sceneCaptureType).toBeUndefined();
    expect(exif.colorSpace).toBeUndefined();
  });

  it("maps the colour space values including the Uncalibrated sentinel", async () => {
    expect((await withExifIfd([[T.ColorSpace, short(1)]])).colorSpace).toBe("sRGB");
    expect((await withExifIfd([[T.ColorSpace, short(2)]])).colorSpace).toBe("Adobe RGB");
    expect((await withExifIfd([[T.ColorSpace, short(65535)]])).colorSpace).toBe("Uncalibrated");
  });

  it("decodes the flash bitfield into fired state plus mode", async () => {
    const flash = async (bits: number): Promise<string | undefined> =>
      (await withExifIfd([[T.Flash, short(bits)]])).flash;
    expect(await flash(0x00)).toBe("Did not fire");
    expect(await flash(0x01)).toBe("Fired");
    expect(await flash(0x08)).toBe("On, did not fire");
    expect(await flash(0x09)).toBe("On, fired");
    expect(await flash(0x10)).toBe("Off");
    expect(await flash(0x18)).toBe("Auto, did not fire");
    expect(await flash(0x19)).toBe("Auto, fired");
  });

  it("prefers a named LightSource over the WhiteBalance auto/manual flag", async () => {
    const named = await withExifIfd([[T.LightSource, short(21)], [T.WhiteBalance, short(0)]]);
    expect(named.whiteBalance).toBe("D65");

    // LightSource 0 is "unknown" and has no entry, so WhiteBalance takes over.
    const auto = await withExifIfd([[T.LightSource, short(0)], [T.WhiteBalance, short(0)]]);
    expect(auto.whiteBalance).toBe("Auto");
    expect((await withExifIfd([[T.WhiteBalance, short(1)]])).whiteBalance).toBe("Manual");
    expect((await withExifIfd([[T.WhiteBalance, short(2)]])).whiteBalance).toBeUndefined();
    expect((await withExifIfd([[T.ISO, short(100)]])).whiteBalance).toBeUndefined();
  });
});

describe("parseExif — numeric guards", () => {
  it("rejects subject distances at the unknown/infinity sentinels", async () => {
    expect((await withExifIfd([[T.SubjectDistance, rational([0, 1])]])).subjectDistance).toBeUndefined();
    expect(
      (await withExifIfd([[T.SubjectDistance, rational([65535, 1])]])).subjectDistance,
    ).toBeUndefined();
  });

  it("drops a 35 mm equivalent focal length of zero", async () => {
    expect((await withExifIfd([[T.FocalLength35mm, short(0)]])).focalLength35mm).toBeUndefined();
    expect((await withExifIfd([[T.FocalLength35mm, short(75)]])).focalLength35mm).toBe(75);
  });

  it("ignores a RATIONAL with a zero denominator but keeps its siblings", async () => {
    const exif = await withExifIfd([[T.FNumber, rational([71, 0])], [T.ISO, short(100)]]);
    expect(exif.aperture).toBeUndefined();
    expect(exif.iso).toBe(100);
  });

  it("ignores a tag whose declared type does not match the reader's expectation", async () => {
    // FNumber is a RATIONAL; a SHORT-typed one is not silently coerced.
    const exif = await withExifIfd([[T.FNumber, short(28)], [T.ISO, short(200)]]);
    expect(exif.aperture).toBeUndefined();
    expect(exif.iso).toBe(200);
  });
});

// ---------------------------------------------------------------------------
// Container detection
// ---------------------------------------------------------------------------

describe("parseExif — container detection", () => {
  const tiff = buildTiff({ le: true, ifd0: [[T.Make, ascii("Nikon")]] });

  it("finds the Exif APP1 after a JFIF APP0 segment", async () => {
    const bytes = jpeg([segment(APP0, jfifPayload), segment(APP1, exifPayload(tiff))]);
    expect((await parseExif(blobOf(bytes))).cameraMake).toBe("Nikon");
  });

  it("resolves IFD pointers relative to the TIFF header, not the file", async () => {
    // Pointers inside the APP1 are TIFF-relative; the Model needs a value block,
    // so it only resolves if the reader adds the segment's base offset.
    const nested = buildTiff({
      le: true,
      ifd0: [[T.Model, ascii("Z 8")]],
      exif: [[T.LensModel, ascii("NIKKOR Z 24-70mm f/2.8 S")]],
    });
    const bytes = jpeg([segment(APP0, jfifPayload), segment(APP1, exifPayload(nested))]);
    const exif = await parseExif(blobOf(bytes));
    expect(exif.cameraModel).toBe("Z 8");
    expect(exif.lens).toBe("NIKKOR Z 24-70mm f/2.8 S");
  });

  it("returns nothing for a JPEG whose only APP1 is not an Exif segment", async () => {
    const bytes = jpeg([segment(APP1, latin1("http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>"))]);
    expect(await parseExif(blobOf(bytes))).toEqual({});
  });

  it("stops scanning at the start-of-scan marker", async () => {
    const bytes = jpeg([segment(SOS, latin1("scan")), segment(APP1, exifPayload(tiff))]);
    expect(await parseExif(blobOf(bytes))).toEqual({});
  });

  it("returns nothing for a buffer too short to hold a header", async () => {
    expect(await parseExif(blobOf(latin1("II")))).toEqual({});
    expect(await parseExif(blobOf(new Uint8Array(0)))).toEqual({});
  });

  it("returns nothing for an unrecognized container", async () => {
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(await parseExif(blobOf(png))).toEqual({});
  });

  it("returns nothing when the TIFF version word is not 42", async () => {
    const bogus = buildTiff({ le: true, ifd0: [[T.Make, ascii("Nikon")]] });
    new DataView(bogus.buffer).setUint16(2, 43, true);
    expect(await parseExif(blobOf(bogus))).toEqual({});
  });
});

// ---------------------------------------------------------------------------
// Malformed structures — the parser's contract is "never throw, skip the junk"
// ---------------------------------------------------------------------------

describe("parseExif — malformed structures", () => {
  it("stops at the buffer end when the IFD entry count overruns it", async () => {
    // Every field here is inline, so the buffer ends immediately after IFD0.
    const bytes = buildTiff({
      le: true,
      ifd0: [[T.Make, ascii("AB")], [T.Orientation, short(3)], [T.Software, ascii("Xy")]],
    });
    new DataView(bytes.buffer).setUint16(HEADER_BYTES, 500, true); // IFD0 entry count
    const exif = await parseExif(blobOf(bytes));
    expect(exif.cameraMake).toBe("AB");
    expect(exif.orientation).toBe(3);
    expect(exif.software).toBe("Xy");
  });

  it("ignores an entry whose value pointer lies outside the buffer", async () => {
    const exif = await fromTiff({
      le: true,
      ifd0: [[T.Make, pointer(2, 64, 0x7fff)], [T.Model, ascii("EOS R5")]],
    });
    expect(exif.cameraMake).toBeUndefined();
    expect(exif.cameraModel).toBe("EOS R5");
  });

  it("ignores an out-of-range Exif IFD pointer and keeps the IFD0 tags", async () => {
    const exif = await fromTiff({
      le: true,
      ifd0: [[T.Make, ascii("Canon")], [EXIF_IFD_TAG, long(0xfffff)]],
    });
    expect(exif.cameraMake).toBe("Canon");
    expect(exif.iso).toBeUndefined();
  });

  it("survives truncation part-way through IFD0", async () => {
    const bytes = buildTiff({ le: true, ifd0: [[T.Make, ascii("Canon")]] });
    expect(await parseExif(blobOf(bytes.slice(0, 3)))).toEqual({});
    expect(await parseExif(blobOf(bytes.slice(0, 12)))).toEqual({});
  });

  it("keeps inline tags when the trailing value block is cut off", async () => {
    const bytes = buildTiff({
      le: true,
      ifd0: [[T.Orientation, short(6)], [T.Make, ascii("AB")], [T.Model, ascii("EOS R5")]],
    });
    // Model is the only out-of-line value; its block is the last 8 bytes.
    const exif = await parseExif(blobOf(bytes.slice(0, bytes.length - 8)));
    expect(exif.orientation).toBe(6);
    expect(exif.cameraMake).toBe("AB");
    expect(exif.cameraModel).toBeUndefined();
  });

  it("caps a text tag whose count runs to hundreds of kilobytes", async () => {
    const exif = await fromTiff({ le: true, ifd0: [[T.Artist, ascii("A".repeat(200_000))]] });
    expect(exif.artist?.length).toBe(8 << 10);
  });

  it("returns nothing for random bytes that happen to start with a byte-order mark", async () => {
    const junk = new Uint8Array(64);
    junk[0] = 0x49;
    junk[1] = 0x49;
    for (let i = 2; i < junk.length; i++) junk[i] = (i * 37) & 0xff;
    expect(await parseExif(blobOf(junk))).toEqual({});
  });
});

// ---------------------------------------------------------------------------
// parseExifDate
// ---------------------------------------------------------------------------

describe("parseExifDate", () => {
  it("converts an EXIF timestamp using the local timezone", () => {
    expect(parseExifDate("2026:07:26 14:30:05")).toBe(
      new Date(2026, 6, 26, 14, 30, 5).getTime(),
    );
  });

  it("accepts the ISO-style 'T' separator and trailing sub-seconds", () => {
    const expected = new Date(2026, 0, 2, 3, 4, 5).getTime();
    expect(parseExifDate("2026:01:02T03:04:05")).toBe(expected);
    expect(parseExifDate("2026:01:02 03:04:05.250")).toBe(expected);
  });

  it("returns undefined for absent, empty or non-matching input", () => {
    expect(parseExifDate(undefined)).toBeUndefined();
    expect(parseExifDate("")).toBeUndefined();
    expect(parseExifDate("2026-07-26 14:30:05")).toBeUndefined(); // dashes, not colons
    expect(parseExifDate("2026:07:26")).toBeUndefined(); // no time part
  });

  it("rejects an unset camera clock so the file date can stand in", () => {
    expect(parseExifDate("0000:00:00 00:00:00")).toBeUndefined();
    expect(parseExifDate("0000:00:00 00:00:00 ")).toBeUndefined();
    expect(parseExifDate("2026:00:15 10:00:00")).toBeUndefined();
    expect(parseExifDate("2026:06:00 10:00:00")).toBeUndefined();
    expect(parseExifDate("1799:12:31 10:00:00")).toBeUndefined();
  });

  it("does not range-check the components — out-of-range values roll over", () => {
    expect(parseExifDate("2026:13:26 14:30:05")).toBe(new Date(2027, 0, 26, 14, 30, 5).getTime());
  });
});

// ---------------------------------------------------------------------------
// captureTimeMs (api.library.captureTimeMs, 3.2.9)
// ---------------------------------------------------------------------------

describe("captureTimeMs", () => {
  it("is the camera's clock reading taken as UTC, with its sub-seconds", () => {
    expect(captureTimeMs({ dateTimeOriginal: "2026:07:26 14:30:05", subSecTimeOriginal: "25" })).toBe(
      Date.UTC(2026, 6, 26, 14, 30, 5) + 250,
    );
  });

  it("reads only the first three sub-second digits, and none as whole seconds", () => {
    const whole = Date.UTC(2026, 0, 2, 3, 4, 5);
    expect(captureTimeMs({ dateTimeOriginal: "2026:01:02 03:04:05", subSecTimeOriginal: "54163" })).toBe(whole + 541);
    expect(captureTimeMs({ dateTimeOriginal: "2026:01:02T03:04:05" })).toBe(whole);
  });

  it("orders frames across a daylight-saving change by the camera's own clock", () => {
    const before = captureTimeMs({ dateTimeOriginal: "2026:11:01 01:59:59" })!;
    const after = captureTimeMs({ dateTimeOriginal: "2026:11:01 02:00:01" })!;
    expect(after - before).toBe(2000);
  });

  it("is null without a usable time", () => {
    expect(captureTimeMs({})).toBeNull();
    expect(captureTimeMs({ dateTimeOriginal: "" })).toBeNull();
    expect(captureTimeMs({ dateTimeOriginal: "0000:00:00 00:00:00" })).toBeNull();
    expect(captureTimeMs({ dateTimeOriginal: "2026:13:26 14:30:05" })).toBeNull();
    expect(captureTimeMs({ dateTimeOriginal: "2026:06:01 24:00:00" })).toBeNull();
    expect(captureTimeMs({ dateTimeOriginal: "2026:07:26" })).toBeNull();
  });

  it("takes dashes in the date, as a time copied from XMP has them", () => {
    expect(captureTimeMs({ dateTimeOriginal: "2026-07-26 14:30:05" })).toBe(Date.UTC(2026, 6, 26, 14, 30, 5));
  });
});

// ---------------------------------------------------------------------------
// shutterSeconds (api.library.shutterSeconds, 3.2.9)
// ---------------------------------------------------------------------------

describe("shutterSeconds", () => {
  it("reads the shutter speeds parseExif writes", () => {
    expect(shutterSeconds({ shutterSpeed: "1/250" })).toBe(1 / 250);
    expect(shutterSeconds({ shutterSpeed: "2.5s" })).toBe(2.5);
    expect(shutterSeconds({ shutterSpeed: "30s" })).toBe(30);
  });

  it("reads a bare number and a fraction of decimals, as other software writes them", () => {
    expect(shutterSeconds({ shutterSpeed: "0.5" })).toBe(0.5);
    expect(shutterSeconds({ shutterSpeed: " 1/2.5 " })).toBe(0.4);
  });

  it("is null without a usable speed", () => {
    expect(shutterSeconds({})).toBeNull();
    expect(shutterSeconds({ shutterSpeed: "" })).toBeNull();
    expect(shutterSeconds({ shutterSpeed: "bulb" })).toBeNull();
    expect(shutterSeconds({ shutterSpeed: "1/0" })).toBeNull();
    expect(shutterSeconds({ shutterSpeed: "0s" })).toBeNull();
  });
});

describe("captureTimeMs on XMP dates", () => {
  it("takes dashes in the date, as a time copied from XMP has them", () => {
    expect(captureTimeMs({ dateTimeOriginal: "2026-07-26 14:30:05" })).toBe(Date.UTC(2026, 6, 26, 14, 30, 5));
  });
});

// ---------------------------------------------------------------------------
// parseXmp
// ---------------------------------------------------------------------------

const XMP_JPEG_SIG = "http://ns.adobe.com/xap/1.0/\0";

function xmpPacket(body: string, attrs = ""): string {
  return (
    `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>` +
    `<x:xmpmeta xmlns:x="adobe:ns:meta/">` +
    `<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">` +
    `<rdf:Description rdf:about=""` +
    ` xmlns:xmp="http://ns.adobe.com/xap/1.0/"` +
    ` xmlns:dc="http://purl.org/dc/elements/1.1/"${attrs}>` +
    `${body}</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`
  );
}

const xmpTiff = (le: boolean, body: string, attrs = ""): Bytes =>
  buildTiff({ le, ifd0: [[T.Xmp, utf8(1, xmpPacket(body, attrs))]] });

const xmpJpeg = (body: string): Bytes =>
  jpeg([
    segment(APP1, concat([latin1(XMP_JPEG_SIG), new TextEncoder().encode(xmpPacket(body))])),
  ]);

const bagOf = (tag: string, ...items: string[]): string =>
  `<${tag}><rdf:Bag>${items.map((i) => `<rdf:li>${i}</rdf:li>`).join("")}</rdf:Bag></${tag}>`;

describe("parseXmp", () => {
  const body =
    `<xmp:Rating>3</xmp:Rating><xmp:Label>Red</xmp:Label>` +
    bagOf("dc:subject", "sunset", "Ben &amp; Jerry") +
    `<dc:title><rdf:Alt><rdf:li xml:lang="x-default">Golden hour</rdf:li></rdf:Alt></dc:title>`;

  it("reads rating, label, keywords and title from a TIFF XMP tag in either byte order", async () => {
    const expected = {
      rating: 3,
      colorLabel: "Red",
      keywords: ["sunset", "Ben & Jerry"],
      title: "Golden hour",
    };
    expect(await parseXmp(blobOf(xmpTiff(true, body)))).toEqual(expected);
    expect(await parseXmp(blobOf(xmpTiff(false, body)))).toEqual(expected);
  });

  it("reads the same properties from a JPEG XMP APP1 segment", async () => {
    const xmp = await parseXmp(blobOf(xmpJpeg(body)));
    expect(xmp.rating).toBe(3);
    expect(xmp.keywords).toEqual(["sunset", "Ben & Jerry"]);
  });

  it("reads properties serialized as rdf:Description attributes", async () => {
    const xmp = await parseXmp(blobOf(xmpTiff(true, "", ` xmp:Rating="4" xmp:Label="Blue"`)));
    expect(xmp.rating).toBe(4);
    expect(xmp.colorLabel).toBe("Blue");
  });

  it("does not confuse xmp:Rating with the longer xmp:RatingPercent", async () => {
    const elements = `<xmp:RatingPercent>80</xmp:RatingPercent><xmp:Rating>2</xmp:Rating>`;
    expect((await parseXmp(blobOf(xmpTiff(true, elements)))).rating).toBe(2);

    const attrs = ` xmp:RatingPercent="80" xmp:Rating="1"`;
    expect((await parseXmp(blobOf(xmpTiff(true, "", attrs)))).rating).toBe(1);
  });

  it("keeps a zero rating, rounds fractional ones and rejects out-of-range ones", async () => {
    const rating = async (v: string): Promise<number | undefined> =>
      (await parseXmp(blobOf(xmpTiff(true, `<xmp:Rating>${v}</xmp:Rating>`)))).rating;
    expect(await rating("0")).toBe(0);
    expect(await rating("3.6")).toBe(4);
    expect(await rating("6")).toBeUndefined();
    expect(await rating("-1")).toBeUndefined();
    expect(await rating("unrated")).toBeUndefined();
  });

  it("omits keywords when the rdf:Bag is empty", async () => {
    const xmp = await parseXmp(blobOf(xmpTiff(true, bagOf("dc:subject"))));
    expect(xmp.keywords).toBeUndefined();
  });

  it("returns nothing when the file carries no XMP packet", async () => {
    const plain = buildTiff({ le: true, ifd0: [[T.Make, ascii("Canon")]] });
    expect(await parseXmp(blobOf(plain))).toEqual({});
    expect(await parseXmp(blobOf(jpeg([segment(APP0, jfifPayload)])))).toEqual({});
    expect(await parseXmp(blobOf(latin1("II")))).toEqual({});
    expect(await parseXmp(blobOf(Uint8Array.from([0x89, 0x50, 0x4e, 0x47])))).toEqual({});
  });

  it("returns nothing when the XMP value pointer lies outside the buffer", async () => {
    const bytes = buildTiff({ le: true, ifd0: [[T.Xmp, pointer(1, 128, 0x7000)]] });
    expect(await parseXmp(blobOf(bytes))).toEqual({});
  });

  it("reads elements with attributes, trims them and decodes their entities", async () => {
    const elements =
      `<xmp:Rating rdf:datatype="xs:int">\n 5 \n</xmp:Rating>` +
      `<xmp:Label>  &lt;Second&gt; &quot;pick&quot; &amp;amp;  </xmp:Label>`;
    expect(await parseXmp(blobOf(xmpTiff(true, elements)))).toEqual({
      rating: 5,
      colorLabel: `<Second> "pick" &amp;`,
    });
  });

  it("skips an element holding markup or left open and falls back to the attribute", async () => {
    const elements = `<xmp:Label><b>x</b></xmp:Label><xmp:Label>Green</xmp:Label><xmp:Rating>3`;
    expect(await parseXmp(blobOf(xmpTiff(true, elements, ` xmp:Rating="&apos;2&apos;"`)))).toEqual({
      colorLabel: "Green",
    });
    expect(await parseXmp(blobOf(xmpTiff(true, `<xmp:Rating>3`, ` xmp:Rating=" 2 "`)))).toEqual({
      rating: 2,
    });
  });

  it("reads bag items with attributes and whitespace, dropping empty ones", async () => {
    const subject =
      `<dc:subjectX><rdf:Bag><rdf:li>wrong</rdf:li></rdf:Bag></dc:subjectX>` +
      `<dc:subject rdf:parseType="Resource"><rdf:Bag>` +
      `<rdf:li xml:lang="en"> lake </rdf:li><rdf:li></rdf:li><rdf:lix>no</rdf:lix>` +
      `<rdf:li>Tom &amp; Jerry</rdf:li></rdf:Bag></dc:subject>` +
      `<dc:title><rdf:Alt><rdf:li xml:lang="x-default">\n  Dawn &lt;1&gt;\n</rdf:li></rdf:Alt></dc:title>`;
    expect(await parseXmp(blobOf(xmpTiff(true, subject)))).toEqual({
      keywords: ["lake", "Tom & Jerry"],
      title: "Dawn <1>",
    });
  });

  it("reads no bag when its container or its items are never closed", async () => {
    const open = `<dc:subject><rdf:Bag><rdf:li>a</rdf:li></rdf:Bag>`;
    expect((await parseXmp(blobOf(xmpTiff(true, open)))).keywords).toBeUndefined();
    const items = `<dc:subject><rdf:Bag><rdf:li>a</rdf:li><rdf:li>b</rdf:Bag></dc:subject>`;
    expect((await parseXmp(blobOf(xmpTiff(true, items)))).keywords).toEqual(["a"]);
  });

  describe("on a hostile megabyte packet", () => {
    const filler = (unit: string): string => unit.repeat(Math.floor(1_000_000 / unit.length));
    const timed = async (body: string): Promise<number> => {
      const blob = blobOf(xmpTiff(true, body));
      const started = performance.now();
      await parseXmp(blob);
      return performance.now() - started;
    };

    it("returns quickly from items that are never closed", async () => {
      const ms = await timed(`<dc:subject><rdf:Bag>${filler("<rdf:li>")}</rdf:Bag></dc:subject>`);
      expect(ms).toBeLessThan(500);
    });

    it("returns quickly from bag containers that are never closed", async () => {
      const ms = await timed(filler("<dc:subject>"));
      expect(ms).toBeLessThan(500);
    });

    it("returns quickly from element openers that never end", async () => {
      const ms = await timed(filler("<xmp:Rating "));
      expect(ms).toBeLessThan(500);
    });
  });
});

// ---------------------------------------------------------------------------
// Fujifilm RAF container — a proprietary header whose EXIF and XMP live in the
// embedded JPEG it points to (offset at byte 84, length at 88, big-endian)
// ---------------------------------------------------------------------------

const RAF_HEADER_BYTES = 148;

/** A RAF: magic, camera strings and version, the embedded JPEG's offset and
 *  length, then the JPEG itself. `claimedOffset` lets the header lie. */
function raf(embeddedJpeg: Uint8Array, claimedOffset = RAF_HEADER_BYTES): Bytes {
  const header = new Uint8Array(RAF_HEADER_BYTES);
  header.set(latin1("FUJIFILMCCD-RAW 0201FF159502X-T5"));
  const view = new DataView(header.buffer);
  view.setUint32(84, claimedOffset, false);
  view.setUint32(88, embeddedJpeg.length, false);
  return concat([header, embeddedJpeg]);
}

describe("parseExif — Fujifilm RAF container", () => {
  const tiff = buildTiff({
    le: false,
    ifd0: [[T.Orientation, short(6)], [T.Make, ascii("FUJIFILM")], [T.Model, ascii("X-T5")]],
    exif: [[T.ISO, short(800)]],
  });
  const embedded = jpeg([segment(APP1, exifPayload(tiff))]);

  it("reads the EXIF of the embedded JPEG the header points to", async () => {
    const exif = await parseExif(blobOf(raf(embedded)));
    expect(exif.orientation).toBe(6);
    expect(exif.cameraMake).toBe("FUJIFILM");
    expect(exif.cameraModel).toBe("X-T5");
    expect(exif.iso).toBe(800);
  });

  it("harvests the export entries from that embedded JPEG", async () => {
    const ifds = await readExifEntries(blobOf(raf(embedded)));
    expect(ifds?.ifd0.map((e) => e.tag)).toContain(T.Make);
  });

  it("reads an XMP packet from that embedded JPEG", async () => {
    const xmp = await parseXmp(blobOf(raf(xmpJpeg(`<xmp:Rating>4</xmp:Rating>`))));
    expect(xmp.rating).toBe(4);
  });

  it("returns nothing when the header points outside the file or at bytes that are no JPEG", async () => {
    expect(await parseExif(blobOf(raf(embedded, 100_000)))).toEqual({});
    expect(await parseExif(blobOf(raf(embedded, 100)))).toEqual({});
    expect(await parseXmp(blobOf(raf(embedded, 100)))).toEqual({});
  });

  it("returns nothing for a RAF cut off before the JPEG offset field", async () => {
    expect(await parseExif(blobOf(latin1("FUJIFILMCCD-RAW 0201")))).toEqual({});
  });
});

// A DNG names its camera in UniqueCameraModel ("Canon EOS 6D"), and some linear
// DNG writers leave Make and Model out: the camera then comes from it, so the
// photo gets its maker's exposure offset as the camera's own RAW does.
describe("parseExif — DNG UniqueCameraModel", () => {
  const UNIQUE_CAMERA_MODEL = 0xc614;

  it("takes the camera from UniqueCameraModel when Make and Model are missing", async () => {
    const exif = await fromTiff({ le: true, ifd0: [[UNIQUE_CAMERA_MODEL, ascii("NIKON D3400")]] });
    expect(exif.cameraMake).toBe("NIKON");
    expect(exif.cameraModel).toBe("NIKON D3400");
  });

  it("keeps Make and Model when the file has them", async () => {
    const exif = await fromTiff({
      le: true,
      ifd0: [[T.Make, ascii("Canon")], [T.Model, ascii("Canon EOS 6D")], [UNIQUE_CAMERA_MODEL, ascii("Canon EOS 6D (merged)")]],
    });
    expect([exif.cameraMake, exif.cameraModel]).toEqual(["Canon", "Canon EOS 6D"]);
  });

  it("hands an export the camera it names as Make and Model, only when they are missing", async () => {
    const texts = async (ifd0: TiffSpec["ifd0"]) =>
      (await readExifEntries(blobOf(buildTiff({ le: true, ifd0 }))))?.ifd0.map((e) => [
        e.tag,
        new TextDecoder("latin1").decode(e.value),
      ]);
    expect(await texts([[UNIQUE_CAMERA_MODEL, ascii("NIKON D3400")]])).toEqual([
      [T.Make, "NIKON\0"],
      [T.Model, "NIKON D3400\0"],
    ]);
    expect(await texts([[T.Model, ascii("Canon EOS 6D")], [UNIQUE_CAMERA_MODEL, ascii("Canon EOS 6D (merged)")]])).toEqual([
      [T.Model, "Canon EOS 6D\0"],
    ]);
  });
});

const SIGNED = { le: true, ifd0: [[T.Make, ascii("Panasonic")], [T.Model, ascii("DC-G9M2")]] } as const satisfies TiffSpec;

/** `spec` as a TIFF whose version word is a RAW maker's own. */
function withVersion(version: number, spec: TiffSpec): Bytes {
  const bytes = buildTiff(spec);
  new DataView(bytes.buffer).setUint16(2, version, spec.le);
  return bytes;
}

// Panasonic and Olympus write TIFF structures under a version word of their own.
describe.each([
  { format: "Panasonic RW2", version: 0x55, le: true },
  { format: "Olympus ORF (IIRO)", version: 0x4f52, le: true },
  { format: "Olympus ORF (IIRS)", version: 0x5352, le: true },
  { format: "Olympus ORF (MMOR)", version: 0x4f52, le: false },
])("a TIFF with its maker's version word — $format", ({ version, le }) => {
  const bytes = withVersion(version, {
    le,
    ifd0: [
      [T.Make, ascii("Maker")],
      [T.Model, ascii("Model 1")],
      [T.Orientation, short(6)],
      [T.Xmp, utf8(1, xmpPacket("<xmp:Rating>3</xmp:Rating>"))],
    ],
    exif: [
      [T.DateTimeOriginal, ascii("2026:06:11 20:33:49")],
      [T.SubSecTimeOriginal, ascii("697")],
    ],
  });

  it("gives its camera, capture time and orientation", async () => {
    expect(await parseExif(blobOf(bytes))).toMatchObject({
      cameraMake: "Maker",
      cameraModel: "Model 1",
      orientation: 6,
      dateTimeOriginal: "2026:06:11 20:33:49",
      subSecTimeOriginal: "697",
    });
  });

  it("gives its star rating", async () => {
    expect((await parseXmp(blobOf(bytes))).rating).toBe(3);
  });

  it("hands its entries to an export", async () => {
    const entries = await readExifEntries(blobOf(bytes));
    expect(entries?.ifd0.map((e) => e.tag)).toEqual([T.Make, T.Model]);
    expect(entries?.exif.map((e) => e.tag)).toEqual([T.DateTimeOriginal, T.SubSecTimeOriginal]);
  });
});

// Older Panasonic bodies keep most of the EXIF in the JPEG the RW2 embeds.
describe("a Panasonic RW2's embedded JPEG", () => {
  const JPG_FROM_RAW = 0x002e;
  const embedded = jpeg([
    segment(
      APP1,
      exifPayload(
        buildTiff({
          le: true,
          ifd0: [[T.Make, ascii("Panasonic")], [T.Model, ascii("From the JPEG")], [T.Orientation, short(8)]],
          exif: [[T.DateTimeOriginal, ascii("2009:05:01 10:11:12")], [T.ISO, short(80)]],
        }),
      ),
    ),
  ]);

  function rw2(jpg: Bytes): Bytes {
    const spec = (at: number): TiffSpec => ({
      ...SIGNED,
      ifd0: [[JPG_FROM_RAW, pointer(7, jpg.length, at)], ...SIGNED.ifd0],
      exif: [[T.ISO, short(400)]],
    });
    const at = buildTiff(spec(0)).length;
    return concat([withVersion(0x55, spec(at)), jpg]);
  }

  it("fills in what the RW2's own tags leave out, but not its orientation", async () => {
    const exif = await parseExif(blobOf(rw2(embedded)));
    expect(exif).toMatchObject({ cameraModel: "DC-G9M2", iso: 400, dateTimeOriginal: "2009:05:01 10:11:12" });
    expect(exif.orientation).toBeUndefined();
  });

  it("hands an export the entries the RW2's own tags leave out", async () => {
    const entries = await readExifEntries(blobOf(rw2(embedded)));
    expect(entries?.exif.map((e) => e.tag)).toEqual([T.ISO, T.DateTimeOriginal]);
    expect(entries?.exif[0].value).toEqual(Uint8Array.from([0x90, 0x01]));
  });

  it("is passed over when it is cut off or holds an RW2 again", async () => {
    const cut = rw2(embedded).slice(0, -embedded.length);
    expect((await parseExif(blobOf(cut))).cameraModel).toBe("DC-G9M2");
    const nested = jpeg([segment(APP1, exifPayload(withVersion(0x55, SIGNED)))]);
    expect((await parseExif(blobOf(rw2(nested)))).cameraModel).toBe("DC-G9M2");
  });
});

// TIFF/EP, which the first DNGs follow, puts the capture time in IFD0: a Leica
// M8 writes no DateTimeOriginal in its Exif IFD.
describe("a capture time in IFD0", () => {
  const spec: TiffSpec = {
    le: true,
    ifd0: [[T.Model, ascii("M8 Digital Camera")], [T.DateTimeOriginal, ascii("2026:09:13 13:20:58")]],
    exif: [[T.ISO, short(160)]],
  };

  it("is read when the Exif IFD has none", async () => {
    expect(await fromTiff(spec)).toMatchObject({ iso: 160, dateTimeOriginal: "2026:09:13 13:20:58" });
  });

  it("gives way to the Exif IFD's", async () => {
    const both = { ...spec, exif: [[T.DateTimeOriginal, ascii("2026:09:13 13:20:59")]] } satisfies TiffSpec;
    expect((await fromTiff(both)).dateTimeOriginal).toBe("2026:09:13 13:20:59");
    const entries = await readExifEntries(blobOf(buildTiff(both)));
    expect(entries?.exif.map((e) => new TextDecoder().decode(e.value))).toEqual(["2026:09:13 13:20:59\0"]);
  });

  it("reaches an export as an Exif entry", async () => {
    const entries = await readExifEntries(blobOf(buildTiff(spec)));
    expect(entries?.ifd0.map((e) => e.tag)).toEqual([T.Model]);
    expect(entries?.exif.map((e) => e.tag)).toEqual([T.ISO, T.DateTimeOriginal]);
  });
});
