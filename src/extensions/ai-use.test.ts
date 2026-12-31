// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// safelight.json comes from anyone, so its `ai` counts only when it says one
// of the two things the store can show; anything else reads as not declared.

import { describe, expect, it } from "vitest";
import { aiUseOf } from "./ai-use";

describe("aiUseOf", () => {
  it("reads where the model runs", () => {
    expect(aiUseOf("local")).toBe("local");
    expect(aiUseOf("server")).toBe("server");
  });

  it("reads anything else as not declared", () => {
    for (const bad of [undefined, null, true, false, 1, "", "Local", "none", ["local"], { runs: "local" }])
      expect(aiUseOf(bad)).toBeUndefined();
  });
});
