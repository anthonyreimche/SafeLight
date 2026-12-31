import { describe, expect, it } from "vitest";
import { scrubExif } from "./scrub-exif.mjs";

const TAG = { model: 0x0110, artist: 0x013b, exif: 0x8769, gps: 0x8825, serial: 0xa431 };

/** A TIFF header, IFD0 (model, artist, exif, gps), an Exif IFD with a serial and a GPS IFD. */
function tiff(big: boolean): Buffer {
  const b = Buffer.alloc(200);
  const u16 = (v: number, p: number) => (big ? b.writeUInt16BE(v, p) : b.writeUInt16LE(v, p));
  const u32 = (v: number, p: number) => (big ? b.writeUInt32BE(v, p) : b.writeUInt32LE(v, p));
  const entry = (p: number, tag: number, type: number, count: number, value: number) => {
    u16(tag, p);
    u16(type, p + 2);
    u32(count, p + 4);
    u32(value, p + 8);
  };
  b.write(big ? "MM" : "II", 0, "latin1");
  u16(42, 2);
  u32(8, 4);
  u16(4, 8);
  entry(10, TAG.model, 2, 8, 100);
  entry(22, TAG.artist, 2, 8, 110);
  entry(34, TAG.exif, 4, 1, 70);
  entry(46, TAG.gps, 4, 1, 90);
  u16(1, 70);
  entry(72, TAG.serial, 2, 9, 120);
  u16(1, 90);
  b.write("EOS 7D\0\0", 100, "latin1");
  b.write("A. Name\0", 110, "latin1");
  b.write("11307030\0", 120, "latin1");
  return b;
}

describe.each([false, true])("scrubExif, big-endian %s", (big) => {
  const file = tiff(big);
  scrubExif(file);
  const text = (from: number, length: number) => file.toString("latin1", from, from + length);

  it("blanks who took the photo and the camera's serial number", () => {
    expect(text(110, 8)).toBe("\0".repeat(8));
    expect(text(120, 9)).toBe("\0".repeat(9));
  });

  it("empties the location", () => {
    expect(big ? file.readUInt16BE(90) : file.readUInt16LE(90)).toBe(0);
  });

  it("keeps the camera model", () => {
    expect(text(100, 6)).toBe("EOS 7D");
  });
});

it("leaves a file that isn't a TIFF alone", () => {
  const png = Buffer.from("\x89PNG\r\n\x1a\n and more", "latin1");
  const before = Buffer.from(png);
  scrubExif(png);
  expect(png.equals(before)).toBe(true);
});
