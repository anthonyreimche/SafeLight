// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogPhoto } from "@/catalog/types";
import { useCatalogStore } from "@/state/catalog-store";
import { useUIStore } from "@/state/ui-store";
import { updateSettings } from "@/state/settings-store";
import { useProjectStore } from "./project-store";
import { recentPhotos, recordRecentEdit, resetRecentEdits, showRecentEditsOf } from "./recent-edits";
import { watchRecentEdits } from "./recent-edits-watch";

function photo(id: string): CatalogPhoto {
  return {
    id,
    filename: `${id}.NEF`,
    relPath: `${id}.NEF`,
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
  };
}

const HOME = { key: "D:/Photos/Home", name: "Home", path: "D:/Photos/Home" };
const TRIP = { key: "D:/Photos/Trip", name: "Trip", path: "D:/Photos/Trip" };

const openRecentEdit = vi.fn(async () => {});
let stop = () => {};
let standIn = "";

beforeEach(async () => {
  resetRecentEdits();
  updateSettings({ recentEditsLimit: 50 });
  showRecentEditsOf(HOME);
  await recordRecentEdit(photo("h"));
  showRecentEditsOf(TRIP);
  standIn = recentPhotos([])[0].id;
  openRecentEdit.mockClear();
  useProjectStore.setState({ openRecentEdit });
  useUIStore.setState({ activeModule: "library", detached: new Set() });
  useCatalogStore.setState({ photos: [photo("a")], activePhotoId: null, selectedIds: new Set() });
  stop = watchRecentEdits();
});

afterEach(() => stop());

describe("opening another folder's photo from the Recent scope", () => {
  it("leaves the folder as it is while the photo is only selected in the Library", () => {
    useCatalogStore.getState().select(standIn);
    expect(openRecentEdit).not.toHaveBeenCalled();
  });

  it("opens the photo's folder once Develop is to show it", () => {
    useCatalogStore.getState().select(standIn);
    useUIStore.getState().setActiveModule("develop");
    expect(openRecentEdit).toHaveBeenCalledTimes(1);
    expect(openRecentEdit).toHaveBeenCalledWith(expect.objectContaining({ project: HOME }));
  });

  it("opens it at once when it's chosen in Develop, or with Develop in its own window", () => {
    useUIStore.setState({ detached: new Set(["develop"]) });
    useCatalogStore.getState().select(standIn);
    expect(openRecentEdit).toHaveBeenCalledTimes(1);
  });

  it("tries a photo once while it stays chosen", () => {
    useUIStore.getState().setActiveModule("develop");
    useCatalogStore.getState().select(standIn);
    useUIStore.getState().setGridSize(240);
    useCatalogStore.setState({ selectedIds: new Set() });
    expect(openRecentEdit).toHaveBeenCalledTimes(1);
  });

  it("leaves a photo of the open project to Develop", () => {
    useUIStore.getState().setActiveModule("develop");
    useCatalogStore.getState().select("a");
    expect(openRecentEdit).not.toHaveBeenCalled();
  });
});
