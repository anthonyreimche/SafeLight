// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The Preferences search's words: the filler a request about settings comes
// with, and everyday words beside the ones settings use. Matching itself is
// electron/text-search.mjs, which the extension store's search uses too. A
// setting matches when its own text matches one of the query's words and,
// with its section's name and synonyms, all of them (all but one from three
// words up), so "library grid" finds Library's grid size.

import {
  BASE_STOP_WORDS,
  indexText,
  matchFields,
  prepareQuery,
  wordsNeeded,
  type PreparedQuery,
  type TextIndex,
} from "../../../electron/text-search.mjs";

export type PrefQuery = PreparedQuery;
export type { TextIndex };

const STOP_WORDS = [
  ...BASE_STOP_WORDS,
  ..."change changing set setting settings option options turn switch toggle enable disable preference preferences safelight app make get need".split(
    " ",
  ),
];

const CONCEPTS = [
  ["bigger", "larger", "smaller", "size", "scale", "enlarge"],
  ["dark", "theme", "appearance"],
  ["font", "typeface"],
  ["keyboard", "shortcut", "hotkey", "keybinding", "binding"],
  ["cache", "storage", "disk"],
  ["gpu", "graphics"],
  ["startup", "launch"],
  ["update", "upgrade"],
  ["thumbnail", "preview", "thumb"],
  ["catalogue", "database"],
  ["jpeg", "jpg"],
  ["delete", "remove", "trash"],
  ["monitor", "display", "screen"],
  ["slow", "lag", "laggy", "sluggish", "performance", "speed"],
  ["location", "gps", "geotag"],
  ["metadata", "exif"],
  ["quality", "compression"],
  ["overwrite", "replace", "exists"],
  ["layout", "workspace", "dock"],
  ["plugin", "extension", "addon"],
  ["surround", "background"],
  ["sort", "order"],
  ["legal", "licence"],
  ["bug", "feedback", "report", "issue"],
];

/** The search box's text ready to match settings, or null with no words. */
export const preparePrefQuery = (query: string): PrefQuery | null =>
  prepareQuery(query, { stopWords: STOP_WORDS, concepts: CONCEPTS });

/** Whether a setting's texts match `query`, its section's `context` helping. */
export function prefTextMatches(
  query: PrefQuery,
  texts: readonly (string | undefined)[],
  context: TextIndex | null = null,
): boolean {
  const own = matchFields(query, [{ weight: 1, index: indexText(texts) }]);
  if (own.typedHit) return true;
  if (!own.hits.some(Boolean)) return false;
  const lent = context ? matchFields(query, [{ weight: 1, index: context }]).hits : [];
  const covered = own.hits.filter((hit, i) => hit || lent[i]).length;
  return covered >= wordsNeeded(query.tokens.length);
}

export const sectionContext = (label: string, keywords: readonly string[]): TextIndex =>
  indexText([label, ...keywords]);
