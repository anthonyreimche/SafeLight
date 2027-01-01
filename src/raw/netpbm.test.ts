// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { describe, expect, it } from "vitest";
import { isDeepNetpbmHead, isNetpbmName } from "./netpbm";

describe("isNetpbmName", () => {
  it("accepts the four Netpbm extensions in any case", () => {
    expect(isNetpbmName("scan.ppm")).toBe(true);
    expect(isNetpbmName("scan.PGM")).toBe(true);
    expect(isNetpbmName("scan.Pbm")).toBe(true);
    expect(isNetpbmName("scan.pnm")).toBe(true);
  });

  it("rejects other names", () => {
    expect(isNetpbmName("scan.jpg")).toBe(false);
    expect(isNetpbmName("ppm")).toBe(false);
    expect(isNetpbmName("scan.ppm.jpg")).toBe(false);
    expect(isNetpbmName("")).toBe(false);
  });
});

describe("isDeepNetpbmHead", () => {
  const deep = (head: string) => isDeepNetpbmHead(new TextEncoder().encode(head));

  it("goes by the white the header names", () => {
    expect(deep("P6\n# a scan\n2 1\n65535\n\0")).toBe(true);
    expect(deep("P5 2 1 4095 \0")).toBe(true);
    expect(deep("P5 2 1 255 \0")).toBe(false);
    expect(deep("P4\n2 1\n\0")).toBe(false);
  });

  it("is true where the header runs on, which may yet name one", () => {
    expect(deep("P6\n# a long comment that isn't over")).toBe(true);
    expect(deep("P1\n# a long comment that isn't over")).toBe(false);
    expect(deep("JFIF")).toBe(false);
  });
});
