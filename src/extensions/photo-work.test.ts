// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { describe, expect, it } from "vitest";
import { PhotoWork } from "./photo-work";

describe("the photos extensions are at work on", () => {
  it("counts a render as part of the work only for the extension and photo at work", () => {
    const work = new PhotoWork();
    const done = work.begin("lens", "a");
    expect(work.includes("lens", "a")).toBe(true);
    expect(work.includes("lens", "b")).toBe(false);
    expect(work.includes("export", "a")).toBe(false);
    expect(work.includes(undefined, "a")).toBe(false);
    done();
    expect(work.includes("lens", "a")).toBe(false);
  });

  it("goes on until the last of several calls for one photo ends", () => {
    const work = new PhotoWork();
    const [first, second] = [work.begin("lens", "a"), work.begin("lens", "a")];
    first();
    expect(work.includes("lens", "a")).toBe(true);
    second();
    expect(work.includes("lens", "a")).toBe(false);
  });
});
