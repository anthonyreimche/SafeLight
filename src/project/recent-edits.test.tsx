// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { beforeEach, describe, expect, it } from "vitest";
import type { CatalogPhoto } from "@/catalog/types";
import { storedPhoto } from "@/catalog/photo";
import { updateSettings } from "@/state/settings-store";
import {
  addRecentEdit,
  forgetRecentEdit,
  isRecentStandIn,
  noteRecentPreview,
  recentEditOf,
  recentPhotos,
  recentPhotosOf,
  recordRecentEdit,
  resetRecentEdits,
  showRecentEditsOf,
  type RecentEdit,
} from "./recent-edits";

function photo(over: Partial<CatalogPhoto> & { id: string }): CatalogPhoto {
  return {
    filename: `${over.id}.NEF`,
    relPath: `day/${over.id}.NEF`,
    folder: "day",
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

function edit(project: typeof TRIP, p: CatalogPhoto, editedAt: number): RecentEdit {
  return { key: `${project.key}\n${p.id}`, project, photo: storedPhoto(p), preview: null, editedAt };
}

describe("addRecentEdit", () => {
  it("puts the newest edit first and keeps one entry per photo", () => {
    const a = edit(TRIP, photo({ id: "a" }), 1);
    const b = edit(TRIP, photo({ id: "b" }), 2);
    const list = addRecentEdit(addRecentEdit(addRecentEdit([], a, 50), b, 50), { ...a, editedAt: 3 }, 50);
    expect(list.map((e) => [e.photo.id, e.editedAt])).toEqual([
      ["a", 3],
      ["b", 2],
    ]);
  });

  it("keeps no more than the limit, dropping the oldest", () => {
    let list: RecentEdit[] = [];
    for (let i = 0; i < 5; i++) list = addRecentEdit(list, edit(TRIP, photo({ id: `p${i}` }), i), 3);
    expect(list.map((e) => e.photo.id)).toEqual(["p4", "p3", "p2"]);
  });

  it("keeps the preview it had when the new entry brings none", () => {
    const preview = new Blob(["jpg"]);
    const a = { ...edit(TRIP, photo({ id: "a" }), 1), preview };
    const [kept] = addRecentEdit([a], { ...a, preview: null, editedAt: 2 }, 50);
    expect(kept.preview).toBe(preview);
  });
});

describe("recentPhotosOf", () => {
  it("shows a photo of the open project as the catalogue holds it, newest edit first", () => {
    const a = photo({ id: "a", rating: 4 });
    const entries = [edit(TRIP, a, 2), edit(TRIP, photo({ id: "b" }), 1)];
    const shown = recentPhotosOf(entries, TRIP.key, [a, photo({ id: "b" })], new Set(), 50);
    expect(shown[0]).toBe(a);
    expect(shown.map((p) => p.id)).toEqual(["a", "b"]);
  });

  it("shows a photo of another project as a stand-in carrying its record and preview", () => {
    const preview = new Blob(["jpg"]);
    const elsewhere = { ...edit(HOME, photo({ id: "a", rating: 3, stackId: "s1", stackCover: true }), 1), preview };
    const [shown] = recentPhotosOf([elsewhere], TRIP.key, [photo({ id: "a" })], new Set(), 50);
    expect(isRecentStandIn(shown.id)).toBe(true);
    expect(shown.rating).toBe(3);
    expect(shown.thumbnailBlob).toBe(preview);
    expect(shown.stackId).toBeUndefined();
    expect(shown.missing).toBeUndefined();
  });

  it("marks a stand-in whose original isn't there any more as missing", () => {
    const gone = edit(HOME, photo({ id: "a" }), 1);
    const [shown] = recentPhotosOf([gone], TRIP.key, [], new Set([gone.key]), 50);
    expect(shown.missing).toBe(true);
  });

  it("shows no more than the limit", () => {
    const entries = [edit(TRIP, photo({ id: "a" }), 2), edit(HOME, photo({ id: "b" }), 1)];
    expect(recentPhotosOf(entries, null, [], new Set(), 1)).toHaveLength(1);
  });
});

describe("the recent edits list", () => {
  beforeEach(() => {
    resetRecentEdits();
    updateSettings({ recentEditsLimit: 50 });
  });

  it("records an edit under the open project, and finds it again by the photo's id", async () => {
    showRecentEditsOf(TRIP);
    const a = photo({ id: "a" });
    await recordRecentEdit(a, 5);
    expect(recentEditOf("a")).toMatchObject({ project: TRIP, editedAt: 5, photo: { relPath: "day/a.NEF" } });
    expect(recentPhotos([a])).toEqual([a]);
  });

  it("finds an edit of another project by its stand-in's id once that project is left", async () => {
    showRecentEditsOf(TRIP);
    await recordRecentEdit(photo({ id: "a" }), 5);
    showRecentEditsOf(HOME);
    const [standIn] = recentPhotos([]);
    expect(recentEditOf(standIn.id)?.project).toEqual(TRIP);
    expect(recentEditOf("a")).toBeUndefined();
  });

  it("records nothing with no project open", async () => {
    showRecentEditsOf(null);
    await recordRecentEdit(photo({ id: "a" }), 5);
    expect(recentPhotos([])).toEqual([]);
  });

  it("takes the preview drawn after an edit for the photo's entry", async () => {
    showRecentEditsOf(TRIP);
    await recordRecentEdit(photo({ id: "a" }), 5);
    const preview = new Blob(["edited"]);
    await noteRecentPreview("a", preview);
    expect(recentEditOf("a")?.preview).toBe(preview);
  });

  it("follows the preference for how many it keeps", async () => {
    showRecentEditsOf(TRIP);
    updateSettings({ recentEditsLimit: 2 });
    for (const id of ["a", "b", "c"]) await recordRecentEdit(photo({ id }), 1);
    expect(recentPhotos([]).length).toBe(2);
  });

  it("forgets an entry", async () => {
    showRecentEditsOf(TRIP);
    await recordRecentEdit(photo({ id: "a" }), 5);
    await forgetRecentEdit(`${TRIP.key}\na`);
    expect(recentEditOf("a")).toBeUndefined();
  });
});
