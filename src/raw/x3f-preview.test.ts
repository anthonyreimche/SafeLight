// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The preview an X3F keeps as pixels: read from files made here, one way as they
// are and the other with each step Huffman-coded, and handed on as a BMP.

import { afterEach, describe, expect, it, vi } from "vitest";
import { x3f } from "./camera-files.test-support";
import { extractRawPreviewDecoded } from "./raw-preview";
import { x3fPicture } from "./x3f-preview";

const PLAIN = 3;
const HUFFMAN = 11;
const [WIDTH, HEIGHT] = [3, 2];
const RGB = [
  [10, 20, 30, 250, 20, 31, 5, 19, 30],
  [0, 255, 128, 1, 0, 127, 0, 255, 128],
];

function plain(rows: readonly (readonly number[])[], rowBytes: number) {
  const data = new Uint8Array(rowBytes * rows.length).fill(0xee);
  rows.forEach((row, y) => data.set(row, y * rowBytes));
  return { format: PLAIN, width: rows[0].length / 3, height: rows.length, rowBytes, data };
}

/** Codes of 8 bits for all steps but one, of 9 for two: each its step's, turned
 *  about so that a code never is the step. */
function huffman(rows: readonly (readonly number[])[]) {
  const code = (step: number): [length: number, bits: number] => (step >= 254 ? [9, 510 + step - 254] : [8, 253 - step]);
  const table = Array.from({ length: 256 }, (_, step) => code(step)).map(([length, bits]) => length * 2 ** 27 + bits);
  const bytes: number[] = [];
  const starts = rows.map((row) => {
    const start = bytes.length;
    const steps = row.map((v, i) => (v - (i < 3 ? 0 : row[i - 3])) & 255);
    const bits = steps.map((step) => code(step)[1].toString(2).padStart(code(step)[0], "0")).join("");
    bytes.push(...bits.match(/.{1,8}/g)!.map((byte) => parseInt(byte.padEnd(8, "0"), 2)));
    return start;
  });
  const long = (values: number[]) => new Uint8Array(Uint32Array.from(values).buffer);
  const data = Uint8Array.from([...long(table), ...bytes, ...long(starts)]);
  return { format: HUFFMAN, width: rows[0].length / 3, height: rows.length, rowBytes: 0, data };
}

/** A BMP's pixels as rows of r, g, b, top-down. */
async function pixelsOf(blob: Blob): Promise<number[][]> {
  const view = new DataView(await blob.arrayBuffer());
  const [start, width, height] = [view.getUint32(10, true), view.getInt32(18, true), view.getInt32(22, true)];
  expect([view.getUint16(0), view.getUint32(2, true), view.getUint16(28, true)]).toEqual([0x424d, view.byteLength, 24]);
  const rowBytes = (view.byteLength - start) / height;
  expect(rowBytes % 4).toBe(0);
  return Array.from({ length: height }, (_, y) =>
    Array.from({ length: width * 3 }, (_, i) => view.getUint8(start + (height - 1 - y) * rowBytes + i - (i % 3) + 2 - (i % 3))),
  );
}

describe("x3fPicture", () => {
  it.each([
    ["as they are", plain(RGB, 12)],
    ["Huffman-coded", huffman(RGB)],
  ])("reads pixels kept %s", async (_, picture) => {
    const read = await x3fPicture(x3f({ pictures: [picture] }));

    expect(read).toMatchObject({ width: WIDTH, height: HEIGHT, blob: { type: "image/bmp" } });
    expect(await pixelsOf(read!.blob)).toEqual(RGB);
  });

  it("takes the largest", async () => {
    const small = plain([[1, 2, 3]], 4);
    for (const pictures of [[small, huffman(RGB)], [huffman(RGB), small]]) {
      expect(await x3fPicture(x3f({ pictures }))).toMatchObject({ width: WIDTH, height: HEIGHT });
    }
  });

  it("is null for a damaged one, one that keeps none, and any other file", async () => {
    const cut = huffman(RGB);
    cut.data = cut.data.slice(0, 900);
    expect(await x3fPicture(x3f({ pictures: [cut] }))).toBeNull();
    expect(await x3fPicture(x3f({ pictures: [{ ...plain(RGB, 12), width: 60_000, height: 60_000 }] }))).toBeNull();
    expect(await x3fPicture(x3f({}))).toBeNull();
    expect(await x3fPicture(new Uint8Array(500))).toBeNull();
  });
});

describe("extractRawPreviewDecoded", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("falls back on it where the file has no JPEG", async () => {
    vi.stubGlobal("createImageBitmap", async (blob: Blob) => ({ of: blob.type, width: WIDTH, height: HEIGHT, close() {} }));

    const preview = await extractRawPreviewDecoded(new File([x3f({ pictures: [plain(RGB, 9)] })], "IMG00072.X3F"));

    expect(preview).toMatchObject({ width: WIDTH, height: HEIGHT, bitmap: { of: "image/bmp" } });
  });
});
