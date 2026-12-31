// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Two catalogues of one folder brought together from what both held when they
// parted: each change is kept, a photo changed in both goes as the person picked,
// and no work is dropped without being picked against.

import { describe, expect, it } from "vitest";
import { storedPhoto, type EditState, type StoredPhoto } from "@/catalog/types";
import { photo, snapshot } from "@/catalog/stored-edit.fixtures";
import { mergeCatalogs, type MergeInput, type MergeSide } from "./catalog-merge";
import type { ChangeStamps } from "./change-stamps";

const SPLIT = 1000;
const NO_STAMPS: ChangeStamps = { photos: {}, edits: {} };

const record = (id: string, change: Partial<StoredPhoto> = {}): StoredPhoto => ({ ...storedPhoto(photo(id)), ...change });
const edit = (photoId: string, ...exposures: number[]): EditState => ({
  photoId,
  stack: [snapshot("Original", {}), ...exposures.map((exposure) => snapshot("Exposure", { exposure }))],
  currentIndex: exposures.length,
});
const catalog = (photos: StoredPhoto[], edits: EditState[] = [], more: Partial<MergeInput> = {}): MergeInput => ({
  photos, edits, removed: [], changed: NO_STAMPS, ...more,
});

const base = catalog([record("a"), record("b"), record("c")], [edit("a", 0.1)]);
const merge = (here: MergeInput, folder: MergeInput, prefer: MergeSide = "here", from: MergeInput | null = base) =>
  mergeCatalogs({ base: from, splitAt: SPLIT, here, folder, prefer });
const byId = <T extends { id: string }>(list: T[], id: string) => list.find((entry) => entry.id === id);
const exposureOf = (edits: EditState[], id: string) =>
  edits.find((e) => e.photoId === id)?.stack.at(-1)?.params.exposure;

describe("mergeCatalogs", () => {
  it("takes what was changed here when the folder's didn't change", () => {
    const here = catalog([record("a"), record("b", { rating: 4 }), record("c")], [edit("a", 0.1, 0.5)]);

    const merged = merge(here, base, "folder");

    expect(byId(merged.photos, "b")?.rating).toBe(4);
    expect(exposureOf(merged.edits, "a")).toBe(0.5);
    expect([...merged.editsFromHere]).toEqual(["a"]);
    expect(merged).toMatchObject({ here: { edited: 2, added: 0, removed: 0 }, folder: { edited: 0, added: 0, removed: 0 }, clashes: [] });
  });

  it("keeps changes to different photos, and different changes to one photo, from both", () => {
    const here = catalog([record("a", { rating: 5 }), record("b"), record("c")], [edit("a", 0.1), edit("b", 0.7)]);
    const folder = catalog([record("a"), record("b"), record("c", { flag: "pick" })], [edit("a", 0.1, 0.9)]);

    const merged = merge(here, folder);

    expect(byId(merged.photos, "a")?.rating).toBe(5);
    expect(exposureOf(merged.edits, "a")).toBe(0.9);
    expect(exposureOf(merged.edits, "b")).toBe(0.7);
    expect(byId(merged.photos, "c")?.flag).toBe("pick");
    expect(merged.clashes).toEqual([]);
  });

  it.each([["here", 0.5, 2], ["folder", 0.9, 3]] as const)("gives a photo edited in both the %s side's change, and names it", (prefer, exposure, rating) => {
    const here = catalog([record("a", { rating: 2 }), record("b"), record("c")], [edit("a", 0.1, 0.5)]);
    const folder = catalog([record("a", { rating: 3 }), record("b"), record("c")], [edit("a", 0.1, 0.9)]);

    const merged = merge(here, folder, prefer);

    expect(exposureOf(merged.edits, "a")).toBe(exposure);
    expect(byId(merged.photos, "a")?.rating).toBe(rating);
    expect(merged.clashes).toEqual(["a.NEF"]);
  });

  it("doesn't call the same change made in both a clash", () => {
    const same = catalog([record("a", { rating: 3 }), record("b"), record("c")], [edit("a", 0.1, 0.5)]);
    expect(merge(same, structuredClone(same)).clashes).toEqual([]);
  });

  it("doesn't take a frame size read later for something the person did", () => {
    const here = catalog([record("a", { width: 6048 }), record("b", { rotation: 90 }), record("c")], base.edits);
    const folder = catalog([record("a", { width: 6032 }), record("b"), record("c")], base.edits);

    const merged = merge(here, folder);

    expect(merged.clashes).toEqual([]);
    expect(merged.here.edited).toBe(1);
    expect(merged.folder.edited).toBe(0);
  });

  it("joins the keywords both sides added", () => {
    const here = catalog([record("a", { keywords: ["lake"] }), record("b"), record("c")], [edit("a", 0.1)]);
    const folder = catalog([record("a", { keywords: ["dawn"] }), record("b"), record("c")], [edit("a", 0.1)]);

    const merged = merge(here, folder);

    expect(byId(merged.photos, "a")?.keywords.sort()).toEqual(["dawn", "lake"]);
    expect(merged.clashes).toEqual([]);
  });

  it("removes a photo one side removed, unless the other worked on it since", () => {
    const here = catalog([record("a"), record("c")], [edit("a", 0.1)], { removed: ["b.NEF"] });
    const folder = catalog([record("a"), record("b"), record("c")], [edit("a", 0.1)]);

    const removed = merge(here, folder);
    expect(byId(removed.photos, "b")).toBeUndefined();
    expect(removed.removed).toEqual(["b.NEF"]);
    expect(removed.here.removed).toBe(1);

    const worked = merge(here, catalog([record("a"), record("b", { rating: 5 }), record("c")], [edit("a", 0.1)]));
    expect(byId(worked.photos, "b")?.rating).toBe(5);
    expect(worked.removed).toEqual([]);
  });

  it("keeps the photos each side added", () => {
    const here = catalog([...base.photos, record("mine")], base.edits);
    const folder = catalog([...base.photos, record("theirs")], base.edits);

    const merged = merge(here, folder);

    expect(merged.photos.map((p) => p.id).sort()).toEqual(["a", "b", "c", "mine", "theirs"]);
    expect(merged.here.added).toBe(1);
    expect(merged.folder.added).toBe(1);
  });

  describe("a file each side imported for itself", () => {
    const mine = record("mine", { relPath: "new.NEF", filename: "new.NEF" });
    const theirs = record("theirs", { relPath: "new.NEF", filename: "new.NEF" });
    const both = (mineRating: number, theirsRating: number) =>
      merge(
        catalog([...base.photos, { ...mine, rating: mineRating }], [...base.edits, edit("mine", 0.4)].slice(0, mineRating ? 2 : 1)),
        catalog([...base.photos, { ...theirs, rating: theirsRating }], base.edits),
      );
    const records = (photos: StoredPhoto[]) => photos.filter((p) => p.relPath === "new.NEF");

    it("has one record when only one side worked on it: that one", () => {
      expect(records(both(4, 0).photos).map((p) => p.id)).toEqual(["mine"]);
      expect(records(both(0, 4).photos).map((p) => p.id)).toEqual(["theirs"]);
      expect(records(both(0, 0).photos).map((p) => p.id)).toEqual(["theirs"]);
    });

    it("keeps this computer's as a virtual copy when both did", () => {
      const merged = both(4, 2);
      expect(byId(merged.photos, "theirs")).toMatchObject({ rating: 2 });
      expect(byId(merged.photos, "theirs")?.copyOf).toBeUndefined();
      expect(byId(merged.photos, "mine")).toMatchObject({ rating: 4, copyOf: "theirs" });
      expect(exposureOf(merged.edits, "mine")).toBe(0.4);
    });
  });

  it("brings back the master of a virtual copy worked on, though the other side removed it", () => {
    const here = catalog([...base.photos, record("copy", { relPath: "b.NEF", copyOf: "b", rating: 5 })], base.edits);
    const folder = catalog([record("a"), record("c")], base.edits, { removed: ["b.NEF"] });

    const merged = merge(here, folder);

    expect(merged.photos.map((p) => p.id).sort()).toEqual(["a", "b", "c", "copy"]);
  });

  it("lets a photo taken back into the catalogue on one side back in", () => {
    const before = catalog([record("a")], [], { removed: ["b.NEF"] });
    const merged = merge(catalog([record("a"), record("b")]), before, "here", before);
    expect(byId(merged.photos, "b")).toBeDefined();
    expect(merged.removed).toEqual([]);
  });

  describe("without what both held when they parted", () => {
    const stamped = (id: string, group: "rating", at: number): Partial<MergeInput> => ({
      changed: { photos: { [id]: { [group]: [at, "x"] } }, edits: {} },
    });

    it("goes by the change stamps after the split", () => {
      const here = catalog([record("a", { rating: 1 })], [], stamped("a", "rating", SPLIT - 5));
      const folder = catalog([record("a", { rating: 4 })], [], stamped("a", "rating", SPLIT + 5));

      const merged = merge(here, folder, "here", null);

      expect(byId(merged.photos, "a")?.rating).toBe(4);
      expect(merged.clashes).toEqual([]);
      expect(merged.changed.photos.a?.rating).toEqual([SPLIT + 5, "x"]);
    });

    it("asks when they don't tell", () => {
      const merged = merge(catalog([record("a", { rating: 1 })]), catalog([record("a", { rating: 4 })]), "here", null);
      expect(merged.clashes).toEqual(["a.NEF"]);
    });

    it("keeps a photo only one side holds", () => {
      const merged = merge(catalog([record("a"), record("b")]), catalog([record("a")]), "here", null);
      expect(merged.photos.map((p) => p.id)).toEqual(["a", "b"]);
    });
  });
});
