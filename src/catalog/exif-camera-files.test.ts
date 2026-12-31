// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { describe, expect, it } from "vitest";
import { crw, eos10D, mrw, pro70, x3f, type CiffRecord } from "@/raw/camera-files.test-support";
import { parseExif, parseXmp, readExifEntries } from "./exif";
import { ascii, blobOf, buildTiff, rational, short, utf8, type Bytes } from "./tiff-fixture";

const DATED = 0x9003;

const tiffOf = (make: string, model: string, taken: string) =>
  buildTiff({
    le: false,
    ifd0: [[0x010f, ascii(make)], [0x0110, ascii(model)], [0x0112, short(6)]],
    exif: [[DATED, ascii(taken)], [0x829d, rational([56, 10])]],
  });

const read = (file: Bytes) => parseExif(blobOf(file));

const textOf = async (file: Bytes) => {
  const ifds = await readExifEntries(blobOf(file));
  const text = (value: Uint8Array) => new TextDecoder("latin1").decode(value).replace(/\0+$/, "");
  return {
    ifd0: ifds?.ifd0.map(({ tag, value }) => [tag, text(value)]),
    taken: ifds?.exif.filter(({ tag }) => tag === DATED).map(({ value }) => text(value)),
  };
};

describe("Minolta MRW", () => {
  const tiff = tiffOf("KONICA MINOLTA", "DYNAX 5D", "2006:10:01 13:21:28");

  it.each([false, true])("reads the EXIF its TTW block holds (little-endian blocks: %s)", async (le) => {
    expect(await read(mrw(tiff, 0, le))).toEqual({
      cameraMake: "KONICA MINOLTA",
      cameraModel: "DYNAX 5D",
      orientation: 6,
      aperture: 5.6,
      dateTimeOriginal: "2006:10:01 13:21:28",
    });
  });

  it("carries them into an export", async () => {
    expect(await textOf(mrw(tiff))).toEqual({
      ifd0: [[0x010f, "KONICA MINOLTA"], [0x0110, "DYNAX 5D"]],
      taken: ["2006:10:01 13:21:28"],
    });
  });

  it("reads a star rating beside them", async () => {
    const xmp = buildTiff({ le: false, ifd0: [[0x02bc, utf8(1, '<x xmp:Rating="4"/>')]] });
    expect(await parseXmp(blobOf(mrw(xmp)))).toEqual({ rating: 4 });
  });

  it("gives nothing for one without a TTW block, or cut off before it", async () => {
    const whole = mrw(tiff);
    expect(await read(whole.slice(0, 40))).toEqual({});
    expect(await read(whole.slice(0, 48))).toEqual({});
    whole.set([0x58], whole.indexOf(0x54, 40));
    expect(await read(whole)).toEqual({});
  });
});

describe("Sigma X3F", () => {
  const properties = {
    ISO: "100",
    CAMMANUF: "SIGMA",
    CAMMODEL: "SIGMA SD10",
    TIME: "1160592724",
    SHUTTER: "0.006024",
    SH_DESC: "1/160",
    EXPCOMP: "-0.3",
    APERTURE: "5.18736",
    AP_DESC: "4.5",
    FLENGTH: "18",
    FLEQ35MM: "31",
  };

  it("reads a camera that keeps its details as properties, on the camera's clock", async () => {
    expect(await read(x3f({ properties, rotation: 90, pixels: 100 }))).toEqual({
      cameraMake: "SIGMA",
      cameraModel: "SIGMA SD10",
      orientation: 6,
      iso: 100,
      aperture: 4.5,
      shutterSpeed: "1/160",
      exposureCompensation: -0.3,
      focalLength: 18,
      focalLength35mm: 31,
      dateTimeOriginal: "2006:10:11 18:52:04",
    });
  });

  it("reads the EXIF of the preview, where there is one, before the properties", async () => {
    const tiff = tiffOf("SIGMA", "SIGMA DP2 Merrill", "2013:12:26 15:07:08");
    expect(await read(x3f({ properties, tiff, version: 0x30000 }))).toEqual({
      cameraMake: "SIGMA",
      cameraModel: "SIGMA DP2 Merrill",
      orientation: 6,
      aperture: 5.6,
      dateTimeOriginal: "2013:12:26 15:07:08",
    });
  });

  it("reads a Quattro's, which has no properties and another header", async () => {
    const tiff = tiffOf("SIGMA", "SIGMA dp2 Quattro", "2014:10:12 10:21:45");
    expect(await read(x3f({ tiff, version: 0x40000 }))).toMatchObject({
      cameraModel: "SIGMA dp2 Quattro",
      dateTimeOriginal: "2014:10:12 10:21:45",
    });
  });

  it("carries them into an export", async () => {
    expect(await textOf(x3f({ properties }))).toEqual({
      ifd0: [[0x010f, "SIGMA"], [0x0110, "SIGMA SD10"]],
      taken: ["2006:10:11 18:52:04"],
    });
  });

  it("passes over values that say nothing, such as an unset clock", async () => {
    const blank = { CAMMANUF: "SIGMA", CAMMODEL: " ", TIME: "0", ISO: "", APERTURE: "x", SH_DESC: "BULB", FLENGTH: "0" };
    expect(await read(x3f({ properties: blank }))).toEqual({ cameraMake: "SIGMA", orientation: 1 });
  });

  it("gives nothing for one cut off before its directory", async () => {
    const whole = x3f({ properties });
    expect(await read(whole.slice(0, whole.length - 8))).toEqual({});
    expect(await read(whole.slice(0, 20))).toEqual({});
  });
});

describe("Canon CRW", () => {
  it("reads an EOS 10D's, on the camera's clock", async () => {
    expect(await read(crw(eos10D(), 100))).toEqual({
      cameraMake: "Canon",
      cameraModel: "Canon EOS 10D",
      orientation: 8,
      iso: 100,
      aperture: 10,
      shutterSpeed: "1/807",
      exposureCompensation: -1,
      focalLength: 400,
      dateTimeOriginal: "2004:04:02 09:53:00",
    });
  });

  it.each([[0, 1], [90, 6], [180, 3], [270, 8], [-90, 8], [45, undefined]])(
    "turns a photo at %i degrees by orientation %s",
    async (rotation, orientation) => {
      expect((await read(crw(eos10D({ rotation })))).orientation).toBe(orientation);
    },
  );

  it.each([[12, 0.33], [-20, -0.67], [16, 0.5], [44, 1.33]])("takes a compensation of %i for %d EV", async (bias, ev) => {
    expect((await read(crw(eos10D({ bias })))).exposureCompensation).toBe(ev);
  });

  it("reads the exposure of a camera that keeps it as APEX values", async () => {
    expect(await read(crw(pro70()))).toEqual({
      cameraMake: "Canon",
      cameraModel: "Canon PowerShot Pro70",
      aperture: 8,
      shutterSpeed: "1/311",
      exposureCompensation: 0.33,
      dateTimeOriginal: "2000:04:08 11:15:46",
    });
  });

  it("carries them into an export", async () => {
    expect(await textOf(crw(eos10D()))).toEqual({
      ifd0: [[0x010f, "Canon"], [0x0110, "Canon EOS 10D"]],
      taken: ["2004:04:02 09:53:00"],
    });
  });

  it("gives no time for a clock that was never set", async () => {
    expect(await read(crw(eos10D({ taken: 0 })))).not.toHaveProperty("dateTimeOriginal");
  });

  it("gives nothing for one cut off, or whose heaps lead nowhere", async () => {
    const whole = crw(eos10D(), 100);
    for (const length of [20, 60, whole.length - 6, whole.length - 60]) {
      expect(await read(whole.slice(0, length))).toEqual({});
    }
    let nested: CiffRecord[] = [[0x180e, new Uint8Array(12)]];
    for (let depth = 0; depth < 100; depth++) nested = [[0x2807, nested]];
    expect(await read(crw(nested))).toEqual({});
  });
});
