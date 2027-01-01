// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A translation someone sends in, judged for a place in Safelight itself: a new
// language, or corrections to one it has. The website shows what this finds, and
// the workflow for translations makes a pull request of it. Safelight's texts are
// handed in, read from the repository.

import type { Message } from "./format";
import { sameMessage, type LanguageFile, type ShippedTexts } from "./language-file";
import type { ShippedLanguage } from "./language-list";
import { reviewLanguage, type LanguageReview, type OwnTexts } from "./language-review";

/** How much of Safelight's own texts a new language needs to come with it. */
export const SHIPS_FROM = 0.8;

/** A text that goes in. */
export interface SentText {
  from: keyof OwnTexts;
  key: string;
  english: Message;
  /** What Safelight says now, when it says something. */
  before?: Message;
  after: Message;
}

export interface SentTranslation {
  /** The language's line in the list, when Safelight comes with it. */
  language: ShippedLanguage | undefined;
  review: LanguageReview;
  texts: readonly SentText[];
  /** How many of them say just what the English says. */
  sameAsEnglish: number;
  /** How many more texts a new language needs, or 0. */
  needed: number;
}

const ownValue = (texts: ShippedTexts, key: string): Message | undefined => (Object.hasOwn(texts, key) ? texts[key] : undefined);

/** Judge `file` for a place beside `english`. `has` is what Safelight says in that
 *  language now, when it comes with it. A text translated from English that has
 *  changed since is left out. */
export function judgeSent(
  file: LanguageFile,
  english: OwnTexts,
  has?: { language: ShippedLanguage; texts: OwnTexts },
): SentTranslation {
  const review = reviewLanguage(file, english, has !== undefined);
  const texts = review.own.flatMap(({ from, key, state, message, english: source }): SentText[] => {
    if (message === undefined || state === "changed") return [];
    const before = has && ownValue(has.texts[from], key);
    if (before !== undefined && sameMessage(before, message)) return [];
    return [{ from, key, english: source, ...(before === undefined ? {} : { before }), after: message }];
  });
  return {
    language: has?.language,
    review,
    texts,
    sameAsEnglish: texts.filter((text) => sameMessage(text.after, text.english)).length,
    needed: has ? 0 : Math.max(0, Math.ceil(review.total * SHIPS_FROM) - review.done),
  };
}
