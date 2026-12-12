// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Search text the way people type it. A query is split into words, filler
// words are dropped, and each word also stands for the words that mean the
// same thing to the search that uses it (its concept groups). A word matches
// a whole word, the start of one, or one a typo or two away. The extension
// store (store-search.cjs) and Preferences (src/ui/preferences/search.ts)
// each bring their own concepts and filler words; spelling variants are
// shared. An ES module so the renderer can import it too; the main process
// require()s it.

/** Filler any search drops: words that say nothing about what is wanted. */
export const BASE_STOP_WORDS = Object.freeze(
  (
    "a an and any are be can do does for from how i im in into is it its let me my of on or " +
    "please some something that the this to too very want way what when where which with"
  ).split(" "),
);

// Canadian and American spellings of one word, for every search.
const SPELLINGS = [
  ["colour", "color"],
  ["grey", "gray"],
  ["greyscale", "grayscale"],
  ["centre", "center"],
  ["organise", "organize"],
  ["colourise", "colorise", "colorize", "colourize"],
  ["equaliser", "equalizer"],
  ["harmoniser", "harmonizer"],
  ["catalogue", "catalog"],
  ["licence", "license"],
  ["neighbour", "neighbor"],
];

const SYNONYM_WEIGHT = 0.6;
const QUALITY = { exact: 1, prefix: 0.75, typo: 0.6 };
// A word this short leaves no room for a typo that isn't another word.
const MIN_TYPO_LENGTH = 4;

const fold = (s) =>
  String(s)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

// Chinese and Japanese write without spaces, so each of their characters is a
// word of its own; any other run of letters and digits is one word.
const IDEOGRAPH = String.raw`\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}`;
const LETTER = String.raw`(?:(?![${IDEOGRAPH}])[\p{L}\p{N}])`;
const WORD = new RegExp(String.raw`[${IDEOGRAPH}]|${LETTER}+(?:[&']${LETTER}+)*`, "gu");
const ONE_WORD = new RegExp(String.raw`^${LETTER}+$`, "u");

export const words = (s) => fold(s).match(WORD) || [];

// Close enough that "tones" finds "tone" and "sharpening" finds "sharpen";
// both sides of a comparison go through it, so the cut only has to agree.
export function stem(w) {
  if (w.length > 5 && w.endsWith("ing")) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith("ed")) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}

const typoLimit = (w) => (w.length >= 8 ? 2 : w.length >= MIN_TYPO_LENGTH ? 1 : 0);

/** Edits (insert, delete, substitute, swap two neighbours) between `a` and
 *  `b`, or anything over `limit` once it is certain to pass it. */
export function editDistance(a, b, limit) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let prevPrev = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let d = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        d = Math.min(d, prevPrev[j - 2] + 1);
      row.push(d);
      if (d < rowMin) rowMin = d;
    }
    if (rowMin > limit) return limit + 1;
    prevPrev = prev;
    prev = row;
  }
  return prev[b.length];
}

// How well query word `q` matches word `w`, both stemmed, from 0 to 1. A
// concept's own words match whole words only: they are spelled right, and
// the start of another word or a near miss ("map" in "mapping", "cool" for
// "tool") is a different word.
function quality(q, w, typed) {
  if (q === w) return QUALITY.exact;
  if (!typed) return 0;
  if (q.length >= 3 && w.startsWith(q)) return QUALITY.prefix;
  const limit = Math.min(typoLimit(q), typoLimit(w));
  if (limit > 0 && editDistance(q, w, limit) <= limit) return QUALITY.typo;
  return 0;
}

const stemGroups = (groups) => groups.map((g) => [...new Set(g.flatMap(words).map(stem))]);
const SPELLING_GROUPS = stemGroups(SPELLINGS);

// The words a query word searches for, each with its weight: itself, then its
// concept groups' words. A misspelled word takes the groups of the concept
// word it is a typo of ("nosie" → noise), unless it is itself one of the
// `known` words being searched.
function alternatives(q, groups, known) {
  const out = new Map([[q, 1]]);
  const exact = !!known && known.has(q);
  for (const group of groups) {
    const hit = group.some((c) => c === q || (!exact && quality(q, c, true) === QUALITY.typo));
    if (!hit) continue;
    for (const c of group) if (!out.has(c)) out.set(c, SYNONYM_WEIGHT);
  }
  return out;
}

/** A query ready to match many texts, or null when it holds no words.
 *  `knownWords` (stemmed) are the words being searched, when known up front. */
export function prepareQuery(query, { stopWords = BASE_STOP_WORDS, concepts = [], knownWords = null } = {}) {
  const typed = fold(query).trim();
  const all = words(typed);
  if (all.length === 0) return null;
  const stop = stopWords instanceof Set ? stopWords : new Set(stopWords);
  const meaningful = all.filter((w) => !stop.has(w) && !stop.has(stem(w)));
  const tokens = [...new Set((meaningful.length > 0 ? meaningful : all).map(stem))];
  const groups = [...SPELLING_GROUPS, ...stemGroups(concepts)];
  return {
    typed,
    // One plain word is scored word by word; a substring hit only keeps it
    // listed, or "sharpn" would rank "sharpness" over "sharpen".
    oneWord: ONE_WORD.test(typed),
    phrase: meaningful.length > 1 ? meaningful.join(" ") : "",
    tokens: tokens.map((t) => alternatives(t, groups, knownWords)),
  };
}

/** Text split into the stemmed words matching reads, with the folded text
 *  for substring checks; build it once per text searched many times. */
export function indexText(texts) {
  const raw = texts.filter(Boolean).map(fold);
  return { raw, words: [...new Set(raw.flatMap(words).map(stem))] };
}

/** How `prepared` matches texts in fields of different weight: per query
 *  word whether it matched (`hits`) and the best weighted quality of each
 *  (summed in `score`), whether the query as typed is a substring of one
 *  (`typedHit`) and whether its meaningful words appear in a row
 *  (`phraseHit`). */
export function matchFields(prepared, fields) {
  const typedHit = fields.some((f) => f.index.raw.some((s) => s.includes(prepared.typed)));
  const phraseHit =
    !!prepared.phrase &&
    fields.some((f) => f.index.raw.some((s) => words(s).join(" ").includes(prepared.phrase)));
  const hits = [];
  let score = 0;
  for (const options of prepared.tokens) {
    let best = 0;
    for (const [alt, weight] of options)
      for (const f of fields)
        for (const w of f.index.words) {
          const s = weight * f.weight * quality(alt, w, weight === 1);
          if (s > best) best = s;
        }
    hits.push(best > 0);
    score += best;
  }
  return { hits, score, typedHit, phraseHit };
}

/** How many of a query's `count` words a match must cover on its own merits:
 *  all of them, or all but one from three words up. */
export const wordsNeeded = (count) => (count >= 3 ? count - 1 : count);
