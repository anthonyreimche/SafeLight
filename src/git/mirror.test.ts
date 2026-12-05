// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The catalogue as its history's files: git's own blob ids, every record the
// storage holds (photos other windows added included), and a photo's id
// worked out again only when its record, edit or stamps changed.

import { describe, expect, it } from "vitest";
import type { CatalogPhoto, EditState, StoredPhoto } from "@/catalog/types";
import type { ChangeStamp, PhotoStamps } from "@/project/change-stamps";
import { blobOid, PhotoMirror, type MirrorSource } from "./mirror";
import { localKey, photoKey, photoPath } from "./mirror-format";

const record = (id: string, over: Partial<StoredPhoto> = {}): StoredPhoto =>
  ({
    id,
    filename: `${id}.jpg`,
    relPath: `${id}.jpg`,
    folder: "",
    width: 1,
    height: 1,
    fileSize: 1,
    mimeType: "image/jpeg",
    rating: 0,
    colorLabel: "none",
    flag: "none",
    rotation: 0,
    keywords: [],
    dateCreated: 0,
    dateImported: 0,
    exif: {},
    ...over,
  }) as StoredPhoto;

function source(records: (CatalogPhoto | StoredPhoto)[], edits = new Map<string, EditState>(), stamps = new Map<string, PhotoStamps>()): MirrorSource & { records: (CatalogPhoto | StoredPhoto)[] } {
  const s = {
    records,
    heldRecords: () => s.records,
    heldEditState: (id: string) => edits.get(id),
    changeStampsOf: (id: string) => ({ photo: stamps.get(id), edit: undefined as ChangeStamp | undefined }),
  };
  return s;
}

describe("blob ids", () => {
  it("are git's", async () => {
    expect(await blobOid("")).toBe("e69de29bb2d1d6434b8b29ae775ad8c2e48c5391");
    expect(await blobOid("hello\n")).toBe("ce013625030ba8dba906f756967f9e9ca394464a");
  });
});

describe("the photo mirror", () => {
  it("lists every record the storage holds, shown or kept for other windows", async () => {
    const shown = record("a") as unknown as CatalogPhoto;
    const unshown = record("b");
    const built = await new PhotoMirror().build(source([shown, unshown]));
    expect([...built.keys()]).toEqual(["a", "b"]);
    expect(built.get("b")!.path).toBe(photoPath(photoKey(unshown)));
  });

  it("gives a changed record a new id and keeps an unchanged one's", async () => {
    const s = source([record("a"), record("b")]);
    const mirror = new PhotoMirror();
    const first = await mirror.build(s);
    s.records = [s.records[0], record("b", { rating: 4 })];
    const second = await mirror.build(s);
    expect(second.get("a")).toEqual(first.get("a"));
    expect(second.get("b")!.oid).not.toBe(first.get("b")!.oid);
    expect(await blobOid(mirror.text(s, "b")!)).toBe(second.get("b")!.oid);
    s.records = [s.records[1]];
    expect([...(await mirror.build(s)).keys()]).toEqual(["b"]);
  });

  it("follows a stamp that moved with the record", async () => {
    const stamps = new Map<string, PhotoStamps>([["a", { rating: [1, "w"] }]]);
    const s = source([record("a")], new Map(), stamps);
    const mirror = new PhotoMirror();
    const first = await mirror.build(s);
    stamps.set("a", { rating: [2, "w"] });
    expect((await mirror.build(s)).get("a")!.oid).not.toBe(first.get("a")!.oid);
  });
});

describe("photo keys", () => {
  it("are the photo's path in the project, the same on every computer, as Studio Collab keys them", () => {
    expect(photoKey({ relPath: "2024\\trip\\IMG_1.NEF" })).toBe("p:2024/trip/IMG_1.NEF");
    expect(photoKey({ relPath: "Café/a.jpg" })).toBe(photoKey({ relPath: "Café/a.jpg" }));
    expect(photoKey({ relPath: "a.jpg", copyOf: "local-master-id", copyName: "copy 2" })).toBe("p:a.jpg#copy:copy 2");
    expect(photoKey({ relPath: "a.jpg", copyOf: "m" })).toBe("p:a.jpg#copy:copy");
  });

  it("name a photo's file whatever id its catalogue gave it", async () => {
    const here = await new PhotoMirror().build(source([record("id-here", { relPath: "2024/a.jpg" })]));
    const there = await new PhotoMirror().build(source([record("id-there", { relPath: "2024\\a.jpg" })]));
    expect(here.get("id-here")!.path).toBe(there.get("id-there")!.path);
  });

  it("fall back to the id for a second record with a key another holds", async () => {
    const built = await new PhotoMirror().build(
      source([record("m", { relPath: "a.jpg" }), record("c1", { relPath: "a.jpg", copyOf: "m", copyName: "x" }), record("c2", { relPath: "a.jpg", copyOf: "m", copyName: "x" })]),
    );
    expect(built.get("c1")!.key).toBe("p:a.jpg#copy:x");
    expect(built.get("c2")!.key).toBe(localKey("c2"));
    expect(new Set([...built.values()].map((p) => p.path)).size).toBe(3);
  });
});
