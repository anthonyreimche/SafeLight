// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { describe, expect, it } from "vitest";
import { searchCatalogue } from "./store-search.cjs";

const entry = (fullName: string, over: Record<string, unknown> = {}) => ({
  fullName,
  description: null,
  topics: ["safelight-extension"],
  ...over,
});

const CATALOGUE = [
  entry("me/Skin-Tone-Brush", {
    name: "Skin Tone Brush",
    description: "Frequency separation for Safelight",
    keywords: ["skin", "skin smoothing", "retouch", "portrait", "blemish"],
  }),
  entry("me/Tone-Curve", { name: "Tone Curve", keywords: ["tone curve", "curves", "contrast"] }),
  entry("me/Heal", { name: "Heal", keywords: ["heal", "clone", "spot removal", "dust", "blemish"] }),
  entry("me/Advanced-Denoise-Tools", {
    name: "Advanced Denoise",
    description: "Wavelet, bilateral and more",
    keywords: ["denoise", "noise-reduction", "wavelet"],
  }),
  entry("me/Crop", { name: "Crop & Straighten", keywords: ["crop", "straighten", "level"] }),
  entry("me/White-Balance", {
    name: "White Balance",
    keywords: ["white balance", "temperature", "tint", "kelvin"],
  }),
  entry("me/Colour-Grading", { name: "Colour Grading", keywords: ["colour grading", "split toning"] }),
  entry("me/Sharpen-Edges", { name: "Sharpen Edges", keywords: ["sharpen", "sharpening", "edges"] }),
  entry("me/XMP-Tools", { name: "XMP Tools", description: "XMP Read/Write Support", keywords: ["xmp", "sidecar", "lightroom"] }),
];

const names = (list: { fullName: string }[]) => list.map((i) => i.fullName.split("/")[1]);

describe("searchCatalogue", () => {
  it("returns everything for an empty query", () => {
    expect(searchCatalogue(CATALOGUE, "   ")).toBe(CATALOGUE);
  });

  it("answers a plain-language request, best match first", () => {
    const found = names(searchCatalogue(CATALOGUE, "fix skin tone"));
    expect(found[0]).toBe("Skin-Tone-Brush");
    expect(found).not.toContain("Crop");
  });

  it("forgives typos", () => {
    expect(names(searchCatalogue(CATALOGUE, "nosie"))).toEqual(["Advanced-Denoise-Tools"]);
    expect(names(searchCatalogue(CATALOGUE, "straigten"))[0]).toBe("Crop");
    expect(names(searchCatalogue(CATALOGUE, "lightrom"))).toEqual(["XMP-Tools"]);
  });

  it("matches part of a word as you type", () => {
    expect(names(searchCatalogue(CATALOGUE, "sharp"))).toEqual(["Sharpen-Edges"]);
  });

  it("reads everyday words as the catalogue's terms", () => {
    expect(names(searchCatalogue(CATALOGUE, "my photos are grainy"))).toEqual(["Advanced-Denoise-Tools"]);
    expect(names(searchCatalogue(CATALOGUE, "crooked horizon"))).toEqual(["Crop"]);
    expect(names(searchCatalogue(CATALOGUE, "too yellow"))).toEqual(["White-Balance"]);
    expect(names(searchCatalogue(CATALOGUE, "remove dust spots"))[0]).toBe("Heal");
    expect(names(searchCatalogue(CATALOGUE, "blurry"))).toEqual(["Sharpen-Edges"]);
  });

  it("treats Canadian and American spellings as one word", () => {
    expect(names(searchCatalogue(CATALOGUE, "color grading"))).toEqual(["Colour-Grading"]);
  });

  it("ranks a match in the name above one in the keywords", () => {
    const tagged = [
      entry("me/Grades", { keywords: ["grain"] }),
      entry("me/Grain", { name: "Grain" }),
    ];
    expect(names(searchCatalogue(tagged, "grain"))).toEqual(["Grain", "Grades"]);
    const tone = names(searchCatalogue(CATALOGUE, "tone"));
    expect(tone.slice(0, 2).sort()).toEqual(["Skin-Tone-Brush", "Tone-Curve"]);
  });

  it("finds nothing for a word unlike any extension", () => {
    expect(searchCatalogue(CATALOGUE, "zzqx")).toEqual([]);
  });

  it("still matches a query as typed, punctuation included", () => {
    expect(names(searchCatalogue(CATALOGUE, "noise-reduction"))).toEqual(["Advanced-Denoise-Tools"]);
    expect(names(searchCatalogue(CATALOGUE, "me/heal"))[0]).toBe("Heal");
  });

  it("matches the labels it is given for an entry's categories", () => {
    const tagged = [entry("me/Grade", { categories: ["look"] }), entry("me/Other")];
    const labels = new Map([["look", "looks"]]);
    expect(names(searchCatalogue(tagged, "looks", labels))).toEqual(["Grade"]);
    expect(searchCatalogue(tagged, "looks")).toEqual([]);
  });
});
