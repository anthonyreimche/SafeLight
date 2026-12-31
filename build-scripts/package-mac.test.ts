// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// How a release's Mac build is signed: with Apple's certificate and notarized when all
// five secrets are set, sealed without one when none are, and never something between.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { builderArgs, builderEnv, checks, hasCertificate, SECRETS } from "./package-mac.mjs";

const secrets = {
  MAC_CSC_LINK: "cDEy",
  MAC_CSC_KEY_PASSWORD: "certificate password",
  APPLE_API_KEY: "-----BEGIN PRIVATE KEY-----",
  APPLE_API_KEY_ID: "KEY1234567",
  APPLE_API_ISSUER: "00000000-0000-0000-0000-000000000000",
};
// GitHub hands a step an empty string for a secret the repository doesn't have.
const unset = Object.fromEntries(SECRETS.map((name) => [name, ""]));

describe("whether a Mac build has a certificate", () => {
  it("has one when every secret is set", () => {
    expect(hasCertificate(secrets)).toBe(true);
  });

  it.each([
    ["missing", {}],
    ["empty", unset],
  ])("has none when every secret is %s", (_, env) => {
    expect(hasCertificate(env)).toBe(false);
  });

  it.each(SECRETS)("stops the build when only %s is missing", (name) => {
    expect(() => hasCertificate({ ...secrets, [name]: "" })).toThrow(name);
  });

  it("names the missing secrets, and never prints one", () => {
    const env = { ...unset, MAC_CSC_LINK: secrets.MAC_CSC_LINK, MAC_CSC_KEY_PASSWORD: secrets.MAC_CSC_KEY_PASSWORD };
    expect(() => hasCertificate(env)).toThrow(/APPLE_API_KEY, APPLE_API_KEY_ID, APPLE_API_ISSUER/);
    expect(() => hasCertificate(env)).not.toThrow(secrets.MAC_CSC_KEY_PASSWORD);
  });
});

describe("a build with the certificate", () => {
  const env = builderEnv({ PATH: "/bin", CSC_IDENTITY_AUTO_DISCOVERY: "false", ...secrets }, "/tmp/key.p8");

  it("hands electron-builder the certificate, and the notary key as a file", () => {
    expect(env).toMatchObject({
      PATH: "/bin",
      CSC_LINK: secrets.MAC_CSC_LINK,
      CSC_KEY_PASSWORD: secrets.MAC_CSC_KEY_PASSWORD,
      APPLE_API_KEY: "/tmp/key.p8",
      APPLE_API_KEY_ID: secrets.APPLE_API_KEY_ID,
      APPLE_API_ISSUER: secrets.APPLE_API_ISSUER,
    });
  });

  it("lets it look the certificate up: `false` would skip signing without a word", () => {
    expect(env).not.toHaveProperty("CSC_IDENTITY_AUTO_DISCOVERY");
  });

  it("fails instead of packaging an unsigned app", () => {
    expect(builderArgs(true)).toContain("-c.mac.forceCodeSigning=true");
  });

  it("is checked the way a Mac checks it on first launch", () => {
    const run = checks("Safelight.app", true).map((command) => command.join(" "));
    expect(run).toEqual([
      "codesign --verify --deep --strict Safelight.app",
      "xcrun stapler validate Safelight.app",
      "spctl --assess --type execute --verbose Safelight.app",
    ]);
  });
});

describe("a build without one", () => {
  const env = builderEnv({ PATH: "/bin", ...unset }, null);

  it("leaves out the empty secrets, which electron-builder would try to import", () => {
    expect(env).toEqual({ PATH: "/bin", CSC_IDENTITY_AUTO_DISCOVERY: "false" });
  });

  it("still seals the app, so macOS doesn't call it damaged", () => {
    expect(builderArgs(false)).toContain("-c.mac.identity=-");
    expect(checks("Safelight.app", false)).toEqual([["codesign", "--verify", "--deep", "--strict", "Safelight.app"]]);
  });
});

describe("the release workflows", () => {
  const read = (name: string) =>
    readFileSync(fileURLToPath(new URL(`../.github/workflows/${name}`, import.meta.url)), "utf8");

  it.each(["release.yml", "milestone-release.yml"])("%s packages the Mac app with this script", (name) => {
    const workflow = read(name);
    expect(workflow).toContain("node build-scripts/package-mac.mjs");
    expect(workflow).not.toMatch(/electron-builder --mac/);
    for (const secret of SECRETS) expect(workflow).toContain(`${secret}: \${{ secrets.${secret} }}`);
  });
});
