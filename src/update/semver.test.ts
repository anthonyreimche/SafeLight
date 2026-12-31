// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Tests for the shared semver helper. Run with `npm test`.

import { describe, it, expect } from "vitest";
import { parseSemver, isSemver, compareSemver, isNewer, isPrerelease, meetsMinimum } from "./semver.ts";

describe("parseSemver", () => {
  it("handles v-prefix, missing components, and garbage", () => {
    expect(parseSemver("v1.2.3")).toEqual([1, 2, 3]);
    expect(parseSemver("1.2.3")).toEqual([1, 2, 3]);
    expect(parseSemver("1.2")).toEqual([1, 2, 0]);
    expect(parseSemver("3")).toEqual([3, 0, 0]);
    expect(parseSemver("v1.2.3-beta.1")).toEqual([1, 2, 3]);
    expect(parseSemver("not-a-version")).toEqual([0, 0, 0]);
  });
});

describe("isSemver", () => {
  it("tells a readable version from parseSemver's all-zero fallback", () => {
    expect(isSemver("0.0.0")).toBe(true);
    expect(isSemver("v0.0.0")).toBe(true);
    expect(isSemver("0")).toBe(true);
    expect(isSemver("1.2.3-beta.1")).toBe(true);
    expect(isSemver("not-a-version")).toBe(false);
    expect(isSemver("dev")).toBe(false);
    expect(isSemver("")).toBe(false);
    expect(isSemver("v")).toBe(false);
  });
});

describe("compareSemver", () => {
  it("orders across major/minor/patch", () => {
    expect(compareSemver("1.2.3", "v1.2.3")).toBe(0);
    expect(compareSemver("1.2.4", "1.2.3")).toBe(1);
    expect(compareSemver("1.1.9", "1.2.0")).toBe(-1);
    expect(compareSemver("2.0.0", "1.9.9")).toBe(1);
  });

  it("ranks a pre-release below its full release", () => {
    expect(compareSemver("1.2.3-beta.1", "1.2.3")).toBe(-1);
    expect(compareSemver("1.2.3", "v1.2.3-rc.2")).toBe(1);
    expect(compareSemver("1.2.3-beta.1", "1.2.3-beta.1")).toBe(0);
  });

  it("orders pre-release identifiers per semver §11", () => {
    expect(compareSemver("1.0.0-alpha", "1.0.0-alpha.1")).toBe(-1);
    expect(compareSemver("1.0.0-alpha.1", "1.0.0-beta")).toBe(-1);
    expect(compareSemver("1.0.0-beta.2", "1.0.0-beta.11")).toBe(-1);
    expect(compareSemver("1.0.0-rc.1", "1.0.0-1")).toBe(1);
  });

  it("ignores build metadata after the pre-release suffix", () => {
    expect(compareSemver("1.2.3-beta.1+build.5", "1.2.3-beta.1")).toBe(0);
  });
});

describe("isNewer", () => {
  it("is strict (candidate must exceed current)", () => {
    expect(isNewer("0.9.0", "1.0.0")).toBe(true);
    expect(isNewer("1.0.0", "1.0.0")).toBe(false);
    expect(isNewer("1.2.0", "1.1.0")).toBe(false);
    expect(isNewer("v1.0.0", "v1.0.1")).toBe(true);
  });

  it("sees the full release as newer than the pre-release build", () => {
    expect(isNewer("2.6.0-beta.1", "v2.6.0")).toBe(true);
    expect(isNewer("2.6.0", "v2.6.0-beta.1")).toBe(false);
    expect(isNewer("2.6.0-beta.1", "v2.6.0-beta.2")).toBe(true);
  });
});

describe("isPrerelease", () => {
  it("is true only for a pre-release suffix", () => {
    expect(isPrerelease("1.3.0-beta.1")).toBe(true);
    expect(isPrerelease("v2.0.0-rc.1")).toBe(true);
    expect(isPrerelease("1.3.0")).toBe(false);
    expect(isPrerelease("1.3.0+build.5")).toBe(false);
  });
});

describe("meetsMinimum", () => {
  it("takes the minimum itself and anything newer", () => {
    expect(meetsMinimum("3.3.1", "3.3.1")).toBe(true);
    expect(meetsMinimum("3.4.0", "3.3.1")).toBe(true);
    expect(meetsMinimum("3.3.0", "3.3.1")).toBe(false);
  });

  it("takes a pre-release of the minimum, which testers run before it is out", () => {
    expect(meetsMinimum("3.3.1-beta.1", "3.3.1")).toBe(true);
    expect(meetsMinimum("3.3.1-beta.1", "3.3.2")).toBe(false);
    expect(meetsMinimum("3.3.1-beta.1", "3.4.0")).toBe(false);
  });

  it("holds a pre-release to a minimum that names one", () => {
    expect(meetsMinimum("3.3.1-beta.1", "3.3.1-beta.2")).toBe(false);
    expect(meetsMinimum("3.3.1-beta.2", "3.3.1-beta.2")).toBe(true);
  });
});
