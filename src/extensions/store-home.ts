// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What the Extensions store's home page picks to show.

import { byPopularity, inCategory } from "./store-categories";
import { tilePictures } from "./tile-media";
import type { ExtensionSearchResult, StoreVocabulary } from "./types";

export const FEATURED_PER_PAGE = 3;
const FEATURED_PAGES = 3;
const PICTURES_PER_CATEGORY = 4;

const WEEK_MS = 7 * 86_400_000;
/** 1970 began on a Thursday; weeks here start on Monday, UTC. */
const FIRST_MONDAY_MS = 4 * 86_400_000;

const RICHNESS = { clip: 0, shot: 1, thumbnail: 2, avatar: 3 } as const;

/** Featured, in pages of three: the extensions that show the most of
 *  themselves, the most installed first. When more have a clip or a screenshot
 *  than the pages hold, the ones shown move on by a page every week. */
export function featuredPages(results: readonly ExtensionSearchResult[], now: number): ExtensionSearchResult[][] {
  const richness = (r: ExtensionSearchResult) => RICHNESS[tilePictures(r)[0].kind];
  const sorted = [...results].sort((a, b) => richness(a) - richness(b) || byPopularity(a, b));
  const size = FEATURED_PER_PAGE * FEATURED_PAGES;
  const showing = sorted.filter((r) => richness(r) <= RICHNESS.shot);
  const week = Math.floor((now - FIRST_MONDAY_MS) / WEEK_MS);
  const from = showing.length > size ? (week * FEATURED_PER_PAGE) % showing.length : 0;
  const shown = from > 0 ? [...showing.slice(from), ...showing.slice(0, from)] : sorted;
  return Array.from({ length: Math.ceil(Math.min(shown.length, size) / FEATURED_PER_PAGE) }, (_, i) =>
    shown.slice(i * FEATURED_PER_PAGE, Math.min((i + 1) * FEATURED_PER_PAGE, size)),
  );
}

/** Up to four thumbnails for each category's tile, by slug: its most installed
 *  extensions', preferring those no tile before it shows. A category whose
 *  extensions have none is left out. */
export function categoryPictures(
  results: readonly ExtensionSearchResult[],
  vocab: StoreVocabulary,
): Map<string, string[]> {
  const pictured = results.filter((r) => r.thumbnail?.custom).sort(byPopularity);
  const used = new Set<string>();
  const out = new Map<string, string[]>();
  for (const { slug } of vocab.categories) {
    const urls = inCategory(pictured, slug, vocab).map((r) => r.thumbnail!.url);
    const own = [...urls.filter((u) => !used.has(u)), ...urls.filter((u) => used.has(u))].slice(0, PICTURES_PER_CATEGORY);
    own.forEach((u) => used.add(u));
    if (own.length > 0) out.set(slug, own);
  }
  return out;
}
