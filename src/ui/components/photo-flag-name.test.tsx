// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A photo's flag says its name in the grid and in the list, in the app's
// language: a screen reader hears it with the photo, and a tooltip shows it.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import type { CatalogPhoto, FlagStatus } from "@/catalog/types";

vi.mock("@/state/thumbnail-loader", () => ({
  requestThumbnail: vi.fn(),
  cancelThumbnail: vi.fn(),
}));

import { setCatalogStorage } from "@/catalog/storage";
import { installMemoryStorage } from "@/catalog/stored-edit.fixtures";
import { LibraryListRow } from "@/modules/library/LibraryListRow";
import { DEFAULT_SETTINGS, updateSettings } from "@/state/settings-store";
import { Thumbnail } from "./Thumbnail";

const photo = (flag: FlagStatus): CatalogPhoto => ({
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
  colorLabel: "none",
  flag,
  rotation: 0,
  keywords: [],
  dateCreated: 0,
  dateImported: 0,
  exif: {},
});

const views = {
  grid: (flag: FlagStatus) => (
    <Thumbnail photo={photo(flag)} selected={false} active={false} size={160} onClick={() => {}} />
  ),
  list: (flag: FlagStatus) => (
    <LibraryListRow photo={photo(flag)} selected={false} active={false} onClick={() => {}} onDoubleClick={() => {}} />
  ),
};

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  updateSettings({ language: "en" });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setCatalogStorage(null);
  updateSettings({ language: DEFAULT_SETTINGS.language });
});

describe.each(["grid", "list"] as const)("a flagged photo in the %s", (view) => {
  it.each([
    ["pick", "Pick"],
    ["reject", "Rejected"],
  ] as const)("is heard as a %s, with a tooltip that says the same", (flag, name) => {
    render(views[view](flag));
    expect(screen.getByRole("option", { name: new RegExp(`^IMG_0001\\.NEF.*${name}`) })).toBeTruthy();
    expect(screen.getByTitle(name)).toBe(screen.getByRole("img", { name }));
  });

  it.each([
    ["fr", "Retenue", "Rejetée"],
    ["de", "Ausgewählt", "Abgelehnt"],
    ["zh-Hans", "留用", "排除"],
    ["zh-Hant", "留用", "排除"],
  ] as const)("names its flag in %s as soon as the app speaks it", (language, pick, rejected) => {
    const { rerender } = render(views[view]("pick"));
    act(() => updateSettings({ language }));
    expect(screen.getByRole("img", { name: pick }).title).toBe(pick);
    rerender(views[view]("reject"));
    expect(screen.getByRole("img", { name: rejected }).title).toBe(rejected);
  });

  it("has no flag to name when there is none", () => {
    render(views[view]("none"));
    expect(screen.queryByRole("img", { name: /Pick|Reject/ })).toBeNull();
  });
});
