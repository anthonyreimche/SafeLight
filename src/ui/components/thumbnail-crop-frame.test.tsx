// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Discussion #294: a whole-frame preview of a cropped photo (Preferences ▸
// Library ▸ Cropped photos) shows the crop bright and darkens what lies
// outside it, over the picture as it is fitted in the cell.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import type { CatalogPhoto } from "@/catalog/types";

vi.mock("@/state/thumbnail-loader", () => ({
  requestThumbnail: vi.fn(),
  cancelThumbnail: vi.fn(),
}));

import { framedPreviewEdit } from "@/state/framed-preview";
import { Thumbnail } from "./Thumbnail";

function photo(over: Partial<CatalogPhoto> = {}): CatalogPhoto {
  return {
    id: "p1",
    filename: "IMG_0001.NEF",
    relPath: "IMG_0001.NEF",
    folder: "",
    directoryHandle: null,
    fileHandle: null,
    thumbnailBlob: null,
    thumbnailUrl: "blob:preview",
    width: 6000,
    height: 4000,
    fileSize: 1024,
    mimeType: "image/x-nikon-nef",
    rating: 0,
    colorLabel: "none",
    flag: "none",
    rotation: 0,
    keywords: [],
    dateCreated: 0,
    dateImported: 0,
    exif: {},
    ...over,
  };
}

/** Show the cell's picture as loaded, at `w`×`h` pixels. */
function load(container: HTMLElement, w: number, h: number): void {
  const img = container.querySelector("img")!;
  Object.defineProperty(img, "naturalWidth", { value: w, configurable: true });
  Object.defineProperty(img, "naturalHeight", { value: h, configurable: true });
  fireEvent.load(img);
}

const cell = (p: CatalogPhoto) => (
  <Thumbnail photo={p} selected={false} active={false} size={120} onClick={() => {}} />
);

beforeEach(() => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("a whole-frame preview of a cropped photo", () => {
  it("darkens what lies outside the crop, fitted like the picture", () => {
    const crop = { x: 0.1, y: 0.2, width: 0.5, height: 0.6 };
    const { container } = render(cell(photo({ previewEdit: framedPreviewEdit("fp", crop) })));
    load(container, 300, 200);

    const frame = container.querySelector("svg[data-crop-frame]")!;
    expect(frame).toBeTruthy();
    expect(frame.getAttribute("viewBox")).toBe("0 0 300 200");
    expect(frame.getAttribute("preserveAspectRatio")).toBe("xMidYMid meet");
    const shade = frame.querySelector("path")!;
    expect(shade.getAttribute("fill-rule")).toBe("evenodd");
    expect(shade.getAttribute("d")).toContain("M30 40h150v120h-150Z");
  });

  it("is drawn only once the picture has loaded", () => {
    const crop = { x: 0.1, y: 0.2, width: 0.5, height: 0.6 };
    const { container } = render(cell(photo({ previewEdit: framedPreviewEdit("fp", crop) })));
    expect(container.querySelector("svg[data-crop-frame]")).toBeNull();
  });
});

it("marks nothing on a preview of the crop's result", () => {
  const { container } = render(cell(photo({ previewEdit: "fp" })));
  load(container, 300, 200);
  expect(container.querySelector("svg[data-crop-frame]")).toBeNull();
});
