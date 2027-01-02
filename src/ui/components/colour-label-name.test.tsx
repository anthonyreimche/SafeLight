// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A photo's colour label says its name as well as showing its colour, in the
// grid and in the list: a screen reader hears it with the photo, and a tooltip
// shows it. Red and green look the same to about one man in twelve, so
// Preferences ▸ Accessibility ▸ Colour label names writes it on the photo too.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import type { CatalogPhoto, ColorLabel } from "@/catalog/types";

vi.mock("@/state/thumbnail-loader", () => ({
  requestThumbnail: vi.fn(),
  cancelThumbnail: vi.fn(),
}));

import { setCatalogStorage } from "@/catalog/storage";
import { installMemoryStorage } from "@/catalog/stored-edit.fixtures";
import { labelNames } from "@/extensions/ui-kit";
import { LANGUAGES } from "@/i18n";
import { CATALOGUES } from "@/i18n/catalogue";
import { LibraryListRow } from "@/modules/library/LibraryListRow";
import { activateAccessibility, deactivateAccessibility } from "@/state/accessibility";
import { DEFAULT_SETTINGS, updateSettings } from "@/state/settings-store";
import { Thumbnail } from "./Thumbnail";
import { BadgeMeasureProvider, type BadgeMeasure } from "./ThumbnailBadge";

const photo = (colorLabel: ColorLabel): CatalogPhoto => ({
  id: "p1",
  filename: "IMG_0001.NEF",
  relPath: "IMG_0001.NEF",
  folder: "",
  directoryHandle: null,
  fileHandle: null,
  thumbnailBlob: null,
  thumbnailUrl: "blob:p1",
  width: 6000,
  height: 4000,
  fileSize: 1024,
  mimeType: "image/x-nikon-nef",
  rating: 0,
  colorLabel,
  flag: "none",
  rotation: 0,
  keywords: [],
  dateCreated: 0,
  dateImported: 0,
  exif: {},
});

const views = {
  grid: (label: ColorLabel) => (
    <Thumbnail photo={photo(label)} selected={false} active={false} size={160} onClick={() => {}} onRatingChange={() => {}} />
  ),
  list: (label: ColorLabel) => (
    <LibraryListRow photo={photo(label)} selected={false} active={false} onClick={() => {}} onDoubleClick={() => {}} />
  ),
};

const LABELS = ["red", "yellow", "green", "blue", "purple"] as const;

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  activateAccessibility();
  updateSettings({ language: "en", showLabelNames: DEFAULT_SETTINGS.showLabelNames });
});

afterEach(() => {
  cleanup();
  deactivateAccessibility();
  vi.unstubAllGlobals();
  setCatalogStorage(null);
  updateSettings({ language: DEFAULT_SETTINGS.language, showLabelNames: DEFAULT_SETTINGS.showLabelNames });
});

describe.each(["grid", "list"] as const)("a labelled photo in the %s", (view) => {
  it.each(LABELS)("is heard with its %s label, after its file name", (label) => {
    render(views[view](label));
    expect(screen.getByRole("option", { name: new RegExp(`^IMG_0001\\.NEF.*${labelNames[label]} label`) })).toBeTruthy();
  });

  it("names the label in a tooltip", () => {
    render(views[view]("green"));
    expect(screen.getByTitle("Green label")).toBeTruthy();
  });

  it("names it in the app's language", () => {
    updateSettings({ language: "fr" });
    render(views[view]("red"));
    expect(screen.getByRole("option", { name: /Étiquette : Rouge/ })).toBeTruthy();
    expect(screen.getByTitle("Étiquette : Rouge")).toBeTruthy();
  });

  it("draws a photo whose stored label it doesn't know, as one with none", () => {
    render(views[view]("orange" as ColorLabel));
    expect(screen.getByRole("option", { name: /IMG_0001/ })).toBeTruthy();
    expect(screen.queryByTitle(/label/i)).toBeNull();
  });

  it("says nothing about a label when there is none", () => {
    render(views[view]("none"));
    expect(screen.queryByRole("option", { name: /label/i })).toBeNull();
    expect(screen.queryByTitle(/label/i)).toBeNull();
  });
});

describe.each(["grid", "list"] as const)("Colour label names, in the %s", (view) => {
  it("is off by default", () => {
    render(views[view]("green"));
    expect(DEFAULT_SETTINGS.showLabelNames).toBe(false);
    expect(screen.queryByText("Green")).toBeNull();
  });

  it("writes the name on a labelled photo as soon as it is on", () => {
    render(views[view]("green"));
    act(() => updateSettings({ showLabelNames: true }));
    expect(screen.getByText("Green")).toBeTruthy();
    act(() => updateSettings({ showLabelNames: false }));
    expect(screen.queryByText("Green")).toBeNull();
  });

  it("goes while the Accessibility extension, which has its switch, is off", () => {
    updateSettings({ showLabelNames: true });
    render(views[view]("green"));
    expect(screen.getByText("Green")).toBeTruthy();
    act(() => deactivateAccessibility());
    expect(screen.queryByText("Green")).toBeNull();
    expect(screen.getByRole("option", { name: /Green label/ })).toBeTruthy();
  });

  it("is still heard once, with its tooltip", () => {
    updateSettings({ showLabelNames: true });
    render(views[view]("green"));
    expect(screen.getByRole("option", { name: /^(?!.*Green.*Green).*Green label/ })).toBeTruthy();
    expect(screen.getByText("Green").title).toBe("Green label");
  });

  it("writes it in the app's language", () => {
    updateSettings({ showLabelNames: true, language: "zh-Hant" });
    render(views[view]("purple"));
    expect(screen.getByText("紫色")).toBeTruthy();
  });

  it("writes nothing on a photo with no label", () => {
    updateSettings({ showLabelNames: true });
    render(views[view]("none"));
    for (const name of Object.values(labelNames)) expect(screen.queryByText(name)).toBeNull();
  });
});

describe("a label's name in a thumbnail too narrow for every badge", () => {
  const measure = (available: number): BadgeMeasure => ({
    label: (_badge, text) => text.length * 6,
    natural: () => 10,
    available: () => available,
  });
  const inRow = (available: number) => (
    <BadgeMeasureProvider value={measure(available)}>{views.grid("purple")}</BadgeMeasureProvider>
  );

  it("shortens, and keeps the whole name in its tooltip and for a screen reader", () => {
    updateSettings({ showLabelNames: true });
    render(inRow(20));
    expect(screen.getByLabelText("Purple label").textContent).toBe("Pu");
    expect(screen.getByLabelText("Purple label").title).toBe("Purple label");
  });

  it("is written whole when there is room", () => {
    updateSettings({ showLabelNames: true });
    render(inRow(100));
    expect(screen.getByLabelText("Purple label").textContent).toBe("Purple");
  });

  it.each(LANGUAGES.map((l) => l.code))("keeps the five labels apart in %s", (code) => {
    const table = CATALOGUES[code];
    const shorts = LABELS.map((label) => table[`label.${label}.short`] ?? CATALOGUES.en[`label.${label}.short`]);
    expect(shorts.every((s) => typeof s === "string" && s.length > 0)).toBe(true);
    expect(new Set(shorts).size).toBe(LABELS.length);
  });
});

it("calls the labels what the extension kit calls them", () => {
  for (const label of LABELS) expect(CATALOGUES.en[`label.${label}`]).toBe(labelNames[label]);
});
