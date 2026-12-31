// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A float decode that produces no image says why, so its callers know whether
// trying again could ever help, and in what words. libraw is faked; the in-house fallback is the
// real one, and it can't read these bytes either.

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DecodeFailure } from "./decode";

const libraw = vi.hoisted(() => ({
  answer: { failure: "unsupported", reason: "imageData returned undefined" } as DecodeFailure,
}));

vi.mock("./libraw-wasm-adapter", () => ({
  decodeRawFloatViaLibRaw: async () => libraw.answer,
}));

import { decodeRawToFloat } from "./decode";
import { PHOTOMETRIC_CFA, TIFF_TAG } from "./tiff";
import { TYPE, buildTiff, buildTiffWithTrailer, field } from "./tiff.test-support";

const notTiff = () => new Blob(["not a TIFF stream"]);

/** A CFA raw whose sensor data is compressed (lossless JPEG, as in NEF, ARW
 *  and CR2): the in-house decoder reads its layout but not its samples. */
function compressedRaw(): Blob {
  return new Blob([
    buildTiff([
      {
        fields: [
          field(TIFF_TAG.PhotometricInterpretation, TYPE.SHORT, PHOTOMETRIC_CFA),
          field(TIFF_TAG.ImageWidth, TYPE.LONG, 4),
          field(TIFF_TAG.ImageLength, TYPE.LONG, 4),
          field(TIFF_TAG.BitsPerSample, TYPE.SHORT, 14),
          field(TIFF_TAG.Compression, TYPE.SHORT, 7),
        ],
      },
    ]),
  ]);
}

/** One the in-house decoder reads: 16-bit samples, uncompressed. */
function uncompressedRaw(): ArrayBuffer {
  const trailer = new Uint8Array(32).fill(64);
  const at = (stripOffset: number) =>
    buildTiffWithTrailer(
      [
        {
          fields: [
            field(TIFF_TAG.PhotometricInterpretation, TYPE.SHORT, PHOTOMETRIC_CFA),
            field(TIFF_TAG.ImageWidth, TYPE.LONG, 4),
            field(TIFF_TAG.ImageLength, TYPE.LONG, 4),
            field(TIFF_TAG.BitsPerSample, TYPE.SHORT, 16),
            field(TIFF_TAG.Compression, TYPE.SHORT, 1),
            field(TIFF_TAG.StripOffsets, TYPE.LONG, stripOffset),
            field(TIFF_TAG.StripByteCounts, TYPE.LONG, trailer.length),
          ],
        },
      ],
      { trailer },
    );
  return at(at(0).trailerOffset).buffer;
}

beforeEach(() => {
  libraw.answer = { failure: "unsupported", reason: "imageData returned undefined" };
});

describe("decodeRawToFloat failures", () => {
  it("calls a file unsupported when libraw read it to no use and the fallback can't", async () => {
    expect(await decodeRawToFloat(notTiff())).toEqual({
      failure: "unsupported",
      reason: "imageData returned undefined",
    });
  });

  it("calls it transient when libraw couldn't run, though the fallback can't read it", async () => {
    libraw.answer = { failure: "transient", reason: "decode pool unavailable" };

    expect(await decodeRawToFloat(notTiff())).toEqual({
      failure: "transient",
      reason: "decode pool unavailable",
    });
  });

  // The common case: a NEF, ARW or CR2 while libraw can't run here.
  it("keeps libraw's verdict and reason for a compressed raw the fallback can't take", async () => {
    libraw.answer = { failure: "transient", reason: "no Worker support" };
    expect(await decodeRawToFloat(compressedRaw())).toEqual({
      failure: "transient",
      reason: "no Worker support",
    });

    libraw.answer = { failure: "unsupported", reason: "imageData returned undefined" };
    expect(await decodeRawToFloat(compressedRaw())).toEqual({
      failure: "unsupported",
      reason: "imageData returned undefined",
    });
  });

  it("calls it transient when the file can't be read right now", async () => {
    const file = notTiff();
    vi.spyOn(file, "arrayBuffer").mockRejectedValue(new DOMException("busy", "NotReadableError"));

    expect(await decodeRawToFloat(file)).toEqual({
      failure: "transient",
      reason: "couldn't read the file (NotReadableError: busy)",
    });
  });

  it("says which failure the in-house decoder stood in for, unless libraw can't read the file at all", async () => {
    const plain = new Blob([uncompressedRaw()]);
    const failed: DecodeFailure = { failure: "transient", outOfMemory: true, reason: "decode error: out of memory" };
    libraw.answer = failed;
    expect(await decodeRawToFloat(plain)).toMatchObject({ width: 4, height: 4, insteadOf: failed });

    libraw.answer = { failure: "unsupported", reason: "imageData returned undefined" };
    const image = await decodeRawToFloat(plain);
    expect(image).toMatchObject({ width: 4, height: 4 });
    expect(image).not.toHaveProperty("insteadOf");
  });

  it("leaves a file libraw can't read undecided when the fallback ran out of memory over it", async () => {
    const plain = new Blob([uncompressedRaw()]);
    vi.stubGlobal(
      "Float32Array",
      new Proxy(Float32Array, {
        construct: () => {
          throw new RangeError("Array buffer allocation failed");
        },
      }),
    );
    const result = await decodeRawToFloat(plain).finally(() => vi.unstubAllGlobals());

    expect(result).toMatchObject({ failure: "transient", outOfMemory: true });
  });

  it("adds why the fallback failed to libraw's reason for a TIFF stream it couldn't parse", async () => {
    // More SubIFDs than the reader follows in one IFD.
    const damaged = new Blob([
      buildTiff([
        {
          fields: [
            field(TIFF_TAG.PhotometricInterpretation, TYPE.SHORT, PHOTOMETRIC_CFA),
            field(TIFF_TAG.SubIFDs, TYPE.LONG, ...Array.from({ length: 1000 }, (_, i) => 8 + i * 2)),
          ],
        },
      ]),
    ]);

    const result = await decodeRawToFloat(damaged);

    expect(result).toMatchObject({
      failure: "unsupported",
      reason: expect.stringMatching(
        /^imageData returned undefined \(in-house decode: \w*Error: .+\)$/,
      ),
    });
  });
});
