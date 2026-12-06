// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Merging photos setting by setting: each side's own changes are taken,
// keywords merge as sets, and where both changed one setting differently the
// side whose part changed last wins, listed as a conflict.

import { describe, expect, it } from "vitest";
import type { MirrorPhoto } from "./mirror-format";
import { diffPhotos, mergeKeywords, mergePhoto, withSetting } from "./merge";

const photo = (over: Partial<MirrorPhoto> = {}): MirrorPhoto => ({
  format: 1,
  id: "p1",
  key: "p:a.nef",
  file: { filename: "a.nef", relPath: "a.nef" },
  rating: 0,
  flag: "none",
  colorLabel: "none",
  keywords: [],
  rotation: 0,
  edit: { params: { exposure: 0, contrast: 0 }, paramBag: {} },
  changed: {},
  ...over,
});

const params = (p: MirrorPhoto, values: Record<string, unknown>, at?: number): MirrorPhoto => ({
  ...p,
  edit: { params: { ...p.edit!.params, ...values }, paramBag: p.edit!.paramBag },
  changed: at === undefined ? p.changed : { ...p.changed, edit: at },
});

describe("merging a photo", () => {
  it("takes the side that changed a setting", () => {
    const base = photo();
    const ours = params(base, { exposure: 0.5 }, 10);
    const theirs = params({ ...base, rating: 4, changed: { rating: 11 } }, { contrast: 20 }, 11);
    const { result, changed, conflicts } = mergePhoto(base, ours, theirs);
    expect(conflicts).toEqual([]);
    expect(changed).toBe(true);
    expect(result).toMatchObject({ rating: 4, edit: { params: { exposure: 0.5, contrast: 20 } } });
  });

  it("changes nothing when theirs only has what ours has", () => {
    const base = photo();
    const ours = params(base, { exposure: 1 }, 1);
    expect(mergePhoto(base, ours, base)).toEqual({ result: ours, changed: false, conflicts: [] });
    expect(mergePhoto(base, ours, params(base, { exposure: 1 }, 2)).changed).toBe(false);
  });

  it("lists a setting both changed, taking the newer side", () => {
    const base = photo();
    const ours = params(base, { exposure: 0.35 }, 100);
    const theirs = params(base, { exposure: -0.2 }, 200);
    const { result, conflicts } = mergePhoto(base, ours, theirs);
    expect(result!.edit!.params.exposure).toBe(-0.2);
    expect(conflicts).toEqual([
      { photoId: "p1", setting: "params.exposure", base: 0, ours: 0.35, theirs: -0.2, picked: "theirs", oursChangedAt: 100, theirsChangedAt: 200 },
    ]);
    expect(mergePhoto(base, params(base, { exposure: 0.35 }, 300), theirs).conflicts[0].picked).toBe("ours");
  });

  it("keeps ours on a tie or with no stamps", () => {
    const base = photo();
    expect(mergePhoto(base, { ...base, flag: "pick" }, { ...base, flag: "reject" }).result!.flag).toBe("pick");
    expect(mergePhoto(base, { ...base, flag: "pick", changed: { flag: 5 } }, { ...base, flag: "reject", changed: { flag: 5 } }).result!.flag).toBe("pick");
  });

  it("compares record fields by their own group's stamp", () => {
    const base = photo();
    const ours = { ...base, rotation: 90, changed: { shape: 1, edit: 999 } };
    const theirs = { ...base, rotation: 270, changed: { shape: 2 } };
    expect(mergePhoto(base, ours, theirs).result!.rotation).toBe(270);
  });

  it("merges keywords as sets, never as a conflict", () => {
    expect(mergeKeywords(["a", "b"], ["a", "b", "c"], ["b", "d"])).toEqual(["b", "c", "d"]);
    const base = photo({ keywords: ["a"] });
    const { result, conflicts } = mergePhoto(base, { ...base, keywords: ["a", "x"] }, { ...base, keywords: ["y"] });
    expect(result!.keywords).toEqual(["x", "y"]);
    expect(conflicts).toEqual([]);
  });

  it("takes an edit one side added, and merges edits both added setting by setting", () => {
    const base = photo({ edit: null });
    const theirs = photo({ edit: { params: { exposure: 1 }, paramBag: {} }, changed: { edit: 5 } });
    expect(mergePhoto(base, base, theirs).result!.edit).toEqual(theirs.edit);
    const ours = photo({ edit: { params: { exposure: 2 }, paramBag: {} }, changed: { edit: 9 } });
    const both = mergePhoto(base, ours, theirs);
    expect(both.result!.edit).toEqual(ours.edit);
    expect(both.conflicts.map((c) => c.setting)).toEqual(["params.exposure"]);
  });

  it("merges extension values by their qualified key, removals too", () => {
    const base = photo({ edit: { params: {}, paramBag: { "nr.amount": 10, "glow.size": 3 } } });
    const ours = photo({ edit: { params: {}, paramBag: { "nr.amount": 20, "glow.size": 3 } } });
    const theirs = photo({ edit: { params: {}, paramBag: { "nr.amount": 10 } } });
    expect(mergePhoto(base, ours, theirs).result!.edit!.paramBag).toEqual({ "nr.amount": 20 });
  });

  it("keeps a photo one side removed, and takes one only theirs has", () => {
    const base = photo();
    expect(mergePhoto(base, base, null)).toEqual({ result: base, changed: false, conflicts: [] });
    expect(mergePhoto(null, null, base)).toEqual({ result: base, changed: true, conflicts: [] });
  });
});

describe("comparing two versions", () => {
  it("lists each changed setting, with path detail for objects", () => {
    const before = photo({ edit: { params: { exposure: 0, crop: { x: 0, y: 0 } }, paramBag: {} } });
    const after = withSetting(withSetting(before, "params.exposure", 1), "params.crop", { x: 0.1, y: 0 });
    const changes = diffPhotos(before, withSetting(after, "rating", 5));
    expect(changes.map((c) => c.setting).sort()).toEqual(["params.crop", "params.exposure", "rating"]);
    expect(changes.find((c) => c.setting === "params.crop")!.detail).toEqual([[["x"], 0.1]]);
    expect(diffPhotos(before, before)).toEqual([]);
    expect(diffPhotos(photo({ edit: null }), before).map((c) => c.setting)).toContain("edit");
  });
});

describe("merging edits both sides made where the base had none", () => {
  it("compares each side with the starting look, so only real changes count", () => {
    const start = { exposure: 0, contrast: 0, highlights: 0 };
    const base = photo({ edit: null });
    const ours = photo({ edit: { params: { ...start, contrast: 20 }, paramBag: {} }, changed: { edit: 9 } });
    const theirs = photo({ edit: { params: { ...start, exposure: 0.7 }, paramBag: {} }, changed: { edit: 10 } });
    const { result, conflicts } = mergePhoto(base, ours, theirs, { emptyEdit: { params: start, paramBag: {} } });
    expect(conflicts).toEqual([]);
    expect(result!.edit!.params).toEqual({ exposure: 0.7, contrast: 20, highlights: 0 });
  });
});
