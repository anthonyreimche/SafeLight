// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Triage sorts issues by keywords; Report an issue fills the body with
// diagnostics full of them (error, electron, window, crash…). Triage strips the
// marked diagnostics block first. This checks it removes what renderReport
// produces, and that the workflow sorts with that module.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { classify, stripDiagnostics } from "../../build-scripts/issue-triage.mjs";
import { DIAG_END, renderReport } from "@/diagnostics/report-markdown";

const yaml = readFileSync(new URL("../../.github/workflows/triage.yml", import.meta.url), "utf8");

const body = renderReport({
  title: "t",
  description: "Sliders stop moving.",
  sections: [
    { id: "environment", label: "Environment", summary: "", text: "Electron 42 · window main", include: true },
    { id: "errors", label: "Recent errors", summary: "", text: "error: raw decode crash in the ui panel", include: true },
  ],
  appVersion: "3.0.1",
  screenshot: false,
  pasteKey: "Ctrl+V",
});

describe("issue triage", () => {
  it("strips the diagnostics block before matching keywords", () => {
    const stripped = stripDiagnostics(body);
    expect(stripped).toContain("Sliders stop moving.");
    expect(stripped).not.toMatch(/electron|window|error|raw|crash|panel/i);
  });

  it("strips to the end when the closing marker was deleted", () => {
    const stripped = stripDiagnostics(body.replace(DIAG_END, ""));
    expect(stripped).not.toMatch(/electron|error/i);
  });

  it("sorts an in-app report on what the reporter wrote, not its diagnostics", () => {
    const sorted = classify({ title: "Sliders stop moving", body });
    expect(sorted.areas).toEqual([]);
    expect(sorted.priority).not.toBe("urgent");
  });

  it("is what the workflow sorts with", () => {
    expect(yaml).toContain("build-scripts/issue-triage.mjs");
    expect(yaml).toMatch(/const \{ plan \} = await import\(/);
  });
});
