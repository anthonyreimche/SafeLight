// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// How the Extensions store groups results: by the category slugs the registry
// build resolved, or, for live-search results and older indexes that carry
// none, by the result's safelight-<slug> topics. The vocabulary comes from the
// registry index; FALLBACK_VOCABULARY is a copy of safelight-registry's
// categories.json for when it can't be read, so keep the two in step.

import { isCoreKey, inEnglish, type Translate } from "@/i18n";
import type { ExtensionSearchResult, StoreCategory, StoreGroup, StoreType, StoreVocabulary } from "./types";

export const MAX_CATEGORIES = 3;

export const FALLBACK_VOCABULARY: StoreVocabulary = {
  categories: [
    { slug: "library", label: "Library", description: "Collections, sorting, duplicates and other ways to organize and find photos." },
    { slug: "metadata", label: "Metadata", description: "Keywords, EXIF and XMP tools, and where your photos were taken." },
    { slug: "tone", label: "Tone", description: "Levels, local contrast and HDR: shape brightness and contrast." },
    { slug: "color", label: "Colour", description: "Colour editors, grading tools and scopes to check the result." },
    { slug: "look", label: "Looks", description: "Film simulation, alternative renderings and camera-matched looks." },
    { slug: "detail", label: "Detail and repair", description: "Noise, lens faults, moiré, red eye, warping and other repairs." },
    { slug: "workflow", label: "Workflow", description: "Faster culling and editing, batch work, comparisons and navigation." },
    { slug: "export", label: "Export and sharing", description: "Export formats, web galleries, print layouts and watermarks." },
    { slug: "preset", label: "Presets", description: "Import and manage presets, including Lightroom .xmp and .lrtemplate files." },
    { slug: "theme", label: "Themes and interface", description: "Themes, cursors, control styles and other changes to how Safelight looks." },
  ],
  types: [
    { slug: "module", label: "Module" },
    { slug: "pipeline", label: "Processing" },
    { slug: "panel", label: "Panel" },
  ],
};

/** `text` from the registry in the language of `t`, where core has a
 *  translation under `key`. In English the registry's own words stand. */
function worded(t: Translate, key: string, text: string): string {
  if (!isCoreKey(key)) return text;
  const translated = t(key);
  return translated === inEnglish(key) ? text : translated;
}

/** `category` as the store shows it: ALL, OTHER or one of the registry's. */
export const shownCategory = (t: Translate, category: StoreCategory): StoreCategory => ({
  ...category,
  label: worded(t, `store.category.${category.slug}`, category.label),
  description: worded(t, `store.category.${category.slug}.about`, category.description),
});

/** The vocabulary as the store shows it. A category, type or group the registry
 *  added since this version keeps the registry's English. */
export const shownVocabulary = (t: Translate, vocab: StoreVocabulary): StoreVocabulary => ({
  ...vocab,
  categories: vocab.categories.map((c) => shownCategory(t, c)),
  types: vocab.types.map((type) => ({ ...type, label: worded(t, `store.type.${type.slug}`, type.label) })),
  ...(vocab.groups && {
    groups: vocab.groups.map((g) => ({ ...g, label: worded(t, `store.group.${g.slug}`, g.label) })),
  }),
});

/** The Browse list of results with no category. */
export const OTHER: StoreCategory = { slug: "other", label: "Other", description: "" };

/** The Browse list of everything. */
export const ALL: StoreCategory = { slug: "all", label: "All extensions", description: "" };

const topicSet = (topics?: string[]) => new Set((topics ?? []).map((t) => t.toLowerCase()));

/** A result's categories, in order. A registry result keeps what the build
 *  resolved, even none; a result without that field goes by its topics. */
export function categoriesOf(
  result: Pick<ExtensionSearchResult, "categories" | "topics">,
  vocab: StoreVocabulary,
): StoreCategory[] {
  if (result.categories) {
    const bySlug = new Map(vocab.categories.map((c) => [c.slug, c]));
    return result.categories.flatMap((s) => bySlug.get(s) ?? []).slice(0, MAX_CATEGORIES);
  }
  const topics = topicSet(result.topics);
  return vocab.categories.filter((c) => topics.has(`safelight-${c.slug}`)).slice(0, MAX_CATEGORIES);
}

/** A result's type badge: the registry's when the vocabulary knows it (null
 *  meaning none), else the first type by precedence whose topic it carries. */
export function typeOf(
  result: Pick<ExtensionSearchResult, "type" | "topics">,
  vocab: StoreVocabulary,
): StoreType | null {
  if (result.type === null) return null;
  if (typeof result.type === "string") {
    const known = vocab.types.find((t) => t.slug === result.type);
    if (known) return known;
  }
  const topics = topicSet(result.topics);
  return vocab.types.find((t) => topics.has(`safelight-${t.slug}`)) ?? null;
}

/** The groups under one category, in display order. */
export function groupsUnder(category: string, vocab: StoreVocabulary): StoreGroup[] {
  return (vocab.groups ?? []).filter((g) => g.category === category);
}

/** The results in one group, whatever their categories. */
export function inGroup<T extends Pick<ExtensionSearchResult, "groups">>(results: T[], slug: string): T[] {
  return results.filter((r) => r.groups?.includes(slug));
}

/** The results in one category, all of them for "all", or those with none for
 *  "other". */
export function inCategory<T extends Pick<ExtensionSearchResult, "categories" | "topics">>(
  results: T[],
  key: string,
  vocab: StoreVocabulary,
): T[] {
  if (key === ALL.slug) return results;
  return results.filter((r) => {
    const cats = categoriesOf(r, vocab);
    return key === OTHER.slug ? cats.length === 0 : cats.some((c) => c.slug === key);
  });
}

/** The page header for a Browse key: ALL, OTHER, a known category, or null. */
export function categoryInfo(key: string, vocab: StoreVocabulary): StoreCategory | null {
  if (key === ALL.slug) return ALL;
  if (key === OTHER.slug) return OTHER;
  return vocab.categories.find((c) => c.slug === key) ?? null;
}

const ownerOf = (fullName: string) => fullName.split("/")[0].toLowerCase();
type Popularity = Pick<ExtensionSearchResult, "stars" | "downloads">;
/** Most downloaded first; by stars where the downloads aren't known. */
export const byPopularity = (a: Popularity, b: Popularity) =>
  (b.downloads ?? 0) - (a.downloads ?? 0) || b.stars - a.stars;

/** The loaded results a result says it works with, in its order. */
export function worksWithOf<T extends Pick<ExtensionSearchResult, "fullName">>(
  result: Pick<ExtensionSearchResult, "worksWith">,
  results: T[],
): T[] {
  const byName = new Map(results.map((r) => [r.fullName.toLowerCase(), r]));
  return (result.worksWith ?? []).flatMap((repo) => byName.get(repo.toLowerCase()) ?? []);
}

export function moreFromAuthor<T extends Pick<ExtensionSearchResult, "fullName" | "stars" | "downloads">>(
  results: T[],
  fullName: string,
  limit: number,
): T[] {
  const self = fullName.toLowerCase();
  return results
    .filter((r) => ownerOf(r.fullName) === ownerOf(fullName) && r.fullName.toLowerCase() !== self)
    .sort(byPopularity)
    .slice(0, limit);
}

/** The others in one group: what to compare an extension with. */
export function moreInGroup<T extends Pick<ExtensionSearchResult, "fullName" | "stars" | "downloads" | "groups">>(
  results: T[],
  fullName: string,
  slug: string,
  limit: number,
): T[] {
  const self = fullName.toLowerCase();
  return inGroup(results, slug)
    .filter((r) => r.fullName.toLowerCase() !== self)
    .sort(byPopularity)
    .slice(0, limit);
}

export function moreInCategory<
  T extends Pick<ExtensionSearchResult, "fullName" | "stars" | "downloads" | "categories" | "topics">,
>(results: T[], fullName: string, slug: string, vocab: StoreVocabulary, limit: number): T[] {
  const self = fullName.toLowerCase();
  return inCategory(results, slug, vocab)
    .filter((r) => r.fullName.toLowerCase() !== self)
    .sort(byPopularity)
    .slice(0, limit);
}
