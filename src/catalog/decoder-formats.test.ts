// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The format a file is, read from its name however that is spelled.

import { describe, expect, it } from "vitest";
import { fileFormat } from "./decoder-formats";

describe("fileFormat", () => {
  it("is one format for every spelling of it", () => {
    for (const name of ["a.jpg", "a.JPG", "a.jpeg", "a.b.Jpeg"])
      expect(fileFormat(name), name).toEqual({ id: "jpeg", label: "JPEG", raw: false });
    for (const name of ["a.tif", "a.TIFF"]) expect(fileFormat(name)?.label, name).toBe("TIFF");
    for (const name of ["a.heic", "a.HIF"]) expect(fileFormat(name)?.label, name).toBe("HEIC / HEIF");
  });

  it("is a format of its own for each kind of RAW", () => {
    expect(fileFormat("a.NEF")).toEqual({ id: "nef", label: "NEF", raw: true });
    expect(fileFormat("a.dng")?.id).toBe("dng");
  });

  it("is null for a file Safelight doesn't open itself", () => {
    for (const name of ["clip.mp4", "notes", ""]) expect(fileFormat(name), name).toBeNull();
  });
});
