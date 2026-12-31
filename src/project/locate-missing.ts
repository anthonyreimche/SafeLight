// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Locate…: point a photo whose original is missing (CatalogPhoto.missing) at the
// file the person picks, as other photo managers do. The record keeps its id, so
// its edits, ratings and keywords stay; nothing is paired by content. A file the
// catalogue already holds as another photo (the copy a rename brought in) is
// merged into the missing record, and the other photos missing from the same
// folder can follow the picked one to its new folder.

import type { CatalogPhoto } from "@/catalog/types";
import { editedAt } from "@/catalog/edit-times";
import { useCatalogStore } from "@/state/catalog-store";
import { alertDialog, choiceDialog, confirmDialog } from "@/ui/components/ConfirmDialog";
import { resolveDir } from "./folder-ops";
import { isSourceRoot } from "./library-sources";
import { nativeFs, nativePathOf, readFileSlice } from "./native-fs";
import { recountMissingPhotos, useProjectStore } from "./project-store";
import { namesFoldCase, pathKey } from "./reattach";

/** A file in the open project, as Locate… relinks a photo to it. */
export interface PickedFile {
  relPath: string;
  fileHandle: FileSystemFileHandle;
  directoryHandle: FileSystemDirectoryHandle;
  size: number;
}

export interface LocateDeps {
  /** The file the person picks for `photo`; "outside" for one outside the project
   *  folder; null when they cancel. */
  pick(photo: CatalogPhoto): Promise<PickedFile | "outside" | null>;
  /** The file at `relPath` in the project, or null when there is none. */
  fileAt(relPath: string): Promise<PickedFile | null>;
  hasEdits(id: string): boolean;
}

const TITLE = "Locate original";

const folderOf = (relPath: string) => relPath.slice(0, Math.max(0, relPath.lastIndexOf("/")));
const nameOf = (relPath: string) => relPath.slice(relPath.lastIndexOf("/") + 1);
const joinRel = (folder: string, name: string) => (folder ? `${folder}/${name}` : name);
const shownFolder = (folder: string) => folder || useProjectStore.getState().name;

/** Whether Locate… can relink photos of the open project: a library source's
 *  photos come from its server, so they are never pointed at a file, and a folder
 *  that is away has no file to point at. */
export function canLocate(): boolean {
  const { root, folderAway } = useProjectStore.getState();
  return root !== null && !folderAway && !isSourceRoot(root);
}

/** Ask for the file a missing photo's original is now, and relink the photo to
 *  it. Locate… on a virtual copy relinks its master, which its copies follow. */
export async function locateMissingPhoto(id: string, deps: LocateDeps = defaultDeps): Promise<void> {
  const photos = useCatalogStore.getState().photos;
  const asked = photos.find((p) => p.id === id);
  const photo = asked?.copyOf ? photos.find((p) => p.id === asked.copyOf) : asked;
  if (!photo?.missing) return;

  const picked = await deps.pick(photo);
  if (picked === null) return;
  if (picked === "outside") {
    await alertDialog({
      title: TITLE,
      message: `Pick a file inside the project folder, “${useProjectStore.getState().name}”. A photo's original has to be in its project.`,
    });
    return;
  }

  const key = (relPath: string) => pathKey(relPath, namesFoldCase());
  const other = useCatalogStore
    .getState()
    .photos.find((p) => !p.copyOf && p.id !== photo.id && key(p.relPath) === key(picked.relPath));
  if (other && !(await mergeInto(photo, other, deps))) return;

  await relink([[photo, picked]]);
  await relinkFolderMates(photo, picked, deps);
  // The file may sit in a folder put there since the open: the tree is walked again.
  await useProjectStore.getState().refreshTree();
}

/** Take `other`, the photo the catalogue holds the picked file as, out of the way:
 *  dropped when it has no edits, else the one the person says goes. False when
 *  nothing is to be relinked: they cancelled, or kept `other`. */
async function mergeInto(missing: CatalogPhoto, other: CatalogPhoto, deps: LocateDeps): Promise<boolean> {
  const { removePhotos } = useCatalogStore.getState();
  if (!deps.hasEdits(other.id)) {
    const merge = await confirmDialog({
      title: TITLE,
      message:
        `“${other.relPath}” is already in the catalogue as a separate photo, with no edits. ` +
        `Merge it into the missing photo “${missing.relPath}”? The missing photo takes the file and keeps its ` +
        `edits, ratings and keywords, and the separate photo leaves the catalogue.`,
      confirmLabel: "Merge",
    });
    if (!merge) return false;
    await removePhotos([other.id]);
    return true;
  }
  const keep = await choiceDialog({
    title: TITLE,
    message:
      `“${other.relPath}” is already in the catalogue as a separate photo, and it and the missing photo ` +
      `“${missing.relPath}” both have edits. Which photo's edits, ratings and keywords should the file keep? ` +
      `The other photo leaves the catalogue.`,
    choices: [
      { value: "other", label: `Keep ${nameOf(other.relPath)}` },
      { value: "missing", label: `Keep ${nameOf(missing.relPath)} (missing)` },
    ],
  });
  if (keep === null) return false;
  if (keep === "other") {
    await removePhotos([missing.id]);
    recountMissingPhotos();
    return false;
  }
  await removePhotos([other.id]);
  return true;
}

/** Offer to relink the other photos missing from `located`'s old folder that the
 *  picked file's folder holds under their own names. */
async function relinkFolderMates(located: CatalogPhoto, picked: PickedFile, deps: LocateDeps): Promise<void> {
  const from = located.folder;
  const to = folderOf(picked.relPath);
  if (from === to) return;
  const photos = useCatalogStore.getState().photos;
  const key = (relPath: string) => pathKey(relPath, namesFoldCase());
  const held = new Set(photos.map((p) => key(p.relPath)));
  const mates = photos.filter((p) => p.missing && !p.copyOf && p.id !== located.id && p.folder === from);
  const found = (
    await Promise.all(
      mates.map(async (mate) => {
        const target = joinRel(to, mate.filename);
        if (held.has(key(target))) return [];
        const file = await deps.fileAt(target);
        return file ? [[mate, file] as const] : [];
      }),
    )
  ).flat();
  if (found.length === 0) return;
  const n = found.length;
  const relinkAll = await confirmDialog({
    title: TITLE,
    message:
      `${n} other photo${n === 1 ? "" : "s"} missing from “${shownFolder(from)}” ${n === 1 ? "is" : "are"} in ` +
      `“${shownFolder(to)}” under the same name. Relink ${n === 1 ? "it" : "them"} there too?`,
    confirmLabel: `Relink ${n}`,
  });
  if (relinkAll) await relink(found);
}

/** Point each photo, and its virtual copies, at its file, as no longer missing. */
async function relink(pairs: readonly (readonly [CatalogPhoto, PickedFile])[]): Promise<void> {
  const to = new Map(pairs.map(([photo, file]) => [photo.id, file] as const));
  const updated = useCatalogStore.getState().photos.flatMap((p) => {
    const file = to.get(p.id) ?? (p.copyOf ? to.get(p.copyOf) : undefined);
    if (!file) return [];
    const { missing: _missing, ...found } = p;
    return [
      {
        ...found,
        relPath: file.relPath,
        filename: nameOf(file.relPath),
        folder: folderOf(file.relPath),
        fileHandle: file.fileHandle,
        directoryHandle: file.directoryHandle,
        fileSize: file.size,
      },
    ];
  });
  await useCatalogStore.getState().relocatePhotos(updated);
}

// ── the open project's files ─────────────────────────────────────────────────

async function fileInProject(relPath: string): Promise<PickedFile | null> {
  const root = useProjectStore.getState().root;
  if (!root) return null;
  try {
    const directoryHandle = await resolveDir(root, folderOf(relPath));
    const fileHandle = await directoryHandle.getFileHandle(nameOf(relPath));
    const { size } = await readFileSlice(fileHandle, 0, 0);
    return { relPath, fileHandle, directoryHandle, size };
  } catch {
    return null;
  }
}

/** The picked file's path in the project, "/"-separated, or null outside it. */
function relativeTo(rootPath: string, filePath: string): string | null {
  const slash = (p: string) => p.replace(/[/\\]+/g, "/").replace(/\/$/, "");
  const root = slash(rootPath);
  const file = slash(filePath);
  const fold = namesFoldCase();
  if (!pathKey(file, fold).startsWith(`${pathKey(root, fold)}/`)) return null;
  return file.slice(root.length + 1);
}

async function pickInProject(photo: CatalogPhoto): Promise<PickedFile | "outside" | null> {
  const root = useProjectStore.getState().root;
  if (!root) return null;
  const ext = photo.filename.includes(".") ? photo.filename.slice(photo.filename.lastIndexOf(".") + 1) : "";
  const rootPath = nativePathOf(root);
  const fs = nativeFs();
  if (rootPath !== null && fs?.pickFile) {
    const path = await fs.pickFile([
      ...(ext ? [{ name: `${ext.toUpperCase()} files`, extensions: [ext] }] : []),
      { name: "All files", extensions: ["*"] },
    ]);
    if (path === null) return null;
    const relPath = relativeTo(rootPath, path);
    return relPath === null ? "outside" : fileInProject(relPath);
  }
  if (!window.showOpenFilePicker) return null;
  try {
    const [fileHandle] = await window.showOpenFilePicker();
    const segments = await root.resolve(fileHandle);
    return segments === null ? "outside" : fileInProject(segments.join("/"));
  } catch {
    return null;
  }
}

const defaultDeps: LocateDeps = {
  pick: pickInProject,
  fileAt: fileInProject,
  hasEdits: (id) => editedAt(id) !== undefined,
};
