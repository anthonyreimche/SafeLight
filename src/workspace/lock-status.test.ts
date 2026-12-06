import { describe, expect, it } from "vitest";
import type { LockedExtension } from "@/extensions/types";
import { entryStatus, inScope } from "./lock-status";

const entry = (over: Partial<LockedExtension> = {}): LockedExtension => ({
  version: "1.4.0",
  repo: "acme/film",
  sha256: "d".repeat(64),
  from: "release",
  name: "Film Look",
  kind: "pixels",
  ...over,
});

describe("entryStatus", () => {
  it("shows a version Safelight has blocked as blocked, with the reason", () => {
    expect(entryStatus(entry(), null, "pixels", "3.2.10", () => "malware")).toEqual({
      kind: "blocked",
      short: "blocked",
      reason: "Blocked by Safelight: malware.",
    });
  });

  it("is in use when the installed version is the recorded one", () => {
    expect(entryStatus(entry(), "1.4.0", "pixels", "3.2.10")).toEqual({ kind: "same" });
  });

  it("differs or is missing", () => {
    expect(entryStatus(entry(), "2.0.0", "pixels", "3.2.10")).toEqual({ kind: "differs", installed: "2.0.0" });
    expect(entryStatus(entry(), null, "pixels", "3.2.10")).toEqual({ kind: "missing" });
  });

  it("keeps interface extensions only under All, and unknown ones under both", () => {
    expect(entryStatus(entry({ kind: "interface" }), "2.0.0", "pixels", "3.2.10")).toEqual({ kind: "outOfScope" });
    expect(entryStatus(entry({ kind: "interface" }), "2.0.0", "all", "3.2.10").kind).toBe("differs");
    expect(inScope(entry({ kind: "unknown" }), "pixels")).toBe(true);
  });

  it("refuses a version that needs a newer Safelight", () => {
    expect(entryStatus(entry({ minAppVersion: "3.3.0" }), "2.0.0", "pixels", "3.2.10")).toEqual({
      kind: "blocked",
      short: "needs Safelight 3.3.0",
      reason: "Needs Safelight 3.3.0 or newer.",
    });
  });

  it("refuses what can't be fetched again", () => {
    for (const over of [{ from: "dev" }, { from: "branch" }, { from: "source" }, { repo: null }, { sha256: null }] as const)
      expect(entryStatus(entry(over), null, "pixels", "3.2.10").kind).toBe("blocked");
  });
});
