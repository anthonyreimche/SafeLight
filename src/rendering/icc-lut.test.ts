// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// RGB profiles made of lookup tables alone, against LittleCMS (through sharp),
// which reads the same profile from the same TIFF.

import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { encodeTiff } from "@/modules/export/tiff";
import { lutIccProfile, type LutProfileSpec } from "./icc.test-support";
import { embeddedInputColour, readsAsSrgb, type InputColour } from "./input-colour";

/** Linear Rec.709 for device RGB codes in [0, 1]. */
function toRec709(colour: InputColour | null, codes: readonly number[]): number[] {
  if (!colour) throw new Error("the profile was refused");
  const rgb = Float64Array.from(codes, (v, i) => colour.curves[i % 3](v));
  colour.grid?.(rgb);
  const m = colour.toRec709;
  return Array.from({ length: rgb.length }, (_, i) => {
    const at = i - (i % 3);
    const row = (i % 3) * 3;
    return m[row] * rgb[at] + m[row + 1] * rgb[at + 1] + m[row + 2] * rgb[at + 2];
  });
}

const encode = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

// LittleCMS reads a profile through a finer grid of its own, exact at its nodes.
const LEVELS = Array.from({ length: 9 }, (_, i) => i / 8);
const CODES = LEVELS.flatMap((r) => LEVELS.flatMap((g) => LEVELS.flatMap((b) => [r, g, b])));

/** Linear Rec.709 to Display P3 codes, clipped to it. */
const toP3 = (rgb: readonly number[]): number[] =>
  rgb.map((_, i) => {
    const at = i - (i % 3);
    const [r, g, b] = [
      [0.8224619, 0.1775381, 0],
      [0.0331942, 0.9668058, 0],
      [0.0170826, 0.0723974, 0.9105199],
    ][i % 3];
    return encode(Math.min(1, Math.max(0, r * rgb[at] + g * rgb[at + 1] + b * rgb[at + 2])));
  });

/** The codes as LittleCMS converts them to Display P3, which is what sharp has it
 *  make of 16-bit RGB whatever profile it is tagged with. */
async function littleCms(icc: Uint8Array, codes: readonly number[]): Promise<number[]> {
  const pixels = codes.length / 3;
  const rgba = Uint16Array.from({ length: pixels * 4 }, (_, i) =>
    i % 4 === 3 ? 65535 : Math.round(codes[Math.floor(i / 4) * 3 + (i % 4)] * 65535),
  );
  const { data } = await sharp(encodeTiff(rgba, pixels, 1, { bitDepth: 16, icc }))
    .toColourspace("rgb16")
    .raw({ depth: "ushort" })
    .toBuffer({ resolveWithObject: true });
  return Array.from(new Uint16Array(data.buffer, data.byteOffset, data.length / 2), (v) => v / 65535);
}

const furthest = (a: readonly number[], b: readonly number[]) => a.reduce((most, v, i) => Math.max(most, Math.abs(v - b[i])), 0);

const KINDS: LutProfileSpec[] = [
  { tag: "mft1", pcs: "Lab " },
  { tag: "mft1", pcs: "XYZ " },
  { tag: "mft2", pcs: "Lab " },
  { tag: "mft2", pcs: "XYZ " },
  { tag: "mAB ", pcs: "Lab " },
  { tag: "mAB ", pcs: "XYZ " },
  { tag: "mAB ", pcs: "Lab ", gridPoints: [9, 17, 33] },
  { tag: "mAB ", pcs: "Lab ", matrix: true },
];

describe("a profile made of lookup tables", () => {
  it.each(KINDS)("gives what LittleCMS does: $tag to $pcs, $gridPoints $matrix", async (spec) => {
    const icc = lutIccProfile(spec);
    const ours = toP3(toRec709(embeddedInputColour(icc), CODES));

    expect(furthest(ours, await littleCms(icc, CODES))).toBeLessThan(1 / 255);
  });

  it("keeps the colour outside sRGB", () => {
    const [r, , b] = toRec709(embeddedInputColour(lutIccProfile({ tag: "mft2", pcs: "Lab " })), [0, 1, 0]);

    expect(Math.min(r, b)).toBeGreaterThan(0);
    const wide = toRec709(embeddedInputColour(lutIccProfile({ tag: "mft2", pcs: "Lab ", saturation: 1.6 })), [0, 1, 0]);
    expect(wide[0]).toBeLessThan(-0.05);
  });

  it("is never taken for sRGB", () => {
    const colour = embeddedInputColour(lutIccProfile({ tag: "mft2", pcs: "Lab " }));

    expect(colour && readsAsSrgb(colour)).toBe(false);
  });

  it("reads the colorimetric table before the perceptual one", () => {
    const both = lutIccProfile({ tag: "mft2", pcs: "Lab ", signatures: ["A2B0", "A2B1"] });
    // The perceptual table's type is broken, so only the other one can answer.
    const alone = lutIccProfile({ tag: "mft2", pcs: "Lab " });
    const view = new DataView(both.buffer);
    view.setUint32(136, 0);

    expect(toRec709(embeddedInputColour(both), CODES)).toEqual(toRec709(embeddedInputColour(alone), CODES));
  });

  const damaged = (change: (bytes: Uint8Array, view: DataView, lutAt: number) => void) => {
    const icc = lutIccProfile({ tag: "mft2", pcs: "Lab " });
    const view = new DataView(icc.buffer);
    change(icc, view, view.getUint32(136));
    return embeddedInputColour(icc);
  };

  it.each<[string, Parameters<typeof damaged>[0]]>([
    ["cut short", (_, view) => view.setUint32(140, view.getUint32(140) - 6000)],
    ["for four inks", (bytes, _, at) => bytes.set([4], at + 8)],
    ["with one step to a side", (bytes, _, at) => bytes.set([1], at + 10)],
    ["with tables of one entry", (_, view, at) => view.setUint16(at + 48, 1)],
    ["of all zeros", (bytes, _, at) => bytes.fill(0, at + 52)],
    ["of another kind", (bytes, _, at) => bytes.set(new TextEncoder().encode("mpet"), at)],
    ["to another profile's codes", (bytes) => bytes.set(new TextEncoder().encode("RGB "), 20)],
  ])("is refused %s", (_, change) => {
    expect(damaged(change)).toBeNull();
  });
});
