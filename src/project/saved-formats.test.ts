// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Which releases open the catalogues and edit files this build saves (#422).

import { describe, expect, it } from "vitest";
import { CATALOG_VERSION } from "./catalog-errors";
import { EDIT_FORMAT } from "./edit-files";
import { opensSavedWork } from "./saved-formats";

describe("opensSavedWork", () => {
  // Raising either number means adding the release it ships in to saved-formats.ts,
  // then the cases here.
  it("is written for the formats this build saves", () => {
    expect([CATALOG_VERSION, EDIT_FORMAT]).toEqual([2, 1]);
  });

  it("is true from the first release that reads packed edit histories", () => {
    expect(opensSavedWork("v3.2.5")).toBe(true);
    expect(opensSavedWork("3.3.0")).toBe(true);
    expect(opensSavedWork("3.4.0-beta.1")).toBe(true);
  });

  it("is false for anything before it", () => {
    expect(opensSavedWork("3.2.4")).toBe(false);
    expect(opensSavedWork("v3.2.5-beta.1")).toBe(false);
    expect(opensSavedWork("2.9.9")).toBe(false);
  });
});
