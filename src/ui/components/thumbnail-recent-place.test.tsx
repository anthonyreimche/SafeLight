// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// In the Recent scope (#395) each thumbnail says which folder its photo is in,
// as the photos come from every folder.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { CatalogPhoto } from "@/catalog/types";

vi.mock("@/state/thumbnail-loader", () => ({
  requestThumbnail: vi.fn(),
  cancelThumbnail: vi.fn(),
}));

import { useUIStore } from "@/state/ui-store";
import { updateSettings } from "@/state/settings-store";
import { NO_FILTER } from "@/modules/library/visible-photos";
import { recentPhotos, recordRecentEdit, resetRecentEdits, showRecentEditsOf } from "@/project/recent-edits";
import { Thumbnail } from "./Thumbnail";
import { LibraryListRow } from "@/modules/library/LibraryListRow";

function photo(over: Partial<CatalogPhoto> & { id: string }): CatalogPhoto {
  return {
    filename: `${over.id}.NEF`,
    relPath: `${over.id}.NEF`,
    folder: "",
    directoryHandle: null,
    fileHandle: null,
    thumbnailBlob: null,
    thumbnailUrl: null,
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

const TRIP = { key: "D:/Photos/Trip", name: "Trip", path: "D:/Photos/Trip" };
const HOME = { key: "Home", name: "Home", path: null };

const cell = (p: CatalogPhoto) => (
  <Thumbnail photo={p} selected={false} active={false} size={160} onClick={() => {}} />
);

const a = photo({ id: "a", folder: "2024/day 1", relPath: "2024/day 1/a.NEF" });

beforeEach(async () => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  resetRecentEdits();
  updateSettings({ recentEditsLimit: 50 });
  showRecentEditsOf(HOME);
  await recordRecentEdit(photo({ id: "h" }));
  showRecentEditsOf(TRIP);
  await recordRecentEdit(a);
  useUIStore.setState({ filter: { ...NO_FILTER, recent: true } });
});

afterEach(() => {
  cleanup();
  useUIStore.setState({ filter: NO_FILTER });
});

describe("a thumbnail in the Recent scope", () => {
  it("names the folder its photo is in, with the whole place in its tooltip", () => {
    render(cell(a));
    expect(screen.getByTitle("In D:/Photos/Trip/2024/day 1").textContent).toBe("day 1");
  });

  it("names the project of another folder's photo, which lies at its root", () => {
    const standIn = recentPhotos([a]).find((p) => p.id !== "a");
    render(cell(standIn!));
    expect(screen.getByTitle("In Home").textContent).toBe("Home");
  });

  it("marks another folder's photo as edited, which it is", () => {
    updateSettings({ thumbnailEdited: true });
    const standIn = recentPhotos([a]).find((p) => p.id !== "a");
    render(cell(standIn!));
    expect(screen.getByTitle("Edited")).toBeTruthy();
  });

  it("names no folder outside the Recent scope", () => {
    useUIStore.setState({ filter: NO_FILTER });
    render(cell(a));
    expect(screen.queryByTitle(/^In /)).toBeNull();
  });
});

describe("a list row in the Recent scope", () => {
  const row = (p: CatalogPhoto) => (
    <LibraryListRow photo={p} selected={false} active={false} onClick={() => {}} onDoubleClick={() => {}} />
  );

  it("names the folder its photo is in, with the whole place in its tooltip", () => {
    render(row(a));
    expect(screen.getByTitle("In D:/Photos/Trip/2024/day 1").textContent).toBe("day 1");
  });

  it("names no folder outside the Recent scope", () => {
    useUIStore.setState({ filter: NO_FILTER });
    render(row(a));
    expect(screen.queryByTitle(/^In /)).toBeNull();
  });
});
