// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Opening a project whose folder isn't there (its drive is unplugged) on the
// catalogue this computer keeps for it: the real ProjectStorage and keepHere over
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
import { FolderUnavailableError } from "./catalog-errors";
import { keepHere } from "./kept-here";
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
const storages: ProjectStorage[] = [];

const deps = (): ProjectStorageDeps => ({
  isSupportedName: (name) => /\.jpe?g$/i.test(name),
  importPhoto: vi.fn(async () => null),
  buildPreviewBlob: vi.fn(async () => null),
  persistPreviews: () => true,
  emitPhotoImport: async () => null,
});

const record = (id: string, relPath: string, more: Partial<StoredPhoto> = {}): StoredPhoto => ({
  id,
  filename: relPath.split("/").pop()!,
  relPath,
  folder: relPath.includes("/") ? relPath.slice(0, relPath.lastIndexOf("/")) : "",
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
  ...more,
});

const edit = (photoId: string, label: string): EditState => ({
  photoId,
  stack: [{ timestamp: 1, label, params: {} as EditState["stack"][0]["params"] }],
  currentIndex: 0,
});

async function open(): Promise<Awaited<ReturnType<typeof ProjectStorage.open>>> {
  const opened = await ProjectStorage.open(nativeDirectoryHandle(project), deps());
  storages.push(opened.storage);
  return opened;
}

async function leave(storage: ProjectStorage): Promise<void> {
  await storage.flush();
  storage.close();
  await storage.released();
  storages.splice(storages.indexOf(storage), 1);
}

const unplug = () => fs.renameSync(project, `${project}-unplugged`);
const plugIn = () => fs.renameSync(`${project}-unplugged`, project);

beforeEach(() => {
  temp = fs.mkdtempSync(path.join(os.tmpdir(), "safelight-away-"));
  project = path.join(temp, "shoot");
  const userData = path.join(temp, "userData");
  fs.mkdirSync(path.join(project, "day 1", ".."), { recursive: true });
  fs.mkdirSync(path.join(project, "day 1"));
  fs.mkdirSync(userData);
  const writer = {
    write: async (file: string, data: Uint8Array) => {
      await fs.promises.mkdir(path.dirname(file), { recursive: true });
      await fs.promises.writeFile(file, data);
    },
  };
  h.fs = {
    ...createFsBridge({ userData, writer }),
    pickDirectory: async () => null,
    reveal: async () => false,
  };
  for (const name of ["a.jpg", "day 1/b.jpg", "removed.jpg"]) fs.writeFileSync(path.join(project, name), "A");
  fs.mkdirSync(path.join(project, ".safelight"));
  fs.writeFileSync(
    path.join(project, ".safelight", "catalog.json"),
    JSON.stringify({
      version: 2,
      id: "cat-1",
      photos: [record("a", "a.jpg"), record("b", "day 1/b.jpg"), record("copy", "a.jpg", { copyOf: "a" })],
      edits: [edit("a", "Exposure")],
      removed: ["removed.jpg"],
    }),
  );
  vi.stubGlobal("BroadcastChannel", FakeChannel);
});

afterEach(async () => {
  for (const storage of [...storages]) await leave(storage);
  vi.unstubAllGlobals();
  fs.rmSync(temp, { recursive: true, force: true });
});

describe("a project whose folder isn't there", () => {
  it("opens on the catalogue this computer keeps for it, every photo missing its original", async () => {
    await keepHere(h.fs!, project, null, null);
    unplug();

    const opened = await open();

    expect(opened.folderAway).toBe(true);
    expect(opened.storageLocation).toBe("this-computer");
    expect(opened.photos.map((p) => [p.id, p.missing, p.fileHandle])).toEqual([
      ["a", true, null],
      ["b", true, null],
      ["copy", true, null],
    ]);
    expect((await opened.storage.getEditState("a"))?.stack[0].label).toBe("Exposure");
  });

  it("paints each photo as missing before the open ends", async () => {
    await keepHere(h.fs!, project, null, null);
    unplug();
    const painted: (boolean | undefined)[] = [];

    const opened = await ProjectStorage.open(nativeDirectoryHandle(project), deps(), undefined, (_s, _raw, skeletons) => {
      painted.push(...skeletons.map((p) => p.missing));
    });
    storages.push(opened.storage);

    expect(painted).toEqual([true, true, true]);
  });

  it("keeps edits made meanwhile, and finds the files again once the folder is back", async () => {
    await keepHere(h.fs!, project, null, null);
    unplug();
    const away = await open();
    await away.storage.putEditState(edit("b", "Contrast"));
    await leave(away.storage);
    expect(fs.existsSync(project)).toBe(false);
    plugIn();

    const back = await open();

    expect(back.folderAway).toBe(false);
    expect(back.photos.map((p) => [p.id, p.missing ?? false, p.fileHandle !== null])).toEqual([
      ["a", false, true],
      ["copy", false, true],
      ["b", false, true],
    ]);
    expect((await back.storage.getEditState("a"))?.stack[0].label).toBe("Exposure");
    expect((await back.storage.getEditState("b"))?.stack[0].label).toBe("Contrast");
  });

  it("still leaves out a photo removed from the catalogue once the folder is back", async () => {
    await keepHere(h.fs!, project, null, null);
    unplug();
    const away = await open();
    await away.storage.putEditState(edit("b", "Contrast"));
    await leave(away.storage);
    plugIn();
    const d = deps();

    const back = await ProjectStorage.open(nativeDirectoryHandle(project), d);
    storages.push(back.storage);

    expect(d.importPhoto).not.toHaveBeenCalled();
  });

  it("doesn't open without a catalogue kept here", async () => {
    unplug();
    await expect(open()).rejects.toBeInstanceOf(FolderUnavailableError);
    expect(fs.existsSync(project)).toBe(false);
  });
});
