// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { describe, expect, test } from "vitest";
import { classify, placeAfter, plan, weekRelease } from "./issue-triage.mjs";

const DIAGNOSTICS = "<!-- safelight:diagnostics -->\nSafelight 3.2.9, crash log: error fails broken\n<!-- /safelight:diagnostics -->";

describe("classify", () => {
  test.each([
    ["I lost my edits after the update, the catalogue is corrupt", "critical"],
    ["Safelight won't open after installing", "critical"],
    ["The app crashes when I export a TIFF", "urgent"],
    ["Develop is broken since 3.2.9, a regression", "urgent"],
    ["The histogram shows the wrong colours", "high"],
    ["HSL off switch comes back on when using Relight", "high"],
    ["Please add a way to save custom crops", "medium"],
    ["Minor request on Colour Equaliser, Colour Zones and Saturation Curve", "low"],
    ["Nice to have: a darker theme someday", "low"],
  ])("%s → %s", (title, priority) => {
    expect(classify({ title, body: "" }).priority).toBe(priority);
  });

  test("reads only what the reporter wrote, not the diagnostics block", () => {
    const result = classify({ title: "Please add a vignette preset", body: `Would like this.\n${DIAGNOSTICS}` });
    expect(result.priority).toBe("medium");
    expect(result.types).not.toContain("type: bug");
  });

  test("takes a translation sent in for what it is, whatever its notes say", () => {
    const body = "### Notes\n\nThe German for crash was wrong, and the slider's text is missing.";
    expect(classify({ title: "Translation: German", body })).toMatchObject({ types: ["type: enhancement"], priority: "medium", size: "Patch", status: "Backlog" });
    expect(classify({ title: "Translations are missing in the export panel", body: "" }).types).toContain("type: bug");
  });

  test("sends bugs to Ready and requests to Backlog", () => {
    expect(classify({ title: "The app crashes on start", body: "" }).status).toBe("Ready");
    expect(classify({ title: "The histogram shows the wrong colours", body: "" }).status).toBe("Ready");
    expect(classify({ title: "Please add a way to save custom crops", body: "" }).status).toBe("Backlog");
    expect(classify({ title: "Minor: rename a label", body: "" }).status).toBe("Backlog");
  });

  test.each([
    ["#Extension: Dodge & burn brush", "Extension"],
    ["Extension: Studio Collab workflow", "Extension"],
    ["# Extension: Tethered shooting", "Extension"],
    ["The app crashes when I export", "Patch"],
    ["Slow startup on older graphics", "Patch"],
    ["HSL: Colour Mixer view", "Revision"],
    ["Feature: Language support for the whole interface", "Version"],
    ["Redesign the Library grid", "Version"],
  ])("sizes %s as %s", (title, size) => {
    expect(classify({ title, body: "" }).size).toBe(size);
  });

  test("marks extension proposals with the extension label", () => {
    expect(classify({ title: "#Extension: Composite", body: "" }).extension).toBe(true);
    expect(classify({ title: "Composite crashes", body: "" }).extension).toBe(false);
  });
});

describe("weekRelease", () => {
  test("is the release being worked on: the lowest open version not yet shipped", () => {
    const milestones = [{ title: "v3.2.10" }, { title: "📋 Backlog" }, { title: "💤 Someday" }];
    expect(weekRelease({ milestones, latestRelease: "v3.2.9" })).toBe("v3.2.10");
  });

  test("takes the lowest of several open versions", () => {
    const milestones = [{ title: "v3.2.11" }, { title: "v3.2.10" }];
    expect(weekRelease({ milestones, latestRelease: "v3.2.9" })).toBe("v3.2.10");
  });

  test("is the patch after the latest release when no version is open", () => {
    expect(weekRelease({ milestones: [{ title: "📋 Backlog" }], latestRelease: "v3.2.10" })).toBe("v3.2.11");
  });

  test("never names a release that already shipped", () => {
    expect(weekRelease({ milestones: [{ title: "v3.2.9" }], latestRelease: "v3.2.10" })).toBe("v3.2.11");
  });

  test("starts at 0.0.1 with nothing to go on", () => {
    expect(weekRelease({ milestones: [], latestRelease: null })).toBe("v0.0.1");
  });
});

describe("plan", () => {
  const milestones = [{ title: "v3.2.10" }, { title: "📋 Backlog" }];
  const base = { milestones, latestRelease: "v3.2.9" };

  test("puts a bug in the week's release, Ready, with its priority and size", () => {
    const p = plan({ ...base, issue: { title: "Export crashes", body: "", labels: [], milestone: null } });
    expect(p.milestone).toEqual({ set: "v3.2.10" });
    expect(p.board).toEqual({ status: "Ready", priority: "Urgent", size: "Patch" });
    expect(p.labels.add).toEqual(expect.arrayContaining(["type: bug", "priority: urgent"]));
  });

  test("puts a request in the week's release too, in the Backlog column", () => {
    const p = plan({ ...base, issue: { title: "Please add a sepia preset", body: "", labels: [], milestone: null } });
    expect(p.milestone).toEqual({ set: "v3.2.10" });
    expect(p.board.status).toBe("Backlog");
  });

  test("leaves an issue parked on a bucket milestone where it is", () => {
    const p = plan({ ...base, issue: { title: "Please add a sepia preset", body: "", labels: [], milestone: "📋 Backlog" } });
    expect(p.milestone).toBeNull();
  });

  test("never moves an issue off a release someone chose", () => {
    const p = plan({ ...base, issue: { title: "Export crashes", body: "", labels: [], milestone: "v3.2.10" } });
    expect(p.milestone).toBeNull();
  });

  test("swaps only priority labels, and keeps a priority someone set by hand", () => {
    const p = plan({ ...base, issue: { title: "Export crashes", body: "", labels: ["priority: low", "area: raw"], milestone: null } });
    expect(p.labels.remove).toEqual([]);
    expect(p.labels.add).not.toContain("priority: urgent");
    expect(p.board.priority).toBe("Low");
    expect(p.board.status).toBe("Backlog");
  });
});

describe("placeAfter", () => {
  const items = [
    { id: "a", status: "Ready", priority: "Urgent" },
    { id: "b", status: "Ready", priority: "High" },
    { id: "x", status: "Backlog", priority: "Expedite" },
    { id: "c", status: "Ready", priority: "Medium" },
  ];

  test("goes after the last Ready item at least as urgent", () => {
    expect(placeAfter(items, "Ready", "High")).toBe("b");
    expect(placeAfter(items, "Ready", "Urgent")).toBe("a");
  });

  test("goes to the top when it is the most urgent", () => {
    expect(placeAfter(items, "Ready", "Expedite")).toBeNull();
  });

  test("treats an item without a priority as least urgent", () => {
    expect(placeAfter([{ id: "n", status: "Ready", priority: null }], "Ready", "Low")).toBeNull();
  });
});
