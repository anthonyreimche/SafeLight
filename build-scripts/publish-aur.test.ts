// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { packageUpdate, releasedPackage, withRelease } from "./publish-aur.mjs";

const aur = (name: string) => readFileSync(fileURLToPath(new URL(`aur/${name}`, import.meta.url)), "utf8").replace(/\r\n/g, "\n");
const PKGBUILD = aur("PKGBUILD");
const SRCINFO = aur(".SRCINFO");
const field = (source: string, name: string) =>
  [...source.matchAll(new RegExp(`^\\s*${name} ?= ?(.+)$`, "gm"))].map((m) => m[1]);
const current = field(SRCINFO, "pkgver")[0];
const sha256 = "ab".repeat(32);

describe("the Arch package", () => {
  const list = (name: string) =>
    [...(new RegExp(`^${name}=\\(([^)]*)\\)`, "m").exec(PKGBUILD)?.[1] ?? "").matchAll(/['"]([^'"]+)['"]/g)].map((m) =>
      m[1].replaceAll("$url", field(PKGBUILD, "url")[0].replaceAll("'", "")).replaceAll("$pkgver", current),
    );

  // The AUR shows .SRCINFO and builds PKGBUILD, so an edit to one alone misleads.
  test.each(["arch", "license", "depends", "optdepends", "provides", "conflicts", "options", "source", "noextract", "sha256sums"])(
    ".SRCINFO has PKGBUILD's %s",
    (name) => {
      expect(list(name).length).toBeGreaterThan(0);
      expect(field(SRCINFO, name)).toEqual(list(name));
    },
  );

  test(".SRCINFO has PKGBUILD's version", () => {
    expect(field(PKGBUILD, "pkgver")).toEqual([current]);
    expect(field(PKGBUILD, "pkgrel")).toEqual(field(SRCINFO, "pkgrel"));
  });

  test("doesn't put the maintainer's address where spammers' scripts read it", () => {
    expect(PKGBUILD + SRCINFO).not.toMatch(/[\w.+-]+@[\w-]+\.\w/);
  });
});

describe("releasedPackage", () => {
  const release = (over = {}) => ({
    tag_name: "v3.4.0",
    prerelease: false,
    draft: false,
    assets: [
      { name: "Safelight-3.4.0.AppImage", digest: `sha256:${"cd".repeat(32)}` },
      { name: "safelight-3.4.0.pacman", digest: `sha256:${sha256}` },
    ],
    ...over,
  });

  test("takes the version and the checksum GitHub published for the Arch file", () => {
    expect(releasedPackage(release())).toEqual({ version: "3.4.0", sha256 });
  });

  test("refuses a pre-release or a draft, which Arch users never asked for", () => {
    expect(() => releasedPackage(release({ prerelease: true }))).toThrow(/pre-release/);
    expect(() => releasedPackage(release({ draft: true }))).toThrow(/draft/);
    expect(() => releasedPackage(release({ tag_name: "v3.4.0-beta.1" }))).toThrow(/v3\.4\.0-beta\.1/);
  });

  test("refuses a release without the Arch file or its checksum", () => {
    expect(() => releasedPackage(release({ assets: [] }))).toThrow(/safelight-3\.4\.0\.pacman/);
    expect(() => releasedPackage(release({ assets: [{ name: "safelight-3.4.0.pacman", digest: null }] }))).toThrow(
      /checksum/,
    );
  });
});

describe("withRelease", () => {
  const next = { version: "9.8.7", sha256, pkgrel: 1 };

  test("moves both files to the release and changes nothing else", () => {
    for (const source of [PKGBUILD, SRCINFO]) {
      const updated = withRelease(source, next);
      expect(field(updated, "pkgver")).toEqual(["9.8.7"]);
      expect(updated).toContain(sha256);
      expect(updated).not.toContain(current);
      expect(withRelease(updated, { version: current, sha256: field(SRCINFO, "sha256sums")[0], pkgrel: 1 })).toBe(source);
    }
    expect(field(withRelease(SRCINFO, next), "source")).toEqual([
      "https://github.com/anthonyreimche/SafeLight/releases/download/v9.8.7/safelight-9.8.7.pacman",
    ]);
  });

  test("leaves a dependency's version alone when it matches the old one", () => {
    expect(withRelease(`pkgver = 3.3.0\n\tdepends = foo>=3.3.0\n`, next)).toBe("pkgver = 9.8.7\n\tdepends = foo>=3.3.0\n");
  });
});

describe("packageUpdate", () => {
  const files = { PKGBUILD, ".SRCINFO": SRCINFO, LICENSE: "0BSD\n" };
  const release = { version: "3.4.0", sha256 };
  const published = packageUpdate(files, {}, release)!;

  test("starts a new version at package release 1", () => {
    expect(field(published.PKGBUILD, "pkgrel")).toEqual(["1"]);
    expect(field(published[".SRCINFO"], "pkgver")).toEqual(["3.4.0"]);
    expect(published.LICENSE).toBe("0BSD\n");
  });

  test("has nothing to do when the AUR already has it", () => {
    expect(packageUpdate(files, published, release)).toBeNull();
  });

  // Arch only offers an update when the number goes up.
  test("counts a packaging fix up from the AUR's package release", () => {
    const fixed = { ...files, PKGBUILD: PKGBUILD.replace("'xdg-utils'", "'xdg-utils'\n  'zlib'") };
    const second = packageUpdate(fixed, published, release)!;
    expect(field(second.PKGBUILD, "pkgrel")).toEqual(["2"]);
    expect(field(second[".SRCINFO"], "pkgrel")).toEqual(["2"]);
    expect(packageUpdate(fixed, second, release)).toBeNull();
  });

  test("never takes Arch users back to an earlier version", () => {
    expect(packageUpdate(files, published, { ...release, version: "3.3.9" })).toBeNull();
    const ten = packageUpdate(files, published, { ...release, version: "3.10.0" });
    expect(ten && field(ten.PKGBUILD, "pkgver")).toEqual(["3.10.0"]);
  });
});
