// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What makes a full RAW decode usable and cacheable. Develop and the background
// pre-decode share this ruling, so a bad frame is never remembered by either.
// The image decoder and the WebGL readback are faked: the preview is a flat
// colour, which keeps the arithmetic checkable by hand.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { baselineRefit, baselineTone } from "@/rendering/baseline-tone";
import { toneHighlights } from "@/rendering/local-tone";
import { acceptDecode, compareBalance } from "./accept-decode";
import { samplePreview } from "./preview-sample";

const h = vi.hoisted(() => ({
  /** The 8-bit sRGB colour the faked preview sample reads back as. */
  previewRgb: [128, 128, 128] as [number, number, number],
  /** When set, the colour of each sample pixel by index instead. */
  previewPixel: null as ((i: number) => [number, number, number]) | null,
  /** Whether the image decoder can sample the preview. */
  samplable: true,
  /** Whether a WebGL2 context can be had for the readback. */
  webgl: true,
  /** Whether the readback itself throws, as a lost or failing GPU's does. */
  readThrows: false,
  /** Every sample request, as [resizeWidth, resizeHeight, resizeQuality]. */
  samples: [] as [number | undefined, number | undefined, string | undefined][],
  closedSamples: 0,
  lostContexts: 0,
}));

const preview = new Blob(["jpeg"], { type: "image/jpeg" });

function readback(): Record<string, unknown> {
  const noop = (): void => {};
  return {
    TEXTURE_2D: 1,
    TEXTURE_MIN_FILTER: 2,
    TEXTURE_MAG_FILTER: 3,
    NEAREST: 4,
    RGBA: 5,
    UNSIGNED_BYTE: 6,
    FRAMEBUFFER: 7,
    COLOR_ATTACHMENT0: 8,
    createTexture: () => ({}),
    createFramebuffer: () => ({}),
    bindTexture: noop,
    bindFramebuffer: noop,
    texParameteri: noop,
    texImage2D: noop,
    framebufferTexture2D: noop,
    deleteTexture: noop,
    deleteFramebuffer: noop,
    readPixels: (
      _x: number,
      _y: number,
      _w: number,
      _h: number,
      _format: number,
      _type: number,
      pixels: Uint8Array,
    ) => {
      if (h.readThrows) throw new Error("readPixels failed");
      for (let i = 0; i < pixels.length; i += 4) {
        pixels.set([...(h.previewPixel?.(i / 4) ?? h.previewRgb), 255], i);
      }
    },
    getExtension: () => ({
      loseContext: () => {
        h.lostContexts++;
      },
    }),
  };
}

class FakeCanvas {
  getContext(kind: string): Record<string, unknown> | null {
    return kind === "webgl2" && h.webgl ? readback() : null;
  }
}

beforeEach(() => {
  h.previewRgb = [128, 128, 128];
  h.previewPixel = null;
  h.samplable = true;
  h.webgl = true;
  h.readThrows = false;
  h.samples = [];
  h.closedSamples = 0;
  h.lostContexts = 0;
  vi.stubGlobal("OffscreenCanvas", FakeCanvas);
  vi.stubGlobal("createImageBitmap", async (_src: Blob, opts?: ImageBitmapOptions) => {
    h.samples.push([opts?.resizeWidth, opts?.resizeHeight, opts?.resizeQuality]);
    if (!h.samplable) throw new Error("no image decoder");
    return {
      width: 64,
      height: 64,
      close() {
        h.closedSamples++;
      },
    };
  });
  vi.spyOn(console, "info").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const toLinear = (v8: number): number => {
  const v = v8 / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
};

/** A flat 8x8 linear decode of one colour. */
function flatLinear(rgb: [number, number, number]): {
  data: Float32Array;
  width: number;
  height: number;
} {
  const data = new Float32Array(8 * 8 * 4);
  for (let i = 0; i < data.length; i += 4) data.set([...rgb, 1], i);
  return { data, width: 8, height: 8 };
}

/** A flat decode whose channels are the linear values of `rgb8` times `gain`. */
function flatDecode(
  rgb8: [number, number, number],
  gain: [number, number, number] = [1, 1, 1],
): { data: Float32Array; width: number; height: number } {
  return flatLinear([
    toLinear(rgb8[0]) * gain[0],
    toLinear(rgb8[1]) * gain[1],
    toLinear(rgb8[2]) * gain[2],
  ]);
}

describe("acceptDecode without an embedded preview", () => {
  it("trusts the decode and lets it be cached", async () => {
    expect(await acceptDecode({}, flatDecode([128, 128, 128]), null)).toEqual({
      use: true,
      cache: true,
    });
    expect(h.samples).toEqual([]);
  });

  it("uses a suspicious decode but never caches it", async () => {
    expect(
      await acceptDecode({ suspicious: true }, flatDecode([128, 128, 128]), null),
    ).toEqual({ use: true, cache: false });
  });
});

describe("acceptDecode against the embedded preview", () => {
  beforeEach(() => {
    h.previewRgb = [200, 120, 60];
  });

  it("uses and caches a decode whose colours follow the preview", async () => {
    const verdict = await acceptDecode({}, flatDecode([200, 120, 60]), preview);
    expect(verdict).toEqual({ use: true, cache: true });
  });

  it("allows a warm or cool shot that stays inside the 2x band", async () => {
    const verdict = await acceptDecode(
      {},
      flatDecode([200, 120, 60], [1.6, 1, 0.7]),
      preview,
    );
    expect(verdict).toEqual({ use: true, cache: true });
  });

  it("rejects a decode with a red/green balance 2x or more off the preview", async () => {
    const verdict = await acceptDecode(
      {},
      flatDecode([200, 120, 60], [2.5, 1, 1]),
      preview,
    );
    expect(verdict).toEqual({ use: false, cache: false });
  });

  it("rejects a decode with a blue/green balance 2x or more off the preview", async () => {
    const verdict = await acceptDecode(
      {},
      flatDecode([200, 120, 60], [1, 1, 0.4]),
      preview,
    );
    expect(verdict).toEqual({ use: false, cache: false });
  });

  it("rejects a wrong-colour decode whether or not it was flagged suspicious", async () => {
    const wrong = flatDecode([200, 120, 60], [3, 1, 1]);
    expect(await acceptDecode({ suspicious: true }, wrong, preview)).toEqual({
      use: false,
      cache: false,
    });
  });

  it("uses a suspicious decode with the right colours but does not cache it", async () => {
    const verdict = await acceptDecode(
      { suspicious: true },
      flatDecode([200, 120, 60]),
      preview,
    );
    expect(verdict).toEqual({ use: true, cache: false });
  });

  it("compares in linear light, not in the preview's 8-bit encoding", async () => {
    // Encoded 200 against 100 is 2x; in linear light it is about 4.5x.
    h.previewRgb = [200, 100, 100];

    expect(await acceptDecode({}, flatDecode([200, 100, 100]), preview)).toEqual({
      use: true,
      cache: true,
    });
    expect(await acceptDecode({}, flatLinear([200 / 255, 100 / 255, 100 / 255]), preview)).toEqual({
      use: false,
      cache: false,
    });
  });

  it("samples the preview at 64 px and frees the sample and its GL context", async () => {
    await acceptDecode({}, flatDecode([200, 120, 60]), preview);

    expect(h.samples).toEqual([[64, 64, "pixelated"]]);
    expect(h.closedSamples).toBe(1);
    expect(h.lostContexts).toBe(1);
  });

  // Reading the preview takes a JPEG decode: a caller that has the preview
  // before its RAW decode ends begins the sample then, and hands it over.
  it("rules on a sample begun earlier without reading the preview again", async () => {
    const begun = samplePreview(preview);
    expect(h.samples).toEqual([[64, 64, "pixelated"]]);

    const right = await acceptDecode({}, flatDecode([200, 120, 60]), preview, begun);
    const wrong = await acceptDecode({}, flatDecode([200, 120, 60], [3, 1, 1]), preview, begun);

    expect(right).toEqual({ use: true, cache: true });
    expect(wrong).toEqual({ use: false, cache: false });
    expect(h.samples).toHaveLength(1);
  });

  it("trusts the decode when the sample begun earlier couldn't be read", async () => {
    h.samplable = false;
    const begun = samplePreview(preview);

    const verdict = await acceptDecode({}, flatDecode([200, 120, 60], [3, 1, 1]), preview, begun);

    expect(verdict).toEqual({ use: true, cache: true });
    expect(h.samples).toHaveLength(1);
  });
});

describe("acceptDecode when the colour check can't run", () => {
  it("trusts the decode when the preview can't be decoded", async () => {
    h.samplable = false;
    const verdict = await acceptDecode({}, flatDecode([10, 200, 10]), preview);
    expect(verdict).toEqual({ use: true, cache: true });
  });

  it("trusts the decode when WebGL2 is unavailable for the readback", async () => {
    h.webgl = false;
    const verdict = await acceptDecode({}, flatDecode([10, 200, 10]), preview);
    expect(verdict).toEqual({ use: true, cache: true });
  });

  // Browsers cap live WebGL contexts, so a leaked one can evict a live canvas.
  it("trusts the decode and still frees the sample and its GL context when the readback throws", async () => {
    h.readThrows = true;
    const verdict = await acceptDecode({}, flatDecode([10, 200, 10]), preview);
    expect(verdict).toEqual({ use: true, cache: true });
    expect(h.lostContexts).toBe(1);
    expect(h.closedSamples).toBe(1);
  });

  it("still keeps a suspicious decode out of the cache", async () => {
    h.samplable = false;
    const verdict = await acceptDecode({ suspicious: true }, flatDecode([10, 200, 10]), preview);
    expect(verdict).toEqual({ use: true, cache: false });
  });

  // Some Mesa drivers read every pixel back as zero, which says nothing about
  // the decode; rejecting it would make the verdict depend on the machine.
  it("trusts the decode when the preview reads back black", async () => {
    h.previewRgb = [0, 0, 0];
    const verdict = await acceptDecode({}, flatDecode([10, 200, 10]), preview);
    expect(verdict).toEqual({ use: true, cache: true });
  });

  it("trusts the decode when one of the preview's channels reads back empty", async () => {
    h.previewRgb = [200, 120, 0];
    const verdict = await acceptDecode({}, flatDecode([200, 120, 40]), preview);
    expect(verdict).toEqual({ use: true, cache: true });
  });
});

describe("compareBalance", () => {
  const grey = { r: 0.5, g: 0.5, b: 0.5 };

  it("agrees when both images have the same channel balance", () => {
    expect(compareBalance(grey, grey)).toMatchObject({ rgFactor: 1, bgFactor: 1, ok: true });
  });

  it("ignores overall brightness; only the ratios to green count", () => {
    expect(compareBalance({ r: 0.1, g: 0.1, b: 0.1 }, { r: 0.8, g: 0.8, b: 0.8 }).ok).toBe(true);
  });

  it("accepts a factor just under 2 and rejects exactly 2", () => {
    expect(compareBalance({ r: 0.99, g: 0.5, b: 0.5 }, grey).ok).toBe(true);
    expect(compareBalance({ r: 1, g: 0.5, b: 0.5 }, grey)).toMatchObject({
      rgFactor: 2,
      ok: false,
    });
  });

  it("measures the gap the same way round", () => {
    expect(compareBalance({ r: 0.25, g: 0.5, b: 0.5 }, grey)).toMatchObject({
      rgFactor: 2,
      ok: false,
    });
    expect(compareBalance(grey, { r: 1, g: 0.5, b: 0.5 })).toMatchObject({
      rgFactor: 2,
      ok: false,
    });
  });

  it("rejects when only the blue balance is off", () => {
    expect(compareBalance({ r: 0.5, g: 0.5, b: 1.2 }, grey)).toMatchObject({
      rgFactor: 1,
      bgFactor: 2.4,
      ok: false,
    });
  });

  it("rejects a decode with no green at all", () => {
    expect(compareBalance({ r: 0.5, g: 0, b: 0.5 }, grey).ok).toBe(false);
  });

  it("finds nothing to compare against in an empty or unreadable preview", () => {
    expect(compareBalance(grey, { r: 0, g: 0, b: 0 }).ok).toBe(true);
    expect(compareBalance(grey, { r: 0.5, g: 0.5, b: 0 }).ok).toBe(true);
    expect(compareBalance(grey, { r: Number.NaN, g: 0.5, b: 0.5 }).ok).toBe(true);
    expect(compareBalance(grey, { r: Infinity, g: 0.5, b: 0.5 }).ok).toBe(true);
  });
});

// The preview is graded greys; the decode holds the scene levels the default
// render (camera-match.ts) would land 0.8 EV darker than the camera did.
describe("acceptDecode and the camera's exposure", () => {
  const level = (i: number): number => 20 + (i % 220);
  const rendered = (x: number): number => toneHighlights(2 ** 0.8 * baselineRefit(baselineTone(x)), 0, 0, false);
  const sceneFor = (y: number): number => {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (rendered(mid) < y) lo = mid;
      else hi = mid;
    }
    return lo;
  };
  function gradedDecode(gain: [number, number, number] = [1, 1, 1]) {
    const data = new Float32Array(64 * 64 * 4);
    for (let i = 0; i < 64 * 64; i++) {
      const x = sceneFor(toLinear(level(i)));
      data.set([x * gain[0], x * gain[1], x * gain[2], 1], i * 4);
    }
    return { data, width: 64, height: 64 };
  }

  beforeEach(() => {
    h.previewPixel = (i) => [level(i), level(i), level(i)];
  });

  it("reports how far the default render sits from the camera's preview", async () => {
    const verdict = await acceptDecode({}, gradedDecode(), preview);
    expect(verdict).toMatchObject({ use: true, cache: true });
    expect(Math.abs((verdict.match?.exposure ?? NaN) - 0.8)).toBeLessThan(0.05);
    expect(verdict.match?.shadows).toBe(0);
  });

  it("leaves it out for a decode it rejects", async () => {
    expect(await acceptDecode({}, gradedDecode([5, 1, 1]), preview)).toEqual({ use: false, cache: false });
  });
});

// A deep blue scene (a Nikon D7000 frame of blue stage light, _DSC3615.NEF):
// the decode keeps its colours outside sRGB, 35 % of its pixels with negative
// red, and the camera's JPEG maps them into its gamut, so their red/green
// ratios disagree 4x though the decode is right (darktable's render reads the
// same). A ratio with such a channel says nothing of the decode's balance.
describe("the colour check on a decode with colour outside sRGB", () => {
  const decode = { r: 0.0042, g: 0.04, b: 0.16 };
  const camera = { r: 0.017, g: 0.04, b: 0.155 };

  it("leaves out the ratio of a channel held outside sRGB and judges by the other", () => {
    expect(compareBalance(decode, camera).ok).toBe(false);
    expect(compareBalance(decode, camera, new Set(["r"])).ok).toBe(true);
    expect(compareBalance({ ...decode, b: 0.4 }, camera, new Set(["r"])).ok).toBe(false);
  });

  /** An 8x8 decode, a quarter of its pixels `outside` and the rest `inside`. */
  function mixed(inside: [number, number, number], outside: [number, number, number], share: number) {
    const data = new Float32Array(8 * 8 * 4);
    for (let p = 0; p < 64; p++) data.set([...(p < 64 * share ? outside : inside), 1], p * 4);
    return { data, width: 8, height: 8 };
  }

  it("takes a decode whose red is negative in a third of its pixels", async () => {
    h.previewRgb = [60, 70, 200];
    const deepBlue = mixed([0.02, 0.06, 0.6], [-0.02, 0.05, 0.6], 1 / 3);
    expect(await acceptDecode({}, deepBlue, preview)).toMatchObject({ use: true });
  });

  it("still rejects one whose red is negative in a few pixels only", async () => {
    h.previewRgb = [60, 70, 200];
    const deepBlue = mixed([0.005, 0.06, 0.6], [-0.05, 0.05, 0.6], 1 / 16);
    expect(await acceptDecode({}, deepBlue, preview)).toMatchObject({ use: false });
  });
});

// A camera set to black and white shows a grey preview of a RAW that keeps its
// colours: nothing to go by but how far from grey a picture ever is.
describe("the colour check against a preview in black and white", () => {
  const grey: [number, number, number] = [100, 100, 100];
  const wood: [number, number, number] = [1.5, 1, 0.37];

  it("takes a scene in warm light, and says that earlier versions didn't", async () => {
    h.previewRgb = grey;
    expect(await acceptDecode({}, flatDecode(grey, wood), preview)).toMatchObject({ use: true, cache: true, newly: true });
  });

  it("says nothing of it for a decode that was taken all along", async () => {
    h.previewRgb = grey;
    expect(await acceptDecode({}, flatDecode(grey, [1.5, 1, 0.8]), preview)).not.toHaveProperty("newly");
  });

  it("still turns down one no light would give", async () => {
    h.previewRgb = grey;
    for (const gain of [[4, 1, 1], [1, 1, 0.25], [1, 0.2, 1], [NaN, NaN, NaN]] as [number, number, number][]) {
      expect(await acceptDecode({}, flatDecode(grey, gain), preview)).toEqual({ use: false, cache: false });
    }
  });

  it("holds a decode to the preview's colours where a few pixels have some", async () => {
    h.previewPixel = (i) => (i === 0 ? [110, 100, 90] : grey);
    expect(await acceptDecode({}, flatDecode(grey, wood), preview)).toMatchObject({ use: false });
  });
});
