// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { CatalogPhoto, EditState } from "@/catalog/types";
import type { NativeFsBridge } from "@/extensions/types";
import { MemoryFs, fsaDirectoryHandle } from "./memory-fs.test-support";

const h = vi.hoisted(() => ({
  fs: null as NativeFsBridge | null,
  root: null as FileSystemDirectoryHandle | null,
  folderAway: false,
  photos: [] as CatalogPhoto[],
  activeFolder: null as string | null,
  edits: new Map<string, EditState>(),
  unreadableEdits: new Set<string>(),
}));

vi.mock("@/native/privileged", () => ({ privilegedFs: () => h.fs }));

vi.mock("./project-store", () => ({
  useProjectStore: {
    getState: () => ({ root: h.root, folderAway: h.folderAway, refreshTree: async () => {} }),
  },
}));

vi.mock("@/state/catalog-store", () => ({
  useCatalogStore: {
    getState: () => ({
      photos: h.photos,
      relocatePhotos: async (updated: CatalogPhoto[]) => {
        const byId = new Map(updated.map((p) => [p.id, p] as const));
        h.photos = h.photos.map((p) => byId.get(p.id) ?? p);
      },
      removePhotos: async (ids: string[]) => {
        const gone = new Set(ids);
        h.photos = h.photos.filter((p) => !gone.has(p.id));
      },
    }),
  },
}));

vi.mock("@/state/ui-store", () => ({
  useUIStore: {
    getState: () => ({
      activeFolder: h.activeFolder,
      setActiveFolder: (path: string | null) => {
        h.activeFolder = path;
      },
    }),
  },
}));

vi.mock("@/catalog/storage", () => ({
  catalogStorage: () => ({
    getEditState: async (id: string) => {
      if (h.unreadableEdits.has(id)) throw new Error(`edit ${id} unreadable`);
      return h.edits.get(id);
    },
  }),
}));

import {
  SIDECAR_SUFFIX,
  createFolder,
  deleteFolder,
  exportPhotoData,
  exportPhotoDataReport,
  moveFolder,
  movePhotos,
  renameFolder,
  renamePhoto,
  revealPhoto,
  uniqueFolderName,
} from "./folder-ops";
import { nativeDirectoryHandle } from "./native-fs";

// The three shapes the folder ops actually run in: Electron on a Windows drive,
// Electron on a POSIX mount, and the plain-browser FSA build (no path bridge, so
// every move is a recursive copy + delete instead of one rename).
const BUILDS = [
  { label: "electron · windows", rootPath: "D:\\Photos", native: true },
  { label: "electron · posix", rootPath: "/home/u/photos", native: true },
  { label: "browser · FSA", rootPath: "/home/u/photos", native: false },
] as const;

interface Env {
  fs: MemoryFs;
  rootPath: string;
  root: FileSystemDirectoryHandle;
}

function open(rootPath: string, native: boolean): Env {
  const fs = new MemoryFs(rootPath);
  h.fs = native ? fs : null;
  const root = native ? nativeDirectoryHandle(rootPath) : fsaDirectoryHandle(fs, rootPath);
  h.root = root;
  return { fs, rootPath, root };
}

/** MemoryFs keys entries with forward slashes whatever shape went in. */
const at = (env: Env, rel: string) => `${env.rootPath}/${rel}`.replace(/\\/g, "/");

async function dirHandle(env: Env, rel: string): Promise<FileSystemDirectoryHandle> {
  let dir = env.root;
  if (!rel) return dir;
  for (const seg of rel.split("/")) dir = await dir.getDirectoryHandle(seg);
  return dir;
}

const TEMPLATE: Omit<CatalogPhoto, "id" | "filename" | "relPath" | "folder"> = {
  directoryHandle: null,
  fileHandle: null,
  thumbnailBlob: null,
  thumbnailUrl: null,
  width: 4000,
  height: 3000,
  fileSize: 12,
  mimeType: "image/jpeg",
  rating: 0,
  colorLabel: "none",
  flag: "none",
  rotation: 0,
  keywords: [],
  dateCreated: 1,
  dateImported: 2,
  exif: {},
};

/** Put a file on disk and register the matching catalogue record with live handles. */
async function addPhoto(
  env: Env,
  relPath: string,
  extra: Partial<CatalogPhoto> = {},
): Promise<CatalogPhoto> {
  const cut = relPath.lastIndexOf("/");
  const folder = cut === -1 ? "" : relPath.slice(0, cut);
  const filename = relPath.slice(cut + 1);
  env.fs.put(at(env, relPath), `pixels:${relPath}`);
  const directoryHandle = await dirHandle(env, folder);
  const photo: CatalogPhoto = {
    ...TEMPLATE,
    id: `id:${relPath}`,
    filename,
    relPath,
    folder,
    directoryHandle,
    fileHandle: await directoryHandle.getFileHandle(filename),
    ...extra,
  };
  h.photos = [...h.photos, photo];
  return photo;
}

/** A virtual copy: no file of its own, mirrors the master's path fields. */
function addCopy(master: CatalogPhoto, copyName: string): CatalogPhoto {
  const copy: CatalogPhoto = {
    ...master,
    id: `${master.id}#${copyName}`,
    copyOf: master.id,
    copyName,
  };
  h.photos = [...h.photos, copy];
  return copy;
}

const find = (id: string): CatalogPhoto => {
  const p = h.photos.find((x) => x.id === id);
  if (!p) throw new Error(`no catalogue record ${id}`);
  return p;
};

beforeEach(() => {
  h.fs = null;
  h.root = null;
  h.folderAway = false;
  h.photos = [];
  h.activeFolder = null;
  h.edits = new Map();
  h.unreadableEdits = new Set();
  // The ops log skipped/failed work; keep the reporter clean.
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** A disk that takes names in any case for one name, as NTFS does on Windows. */
function foldingCase(env: Env): void {
  vi.stubGlobal("window", { safelightNative: { platform: "win32" } });
  env.fs.foldCase = true;
}

/** Fail a plain lookup of `name` in the top-level `folder` ("" for the root) once
 *  the file is there, as a lookup can right after the file moved onto it. */
function failLookupOnceThere(env: Env, folder: string, name: string): void {
  const failing = (dir: FileSystemDirectoryHandle) => {
    const lookup = dir.getFileHandle.bind(dir);
    vi.spyOn(dir, "getFileHandle").mockImplementation(async (n, options) => {
      if (n === name && !options?.create && env.fs.has(at(env, folder ? `${folder}/${n}` : n)))
        throw new Error(`lookup of ${n} failed`);
      return lookup(n, options);
    });
    return dir;
  };
  if (!folder) {
    failing(env.root);
    return;
  }
  const openDir = env.root.getDirectoryHandle.bind(env.root);
  vi.spyOn(env.root, "getDirectoryHandle").mockImplementation(async (n, options) => {
    const dir = await openDir(n, options);
    return n === folder ? failing(dir) : dir;
  });
}

describe("uniqueFolderName", () => {
  it("keeps the base name when it's free", () => {
    expect(uniqueFolderName(["Trip", "Misc"])).toBe("Untitled Folder");
    expect(uniqueFolderName([], "Trip")).toBe("Trip");
  });

  it("suffixes with the first free index", () => {
    expect(uniqueFolderName(["Trip"], "Trip")).toBe("Trip 2");
    expect(uniqueFolderName(["Trip", "Trip 2", "Trip 3"], "Trip")).toBe("Trip 4");
    // Gaps are filled rather than skipped past.
    expect(uniqueFolderName(["Trip", "Trip 3"], "Trip")).toBe("Trip 2");
  });
});

describe.each(BUILDS)("folder ops ($label)", ({ rootPath, native }) => {
  const start = () => open(rootPath, native);

  // ── createFolder ──────────────────────────────────────────────────────────

  it("creates a folder under a parent, building the parent chain", async () => {
    const env = start();

    await expect(createFolder("", "2024")).resolves.toBe("2024");
    await expect(createFolder("2024", "Trip")).resolves.toBe("2024/Trip");

    expect(env.fs.has(at(env, "2024/Trip"))).toBe(true);
  });

  it("refuses a blank folder name and does nothing without a project", async () => {
    const env = start();
    await expect(createFolder("", "   ")).resolves.toBeNull();
    h.root = null;
    await expect(createFolder("", "Trip")).resolves.toBeNull();
    expect(env.fs.tree()).toEqual([]);
  });

  it("changes nothing on disk while the project's folder is away", async () => {
    const env = start();
    h.folderAway = true;
    await expect(createFolder("day", "Trip")).resolves.toBeNull();
    h.photos = [{ ...TEMPLATE, id: "a", filename: "a.jpg", relPath: "a.jpg", folder: "", missing: true }];
    expect(await renamePhoto("a", "b")).toEqual({ ok: false, reason: "The original isn't available." });
    expect(env.fs.tree()).toEqual([]);
  });

  it("collapses a typed name to a single folder, never a nested path", async () => {
    // Separators in a name would silently create intermediate folders (or throw
    // from the handle layer); a folder name is one segment, like a file rename.
    const env = start();

    await expect(createFolder("", "2024/Trip")).resolves.toBe("2024Trip");

    expect(env.fs.has(at(env, "2024Trip"))).toBe(true);
    expect(env.fs.has(at(env, "2024"))).toBe(false);
  });

  // ── renameFolder ──────────────────────────────────────────────────────────

  it("renames a folder and rewrites every path under it", async () => {
    const env = start();
    await addPhoto(env, "trip/a.jpg");
    await addPhoto(env, "trip/day2/b.jpg");
    const outside = await addPhoto(env, "other/c.jpg");

    await renameFolder("trip", "Iceland");

    expect(env.fs.has(at(env, "trip"))).toBe(false);
    expect(env.fs.text(at(env, "Iceland/day2/b.jpg"))).toBe("pixels:trip/day2/b.jpg");
    expect(find("id:trip/a.jpg")).toMatchObject({ folder: "Iceland", relPath: "Iceland/a.jpg" });
    expect(find("id:trip/day2/b.jpg")).toMatchObject({
      folder: "Iceland/day2",
      relPath: "Iceland/day2/b.jpg",
    });
    expect(find(outside.id)).toMatchObject({ folder: "other", relPath: "other/c.jpg" });
  });

  it("re-points the moved photos' live handles at their new location", async () => {
    const env = start();
    await addPhoto(env, "trip/a.jpg");

    await renameFolder("trip", "Iceland");

    const moved = find("id:trip/a.jpg");
    expect(await (await moved.fileHandle!.getFile()).text()).toBe("pixels:trip/a.jpg");
    expect(moved.directoryHandle!.name).toBe("Iceland");
  });

  it("renames a folder whose catalogue still lists a photo gone from disk", async () => {
    const env = start();
    await addPhoto(env, "trip/a.jpg");
    await addPhoto(env, "trip/gone.jpg");
    await env.fs.remove(at(env, "trip/gone.jpg"));

    await renameFolder("trip", "Iceland");

    expect(find("id:trip/a.jpg")).toMatchObject({ relPath: "Iceland/a.jpg" });
    expect(await (await find("id:trip/a.jpg").fileHandle!.getFile()).text()).toBe("pixels:trip/a.jpg");
    expect(find("id:trip/gone.jpg")).toMatchObject({ relPath: "Iceland/gone.jpg", fileHandle: null });
  });

  it("finds a renamed folder's photos side by side, not one at a time", async () => {
    const env = start();
    for (let i = 0; i < 12; i++) await addPhoto(env, `trip/${i}.jpg`);
    const exists = env.fs.exists.bind(env.fs);
    let inFlight = 0;
    let most = 0;
    vi.spyOn(env.fs, "exists").mockImplementation(async (path: string) => {
      most = Math.max(most, ++inFlight);
      await new Promise((resolve) => setTimeout(resolve, 1));
      inFlight--;
      return exists(path);
    });

    await renameFolder("trip", "Iceland");

    expect(find("id:trip/11.jpg")).toMatchObject({ relPath: "Iceland/11.jpg" });
    expect(find("id:trip/11.jpg").fileHandle).not.toBeNull();
    expect(most).toBeGreaterThan(1);
  });

  it("is a no-op for the root, a blank name, or the name it already has", async () => {
    const env = start();
    await addPhoto(env, "trip/a.jpg");

    await renameFolder("", "Iceland");
    await renameFolder("trip", "  ");
    await renameFolder("trip", "trip");

    expect(env.fs.has(at(env, "trip/a.jpg"))).toBe(true);
    expect(find("id:trip/a.jpg").relPath).toBe("trip/a.jpg");
  });

  it("refuses to rename onto an existing folder rather than merging into it", async () => {
    const env = start();
    await addPhoto(env, "trip/a.jpg");
    await addPhoto(env, "Iceland/b.jpg");

    await renameFolder("trip", "Iceland");

    expect(env.fs.text(at(env, "trip/a.jpg"))).toBe("pixels:trip/a.jpg");
    expect(env.fs.text(at(env, "Iceland/b.jpg"))).toBe("pixels:Iceland/b.jpg");
    expect(find("id:trip/a.jpg").relPath).toBe("trip/a.jpg");
  });

  it("renames a folder to its own name in another case on a case-insensitive disk", async () => {
    const env = start();
    foldingCase(env);
    await addPhoto(env, "trip/a.jpg");

    await renameFolder("trip", "Trip");

    expect(env.fs.tree()).toEqual([at(env, "Trip/a.jpg")]);
    expect(env.fs.text(at(env, "Trip/a.jpg"))).toBe("pixels:trip/a.jpg");
    expect(find("id:trip/a.jpg")).toMatchObject({ folder: "Trip", relPath: "Trip/a.jpg" });
  });

  it("keeps a rename in place when the typed name contains separators", async () => {
    const env = start();
    await addPhoto(env, "a/trip/x.jpg");

    await renameFolder("a/trip", "b/Iceland");

    expect(env.fs.text(at(env, "a/bIceland/x.jpg"))).toBe("pixels:a/trip/x.jpg");
    expect(env.fs.has(at(env, "b"))).toBe(false);
    expect(find("id:a/trip/x.jpg").relPath).toBe("a/bIceland/x.jpg");
  });

  // ── moveFolder ────────────────────────────────────────────────────────────

  it("moves a folder into another and rewrites its subtree", async () => {
    const env = start();
    await addPhoto(env, "trip/day2/b.jpg");
    await createFolder("", "2024");

    await moveFolder("trip", "2024");

    expect(env.fs.has(at(env, "trip"))).toBe(false);
    expect(env.fs.text(at(env, "2024/trip/day2/b.jpg"))).toBe("pixels:trip/day2/b.jpg");
    expect(find("id:trip/day2/b.jpg")).toMatchObject({
      folder: "2024/trip/day2",
      relPath: "2024/trip/day2/b.jpg",
    });
  });

  it("moves a nested folder back out to the project root", async () => {
    const env = start();
    await addPhoto(env, "2024/trip/a.jpg");

    await moveFolder("2024/trip", "");

    expect(env.fs.text(at(env, "trip/a.jpg"))).toBe("pixels:2024/trip/a.jpg");
    expect(find("id:2024/trip/a.jpg")).toMatchObject({ folder: "trip", relPath: "trip/a.jpg" });
  });

  it("refuses to move a folder into itself, its own descendant, or its current parent", async () => {
    const env = start();
    await addPhoto(env, "2024/trip/day2/a.jpg");

    await moveFolder("2024/trip", "2024/trip");
    await moveFolder("2024/trip", "2024/trip/day2");
    await moveFolder("2024/trip", "2024");

    expect(env.fs.text(at(env, "2024/trip/day2/a.jpg"))).toBe("pixels:2024/trip/day2/a.jpg");
    expect(find("id:2024/trip/day2/a.jpg").relPath).toBe("2024/trip/day2/a.jpg");
  });

  it("allows a move into a sibling whose name merely shares a prefix", async () => {
    // "trip" must not be treated as an ancestor of "tripods" — the descendant
    // guard has to compare whole path segments.
    const env = start();
    await addPhoto(env, "trip/a.jpg");
    await createFolder("", "tripods");

    await moveFolder("trip", "tripods");

    expect(env.fs.text(at(env, "tripods/trip/a.jpg"))).toBe("pixels:trip/a.jpg");
  });

  it("refuses a move that would collide with a folder already in the destination", async () => {
    const env = start();
    await addPhoto(env, "trip/a.jpg");
    await addPhoto(env, "2024/trip/b.jpg");

    await moveFolder("trip", "2024");

    expect(env.fs.text(at(env, "trip/a.jpg"))).toBe("pixels:trip/a.jpg");
    expect(env.fs.text(at(env, "2024/trip/b.jpg"))).toBe("pixels:2024/trip/b.jpg");
  });

  // ── movePhotos ────────────────────────────────────────────────────────────

  it("moves photos into a folder, carrying their sidecars", async () => {
    const env = start();
    await addPhoto(env, "a.jpg");
    env.fs.put(at(env, `a.jpg${SIDECAR_SUFFIX}`), '{"safelightSidecar":1}');

    await movePhotos(["id:a.jpg"], "2024");

    expect(env.fs.has(at(env, "a.jpg"))).toBe(false);
    expect(env.fs.text(at(env, "2024/a.jpg"))).toBe("pixels:a.jpg");
    expect(env.fs.text(at(env, `2024/a.jpg${SIDECAR_SUFFIX}`))).toBe('{"safelightSidecar":1}');
    expect(find("id:a.jpg")).toMatchObject({ folder: "2024", relPath: "2024/a.jpg" });
  });

  it("skips a photo that already lives in the destination", async () => {
    const env = start();
    await addPhoto(env, "2024/a.jpg");

    await movePhotos(["id:2024/a.jpg"], "2024");

    expect(env.fs.text(at(env, "2024/a.jpg"))).toBe("pixels:2024/a.jpg");
  });

  it("never overwrites a different photo that already owns the name in the destination", async () => {
    // fs.rename replaces the destination silently, so an unguarded move destroys
    // the file that was already there and leaves two records on one file.
    const env = start();
    await addPhoto(env, "a/IMG_1.jpg");
    await addPhoto(env, "b/IMG_1.jpg");
    await addPhoto(env, "a/IMG_2.jpg");

    await movePhotos(["id:a/IMG_1.jpg", "id:a/IMG_2.jpg"], "b");

    expect(env.fs.text(at(env, "b/IMG_1.jpg"))).toBe("pixels:b/IMG_1.jpg");
    expect(env.fs.text(at(env, "a/IMG_1.jpg"))).toBe("pixels:a/IMG_1.jpg");
    expect(find("id:a/IMG_1.jpg").relPath).toBe("a/IMG_1.jpg");
    // The rest of the batch still moves.
    expect(env.fs.text(at(env, "b/IMG_2.jpg"))).toBe("pixels:a/IMG_2.jpg");
    expect(find("id:a/IMG_2.jpg").relPath).toBe("b/IMG_2.jpg");
  });

  it("carries a master's virtual copies to the new folder", async () => {
    const env = start();
    const master = await addPhoto(env, "a.jpg");
    const copy = addCopy(master, "copy");

    await movePhotos([master.id], "2024");

    expect(find(copy.id)).toMatchObject({
      folder: "2024",
      relPath: "2024/a.jpg",
      copyOf: master.id,
    });
    expect(find(copy.id).fileHandle).toBe(find(master.id).fileHandle);
  });

  it("ignores a virtual copy dragged without its master", async () => {
    const env = start();
    const master = await addPhoto(env, "a.jpg");
    const copy = addCopy(master, "copy");

    await movePhotos([copy.id], "2024");

    expect(env.fs.text(at(env, "a.jpg"))).toBe("pixels:a.jpg");
    expect(find(copy.id).relPath).toBe("a.jpg");
  });

  it("keeps what changes in the catalogue while the files move", async () => {
    // Another window's rating, or a new virtual copy, can land during the move.
    const env = start();
    const master = await addPhoto(env, "a.jpg");

    const moving = movePhotos([master.id], "2024");
    h.photos = h.photos.map((p) => ({ ...p, rating: 4 }));
    const late = addCopy(find(master.id), "late");
    await moving;

    expect(find(master.id)).toMatchObject({ rating: 4, relPath: "2024/a.jpg" });
    expect(find(late.id)).toMatchObject({ rating: 4, relPath: "2024/a.jpg", folder: "2024" });
  });

  it("records every photo that moved even when one's new file can't be looked up", async () => {
    const env = start();
    await addPhoto(env, "a.jpg");
    await addPhoto(env, "b.jpg");
    failLookupOnceThere(env, "2024", "a.jpg");

    await movePhotos(["id:a.jpg", "id:b.jpg"], "2024");

    expect(env.fs.text(at(env, "2024/a.jpg"))).toBe("pixels:a.jpg");
    expect(find("id:a.jpg")).toMatchObject({ folder: "2024", relPath: "2024/a.jpg" });
    expect(find("id:b.jpg")).toMatchObject({ folder: "2024", relPath: "2024/b.jpg" });
  });

  it("never overwrites a sidecar already in the destination", async () => {
    const env = start();
    await addPhoto(env, "a.jpg");
    env.fs.put(at(env, `a.jpg${SIDECAR_SUFFIX}`), "mine");
    env.fs.put(at(env, `2024/a.jpg${SIDECAR_SUFFIX}`), "orphan");

    await movePhotos(["id:a.jpg"], "2024");

    expect(env.fs.text(at(env, "2024/a.jpg"))).toBe("pixels:a.jpg");
    expect(env.fs.text(at(env, `2024/a.jpg${SIDECAR_SUFFIX}`))).toBe("orphan");
    expect(env.fs.text(at(env, `a.jpg${SIDECAR_SUFFIX}`))).toBe("mine");
  });

  // A missing photo's path may hold another file by now; dragging the photo to a
  // folder must never move that one.
  it("leaves a photo whose original is missing where it is, moving the rest", async () => {
    const env = start();
    await addPhoto(env, "a.jpg", { missing: true });
    await addPhoto(env, "b.jpg");

    await movePhotos(["id:a.jpg", "id:b.jpg"], "2024");

    expect(env.fs.text(at(env, "a.jpg"))).toBe("pixels:a.jpg");
    expect(env.fs.has(at(env, "2024/a.jpg"))).toBe(false);
    expect(find("id:a.jpg").relPath).toBe("a.jpg");
    expect(find("id:b.jpg").relPath).toBe("2024/b.jpg");
  });

  // ── renamePhoto ───────────────────────────────────────────────────────────

  it("renames nothing for a photo whose original is missing", async () => {
    const env = start();
    await addPhoto(env, "a.jpg", { missing: true });

    await expect(renamePhoto("id:a.jpg", "b")).resolves.toEqual({ ok: false, reason: "The original isn't available." });
    expect(env.fs.text(at(env, "a.jpg"))).toBe("pixels:a.jpg");
    expect(env.fs.has(at(env, "b.jpg"))).toBe(false);
  });

  it("renames a photo in place, keeping its extension and its sidecar", async () => {
    const env = start();
    await addPhoto(env, "trip/IMG_0001.NEF");
    env.fs.put(at(env, `trip/IMG_0001.NEF${SIDECAR_SUFFIX}`), '{"safelightSidecar":1}');
    h.edits.set("id:trip/IMG_0001.NEF", {
      photoId: "id:trip/IMG_0001.NEF",
      stack: [],
      currentIndex: -1,
    });

    await expect(renamePhoto("id:trip/IMG_0001.NEF", "Sunrise")).resolves.toEqual({
      ok: true,
      filename: "Sunrise.NEF",
    });

    expect(env.fs.has(at(env, "trip/IMG_0001.NEF"))).toBe(false);
    expect(env.fs.text(at(env, "trip/Sunrise.NEF"))).toBe("pixels:trip/IMG_0001.NEF");
    expect(env.fs.text(at(env, `trip/Sunrise.NEF${SIDECAR_SUFFIX}`))).toBe(
      '{"safelightSidecar":1}',
    );
    expect(find("id:trip/IMG_0001.NEF")).toMatchObject({
      filename: "Sunrise.NEF",
      relPath: "trip/Sunrise.NEF",
      folder: "trip",
    });
  });

  it("collapses separators and trailing dots that a filesystem can't keep", async () => {
    const env = start();
    await addPhoto(env, "a.jpg");

    await expect(renamePhoto("id:a.jpg", " ../sun set. ")).resolves.toEqual({
      ok: true,
      filename: "..sun set.jpg",
    });
    expect(env.fs.text(at(env, "..sun set.jpg"))).toBe("pixels:a.jpg");
  });

  it("rejects a name that cleans down to nothing", async () => {
    const env = start();
    await addPhoto(env, "a.jpg");

    await expect(renamePhoto("id:a.jpg", "  ")).resolves.toMatchObject({ ok: false });
    await expect(renamePhoto("id:a.jpg", "///")).resolves.toMatchObject({ ok: false });
    expect(env.fs.text(at(env, "a.jpg"))).toBe("pixels:a.jpg");
  });

  it("refuses to rename onto a file that already exists", async () => {
    const env = start();
    await addPhoto(env, "a.jpg");
    await addPhoto(env, "b.jpg");

    const res = await renamePhoto("id:a.jpg", "b");

    expect(res.ok).toBe(false);
    expect(env.fs.text(at(env, "a.jpg"))).toBe("pixels:a.jpg");
    expect(env.fs.text(at(env, "b.jpg"))).toBe("pixels:b.jpg");
  });

  it("renames a photo to its own name in another case on a case-insensitive disk", async () => {
    const env = start();
    foldingCase(env);
    await addPhoto(env, "trip/a.jpg");
    env.fs.put(at(env, `trip/a.jpg${SIDECAR_SUFFIX}`), '{"safelightSidecar":1}');

    await expect(renamePhoto("id:trip/a.jpg", "A")).resolves.toEqual({ ok: true, filename: "A.jpg" });

    expect(env.fs.tree()).toEqual([at(env, "trip/A.jpg"), at(env, `trip/A.jpg${SIDECAR_SUFFIX}`)]);
    expect(env.fs.text(at(env, "trip/A.jpg"))).toBe("pixels:trip/a.jpg");
    expect(find("id:trip/a.jpg")).toMatchObject({ filename: "A.jpg", relPath: "trip/A.jpg" });
  });

  it("still refuses a name another file holds in another case on a case-insensitive disk", async () => {
    const env = start();
    foldingCase(env);
    await addPhoto(env, "a.jpg");
    await addPhoto(env, "B.jpg");

    await expect(renamePhoto("id:a.jpg", "b")).resolves.toMatchObject({ ok: false });
    expect(env.fs.text(at(env, "a.jpg"))).toBe("pixels:a.jpg");
  });

  it("refuses a case-only rename onto another photo where names keep their case", async () => {
    vi.stubGlobal("window", { safelightNative: { platform: "linux" } });
    const env = start();
    await addPhoto(env, "IMG_1.jpg");
    await addPhoto(env, "img_1.jpg");

    await expect(renamePhoto("id:IMG_1.jpg", "img_1")).resolves.toEqual({
      ok: false,
      reason: "“img_1.jpg” already exists in this folder.",
    });
    expect(env.fs.text(at(env, "img_1.jpg"))).toBe("pixels:img_1.jpg");
    expect(env.fs.text(at(env, "IMG_1.jpg"))).toBe("pixels:IMG_1.jpg");
  });

  it("refuses a case-only rename onto another photo on a case-sensitive volume of a folding platform", async () => {
    vi.stubGlobal("window", { safelightNative: { platform: "darwin" } });
    const env = start();
    await addPhoto(env, "a.jpg");
    await addPhoto(env, "A.jpg");
    const move = vi.spyOn(env.fs, "move");

    await expect(renamePhoto("id:a.jpg", "A")).resolves.toMatchObject({ ok: false });

    expect(move).not.toHaveBeenCalled();
    expect(env.fs.text(at(env, "A.jpg"))).toBe("pixels:A.jpg");
    expect(env.fs.text(at(env, "a.jpg"))).toBe("pixels:a.jpg");
  });

  it("renames a photo's case on a folding volume mounted on a platform that keeps case", async () => {
    vi.stubGlobal("window", { safelightNative: { platform: "linux" } });
    const env = start();
    env.fs.foldCase = true;
    await addPhoto(env, "a.jpg");

    await expect(renamePhoto("id:a.jpg", "A")).resolves.toEqual({ ok: true, filename: "A.jpg" });

    expect(env.fs.tree()).toEqual([at(env, "A.jpg")]);
  });

  it("refuses a case-only folder rename onto another folder on a case-sensitive volume of a folding platform", async () => {
    vi.stubGlobal("window", { safelightNative: { platform: "darwin" } });
    const env = start();
    await addPhoto(env, "trip/a.jpg");
    await addPhoto(env, "Trip/b.jpg");
    const before = env.fs.tree();

    await renameFolder("trip", "Trip");

    expect(env.fs.tree()).toEqual(before);
  });

  it("treats renaming to the current name as a no-op success", async () => {
    const env = start();
    await addPhoto(env, "a.jpg");

    await expect(renamePhoto("id:a.jpg", "a")).resolves.toEqual({ ok: true, filename: "a.jpg" });
    expect(env.fs.text(at(env, "a.jpg"))).toBe("pixels:a.jpg");
  });

  it("refuses to rename a virtual copy — it shares the master's file", async () => {
    const env = start();
    const master = await addPhoto(env, "a.jpg");
    const copy = addCopy(master, "copy");

    const res = await renamePhoto(copy.id, "b");

    expect(res).toMatchObject({ ok: false });
    expect(env.fs.text(at(env, "a.jpg"))).toBe("pixels:a.jpg");
  });

  it("carries a rename to the master's virtual copies", async () => {
    const env = start();
    const master = await addPhoto(env, "a.jpg");
    const copy = addCopy(master, "copy");

    await renamePhoto(master.id, "b");

    expect(find(copy.id)).toMatchObject({ filename: "b.jpg", relPath: "b.jpg", copyName: "copy" });
  });

  it("keeps what changes in the catalogue while the file is renamed", async () => {
    const env = start();
    await addPhoto(env, "a.jpg");

    const renaming = renamePhoto("id:a.jpg", "b");
    h.photos = h.photos.map((p) => ({ ...p, rating: 4 }));
    await renaming;

    expect(find("id:a.jpg")).toMatchObject({ rating: 4, filename: "b.jpg", relPath: "b.jpg" });
  });

  it("follows a renamed file even when its new name can't be looked up", async () => {
    const env = start();
    await addPhoto(env, "trip/a.jpg");
    failLookupOnceThere(env, "trip", "b.jpg");

    await expect(renamePhoto("id:trip/a.jpg", "b")).resolves.toEqual({ ok: true, filename: "b.jpg" });

    expect(env.fs.text(at(env, "trip/b.jpg"))).toBe("pixels:trip/a.jpg");
    expect(find("id:trip/a.jpg")).toMatchObject({ filename: "b.jpg", relPath: "trip/b.jpg" });
  });

  it("never renames a sidecar onto one already under the new name", async () => {
    const env = start();
    await addPhoto(env, "trip/a.jpg");
    env.fs.put(at(env, `trip/a.jpg${SIDECAR_SUFFIX}`), "mine");
    env.fs.put(at(env, `trip/b.jpg${SIDECAR_SUFFIX}`), "orphan");

    await expect(renamePhoto("id:trip/a.jpg", "b")).resolves.toEqual({ ok: true, filename: "b.jpg" });

    expect(env.fs.text(at(env, `trip/b.jpg${SIDECAR_SUFFIX}`))).toBe("orphan");
    expect(env.fs.text(at(env, `trip/a.jpg${SIDECAR_SUFFIX}`))).toBe("mine");
  });

  it("reports a missing photo or a closed project instead of throwing", async () => {
    start();
    await expect(renamePhoto("nope", "x")).resolves.toMatchObject({ ok: false });
    h.root = null;
    await expect(renamePhoto("nope", "x")).resolves.toMatchObject({ ok: false });
  });

  // ── deleteFolder ──────────────────────────────────────────────────────────

  it("deletes a folder with its subtree and drops its photos from the catalogue", async () => {
    const env = start();
    await addPhoto(env, "trip/a.jpg");
    await addPhoto(env, "trip/day2/b.jpg");
    await addPhoto(env, "keep/c.jpg");

    await deleteFolder("trip");

    expect(env.fs.tree()).toEqual([at(env, "keep/c.jpg")]);
    expect(h.photos.map((p) => p.id)).toEqual(["id:keep/c.jpg"]);
  });

  it("keeps the catalogue and reports the failure when the folder can't be deleted", async () => {
    const env = start();
    await addPhoto(env, "trip/a.jpg");
    await addPhoto(env, "keep/c.jpg");
    h.activeFolder = "trip";
    env.fs.freeze(at(env, "trip"));

    await expect(deleteFolder("trip")).rejects.toThrow();

    expect(env.fs.text(at(env, "trip/a.jpg"))).toBe("pixels:trip/a.jpg");
    expect(h.photos.map((p) => p.id)).toEqual(["id:trip/a.jpg", "id:keep/c.jpg"]);
    expect(h.activeFolder).toBe("trip");
  });

  it("clears the active folder only when it was inside the deleted tree", async () => {
    const env = start();
    await addPhoto(env, "trip/day2/a.jpg");
    h.activeFolder = "trip/day2";

    await deleteFolder("trip");
    expect(h.activeFolder).toBeNull();

    await addPhoto(env, "keep/c.jpg");
    h.activeFolder = "keep";
    await createFolder("", "gone");
    await deleteFolder("gone");
    expect(h.activeFolder).toBe("keep");
  });

  it("never deletes the project root", async () => {
    const env = start();
    await addPhoto(env, "a.jpg");

    await deleteFolder("");

    expect(env.fs.text(at(env, "a.jpg"))).toBe("pixels:a.jpg");
    expect(h.photos).toHaveLength(1);
  });

  // ── exportPhotoData ───────────────────────────────────────────────────────

  it("writes a sidecar of curation and develop edits next to each photo", async () => {
    const env = start();
    await addPhoto(env, "trip/a.jpg", {
      rating: 4,
      colorLabel: "red",
      flag: "pick",
      keywords: ["iceland", "dawn"],
    });
    const edit: EditState = {
      photoId: "id:trip/a.jpg",
      stack: [{ timestamp: 7, label: "Exposure", params: {} as EditState["stack"][0]["params"] }],
      currentIndex: 0,
    };
    h.edits.set(edit.photoId, edit);

    await expect(exportPhotoData(["id:trip/a.jpg"])).resolves.toBe(1);

    const raw = env.fs.text(at(env, `trip/a.jpg${SIDECAR_SUFFIX}`));
    expect(raw).not.toBeNull();
    expect(JSON.parse(raw!)).toEqual({
      safelightSidecar: 1,
      filename: "a.jpg",
      info: { rating: 4, colorLabel: "red", flag: "pick", keywords: ["iceland", "dawn"] },
      maps: { stack: edit.stack, currentIndex: 0 },
    });
  });

  it("records a null edit history for a photo that was never developed", async () => {
    const env = start();
    await addPhoto(env, "a.jpg");

    await exportPhotoData(["id:a.jpg"]);

    expect(JSON.parse(env.fs.text(at(env, `a.jpg${SIDECAR_SUFFIX}`))!).maps).toBeNull();
  });

  it("skips virtual copies so they can't clobber the master's sidecar", async () => {
    const env = start();
    const master = await addPhoto(env, "a.jpg", { rating: 5 });
    addCopy(master, "copy");

    await expect(exportPhotoData(h.photos.map((p) => p.id))).resolves.toBe(1);

    expect(JSON.parse(env.fs.text(at(env, `a.jpg${SIDECAR_SUFFIX}`))!).info.rating).toBe(5);
    expect(env.fs.tree().filter((p) => p.endsWith(SIDECAR_SUFFIX))).toHaveLength(1);
  });

  it("skips a record with no live directory handle", async () => {
    const env = start();
    await addPhoto(env, "a.jpg", { directoryHandle: null });

    await expect(exportPhotoData(["id:a.jpg"])).resolves.toBe(0);
    expect(env.fs.tree()).toEqual([at(env, "a.jpg")]);
  });

  it("goes on to the next photo when one photo's edits can't be read", async () => {
    const env = start();
    await addPhoto(env, "a.jpg");
    await addPhoto(env, "b.jpg");
    h.unreadableEdits.add("id:a.jpg");

    await expect(exportPhotoData(["id:a.jpg", "id:b.jpg"])).resolves.toBe(1);
    expect(env.fs.text(at(env, `b.jpg${SIDECAR_SUFFIX}`))).not.toBeNull();
    await expect(exportPhotoDataReport(["id:a.jpg", "id:b.jpg"])).resolves.toEqual({
      written: 1,
      failed: 1,
    });
  });

  it("reports a sidecar that couldn't be written as failed, not skipped", async () => {
    const env = start();
    const p = await addPhoto(env, "a.jpg");
    const virtual = addCopy(p, "copy");
    vi.spyOn(p.directoryHandle!, "getFileHandle").mockRejectedValue(new Error("read-only volume"));

    await expect(exportPhotoDataReport([p.id, virtual.id])).resolves.toEqual({
      written: 0,
      failed: 1,
    });
  });
});

describe("folder ops in the browser build, where each new handle is a disk lookup", () => {
  it("keeps what changes in the catalogue while a renamed folder's photos are found again", async () => {
    const env = open("/home/u/photos", false);
    await addPhoto(env, "trip/a.jpg");
    const exists = env.fs.exists.bind(env.fs);
    vi.spyOn(env.fs, "exists").mockImplementation(async (path: string) => {
      // Another window's rating lands as the moved photo's file is looked up.
      if (path === at(env, "Iceland/a.jpg") && !env.fs.has(at(env, "trip")))
        h.photos = h.photos.map((p) => ({ ...p, rating: 4 }));
      return exists(path);
    });

    await renameFolder("trip", "Iceland");

    expect(find("id:trip/a.jpg")).toMatchObject({ rating: 4, relPath: "Iceland/a.jpg" });
  });
});

describe("revealPhoto", () => {
  it("reveals the photo's own absolute path in the native build", async () => {
    const env = open("D:\\Photos", true);
    await addPhoto(env, "trip/a.jpg");

    await expect(revealPhoto("id:trip/a.jpg")).resolves.toEqual({ ok: true });
    expect(env.fs.revealed).toEqual(["D:\\Photos/trip/a.jpg"]);
  });

  it("shows nothing for a photo whose original is missing", async () => {
    const env = open("D:\\Photos", true);
    await addPhoto(env, "trip/a.jpg", { missing: true });

    await expect(revealPhoto("id:trip/a.jpg")).resolves.toEqual({ ok: false, reason: "The original isn't available." });
    expect(env.fs.revealed).toEqual([]);
  });

  it("falls back to the project root plus relPath when the record has no handle", async () => {
    const env = open("/home/u/photos", true);
    await addPhoto(env, "trip/a.jpg", { fileHandle: null });

    await expect(revealPhoto("id:trip/a.jpg")).resolves.toEqual({ ok: true });
    expect(env.fs.revealed).toEqual(["/home/u/photos/trip/a.jpg"]);
  });

  it("says the file may have moved when the file manager can't find it", async () => {
    const env = open("/home/u/photos", true);
    await addPhoto(env, "trip/a.jpg");
    await env.fs.remove("/home/u/photos/trip/a.jpg");

    await expect(revealPhoto("id:trip/a.jpg")).resolves.toEqual({
      ok: false,
      reason: "The file may have moved or been deleted.",
    });
  });

  it("says why in the browser build and for an unknown photo", async () => {
    const env = open("/home/u/photos", false);
    await addPhoto(env, "a.jpg");

    await expect(revealPhoto("id:a.jpg")).resolves.toEqual({
      ok: false,
      reason: "Showing a file in its folder needs the desktop app.",
    });
    await expect(revealPhoto("nope")).resolves.toEqual({
      ok: false,
      reason: "The photo isn't in the open folder.",
    });
  });
});
