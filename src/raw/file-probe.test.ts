// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Whether the older reading of a file loses anything, from a few small reads.

import { describe, expect, it } from "vitest";
import { encodeTiff } from "@/modules/export/tiff";
import { buildIccProfile } from "@/rendering/color-space";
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

  it("passes on a read that fails", async () => {
    await expect(losesAt8Bits("a.tif", () => Promise.reject(new Error("EBUSY")))).rejects.toThrow("EBUSY");
  });
});
