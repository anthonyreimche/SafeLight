// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Whether the older reading of a file loses anything, from a few small reads.

import { describe, expect, it } from "vitest";
import { encodeTiff } from "@/modules/export/tiff";
import { buildIccProfile } from "@/rendering/color-space";
import { lutIccProfile } from "@/rendering/icc.test-support";
import { losesAt8Bits, type ReadRange } from "./file-probe";
import { buildTiff, field, TYPE } from "./tiff.test-support";

const BIG = new Uint8Array(400 * 300 * 4);

function counted(bytes: Uint8Array): { read: ReadRange; total: () => number } {
  let total = 0;
  return {
    read: async (start, end) => {
      const part = bytes.slice(start, end);
      total += part.length;
      return part;
    },
    total: () => total,
  };
}

const loses = (bytes: Uint8Array, name = "a.tif") => losesAt8Bits(name, counted(bytes).read);

describe("losesAt8Bits", () => {
  it("is true for a 16-bit TIFF and for a profile that isn't sRGB", async () => {
    expect(await loses(encodeTiff(new Uint16Array(BIG.length), 400, 300, { bitDepth: 16 }))).toBe(true);
    expect(await loses(encodeTiff(BIG, 400, 300, { bitDepth: 8, icc: buildIccProfile("adobe-rgb") }))).toBe(true);
  });

  it("is false for 8 bits of sRGB, and reads little of the file to say so", async () => {
    const { read, total } = counted(encodeTiff(BIG, 400, 300, { bitDepth: 8, icc: buildIccProfile("srgb") }));

    expect(await losesAt8Bits("a.TIFF", read)).toBe(false);
    expect(total()).toBeLessThan(20_000);
  });

  it("looks at every page, in either byte order", async () => {
    const page = (bits: number, next?: number) => ({ fields: [field(258, TYPE.SHORT, bits)], next });
    for (const littleEndian of [true, false]) {
      expect(await loses(new Uint8Array(buildTiff([page(8, 1), page(16)], { littleEndian })))).toBe(true);
      expect(await loses(new Uint8Array(buildTiff([page(8, 1), page(1)], { littleEndian })))).toBe(false);
    }
  });

  it("is true for a TIFF it can't follow, whose edits must not move", async () => {
    expect(await loses(new Uint8Array(4))).toBe(true);
    expect(await loses(encodeTiff(BIG, 400, 300, { bitDepth: 8 }).slice(0, 60))).toBe(true);
    const looped = new Uint8Array(buildTiff([{ fields: [field(258, TYPE.SHORT, 8)], next: 0 }]));
    expect(await loses(looped)).toBe(true);
  });

  it("goes by a PNG's header", async () => {
    const head = (bits: number) => {
      const bytes = new Uint8Array(33);
      bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      bytes.set([0, 0, 0, 9, 0, 0, 0, 9, bits, 2], 16);
      return bytes;
    };
    expect(await loses(head(16), "a.png")).toBe(true);
    expect(await loses(head(8), "a.png")).toBe(false);
  });

  it("goes by a netpbm file's white", async () => {
    const of = (header: string) => loses(new TextEncoder().encode(header + "\0".repeat(20)), "a.ppm");

    expect(await of("P6\n# scanned\n9 9\n65535\n")).toBe(true);
    expect(await of("P5 9 9 1023 ")).toBe(true);
    expect(await of("P5 9 9 255 ")).toBe(false);
    expect(await of("P4 9 9 ")).toBe(false);
    // A comment longer than what is read of it hides the white.
    expect(await of(`P6\n#${"x".repeat(5000)}\n9 9\n255\n`)).toBe(true);
  });

  it("is true for a scanner's profile of lookup tables at 8 bits", async () => {
    const icc = lutIccProfile({ tag: "mft2", pcs: "Lab " });

    expect(await loses(encodeTiff(BIG, 400, 300, { bitDepth: 8, icc }))).toBe(true);
  });

  it("is true for 8 bits of Lab, of CMYK with a profile, and of channels stored apart", async () => {
    const page = (photometric: number, planar: number, profile?: Uint8Array) =>
      loses(
        new Uint8Array(
          buildTiff([
            {
              fields: [
                field(258, TYPE.SHORT, 8, 8, 8),
                field(262, TYPE.SHORT, photometric),
                field(277, TYPE.SHORT, 3),
                field(284, TYPE.SHORT, planar),
                ...(profile ? [field(34675, TYPE.UNDEFINED, ...profile)] : []),
              ],
            },
          ]),
        ),
      );

    expect(await page(2, 1)).toBe(false);
    expect(await page(2, 2)).toBe(true);
    expect(await page(8, 1)).toBe(true);
    expect(await page(5, 1)).toBe(false);
    expect(await page(5, 1, lutIccProfile({ tag: "mft2", pcs: "Lab ", inks: true, gridPoints: [5, 5, 5] }))).toBe(true);
  });

  it("passes on a read that fails", async () => {
    await expect(losesAt8Bits("a.tif", () => Promise.reject(new Error("EBUSY")))).rejects.toThrow("EBUSY");
  });
});
