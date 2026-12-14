// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A full-size X-Trans decode runs in bands across several LibRaw instances
// (xtrans-bands.ts); everything else, and any band decode that fails, takes
// the one pooled instance as before. The pool, the band decode and the frame
// worker are faked.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  frame: { width: 60, height: 40 },
  /** What the band decode answers; null falls back to the pooled instance. */
  banded: null as null | { pixels: Uint16Array; width: number; height: number; stride: number; bands: number },
  bandCalls: [] as { sensor: { width: number; height: number }; count: number; settings: Record<string, unknown> }[],
  /** Holds the band decode until released, for overlap tests. */
  hold: null as Promise<void> | null,
  pooledImageData: 0,
  /** The heap each release of the pooled instance reported. */
  peaks: [] as (number | undefined)[],
  turns: [] as number[],
  orientation: undefined as number | undefined,
}));

vi.mock("./decode-pool", () => {
  const instance = {
    async open() {},
    async metadata() {
      return { ...h.frame, color_data: { cam_mul: [1, 1, 1, 1] } };
    },
    async imageData() {
      h.pooledImageData++;
      return { data: new Uint16Array(h.frame.width * h.frame.height * 3).fill(12000), ...h.frame };
    },
  };
  return {
    acquireInstance: async () => instance,
    newInstance: async () => null,
    decodePoolFailure: () => undefined,
    releaseInstance: (_inst: unknown, peak?: number) => h.peaks.push(peak),
    discardInstance: () => {},
  };
});

vi.mock("./xtrans-bands", async (importOriginal) => {
  const real = await importOriginal<typeof import("./xtrans-bands")>();
  return {
    ...real,
    decodeInBands: async (_buffer: ArrayBuffer, settings: Record<string, unknown>, sensor: { width: number; height: number }, count: number) => {
      h.bandCalls.push({ sensor, count, settings });
      if (h.hold) await h.hold;
      return h.banded;
    },
  };
});

vi.mock("@/catalog/exif", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/catalog/exif")>();
  return { ...real, parseExif: async () => (h.orientation === undefined ? {} : { orientation: h.orientation }) };
});

vi.mock("./frame-bridge", async (importOriginal) => {
  const real = await importOriginal<typeof import("./frame-bridge")>();
  return {
    ...real,
    finishFrame: async (job: { width: number; height: number; turn: number }) => {
      h.turns.push(job.turn);
      const quarter = job.turn % 180 !== 0;
      const width = quarter ? job.height : job.width;
      const height = quarter ? job.width : job.height;
      return { data: new Float32Array(width * height * 4), width, height };
    },
  };
});

import { decodeRawFloatViaLibRaw } from "./libraw-wasm-adapter";

const MIB = 1024 * 1024;

function raf(model: string): ArrayBuffer {
  const buffer = new ArrayBuffer(2 * MIB);
  const bytes = new Uint8Array(buffer);
  bytes.set(new TextEncoder().encode("FUJIFILMCCD-RAW 0201FF383501"));
  bytes.set(new TextEncoder().encode(model), 0x1c);
  return buffer;
}

const sensorFrame = (width: number, height: number) => ({
  pixels: new Uint16Array(width * height * 3),
  width,
  height,
  stride: 3,
  bands: 4,
});

beforeEach(() => {
  h.frame = { width: 60, height: 40 };
  h.banded = sensorFrame(60, 40);
  h.bandCalls = [];
  h.hold = null;
  h.pooledImageData = 0;
  h.peaks = [];
  h.turns = [];
  h.orientation = undefined;
  vi.stubGlobal("Worker", class {});
  vi.stubGlobal("navigator", { hardwareConcurrency: 16 });
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("decodeRawFloatViaLibRaw, an X-Trans RAW in bands", () => {
  it("decodes a full-size X-Trans frame in bands, not on the pooled instance", async () => {
    const out = await decodeRawFloatViaLibRaw(raf("X-T5"));

    expect(h.bandCalls).toHaveLength(1);
    expect(h.bandCalls[0].count).toBe(8);
    expect(h.bandCalls[0].sensor).toEqual({ width: 60, height: 40 });
    expect(h.bandCalls[0].settings).toMatchObject({ userQual: 3, outputColor: 6, highlight: 2 });
    expect(h.pooledImageData).toBe(0);
    expect(out).toMatchObject({ width: 60, height: 40 });
  });

  it("hands the pooled instance back as having read only the header", async () => {
    h.frame = { width: 7728, height: 5152 };
    h.banded = sensorFrame(7728, 5152);

    await decodeRawFloatViaLibRaw(raf("X-T5"));

    expect(h.pooledImageData).toBe(0);
    expect(h.peaks).toEqual([2 * 1024 * 1024]);
  });

  it("turns the sensor-oriented bands upright by the file's orientation", async () => {
    h.orientation = 6;
    h.frame = { width: 40, height: 60 };
    h.banded = sensorFrame(60, 40);

    const out = await decodeRawFloatViaLibRaw(raf("X-T5"), { turn: 90 });

    expect(h.bandCalls[0].sensor).toEqual({ width: 60, height: 40 });
    expect(h.turns).toEqual([180]);
    // Only the turn asked for counts as baked: the orientation is the decoder's own.
    expect(out).toMatchObject({ turned: 90 });
  });

  it("falls back to the pooled instance when the bands fail", async () => {
    h.banded = null;

    const out = await decodeRawFloatViaLibRaw(raf("X-T5"));

    expect(h.bandCalls).toHaveLength(1);
    expect(h.pooledImageData).toBe(1);
    expect(out).toMatchObject({ width: 60, height: 40 });
  });

  it("falls back when the bands come out another size than the frame", async () => {
    h.banded = sensorFrame(58, 40);

    await decodeRawFloatViaLibRaw(raf("X-T5"));

    expect(h.pooledImageData).toBe(1);
  });

  it("leaves a mirrored orientation to the pooled instance", async () => {
    h.orientation = 5;

    await decodeRawFloatViaLibRaw(raf("X-T5"));

    expect(h.bandCalls).toHaveLength(0);
    expect(h.pooledImageData).toBe(1);
  });

  it("leaves Bayer Fujifilm bodies to the pooled instance", async () => {
    await decodeRawFloatViaLibRaw(raf("GFX100S"));

    expect(h.bandCalls).toHaveLength(0);
    expect(h.pooledImageData).toBe(1);
  });

  it("leaves half-size and background decodes to the pooled instance", async () => {
    h.frame = { width: 6240, height: 4160 };
    await decodeRawFloatViaLibRaw(raf("X-T5"), { targetEdge: 3000 });
    await decodeRawFloatViaLibRaw(raf("X-T5"), { background: true });

    expect(h.bandCalls).toHaveLength(0);
  });

  it("bands nothing on a machine with fewer than four cores", async () => {
    vi.stubGlobal("navigator", { hardwareConcurrency: 2 });

    await decodeRawFloatViaLibRaw(raf("X-T5"));

    expect(h.bandCalls).toHaveLength(0);
  });

  it("runs one band decode at a time; another X-Trans decode meanwhile takes its pooled instance", async () => {
    let release = () => {};
    h.hold = new Promise<void>((resolve) => (release = resolve));

    const first = decodeRawFloatViaLibRaw(raf("X-T5"));
    await vi.waitFor(() => expect(h.bandCalls).toHaveLength(1));
    await decodeRawFloatViaLibRaw(raf("X-T5"));
    release();
    await first;

    expect(h.bandCalls).toHaveLength(1);
    expect(h.pooledImageData).toBe(1);
  });
});
