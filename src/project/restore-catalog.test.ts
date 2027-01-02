// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Going back to a saved catalogue loses nothing: the one replaced is saved first, and
// whatever stops the restore (a full disk, a read-only folder, a drive pulled out, a
// crash, Safelight elsewhere, a damaged copy) leaves the catalogue as it was. The real
// storage, working dirs and desktop fs bridge on temp folders.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NativeFsBridge } from "@/extensions/api/native-bridge";
import type { EditState, StoredPhoto } from "@/catalog/types";
import { storedPhoto } from "@/catalog/types";
import { LAYERS_KEY } from "@/catalog/pixel-layers";
import { photo, snapshot } from "@/catalog/stored-edit.fixtures";
import { createFsBridge } from "../../electron/fs-bridge.cjs";

const h = vi.hoisted(() => ({ fs: null as NativeFsBridge | null }));

vi.mock("@/native/privileged", () => ({ privilegedFs: () => h.fs }));
vi.mock("@/state/settings-store", () => ({
  getSettings: () => ({ persistPreviews: true, thumbMaxEdge: 768, catalogLocation: "in-folder", externalCatalogDir: "" }),
}));

import { ProjectStorage, type ProjectStorageDeps } from "./project-storage";
import { nativeDirectoryHandle } from "./native-fs";
import { keepHere } from "./kept-here";
import { moveBack, planMoveBack } from "./move-back";
import { MOVE_JOURNAL } from "./before-merge";
import { planRestore, restoreCatalog } from "./restore-catalog";
import { deleteSavedCopy, listSavedCopies, readSavedCopy, type SavedCopy, type SavedWhy } from "./saved-catalogs";

let nextImport = 0;
const deps: ProjectStorageDeps = {
  isSupportedName: (name) => /\.nef$/i.test(name),
  importPhoto: async (file) => {
    const { size } = await file.getFile();
    const id = `import-${++nextImport}`;
    return { ...photo(id), filename: file.name, relPath: file.name, fileSize: size };
  },
  buildPreviewBlob: async () => null,
  persistPreviews: () => true,
  emitPhotoImport: async () => null,
};

let temp: string;
let bridge: NativeFsBridge;
/** Called before each write, to fail or interfere with it. */
let onWrite: (file: string) => void;

const at = (...parts: string[]) => path.join(temp, ...parts);
const shoot = () => at("D", "shoot");
const sl = () => at("D", "shoot", ".safelight");
const text = (...parts: string[]) => fs.readFileSync(path.join(sl(), ...parts), "utf8");
const catalog = (dir = sl()) => JSON.parse(fs.readFileSync(path.join(dir, "catalog.json"), "utf8"));
const inCatalog = (id: string, dir = sl()): StoredPhoto | undefined =>
  catalog(dir).photos.find((p: StoredPhoto) => p.id === id);

const editOf = (photoId: string, exposure: number): EditState => ({
  photoId,
  stack: [snapshot("Original", {}), snapshot("Exposure", { exposure })],
  currentIndex: 1,
});

beforeEach(() => {
  temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "safelight-restore-")));
  onWrite = () => {};
  const writer = {
    write: async (file: string, data: Uint8Array) => {
      onWrite(path.resolve(file));
      await fs.promises.mkdir(path.dirname(file), { recursive: true });
      await fs.promises.writeFile(file, data);
    },
  };
  bridge = {
    ...createFsBridge({ userData: at("userData"), writer }),
    pickDirectory: async () => null,
    reveal: async () => false,
  } as NativeFsBridge;
  h.fs = bridge;
  fs.mkdirSync(path.join(sl(), "blobs"), { recursive: true });
  const photos = ["a", "b", "c"].map((id, i) => {
    fs.writeFileSync(at("D", "shoot", `${id}.NEF`), id.repeat(100 + i));
    return { ...storedPhoto(photo(id)), fileSize: 100 + i, rating: 1 };
  });
  fs.writeFileSync(
    path.join(sl(), "catalog.json"),
    JSON.stringify({ version: 1, id: "cat-1", photos, edits: [editOf("a", 0.1)] }),
  );
  fs.writeFileSync(path.join(sl(), "blobs", "a.mask.bin"), "first mask");
});

afterEach(() => fs.rmSync(temp, { recursive: true, force: true }));

/** Open the project as the app does, change it, and leave it saved. */
async function session(work: (storage: ProjectStorage) => Promise<void> = async () => {}) {
  const opened = await ProjectStorage.open(nativeDirectoryHandle(shoot()), deps);
  await work(opened.storage);
  await opened.storage.flush();
  opened.storage.close();
  await opened.storage.released();
  return opened;
}

const change = (id: string, fields: Partial<StoredPhoto>) => async (storage: ProjectStorage) =>
  storage.putPhotos([{ ...storage.heldPhoto(id)!, ...fields }]);

const saved = (dir = sl()) => listSavedCopies(bridge, { sl: dir, rootPath: shoot(), base: null });
const savedAs = async (why: SavedWhy, dir = sl()): Promise<SavedCopy> => {
  const found = (await saved(dir)).find((copy) => copy.why === why);
  if (!found) throw new Error(`no catalogue saved as ${why}`);
  return found;
};
const plan = async (copy: SavedCopy, dir = sl()) => planRestore(bridge, dir, await readSavedCopy(bridge, copy));
const restore = async (copy: SavedCopy, dir = sl()) =>
  restoreCatalog(bridge, dir, await readSavedCopy(bridge, copy), copy.files);

/** A session of work after the first catalogue, and that one as a merge saved it. */
async function worked(): Promise<SavedCopy> {
  fs.copyFileSync(path.join(sl(), "catalog.json"), path.join(sl(), "catalog.before-merge-2026-01-03T04-05-06-007Z.json"));
  await session(async (storage) => {
    await change("a", { rating: 5 })(storage);
    await storage.putEditStates([editOf("a", 0.9), editOf("b", 0.4)]);
  });
  return savedAs("merge");
}

describe("the saved catalogues of a project", () => {
  it("are listed with why, when and how many photos, the newest first", async () => {
    await worked();
    fs.writeFileSync(path.join(sl(), "catalog.corrupt-2026-02-03T04-05-06-007Z.json"), '{"version":1,"photos":[');
    fs.writeFileSync(
      path.join(sl(), "catalog.before-merge-2026-03-03T04-05-06-007Z.json"),
      JSON.stringify({ version: 1, photos: [storedPhoto(photo("a"))] }),
    );
    fs.writeFileSync(path.join(sl(), "catalog.bak-1.json"), JSON.stringify({ version: 99, photos: [] }));

    const list = await saved();

    expect(list.map(({ why, photos, state }) => ({ why, photos, state }))).toEqual(
      expect.arrayContaining([
        { why: "session", photos: 3, state: "ok" },
        { why: "session", photos: null, state: "tooNew" },
        { why: "merge", photos: 1, state: "ok" },
        { why: "damaged", photos: null, state: "damaged" },
      ]),
    );
    expect(list.find((copy) => copy.why === "merge")?.at).toBe(Date.UTC(2026, 2, 3, 4, 5, 6, 7));
    expect(list.map((copy) => copy.at)).toEqual(list.map((copy) => copy.at).sort((x, y) => y - x));
  });

  it("are found where a session begun since moved them", async () => {
    await worked();
    const first = await savedAs("session");
    await session(change("c", { rating: 2 }));
    expect(new TextDecoder().decode(await readSavedCopy(bridge, first))).toBe(text("catalog.bak-1.json"));
  });

  it("dates a session's backup by the last change in it, not by when it was copied", async () => {
    await session(change("a", { rating: 2 }));
    const lastChange = Math.max(...Object.values(catalog().changed.photos.a as Record<string, [number, string]>).map(([ms]) => ms));
    await new Promise((resolve) => setTimeout(resolve, 20));
    await session(change("a", { rating: 3 }));
    expect((await savedAs("session")).at).toBe(lastChange);
  });

  it("are deleted only by the person, with the files saved with them", async () => {
    const first = await worked();
    await restore(first);
    const copy = await savedAs("restore");
    await deleteSavedCopy(bridge, copy);
    expect((await saved()).some(({ why }) => why === "restore")).toBe(false);
    await expect(deleteSavedCopy(bridge, await savedAs("session"))).rejects.toThrow();
  });
});

describe("restoring a saved catalogue", () => {
  it("brings back its ratings and edits, and saves the one replaced", async () => {
    const copy = await worked();
    const before = text("catalog.json");
    expect(await plan(copy)).toMatchObject({ goBack: 2, comeBack: 0, stay: 0, skipped: 0 });

    expect((await restore(copy)).sort()).toEqual(["a", "b"]);

    const opened = await session();
    expect(opened).toMatchObject({ recovered: null, missing: [] });
    expect(opened.photos.map(({ id, rating }) => [id, rating])).toEqual([["a", 1], ["b", 1], ["c", 1]]);
    expect((await opened.storage.getEditState("a"))?.stack.at(-1)?.params.exposure).toBe(0.1);
    expect(await opened.storage.getEditState("b")).toBeUndefined();
    expect(fs.readFileSync((await savedAs("restore")).path, "utf8")).toBe(before);
    expect(fs.existsSync(path.join(sl(), MOVE_JOURNAL))).toBe(false);
  });

  it("is undone by restoring the one it replaced", async () => {
    const copy = await worked();
    await restore(copy);

    await restore(await savedAs("restore"));

    expect(inCatalog("a")?.rating).toBe(5);
    const { edits } = catalog();
    expect(edits.map((edit: EditState) => edit.photoId).sort()).toEqual(["a", "b"]);
  });

  it("keeps a photo added since, with its edit", async () => {
    const copy = await worked();
    fs.writeFileSync(at("D", "shoot", "new.NEF"), "n".repeat(300));
    const { newPhotos } = await session(async (storage) => {
      const added = (await storage.getAllPhotos()).find((p) => p.filename === "new.NEF")!;
      await change(added.id, { rating: 4 })(storage);
      await storage.putEditStates([editOf(added.id, 0.7)]);
    });
    expect(newPhotos).toHaveLength(1);
    expect(await plan(copy)).toMatchObject({ stay: 1 });

    await restore(copy);

    const opened = await session();
    expect(opened.newPhotos).toEqual([]);
    expect(opened.photos.find((p) => p.filename === "new.NEF")).toMatchObject({ id: newPhotos[0].id, rating: 4 });
    expect((await opened.storage.getEditState(newPhotos[0].id))?.stack.at(-1)?.params.exposure).toBe(0.7);
  });

  it("brings back a photo removed since, without doubling one imported again", async () => {
    const copy = await worked();
    await session((storage) => storage.deletePhotos(["b", "c"]));
    fs.rmSync(at("D", "shoot", "c.NEF"));
    const { storage } = await session();
    expect((await storage.getAllPhotos()).map((p) => p.id)).toEqual(["a"]);
    const now = catalog();
    const again = { ...storedPhoto(photo("again")), filename: "b.NEF", relPath: "b.NEF", fileSize: 101 };
    const copyOfAgain = { ...again, id: "copy", copyOf: "again", copyName: "copy" };
    fs.writeFileSync(path.join(sl(), "catalog.json"), JSON.stringify({ ...now, photos: [...now.photos, again, copyOfAgain], removed: [] }));
    expect(await plan(copy)).toMatchObject({ comeBack: 2, stay: 1 });

    await restore(copy);

    const opened = await session();
    expect(opened.photos.map((p) => [p.id, p.copyOf ?? null, p.missing ?? false])).toEqual(
      expect.arrayContaining([["a", null, false], ["b", null, false], ["copy", "b", false], ["c", null, true]]),
    );
    expect(opened.photos).toHaveLength(4);
    expect(catalog().removed ?? []).toEqual([]);
  });

  it("leaves a photo renamed since where it is", async () => {
    const copy = await worked();
    fs.renameSync(at("D", "shoot", "a.NEF"), at("D", "shoot", "bride.NEF"));
    await session(change("a", { filename: "bride.NEF", relPath: "bride.NEF" }));

    await restore(copy);

    expect(inCatalog("a")).toMatchObject({ relPath: "bride.NEF", filename: "bride.NEF", rating: 1 });
    expect((await session()).missing).toEqual([]);
  });

  it("turns a photo back, its preview known to be made before the turn", async () => {
    const copy = await worked();
    const now = catalog();
    Object.assign(now.photos[2], { rotation: 90, width: 4000, height: 6000, previewEdit: "shown" });
    fs.writeFileSync(path.join(sl(), "catalog.json"), JSON.stringify(now));

    await restore(copy);

    expect(inCatalog("c")).toMatchObject({ rotation: 0, width: 6000, height: 4000, previewEdit: "shown", previewRotation: 90 });
  });

  it("leaves the edit of a photo whose saved one can't be read", async () => {
    await worked();
    const file = path.join(sl(), "catalog.before-merge-2026-01-03T04-05-06-007Z.json");
    const damaged = JSON.parse(fs.readFileSync(file, "utf8"));
    damaged.edits = [{ photoId: "a", stack: "gone" }];
    fs.writeFileSync(file, JSON.stringify(damaged));
    const copy = await savedAs("merge");
    expect(await plan(copy)).toMatchObject({ goBack: 2, skipped: 1 });

    expect(await restore(copy)).toEqual(["b"]);

    expect(inCatalog("a")?.rating).toBe(1);
    expect((await (await session()).storage.getEditState("a"))?.stack.at(-1)?.params.exposure).toBe(0.9);
  });

  it("counts as the newest change of what went back, and of nothing else", async () => {
    const copy = await worked();
    const { changed: before } = catalog();
    await restore(copy);
    const { changed: after } = catalog();
    expect(after.photos.a.rating[0]).toBeGreaterThan(before.photos.a.rating[0]);
    expect(after.edits.a[0]).toBeGreaterThan(before.edits.a[0]);
    expect(after.photos.c).toBeUndefined();
  });

  it("puts back the masks that were replaced", async () => {
    const copy = await worked();
    const mask = (data: string) => (storage: ProjectStorage) => storage.putPhotoBlob("a", "mask", new TextEncoder().encode(data));
    await restore(copy);
    const replaced = await savedAs("restore");
    expect(replaced.files).toBeNull();

    // This computer's catalogue, moved back, holds every mask it had.
    const dir = await keepHere(bridge, shoot(), null, null);
    await session(async (storage) => {
      await mask("mask from here")(storage);
      await storage.putPhotoBlob("a", "extra", new TextEncoder().encode("extra from here"));
      await storage.putEditStates([editOf("a", 0.8)]);
    });
    await moveBack(bridge, shoot(), dir, { expected: (await planMoveBack(bridge, shoot(), dir)).folderBytes, prefer: "here" });
    expect(text("blobs", "a.mask.bin")).toBe("mask from here");

    const moved = (await saved()).find((c) => c.why === "merge" && c.files);
    await restore(moved!);
    expect(text("blobs", "a.mask.bin")).toBe("first mask");

    await session((storage) => storage.putPhotoBlob("a", "later", new TextEncoder().encode("later")));
    await restore(await savedAs("movedBack"));
    expect(text("blobs", "a.mask.bin")).toBe("mask from here");
    expect(text("blobs", "a.extra.bin")).toBe("extra from here");
    expect(fs.existsSync(path.join(sl(), "blobs", "a.later.bin"))).toBe(false);
  });

  describe("with pixel layers", () => {
    const [X, Y] = ["a", "b"].map((c) => c.repeat(32));
    const layerKey = (id: string) => `${LAYERS_KEY}.${id}`;
    const hasLayer = (id: string) => fs.existsSync(path.join(sl(), "blobs", `a.${layerKey(id)}.bin`));
    const layered = (photoId: string, id: string): EditState => ({
      photoId,
      stack: [snapshot("Original", {}), snapshot("Add layer", {}, { [LAYERS_KEY]: [{ id: `layer-${id}`, pixels: { id, width: 1, height: 1 } }] })],
      currentIndex: 1,
    });
    const addLayer = (photoId: string, id: string) => async (storage: ProjectStorage) => {
      await storage.putPhotoBlob("a", layerKey(id), new TextEncoder().encode(id));
      await storage.putEditStates([layered(photoId, id)]);
    };

    it("keeps the folder's layer of a virtual copy when the original's edit is this computer's", async () => {
      await session((storage) => storage.putPhotos([{ ...storage.heldPhoto("a")!, id: "copy", copyOf: "a", copyName: "copy" }]));
      const dir = await keepHere(bridge, shoot(), null, null);
      await session(addLayer("a", X));
      const folder = JSON.parse(text("catalog.json"));
      fs.writeFileSync(path.join(sl(), "catalog.json"), JSON.stringify({
        ...folder, edits: [...folder.edits, layered("copy", Y)], changed: { ...folder.changed, edits: { ...folder.changed?.edits, copy: [Date.now(), "there"] } },
      }));
      fs.writeFileSync(path.join(sl(), "blobs", `a.${layerKey(Y)}.bin`), Y);

      await moveBack(bridge, shoot(), dir, { expected: (await planMoveBack(bridge, shoot(), dir)).folderBytes, prefer: "here" });

      const { edits } = catalog() as { edits: EditState[] };
      expect(edits.map((e) => [e.photoId, e.stack.at(-1)?.label])).toEqual(expect.arrayContaining([["a", "Add layer"], ["copy", "Add layer"]]));
      expect([hasLayer(X), hasLayer(Y)]).toEqual([true, true]);
    });

    it("brings back the pixels a virtual copy's saved edit names, and removes none", async () => {
      await session((storage) => storage.putPhotos([{ ...storage.heldPhoto("a")!, id: "copy", copyOf: "a", copyName: "copy" }]));
      const dir = await keepHere(bridge, shoot(), null, null);
      await session(addLayer("copy", X));
      await moveBack(bridge, shoot(), dir, { expected: (await planMoveBack(bridge, shoot(), dir)).folderBytes, prefer: "here" });
      await session(async (storage) => {
        await addLayer("copy", Y)(storage);
        await storage.putPhotoBlob("a", layerKey(X), null);
      });

      await restore(await savedAs("movedBack"));

      expect([hasLayer(X), hasLayer(Y)]).toEqual([true, true]);
    });

    it("tells which pixels the saved catalogues name", async () => {
      await session(addLayer("a", X));
      await session(async (storage) => storage.putEditStates([editOf("a", 0.3)]));
      const { storage } = await session();
      expect(catalog().edits[0].stack.at(-1).label).toBe("Exposure");
      expect([...(await storage.savedCatalogsNaming(new Set([X, Y])))]).toEqual([X]);
    });
  });

  it("works on a catalogue kept on this computer", async () => {
    const dir = await keepHere(bridge, shoot(), null, null);
    await session(change("a", { rating: 5 }));
    await restore(await savedAs("session", dir), dir);
    expect(inCatalog("a", dir)?.rating).toBe(1);
    expect((await session()).storageLocation).toBe("this-computer");
    expect(fs.readdirSync(sl()).some((name) => name.includes("before-restore"))).toBe(false);
  });
});

describe("a restore that can't be made", () => {
  let copy: SavedCopy;
  let before: string;
  beforeEach(async () => {
    copy = await worked();
    await restore(copy);
    // A saved catalogue with a mask of its own, to have more than one file to replace.
    fs.rmSync(copy.path);
    fs.mkdirSync(path.join(sl(), "before-merge-2026-03-03T04-05-06-007Z", "blobs"), { recursive: true });
    fs.writeFileSync(path.join(sl(), "before-merge-2026-03-03T04-05-06-007Z", "blobs", "a.mask.bin"), "older mask");
    fs.copyFileSync((await savedAs("restore")).path, path.join(sl(), "catalog.before-merge-2026-03-03T04-05-06-007Z.json"));
    await deleteSavedCopy(bridge, await savedAs("restore"));
    copy = await savedAs("merge");
    before = text("catalog.json");
  });

  const asBefore = async () => {
    expect(text("catalog.json")).toBe(before);
    expect(text("blobs", "a.mask.bin")).toBe("first mask");
    expect(fs.existsSync(path.join(sl(), MOVE_JOURNAL))).toBe(false);
    expect((await saved()).some(({ why }) => why === "restore")).toBe(false);
    expect(fs.readdirSync(sl()).some((name) => name.startsWith("before-restore"))).toBe(false);
  };

  it("refuses a copy that is damaged, cut short, or from a newer version", async () => {
    for (const data of ["", "{ cut sho", "{}", '{"version":1,"photos":{}}', '{"version":1,"photos":[1]}']) {
      fs.writeFileSync(copy.path, data);
      const listed = await savedAs("merge");
      expect(listed).toMatchObject({ state: "damaged", photos: null });
      await expect(plan(listed)).rejects.toMatchObject({ reason: "unreadable" });
      await expect(restore(listed)).rejects.toMatchObject({ reason: "unreadable" });
    }
    fs.writeFileSync(copy.path, '{"version":99,"photos":[]}');
    await expect(plan(await savedAs("merge"))).rejects.toThrow(/newer version/);
    await asBefore();
  });

  it("refuses a copy that changed after the person was shown it", async () => {
    fs.writeFileSync(copy.path, '{"version":1,"photos":[]}');
    await expect(restore(copy)).rejects.toMatchObject({ reason: "changed" });
    fs.rmSync(copy.path);
    await expect(restore(copy)).rejects.toMatchObject({ reason: "changed" });
    await asBefore();
  });

  it("goes back to a session's backup though saving the project first writes over it", async () => {
    const oldest = path.join(sl(), "catalog.bak-2.json");
    fs.copyFileSync((await savedAs("merge")).path, oldest);
    const listed = (await saved()).find((c) => c.path === oldest.replaceAll("\\", "/") || path.resolve(c.path) === oldest)!;
    const bytes = await readSavedCopy(bridge, listed);
    await session(change("b", { rating: 2 }));
    await session(change("b", { rating: 3 }));
    await expect(readSavedCopy(bridge, listed)).rejects.toMatchObject({ reason: "changed" });
    await restoreCatalog(bridge, sl(), bytes, listed.files);
    expect(inCatalog("a")?.rating).toBe(5);
    expect(inCatalog("b")?.rating).toBe(1);
  });

  it.each([
    ["the catalogue's own copy", (file: string) => /catalog\.before-restore-/.test(file)],
    ["the copy of a mask", (file: string) => /before-restore-.*mask/.test(file)],
    ["the journal", (file: string) => file.endsWith(MOVE_JOURNAL)],
    ["a mask", (file: string) => file === path.join(sl(), "blobs", "a.mask.bin")],
    ["the catalogue", (file: string) => file === path.join(sl(), "catalog.json")],
  ])("leaves everything as it was when the disk is full at %s", async (_what, hit) => {
    let left = 1;
    onWrite = (file) => {
      if (hit(file) && left-- > 0) throw new Error("ENOSPC: no space left on device, write");
    };
    await expect(restore(copy)).rejects.toThrow("ENOSPC");
    onWrite = () => {};
    expect(left).toBeLessThan(1);
    await asBefore();
    await restore(copy);
    expect(inCatalog("a")?.rating).toBe(5);
    expect(text("blobs", "a.mask.bin")).toBe("older mask");
  });

  it("leaves everything as it was when the folder is read-only", async () => {
    onWrite = () => {
      throw new Error("EROFS: read-only file system, open");
    };
    await expect(restore(copy)).rejects.toThrow("EROFS");
    onWrite = () => {};
    await asBefore();
  });

  it("is undone by the next open when the drive was pulled out halfway", async () => {
    onWrite = (file) => {
      if (file !== path.join(sl(), "catalog.json")) return;
      fs.renameSync(at("D"), at("pulled"));
      throw new Error("ENOENT: no such file or directory, open");
    };
    await expect(restore(copy)).rejects.toThrow();
    onWrite = () => {};
    expect(fs.readFileSync(at("pulled", "shoot", ".safelight", "blobs", "a.mask.bin"), "utf8")).toBe("older mask");
    fs.rmSync(at("D"), { recursive: true, force: true });
    fs.renameSync(at("pulled"), at("D"));

    const opened = await session();

    expect(opened.photos.find((p) => p.id === "a")?.rating).toBe(1);
    expect(text("catalog.json")).toBe(before);
    expect(text("blobs", "a.mask.bin")).toBe("first mask");
    // What the restore saved of it stays: nothing is deleted unasked.
    expect(fs.readFileSync((await savedAs("restore")).path, "utf8")).toBe(before);
  });

  it("is undone by the next open of a catalogue kept on this computer too, after a crash", async () => {
    const dir = await keepHere(bridge, shoot(), null, null);
    await session(change("a", { rating: 3 }));
    const kept = fs.readFileSync(path.join(dir, "catalog.json"), "utf8");
    const real = { remove: bridge.remove, write: bridge.write };
    onWrite = (file) => {
      if (file !== path.join(dir, "catalog.json")) return;
      // Nothing more reaches the disk, as when the power goes.
      bridge.remove = bridge.write = async () => {
        throw new Error("EIO: i/o error");
      };
      throw new Error("EIO: i/o error");
    };
    await expect(restore(copy, dir)).rejects.toThrow("EIO");
    onWrite = () => {};
    Object.assign(bridge, real);
    expect(fs.existsSync(path.join(dir, MOVE_JOURNAL))).toBe(true);

    const opened = await session();

    expect(opened).toMatchObject({ storageLocation: "this-computer" });
    expect(opened.photos.find((p) => p.id === "a")?.rating).toBe(3);
    expect(fs.readFileSync(path.join(dir, "catalog.json"), "utf8")).toBe(kept);
    expect(fs.readFileSync(path.join(dir, "blobs", "a.mask.bin"), "utf8")).toBe("first mask");
  });

  it("never takes back what was saved after a restore was cut short", async () => {
    onWrite = (file) => {
      if (file === path.join(sl(), "catalog.json")) {
        bridge.exists = async () => false;
        throw new Error("EIO: i/o error");
      }
    };
    const { exists } = bridge;
    await expect(restore(copy)).rejects.toThrow("EIO");
    onWrite = () => {};
    bridge.exists = exists;
    expect(fs.existsSync(path.join(sl(), MOVE_JOURNAL))).toBe(true);
    // A version that knows nothing of the journal opens the folder and saves.
    const theirs = JSON.parse(before);
    theirs.photos[2].rating = 5;
    fs.writeFileSync(path.join(sl(), "catalog.json"), JSON.stringify(theirs));

    const opened = await session();

    expect(opened.photos.find((p) => p.id === "c")?.rating).toBe(5);
    expect(fs.existsSync(path.join(sl(), MOVE_JOURNAL))).toBe(false);
  });

  it("puts the catalogue back when what was written doesn't read back", async () => {
    const { read } = bridge;
    bridge.read = async (file, range) => {
      const got = await read(file, range);
      const own = path.resolve(file) === path.join(sl(), "catalog.json");
      return !own || Buffer.from(got.data).toString() === before ? got : { ...got, data: got.data.slice(0, 10) };
    };
    await expect(restore(copy)).rejects.toThrow(/read back/);
    bridge.read = read;
    await asBefore();
  });

  it("refuses while Safelight on another computer has the catalogue open", async () => {
    const now = Date.now();
    fs.writeFileSync(
      path.join(sl(), "writer.lock"),
      JSON.stringify({ app: "safelight", pid: 1, host: "studio", since: now, refreshedAt: now, token: "x" }),
    );
    await expect(restore(copy)).rejects.toMatchObject({ reason: "held", heldBy: { host: "studio" } });
    await asBefore();
  });

  it("gives up when the project is opened anyway elsewhere, and keeps what that one saved", async () => {
    const theirs = JSON.stringify({ ...JSON.parse(before), id: "theirs" });
    onWrite = (file) => {
      if (file !== path.join(sl(), "blobs", "a.mask.bin")) return;
      onWrite = () => {};
      const lock = path.join(sl(), "writer.lock");
      fs.writeFileSync(lock, JSON.stringify({ ...JSON.parse(fs.readFileSync(lock, "utf8")), token: "theirs" }));
      fs.writeFileSync(path.join(sl(), "catalog.json"), theirs);
    };
    await expect(restore(copy)).rejects.toMatchObject({ reason: "changed" });
    expect(text("catalog.json")).toBe(theirs);
  });

  it("never touches a folder that took the drive's place meanwhile", async () => {
    onWrite = (file) => {
      if (file !== path.join(sl(), "blobs", "a.mask.bin")) return;
      onWrite = () => {};
      fs.renameSync(at("D"), at("pulled"));
      fs.mkdirSync(sl(), { recursive: true });
      fs.writeFileSync(path.join(sl(), "catalog.json"), "another project's");
    };
    await expect(restore(copy)).rejects.toMatchObject({ reason: "gone" });
    expect(text("catalog.json")).toBe("another project's");
  });
});
