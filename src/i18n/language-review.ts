// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A whole language file, judged against the texts Safelight has: what it gives for
// each, and how complete that makes it. The app, the website and the workflow for
// translations sent in all ask here, so they count and refuse the same texts.

import type { Message } from "./format";
import { reviewText, type LanguageEntries, type LanguageFile, type ReviewedText, type ShippedTexts, type TextProblem } from "./language-file";

/** Safelight's own texts in one language: the interface's, and the main process's. */
export interface OwnTexts {
  texts: ShippedTexts;
  systemTexts: ShippedTexts;
}

/** What a file gives for one of Safelight's own texts. */
export interface OwnText extends ReviewedText {
  from: keyof OwnTexts;
  key: string;
  english: Message;
}

export interface RefusedText {
  /** The extension it belongs to, or null for Safelight's own. */
  extension: string | null;
  key: string;
  problem: TextProblem;
}

export interface LanguageReview {
  /** Safelight's own texts; of corrections, only those the file has. */
  own: readonly OwnText[];
  /** How many texts of its own Safelight has. */
  total: number;
  /** Translated from the English Safelight has now; of corrections, those to
   *  extensions' texts too. */
  done: number;
  missing: number;
  /** Translated from an English that has changed since. */
  changed: number;
  refused: readonly RefusedText[];
}

const entryOf = (entries: LanguageEntries, key: string) => (Object.hasOwn(entries, key) ? entries[key] : undefined);

/** Judge `file` against `english`. With `corrects`, it changes a language
 *  Safelight comes with, so a text it doesn't have isn't missing. */
export function reviewLanguage(file: LanguageFile, english: OwnTexts, corrects: boolean): LanguageReview {
  const own: OwnText[] = [];
  const refused: RefusedText[] = [];
  const counts = { done: 0, missing: 0, changed: 0, refused: 0 };

  for (const from of ["texts", "systemTexts"] as const)
    for (const [key, source] of Object.entries(english[from])) {
      const entry = entryOf(file[from], key);
      if (source === undefined || (corrects && !entry)) continue;
      const reviewed = reviewText(source, entry, file.code);
      // The main process has no plural forms.
      const text: ReviewedText =
        from === "systemTexts" && typeof reviewed.message === "object" ? { state: "refused", problem: { kind: "shape" } } : reviewed;
      counts[text.state]++;
      if (text.problem) refused.push({ extension: null, key, problem: text.problem });
      own.push({ ...text, from, key, english: source });
    }

  for (const [extension, entries] of Object.entries(file.extensions))
    for (const [key, entry] of Object.entries(entries)) {
      const { state, problem } = reviewText(entry.english, entry, file.code);
      if (problem) refused.push({ extension, key, problem });
      if (corrects && state === "done") counts.done++;
    }

  return {
    own,
    total: Object.keys(english.texts).length + Object.keys(english.systemTexts).length,
    done: counts.done,
    missing: counts.missing,
    changed: counts.changed,
    refused,
  };
}
