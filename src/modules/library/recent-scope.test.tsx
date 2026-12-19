// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The Recent scope (#395): the grid, the Filmstrip and culling walk the photos
// edited lately, from every folder, newest edit first.

import { beforeEach, describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { CatalogPhoto } from "@/catalog/types";
import { useCatalogStore } from "@/state/catalog-store";
import { useUIStore } from "@/state/ui-store";
import { updateSettings } from "@/state/settings-store";
import { registerGridFilter, useRegistry } from "@/extensions/registry";
import { isRecentStandIn, recordRecentEdit, resetRecentEdits, showRecentEditsOf } from "@/project/recent-edits";
import { moveActivePhoto, useVisiblePhotos, visibleList } from "./photo-navigation";
import { isFilterActive, NO_FILTER } from "./visible-photos";

function photo(over: Partial<CatalogPhoto> & { id: string }): CatalogPhoto {
  return {
    filename: `${over.id}.NEF`,
    relPath: `${over.folder ?? ""}/${over.id}.NEF`,
    folder: "",
    directoryHandle: null,
    fileHandle: null,
    thumbnailBlob: null,
    thumbnailUrl: null,
    width: 6000,
    height: 4000,
    fileSize: 1000,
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

const TRIP = { key: "D:/Photos/Trip", name: "Trip", path: "D:/Photos/Trip" };
const HOME = { key: "D:/Photos/Home", name: "Home", path: "D:/Photos/Home" };

const a = photo({ id: "a", folder: "day1", rating: 5 });
const b = photo({ id: "b", folder: "day2" });
const c = photo({ id: "c", folder: "day2" });

beforeEach(async () => {
  resetRecentEdits();
  updateSettings({ recentEditsLimit: 50 });
  useRegistry.setState({ gridFilters: {} });
  useUIStore.setState({ filter: NO_FILTER, activeFolder: "day2", sortField: "filename", sortDirection: "asc" });
  // Edited in Home first, then Trip's b and a; Trip is open.
  showRecentEditsOf(HOME);
  await recordRecentEdit(photo({ id: "h", rating: 2 }), 1);
  showRecentEditsOf(TRIP);
  await recordRecentEdit(b, 2);
  await recordRecentEdit(a, 3);
  useCatalogStore.setState({ photos: [a, b, c], activePhotoId: null, selectedIds: new Set() });
});

describe("the Recent scope", () => {
  it("shows the photos edited lately from every folder, newest edit first, past the folder and the sort", () => {
    useUIStore.getState().setFilter({ recent: true });
    const list = visibleList();
    expect(list.slice(0, 2)).toEqual([a, b]);
    expect(list).toHaveLength(3);
    expect(isRecentStandIn(list[2].id)).toBe(true);
    expect(list[2].rating).toBe(2);
  });

  it("is a filter Clear filters takes away", () => {
    useUIStore.getState().setFilter({ recent: true });
    expect(isFilterActive(useUIStore.getState().filter)).toBe(true);
    useUIStore.getState().clearFilters();
    expect(useUIStore.getState().filter.recent).toBe(false);
  });

  it("applies the other filters, a stand-in counting as edited", () => {
    // This catalogue's storage holds no edit, so its photos read as unedited.
    useUIStore.getState().setFilter({ recent: true, rating: 2, ratingOp: "gte", edited: "unedited" });
    expect(visibleList()).toEqual([a]);
    useUIStore.getState().setFilter({ edited: "edited" });
    const [standIn, ...rest] = visibleList();
    expect(isRecentStandIn(standIn.id)).toBe(true);
    expect(rest).toEqual([]);
  });

  it("applies an extension's grid filter", () => {
    registerGridFilter("search", { id: "search.text", test: (p) => p.id !== "a" });
    useUIStore.getState().setFilter({ recent: true });
    expect(visibleList()[0]).toBe(b);
  });

  it("is what the grid's hook shows, following a new edit", async () => {
    useUIStore.getState().setFilter({ recent: true });
    const { result } = renderHook(() => useVisiblePhotos());
    expect(result.current[0]).toBe(a);
    await act(() => recordRecentEdit(c, 4));
    expect(result.current[0]).toBe(c);
  });

  it("is what culling steps through", () => {
    useUIStore.getState().setFilter({ recent: true });
    useCatalogStore.getState().select("a");
    moveActivePhoto(1);
    expect(useCatalogStore.getState().activePhotoId).toBe("b");
  });

  it("is left for the folder chosen", () => {
    useUIStore.getState().setFilter({ recent: true });
    useUIStore.getState().setActiveFolder("day1");
    expect(useUIStore.getState().filter.recent).toBe(false);
    expect(visibleList()).toEqual([a]);
  });
});

describe("the folder a project opens on", () => {
  it("keeps the Recent scope, as a project opened from it does", () => {
    useUIStore.getState().setFilter({ recent: true });
    useUIStore.getState().setActiveFolder("day1", { keepRecent: true });
    expect(useUIStore.getState().filter.recent).toBe(true);
  });
});
