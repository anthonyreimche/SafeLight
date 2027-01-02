// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A project's history end to end, minus Electron: core's side (git-service)
// against the main process's real channels (electron/ipc/git.cjs) on a temp
// folder, with an in-memory catalogue standing in for ProjectStorage and a
// write-back that stores what it is handed with new stamps, as the real one does.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { freshParams, NEUTRAL_TEMPERATURE_K, type EditState, type StoredPhoto } from "@/catalog/types";
import type { ChangeStamp, PhotoStamps } from "@/project/change-stamps";
import type { NativeGitBridge } from "@/extensions/api/native-bridge";
import { gitChannels } from "../../electron/ipc/git.cjs";
import { LAYERS_KEY } from "@/catalog/pixel-layers";
import { bridgeOver, GitError, type GitBridge } from "./git-bridge";
import { GitService, readAutoTrailer, type GitServiceDeps, type HistoryStorage } from "./git-service";
import type { MirrorPhoto } from "./mirror-format";
import { registerHistorySection } from "./sections";

// Real repositories of many small files, which a virus scanner reads one by one: on a
// busy disk that is seconds of work, not a hang.
vi.setConfig({ testTimeout: 30_000 });

let dir: string;
let clock = 1_000;

beforeEach(async () => {
  dir = await fsp.mkdtemp(path.join(os.tmpdir(), "sl-git-service-"));
  await fsp.writeFile(path.join(dir, "catalog.json"), "{}");
});

afterEach(async () => {
  await fsp.rm(dir, { recursive: true, force: true });
});

const record = (id: string): StoredPhoto =>
  ({
    id, filename: `${id}.jpg`, relPath: `${id}.jpg`, folder: "", width: 1, height: 1, fileSize: 1,
    mimeType: "image/jpeg", rating: 0, colorLabel: "none", flag: "none", rotation: 0, keywords: [],
    dateCreated: 0, dateImported: 0, exif: {},
  }) as StoredPhoto;

class Catalogue implements HistoryStorage {
  records = new Map<string, StoredPhoto>();
  edits = new Map<string, EditState>();
  stamps = new Map<string, PhotoStamps>();
  editStamps = new Map<string, ChangeStamp>();
  readOnly: false | "read-only-folder" = false;
  /** The working dir: the test's own unless another computer's is given. */
  root: string;
  constructor(ids: string[], root = dir) {
    this.root = root;
    for (const id of ids) this.records.set(id, record(id));
  }
  history() {
    return { read: this.root, write: this.readOnly ? null : this.root, readOnly: this.readOnly, catalogId: "cat-1" };
  }
  heldRecords = () => [...this.records.values()];
  heldEditState = (id: string) => this.edits.get(id);
  changeStampsOf = (id: string) => ({ photo: this.stamps.get(id), edit: this.editStamps.get(id) });
  async listPhotoBlobFiles() {
    return (await fsp.readdir(path.join(this.root, "blobs")).catch(() => [] as string[])).filter((n) => n.endsWith(".bin"));
  }
  /** The keys kept on this computer, as ProjectStorage's local-keys/ holds them. */
  localKeys = new Set<string>();
  localPhotoDataKeys = async (): Promise<ReadonlySet<string>> => this.localKeys;
  async putPhotoBlobFile(name: string, data: Uint8Array | null) {
    await fsp.mkdir(path.join(this.root, "blobs"), { recursive: true });
    if (data) await fsp.writeFile(path.join(this.root, "blobs", name), data);
    else await fsp.rm(path.join(this.root, "blobs", name), { force: true });
  }
  set(id: string, change: Partial<StoredPhoto>) {
    this.records.set(id, { ...this.records.get(id)!, ...change });
    const stamp: ChangeStamp = [++clock, "w"];
    const groups: PhotoStamps = { ...this.stamps.get(id) };
    for (const key of Object.keys(change)) if (key === "rating" || key === "flag" || key === "keywords") groups[key] = stamp;
    this.stamps.set(id, groups);
  }
  edit(id: string, params: Record<string, unknown>) {
    const was = this.edits.get(id);
    // A first edit starts from an Original step, as the catalogue's do.
    const before = was?.stack ?? [{ timestamp: clock, label: "Original", params: {} as never, paramBag: {} }];
    const stack = [...before, { timestamp: clock, label: "Edit", params: params as never, paramBag: {} }];
    this.edits.set(id, { photoId: id, stack, currentIndex: stack.length - 1 });
    this.editStamps.set(id, [++clock, "w"]);
  }
  /** What write-back does: the values handed to it, with new stamps. */
  restore = vi.fn(async (photos: readonly MirrorPhoto[]) => {
    const restored: string[] = [];
    for (const p of photos) {
      if (!this.records.has(p.id)) continue;
      this.set(p.id, { rating: p.rating, flag: p.flag, keywords: p.keywords });
      if (p.edit) this.edit(p.id, p.edit.params);
      restored.push(p.id);
    }
    return { restored, notInCatalogue: photos.filter((p) => !this.records.has(p.id)).map((p) => p.id) };
  });
}

function nativeBridge(): NativeGitBridge & { fail?: string } {
  const list = gitChannels({
    BrowserWindow: { fromWebContents: () => null, getAllWindows: () => [] } as never,
    dialog: { showMessageBox: async () => ({ response: 0 }) } as never,
    net: { fetch: async () => new Response("") } as never,
    safeStorage: { isEncryptionAvailable: () => false } as never,
    userData: () => path.join(dir, "user"),
    fileWriter: { write: async () => {} },
    listPlugins: async () => [],
    devFolderFile: () => path.join(dir, "dev.json"),
  });
  const channels = new Map(list.map((c) => [c.channel, c.handler] as const));
  const sender = { sender: { id: 1, once: () => {}, isDestroyed: () => false, send: () => {} } };
  const native: Record<string, unknown> = {
    onChanged: () => () => {},
    onProgress: () => () => {},
  };
  for (const [channel, handler] of channels) {
    const name = channel.slice(4);
    native[name] = async (...args: unknown[]) => {
      if ((native as { fail?: string }).fail === name) return { error: { code: "damaged", message: "disk full", detail: null } };
      return handler(sender, ...args);
    };
  }
  return native as unknown as NativeGitBridge & { fail?: string };
}

function service(catalogue: Catalogue, over: Partial<GitServiceDeps> = {}) {
  const native = nativeBridge();
  const bridge: GitBridge = bridgeOver(native);
  const lock = { applyWorkspaceLock: vi.fn(async () => {}), releaseWorkspaceLock: vi.fn(async () => {}) };
  let workspace = { active: "user.a", layout: { name: "Wedding" } as Record<string, unknown> };
  const deps: GitServiceDeps = {
    bridge: () => bridge,
    storage: () => catalogue,
    isMainWindow: () => true,
    author: () => ({ name: "Ana", email: "" }),
    workspace: () => workspace,
    sections: () => [],
    blobLimitBytes: () => 8 * 1024 * 1024,
    restore: (photos) => catalogue.restore(photos),
    lock: () => lock,
    ...over,
  };
  return { git: new GitService(deps), native, lock, setWorkspace: (w: typeof workspace) => (workspace = w) };
}

describe("starting and committing", () => {
  it("needs a name first, then commits everything", async () => {
    const catalogue = new Catalogue(["a", "b"]);
    const { git } = service(catalogue, { author: () => null });
    await expect(git.init()).rejects.toMatchObject({ code: "author-needed" });
    const named = service(catalogue).git;
    const first = await named.init();
    expect(first.message).toBe("Start of history");
    expect(await named.status()).toMatchObject({ initialized: true, branch: "main", head: first.oid, changedPhotos: 0, changedOther: [] });
  });

  it("counts and commits only what changed", async () => {
    const catalogue = new Catalogue(["a", "b"]);
    const { git } = service(catalogue);
    await git.init();
    catalogue.set("a", { rating: 4 });
    catalogue.edit("b", { exposure: 0.5 });
    expect((await git.status()).changedPhotos).toBe(2);
    const commit = await git.commit("Culled");
    expect(commit).toMatchObject({ message: "Culled" });
    expect((await git.status()).changedPhotos).toBe(0);
    expect(await git.commit()).toBeNull();
    expect((await git.log()).map((c) => c.message)).toEqual(["Culled", "Start of history"]);
    expect((await git.log({ photoId: "a" })).map((c) => c.message)).toEqual(["Culled", "Start of history"]);
  });

  it("never counts the workspace alone as a change, but records it with one", async () => {
    const catalogue = new Catalogue(["a"]);
    const { git, setWorkspace } = service(catalogue);
    const first = await git.init();
    setWorkspace({ active: "user.b", layout: { name: "Print" } });
    expect(await git.status()).toMatchObject({ changedPhotos: 0, changedOther: [] });
    expect(await git.commit()).toBeNull();
    catalogue.set("a", { rating: 1 });
    await git.commit();
    expect(await git.readWorkspace("HEAD")).toEqual({ active: "user.b", layout: { name: "Print" } });
    expect(await git.readWorkspace(first.oid)).toEqual({ active: "user.a", layout: { name: "Wedding" } });
  });

  it("counts a photo removed from the catalogue, and records its removal", async () => {
    const catalogue = new Catalogue(["a", "b"]);
    const { git } = service(catalogue);
    await git.init();
    catalogue.records.delete("b");
    expect((await git.status()).changedPhotos).toBe(1);
    await git.commit();
    expect(await git.readPhoto("HEAD", "b")).toBeNull();
  });
});

describe("who may write", () => {
  it("reads but never writes a read-only folder's history", async () => {
    const catalogue = new Catalogue(["a"]);
    const { git } = service(catalogue);
    await git.init();
    catalogue.readOnly = "read-only-folder";
    expect(await git.status()).toMatchObject({ readOnly: "read-only-folder", initialized: true });
    catalogue.set("a", { rating: 2 });
    await expect(git.commit()).rejects.toMatchObject({ code: "read-only-folder" });
    expect(await git.log()).toHaveLength(1);
  });

  it("writes only from the main window", async () => {
    const catalogue = new Catalogue(["a"]);
    await service(catalogue).git.init();
    const popout = service(catalogue, { isMainWindow: () => false }).git;
    await expect(popout.commit()).rejects.toMatchObject({ code: "main-window-only" });
    expect((await popout.status()).readOnly).toBe("main-window-only");
  });
});

describe("checkout", () => {
  it("commits uncommitted work first, then writes the commit back, HEAD staying", async () => {
    const catalogue = new Catalogue(["a", "b"]);
    const { git } = service(catalogue);
    const first = await git.init();
    catalogue.set("a", { rating: 5 });
    await git.commit("Rated");
    catalogue.set("b", { flag: "pick" });
    const result = await git.checkout({ ref: first.oid, photoIds: ["a"] });
    expect(result.savedFirst).toMatch(/^[0-9a-f]{40}$/);
    expect(result.restored).toEqual(["a"]);
    expect(catalogue.records.get("a")!.rating).toBe(0);
    expect(catalogue.records.get("b")!.flag).toBe("pick");
    expect((await git.log())[0].message).toMatch(/^Before restoring/);
  });

  it("writes nothing when the commit before it fails", async () => {
    const catalogue = new Catalogue(["a"]);
    const { git, native } = service(catalogue);
    const first = await git.init();
    catalogue.set("a", { rating: 5 });
    native.fail = "commit";
    await expect(git.checkout({ ref: first.oid })).rejects.toBeInstanceOf(GitError);
    expect(catalogue.restore).not.toHaveBeenCalled();
    expect(catalogue.records.get("a")!.rating).toBe(5);
  });

  it("asks the workspace lock for a whole commit's versions, never for some photos", async () => {
    const catalogue = new Catalogue(["a"]);
    const { git, lock, setWorkspace } = service(catalogue);
    setWorkspace({ active: "user.a", layout: { name: "W", lock: { mode: "lock", accepted: true, recorded: { at: 1, list: [] } } } });
    const first = await git.init();
    catalogue.set("a", { rating: 3 });
    await git.commit();
    await git.checkout({ ref: first.oid, photoIds: ["a"] });
    expect(lock.applyWorkspaceLock).not.toHaveBeenCalled();
    await git.checkout({ ref: first.oid });
    expect(lock.applyWorkspaceLock).toHaveBeenCalledWith(
      { mode: "lock", recorded: { list: [] } },
      { source: "checkout", key: `checkout:${first.oid}`, name: "Start of history" },
    );
    await git.checkout({ ref: "HEAD" });
    expect(lock.releaseWorkspaceLock).toHaveBeenCalled();
  });

  it("puts a photo's data files back", async () => {
    const catalogue = new Catalogue(["a"]);
    const { git } = service(catalogue);
    await catalogue.putPhotoBlobFile("a.com.x.warp.bin", new Uint8Array([1, 2]));
    const first = await git.init();
    await catalogue.putPhotoBlobFile("a.com.x.warp.bin", new Uint8Array([9]));
    expect((await git.status()).changedOther).toEqual(["blobs"]);
    await git.checkout({ ref: first.oid });
    expect([...(await fsp.readFile(path.join(dir, "blobs", "a.com.x.warp.bin")))]).toEqual([1, 2]);
  });

  it("has the files an edit names there before the edit, and takes those it no longer names away after it", async () => {
    const catalogue = new Catalogue(["a"]);
    const { git } = service(catalogue);
    await git.init();
    catalogue.edit("a", { exposure: 1 });
    await catalogue.putPhotoBlobFile("a.com.x.one.bin", new Uint8Array([1]));
    const one = (await git.commit())!;
    catalogue.edit("a", { exposure: 2 });
    await catalogue.putPhotoBlobFile("a.com.x.one.bin", null);
    await catalogue.putPhotoBlobFile("a.com.x.two.bin", new Uint8Array([2]));
    await git.commit();
    const files: string[][] = [];
    const restore = catalogue.restore.getMockImplementation()!;
    catalogue.restore.mockImplementation(async (photos) => {
      files.push(await catalogue.listPhotoBlobFiles());
      return restore(photos);
    });
    await git.checkout({ ref: one.oid });
    expect(files).toEqual([["a.com.x.one.bin", "a.com.x.two.bin"]]);
    expect(await catalogue.listPhotoBlobFiles()).toEqual(["a.com.x.one.bin"]);
  });

  it("has a merge's files there before its edits too", async () => {
    const catalogue = new Catalogue(["a"]);
    const { git } = service(catalogue);
    await git.init();
    await git.createBranch("ana");
    await git.switchBranch("ana");
    catalogue.edit("a", { exposure: 1 });
    await catalogue.putPhotoBlobFile("a.com.x.one.bin", new Uint8Array([1]));
    await git.commit();
    await git.switchBranch("main");
    catalogue.set("a", { rating: 3 });
    await git.commit();
    const files: string[][] = [];
    const restore = catalogue.restore.getMockImplementation()!;
    catalogue.restore.mockImplementation(async (photos) => {
      files.push(await catalogue.listPhotoBlobFiles());
      return restore(photos);
    });
    expect((await git.merge("ana")).kind).toBe("merged");
    expect(files).toEqual([["a.com.x.one.bin"]]);
  });

  it("gives back an extension's section on a whole checkout", async () => {
    const catalogue = new Catalogue(["a"]);
    let value: unknown = { collections: ["x"] };
    const write = vi.fn((v: unknown) => void (value = v));
    const off = registerHistorySection("collections", { id: "data", read: () => value, write });
    const { historySections } = await import("./sections");
    const { git } = service(catalogue, { sections: historySections });
    const first = await git.init();
    value = { collections: ["x", "y"] };
    expect((await git.status()).changedOther).toEqual(["sections/collections/data.json"]);
    await git.commit();
    await git.checkout({ ref: first.oid });
    expect(write).toHaveBeenCalledWith({ collections: ["x"] });
    off();
  });
});

describe("diff", () => {
  it("lists each changed setting between a commit and the catalogue now", async () => {
    const catalogue = new Catalogue(["a", "b"]);
    const { git } = service(catalogue);
    const first = await git.init();
    catalogue.set("a", { rating: 2 });
    catalogue.edit("a", { exposure: 1 });
    const diff = await git.diff({ from: first.oid });
    expect(diff).toEqual([
      expect.objectContaining({ photoId: "a", kind: "changed", changes: expect.arrayContaining([expect.objectContaining({ setting: "rating", before: 0, after: 2 })]) }),
    ]);
    expect(await git.changedSince(first.oid)).toEqual(["a"]);
  });
});

describe("branches and merges", () => {
  it("switches branches, writing each one's state back", async () => {
    const catalogue = new Catalogue(["a"]);
    const { git } = service(catalogue);
    await git.init();
    await git.createBranch("print");
    await git.switchBranch("print");
    catalogue.set("a", { rating: 5 });
    await git.commit("Print picks");
    await git.switchBranch("main");
    expect(catalogue.records.get("a")!.rating).toBe(0);
    await git.switchBranch("print");
    expect(catalogue.records.get("a")!.rating).toBe(5);
    await expect(git.createBranch("Print")).rejects.toMatchObject({ code: "name-taken" });
  });

  it("says why a name can't start a branch before anything is made, as create would refuse it", async () => {
    const catalogue = new Catalogue(["a"]);
    const { git } = service(catalogue);
    await git.init();
    await git.createBranch("print");
    expect(await git.branchNameProblem("web")).toBeNull();
    expect(await git.branchNameProblem("Print")).toMatchObject({ code: "name-taken" });
    expect(await git.branchNameProblem("a b")).toMatchObject({ code: "bad-name", message: expect.stringContaining("spaces") });
    expect((await git.branches()).map((b) => b.name).sort()).toEqual(["main", "print"]);
    catalogue.readOnly = "read-only-folder";
    expect(await git.branchNameProblem("Print")).toMatchObject({ code: "name-taken" });
  });

  it("merges per setting, lists conflicts with the newer side picked, and commits two parents", async () => {
    const catalogue = new Catalogue(["a", "b"]);
    const { git } = service(catalogue);
    await git.init();
    await git.createBranch("ana");
    await git.switchBranch("ana");
    catalogue.set("a", { rating: 4 });
    catalogue.edit("b", { exposure: 0.3 });
    await git.commit("Ana");
    await git.switchBranch("main");
    catalogue.set("a", { flag: "pick" });
    catalogue.edit("b", { exposure: -0.1 });
    await git.commit("Mine");
    const result = await git.merge("ana");
    expect(result.kind).toBe("merged");
    expect(catalogue.records.get("a")).toMatchObject({ rating: 4, flag: "pick" });
    expect(result.conflicts).toEqual([expect.objectContaining({ photoId: "b", setting: "params.exposure", ours: -0.1, theirs: 0.3, picked: "ours" })]);
    const [merge] = await git.log({ limit: 1 });
    expect(merge.parents).toHaveLength(2);
    await git.resolve([{ photoId: "b", setting: "params.exposure", take: "theirs" }]);
    expect(catalogue.edits.get("b")!.stack.at(-1)!.params).toMatchObject({ exposure: 0.3 });
    expect((await git.status()).changedPhotos).toBe(0);
  });

  it("fast-forwards when ours is behind", async () => {
    const catalogue = new Catalogue(["a"]);
    const { git } = service(catalogue);
    await git.init();
    await git.createBranch("ana");
    await git.switchBranch("ana");
    catalogue.set("a", { rating: 3 });
    await git.commit();
    await git.switchBranch("main");
    expect(await git.merge("ana")).toMatchObject({ kind: "fast-forward" });
    expect(catalogue.records.get("a")!.rating).toBe(3);
    expect(await git.merge("ana")).toMatchObject({ kind: "up-to-date" });
  });
});

describe("automatic commits", () => {
  it("commit before a batch of more than one photo, and on leaving", async () => {
    const catalogue = new Catalogue(["a", "b"]);
    const { git, lock } = service(catalogue);
    await git.init();
    catalogue.set("a", { rating: 1 });
    await git.beforeBatch("Paste Settings", ["a"]);
    expect(await git.log()).toHaveLength(1);
    await git.beforeBatch("Paste Settings", ["a", "b"]);
    expect((await git.log())[0].message).toBe("Before Paste Settings");
    catalogue.set("b", { rating: 2 });
    await git.leaving(catalogue);
    expect((await git.log())[0].message).toBe("Closed the project");
    expect(lock.releaseWorkspaceLock).toHaveBeenCalled();
  });

  it("do nothing for a project without a history", async () => {
    const catalogue = new Catalogue(["a"]);
    const { git } = service(catalogue);
    await git.catchUp();
    expect((await git.status()).initialized).toBe(false);
  });
});

describe("carrying a branch", () => {
  it("packs commits and takes them in under refs/remotes", async () => {
    const catalogue = new Catalogue(["a"]);
    const { git } = service(catalogue);
    await git.init();
    catalogue.set("a", { rating: 2 });
    await git.commit();
    const pack = await git.pack({ ref: "main" });
    expect(pack.bytes.byteLength).toBeGreaterThan(0);
    expect(await git.unpack(pack, { as: "ana/main" })).toEqual({ ref: "refs/remotes/ana/main", head: pack.head });
  });
});

describe("the pixels of a photo's layers", () => {
  const [ONE, TWO] = ["1", "2"].map((c) => c.repeat(32));
  const file = (id: string) => `a.${LAYERS_KEY}.${id}.bin`;
  const bagOf = (ids: readonly string[]) => ({
    [LAYERS_KEY]: ids.map((id) => ({ id: `layer${id[0]}`, name: "", pixels: { id, width: 1, height: 1 } })),
  });
  const draw = async (catalogue: Catalogue, ...ids: string[]) => {
    for (const id of ids) await catalogue.putPhotoBlobFile(file(id), new Uint8Array([Number(id[0])]));
    catalogue.edit("a", { exposure: 0 });
    catalogue.edits.get("a")!.stack.at(-1)!.paramBag = bagOf(ids);
  };

  it("are in the history with the edit that shows them, and no others, so a layer undone is no change left over", async () => {
    const catalogue = new Catalogue(["a"]);
    const { git, native } = service(catalogue);
    await git.init();
    await draw(catalogue, ONE);
    await draw(catalogue, TWO);
    const commit = (await git.commit())!;
    const tree = await bridgeOver(native).call<{ files: Record<string, string> }>("tree", dir, commit.oid);
    const held = Object.keys(tree.files).filter((p) => p.startsWith("blobs/"));
    expect(held.map((p) => p.split("/").at(-1))).toEqual([`${LAYERS_KEY}.${TWO}.bin`]);
    expect(await git.status()).toMatchObject({ changedPhotos: 0, changedOther: [], leftOut: [] });
  });

  it("stay when an older version comes back, for the undo steps that show them", async () => {
    const catalogue = new Catalogue(["a"]);
    const { git } = service(catalogue);
    await draw(catalogue, ONE);
    const one = await git.init();
    await draw(catalogue, TWO);
    await git.commit();
    await catalogue.putPhotoBlobFile(file(ONE), null);
    catalogue.restore.mockImplementation(async () => {
      catalogue.edit("a", { exposure: 0 });
      catalogue.edits.get("a")!.stack.at(-1)!.paramBag = bagOf([ONE]);
      return { restored: ["a"], notInCatalogue: [] };
    });
    expect((await git.checkout({ ref: one.oid })).leftOut).toEqual([]);
    expect(await catalogue.listPhotoBlobFiles()).toEqual([file(ONE), file(TWO)]);
  });

  it("stay when a merge takes them off the photo", async () => {
    const catalogue = new Catalogue(["a"]);
    const { git } = service(catalogue);
    await draw(catalogue, ONE);
    await git.init();
    await git.createBranch("ana");
    await git.switchBranch("ana");
    await draw(catalogue);
    await git.commit();
    await git.switchBranch("main");
    await draw(catalogue, ONE);
    catalogue.set("a", { rating: 3 });
    await git.commit();
    expect((await git.merge("ana")).kind).toBe("merged");
    expect(await catalogue.listPhotoBlobFiles()).toEqual([file(ONE)]);
  });
});

describe("extension data files the history can't keep", () => {
  const big = "a.com.x.matte.bin";
  const disk = (name: string) => path.join(dir, "blobs", name);

  it("are listed, and survive a branch switch, a checkout of HEAD and of an older commit", async () => {
    const catalogue = new Catalogue(["a"]);
    const { git } = service(catalogue, { blobLimitBytes: () => 4 });
    await catalogue.putPhotoBlobFile("a.com.x.warp.bin", new Uint8Array([1, 2]));
    const first = await git.init();
    await catalogue.putPhotoBlobFile(big, new Uint8Array(10).fill(7));
    const status = await git.status();
    expect(status.leftOut).toEqual([expect.stringMatching(/\/com\.x\.matte\.bin$/)]);
    expect(status.changedOther).toEqual([]);
    await git.createBranch("print");
    expect((await git.switchBranch("print")).leftOut).toEqual([expect.stringMatching(/matte.bin$/)]);
    expect((await fsp.readFile(disk(big))).length).toBe(10);
    catalogue.set("a", { rating: 2 });
    await git.commit();
    await git.checkout({ ref: "HEAD" });
    await git.checkout({ ref: first.oid });
    await git.switchBranch("main");
    expect((await fsp.readFile(disk(big))).length).toBe(10);
  });

  it("are never written over by an older version a checkout brings", async () => {
    const catalogue = new Catalogue(["a"]);
    let limit = 64;
    const { git } = service(catalogue, { blobLimitBytes: () => limit });
    await catalogue.putPhotoBlobFile(big, new Uint8Array(8).fill(1));
    const first = await git.init();
    limit = 4;
    await catalogue.putPhotoBlobFile(big, new Uint8Array(10).fill(9));
    const result = await git.checkout({ ref: first.oid });
    expect(result.leftOut).toEqual([expect.stringMatching(/matte\.bin$/)]);
    expect([...(await fsp.readFile(disk(big)))]).toEqual(new Array(10).fill(9));
  });
});

describe("after a checkout", () => {
  it("a commit of what it wrote back leaves nothing changed", async () => {
    const catalogue = new Catalogue(["a", "b"]);
    const { git } = service(catalogue);
    const first = await git.init();
    catalogue.set("a", { rating: 5 });
    await git.commit();
    await git.checkout({ ref: first.oid });
    expect((await git.status()).changedPhotos).toBe(1);
    expect(await git.commit("Back to the start")).not.toBeNull();
    expect((await git.status()).changedPhotos).toBe(0);
  });
});

describe("a branch switch whose write-back fails", () => {
  it("leaves HEAD on the branch it was on", async () => {
    const catalogue = new Catalogue(["a"]);
    const { git } = service(catalogue);
    await git.init();
    await git.createBranch("print");
    await git.switchBranch("print");
    catalogue.set("a", { rating: 4 });
    await git.commit();
    catalogue.restore.mockRejectedValueOnce(new Error("disk full"));
    await expect(git.switchBranch("main")).rejects.toThrow("disk full");
    expect((await git.status()).branch).toBe("print");
  });
});

describe("writes in turn", () => {
  it("a snapshot asked for during a merge waits for it, so no commit lands between", async () => {
    const catalogue = new Catalogue(["a", "b"]);
    const { git, native } = service(catalogue);
    await git.init();
    await git.createBranch("ana");
    await git.switchBranch("ana");
    catalogue.set("a", { rating: 4 });
    await git.commit("Ana");
    await git.switchBranch("main");
    catalogue.set("b", { flag: "pick" });
    await git.commit("Mine");
    const mergeBase = native.mergeBase;
    let batch: Promise<void> | null = null;
    native.mergeBase = async (...args: unknown[]) => {
      catalogue.set("b", { rating: 1 });
      batch = git.beforeBatch("Paste Settings", ["a", "b"]);
      return mergeBase(...args);
    };
    const result = await git.merge("ana");
    await batch;
    expect(result.kind).toBe("merged");
    // The snapshot waited for the merge, so the merge's commit is the branch's
    // own and holds the change made meanwhile; nothing was left to commit after.
    const [merge] = await git.log({ limit: 1 });
    expect(merge).toMatchObject({ oid: result.commit, message: "Merge ana" });
    expect(merge.parents).toHaveLength(2);
    expect((await git.readPhoto("HEAD", "b"))!.rating).toBe(1);
    expect((await git.status()).changedPhotos).toBe(0);
  });
});

describe("merging edits of a photo the base never edited", () => {
  it("takes each side's own sliders, without a conflict on the others", async () => {
    const catalogue = new Catalogue(["a"]);
    const { git } = service(catalogue);
    await git.init();
    await git.createBranch("ana");
    await git.switchBranch("ana");
    catalogue.edit("a", { ...freshParams(NEUTRAL_TEMPERATURE_K), exposure: 0.7 });
    await git.commit("Ana's exposure");
    await git.switchBranch("main");
    catalogue.edit("a", { ...freshParams(NEUTRAL_TEMPERATURE_K), contrast: 20 });
    await git.commit("My contrast");
    const result = await git.merge("ana");
    expect(result.conflicts).toEqual([]);
    expect(catalogue.edits.get("a")!.stack.at(-1)!.params).toMatchObject({ exposure: 0.7, contrast: 20 });
  });
});

describe("whole files in a merge", () => {
  it("lists a section both sides changed, and carries on past one that throws", async () => {
    const catalogue = new Catalogue(["a"]);
    let shared: unknown = { v: 1 };
    let other: unknown = { w: 1 };
    const offShared = registerHistorySection("collections", { id: "data", read: () => shared, write: (v) => void (shared = v) });
    const offOther = registerHistorySection("keywords", { id: "tree", read: () => other, write: () => { throw new Error("boom"); } });
    const { historySections } = await import("./sections");
    const { git } = service(catalogue, { sections: historySections });
    await git.init();
    await git.createBranch("ana");
    await git.switchBranch("ana");
    shared = { v: 2 };
    other = { w: 2 };
    await git.commit("Ana");
    await git.switchBranch("main");
    shared = { v: 3 };
    await git.commit("Mine");
    const result = await git.merge("ana");
    expect(result.kind).toBe("merged");
    expect(result.conflicts).toEqual([expect.objectContaining({ photoId: "", setting: "file:sections/collections/data.json", picked: "ours" })]);
    expect(shared).toEqual({ v: 3 });
    expect((await git.log({ limit: 1 }))[0].parents).toHaveLength(2);
    offShared();
    offOther();
  });
});

describe("automatic commits", () => {
  it("say so in a trailer the log reads back", async () => {
    const catalogue = new Catalogue(["a"]);
    const { git } = service(catalogue);
    await git.init();
    catalogue.set("a", { rating: 3 });
    await git.leaving(catalogue);
    const [closed] = await git.log({ limit: 1 });
    expect(closed).toMatchObject({ message: "Closed the project", auto: "closed" });
    catalogue.set("a", { rating: 4 });
    await git.commit("By hand");
    expect((await git.log({ limit: 1 }))[0].auto).toBeUndefined();
  });

  it("aren't made by a leaving asked for none, which still closes the history as a normal close does", async () => {
    const catalogue = new Catalogue(["a"]);
    const { git } = service(catalogue);
    const start = await git.init();
    const marker = path.join(dir, "git", "safelight", "open");
    const there = () => fsp.stat(marker).then(() => true, () => false);
    expect(await there()).toBe(true);
    catalogue.set("a", { rating: 3 });

    await git.leaving(catalogue, { commit: false });

    expect(await there()).toBe(false);
    expect((await git.log({ limit: 1 }))[0].oid).toBe(start.oid);
  });

  it("are written with the trailer git tools read", () => {
    expect(readAutoTrailer("Before Sync\n\nSafelight-Auto: before-batch")).toEqual({ message: "Before Sync", auto: "before-batch" });
    expect(readAutoTrailer("Safelight-Auto: closed")).toEqual({ message: "Safelight-Auto: closed" });
    expect(readAutoTrailer("x\n\nSafelight-Auto: hacked")).toEqual({ message: "x\n\nSafelight-Auto: hacked" });
  });
});

describe("a history shared between two computers", () => {
  it("matches photos by their path in the project, whatever ids each catalogue gave them", async () => {
    // Computer A: photo id "a" at a.jpg, rated and edited, with a data file.
    const here = new Catalogue(["a"]);
    const a = service(here).git;
    await a.init();
    here.set("a", { rating: 4 });
    here.edit("a", { exposure: 0.5 });
    await here.putPhotoBlobFile("a.com.x.warp.bin", new Uint8Array([3, 4]));
    await a.commit("Picked on A");
    const pack = await a.pack({ ref: "main" });

    // Computer B: the same file, imported there as id "zz".
    const elsewhere = path.join(dir, "computer-b");
    await fsp.mkdir(elsewhere, { recursive: true });
    await fsp.writeFile(path.join(elsewhere, "catalog.json"), "{}");
    const there = new Catalogue([], elsewhere);
    there.records.set("zz", { ...record("zz"), filename: "a.jpg", relPath: "a.jpg" });
    const b = service(there).git;
    await b.init();
    await b.unpack(pack, { as: "ana/main" });
    expect(await b.changedSince("refs/remotes/ana/main")).toEqual(["zz"]);
    expect((await b.readPhoto("refs/remotes/ana/main", "zz"))).toMatchObject({ id: "zz", rating: 4 });

    const result = await b.checkout({ ref: "refs/remotes/ana/main" });
    expect(result).toMatchObject({ restored: ["zz"], notInCatalogue: [], notInCommit: [] });
    expect(there.records.get("zz")!.rating).toBe(4);
    expect(there.edits.get("zz")!.stack.at(-1)!.params).toMatchObject({ exposure: 0.5 });
    expect([...(await fsp.readFile(path.join(elsewhere, "blobs", "zz.com.x.warp.bin")))]).toEqual([3, 4]);
  });
});

describe("telling extensions before and after a write-back", () => {
  it("awaits every listener before the catalogue is written, and says how it went after", async () => {
    const catalogue = new Catalogue(["a"]);
    const { git } = service(catalogue);
    const first = await git.init();
    catalogue.set("a", { rating: 4 });
    await git.commit();
    const seen: string[] = [];
    git.onWillWriteBack(async (e) => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      seen.push(`will ${e.kind} ${e.ref} ${catalogue.restore.mock.calls.length}`);
    });
    git.onDidWriteBack((e) => void seen.push(`did ${e.kind} ${e.ok} ${catalogue.restore.mock.calls.length}`));
    await git.checkout({ ref: first.oid, photoIds: ["a"] });
    expect(seen).toEqual([`will checkout ${first.oid} 0`, "did checkout true 1"]);
  });

  it("names each kind of write-back, with the photos a checkout or resolve names", async () => {
    const catalogue = new Catalogue(["a", "b"]);
    const { git } = service(catalogue);
    await git.init();
    const events: { kind: string; ref?: string; photoIds?: string[] }[] = [];
    git.onWillWriteBack((e) => void events.push(e));
    await git.createBranch("ana");
    await git.switchBranch("ana");
    catalogue.set("a", { rating: 4 });
    await git.commit("Ana");
    await git.switchBranch("main");
    await git.merge("ana");
    await git.switchBranch("ana");
    catalogue.edit("b", { exposure: 0.9 });
    await git.commit("Ana again");
    await git.switchBranch("main");
    catalogue.edit("b", { exposure: -0.1 });
    await git.commit("Mine");
    const merged = await git.merge("ana");
    await git.resolve([{ photoId: "b", setting: merged.conflicts[0].setting, take: "theirs" }]);
    await git.checkout({ ref: "HEAD", photoIds: ["a"] });
    expect(events).toEqual([
      { kind: "switch", ref: "ana" },
      { kind: "switch", ref: "main" },
      { kind: "fast-forward", ref: "ana" },
      { kind: "switch", ref: "ana" },
      { kind: "switch", ref: "main" },
      { kind: "merge", ref: "ana" },
      { kind: "restore", photoIds: ["b"] },
      { kind: "checkout", ref: expect.stringMatching(/^[0-9a-f]{40}$/), photoIds: ["a"] },
    ]);
  });

  it("goes on past a listener that throws or never answers", async () => {
    const catalogue = new Catalogue(["a"]);
    const { git } = service(catalogue, { writeBackWaitMs: 30 });
    const first = await git.init();
    catalogue.set("a", { rating: 4 });
    await git.commit();
    git.onWillWriteBack(() => {
      throw new Error("boom");
    });
    git.onWillWriteBack(() => new Promise(() => {}));
    const off = git.onWillWriteBack(vi.fn());
    off();
    await git.checkout({ ref: first.oid });
    expect(catalogue.records.get("a")!.rating).toBe(0);
  });

  it("says a write-back failed, and stays quiet for a merge with nothing to write", async () => {
    const catalogue = new Catalogue(["a"]);
    const { git } = service(catalogue);
    await git.init();
    await git.createBranch("print");
    const did: { kind: string; ok: boolean }[] = [];
    const will = vi.fn();
    git.onWillWriteBack(will);
    git.onDidWriteBack((e) => void did.push({ kind: e.kind, ok: e.ok }));
    expect((await git.merge("print")).kind).toBe("up-to-date");
    expect(will).not.toHaveBeenCalled();
    catalogue.restore.mockRejectedValueOnce(new Error("disk full"));
    await expect(git.switchBranch("print")).rejects.toThrow("disk full");
    expect(did).toEqual([{ kind: "switch", ok: false }]);
  });
});

describe("where HEAD is, for a start-up check", () => {
  it("is answered without the catalogue being compared", async () => {
    const catalogue = new Catalogue(["a"]);
    const { git } = service(catalogue);
    expect(await git.head()).toEqual({ initialized: false, branch: null, head: null });
    const first = await git.init();
    await git.createBranch("print");
    await git.switchBranch("print");
    const records = vi.spyOn(catalogue, "heldRecords");
    expect(await git.head()).toEqual({ initialized: true, branch: "print", head: first.oid });
    expect(records).not.toHaveBeenCalled();
  });
});

describe("commit ids in labels", () => {
  it("are cut to 7 characters, as everywhere else", async () => {
    const catalogue = new Catalogue(["a", "b"]);
    const { git } = service(catalogue);
    await git.init();
    await git.createBranch("ana");
    await git.switchBranch("ana");
    catalogue.set("a", { rating: 4 });
    await git.commit("Ana");
    const theirs = (await git.log({ limit: 1 }))[0].oid;
    await git.switchBranch("main");
    catalogue.set("b", { flag: "pick" });
    await git.commit("Mine");
    catalogue.set("b", { rating: 2 });
    await git.merge(theirs);
    const messages = (await git.log()).map((c) => c.message);
    expect(messages).toContain(`Merge ${theirs.slice(0, 7)}`);
    expect(messages).toContain(`Before merging ${theirs.slice(0, 7)}`);
    expect(messages.some((m) => m.includes(theirs))).toBe(false);
  });
});

describe("an extension changing several photos", () => {
  const write = (catalogue: Catalogue, photoId: string) => ({
    photoId,
    source: "batch-tools",
    before: catalogue.edits.get(photoId),
    beforeStamp: catalogue.editStamps.get(photoId),
  });

  it("gets one snapshot of the catalogue as it was before its first write, whether or not it asks", async () => {
    const catalogue = new Catalogue(["a", "b", "c"]);
    const { git } = service(catalogue);
    await git.init();
    catalogue.set("c", { rating: 3 });
    await git.noteEditWrites([write(catalogue, "a")], "Batch Tools");
    catalogue.edit("a", { exposure: 1 });
    await git.noteEditWrites([write(catalogue, "b")], "Batch Tools");
    catalogue.edit("b", { exposure: 1 });
    await git.noteEditWrites([write(catalogue, "c")], "Batch Tools");
    catalogue.edit("c", { exposure: 1 });
    const log = await git.log();
    expect(log.map((c) => c.message)).toEqual(["Before Batch Tools changed several photos", "Start of history"]);
    expect(log[0].auto).toBe("before-batch");
    expect((await git.readPhoto("HEAD", "a"))!.edit).toBeNull();
    expect((await git.readPhoto("HEAD", "b"))!.edit).toBeNull();
    expect((await git.readPhoto("HEAD", "c"))!.rating).toBe(3);
    expect((await git.status()).changedPhotos).toBe(3);
  });

  it("takes none for one photo, and one at once for several in one call", async () => {
    const catalogue = new Catalogue(["a", "b"]);
    const { git } = service(catalogue);
    await git.init();
    catalogue.set("a", { rating: 1 });
    await git.noteEditWrites([write(catalogue, "a")], "Batch Tools");
    catalogue.edit("a", { exposure: 1 });
    expect(await git.log()).toHaveLength(1);
    await git.noteEditWrites([write(catalogue, "a"), write(catalogue, "b")], "Other Tool");
    expect((await git.log())[0].message).toBe("Before Other Tool changed several photos");
  });
});

describe("editing by hand, one photo after another", () => {
  it("is no batch, though the panels are extensions", async () => {
    const catalogue = new Catalogue(["a", "b"]);
    let active = "a";
    const { git } = service(catalogue, { activePhotoId: () => active });
    await git.init();
    const write = (photoId: string) => ({ photoId, source: "safelight.basic", before: catalogue.edits.get(photoId), beforeStamp: catalogue.editStamps.get(photoId) });
    await git.noteEditWrites([write("a")], "Basic");
    catalogue.edit("a", { exposure: 1 });
    active = "b";
    await git.noteEditWrites([write("b")], "Basic");
    catalogue.edit("b", { exposure: 1 });
    expect(await git.log()).toHaveLength(1);
  });
});

describe("a change made and taken back", () => {
  it("counts as no change, in every window, and commits nothing", async () => {
    const catalogue = new Catalogue(["a"]);
    const { git } = service(catalogue);
    await git.init();
    catalogue.set("a", { rating: 4 });
    await git.commit();
    catalogue.set("a", { rating: 5 });
    expect((await git.status()).changedPhotos).toBe(1);
    // Ctrl+Z: the value comes back, with a new change time.
    catalogue.set("a", { rating: 4 });
    expect((await git.status()).changedPhotos).toBe(0);
    expect(await git.commit()).toBeNull();
    const popout = service(catalogue, { isMainWindow: () => false }).git;
    expect((await popout.status()).changedPhotos).toBe(0);
  });
});

describe("data that stays on this computer", () => {
  const FACES = "people.faces";
  const file = (id: string) => `${id}.${FACES}.bin`;
  const disk = async (root = dir) => (await fsp.readdir(path.join(root, "blobs")).catch(() => [] as string[])).sort();
  const held = async (native: NativeGitBridge, ref = "HEAD") => {
    const { ok } = (await native.tree(dir, ref)) as { ok: { files: Record<string, string> } };
    return Object.keys(ok.files).filter((p) => p.startsWith("blobs/")).map((p) => p.split("/").at(-1));
  };

  /** A history whose first version holds faces, as versions before 3.4.0 made it. */
  async function withFaces() {
    const catalogue = new Catalogue(["a", "b"]);
    await catalogue.putPhotoBlobFile(file("a"), new Uint8Array([1, 2]));
    await catalogue.putPhotoBlobFile("a.com.x.warp.bin", new Uint8Array([7]));
    const made = service(catalogue);
    const first = await made.git.init();
    return { catalogue, first, ...made };
  }

  it("leaves the next version, wherever its files lie, and counts as nothing once it has", async () => {
    const { catalogue, git, native, first } = await withFaces();
    expect(await held(native)).toEqual([`${FACES}.bin`, "com.x.warp.bin"].sort());
    catalogue.localKeys.add(FACES);
    expect((await git.status()).changedOther).toEqual(["blobs"]);
    await git.commit("Next");
    expect(await held(native)).toEqual(["com.x.warp.bin"]);
    expect(await held(native, first.oid)).toHaveLength(2);
    // Still in blobs/, not moved yet, and changed there by an older version of the extension.
    await catalogue.putPhotoBlobFile(file("b"), new Uint8Array([3]));
    expect(await git.status()).toMatchObject({ changedOther: [], leftOut: [] });
    expect(await git.commit()).toBeNull();
  });

  it("takes in nothing while it can't tell what stays here", async () => {
    const { catalogue, git } = await withFaces();
    catalogue.set("a", { rating: 2 });
    catalogue.localPhotoDataKeys = async () => Promise.reject(new Error("the folder can't be read"));
    await expect(git.commit("Next")).rejects.toThrow("can't be read");
    expect(await git.log()).toHaveLength(1);
  });

  it("is neither brought back nor removed by a checkout of an older version or a branch switch", async () => {
    const { catalogue, git, native, first } = await withFaces();
    await git.createBranch("old");
    catalogue.localKeys.add(FACES);
    await fsp.rm(path.join(dir, "blobs", file("a")));
    await catalogue.putPhotoBlobFile("a.com.x.warp.bin", new Uint8Array([8]));
    await git.commit("Next");
    await git.checkout({ ref: first.oid });
    expect(await disk()).toEqual(["a.com.x.warp.bin"]);
    expect([...(await fsp.readFile(path.join(dir, "blobs", "a.com.x.warp.bin")))]).toEqual([7]);

    // One not moved over yet stays where it is.
    await catalogue.putPhotoBlobFile(file("b"), new Uint8Array([3]));
    await git.checkout({ ref: first.oid });
    await git.switchBranch("old");
    expect(await disk()).toEqual(["a.com.x.warp.bin", file("b")]);
    catalogue.set("a", { rating: 1 });
    await git.commit("On the old branch");
    expect(await held(native)).toEqual(["com.x.warp.bin"]);
  });

  it("never comes in from another computer's versions, by merge or fast-forward", async () => {
    const { catalogue, git, native } = await withFaces();
    catalogue.localKeys.add(FACES);
    await fsp.rm(path.join(dir, "blobs", file("a")));
    await git.commit("Mine");
    // The other computer still saves its faces.
    const elsewhere = await fsp.mkdtemp(path.join(os.tmpdir(), "sl-git-service-b-"));
    await fsp.writeFile(path.join(elsewhere, "catalog.json"), "{}");
    const theirs = new Catalogue(["a", "b"], elsewhere);
    const other = service(theirs).git;
    await other.init();
    await other.unpack(await git.pack({ ref: "main" }), { as: "me/main" });
    await other.createBranch("shared", "refs/remotes/me/main");
    await other.switchBranch("shared");
    await theirs.putPhotoBlobFile(file("b"), new Uint8Array([9]));
    await theirs.putPhotoBlobFile("b.com.x.warp.bin", new Uint8Array([4]));
    await other.commit("Theirs");
    await git.unpack(await other.pack({ ref: "shared" }), { as: "ben/shared" });

    expect(await git.merge("refs/remotes/ben/shared")).toMatchObject({ kind: "fast-forward", leftOut: [] });
    expect(await disk()).toEqual(["a.com.x.warp.bin", "b.com.x.warp.bin"]);

    await theirs.putPhotoBlobFile(file("b"), new Uint8Array([10]));
    theirs.set("b", { rating: 3 });
    await other.commit("Theirs again");
    await git.unpack(await other.pack({ ref: "shared" }), { as: "ben/shared" });
    catalogue.set("a", { rating: 5 });
    await git.commit("Mine again");
    expect(await git.merge("refs/remotes/ben/shared")).toMatchObject({ kind: "merged", conflicts: [], leftOut: [] });
    expect(await disk()).toEqual(["a.com.x.warp.bin", "b.com.x.warp.bin"]);
    expect(await held(native)).toEqual(["com.x.warp.bin", "com.x.warp.bin"]);
    await fsp.rm(elsewhere, { recursive: true, force: true });
  });

  it("is taken out of saved versions on request, and only it", async () => {
    const { catalogue, git, native, first } = await withFaces();
    await expect(git.takeOutOfHistory(FACES)).rejects.toMatchObject({ code: "bad-path" });
    await expect(git.versionsHolding("com.x.warp")).rejects.toMatchObject({ code: "bad-path" });
    catalogue.localKeys.add(FACES);
    catalogue.set("a", { rating: 4 });
    await git.commit("Rated");
    expect(await git.versionsHolding(FACES)).toBe(1);
    expect(await git.takeOutOfHistory(FACES)).toBe(1);
    expect(await git.versionsHolding(FACES)).toBe(0);
    const log = await git.log();
    expect(log.map((c) => c.message)).toEqual(["Rated", "Start of history"]);
    expect(log[1].oid).not.toBe(first.oid);
    expect(await held(native, log[1].oid)).toEqual(["com.x.warp.bin"]);
    expect(await git.status()).toMatchObject({ changedPhotos: 0, changedOther: [] });
    expect(await git.readPhoto(log[1].oid, "a")).toMatchObject({ rating: 0 });
    // The history carries on.
    await git.checkout({ ref: log[1].oid });
    expect(catalogue.records.get("a")).toMatchObject({ rating: 0 });
  });

  it("is changed by no window but the main one, nor in a read-only project", async () => {
    const { catalogue } = await withFaces();
    catalogue.localKeys.add(FACES);
    await expect(service(catalogue, { isMainWindow: () => false }).git.takeOutOfHistory(FACES)).rejects.toMatchObject({ code: "main-window-only" });
    catalogue.readOnly = "read-only-folder";
    await expect(service(catalogue).git.takeOutOfHistory(FACES)).rejects.toMatchObject({ code: "read-only-folder" });
  });
});
