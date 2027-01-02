import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { guideVersion, releaseNotes, stampGuide, stampRelease, unreleasedNotes } from "./changelog.mjs";

const BEFORE = [
  "# Changelog",
  "",
  "## [Unreleased]",
  "",
  "### Added",
  "- **Lens Blur** — a new extension.",
  "",
  "### Fixed",
  "- A crash.",
  "",
  "### Planned",
  "- Mobile-responsive viewing",
  "",
  "## [3.2.6] - 2026-11-19",
  "",
  "### Fixed",
  "- Old fix.",
  "",
].join("\n");

describe("stampRelease", () => {
  test("the unreleased changes become the release, and a fresh Unreleased keeps the plans", () => {
    expect(stampRelease(BEFORE, "3.2.7", "2026-11-24")).toBe(
      [
        "# Changelog",
        "",
        "## [Unreleased]",
        "",
        "### Planned",
        "- Mobile-responsive viewing",
        "",
        "## [3.2.7] - 2026-11-24",
        "",
        "### Added",
        "- **Lens Blur** — a new extension.",
        "",
        "### Fixed",
        "- A crash.",
        "",
        "## [3.2.6] - 2026-11-19",
        "",
        "### Fixed",
        "- Old fix.",
        "",
      ].join("\n"),
    );
  });

  test("a version that already has its section is left alone, so a re-run changes nothing", () => {
    const once = stampRelease(BEFORE, "3.2.7", "2026-11-24");
    expect(stampRelease(once, "3.2.7", "2026-11-25")).toBe(once);
  });

  test("CRLF files stay CRLF", () => {
    const crlf = BEFORE.replace(/\n/g, "\r\n");
    const out = stampRelease(crlf, "3.2.7", "2026-11-24");
    expect(out.includes("\r\n## [3.2.7] - 2026-11-24\r\n")).toBe(true);
    expect(out.replace(/\r\n/g, "")).not.toMatch(/\n/);
  });

  test("with nothing unreleased there is nothing to stamp", () => {
    const empty = "# Changelog\n\n## [Unreleased]\n\n### Planned\n- Later\n\n## [3.2.6] - 2026-11-19\n";
    expect(() => stampRelease(empty, "3.2.7", "2026-11-24")).toThrow("[Unreleased] has no changes to release as 3.2.7.");
  });
});

describe("releaseNotes", () => {
  test("the body of one release's section, for the GitHub Release", () => {
    const stamped = stampRelease(BEFORE, "3.2.7", "2026-11-24");
    expect(releaseNotes(stamped, "3.2.7")).toBe("### Added\n- **Lens Blur** — a new extension.\n\n### Fixed\n- A crash.");
    expect(releaseNotes(stamped, "v3.2.6")).toBe("### Fixed\n- Old fix.");
  });

  test("a version with no section has no notes", () => {
    expect(releaseNotes(BEFORE, "9.9.9")).toBeNull();
  });
});

describe("unreleasedNotes", () => {
  test("holds what the coming release has so far, without the plans", () => {
    expect(unreleasedNotes(BEFORE)).toBe(
      ["### Added", "- **Lens Blur** — a new extension.", "", "### Fixed", "- A crash."].join("\n"),
    );
  });

  test("is empty when nothing has changed yet", () => {
    expect(unreleasedNotes("# Changelog\n\n## [Unreleased]\n\n## [3.2.6] - 2026-11-19\n")).toBe("");
  });
});

const GUIDE = [
  "# User Guide",
  "",
  "This guide covers Safelight 3.2.6. If yours is missing something, it may need a newer version.",
  "",
  "## Projects",
  "",
  "Needs Safelight 3.2.6.",
  "",
].join("\n");

const read = (file: string) => readFileSync(fileURLToPath(new URL(`../${file}`, import.meta.url)), "utf8");

describe("stampGuide", () => {
  test("names the release at the top and changes nothing else", () => {
    expect(stampGuide(GUIDE, "v3.2.7")).toBe(GUIDE.replace("covers Safelight 3.2.6", "covers Safelight 3.2.7"));
  });

  test("CRLF files stay CRLF", () => {
    const crlf = GUIDE.replace(/\n/g, "\r\n");
    expect(stampGuide(crlf, "3.2.7")).toBe(stampGuide(GUIDE, "3.2.7").replace(/\n/g, "\r\n"));
  });

  test("a guide without the line is an error", () => {
    expect(() => stampGuide("# User Guide\n\n## Projects\n", "3.2.7")).toThrow(
      'docs/user/user-guide.md has no line starting "This guide covers Safelight X.Y.Z."',
    );
  });
});

describe("the user guide", () => {
  const guide = read("docs/user/user-guide.md");

  test("covers the version in package.json: a version bump needs `changelog.mjs stamp` too", () => {
    expect(guideVersion(guide)).toBe(JSON.parse(read("package.json")).version);
  });

  test("says so before its first section", () => {
    expect(guideVersion(guide.slice(0, guide.indexOf("\n## ")))).not.toBeNull();
  });
});

describe("the release commands", () => {
  let root: string;
  const file = (name: string) => path.join(root, "docs", "user", name);
  const changelog = () => readFileSync(file("changelog.md"), "utf8");
  const guide = () => readFileSync(file("user-guide.md"), "utf8");
  const run = (...args: string[]) =>
    spawnSync(process.execPath, [path.join(root, "build-scripts", "changelog.mjs"), ...args], { encoding: "utf8" });

  beforeEach(() => {
    // Node resolves links in a module's address but not in argv, and macOS's
    // temporary folder is behind one.
    root = realpathSync(mkdtempSync(path.join(tmpdir(), "safelight-stamp-")));
    mkdirSync(path.join(root, "build-scripts"));
    mkdirSync(path.join(root, "docs", "user"), { recursive: true });
    copyFileSync(fileURLToPath(new URL("changelog.mjs", import.meta.url)), path.join(root, "build-scripts", "changelog.mjs"));
    writeFileSync(file("changelog.md"), BEFORE);
    writeFileSync(file("user-guide.md"), GUIDE);
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  test("stamp fills in the changelog and the guide, and a re-run changes neither", () => {
    expect(run("stamp", "v3.2.7", "2026-11-24").status).toBe(0);
    expect(changelog()).toBe(stampRelease(BEFORE, "3.2.7", "2026-11-24"));
    expect(guideVersion(guide())).toBe("3.2.7");

    const before = [changelog(), guide()];
    expect(run("stamp", "v3.2.7", "2026-11-25").status).toBe(0);
    expect([changelog(), guide()]).toEqual(before);
  });

  test("stamp catches up a guide whose changelog was already stamped", () => {
    writeFileSync(file("changelog.md"), stampRelease(BEFORE, "3.2.7", "2026-11-24"));
    expect(run("stamp", "3.2.7").status).toBe(0);
    expect(guideVersion(guide())).toBe("3.2.7");
  });

  test("stamping an earlier release again leaves the guide on the newest", () => {
    run("stamp", "3.2.7", "2026-11-24");
    expect(run("stamp", "3.2.6").status).toBe(0);
    expect(guideVersion(guide())).toBe("3.2.7");
  });

  test("stamp writes neither file when the guide has no version line", () => {
    writeFileSync(file("user-guide.md"), "# User Guide\n");
    const result = run("stamp", "3.2.7", "2026-11-24");
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("user-guide.md has no line");
    expect(changelog()).toBe(BEFORE);
    expect(guide()).toBe("# User Guide\n");
  });

  test("stamp writes neither file when there is nothing to release", () => {
    writeFileSync(file("changelog.md"), "# Changelog\n\n## [Unreleased]\n");
    expect(run("stamp", "3.2.7").status).toBe(1);
    expect(guide()).toBe(GUIDE);
  });

  test("check passes once both are stamped, and names the one that isn't", () => {
    expect(run("check", "v3.2.7").stderr).toContain("The changelog has no section for 3.2.7.");
    run("stamp", "3.2.7", "2026-11-24");
    expect(run("check", "v3.2.7").status).toBe(0);

    writeFileSync(file("user-guide.md"), GUIDE);
    const result = run("check", "v3.2.7");
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("The user guide covers 3.2.6, not 3.2.7.");
  });
});
