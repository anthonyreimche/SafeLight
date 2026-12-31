// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Every setting a Preferences section shows can be found in the command
// palette, and every one listed there is one a section shows.

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CORE_SETTINGS } from "./core-settings";

const SECTIONS = path.resolve(process.cwd(), "src/ui/preferences/sections");
const source = readdirSync(SECTIONS)
  .filter((file) => file.endsWith(".tsx") && !file.includes(".test."))
  .map((file) => readFileSync(path.join(SECTIONS, file), "utf8"))
  .join("\n");

/** Shown on Linux only, so elsewhere it would lead to an empty search. */
const ELSEWHERE_HIDDEN = ["prefs.rendering.displayProfile"];

const listed = Object.values(CORE_SETTINGS).flat();

describe("the palette's settings", () => {
  it("has every field the core sections draw", () => {
    const drawn = [...source.matchAll(/<(?:Field|ToggleField|SliderField)\s+label=\{t\("([^"]+)"\)\}/g)].map((m) => m[1]);
    expect(drawn.length).toBeGreaterThan(60);
    expect(drawn.filter((key) => !(listed as string[]).includes(key) && !ELSEWHERE_HIDDEN.includes(key))).toEqual([]);
  });

  it("lists none the sections don't name", () => {
    expect(listed.filter((key) => !source.includes(`t("${key}")`))).toEqual([]);
  });
});
