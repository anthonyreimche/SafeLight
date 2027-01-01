// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The Microsoft Store package: whose it is, and that a release without an identity yet
// skips it instead of making one the Store would refuse.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { LANGUAGES, type ShippedLanguage } from "@/i18n/language-list";
import { builderArgs, storeIdentity, TRIAL } from "./package-store.mjs";

const read = (path: string) => readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)), "utf8");
const { build } = JSON.parse(read("package.json")) as {
  build: { files: string[]; appx: Record<string, string | string[]> };
};
const identity = {
  identityName: "12345AnthonyReimche.Safelight",
  publisher: "CN=00000000-0000-0000-0000-000000000000",
  publisherDisplayName: "Anthony Reimche",
};

describe("the package's identity", () => {
  it("is Partner Center's three values", () => {
    expect(storeIdentity({ ...build.appx, ...identity })).toEqual(identity);
  });

  it("is missing until the name is reserved", () => {
    expect(storeIdentity({})).toBeNull();
  });

  it.each(Object.keys(identity))("stops when only %s is missing", (name) => {
    expect(() => storeIdentity({ ...identity, [name]: undefined })).toThrow(name);
  });

  it("is made up for a trial, and nobody could take it for the real one", () => {
    expect(builderArgs(TRIAL)).toEqual(
      expect.arrayContaining(["appx", "--x64", "-c.appx.identityName=Safelight.Trial", "-c.appx.publisher=CN=Safelight Trial"]),
    );
  });
});

describe("the package", () => {
  // The Store takes only some codes, so one sent in is added there by hand.
  it("lists every language Safelight is complete in", () => {
    const complete = LANGUAGES.filter((language: ShippedLanguage) => !language.community);
    expect(build.appx.languages).toEqual(complete.map((language) => language.code));
  });

  it("holds the code that keeps its data safe", () => {
    expect(build.files).toContain("electron/store-copy.cjs");
  });

  it("is made with every release", () => {
    for (const name of ["release.yml", "milestone-release.yml"]) {
      expect(read(`.github/workflows/${name}`)).toContain("node build-scripts/package-store.mjs");
    }
  });
});
