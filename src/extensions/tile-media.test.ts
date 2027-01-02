// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { describe, expect, it } from "vitest";
import type { ExtensionSearchResult } from "./types";
import { tilePictures } from "./tile-media";

const base: ExtensionSearchResult = {
  fullName: "ann/glow",
  description: null,
  stars: 0,
  updatedAt: "",
  avatarUrl: "https://a.example/ann.png",
};
const thumbnail = { url: "https://a.example/icon.webp", custom: true };
const clip = "https://a.example/clip.webp";
const shot = "https://a.example/shot.png";

describe("tilePictures", () => {
  it("takes the description's clip first, held still by its screenshot", () => {
    expect(tilePictures({ ...base, thumbnail, clip, shot })[0]).toEqual({ kind: "clip", url: clip, still: shot });
  });

  it("holds a clip still with the listing's screenshot when the description has none", () => {
    expect(tilePictures({ ...base, clip, screenshots: [shot] })[0]).toEqual({ kind: "clip", url: clip, still: shot });
    expect(tilePictures({ ...base, clip })[0]).toEqual({ kind: "clip", url: clip, still: null });
    // The clip itself can be listed as a screenshot, from another branch of the same repo.
    const at = (ref: string) => `https://cdn.example/gh/ann/glow@${ref}/clip.webp`;
    expect(tilePictures({ ...base, clip: at("HEAD"), screenshots: [at("main")] })[0]).toMatchObject({ still: null });
  });

  it("then the description's screenshot, then the thumbnail", () => {
    expect(tilePictures({ ...base, thumbnail, shot })[0]).toEqual({ kind: "shot", url: shot });
    expect(tilePictures({ ...base, thumbnail })[0]).toEqual({ kind: "thumbnail", url: thumbnail.url });
  });

  it("then the developer's picture, asked of GitHub when the listing has none", () => {
    // A thumbnail that isn't the extension's own is the avatar already.
    expect(tilePictures({ ...base, thumbnail: { url: "https://a.example/ann.png", custom: false } })[0]).toEqual({
      kind: "avatar",
      url: "https://a.example/ann.png",
    });
    expect(tilePictures({ ...base, avatarUrl: null })[0]).toEqual({ kind: "avatar", url: "https://github.com/ann.png?size=120" });
  });

  it("has the next picture ready for one that won't load, the developer's last", () => {
    expect(tilePictures({ ...base, clip, shot, thumbnail }).map((p) => p.kind)).toEqual(["clip", "shot", "thumbnail", "avatar"]);
    expect(tilePictures(base).map((p) => p.kind)).toEqual(["avatar"]);
  });
});
