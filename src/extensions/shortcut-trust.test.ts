// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// @vitest-environment jsdom

// Which extensions' shortcut defaults come before others': the official ones
// (ids under "safelight", which only official extensions may run under) and
// those installed from a repository on the verified list.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { trustedForShortcuts } from "./shortcut-trust";
import { useTrust } from "./trust";
import { rememberSource } from "./sources";

const EMPTY = { verified: [], reviewed: {}, repos: [], owners: [], reason: {} };

beforeEach(() => {
  localStorage.clear();
  useTrust.setState({ list: { ...EMPTY, verified: ["anthonyreimche/image-comparison-tools"] } });
});

afterEach(() => {
  useTrust.setState({ list: EMPTY });
});

describe("trustedForShortcuts", () => {
  it("trusts an official extension", () => {
    expect(trustedForShortcuts("safelight.crop")).toBe(true);
  });

  it("trusts an extension installed from a verified repository", () => {
    rememberSource("com.safelight.image-comparison", "anthonyreimche/Image-Comparison-Tools");
    expect(trustedForShortcuts("com.safelight.image-comparison")).toBe(true);
  });

  it("doesn't trust one from another repository, or one with no recorded source", () => {
    rememberSource("acme.tool", "acme/tool");
    expect(trustedForShortcuts("acme.tool")).toBe(false);
    expect(trustedForShortcuts("com.example.clash-m")).toBe(false);
  });
});
