// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { CatalogPhoto } from "@/catalog/photo";
import type { FolderNode } from "./folder-node";

/** `tree`, as the scan found it on disk, with each photo whose original is missing
 *  counted in its folder, so a folder counts the catalogue's photos as All Photos
 *  does. A folder that is gone with its photos is added, marked `gone`, so they
 *  can be found. A virtual copy isn't counted, as the scan counts files. The
 *  tree itself is returned when no photo is missing. */
export function withMissingPhotos(tree: FolderNode, photos: readonly CatalogPhoto[]): FolderNode {
  const missing = photos.filter((photo) => photo.missing && !photo.copyOf);
  if (missing.length === 0) return tree;
  const root = clone(tree);
  for (const photo of missing) {
    let at = root;
    for (const name of photo.folder === "" ? [] : photo.folder.split("/")) {
      const path = at.path === "" ? name : `${at.path}/${name}`;
      let child = at.children.find((c) => c.path === path);
      if (!child) {
        child = { name, path, children: [], count: 0, gone: true };
        at.children.push(child);
        at.children.sort((a, b) => a.name.localeCompare(b.name));
      }
      at = child;
    }
    at.count++;
  }
  return root;
}

function clone(node: FolderNode): FolderNode {
  return { ...node, children: node.children.map(clone) };
}
