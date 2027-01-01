// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What the project's history (src/git) reads of a storage: where the history
// lives and whether it may be written, every record it holds, the change
// stamps, and the per-photo data files by name. The real ProjectStorage over
// the desktop fs bridge on temp folders.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EditState, StoredPhoto } from "@/catalog/types";
import type { NativeFsBridge } from "@/extensions/types";
import { createFsBridge } from "../../electron/fs-bridge.cjs";

const h = vi.hoisted(() => ({ fs: null as NativeFsBridge | null }));

vi.mock("@/native/privileged", () => ({ privilegedFs: () => h.fs }));
vi.mock("@/state/settings-store", () => ({
  getSettings: () => ({
    persistPreviews: true,
    thumbMaxEdge: 768,
    catalogLocation: "in-folder",
    externalCatalogDir: "",
  }),
}));

import { ProjectStorage, type ProjectStorageDeps } from "./project-storage";
import { nativeDirectoryHandle } from "./native-fs";

class FakeChannel {
  postMessage(message: unknown): void {
    structuredClone(message);
  }
  addEventListener(): void {}
  removeEventListener(): void {}
  close(): void {}
}

let temp: string;
let project: string;
let userData: string;
const storages: ProjectStorage[] = [];

const writer = {
  write: async (file: string, data: Uint8Array) => {
    await fs.promises.mkdir(path.dirname(file), { recursive: true });
    await fs.promises.writeFile(file, data);
  },
};

const deps = () =>
  ({
    isSupportedName: (name: string) => /\.jpe?g$/i.test(name),
    importPhoto: vi.fn(async () => null),
    buildPreviewBlob: vi.fn(async () => null),
    persistPreviews: () => true,
    emitPhotoImport: async () => null,
  }) satisfies ProjectStorageDeps;

const record = (id: string, relPath: string): StoredPhoto => ({
  id,
  filename: relPath,
  relPath,
  folder: "",
  width: 4000,
  height: 3000,
  fileSize: 1,
  mimeType: "image/jpeg",
  rating: 0,
  colorLabel: "none",
  flag: "none",
  rotation: 0,
  keywords: [],
  dateCreated: 1,
  dateImported: 2,
  exif: {},
});

const edit = (photoId: string, label: string): EditState => ({
  photoId,
  stack: [{ timestamp: 1, label, params: {} as EditState["stack"][0]["params"] }],
  currentIndex: 0,
});

/** A catalogue of a.jpg, b.jpg and c.jpg (whose file is gone), with an edit of
 *  each of the first two, in `slDir`; d.jpg is on disk and in no record. */
function seedProject(slDir: string): void {
  for (const name of ["a.jpg", "b.jpg", "d.jpg"]) fs.writeFileSync(path.join(project, name), "A");
  fs.mkdirSync(slDir, { recursive: true });
  const catalog = {
    version: 2,
    id: "cat-1",
    photos: [record("a", "a.jpg"), record("b", "b.jpg"), record("c", "c.jpg")],
    edits: [edit("a", "Exposure"), edit("c", "Contrast")],
    removed: [],
  };
  fs.writeFileSync(path.join(slDir, "catalog.json"), JSON.stringify(catalog));
}

async function open(d: ProjectStorageDeps, options: Parameters<typeof ProjectStorage.open>[6]) {
  const opened = await ProjectStorage.open(
    nativeDirectoryHandle(project),
    d,
    undefined,
    undefined,
    undefined,
    undefined,
    options,
  );
  storages.push(opened.storage);
  return opened;
}

beforeEach(() => {
  temp = fs.mkdtempSync(path.join(os.tmpdir(), "safelight-records-"));
  project = path.join(temp, "shoot");
  userData = path.join(temp, "userData");
  fs.mkdirSync(project);
  fs.mkdirSync(userData);
  h.fs = {
    ...createFsBridge({ userData, writer }),
    pickDirectory: async () => null,
    reveal: async () => false,
  };
  vi.stubGlobal("BroadcastChannel", FakeChannel);
});

afterEach(async () => {
  for (const storage of storages.splice(0)) {
    storage.close();
    await storage.released();
  }
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fs.rmSync(temp, { recursive: true, force: true });
});

describe("what the history reads of a storage", () => {
  it("names the working dir to read and write the history in, and the catalogue's id", async () => {
    const sl = path.join(project, ".safelight");
    seedProject(sl);
    const { storage } = await open(deps(), { recordsOnly: true, lock: false });
    const dirs = storage.history();
    expect({ ...dirs, read: path.normalize(dirs.read!), write: path.normalize(dirs.write!) }).toEqual({ read: sl, write: sl, readOnly: false, catalogId: "cat-1" });
    expect(storage.heldRecords().map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(storage.changeStampsOf("a")).toEqual({ photo: undefined, edit: undefined });
    await storage.putEditState({ ...edit("a", "Again"), stack: [...edit("a", "Again").stack] });
    expect(storage.changeStampsOf("a").edit).toEqual([expect.any(Number), expect.any(String)]);
  });

  it("writes no history from a read-only open", async () => {
    const sl = path.join(project, ".safelight");
    seedProject(sl);
    const { storage } = await open(deps(), { readOnly: true });
    const dirs = storage.history();
    expect({ ...dirs, read: path.normalize(dirs.read!) }).toMatchObject({ read: sl, write: null, readOnly: "read-only-open" });
  });

  it("lists and puts back per-photo data files by name", async () => {
    seedProject(path.join(project, ".safelight"));
    const { storage } = await open(deps(), { recordsOnly: true, lock: false });
    expect(await storage.listPhotoBlobFiles()).toEqual([]);
    await storage.putPhotoBlobFile("a.com.x.warp.bin", new Uint8Array([1, 2]));
    expect(await storage.listPhotoBlobFiles()).toEqual(["a.com.x.warp.bin"]);
    expect(await storage.getPhotoBlob("a", "com.x.warp")).toEqual(new Uint8Array([1, 2]));
    await storage.putPhotoBlobFile("a.com.x.warp.bin", null);
    expect(await storage.listPhotoBlobFiles()).toEqual([]);
    await expect(storage.putPhotoBlobFile("../catalog.json", new Uint8Array([1]))).rejects.toThrow();
  });
});

describe("photo data that stays on this computer", () => {
  it("is never among the files the history reads, and goes with its photo", async () => {
    const sl = path.join(project, ".safelight");
    seedProject(sl);
    const { storage } = await open(deps(), { recordsOnly: true, lock: false });
    await storage.putPhotoBlob("a", "people.faces", new Uint8Array([1]));
    expect(await storage.getLocalPhotoBlob("a", "people.faces")).toEqual(new Uint8Array([1]));
    await vi.waitFor(async () => expect(await storage.listPhotoBlobFiles()).toEqual([]));
    await storage.putLocalPhotoBlob("b", "people.faces", new Uint8Array([2]));
    expect(await storage.listPhotoBlobFiles()).toEqual([]);
    expect(await storage.localPhotoDataKeys()).toEqual(new Set(["people.faces"]));
    expect(fs.readdirSync(path.join(sl, "local-blobs")).sort()).toEqual(["a.people.faces.bin", "b.people.faces.bin"]);
    await storage.deletePhotos(["a"]);
    expect(fs.readdirSync(path.join(sl, "local-blobs"))).toEqual(["b.people.faces.bin"]);
  });

  it("is refused by a read-only open", async () => {
    seedProject(path.join(project, ".safelight"));
    const { storage } = await open(deps(), { readOnly: true });
    await expect(storage.putLocalPhotoBlob("a", "people.faces", new Uint8Array([1]))).rejects.toThrow();
  });
});

describe("edits an extension writes", () => {
  it("are told to the history before they are stored, with each photo's edit as it stood", async () => {
    seedProject(path.join(project, ".safelight"));
    const { storage } = await open(deps(), { recordsOnly: true, lock: false });
    const { historyHooks, setHistoryHooks } = await import("@/git/hooks");
    const saved = { ...historyHooks };
    const told: { photoId: string; source: string; held: string | undefined }[] = [];
    setHistoryHooks({
      ...saved,
      editWrites: (writes) => {
        for (const w of writes)
          told.push({ photoId: w.photoId, source: w.source, held: storage.heldEditState(w.photoId)?.stack.at(-1)?.label });
        return undefined;
      },
    });
    try {
      const was = (await storage.getEditState("a"))!;
      const step = (label: string, source?: string) => ({ timestamp: 2, label, params: {} as EditState["stack"][0]["params"], ...(source ? { source } : {}) });
      await storage.putEditStates([{ ...was, stack: [...was.stack, step("Sync", "batch-tools")], currentIndex: was.stack.length }]);
      expect(told).toEqual([{ photoId: "a", source: "batch-tools", held: "Exposure" }]);
      const now = (await storage.getEditState("a"))!;
      await storage.putEditStates([{ ...now, stack: [...now.stack, step("By hand")], currentIndex: now.stack.length }]);
      await storage.putEditStates([{ ...now, currentIndex: 0 }]);
      expect(told).toHaveLength(1);
    } finally {
      setHistoryHooks(saved);
    }
  });
});
