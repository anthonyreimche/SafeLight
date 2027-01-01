// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// RGB and CMYK profiles made of lookup tables, against LittleCMS (through sharp),
// which reads the same profile from the same TIFF.

import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { encodeTiff } from "@/modules/export/tiff";
import { inkXyz, lutIccProfile, type LutProfileSpec } from "./icc.test-support";
import { embeddedInkColour, embeddedInputColour, PCS_TO_REC709, readsAsSrgb, type InputColour } from "./input-colour";
import { buildTiffWithTrailer, field, TYPE } from "@/raw/tiff.test-support";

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

/** 8-bit CMYK pixels in a row, with their profile. */
function inkTiff(codes: number[], icc: Uint8Array): Uint8Array {
  const fields = (at: number) => [
    field(256, TYPE.LONG, codes.length / 4),
    field(257, TYPE.LONG, 1),
    field(258, TYPE.SHORT, 8, 8, 8, 8),
    field(259, TYPE.SHORT, 1),
    field(262, TYPE.SHORT, 5),
    field(273, TYPE.LONG, at),
    field(277, TYPE.SHORT, 4),
    field(278, TYPE.LONG, 1),
    field(279, TYPE.LONG, codes.length),
    field(34675, TYPE.UNDEFINED, ...icc),
  ];
  const trailer = Uint8Array.from(codes);
  const { trailerOffset } = buildTiffWithTrailer([{ fields: fields(0) }], { trailer });
  return new Uint8Array(buildTiffWithTrailer([{ fields: fields(trailerOffset) }], { trailer }).buffer);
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

describe("a CMYK profile", () => {
  const KIND: LutProfileSpec = { tag: "mft2", pcs: "Lab ", inks: true, gridPoints: [9, 9, 9] };
  const xyzOf = (icc: Uint8Array, inks: readonly number[]): number[] => {
    const ink = embeddedInkColour(icc);
    if (!ink) throw new Error("the profile was refused");
    const xyz = new Float64Array((inks.length / 4) * 3);
    ink.toXyz(Float64Array.from(inks, (v, i) => ink.curves[i % 4](v)), xyz);
    return [...xyz];
  };
  const levels = [0, 0.5, 1];
  const INKS = levels.flatMap((c) => levels.flatMap((m) => levels.flatMap((y) => levels.map((k) => [c, m, y, k]))));

  it.each<LutProfileSpec>([
    KIND,
    { ...KIND, tag: "mft2", pcs: "XYZ " },
    { ...KIND, tag: "mft1" },
    { ...KIND, tag: "mAB " },
    { ...KIND, tag: "mAB ", matrix: true },
  ])("gives each ink's colour: $tag to $pcs, $matrix", (spec) => {
    // The first curves undo to nodes of the grid, where nothing is interpolated.
    const gammas = [1.2, 1.4, 1.1, 1.3];
    const onNodes = INKS.map((inks) => inks.map((ink, i) => ink ** (1 / gammas[i])));
    const expected = onNodes.flatMap(inkXyz);

    expect(furthest(xyzOf(lutIccProfile(spec), onNodes.flat()), expected)).toBeLessThan(spec.tag === "mft1" ? 0.02 : 2e-3);
  });

  it("gives what LittleCMS does between the nodes", async () => {
    const icc = lutIccProfile(KIND);
    const steps = [0, 37, 111, 160, 255];
    const codes = steps.flatMap((c) => steps.flatMap((m) => steps.flatMap((y) => steps.flatMap((k) => [c, m, y, k]))));
    const { data, info } = await sharp(inkTiff(codes, icc)).toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
    const xyz = xyzOf(icc, codes.map((v) => v / 255));
    const ours = Array.from({ length: xyz.length }, (_, i) => {
      const [x, y, z] = xyz.slice(i - (i % 3), i - (i % 3) + 3);
      const m = PCS_TO_REC709.slice((i % 3) * 3, (i % 3) * 3 + 3);
      return encode(Math.min(1, Math.max(0, m[0] * x + m[1] * y + m[2] * z)));
    });

    const theirs = Array.from(data, (v) => v / 255);

    expect(info.channels).toBe(3);
    // Its own grid lies between this one's nodes, so single colours differ more.
    expect(ours.reduce((sum, v, i) => sum + Math.abs(v - theirs[i]), 0) / ours.length).toBeLessThan(1 / 255);
    expect(furthest(ours, theirs)).toBeLessThan(6 / 255);
  });

  it.each<[string, (bytes: Uint8Array, view: DataView) => void]>([
    ["cut short", (_, view) => view.setUint32(140, view.getUint32(140) - 6000)],
    ["for three channels", (bytes, view) => bytes.set([3], view.getUint32(136) + 8)],
    ["of all zeros", (bytes, view) => bytes.fill(0, view.getUint32(136) + 52)],
    ["said to be for RGB", (bytes) => bytes.set(new TextEncoder().encode("RGB "), 16)],
  ])("is refused %s", (_, change) => {
    const icc = lutIccProfile(KIND);
    change(icc, new DataView(icc.buffer));

    expect(embeddedInkColour(icc)).toBeNull();
  });
});
