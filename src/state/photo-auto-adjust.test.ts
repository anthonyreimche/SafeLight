// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Auto Tone and Auto White Balance for any catalogue photo, off-screen: core's
// own steps, each measured on a headless frame of the values the last one set,
// handed back for the caller to apply. The renderer and the histogram are
// faked; each fake frame carries the params it was drawn with.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { normalizeParams, type DevelopParams } from "@/catalog/types";
import { photo as fixture } from "@/catalog/stored-edit.fixtures";
import type { HistogramData } from "@/rendering/histogram";
import { autoToneStep, autoWhiteBalanceStep } from "@/rendering/auto-adjust";
import { useCatalogStore } from "./catalog-store";
import { useDevelopStore } from "./develop-store";

interface FakeFrame {
  params: DevelopParams;
  close: () => void;
}

const h = vi.hoisted(() => ({
  renders: [] as { photoId: string; params: DevelopParams; paramBag: Record<string, unknown> | undefined }[],
  closed: 0,
  fails: false,
  histogram: null as unknown as (params: DevelopParams) => HistogramData,
  saved: null as unknown as { params: DevelopParams; paramBag: Record<string, unknown> },
  loads: [] as { photoId: string; asShot: number | undefined }[],
}));

vi.mock("./headless-frame", () => ({
  renderPhotoFrame: async (photoId: string, params: DevelopParams, paramBag?: Record<string, unknown>) => {
    h.renders.push({ photoId, params, paramBag });
    if (h.fails) return null;
    return { params, close: () => void h.closed++ };
  },
}));

vi.mock("@/rendering/histogram", () => ({
  computeHistogram: (frame: FakeFrame) => h.histogram(frame.params),
}));

vi.mock("@/catalog/edit-params", () => ({
  loadSavedEdit: async (photoId: string, asShot?: number) => {
    h.loads.push({ photoId, asShot });
    return h.saved;
  },
}));

// Reading a RAW's pending metadata needs libraw; here it finds 7150 K for every
// pending photo it is asked about.
vi.mock("@/modules/library/import-passes", () => ({
  settlePendingMetadata: async (ids: string[]) => {
    const { useCatalogStore: store } = await import("@/state/catalog-store");
    store.setState((s) => ({
      photos: s.photos.map((p) =>
        ids.includes(p.id) && p.metadataPending ? { ...p, metadataPending: undefined, exif: { ...p.exif, colorTemperature: 7150 } } : p,
      ),
    }));
  },
}));

const { autoAdjustPhoto } = await import("./photo-auto-adjust");

/** A frame whose every pixel is one colour (0 to 255 a channel). */
function flat(r: number, g: number, b: number): HistogramData {
  const bins = (at: number) => {
    const out = new Uint32Array(256);
    out[Math.max(0, Math.min(255, Math.round(at)))] = 1000;
    return out;
  };
  return { r: bins(r), g: bins(g), b: bins(b), luma: bins(0.2126 * r + 0.7152 * g + 0.0722 * b) };
}

/** A grey whose level follows exposure, as a render would. */
const exposed = (p: DevelopParams) => {
  const level = 60 * Math.pow(2, p.exposure / 2.2);
  return flat(level, level, level);
};

const warm = () => flat(150, 120, 90);

beforeEach(() => {
  h.renders = [];
  h.closed = 0;
  h.fails = false;
  h.loads = [];
  h.histogram = exposed;
  h.saved = { params: normalizeParams({ exposure: 0, temperature: 5000 }), paramBag: { "acme.look.on": 1 } };
  useCatalogStore.setState({ photos: [{ ...fixture("p1"), exif: { colorTemperature: 5000 } }] });
  useDevelopStore.setState({ photoId: null });
});

afterEach(() => {
  useCatalogStore.setState({ photos: [] });
  useDevelopStore.setState({ photoId: null });
});

describe("autoAdjustPhoto", () => {
  it("starts from the white balance a RAW's import left for later", async () => {
    useCatalogStore.setState({ photos: [{ ...fixture("p1"), metadataPending: true, exif: {} }] });
    await autoAdjustPhoto("p1", { tone: true });
    expect(h.loads).toEqual([{ photoId: "p1", asShot: 7150 }]);
  });

  it("settles Auto Tone from the photo's saved edit, measuring each step's own frame", async () => {
    const out = await autoAdjustPhoto("p1", { tone: true });
    expect(h.loads).toEqual([{ photoId: "p1", asShot: 5000 }]);
    expect(h.renders[0]).toMatchObject({ photoId: "p1", params: h.saved.params, paramBag: h.saved.paramBag });
    const first = autoToneStep(exposed(h.saved.params), h.saved.params);
    expect(h.renders[1].params.exposure).toBe(first.exposure);
    expect(h.renders[1].params.whites).toBe(first.whites);
    expect(Object.keys(out ?? {}).sort()).toEqual(["blacks", "contrast", "exposure", "highlights", "shadows", "whites"]);
    expect(out?.exposure).toBeGreaterThan(1.9);
    expect(h.closed).toBe(h.renders.length);
  });

  it("settles white balance against the photo's as-shot temperature, handing back Temp and Tint only", async () => {
    h.histogram = warm;
    const out = await autoAdjustPhoto("p1", { whiteBalance: true });
    const first = autoWhiteBalanceStep(warm(), h.saved.params, 5000);
    expect(h.renders[1].params.temperature).toBe(first.temperature);
    expect(h.renders[1].params.tint).toBe(first.tint);
    expect(Object.keys(out ?? {}).sort()).toEqual(["temperature", "tint"]);
    expect(out?.temperature).toBeLessThan(5000);
  });

  it("stops at once on a frame that is already neutral", async () => {
    h.histogram = () => flat(118, 118, 118);
    const out = await autoAdjustPhoto("p1", { whiteBalance: true });
    expect(h.renders).toHaveLength(1);
    expect(out).toEqual({ temperature: 5000, tint: h.saved.params.tint });
  });

  it("runs both on one frame each pass", async () => {
    h.histogram = (p) => {
      const level = 60 * Math.pow(2, p.exposure / 2.2);
      return flat(level * 1.2, level, level * 0.8);
    };
    const out = await autoAdjustPhoto("p1", { tone: true, whiteBalance: true });
    expect(Object.keys(out ?? {}).sort()).toEqual(
      ["blacks", "contrast", "exposure", "highlights", "shadows", "temperature", "tint", "whites"],
    );
    expect(h.renders.length).toBeLessThanOrEqual(10);
  });

  it("starts from the open photo's live values, not its saved edit", async () => {
    const live = normalizeParams({ exposure: 1, temperature: 5000 });
    useDevelopStore.setState({ photoId: "p1", params: live, paramBag: { "acme.live": 2 } });
    await autoAdjustPhoto("p1", { tone: true });
    expect(h.loads).toEqual([]);
    expect(h.renders[0]).toMatchObject({ params: live, paramBag: { "acme.live": 2 } });
  });

  it("starts from the values given", async () => {
    const given = normalizeParams({ exposure: -1 });
    await autoAdjustPhoto("p1", { tone: true, params: given, paramBag: {} });
    expect(h.loads).toEqual([]);
    expect(h.renders[0]).toMatchObject({ params: given, paramBag: {} });
  });

  it("is null when a frame can't be rendered, so nothing unmeasured is handed back", async () => {
    h.fails = true;
    expect(await autoAdjustPhoto("p1", { tone: true })).toBeNull();
  });

  it("is null for a photo the catalogue doesn't hold", async () => {
    expect(await autoAdjustPhoto("missing", { tone: true })).toBeNull();
    expect(await autoAdjustPhoto("missing", {})).toBeNull();
    expect(h.renders).toEqual([]);
  });

  it("renders nothing when asked for nothing", async () => {
    expect(await autoAdjustPhoto("p1", {})).toEqual({});
    expect(h.renders).toEqual([]);
  });
});
