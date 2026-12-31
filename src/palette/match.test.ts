// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { describe, expect, it } from "vitest";
import { closeMatch, fold, looseMatcher, queryWords, type Searchable } from "./match";

const row = (title: string, over: Partial<Searchable> = {}): Searchable => ({ title, where: "", ...over });

/** The titles that match, best first. */
function found(query: string, items: Searchable[]): string[] {
  const words = queryWords(query);
  return items
    .flatMap((item) => {
      const match = closeMatch(words, item);
      return match ? [{ title: item.title, score: match.score }] : [];
    })
    .sort((a, b) => b.score - a.score)
    .map((hit) => hit.title);
}

describe("closeMatch", () => {
  it("puts a name that starts with the word before one that holds it", () => {
    expect(found("stack", [row("Unstack"), row("Select stack"), row("Stack")])).toEqual(["Stack", "Select stack", "Unstack"]);
  });

  it("takes the words in any order", () => {
    expect(found("library go", [row("Go to Library"), row("Go to Develop")])).toEqual(["Go to Library"]);
  });

  it("takes the starts of words run together", () => {
    expect(found("gtl", [row("Go to Library"), row("Toggle clipping")])).toEqual(["Go to Library"]);
    expect(found("tonecu", [row("Tone Curve"), row("Tone Equalizer")])).toEqual(["Tone Curve"]);
  });

  it("finds a photo by its number without the marks and zeros between", () => {
    expect(found("dsc412", [row("DSC_0412.NEF"), row("DSC_4120.NEF"), row("DSC_1412.NEF")])).toEqual(["DSC_0412.NEF", "DSC_4120.NEF"]);
    expect(found("412", [row("DSC_0412.NEF"), row("DSC_0998.NEF")])).toEqual(["DSC_0412.NEF"]);
  });

  it("doesn't match letters scattered through a name", () => {
    expect(found("beach", [row("Rebuild every cached thumbnail")])).toEqual([]);
  });

  it("matches the English name too, and says that is what matched", () => {
    const item = row("Rückgängig", { alias: "Undo edit" });
    expect(closeMatch(queryWords("undo"), item)?.byAlias).toBe(true);
    expect(closeMatch(queryWords("rück"), item)?.byAlias).toBe(false);
  });

  it("matches without the accents", () => {
    expect(found("ecretage", [row("Afficher l'écrêtage")])).toEqual(["Afficher l'écrêtage"]);
    expect(fold("Écrêtage")).toBe("ecretage");
  });

  it("matches Chinese anywhere in the name", () => {
    expect(found("缩略图", [row("缩小缩略图")])).toEqual(["缩小缩略图"]);
  });

  it("lets where a thing belongs narrow the name, for less than the name counts", () => {
    const items = [row("Classic", { where: "Layout" }), row("Classic", { where: "Theme" }), row("Layout")];
    expect(found("classic layout", items)).toEqual(["Classic"]);
    expect(found("layout", items)[0]).toBe("Layout");
  });

  it("takes no letters run together from words that don't show", () => {
    const item = row("Interface", { where: "Preferences", terms: "surround theme accent colour" });
    expect(closeMatch(queryWords("stac"), item)).toBeNull();
    expect(closeMatch(queryWords("accent"), item)).not.toBeNull();
  });

  it("marks the letters that matched", () => {
    expect(closeMatch(queryWords("curve"), row("Tone Curve"))?.marks).toEqual([5, 6, 7, 8, 9]);
    expect(closeMatch(queryWords("tc"), row("Tone Curve"))?.marks).toEqual([0, 5]);
  });
});

describe("looseMatcher", () => {
  it("forgives a skipped letter and a typo", () => {
    expect(looseMatcher("vnette")(row("Vignette"))).not.toBeNull();
    expect(looseMatcher("vignete")(row("Vignette"))).not.toBeNull();
    expect(looseMatcher("sharpning")(row("Capture sharpening"))).not.toBeNull();
  });

  it("still passes over a name the letters are only scattered through", () => {
    expect(looseMatcher("beach")(row("Rebuild every cached thumbnail"))).toBeNull();
  });
});
