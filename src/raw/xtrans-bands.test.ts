// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// An X-Trans decode split into bands of rows, one LibRaw instance each, so the
// three-pass interpolation runs on several cores. LibRaw is faked here: each
// instance answers the rows its cropbox asks for from a made-up sensor frame.
// The real LibRaw is compared with a whole-frame decode in
// xtrans-bands.webgl.test.ts.

import { describe, expect, it } from "vitest";
import {
  BAND_HALO,
  adjustedMaximum,
  bandCount,
  decodeInBands,
  isXTransRaf,
  planBands,
  type BandInstance,
} from "./xtrans-bands";

describe("planBands", () => {
  it("keeps every row exactly once, in order", () => {
    const bands = planBands(4170, 8);
    expect(bands).toHaveLength(8);
    expect(bands[0].keepStart).toBe(0);
    expect(bands[bands.length - 1].keepEnd).toBe(4170);
    for (let i = 1; i < bands.length; i++) expect(bands[i].keepStart).toBe(bands[i - 1].keepEnd);
  });

  it("reads a halo past each kept edge, inside the frame", () => {
    for (const b of planBands(4170, 8)) {
      expect(b.cropTop).toBeLessThanOrEqual(Math.max(0, b.keepStart - BAND_HALO));
      expect(b.cropBottom).toBeGreaterThanOrEqual(Math.min(4170, b.keepEnd + BAND_HALO));
      expect(b.cropTop).toBeGreaterThanOrEqual(0);
      expect(b.cropBottom).toBeLessThanOrEqual(4170);
    }
  });

  it("starts each crop on the 6-row X-Trans pattern", () => {
    for (const b of planBands(4170, 8)) expect(b.cropTop % 6).toBe(0);
  });

  it("makes fewer bands than asked when the rows run short", () => {
    expect(planBands(600, 8).length).toBeLessThan(8);
    expect(planBands(200, 8)).toHaveLength(1);
  });
});

describe("bandCount", () => {
  it("bands nothing on fewer than four cores", () => {
    expect(bandCount(undefined)).toBe(1);
    expect(bandCount(2)).toBe(1);
    expect(bandCount(3)).toBe(1);
  });

  it("leaves two cores free, up to eight bands", () => {
    expect(bandCount(4)).toBe(2);
    expect(bandCount(8)).toBe(6);
    expect(bandCount(32)).toBe(8);
  });
});

describe("adjustedMaximum, LibRaw's adjust_maximum at its default 0.75", () => {
  it("keeps the white level when the brightest sample is under three quarters of it", () => {
    expect(adjustedMaximum(15361, 6215)).toBe(15361);
  });

  it("lowers the white level to the brightest sample above three quarters of it", () => {
    expect(adjustedMaximum(15361, 15000)).toBe(15000);
  });

  it("keeps it when the brightest sample reaches it, or there is none", () => {
    expect(adjustedMaximum(15361, 15361)).toBe(15361);
    expect(adjustedMaximum(15361, 0)).toBe(15361);
  });
});

function rafHeader(model: string): ArrayBuffer {
  const buffer = new ArrayBuffer(4096);
  const bytes = new Uint8Array(buffer);
  bytes.set(new TextEncoder().encode("FUJIFILMCCD-RAW 0201FF383501"));
  bytes.set(new TextEncoder().encode(model), 0x1c);
  return buffer;
}

describe("isXTransRaf", () => {
  it("knows X-Trans bodies by the model the RAF header names", () => {
    for (const model of ["X-T5", "X-H2S", "X-E4", "X100V", "X-Pro3", "X-S20", "X-T30 II"]) {
      expect(isXTransRaf(rafHeader(model)), model).toBe(true);
    }
  });

  it("leaves Bayer Fujifilm bodies, SuperCCD compacts and other files alone", () => {
    for (const model of ["GFX100S", "X-A5", "X-T100", "X-T200", "X100", "FinePix S5Pro"]) {
      expect(isXTransRaf(rafHeader(model)), model).toBe(false);
    }
    expect(isXTransRaf(new ArrayBuffer(4096))).toBe(false);
  });
});

// A sensor frame where each sample says where it is, so a misplaced row shows.
const sample = (row: number, col: number, c: number): number => (row * 7 + col * 3 + c * 11) % 65536;

interface FakeLog {
  opens: Record<string, unknown>[];
  terminated: number;
}

/** LibRaw instances answering crops of a `width` x `height` frame, three
 *  samples a pixel, each band's brightest sample `dataMaximum(cropTop)`. */
function fakeLibRaw(width: number, height: number, log: FakeLog, opts: { failCropTop?: number; dataMaximum?: (top: number) => number } = {}) {
  return async (): Promise<BandInstance> => {
    let crop: [number, number, number, number] = [0, 0, width, height];
    let settings: Record<string, unknown> = {};
    return {
      async open(_bytes: Uint8Array, s?: Record<string, unknown>) {
        settings = s ?? {};
        log.opens.push(settings);
        if (Array.isArray(settings.cropbox)) crop = settings.cropbox as [number, number, number, number];
      },
      async imageData() {
        const [left, top, w, h] = crop;
        if (top === opts.failCropTop) return undefined;
        const data = new Uint16Array(w * h * 3);
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++)
            for (let c = 0; c < 3; c++) data[(y * w + x) * 3 + c] = sample(top + y, left + x, c);
        return { data, width: w, height: h };
      },
      async metadata() {
        const sat = typeof settings.userSat === "number" ? settings.userSat : 15361;
        return { color_data: { maximum: sat, data_maximum: opts.dataMaximum?.(crop[1]) ?? 6000 } };
      },
      worker: { terminate: () => log.terminated++ },
    };
  };
}

const SETTINGS = { outputBps: 16, userQual: 3 };

describe("decodeInBands", () => {
  it("stitches the bands into the whole frame", async () => {
    const log: FakeLog = { opens: [], terminated: 0 };
    const width = 30;
    const height = 1200;
    const out = await decodeInBands(new ArrayBuffer(64), SETTINGS, { width, height }, 4, fakeLibRaw(width, height, log), 60_000);
    expect(out).not.toBeNull();
    expect(out).toMatchObject({ width, height, stride: 3, bands: 4 });
    let wrong = 0;
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++)
        for (let c = 0; c < 3; c++) if (out!.pixels[(y * width + x) * 3 + c] !== sample(y, x, c)) wrong++;
    expect(wrong).toBe(0);
  });

  it("asks each band for its crop as the sensor lies, its white level pinned", async () => {
    const log: FakeLog = { opens: [], terminated: 0 };
    await decodeInBands(new ArrayBuffer(64), SETTINGS, { width: 30, height: 1200 }, 4, fakeLibRaw(30, 1200, log), 60_000);
    expect(log.opens).toHaveLength(4);
    for (const s of log.opens) {
      expect(s).toMatchObject({ ...SETTINGS, userFlip: 0, adjustMaximumThr: 0 });
      expect(s.userSat).toBeUndefined();
      const [left, top, w] = s.cropbox as number[];
      expect([left, w]).toEqual([0, 30]);
      expect(top % 6).toBe(0);
    }
  });

  it("decodes again at the white level LibRaw would have taken from the whole frame", async () => {
    const log: FakeLog = { opens: [], terminated: 0 };
    // The brightest sample sits in the band that starts lowest: 15000 of 15361.
    const dataMaximum = (top: number) => (top > 600 ? 15000 : 9000);
    const out = await decodeInBands(new ArrayBuffer(64), SETTINGS, { width: 30, height: 1200 }, 4, fakeLibRaw(30, 1200, log, { dataMaximum }), 60_000);
    expect(out).not.toBeNull();
    expect(log.opens).toHaveLength(8);
    for (const s of log.opens.slice(4)) expect(s).toMatchObject({ adjustMaximumThr: 0, userSat: 15000 });
  });

  it("gives up, ending every instance, when a band answers no image", async () => {
    const log: FakeLog = { opens: [], terminated: 0 };
    const out = await decodeInBands(new ArrayBuffer(64), SETTINGS, { width: 30, height: 1200 }, 4, fakeLibRaw(30, 1200, log, { failCropTop: 0 }), 60_000);
    expect(out).toBeNull();
    expect(log.terminated).toBe(4);
  });

  it("ends every instance once it has the frame", async () => {
    const log: FakeLog = { opens: [], terminated: 0 };
    await decodeInBands(new ArrayBuffer(64), SETTINGS, { width: 30, height: 1200 }, 4, fakeLibRaw(30, 1200, log), 60_000);
    expect(log.terminated).toBe(4);
  });

  it("gives up when no instance can be made", async () => {
    const out = await decodeInBands(new ArrayBuffer(64), SETTINGS, { width: 30, height: 1200 }, 4, async () => null, 60_000);
    expect(out).toBeNull();
  });
});
