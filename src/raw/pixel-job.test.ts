// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The pixels of extension decoders as core's frames and thumbnails: a HEIF's own
// codes through the colour its file names, linear floats and 8-bit sRGB.

import { describe, expect, it } from "vitest";
import { SRGB_INPUT } from "@/rendering/input-colour";
import { answerPixelRequest, codesToHalfFrame, codesToThumb, linearToHalfFrame, pixelsToThumb, type CodesImage } from "./pixel-job";
import { HEIF_P3_10, heifBlob } from "./heif-fixtures.test-support";
import { halfToFloat32 } from "./half-float";
import type { HalfFrame } from "./profile-frame";

function pixel(frame: HalfFrame, x: number, y: number): number[] {
  const floats = halfToFloat32(frame.data);
  const o = (y * frame.width + x) * 4;
  return Array.from(floats.subarray(o, o + 4));
}

function expectNear(actual: number[], expected: number[], tolerance: number): void {
  expected.forEach((v, i) => expect(Math.abs(actual[i] - v), `channel ${i}: ${actual[i]} vs ${v}`).toBeLessThan(tolerance));
}

/** Two pixels of 10 bits: full red, and half grey. */
const codes = (): CodesImage => ({
  data: new Uint16Array([1023, 0, 0, 512, 512, 512]),
  width: 2,
  height: 1,
  channels: 3,
  bitDepth: 10,
});

const srgbLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));

describe("a file's own codes", () => {
  it("become linear light at their own bit depth, turned", () => {
    const frame = codesToHalfFrame(codes(), SRGB_INPUT, { turn: 90 });
    expect([frame.width, frame.height, frame.fullWidth, frame.fullHeight]).toEqual([1, 2, 1, 2]);
    expectNear(pixel(frame, 0, 0), [1, 0, 0, 1], 1e-3);
    expectNear(pixel(frame, 0, 1), Array(3).fill(srgbLinear(512 / 1023)), 1e-3);
  });

  it("make a thumbnail averaged in linear light", () => {
    const thumb = codesToThumb(codes(), SRGB_INPUT, 1);
    expect([thumb.width, thumb.height]).toEqual([1, 1]);
    expect(thumb.data[0]).toBeGreaterThan(thumb.data[1]);
  });
});

describe("linearToHalfFrame", () => {
  it("averages, turns and cleans an extension's linear frame", () => {
    const data = new Float32Array([
      1, 2, 3, 1, 3, 4, 5, 1, -1, 0.5, Number.NaN, 0.2, 0, 0, Number.POSITIVE_INFINITY, 1,
      1, 2, 3, 1, 3, 4, 5, 1, -1, 0.5, 0, 1, 0, 0, 0, 1,
    ]);
    const frame = linearToHalfFrame(data, 4, 2, { targetEdge: 2 });
    expect([frame.width, frame.height, frame.fullWidth, frame.fullHeight]).toEqual([2, 1, 4, 2]);
    expect(pixel(frame, 0, 0)).toEqual([2, 3, 4, 1]);
    expect(pixel(frame, 1, 0)).toEqual([-0.5, 0.25, 0, 1]);

    const turned = linearToHalfFrame(data, 4, 2, { turn: 90 });
    expect([turned.width, turned.height]).toEqual([2, 4]);
    expect(pixel(turned, 1, 0)).toEqual([1, 2, 3, 1]);
  });
});

describe("pixelsToThumb", () => {
  it("sRGB-encodes a linear image and box-averages an 8-bit one in linear light", () => {
    const linear = pixelsToThumb({ kind: "linear", data: new Float32Array([0.5, 2, -1, 1]), width: 1, height: 1 }, 8);
    expect(Array.from(linear.data)).toEqual([188, 255, 0, 255]);
    const rgba8 = pixelsToThumb(
      { kind: "rgba8", data: new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 0, 255]), width: 2, height: 1 },
      1,
    );
    expect([rgba8.width, rgba8.height]).toEqual([1, 1]);
    expect(Array.from(rgba8.data)).toEqual([188, 0, 0, 255]);
  });
});

describe("answerPixelRequest", () => {
  it("reads a HEIF's codes through the colour the file names, keeping what lies outside sRGB", async () => {
    const source = { image: codes(), file: heifBlob(HEIF_P3_10) };
    const { reply, transfer } = await answerPixelRequest({ id: 7, op: "codes-frame", source, turn: 0 });
    if (reply.op !== "frame") throw new Error(`answered ${reply.op}`);
    expect(reply).toMatchObject({ id: 7, hdr: false });
    expectNear(pixel(reply.frame, 0, 0), [1.2249, -0.0421, -0.0196, 1], 3e-3);
    expect(transfer).toEqual([reply.frame.data.buffer]);
  });

  it("takes a file that names no colour as sRGB", async () => {
    const source = { image: codes(), file: new Blob([new Uint8Array(64)]) };
    const { reply } = await answerPixelRequest({ id: 8, op: "codes-frame", source, turn: 0 });
    if (reply.op !== "frame") throw new Error(`answered ${reply.op}`);
    expectNear(pixel(reply.frame, 0, 0), [1, 0, 0, 1], 1e-3);
  });

  it("answers an error for pixels that don't fill their size", async () => {
    const image = { kind: "linear" as const, data: new Float32Array(4), width: 2, height: 2 };
    const { reply } = await answerPixelRequest({ id: 9, op: "pixels-thumb", image, maxEdge: 32 });
    expect(reply).toMatchObject({ id: 9, op: "error" });
  });
});
