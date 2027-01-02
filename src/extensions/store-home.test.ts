// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { describe, expect, it } from "vitest";
import type { ExtensionSearchResult, StoreVocabulary } from "./types";
import { categoryPictures, FEATURED_PER_PAGE, featuredPages } from "./store-home";

const DAY = 86_400_000;
const MONDAY = Date.UTC(2027, 0, 4);

const ext = (name: string, more: Partial<ExtensionSearchResult> = {}): ExtensionSearchResult => ({
  fullName: `ann/${name}`,
  description: null,
  stars: 0,
  updatedAt: "",
  ...more,
});
const names = (pages: ExtensionSearchResult[][]) => pages.map((p) => p.map((r) => r.fullName.slice(4)));
const icon = { url: "https://a.example/icon.webp", custom: true };

describe("featuredPages", () => {
  it("puts what shows the most first, then the most installed", () => {
    const plain = ext("plain", { downloads: 900 });
    const pictured = ext("pictured", { downloads: 5, thumbnail: icon });
    const shot = ext("shot", { downloads: 1, shot: "https://a.example/s.png" });
    const clip = ext("clip", { downloads: 2, clip: "https://a.example/c.webp" });
    const clip2 = ext("clip2", { downloads: 9, clip: "https://a.example/d.webp" });
    expect(names(featuredPages([plain, pictured, shot, clip, clip2], MONDAY))).toEqual([
      ["clip2", "clip", "shot"],
      ["pictured", "plain"],
    ]);
  });

  it("gives three pages, and moves on by a page each week when more have something to show", () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      ext(`c${i}`, { downloads: 100 - i, clip: `https://a.example/${i}.webp` }),
    );
    const week = (n: number) => names(featuredPages(many, MONDAY + n * 7 * DAY)).flat();
    expect(week(0)).toHaveLength(3 * FEATURED_PER_PAGE);
    expect(names(featuredPages(many, MONDAY + 6 * DAY)).flat()).toEqual(week(0));
    expect(week(1)).toEqual([...week(0).slice(FEATURED_PER_PAGE), expect.any(String), expect.any(String), expect.any(String)]);
    expect(week(4)).toEqual(week(0));
  });

  it("has no page when there is nothing to feature", () => {
    expect(featuredPages([], MONDAY)).toEqual([]);
  });
});

describe("categoryPictures", () => {
  const vocab: StoreVocabulary = {
    categories: [
      { slug: "tone", label: "Tone", description: "" },
      { slug: "detail", label: "Detail", description: "" },
      { slug: "empty", label: "Empty", description: "" },
    ],
    types: [],
  };
  const own = (name: string, categories: string[], downloads: number, custom = true) =>
    ext(name, { categories, downloads, thumbnail: { url: `${name}.webp`, custom } });

  it("gives each category its most installed pictures, none shown twice while others are left", () => {
    const pictures = categoryPictures(
      [
        own("crop", ["tone", "detail"], 90),
        own("curve", ["tone"], 80),
        own("heal", ["detail"], 70),
        own("face", ["detail"], 60, false),
      ],
      vocab,
    );
    expect(pictures.get("tone")).toEqual(["crop.webp", "curve.webp"]);
    // Crop comes last for Detail, as Tone shows it already; an avatar never does.
    expect(pictures.get("detail")).toEqual(["heal.webp", "crop.webp"]);
    expect(pictures.has("empty")).toBe(false);
  });
});
