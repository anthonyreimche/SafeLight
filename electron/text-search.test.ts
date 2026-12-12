// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { describe, expect, it } from "vitest";
import { editDistance, indexText, matchFields, prepareQuery, wordsNeeded } from "./text-search.mjs";

const hits = (query: string, text: string, concepts: string[][] = []) => {
  const prepared = prepareQuery(query, { concepts });
  if (!prepared) throw new Error("no words");
  return matchFields(prepared, [{ weight: 1, index: indexText([text]) }]).hits;
};

describe("editDistance", () => {
  it("counts a swapped pair as one edit", () => {
    expect(editDistance("noise", "nosie", 2)).toBe(1);
    expect(editDistance("heal", "heal", 2)).toBe(0);
    expect(editDistance("crop", "drop", 2)).toBe(1);
  });

  it("stops past the limit", () => {
    expect(editDistance("sharpen", "lightroom", 2)).toBeGreaterThan(2);
  });
});

describe("prepareQuery", () => {
  it("has nothing to search without words", () => {
    expect(prepareQuery("  ")).toBeNull();
    expect(prepareQuery("--")).toBeNull();
  });

  it("drops filler words, unless nothing else is left", () => {
    expect(prepareQuery("how do I change the theme", { stopWords: ["how", "do", "i", "the", "change"] })?.tokens).toHaveLength(1);
    expect(prepareQuery("the")?.tokens).toHaveLength(1);
  });
});

describe("matchFields", () => {
  it("matches whole words, word starts and typos", () => {
    expect(hits("theme", "Theme")).toEqual([true]);
    expect(hits("them", "Theme")).toEqual([true]);
    expect(hits("thmee", "Theme")).toEqual([true]);
    expect(hits("zebra", "Theme")).toEqual([false]);
  });

  it("matches a concept's words exactly, and either spelling of a word", () => {
    expect(hits("bigger", "Interface scale", [["bigger", "scale"]])).toEqual([true]);
    expect(hits("bigger", "Show the scalebar", [["bigger", "scale"]])).toEqual([false]);
    expect(hits("color", "Colour space")).toEqual([true]);
  });
});

describe("wordsNeeded", () => {
  it("lets a query of three words or more miss one", () => {
    expect([1, 2, 3, 4].map(wordsNeeded)).toEqual([1, 2, 2, 3]);
  });
});

// The interface speaks French, German and Chinese too (#326), so their words
// must be searchable in Preferences.
describe("other languages", () => {
  it("keeps letters beyond a to z inside one word", () => {
    expect(hits("größe", "Größe der Vorschau")).toEqual([true]);
    expect(hits("aperçus", "Aperçus de la grille")).toEqual([true]);
    expect(hits("apercus", "Aperçus de la grille")).toEqual([true]);
  });

  it("finds Chinese by its characters, which come without spaces", () => {
    expect(prepareQuery("缩放")).not.toBeNull();
    expect(hits("缩放", "界面缩放")).toEqual([true, true]);
    expect(hits("界面", "界面缩放")).toEqual([true, true]);
    expect(hits("导出", "界面缩放")).toEqual([false, false]);
  });

  it("splits Chinese from Latin letters it touches", () => {
    expect(hits("raw", "RAW缓存")).toEqual([true]);
    expect(hits("缓存", "RAW缓存")).toEqual([true, true]);
  });
});
