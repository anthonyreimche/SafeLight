// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The folder tree counts the catalogue's photos, not only the files on disk: a
// photo whose original is missing still counts in its folder, as All Photos
// counts it, and a folder that is gone with its photos still shows.

import { describe, expect, it } from "vitest";
import type { CatalogPhoto } from "@/catalog/types";
import { photo } from "@/catalog/stored-edit.fixtures";
import type { FolderNode } from "./folder-node";
import { withMissingPhotos } from "./folder-counts";

const node = (path: string, count: number, children: FolderNode[] = []): FolderNode => ({
  name: path === "" ? "shoot" : path.slice(path.lastIndexOf("/") + 1),
  path,
  count,
  children,
});

const gone = (n: FolderNode): FolderNode => ({ ...n, gone: true });

const TREE = node("", 2, [node("Day 1", 3), node("Day 2", 1)]);

const missingIn = (id: string, folder: string, over: Partial<CatalogPhoto> = {}): CatalogPhoto => ({
  ...photo(id),
  folder,
  relPath: folder ? `${folder}/${id}.NEF` : `${id}.NEF`,
  missing: true,
  ...over,
});

describe("withMissingPhotos", () => {
  it("is the tree itself when no photo is missing", () => {
    expect(withMissingPhotos(TREE, [photo("a")])).toBe(TREE);
  });

  it("counts a missing photo in its folder", () => {
    const tree = withMissingPhotos(TREE, [missingIn("a", "Day 1"), missingIn("b", ""), missingIn("c", "Day 1")]);
    expect(tree).toEqual(node("", 3, [node("Day 1", 5), node("Day 2", 1)]));
    expect(TREE.children[0].count).toBe(3);
  });

  it("counts a virtual copy no more than the scan does", () => {
    const tree = withMissingPhotos(TREE, [missingIn("a", "Day 2"), missingIn("a2", "Day 2", { copyOf: "a" })]);
    expect(tree.children[1].count).toBe(2);
  });

  it("shows a folder that is gone with its missing photos, in name order", () => {
    const tree = withMissingPhotos(TREE, [missingIn("a", "Archive/2019")]);
    expect(tree.children.map((c) => c.path)).toEqual(["Archive", "Day 1", "Day 2"]);
    expect(tree.children[0]).toEqual(gone(node("Archive", 0, [gone(node("Archive/2019", 1))])));
  });

  // The Folders panel offers no disk action on it, and dims it.
  it("marks a folder it adds as gone, and no folder the scan found", () => {
    const tree = withMissingPhotos(TREE, [missingIn("a", "Day 1/Picks"), missingIn("b", "Day 1")]);
    expect(tree.gone).toBeUndefined();
    expect(tree.children[0].gone).toBeUndefined();
    expect(tree.children[0].children[0].gone).toBe(true);
  });
});
