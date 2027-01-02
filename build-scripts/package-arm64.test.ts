// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A release's ARM64 installers for Windows and Linux: what is built, and that each file's
// name keeps it from a computer it can't run on.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { pickAsset } from "../electron/self-update.cjs";
import { builderArgs } from "./package-arm64.mjs";

const read = (path: string) => readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)), "utf8");

const X64 = [
  "Safelight-3.4.0-x86_64.flatpak",
  "Safelight-3.4.0.AppImage",
  "safelight-3.4.0.x86_64.rpm",
  "Safelight.Setup.3.4.0.exe",
  "safelight_3.4.0_amd64.deb",
];

/** The files a build leaves on the release, where GitHub turns a space into a dot. */
function named(platform: string): string[] {
  const args = builderArgs(platform);
  const pattern = (target: string) => args.find((arg) => arg.startsWith(`-c.${target}.artifactName=`))?.split("=")[1];
  // electron-builder's own names for the targets without one here.
  const own: Record<string, string> = { deb: "safelight_${version}_arm64.deb", flatpak: "Safelight-${version}-aarch64.flatpak" };
  const extension: Record<string, string> = { nsis: "exe", appImage: "AppImage" };
  const targets = platform === "win32" ? ["nsis"] : ["appImage", "deb", "rpm", "flatpak"];
  return targets.map((target) =>
    (pattern(target) ?? own[target])
      .replace("${version}", "3.4.0")
      .replace("${ext}", extension[target] ?? target)
      .replaceAll(" ", "."),
  );
}
const ARM64 = [...named("win32"), ...named("linux")];
// GitHub lists a release's files by name, whatever the case.
const release = [...X64, ...ARM64].sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1)).map((name) => ({ name }));

describe("what is built", () => {
  it("is the installer on Windows", () => {
    expect(builderArgs("win32")).toEqual(expect.arrayContaining(["--win", "nsis", "--arm64"]));
  });

  it("is the AppImage, .deb, .rpm and Flatpak on Linux", () => {
    expect(builderArgs("linux")).toEqual(expect.arrayContaining(["--linux", "AppImage", "deb", "rpm", "flatpak", "--arm64"]));
  });

  it("is never uploaded by electron-builder itself", () => {
    for (const platform of ["win32", "linux"]) expect(builderArgs(platform).join(" ")).toContain("--publish never");
  });

  it("is refused on a Mac, whose own script builds both", () => {
    expect(() => builderArgs("darwin")).toThrow(/package-mac/);
  });
});

describe("the names on a release", () => {
  it.each([
    [".exe", "installer", "Safelight.Setup.arm64.3.4.0.exe", "Safelight.Setup.3.4.0.exe"],
    [".deb", "package", "safelight_3.4.0_arm64.deb", "safelight_3.4.0_amd64.deb"],
    [".rpm", "package", "safelight-arm64-3.4.0.rpm", "safelight-3.4.0.x86_64.rpm"],
    [".AppImage", "replace", "Safelight-3.4.0-arm64.AppImage", "Safelight-3.4.0.AppImage"],
  ] as const)("give an ARM computer its %s and any other the x64 one", (ext, kind, arm64, x64) => {
    expect(pickAsset(release, { kind, ext, arch: "arm64" })?.name).toBe(arm64);
    expect(pickAsset(release, { kind, ext, arch: "x64" })?.name).toBe(x64);
  });

  // Safelight 3.2.7 and older take the first file of their kind in the list.
  it.each([".exe", ".deb", ".rpm"])("put the x64 %s first, which an old Safelight updates to", (ext) => {
    expect(X64).toContain(release.find(({ name }) => name.endsWith(ext))?.name);
  });
});

describe("the workflows", () => {
  it.each(["release.yml", "milestone-release.yml", "prerelease.yml", "arm64.yml"])("%s builds them on ARM machines", (name) => {
    const workflow = read(`.github/workflows/${name}`);
    expect(workflow).toContain("node build-scripts/package-arm64.mjs");
    expect(workflow).toContain("windows-11-arm");
    expect(workflow).toContain("ubuntu-24.04-arm");
  });

  it("don't take an ARM file on the release for the x64 build being done", () => {
    const workflow = read(".github/workflows/milestone-release.yml");
    const arm = /test\("([^"]+)"; "i"\)/.exec(workflow)?.[1];
    expect(arm).toBeDefined();
    const isArm = new RegExp(arm as string, "i");
    expect(ARM64.filter((name) => !isArm.test(name))).toEqual([]);
    expect(X64.filter((name) => isArm.test(name))).toEqual([]);
  });
});
