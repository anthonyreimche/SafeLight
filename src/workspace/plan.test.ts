import { describe, expect, it } from "vitest";
import type { LockedExtension, WorkspaceLock } from "@/extensions/types";
import { planLock, type PlanInput } from "./plan";

const entry = (name: string, version: string, over: Partial<LockedExtension> = {}): LockedExtension => ({
  version,
  repo: `acme/${name.toLowerCase().replace(/ /g, "-")}`,
  sha256: "a".repeat(64),
  from: "release",
  name,
  kind: "pixels",
  ...over,
});

const input = (lock: WorkspaceLock, over: Partial<PlanInput> = {}): PlanInput => ({
  lock,
  scope: "pixels",
  appVersion: "3.2.10",
  installed: { "acme.film": "2.1.0", "acme.same": "1.0.0", "acme.panel": "3.0.0" },
  running: {
    "acme.film": { version: "2.1.0", source: "installed" },
    "acme.same": { version: "1.0.0", source: "installed" },
    "acme.panel": { version: "3.0.0", source: "installed" },
  },
  isDisabled: () => false,
  bannedReason: () => null,
  ...over,
});

describe("planLock", () => {
  it("does nothing unless the lock is on", () => {
    const lock: WorkspaceLock = { mode: "record", extensions: { "acme.film": entry("Film Look", "1.4.0") } };
    expect(planLock(input(lock))).toEqual({ swaps: [], refusals: [] });
  });

  it("swaps what differs or isn't installed, and leaves what already runs", () => {
    const lock: WorkspaceLock = {
      mode: "lock",
      extensions: {
        "acme.film": entry("Film Look", "1.4.0"),
        "acme.same": entry("Same", "1.0.0"),
        "acme.grain": entry("Grain", "0.9.2"),
        "acme.panel": entry("Panel", "2.0.0", { kind: "interface" }),
      },
    };
    const plan = planLock(input(lock));
    expect(plan.swaps.map((s) => [s.id, s.installed])).toEqual([
      ["acme.film", "2.1.0"],
      ["acme.grain", null],
    ]);
    expect(planLock(input(lock, { scope: "all" })).swaps.map((s) => s.id)).toContain("acme.panel");
  });

  it("counts an extension never seen running as one that changes photos", () => {
    const lock: WorkspaceLock = { mode: "lock", extensions: { "acme.film": entry("Film Look", "1.4.0", { kind: "unknown" }) } };
    expect(planLock(input(lock)).swaps).toHaveLength(1);
  });

  it("says why it can't use a version: dev copy, newer Safelight, no fixed file, banned", () => {
    const lock: WorkspaceLock = {
      mode: "lock",
      extensions: {
        "acme.film": entry("Film Look", "1.4.0"),
        "acme.blur": entry("Lens Blur", "3.0.0", { minAppVersion: "3.3.0" }),
        "acme.branch": entry("Branchy", "1.0.0", { from: "branch" }),
        "acme.grain": entry("Grain", "0.9.2"),
      },
    };
    const plan = planLock(
      input(lock, {
        running: { "acme.film": { version: "2.0.0", source: "dev" } },
        installed: { "acme.blur": "2.4.1" },
        bannedReason: (repo) => (repo === "acme/grain" ? "malware" : null),
      }),
    );
    expect(plan.swaps).toEqual([]);
    expect(plan.refusals.map((r) => r.text)).toEqual([
      "Film Look 1.4.0: your developer copy is running.",
      "Lens Blur 3.0.0: Needs Safelight 3.3.0 or newer. Your 2.4.1 stays in use.",
      "Branchy 1.0.0: It was installed from a branch, not a release, so it can't be brought back.",
      "Grain 0.9.2 is blocked by Safelight: malware.",
    ]);
  });

  it("leaves an extension the person turned off as it is", () => {
    const lock: WorkspaceLock = { mode: "lock", extensions: { "acme.film": entry("Film Look", "1.4.0") } };
    expect(planLock(input(lock, { isDisabled: (id) => id === "acme.film" }))).toEqual({ swaps: [], refusals: [] });
  });
});
