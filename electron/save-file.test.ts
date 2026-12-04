// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The name an extension suggests for api.files.saveText/saveBytes only seeds the
// save dialogue: it must reach it as one plain file name every system accepts.

import { describe, expect, it } from "vitest";
import { saveFileName, saveFilters } from "./save-file.cjs";

describe("saveFileName", () => {
  it("keeps an ordinary name", () => {
    expect(saveFileName("Warm look.cube")).toBe("Warm look.cube");
    expect(saveFileName("safelight-layouts.json")).toBe("safelight-layouts.json");
  });

  it("keeps only the last segment of a path", () => {
    expect(saveFileName("../../etc/passwd")).toBe("passwd");
    expect(saveFileName("C:\\Windows\\System32\\drivers\\hosts")).toBe("hosts");
    expect(saveFileName("/home/me/.bashrc")).toBe("bashrc");
  });

  it("replaces characters a file system refuses", () => {
    expect(saveFileName('a<b>c:d"e|f?g*h.txt')).toBe("a_b_c_d_e_f_g_h.txt");
    expect(saveFileName("tab\there\u0000.txt")).toBe("tab_here_.txt");
  });

  it("drops dots and spaces from either end, so the file is neither hidden nor renamed", () => {
    expect(saveFileName("  notes.txt. . ")).toBe("notes.txt");
    expect(saveFileName("...hidden")).toBe("hidden");
  });

  it("steps around the reserved device names", () => {
    expect(saveFileName("CON")).toBe("_CON");
    expect(saveFileName("nul.txt")).toBe("_nul.txt");
    expect(saveFileName("com1.json")).toBe("_com1.json");
    expect(saveFileName("console.txt")).toBe("console.txt");
  });

  it("names an empty or unusable suggestion Untitled", () => {
    expect(saveFileName("")).toBe("Untitled");
    expect(saveFileName("  ")).toBe("Untitled");
    expect(saveFileName("..")).toBe("Untitled");
    expect(saveFileName("a/")).toBe("a");
    expect(saveFileName(undefined)).toBe("Untitled");
    expect(saveFileName(42)).toBe("42");
  });

  it("shortens a long name and keeps its extension", () => {
    const name = saveFileName(`${"x".repeat(400)}.cube`);
    expect(name.length).toBe(200);
    expect(name.endsWith("x.cube")).toBe(true);
  });

  it("measures a long name in UTF-8 bytes, which ext4 and APFS cap at 255", () => {
    const name = saveFileName(`${"写".repeat(150)}.cube`);
    expect(Buffer.byteLength(name)).toBeLessThanOrEqual(200);
    expect(name).toBe(`${"写".repeat(65)}.cube`);
  });

  it("never cuts a character in half", () => {
    const name = saveFileName(`${"📷".repeat(100)}.png`);
    expect(Buffer.byteLength(name)).toBeLessThanOrEqual(200);
    expect(name).toBe(`${"📷".repeat(49)}.png`);
  });
});

describe("saveFilters", () => {
  it("offers the name's own type first, then every file", () => {
    expect(saveFilters("Look.cube")).toEqual([
      { name: "CUBE file", extensions: ["cube"] },
      { name: "All files", extensions: ["*"] },
    ]);
  });

  it("offers nothing for a name without a usable extension", () => {
    expect(saveFilters("README")).toEqual([]);
    expect(saveFilters("odd.ext with space")).toEqual([]);
  });
});
