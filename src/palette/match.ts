// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// How well a palette row matches what was typed. Each word typed has to be
// found in the row: as it stands, or as the starts of its words ("gtl" for "Go
// to Library", "dsc412" for DSC_0412). A looser match, letters skipped or a
// typo, only counts when nothing matches closely.

import { fuzzyScore } from "@/search/fuzzy";
import { prefTextMatches, preparePrefQuery } from "@/ui/preferences/search";

/** What a row is searched by. */
export interface Searchable {
  /** The name shown. */
  title: string;
  /** The name it also goes by: its English one, or a console command's verb. */
  alias?: string;
  /** Where it belongs, shown beside the title. */
  where: string;
  /** Words that find it without showing. */
  terms?: string;
}

export interface Match {
  score: number;
  /** The title's letters that matched, for marking them. */
  marks: number[];
  /** The alias matched better than the title, so it should show. */
  byAlias: boolean;
}

/** `text` in lower case without accents, letter for letter, so places in it are
 *  places in the original. */
export function fold(text: string): string {
  const lower = text.toLowerCase();
  if (lower.length !== text.length) return text;
  return /[^\x00-\x7f]/.test(lower) ? Array.from({ length: lower.length }, (_, i) => bare(lower[i])).join("") : lower;
}

const bare = (letter: string): string => letter.normalize("NFD")[0];

/** The words typed; a path is its folders' names. */
export const queryWords = (query: string): string[] => fold(query).split(/[\s/\\]+/).filter(Boolean);

const isLetter = (c: string) => /\p{L}/u.test(c);
const isDigit = (c: string) => c >= "0" && c <= "9";

/** Whether a word starts at `i`: after a space or a mark, at a capital inside
 *  a name, or at a number's first digit past its leading zeros. */
function startsWord(text: string, i: number): boolean {
  if (i === 0) return true;
  const [before, at] = [text[i - 1], text[i]];
  if (isDigit(at)) {
    if (!isDigit(before)) return true;
    if (before !== "0") return false;
    let k = i - 1;
    while (k >= 0 && text[k] === "0") k--;
    return k < 0 || !isDigit(text[k]);
  }
  if (!isLetter(at)) return false;
  return !isLetter(before) || (before === before.toLowerCase() && at !== at.toLowerCase());
}

/** Where `word` runs through `text` from word start to word start, or null.
 *  `folded` is fold(text). */
function acrossWords(word: string, text: string, folded: string): number[] | null {
  const dead = new Set<number>();
  const at: number[] = [];
  const place = (n: number, i: number): boolean => {
    at[n] = i;
    if (n === word.length - 1) return true;
    const key = n * text.length + i;
    if (dead.has(key)) return false;
    if (folded[i + 1] === word[n + 1] && place(n + 1, i + 1)) return true;
    for (let j = i + 2; j < text.length; j++) {
      if (folded[j] === word[n + 1] && startsWord(text, j) && place(n + 1, j)) return true;
    }
    dead.add(key);
    return false;
  };
  for (let i = 0; i < text.length; i++) {
    if (folded[i] === word[0] && startsWord(text, i) && place(0, i)) return at;
  }
  return null;
}

const FROM_START = 100;
const WORD_START = 80;
const ACROSS_WORDS = 60;
const INSIDE = 45;

/** What `text` is worth when a word of it starts with `word`. */
function besideScore(word: string, text: string | undefined, worth: number): number {
  if (text === undefined) return 0;
  const folded = fold(text);
  for (let i = folded.indexOf(word); i >= 0; i = folded.indexOf(word, i + 1)) if (startsWord(text, i)) return WORD_START * worth;
  return 0;
}

/** How well `word` matches a name, with the places that do. A single letter
 *  only matches where a word starts; it is in nearly everything. */
function wordScore(word: string, text: string, folded: string): { score: number; at: number[] } | null {
  let inside = -1;
  for (let i = folded.indexOf(word); i >= 0; i = folded.indexOf(word, i + 1)) {
    if (startsWord(text, i)) return { score: i === 0 ? FROM_START : WORD_START, at: run(i, word.length) };
    if (inside < 0) inside = i;
  }
  const across = word.length > 1 ? acrossWords(word, text, folded) : null;
  if (across) return { score: ACROSS_WORDS, at: across };
  return inside >= 0 && word.length > 1 ? { score: INSIDE, at: run(inside, word.length) } : null;
}

const run = (from: number, length: number): number[] => Array.from({ length }, (_, i) => from + i);

// What a word is worth found somewhere other than the name shown.
const ALIAS = 0.95;
const WHERE = 0.5;
const TERMS = 0.35;

/** A close match of every word in `item`, or null. */
export function closeMatch(words: readonly string[], item: Searchable): Match | null {
  const title = fold(item.title);
  const alias = item.alias === undefined ? "" : fold(item.alias);
  const marks: number[] = [];
  let score = 0;
  let byAlias = false;
  for (const word of words) {
    const shown = wordScore(word, item.title, title);
    const other = item.alias === undefined ? null : wordScore(word, item.alias, alias);
    const best = Math.max(shown?.score ?? 0, (other?.score ?? 0) * ALIAS);
    if (best > 0) {
      score += best;
      if (shown && shown.score >= (other?.score ?? 0) * ALIAS) marks.push(...shown.at);
      else byAlias = true;
      continue;
    }
    const beside = besideScore(word, item.where, WHERE) || besideScore(word, item.terms, TERMS);
    if (beside === 0) return null;
    score += beside;
  }
  // Of two names that match alike, the shorter is more of a match.
  return { score: score / words.length - Math.min(item.title.length, 60) * 0.1, marks, byAlias };
}

/** The least fuzzyScore a letter typed has to bring: letters scattered through
 *  a name bring about one each, and any long name has those. */
const PER_LETTER = 4;

/** A matcher that takes skipped letters and typos, for when closeMatch finds
 *  nothing. */
export function looseMatcher(query: string): (item: Searchable) => Match | null {
  const typed = fold(query).trim();
  const words = preparePrefQuery(query);
  return (item) => {
    const hit = fuzzyScore(typed, fold(item.title));
    if (hit && hit.score >= typed.length * PER_LETTER) return { score: hit.score, marks: hit.positions, byAlias: false };
    const other = item.alias === undefined ? null : fuzzyScore(typed, fold(item.alias));
    if (other && other.score >= typed.length * PER_LETTER) return { score: other.score, marks: [], byAlias: true };
    if (words && prefTextMatches(words, [item.title, item.alias, item.terms])) return { score: 0, marks: [], byAlias: false };
    return null;
  };
}
