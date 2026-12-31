// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A project folder kept on this computer: its working folder moves into this
// computer's data, copied from the folder's own .safelight, which is only read.

import { describe, expect, it } from "vitest";
import { keepHere, keptWorkingDir, type KeptBridge } from "./kept-here";
import { KEPT_MARK } from "./kept-match";

const ROOT = "/nas/shoot";
const SHARED = `${ROOT}/.safelight`;

/** A bridge over an in-memory file map, keyed as the desktop bridge keys separate
 *  catalogues: `<base>/shoot-abc[-n]/.safelight`, a probe answering only for one
 *  that holds catalog.json. Records every write in order. */
function memoryBridge(files: Record<string, string> = {}, pointers: Record<string, string> = {}) {
  const held = new Map<string, Uint8Array>();
  for (const [path, text] of Object.entries(files)) held.set(path, new TextEncoder().encode(text));
  const pointer = new Map(Object.entries(pointers));
  const written: string[] = [];
  const dirOf = (base: string | null, variant = 1) =>
    `${base ?? "/data"}/shoot-abc${variant > 1 ? `-${variant}` : ""}/.safelight`;
  const bridge: KeptBridge = {
    read: async (path: string) => {
      const data = held.get(path);
      if (!data) throw new Error(`ENOENT: no such file, open '${path}'`);
      return { data, mtimeMs: 1, size: data.length };
    },
    write: async (path: string, data: Uint8Array) => {
      written.push(path);
      held.set(path, data);
    },
    list: async (dir: string) => {
      const kids = new Map<string, "file" | "directory">();
      for (const path of held.keys()) {
        if (!path.startsWith(`${dir}/`)) continue;
        const [name, ...deeper] = path.slice(dir.length + 1).split("/");
        kids.set(name, deeper.length > 0 ? "directory" : "file");
      }
      return [...kids].map(([name, kind]) => ({ name, kind }));
    },
    exists: async (path: string) => held.has(path),
    remove: async (path: string) => {
      for (const key of [...held.keys()]) if (key === path || key.startsWith(`${path}/`)) held.delete(key);
    },
    externalCatalogDir: async (_root: string, base?: string | null, create?: boolean, variant?: number) => {
      const dir = dirOf(base ?? null, variant);
      if (create === false) return held.has(`${dir}/catalog.json`) ? dir : null;
      return dir;
    },
    externalCatalogVariants: async (_root: string, base?: string | null) => {
      const found: number[] = [];
      for (let variant = 1; variant < 10; variant++)
        if (held.has(`${dirOf(base ?? null, variant)}/catalog.json`)) found.push(variant);
      return found;
    },
    getSpilloverPointer: async (root: string) => pointer.get(root) ?? null,
    clearSpilloverPointer: async (root: string) => void pointer.delete(root),
  };
  return {
    fs: bridge,
    text: (path: string) => {
      const data = held.get(path);
      return data ? new TextDecoder().decode(data) : null;
    },
    paths: () => [...held.keys()],
    written,
    pointer,
    dirOf,
  };
}

const sharedProject = {
  [`${SHARED}/catalog.json`]: '{"id":"cat-1"}',
  [`${SHARED}/catalog.bak.json`]: '{"id":"cat-1","old":true}',
  [`${SHARED}/edits/ab/x-1.json`]: '{"photoId":"x-1"}',
  [`${SHARED}/blobs/ab/x-1.mask.bin`]: "mask",
  [`${SHARED}/previews/x-1.jpg`]: "jpeg",
  [`${SHARED}/raw/x-1.bin`]: "decoded",
  [`${SHARED}/writer.lock`]: '{"app":"safelight"}',
  [`${SHARED}/git/HEAD`]: "ref: refs/heads/main\n",
  [`${SHARED}/git/refs/heads/main`]: "abc\n",
  [`${SHARED}/git/objects/ab/cdef`]: "object",
  [`${SHARED}/git/index.lock`]: "",
  [`${SHARED}/git/safelight/open`]: "123",
};

describe("keepHere from the folder's own catalogue", () => {
  it("copies the working folder into this computer's data and marks it", async () => {
    const b = memoryBridge(sharedProject);

    const dir = await keepHere(b.fs, ROOT, null, null);

    expect(dir).toBe("/data/shoot-abc/.safelight");
    expect(b.text(`${dir}/catalog.json`)).toBe('{"id":"cat-1"}');
    expect(b.text(`${dir}/edits/ab/x-1.json`)).toBe('{"photoId":"x-1"}');
    expect(b.text(`${dir}/blobs/ab/x-1.mask.bin`)).toBe("mask");
    expect(b.text(`${dir}/previews/x-1.jpg`)).toBe("jpeg");
    expect(b.text(`${dir}/git/HEAD`)).toBe("ref: refs/heads/main\n");
    expect(b.text(`${dir}/git/objects/ab/cdef`)).toBe("object");
    expect(b.text(`${dir}/${KEPT_MARK}`)).toBe(ROOT);
  });

  it("leaves out the RAW cache, the writer lock, lock files and the history's open marker", async () => {
    const b = memoryBridge(sharedProject);

    const dir = await keepHere(b.fs, ROOT, null, null);

    expect(b.text(`${dir}/raw/x-1.bin`)).toBeNull();
    expect(b.text(`${dir}/writer.lock`)).toBeNull();
    expect(b.text(`${dir}/git/index.lock`)).toBeNull();
    expect(b.text(`${dir}/git/safelight/open`)).toBeNull();
  });

  it("copies history objects first, then catalog.json, then the mark", async () => {
    const b = memoryBridge(sharedProject);

    const dir = await keepHere(b.fs, ROOT, null, null);

    const order = b.written.filter((path) => path.startsWith(dir) && !/at-split|kept-folder/.test(path));
    expect(order[0]).toBe(`${dir}/git/objects/ab/cdef`);
    expect(order.at(-2)).toBe(`${dir}/catalog.json`);
    expect(order.at(-1)).toBe(`${dir}/${KEPT_MARK}`);
  });

  it("never writes or removes anything in the project folder", async () => {
    const b = memoryBridge(sharedProject);
    const before = Object.entries(sharedProject);

    await keepHere(b.fs, ROOT, null, null);

    expect(b.written.filter((path) => path.startsWith(`${ROOT}/`))).toEqual([]);
    for (const [path, text] of before) expect(b.text(path)).toBe(text);
  });

  it("makes a new catalogue after one a read-only spell left, never over it", async () => {
    const b = memoryBridge({
      ...sharedProject,
      "/data/shoot-abc/.safelight/catalog.json": '{"id":"spill"}',
      "/data/shoot-abc/.safelight/.seeded": ROOT,
    });

    const dir = await keepHere(b.fs, ROOT, null, null);

    expect(dir).toBe("/data/shoot-abc-2/.safelight");
    expect(b.text("/data/shoot-abc/.safelight/catalog.json")).toBe('{"id":"spill"}');
  });

  it("keeps it under the separate catalogue location when one is set", async () => {
    const b = memoryBridge(sharedProject);

    const dir = await keepHere(b.fs, ROOT, "/ssd", null);

    expect(dir).toBe("/ssd/shoot-abc/.safelight");
    expect(await keptWorkingDir(b.fs, ROOT, "/ssd")).toBe(dir);
  });
});

describe("keepHere from a separate catalogue", () => {
  it("marks the one open and fills in what it lacks from the folder's", async () => {
    const spill = "/data/shoot-abc/.safelight";
    const b = memoryBridge({
      ...sharedProject,
      [`${spill}/catalog.json`]: '{"id":"cat-1","newer":true}',
      [`${spill}/edits/ab/x-1.json`]: '{"photoId":"x-1","newer":true}',
    });

    const dir = await keepHere(b.fs, ROOT, null, spill);

    expect(dir).toBe(spill);
    expect(b.text(`${spill}/catalog.json`)).toBe('{"id":"cat-1","newer":true}');
    expect(b.text(`${spill}/edits/ab/x-1.json`)).toBe('{"photoId":"x-1","newer":true}');
    expect(b.text(`${spill}/blobs/ab/x-1.mask.bin`)).toBe("mask");
    expect(b.text(`${spill}/${KEPT_MARK}`)).toBe(ROOT);
  });

  it("drops a read-only spell's seeded mark and pointer so it is never folded back", async () => {
    const spill = "/data/shoot-abc/.safelight";
    const b = memoryBridge(
      { [`${spill}/catalog.json`]: "{}", [`${spill}/.seeded`]: ROOT },
      { [ROOT]: spill },
    );

    await keepHere(b.fs, ROOT, null, spill);

    expect(b.text(`${spill}/.seeded`)).toBeNull();
    expect(b.pointer.has(ROOT)).toBe(false);
  });

  it("leaves another catalogue's pointer alone", async () => {
    const spill = "/data/shoot-abc/.safelight";
    const b = memoryBridge({ [`${spill}/catalog.json`]: "{}" }, { [ROOT]: "/data/shoot-abc-2/.safelight" });

    await keepHere(b.fs, ROOT, null, spill);

    expect(b.pointer.get(ROOT)).toBe("/data/shoot-abc-2/.safelight");
  });
});

describe("keptWorkingDir", () => {
  it("is null for a folder this computer doesn't keep", async () => {
    const b = memoryBridge({ ...sharedProject, "/data/shoot-abc/.safelight/catalog.json": "{}" });
    expect(await keptWorkingDir(b.fs, ROOT, null)).toBeNull();
  });

  it("finds the marked catalogue among the folder's separate ones", async () => {
    const b = memoryBridge({
      "/data/shoot-abc/.safelight/catalog.json": "{}",
      "/data/shoot-abc-2/.safelight/catalog.json": "{}",
      [`/data/shoot-abc-2/.safelight/${KEPT_MARK}`]: ROOT,
    });
    expect(await keptWorkingDir(b.fs, ROOT, null)).toBe("/data/shoot-abc-2/.safelight");
  });

  it("finds it in the app's data after the separate catalogue location changed", async () => {
    const b = memoryBridge({
      "/data/shoot-abc/.safelight/catalog.json": "{}",
      [`/data/shoot-abc/.safelight/${KEPT_MARK}`]: ROOT,
    });
    expect(await keptWorkingDir(b.fs, ROOT, "/ssd")).toBe("/data/shoot-abc/.safelight");
  });

  it("is null without a bridge that keeps separate catalogues", async () => {
    const b = memoryBridge(sharedProject);
    const { externalCatalogDir: _omit, ...older } = b.fs;
    expect(await keptWorkingDir(older, ROOT, null)).toBeNull();
  });
});
