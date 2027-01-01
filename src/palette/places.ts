// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Folders and photos of the open project by name, and going to one.

import { photoDisplayName } from "@/catalog/copy-name";
import type { CatalogPhoto } from "@/catalog/types";
import { hasModule } from "@/extensions/registry";
import { t, tEnglish } from "@/i18n";
import {
  gridList,
  visibleIndex,
  visibleList,
  visibleStack,
} from "@/modules/library/photo-navigation";
import { groupsOf } from "@/modules/library/photo-groups";
import type { FolderNode } from "@/project/folder-node";
import { useProjectStore } from "@/project/project-store";
import { useCatalogStore } from "@/state/catalog-store";
import { detachedModule, goToModule, shownModule } from "@/state/detach";
import { useUIStore } from "@/state/ui-store";
import type { PaletteItem } from "./commands";
import type { Searchable } from "./match";

const parentOf = (path: string) => path.split("/").slice(0, -1).join("/");

/** The project's folders. A pop-out of another module has none: its Library is
 *  in another window, which keeps its own folder. */
export function folderItems(): PaletteItem[] {
  const { tree, root } = useProjectStore.getState();
  const own = detachedModule();
  if (!root || !tree || !hasModule("library") || (own !== null && own !== "library")) return [];
  const items: PaletteItem[] = [];
  const active = useUIStore.getState().activeFolder;
  const add = (node: FolderNode) => {
    const whole = node.path === "";
    items.push({
      id: `folder:${node.path}`,
      title: whole ? t("palette.projectFolder") : node.name,
      alias: whole ? tEnglish("palette.projectFolder") : undefined,
      where: whole ? node.name : parentOf(node.path),
      checked: (active ?? "") === node.path,
      run: () => {
        goToModule("library");
        useUIStore.getState().setActiveFolder(whole ? null : node.path);
      },
    });
    node.children.forEach(add);
  };
  add(tree);
  return items;
}

/** Whether a palette row's id is a folder's or a photo's here. */
export const isPlace = (id: string): boolean => /^(folder|photo):/.test(id);

export const searchPhoto = (photo: CatalogPhoto): Searchable => ({
  title: photoDisplayName(photo),
  where: photo.folder,
});

export const photoRow = (photo: CatalogPhoto): PaletteItem => ({
  id: `photo:${photo.id}`,
  ...searchPhoto(photo),
  checked: useCatalogStore.getState().activePhotoId === photo.id,
  run: () => goToPhoto(photo),
});

/** Show `photo`: in Develop it opens there; anywhere else the Library shows it
 *  in its grid. */
export function goToPhoto(photo: CatalogPhoto): void {
  const here = shownModule();
  if (here !== "develop") {
    if (here !== "library") goToModule(hasModule("library") ? "library" : "develop");
    revealInGrid(photo);
  }
  useCatalogStore.getState().select(photo.id);
}

/** Give the grid a cell for `photo`, changing no more of what it shows than
 *  that takes: its folder, then the filters, then the stack or the group it is
 *  folded away in. */
function revealInGrid(photo: CatalogPhoto): void {
  const ui = () => useUIStore.getState();
  const { id } = photo;
  const passes = () => visibleIndex(id) !== -1 || visibleStack(id) !== undefined;
  if (!passes()) ui().setActiveFolder(photo.folder);
  if (!passes()) ui().clearFilters();
  const stack = visibleStack(id);
  if (visibleIndex(id) === -1 && stack && !stack.expanded) ui().toggleStack(stack.stackId);
  if (gridList().some((p) => p.id === id)) return;
  const at = visibleIndex(id);
  const group = groupsOf(visibleList())?.find((g) => at >= g.start && at < g.start + g.count);
  if (group && ui().closedGroups.has(group.key)) ui().toggleGroup(group.key);
}
