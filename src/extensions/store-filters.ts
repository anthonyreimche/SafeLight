// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What the Extensions store's filter column can choose, and what each choice
// lists. Choices within a section add up (Tone or Noise); sections narrow each
// other (Tone, and not installed). A category with some of its groups chosen
// stands for those groups only.

import { categoriesOf, groupsUnder, OTHER, typeOf } from "./store-categories";
import type { ExtensionSearchResult, StoreVocabulary } from "./types";

/** Every extension, only installed ones, only new ones, or only those with an
 *  update waiting. */
export type StoreShow = "all" | "installed" | "available" | "updates";

export interface StoreFilters {
  show: StoreShow;
  /** Category slugs chosen whole. */
  categories: readonly string[];
  /** Group slugs; their category is then not in `categories`. */
  groups: readonly string[];
  types: readonly string[];
  withoutAi: boolean;
  /** The owner whose work is listed alone, or null. */
  author: string | null;
}

export const NO_FILTERS: StoreFilters = {
  show: "all",
  categories: [],
  groups: [],
  types: [],
  withoutAi: false,
  author: null,
};

/** What the filters ask about a result that the result doesn't say itself. */
export interface FilterContext {
  vocabulary: StoreVocabulary;
  isInstalled: (r: ExtensionSearchResult) => boolean;
  hasUpdate: (r: ExtensionSearchResult) => boolean;
}

type Section = "show" | "purpose" | "type" | "ai" | "author";

export const authorOf = (r: Pick<ExtensionSearchResult, "fullName">) => r.fullName.split("/")[0];

function passes(r: ExtensionSearchResult, f: StoreFilters, ctx: FilterContext): Record<Section, boolean> {
  const type = typeOf(r, ctx.vocabulary)?.slug;
  const categories = categoriesOf(r, ctx.vocabulary).map((c) => c.slug);
  return {
    show:
      f.show === "all" ||
      (f.show === "updates" ? ctx.hasUpdate(r) : ctx.isInstalled(r) === (f.show === "installed")),
    purpose:
      (f.categories.length === 0 && f.groups.length === 0) ||
      (categories.length > 0 ? categories : [OTHER.slug]).some((c) => f.categories.includes(c)) ||
      f.groups.some((g) => !!r.groups?.includes(g)),
    type: f.types.length === 0 || (!!type && f.types.includes(type)),
    ai: !f.withoutAi || !r.ai,
    author: f.author === null || authorOf(r).toLowerCase() === f.author.toLowerCase(),
  };
}

const passesAll = (p: Record<Section, boolean>, except?: Section) =>
  (Object.keys(p) as Section[]).every((section) => section === except || p[section]);

export function filterResults(
  results: readonly ExtensionSearchResult[],
  f: StoreFilters,
  ctx: FilterContext,
): ExtensionSearchResult[] {
  return results.filter((r) => passesAll(passes(r, f, ctx)));
}

/** How many results each option would list, with the other sections as they
 *  are chosen now. */
export interface OptionCounts {
  show: (show: StoreShow) => number;
  category: (slug: string) => number;
  group: (slug: string) => number;
  type: (slug: string) => number;
  withoutAi: number;
}

export function countOptions(
  results: readonly ExtensionSearchResult[],
  f: StoreFilters,
  ctx: FilterContext,
): OptionCounts {
  const passed = results.map((r) => ({ r, p: passes(r, f, ctx) }));
  const open = (section: Section) => passed.filter(({ p }) => passesAll(p, section)).map(({ r }) => r);
  const byShow = open("show");
  const byPurpose = open("purpose");
  const byType = open("type");
  return {
    show: (show) => filterResults(byShow, { ...NO_FILTERS, show }, ctx).length,
    category: (slug) => filterResults(byPurpose, { ...NO_FILTERS, categories: [slug] }, ctx).length,
    group: (slug) => filterResults(byPurpose, { ...NO_FILTERS, groups: [slug] }, ctx).length,
    type: (slug) => filterResults(byType, { ...NO_FILTERS, types: [slug] }, ctx).length,
    withoutAi: open("ai").filter((r) => !r.ai).length,
  };
}

/** Whether anything is chosen. */
export const isFiltered = (f: StoreFilters) => chosenFilters(f).length > 0;

const flipped = (list: readonly string[], value: string) =>
  list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

const slugsUnder = (category: string, vocab: StoreVocabulary) => groupsUnder(category, vocab).map((g) => g.slug);

/** Whether a category is chosen whole, through some of its groups, or not. */
export function categoryState(f: StoreFilters, slug: string, vocab: StoreVocabulary): "all" | "some" | "none" {
  if (slugsUnder(slug, vocab).some((g) => f.groups.includes(g))) return "some";
  return f.categories.includes(slug) ? "all" : "none";
}

/** Add or remove a category, its own groups with it. */
export function toggleCategory(f: StoreFilters, slug: string, vocab: StoreVocabulary): StoreFilters {
  if (categoryState(f, slug, vocab) === "some") {
    const own = slugsUnder(slug, vocab);
    return { ...f, groups: f.groups.filter((g) => !own.includes(g)) };
  }
  return { ...f, categories: flipped(f.categories, slug) };
}

/** Add or remove a group, narrowing its category to the groups chosen. */
export function toggleGroup(f: StoreFilters, slug: string, vocab: StoreVocabulary): StoreFilters {
  const category = vocab.groups?.find((g) => g.slug === slug)?.category;
  return {
    ...f,
    groups: flipped(f.groups, slug),
    categories: f.categories.filter((c) => c !== category),
  };
}

const chosenAlone = (list: readonly string[], other: readonly string[], slug: string) =>
  list.length === 1 && list[0] === slug && other.length === 0;

/** Only this category, or every one again when it was already alone. */
export const onlyCategory = (f: StoreFilters, slug: string): StoreFilters => ({
  ...f,
  categories: chosenAlone(f.categories, f.groups, slug) ? [] : [slug],
  groups: [],
});

/** Only this group, or everything again when it was already alone. */
export const onlyGroup = (f: StoreFilters, slug: string): StoreFilters => ({
  ...f,
  categories: [],
  groups: chosenAlone(f.groups, f.categories, slug) ? [] : [slug],
});

export const toggleType = (f: StoreFilters, slug: string): StoreFilters => ({ ...f, types: flipped(f.types, slug) });

/** Updates is a page of its own, with release notes and Update all, so it goes
 *  with no other filter: choosing it drops the rest, and choosing anything else
 *  while it is open leaves it. */
export function updatesAlone(before: StoreFilters, after: StoreFilters): StoreFilters {
  if (after.show !== "updates") return after;
  const others = isFiltered({ ...after, show: "all" });
  if (!others) return after;
  return before.show === "updates" ? { ...after, show: "all" } : { ...NO_FILTERS, show: "updates" };
}

/** The filters without what the vocabulary no longer has: a registry index can
 *  drop a category or a group while it is chosen. */
export function knownFilters(f: StoreFilters, vocab: StoreVocabulary): StoreFilters {
  const known = (slugs: readonly string[], among: readonly { slug: string }[]) =>
    slugs.filter((slug) => among.some((e) => e.slug === slug));
  const categories = known(f.categories, [...vocab.categories, OTHER]);
  const groups = known(f.groups, vocab.groups ?? []);
  const types = known(f.types, vocab.types);
  const same = [categories, groups, types].every((list, i) => list.length === [f.categories, f.groups, f.types][i].length);
  return same ? f : { ...f, categories, groups, types };
}

/** One choice, as the row over the results lists it. */
export type ChosenFilter =
  | { section: "author" | "category" | "group" | "type"; value: string }
  | { section: "show"; value: StoreShow }
  | { section: "ai"; value: "without" };

export function chosenFilters(f: StoreFilters): ChosenFilter[] {
  return [
    ...(f.author !== null ? [{ section: "author" as const, value: f.author }] : []),
    ...(f.show !== "all" ? [{ section: "show" as const, value: f.show }] : []),
    ...f.categories.map((value) => ({ section: "category" as const, value })),
    ...f.groups.map((value) => ({ section: "group" as const, value })),
    ...f.types.map((value) => ({ section: "type" as const, value })),
    ...(f.withoutAi ? [{ section: "ai" as const, value: "without" as const }] : []),
  ];
}

export function withoutFilter(f: StoreFilters, chosen: ChosenFilter): StoreFilters {
  const without = (list: readonly string[]) => list.filter((v) => v !== chosen.value);
  switch (chosen.section) {
    case "show":
      return { ...f, show: "all" };
    case "author":
      return { ...f, author: null };
    case "category":
      return { ...f, categories: without(f.categories) };
    case "group":
      return { ...f, groups: without(f.groups) };
    case "type":
      return { ...f, types: without(f.types) };
    case "ai":
      return { ...f, withoutAi: false };
  }
}
