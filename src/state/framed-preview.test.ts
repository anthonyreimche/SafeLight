// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Discussion #294: under Preferences ▸ Library ▸ Cropped photos, a cropped
// photo's grid preview shows the crop's result, or the whole frame with the
// crop marked. A whole-frame preview carries the crop it marks in the name of
// the edit it shows (previewEdit), so it travels wherever that name does.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CatalogPhoto, CropRect } from "@/catalog/types";
import { normalizeParams } from "@/catalog/types";
import { editFingerprint } from "@/catalog/edit-fingerprint";
import { registerProcessingStage, unregisterExtension } from "@/extensions/registry";
import { essentialStages } from "@/rendering/webgl/essential-stages.fixtures";
import { useSettings } from "./settings-store";
import {
  frameCropFor,
  framedPreviewEdit,
  previewFrameCrop,
  previewIsWanted,
  wantedPreviewEdit,
} from "./framed-preview";

const CROP_STAGE = essentialStages().find((s) => s.id === "safelight.crop.geometry")!;
const CROP: CropRect = { x: 0.1, y: 0.2, width: 0.5, height: 0.6 };
const cropped = normalizeParams({ crop: CROP });
const uncropped = normalizeParams({ exposure: 1 });

const photo = (previewEdit?: string): CatalogPhoto =>
  ({ id: "p", previewEdit, keywords: [] }) as unknown as CatalogPhoto;

beforeEach(() => {
  registerProcessingStage("safelight.crop", CROP_STAGE);
  useSettings.setState({ thumbnailCrop: "result" });
});

afterEach(() => {
  unregisterExtension("safelight.crop");
  useSettings.setState({ thumbnailCrop: "result" });
});

describe("the crop a preview marks", () => {
  it("round-trips through the preview's edit name", () => {
    const name = framedPreviewEdit("abc123", CROP);
    expect(name.startsWith("abc123")).toBe(true);
    expect(previewFrameCrop(name)).toEqual(CROP);
  });

  it("is none for a preview of the crop's result, and for a preview built from the file", () => {
    expect(previewFrameCrop("abc123")).toBeNull();
    expect(previewFrameCrop(undefined)).toBeNull();
  });
});

describe("frameCropFor", () => {
  it("shows the crop's result by default", () => {
    expect(frameCropFor(cropped)).toBeNull();
  });

  it("marks the crop on the whole frame when the preference asks for it", () => {
    useSettings.setState({ thumbnailCrop: "frame" });
    expect(frameCropFor(cropped)).toEqual(CROP);
  });

  it("marks nothing on a photo that isn't cropped", () => {
    useSettings.setState({ thumbnailCrop: "frame" });
    expect(frameCropFor(uncropped)).toBeNull();
  });

  // Without Crop & Straighten no crop is drawn anywhere, so none is marked.
  it("marks nothing when no geometry stage is installed", () => {
    unregisterExtension("safelight.crop");
    useSettings.setState({ thumbnailCrop: "frame" });
    expect(frameCropFor(cropped)).toBeNull();
  });
});

describe("the preview the grid wants", () => {
  it("is named by the edit alone while it shows the crop's result", () => {
    expect(wantedPreviewEdit("p1", cropped, {})).toBe(editFingerprint(cropped, {}));
  });

  it("names the crop it marks on a whole frame", () => {
    useSettings.setState({ thumbnailCrop: "frame" });
    expect(previewFrameCrop(wantedPreviewEdit("p1", cropped, {}))).toEqual(CROP);
  });

  it("is had when the stored preview matches the edit and the preference", () => {
    const edit = { params: cropped, paramBag: {}, historyIndex: 1 };
    expect(previewIsWanted(photo(editFingerprint(cropped, {})), edit)).toBe(true);
    useSettings.setState({ thumbnailCrop: "frame" });
    expect(previewIsWanted(photo(editFingerprint(cropped, {})), edit)).toBe(false);
    expect(previewIsWanted(photo(wantedPreviewEdit("p1", cropped, {})), edit)).toBe(true);
  });

  it("takes a preview built from the file as the Original's", () => {
    useSettings.setState({ thumbnailCrop: "frame" });
    expect(previewIsWanted(photo(), { params: uncropped, paramBag: {}, historyIndex: 0 })).toBe(true);
    expect(previewIsWanted(photo(), { params: uncropped, paramBag: {}, historyIndex: 1 })).toBe(false);
  });
});
