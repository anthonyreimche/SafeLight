// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A RAW that lost its end is told from where the file says its picture data ends.

import { describe, expect, it } from "vitest";
import { CUT_SHORT_HEAD_BYTES, isCutShort } from "./cut-short";
import { TIFF_TAG } from "./tiff.test-support";
import { buildTiff, field, TYPE, type IfdSpec } from "./tiff.test-support";

/** Whether the first `size` bytes of `file` read as cut short. */
const cut = (file: Uint8Array, size = file.length): Promise<boolean> => {
  const left = file.subarray(0, size);
  return isCutShort(left.subarray(0, CUT_SHORT_HEAD_BYTES), size, async (start, end) => left.subarray(start, end));
};

const SENSOR_AT = 100_000;
const SENSOR_BYTES = 5_000;

/** A TIFF of `specs` in `size` bytes. */
function raw(specs: IfdSpec[], size: number, littleEndian = true): Uint8Array {
  const bytes = new Uint8Array(size);
  bytes.set(new Uint8Array(buildTiff(specs, { littleEndian })));
  return bytes;
}

const strips = (offsets: number[], lengths: number[]) => [
  field(TIFF_TAG.StripOffsets, TYPE.LONG, ...offsets),
  field(TIFF_TAG.StripByteCounts, TYPE.LONG, ...lengths),
];

describe("isCutShort", () => {
  it("tells a TIFF-based RAW missing a single byte of its sensor data from a whole one, in either byte order", async () => {
    for (const littleEndian of [true, false]) {
      const file = raw(
        [{ fields: strips([400], [64]), subIfds: [1] }, { fields: strips([SENSOR_AT], [SENSOR_BYTES]) }],
        SENSOR_AT + SENSOR_BYTES,
        littleEndian,
      );
      expect(await cut(file)).toBe(false);
      expect(await cut(file, file.length - 1)).toBe(true);
    }
  });

  it("looks at every strip and tile, of the pictures that follow the first too", async () => {
    const tiles = [
      field(TIFF_TAG.TileOffsets, TYPE.LONG, SENSOR_AT + 1000, SENSOR_AT),
      field(TIFF_TAG.TileByteCounts, TYPE.SHORT, 1000, 1000),
    ];
    const file = raw([{ fields: strips([400], [64]), next: 1 }, { fields: tiles }], SENSOR_AT + 2000);
    expect(await cut(file)).toBe(false);
    expect(await cut(file, SENSOR_AT + 1999)).toBe(true);
  });

  it("passes over a preview that runs past the end, and bytes after the data", async () => {
    const preview = [field(513, TYPE.LONG, SENSOR_AT), field(514, TYPE.LONG, 9_999_999)];
    expect(await cut(raw([{ fields: [...strips([400], [64]), ...preview] }], SENSOR_AT))).toBe(false);
  });

  it("doesn't take the unpacked size some cameras write for packed data as its length", async () => {
    const sensor = (compression: number) => [
      field(TIFF_TAG.ImageWidth, TYPE.SHORT, 4096),
      field(TIFF_TAG.ImageLength, TYPE.SHORT, 4096),
      field(TIFF_TAG.BitsPerSample, TYPE.SHORT, 16),
      field(TIFF_TAG.Compression, TYPE.SHORT, compression),
      ...strips([SENSOR_AT], [4096 * 4096 * 2]),
    ];
    expect(await cut(raw([{ fields: sensor(7) }], SENSOR_AT + 3000))).toBe(false);
    expect(await cut(raw([{ fields: sensor(1) }], SENSOR_AT + 3000))).toBe(true);
  });

  it("tells a CR3 by its boxes", async () => {
    const file = new Uint8Array(90_000);
    const view = new DataView(file.buffer);
    const box = (at: number, size: number, type: string) => {
      view.setUint32(at, size);
      file.set([...type].map((c) => c.charCodeAt(0)), at + 4);
    };
    box(0, 24, "ftyp");
    box(24, 70_000, "moov");
    box(70_024, 1, "mdat");
    view.setBigUint64(70_032, BigInt(90_000 - 70_024));
    expect(await cut(file)).toBe(false);
    expect(await cut(file, 89_999)).toBe(true);
    expect(await cut(file, 60_000)).toBe(true);
    // A last box that runs to the end of the file has no length to miss.
    view.setUint32(70_024, 0);
    expect(await cut(file, 89_999)).toBe(false);
  });

  it("tells a RAF by its header", async () => {
    const file = new Uint8Array(3000);
    file.set([..."FUJIFILMCCD-RAW "].map((c) => c.charCodeAt(0)));
    const view = new DataView(file.buffer);
    [148, 852, 1000, 200, 1200, 1800].forEach((value, i) => view.setUint32(84 + i * 4, value));
    expect(await cut(file)).toBe(false);
    expect(await cut(file, 2999)).toBe(true);
  });

  it("says nothing of a file whose structure it can't follow", async () => {
    const lost = raw([{ fields: strips([400], [64]) }], 1000);
    new DataView(lost.buffer).setUint32(4, 50_000, true);
    const other = new Uint8Array(2000);
    other.set([..."II\x1a\0\0\0HEAPCCDR"].map((c) => c.charCodeAt(0)));
    const panasonic = raw([{ fields: strips([0xffffffff], [0]) }], 1000);
    new DataView(panasonic.buffer).setUint16(2, 0x55, true);
    for (const file of [lost, other, panasonic, new Uint8Array(2000), new Uint8Array(0)]) expect(await cut(file)).toBe(false);
  });

  it("passes on a read that fails", async () => {
    const file = raw([{ fields: strips([400], [64]) }], 1000);
    new DataView(file.buffer).setUint32(4, 200_000, true);
    const gone = isCutShort(file, 300_000, () => Promise.reject(new Error("the drive is gone")));
    await expect(gone).rejects.toThrow("the drive is gone");
  });
});
