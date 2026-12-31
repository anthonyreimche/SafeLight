// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Subsequence matching with a score, for lists a person types into: the
// command palette and the `safelight` prompt's pickers. Free of the DOM.

const isBoundary = (text: string, i: number): boolean => i === 0 || /[\s/\\_.\-]/.test(text[i - 1]) || (/[a-z]/.test(text[i - 1]) && /[A-Z]/.test(text[i]));

/** A subsequence match of `query` in `text`, scored: word starts and runs count most; null when it doesn't match. */
export function fuzzyScore(query: string, text: string): { score: number; positions: number[] } | null {
  if (query === "") return { score: 0, positions: [] };
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  const positions: number[] = [];
  let score = 0;
  let from = 0;
  for (const ch of q) {
    // Prefer the next word start holding this letter, else the next letter.
    let at = -1;
    for (let i = from; i < t.length; i++) {
      if (t[i] !== ch) continue;
      if (at < 0) at = i;
      if (isBoundary(text, i)) { at = i; break; }
      if (positions.length > 0 && i === positions[positions.length - 1] + 1) break;
    }
    if (at < 0) return null;
    const previous = positions[positions.length - 1];
    score += 1;
    if (isBoundary(text, at)) score += 8;
    if (previous !== undefined && at === previous + 1) score += 5;
    if (previous !== undefined) score -= Math.min(3, at - previous - 1) * 0.5;
    else score -= Math.min(at, 10) * 0.2;
    positions.push(at);
    from = at + 1;
  }
  return { score: score - text.length * 0.01, positions };
}
