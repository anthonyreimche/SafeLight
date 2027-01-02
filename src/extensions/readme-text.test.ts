// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { describe, expect, it } from "vitest";
import { hasPictures, withoutTitle } from "./readme-text";

describe("withoutTitle", () => {
  it("drops the heading a description starts with: the page shows the name already", () => {
    expect(withoutTitle("# Glow for SafeLight\n\nLets highlights bloom.")).toBe("Lets highlights bloom.");
    expect(withoutTitle("\n  \r\n# Glow\r\nText")).toBe("Text");
  });

  it("keeps any other start, and later headings", () => {
    expect(withoutTitle("Text\n\n# Later")).toBe("Text\n\n# Later");
    expect(withoutTitle("## What it does\n")).toBe("## What it does\n");
    expect(withoutTitle("#hashtag first")).toBe("#hashtag first");
  });
});

describe("hasPictures", () => {
  it("sees a picture, and not a badge or an example in code", () => {
    expect(hasPictures("Text ![A clip](media/clip.webp)")).toBe(true);
    expect(hasPictures("![A](https://e.com/a.PNG?raw=true)")).toBe(true);
    expect(hasPictures("![Build](https://img.shields.io/badge/a-b.svg) ![x](badge)")).toBe(false);
    expect(hasPictures("```\n![A](a.png)\n```")).toBe(false);
  });
});
