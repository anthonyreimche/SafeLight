// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Which stopped checks are run again: those GitHub found no computer for, and no
// others. The jobs are cut from real runs of build-safelight.

import { describe, expect, it } from "vitest";
import { jobToRerun } from "./rerun-unassigned.mjs";

interface Job {
  id: number;
  name: string;
  conclusion: string;
  runner_name: string;
  steps: object[];
}

const NOT_ACQUIRED = "The job was not acquired by Runner of type hosted even after multiple attempts";

const ran = (id: number, name: string, conclusion = "success"): Job => ({
  id,
  name,
  conclusion,
  runner_name: `GitHub Actions ${id}`,
  steps: [{ name: "Run tests" }],
});
const waited = (id: number, name: string): Job => ({ id, name, conclusion: "cancelled", runner_name: "", steps: [] });

const summary = ran(9, "build-safelight", "failure");
const others = [ran(1, "build (ubuntu-latest)"), ran(2, "webgl-test")];
const macOS = waited(3, "build (macos-latest)");

const picked = (jobs: Job[], messages = [NOT_ACQUIRED]) => jobToRerun(jobs, () => messages);

describe("the job to run again", () => {
  it("is the one no computer was free for", () => {
    expect(picked([...others, macOS, summary])).toBe(macOS);
  });

  it("is the first of several", () => {
    expect(picked([macOS, waited(4, "nix-build"), summary])).toBe(macOS);
  });

  it("is none when another job failed", () => {
    expect(picked([ran(5, "build (windows-latest)", "failure"), macOS, summary])).toBeNull();
  });

  it("is none for a failure alone, or a run that passed", () => {
    expect(picked([ran(5, "build (macos-latest)", "failure"), summary])).toBeNull();
    expect(picked([...others, ran(3, "build (macos-latest)"), ran(9, "build-safelight")])).toBeNull();
  });

  it("is none for a job cancelled once it had a computer, or by a person while it waited", () => {
    expect(picked([ran(3, "build (macos-latest)", "cancelled"), summary])).toBeNull();
    expect(picked([macOS, summary], ["The run was canceled by @someone."])).toBeNull();
    expect(picked([macOS, summary], [])).toBeNull();
  });
});
