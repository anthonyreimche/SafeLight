// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { describe, expect, test } from "vitest";
import { nextPrerelease, withVersion } from "./prerelease.mjs";

describe("nextPrerelease", () => {
  test("numbers the first pre-release of a week 1", () => {
    expect(nextPrerelease("week/v3.4.0", ["v3.3.0", "v3.3.0-beta.4"])).toBe("3.4.0-beta.1");
  });

  test("counts on from the highest one published, not the last listed", () => {
    expect(nextPrerelease("week/v3.4.0", ["v3.4.0-beta.10", "v3.4.0-beta.2", "v3.4.0-beta.9"])).toBe("3.4.0-beta.11");
  });

  test("refuses a branch that isn't a week's", () => {
    expect(() => nextPrerelease("main", [])).toThrow(/week\/vX\.Y\.Z/);
    expect(() => nextPrerelease("week/v3.4", [])).toThrow(/week\/vX\.Y\.Z/);
  });

  test("refuses a week that has shipped, whose pre-release nobody would be offered", () => {
    expect(() => nextPrerelease("week/v3.3.0", ["v3.3.0"])).toThrow(/v3\.3\.0 is already released/);
    expect(() => nextPrerelease("week/v3.3.0", ["v3.3.1"])).toThrow(/v3\.3\.1 is already released/);
  });
});

describe("withVersion", () => {
  test("changes the version line of package.json alone", () => {
    const before = '{\n  "name": "safelight",\n  "version": "3.3.0",\n  "x": { "version": "3.3.0" }\n}\n';
    expect(withVersion(before, "3.4.0-beta.1")).toBe(before.replace('"version": "3.3.0",', '"version": "3.4.0-beta.1",'));
  });
});
