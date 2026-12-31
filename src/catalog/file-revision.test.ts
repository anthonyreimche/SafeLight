// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The revision that tells a photo's decoded pixels from those of its file as it
// was before another program saved it again (#493).

import { describe, expect, it } from "vitest";
import { contentsRevision, hashContents, nextFileRevision, resizedRevision, writtenSince } from "./file-revision";

const bytes = (...values: number[]) => new Uint8Array(values).buffer;
const IMPORTED = 1_000;
const photo = { fileSize: 4, dateImported: IMPORTED };
const file = { size: 4, lastModified: IMPORTED + 500 };

describe("hashContents", () => {
  it("names contents, not files: the same bytes alike, a changed byte apart", async () => {
    const name = await hashContents(bytes(1, 2, 3, 4));
    expect(name).toMatch(/^[0-9a-f]{16}$/);
    expect(await hashContents(bytes(1, 2, 3, 4))).toBe(name);
    expect(await hashContents(bytes(1, 2, 3, 5))).not.toBe(name);
  });
});

describe("nextFileRevision", () => {
  it("is new for contents that changed, at the same size too", () => {
    const first = nextFileRevision(photo, file, "aa", 5);
    expect(nextFileRevision({ ...photo, fileRevision: first }, file, "bb", 6)).not.toBe(first);
  });

  it("stays while the contents do", () => {
    const first = nextFileRevision(photo, file, "aa", 5);
    expect(nextFileRevision({ ...photo, fileRevision: first }, { ...file, lastModified: 9_000 }, "aa", 6)).toBe(first);
  });

  it("is new for contents that come back", () => {
    const first = nextFileRevision(photo, file, "aa", 5);
    const second = nextFileRevision({ ...photo, fileRevision: first }, file, "bb", 6);
    expect(nextFileRevision({ ...photo, fileRevision: second }, file, "aa", 7)).not.toBe(first);
  });

  it("is new for the same contents once they decode", () => {
    const failed = nextFileRevision(photo, file, "aa", 5);
    expect(nextFileRevision({ ...photo, fileRevision: failed, decodeError: "no" }, file, "aa", 6)).not.toBe(failed);
  });

  it("is new on every read where contents can't be hashed", () => {
    const first = nextFileRevision(photo, file, null, 5);
    expect(nextFileRevision({ ...photo, fileRevision: first }, file, null, 6)).not.toBe(first);
  });
});

describe("nextFileRevision of a photo whose contents were hashed before (#496)", () => {
  const hashed = { ...photo, fileModified: IMPORTED, fileHash: "aa" };

  it("knows the same contents by the hash alone, whenever the file was written", () => {
    expect(contentsRevision({ fileRevision: nextFileRevision(hashed, file, "aa", 5) })).toBeUndefined();
    expect(contentsRevision({ fileRevision: nextFileRevision(hashed, file, "bb", 5) })).toBeDefined();
  });

  it("goes by the time the file had when no hash was kept, not by the import's clock", () => {
    const ahead = { ...photo, fileModified: IMPORTED + 500 };
    expect(contentsRevision({ fileRevision: nextFileRevision(ahead, file, "aa", 5) })).toBeUndefined();
  });

  it("keeps the revision an open gave a resized file until its contents were read", () => {
    const resized = { ...photo, fileRevision: resizedRevision(file.size) };
    expect(nextFileRevision(resized, file, "aa", 5)).toBe(resized.fileRevision);
    const read = { ...resized, fileModified: file.lastModified, fileHash: "aa" };
    expect(nextFileRevision(read, file, "aa", 6)).toBe(resized.fileRevision);
    expect(nextFileRevision(read, file, "bb", 6)).not.toBe(resized.fileRevision);
  });
});

describe("writtenSince", () => {
  it("compares with the time the file had when it was read, give or take a file system's rounding", () => {
    const read = { ...photo, fileModified: 100_000 };
    expect(writtenSince(read, 100_000)).toBe(false);
    expect(writtenSince(read, 102_000)).toBe(false);
    expect(writtenSince(read, 98_000)).toBe(false);
    expect(writtenSince(read, 103_000)).toBe(true);
    expect(writtenSince(read, 90_000)).toBe(true);
  });

  it("compares with the import for a photo from an earlier version", () => {
    expect(writtenSince(photo, IMPORTED)).toBe(false);
    expect(writtenSince(photo, IMPORTED + 1)).toBe(true);
  });
});

describe("contentsRevision", () => {
  const read = (over: Partial<typeof file>) =>
    contentsRevision({ fileRevision: nextFileRevision(photo, { ...file, ...over }, "aa", 5) });

  it("is none for a photo never read again, or read again as it was imported", () => {
    expect(contentsRevision({})).toBeUndefined();
    expect(read({ lastModified: IMPORTED - 1 })).toBeUndefined();
  });

  it("is the revision of a file written or resized since its import", () => {
    expect(read({})).toBeDefined();
    expect(read({ lastModified: IMPORTED - 1, size: 5 })).toBeDefined();
  });
});
