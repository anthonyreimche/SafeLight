// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { describe, expect, it } from "vitest";
import type { ExtensionSearchResult, StoreVocabulary } from "./types";
import {
  categoryState,
  chosenFilters,
  countOptions,
  filterResults,
  isFiltered,
  knownFilters,
  NO_FILTERS,
  onlyCategory,
  onlyGroup,
  toggleCategory,
  toggleGroup,
  toggleType,
  withoutFilter,
  type FilterContext,
  type StoreFilters,
} from "./store-filters";

const vocab: StoreVocabulary = {
  categories: [
    { slug: "tone", label: "Tone", description: "" },
    { slug: "detail", label: "Detail and repair", description: "" },
  ],
  types: [
    { slug: "panel", label: "Panel" },
    { slug: "pipeline", label: "Processing" },
  ],
  groups: [
    { slug: "contrast", label: "Local contrast and haze", category: "tone" },
    { slug: "noise", label: "Grain and noise", category: "detail" },
    { slug: "lens", label: "Lens and sensor faults", category: "detail" },
  ],
};

const ext = (
  fullName: string,
  more: Partial<ExtensionSearchResult> = {},
): ExtensionSearchResult => ({
  fullName,
  description: null,
  stars: 0,
  updatedAt: "",
  categories: [],
  groups: [],
  type: null,
  ...more,
});

const curves = ext("ann/curves", { categories: ["tone"], type: "panel" });
const haze = ext("ann/haze", { categories: ["tone"], groups: ["contrast"], type: "pipeline" });
const denoise = ext("ann/denoise", { categories: ["detail"], groups: ["noise"], type: "pipeline", ai: "local" });
const lens = ext("bob/lens", { categories: ["detail"], groups: ["lens"], type: "panel" });
const all = [curves, haze, denoise, lens];

const installed = new Set(["ann/curves", "bob/lens"]);
const ctx: FilterContext = {
  vocabulary: vocab,
  isInstalled: (r) => installed.has(r.fullName),
  hasUpdate: (r) => r.fullName === "bob/lens",
};

const names = (f: StoreFilters) => filterResults(all, f, ctx).map((r) => r.fullName);
const having = (more: Partial<StoreFilters>): StoreFilters => ({ ...NO_FILTERS, ...more });

describe("filterResults", () => {
  it("lists everything when nothing is chosen", () => {
    expect(isFiltered(NO_FILTERS)).toBe(false);
    expect(names(NO_FILTERS)).toEqual(all.map((r) => r.fullName));
  });

  it("adds up categories and groups, and narrows by every other section", () => {
    expect(names(having({ categories: ["tone"], groups: ["noise"] }))).toEqual(["ann/curves", "ann/haze", "ann/denoise"]);
    expect(names(having({ categories: ["tone"], groups: ["noise"], types: ["pipeline"] }))).toEqual(["ann/haze", "ann/denoise"]);
    expect(names(having({ show: "installed" }))).toEqual(["ann/curves", "bob/lens"]);
    expect(names(having({ show: "available", withoutAi: true }))).toEqual(["ann/haze"]);
    expect(names(having({ show: "updates" }))).toEqual(["bob/lens"]);
  });

  it("finds a developer's work whatever the case", () => {
    expect(names(having({ author: "Bob" }))).toEqual(["bob/lens"]);
  });

  it("lists what has no category under Other", () => {
    const stray = ext("bob/stray");
    const f = having({ categories: ["other"] });
    expect(filterResults([...all, stray], f, ctx)).toEqual([stray]);
    expect(countOptions([...all, stray], NO_FILTERS, ctx).category("other")).toBe(1);
  });
});

describe("choosing", () => {
  it("ticks a category and unticks it", () => {
    const tone = toggleCategory(NO_FILTERS, "tone", vocab);
    expect(tone.categories).toEqual(["tone"]);
    expect(toggleCategory(tone, "tone", vocab).categories).toEqual([]);
  });

  it("narrows a ticked category to the group ticked under it", () => {
    const f = toggleGroup(having({ categories: ["tone", "detail"] }), "noise", vocab);
    expect(f.categories).toEqual(["tone"]);
    expect(f.groups).toEqual(["noise"]);
    expect(categoryState(f, "detail", vocab)).toBe("some");
    expect(categoryState(f, "tone", vocab)).toBe("all");
  });

  it("clears a category's groups when its own box is pressed", () => {
    const f = toggleCategory(having({ groups: ["noise", "lens", "contrast"] }), "detail", vocab);
    expect(f.groups).toEqual(["contrast"]);
    expect(f.categories).toEqual([]);
  });

  it("shows only what a name says, and everything again on a second press", () => {
    const only = onlyCategory(having({ categories: ["tone"], groups: ["noise"], types: ["panel"] }), "detail");
    expect(only).toMatchObject({ categories: ["detail"], groups: [], types: ["panel"] });
    expect(onlyCategory(only, "detail").categories).toEqual([]);
    const noise = onlyGroup(only, "noise");
    expect(noise).toMatchObject({ categories: [], groups: ["noise"] });
    expect(onlyGroup(noise, "noise").groups).toEqual([]);
  });

  it("forgets what the registry no longer has", () => {
    const f = having({ categories: ["tone", "gone", "other"], groups: ["noise", "old"], types: ["panel"] });
    expect(knownFilters(f, vocab)).toEqual(having({ categories: ["tone", "other"], groups: ["noise"], types: ["panel"] }));
    const fine = having({ categories: ["tone"] });
    expect(knownFilters(fine, vocab)).toBe(fine);
  });
});

describe("countOptions", () => {
  it("counts what choosing each option would list", () => {
    const f = having({ categories: ["tone"], types: ["panel"] });
    const counts = countOptions(all, f, ctx);
    // A category's count ignores the other categories, not the chosen kind.
    expect(counts.category("detail")).toBe(1);
    expect(counts.category("tone")).toBe(1);
    expect(counts.group("noise")).toBe(0);
    // A kind's count ignores the other kinds, not the chosen category.
    expect(counts.type("pipeline")).toBe(1);
    expect(counts.show("installed")).toBe(1);
    expect(counts.show("updates")).toBe(0);
  });

  it("counts a developer's work alone", () => {
    const counts = countOptions(all, having({ author: "ann" }), ctx);
    expect(counts.show("all")).toBe(3);
    expect(counts.withoutAi).toBe(2);
  });
});

describe("chosenFilters", () => {
  it("lists each choice once, a narrowed category by its groups", () => {
    const f = having({ show: "available", author: "ann", categories: ["tone"], groups: ["noise"], types: ["panel"], withoutAi: true });
    expect(chosenFilters(f)).toEqual([
      { section: "author", value: "ann" },
      { section: "show", value: "available" },
      { section: "category", value: "tone" },
      { section: "group", value: "noise" },
      { section: "type", value: "panel" },
      { section: "ai", value: "without" },
    ]);
  });

  it("takes off one choice and leaves the rest", () => {
    const f = having({ show: "updates", categories: ["tone"], types: ["panel"] });
    expect(withoutFilter(f, { section: "show", value: "updates" })).toEqual({ ...f, show: "all" });
    expect(withoutFilter(f, { section: "category", value: "tone" }).categories).toEqual([]);
    expect(toggleType(f, "panel").types).toEqual([]);
  });
});
