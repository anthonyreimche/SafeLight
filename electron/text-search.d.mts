// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

export const BASE_STOP_WORDS: readonly string[];

export interface PreparedQuery {
  typed: string;
  oneWord: boolean;
  phrase: string;
  tokens: Map<string, number>[];
}

export interface TextIndex {
  raw: string[];
  words: string[];
}

export interface SearchField {
  weight: number;
  index: TextIndex;
}

export interface FieldsMatch {
  hits: boolean[];
  score: number;
  typedHit: boolean;
  phraseHit: boolean;
}

export function words(s: string): string[];
export function stem(w: string): string;
export function editDistance(a: string, b: string, limit: number): number;
export function prepareQuery(
  query: string,
  options?: {
    stopWords?: readonly string[] | ReadonlySet<string>;
    concepts?: readonly (readonly string[])[];
    knownWords?: ReadonlySet<string> | null;
  },
): PreparedQuery | null;
export function indexText(texts: readonly (string | null | undefined)[]): TextIndex;
export function matchFields(prepared: PreparedQuery, fields: readonly SearchField[]): FieldsMatch;
export function wordsNeeded(count: number): number;
