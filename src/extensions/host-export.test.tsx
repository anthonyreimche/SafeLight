// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// api.export.renderPhotos as extensions get it. Its settings merge over the
// persisted defaults, except that a PNG is 8-bit unless the caller asks: the
// 16-bit path is slow and large, and the extensions that render PNGs decode
// them straight back to 8 bits. In the dom project because host.tsx's import
// graph reaches stores that expect a window.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeScopedAPI } from "./host";
import * as exportImage from "@/modules/export/export-image";
import type { ExportSettings } from "@/modules/export/export-image";
import * as headlessFrame from "@/state/headless-frame";
import * as photoAutoAdjust from "@/state/photo-auto-adjust";
import { DEFAULT_DEVELOP_PARAMS } from "@/catalog/types";
import { updateSettings } from "@/state/settings-store";

class SilentChannel {
  postMessage(): void {}
  addEventListener(): void {}
  removeEventListener(): void {}
}

let rendered: ExportSettings[];

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("BroadcastChannel", SilentChannel);
  rendered = [];
  vi.spyOn(exportImage, "renderPhotosToBlobs").mockImplementation(async (_photos, settings) => {
    rendered.push(settings);
    return [];
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function renderWith(settings?: Partial<ExportSettings>): Promise<ExportSettings> {
  await makeScopedAPI("ext.render").export.renderPhotos([], settings);
  // A render that never reached the spy proves nothing about what it was given.
  expect(rendered).toHaveLength(1);
  return rendered[0];
}

describe("api.export.renderPhotos and the PNG bit depth", () => {
  it("renders a PNG at 8 bits when the Preference says 16", async () => {
    updateSettings({ exportPngBitDepth: 16 });
    expect((await renderWith({ format: "image/png" })).pngBitDepth).toBe(8);
  });

  it("renders a PNG at 8 bits when the caller passes no settings and the Preference says 16", async () => {
    updateSettings({ exportFormat: "image/png", exportPngBitDepth: 16 });
    expect((await renderWith()).pngBitDepth).toBe(8);
  });

  it("renders a 16-bit PNG when the caller asks for one", async () => {
    updateSettings({ exportPngBitDepth: 8 });
    expect((await renderWith({ format: "image/png", pngBitDepth: 16 })).pngBitDepth).toBe(16);
  });

  it("lets the caller say 8 explicitly", async () => {
    updateSettings({ exportPngBitDepth: 16 });
    expect((await renderWith({ format: "image/png", pngBitDepth: 8 })).pngBitDepth).toBe(8);
  });

  it("still takes the other settings from the Preferences, a TIFF's depth among them", async () => {
    updateSettings({ exportPngBitDepth: 16, exportTiffBitDepth: 16, exportQuality: 72 });
    const settings = await renderWith({ format: "image/tiff" });
    expect(settings).toMatchObject({ tiffBitDepth: 16, quality: 0.72, pngBitDepth: 8 });
  });

  it("leaves getDefaultSettings on the Preference, for a caller that reads it", () => {
    updateSettings({ exportPngBitDepth: 16 });
    expect(makeScopedAPI("ext.render").export.getDefaultSettings().pngBitDepth).toBe(16);
  });
});

// A render an extension begins while it works on that photo for core (its
// stage's computeUniforms, its export processor) must not call it again, and
// only its api can say the render is its own (photo-work.ts).
describe("a render an extension begins", () => {
  const PARAMS = DEFAULT_DEVELOP_PARAMS;
  const mine = expect.objectContaining({ startedBy: "ext.render" });

  it("names the extension on every way to render a photo", async () => {
    const batch = vi.mocked(exportImage.renderPhotosToBlobs);
    const exported = vi
      .spyOn(exportImage, "exportPhotos")
      .mockResolvedValue([]);
    const frame = vi.spyOn(headlessFrame, "renderPhotoFrame").mockResolvedValue(null);
    const floats = vi.spyOn(headlessFrame, "renderPhotoFloatFrame").mockResolvedValue(null);
    const auto = vi.spyOn(photoAutoAdjust, "autoAdjustPhoto").mockResolvedValue(null);
    const api = makeScopedAPI("ext.render");
    const settings = api.export.getDefaultSettings();

    await api.export.renderPhotos([], undefined, undefined, { processors: false });
    await api.export.exportPhotos([], settings);
    await api.export.exportPhotos([], [{ settings }]);
    await api.develop.renderPhotoFrame("p", PARAMS, { k: 1 }, { lossless: true });
    await api.develop.renderPhotoFloatFrame("p", PARAMS, { point: "mask" });
    await api.develop.autoAdjust.forPhoto("p", { tone: true });

    expect(batch.mock.calls[0][3]).toEqual({ processors: false, startedBy: "ext.render" });
    expect(exported.mock.calls[0].at(4)).toEqual(mine);
    expect(exported.mock.calls[1].at(3)).toEqual(mine);
    expect(frame).toHaveBeenCalledWith("p", PARAMS, { k: 1 }, { lossless: true, startedBy: "ext.render" });
    expect(floats).toHaveBeenCalledWith("p", PARAMS, { point: "mask", startedBy: "ext.render" });
    expect(auto).toHaveBeenCalledWith("p", { tone: true, startedBy: "ext.render" });
  });
});
