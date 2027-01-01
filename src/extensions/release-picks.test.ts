// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The store's version rules: what the picker lists, which notes "What's new"
// spans, what a chosen release is blocked by, and when a choice is kept.

import { describe, expect, it } from "vitest";
import { tEnglish } from "@/i18n";
import type { ExtensionRelease, RegistryVersions } from "./types";
import {
  installBlock,
  keepAfterInstall,
  keepsVersion,
  latestFull,
  noVersionHere,
  releaseBlock,
  releasesBetween,
  runnableReleases,
  runnableVersion,
  versionChoices,
} from "./release-picks";

const r = (version: string, prerelease = false): ExtensionRelease => ({
  version,
  tag: `v${version}`,
  prerelease,
  publishedAt: "",
  notes: `Notes for ${version}`,
  htmlUrl: "",
});
const list = [
  r("1.4.0-beta.2", true),
  r("1.4.0-beta.1", true),
  r("1.3.0"),
  r("1.3.0-beta.1", true),
  r("1.2.0"),
  r("1.1.0"),
];
const versions = (rs: ExtensionRelease[]) => rs.map((x) => x.version);

describe("latestFull", () => {
  it("is the highest full release", () => {
    expect(latestFull(list)?.version).toBe("1.3.0");
    expect(latestFull([r("2.0.0-rc.1", true)])).toBeNull();
  });
});

describe("versionChoices", () => {
  it("lists newer pre-releases, then Latest, then older versions", () => {
    expect(versionChoices(tEnglish, list, "1.2.0")).toEqual([
      { value: "1.4.0-beta.2", label: "1.4.0-beta.2 (pre-release)" },
      { value: "1.4.0-beta.1", label: "1.4.0-beta.1 (pre-release)" },
      { value: "latest", label: "Latest (1.3.0)" },
      { value: "1.3.0-beta.1", label: "1.3.0-beta.1 (pre-release)" },
      { value: "1.2.0", label: "1.2.0 · installed" },
      { value: "1.1.0", label: "1.1.0" },
    ]);
  });

  it("marks Latest when it is installed", () => {
    expect(versionChoices(tEnglish, [r("1.3.0"), r("1.2.0")], "1.3.0")[0]).toEqual({
      value: "latest",
      label: "Latest (1.3.0) · installed",
    });
  });
});

describe("releasesBetween", () => {
  it("spans the installed version to the target, newest first", () => {
    expect(versions(releasesBetween(list, "1.1.0", "1.3.0"))).toEqual(["1.3.0", "1.2.0"]);
  });

  it("includes pre-releases only on the way to a pre-release", () => {
    expect(versions(releasesBetween(list, "1.3.0", "1.4.0-beta.2"))).toEqual([
      "1.4.0-beta.2",
      "1.4.0-beta.1",
    ]);
  });

  it("caps the list at five", () => {
    const many = ["1.6.0", "1.5.0", "1.4.0", "1.3.0", "1.2.0", "1.1.0", "1.0.0"].map((v) => r(v));
    expect(versions(releasesBetween(many, "1.0.0", "1.6.0"))).toEqual([
      "1.6.0",
      "1.5.0",
      "1.4.0",
      "1.3.0",
      "1.2.0",
    ]);
  });

  it("shows just the target when nothing is installed", () => {
    expect(versions(releasesBetween(list, null, "1.3.0"))).toEqual(["1.3.0"]);
  });
});

describe("releaseBlock", () => {
  it("explains a release this build can't run", () => {
    expect(releaseBlock(tEnglish, "2.0.0", { version: "2.0.0", minAppVersion: "99.0.0" }, "3.0.0")).toBe(
      "Needs Safelight 99.0.0 or newer",
    );
  });

  it("explains a release whose manifest disagrees with its tag", () => {
    expect(releaseBlock(tEnglish, "2.0.0", { version: "1.9.0" }, "3.0.0")).toBe(
      "This release's safelight.json says 1.9.0",
    );
  });

  it("lets a good or unknown release through", () => {
    expect(releaseBlock(tEnglish, "2.0.0", { version: "2.0.0", minAppVersion: "2.0.0" }, "3.0.0")).toBeNull();
    expect(releaseBlock(tEnglish, "2.0.0", null, "3.0.0")).toBeNull();
  });
});

describe("installBlock", () => {
  const latest = (minAppVersion?: string): RegistryVersions => ({
    latest: { version: "2.0.0", from: "release", tag: "v2.0.0", ...(minAppVersion ? { minAppVersion } : {}) },
  });

  it("blocks a latest version that needs a newer Safelight", () => {
    expect(installBlock(tEnglish, latest("99.0.0"), "3.0.0")).toBe("Needs Safelight 99.0.0 or newer");
  });

  it("blocks a branch version that needs a newer Safelight", () => {
    expect(installBlock(tEnglish, { latest: { version: "1.0.0", from: "branch", minAppVersion: "3.1.0" } }, "3.0.0")).toBe(
      "Needs Safelight 3.1.0 or newer",
    );
  });

  it("blocks a repo whose releases the registry couldn't read", () => {
    expect(installBlock(tEnglish, { releaseError: "v1.3.0: safelight.json says 1.2.0" }, "3.0.0")).toBe(
      "Can't be installed: v1.3.0: safelight.json says 1.2.0",
    );
  });

  it("lets a version this build runs, or an unknown one, through", () => {
    expect(installBlock(tEnglish, latest("3.0.0"), "3.0.0")).toBeNull();
    expect(installBlock(tEnglish, latest(), "3.0.0")).toBeNull();
    expect(installBlock(tEnglish, null, "3.0.0")).toBeNull();
    expect(installBlock(tEnglish, undefined, "3.0.0")).toBeNull();
  });
});

// #565: the one rule for whether the store offers an install.
describe("noVersionHere", () => {
  const listed: RegistryVersions = { latest: { version: "2.0.0", from: "release", minAppVersion: "3.3.1" } };
  const reason = "Needs Safelight 3.3.1 or newer";

  it("names what the only version needs", () => {
    expect(noVersionHere(tEnglish, listed, { version: "2.0.0", minAppVersion: "3.3.1", compatible: null }, "3.3.0")).toBe(reason);
  });

  it("goes by the registry until the repo has answered, and by the repo when the registry says nothing", () => {
    expect(noVersionHere(tEnglish, listed, undefined, "3.3.0")).toBe(reason);
    expect(noVersionHere(tEnglish, undefined, { version: "2.0.0", minAppVersion: "3.3.1", compatible: null }, "3.3.0")).toBe(reason);
  });

  it("is null when the latest or an older version runs here, or nothing is known", () => {
    expect(noVersionHere(tEnglish, listed, { version: "2.0.0", minAppVersion: "3.3.1", compatible: "1.4.0" }, "3.3.0")).toBeNull();
    expect(noVersionHere(tEnglish, listed, undefined, "3.3.1")).toBeNull();
    expect(noVersionHere(tEnglish, undefined, undefined, "3.3.0")).toBeNull();
  });
});

describe("keeping a version", () => {
  it("keeps only versions older than the latest full release", () => {
    expect(keepsVersion("1.2.0", "1.3.0")).toBe(true);
    expect(keepsVersion("1.3.0-beta.1", "1.3.0")).toBe(true);
    expect(keepsVersion("1.3.0", "1.3.0")).toBe(false);
    expect(keepsVersion("1.4.0-beta.1", "1.3.0")).toBe(false);
    expect(keepsVersion("1.2.0", null)).toBe(false);
  });

  it("decides what an install keeps", () => {
    expect(keepAfterInstall("1.2.0", list)).toBe("1.2.0");
    expect(keepAfterInstall("1.4.0-beta.1", list)).toBeNull();
    expect(keepAfterInstall(undefined, list)).toBeNull();
    expect(keepAfterInstall("1.2.0", null)).toBeNull();
  });
});

// #322: a plain Install fetches the newest version that runs on this Safelight.
describe("runnableVersion", () => {
  it("is the latest when it runs here", () => {
    expect(runnableVersion({ version: "1.3.0", minAppVersion: "3.2.7" }, "3.2.7")).toBe("1.3.0");
    expect(runnableVersion({ version: "1.3.0" }, "3.2.7")).toBe("1.3.0");
  });

  it("is the latest on a pre-release of the Safelight it needs", () => {
    expect(runnableVersion({ version: "1.3.0", minAppVersion: "3.2.8" }, "3.2.8-beta.2")).toBe("1.3.0");
  });

  it("is the version that runs here when the latest needs a newer Safelight", () => {
    expect(
      runnableVersion({ version: "1.3.0", minAppVersion: "3.2.8", compatible: "1.2.0" }, "3.2.7"),
    ).toBe("1.2.0");
  });

  it("is null when no version runs here, or nothing is known", () => {
    expect(runnableVersion({ version: "1.3.0", minAppVersion: "3.2.8", compatible: null }, "3.2.7")).toBeNull();
    expect(runnableVersion({ version: "1.3.0", minAppVersion: "3.2.8" }, "3.2.7")).toBeNull();
    expect(runnableVersion(null, "3.2.7")).toBeNull();
  });
});

describe("runnableReleases", () => {
  const list = [r("1.4.0-beta.1", true), r("1.3.0"), r("1.2.0"), r("1.1.0")];
  const versions = (rs: ExtensionRelease[]) => rs.map((x) => x.version);

  it("keeps every release when the latest runs here", () => {
    expect(versions(runnableReleases(list, { version: "1.3.0", minAppVersion: "3.2.7" }, "3.2.7"))).toEqual(
      versions(list),
    );
    expect(runnableReleases(list, null, "3.2.7")).toBe(list);
    expect(runnableReleases(list, undefined, "3.2.7")).toBe(list);
  });

  it("leaves out everything newer than the newest version that runs here", () => {
    const remote = { version: "1.3.0", minAppVersion: "3.2.8", compatible: "1.2.0" };
    expect(versions(runnableReleases(list, remote, "3.2.7"))).toEqual(["1.2.0", "1.1.0"]);
  });

  it("leaves out every release when none runs here", () => {
    const remote = { version: "1.3.0", minAppVersion: "3.2.8", compatible: null };
    expect(runnableReleases(list, remote, "3.2.7")).toEqual([]);
  });
});
