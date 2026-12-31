// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NativeFsBridge } from "@/extensions/types";
import { MemoryFs, fsaDirectoryHandle } from "./memory-fs.test-support";

const h = vi.hoisted(() => ({ fs: null as NativeFsBridge | null }));

vi.mock("@/native/privileged", () => ({ privilegedFs: () => h.fs }));

import { folderHolds, readBlob, readBlobIfThere, readJSON, readJSONFile } from "./fs";
import { fileInfo, nativeDirectoryHandle } from "./native-fs";

const ROOT = "/home/u/photos";

/** Both builds over one tree: the desktop's path-backed handle and the
 *  browser's File System Access one. */
const BUILDS = [
  { label: "desktop", native: true },
  { label: "browser", native: false },
] as const;

function folder(fs: MemoryFs, native: boolean): FileSystemDirectoryHandle {
  h.fs = native ? fs : null;
  return native ? nativeDirectoryHandle(ROOT) : fsaDirectoryHandle(fs, ROOT);
}

beforeEach(() => {
  h.fs = null;
});

describe.each(BUILDS)("folderHolds ($label)", ({ native }) => {
  it("finds a file and a folder the folder holds", async () => {
    const fs = new MemoryFs(ROOT).put(`${ROOT}/a.jpg`, "a").mkdirp(`${ROOT}/2024`);
    const dir = folder(fs, native);

    await expect(folderHolds(dir, "a.jpg")).resolves.toBe(true);
    await expect(folderHolds(dir, "2024")).resolves.toBe(true);
  });

  it("answers false for a name that isn't there, and makes nothing", async () => {
    const fs = new MemoryFs(ROOT);
    const dir = folder(fs, native);

    await expect(folderHolds(dir, "missing.jpg")).resolves.toBe(false);
    expect(fs.has(`${ROOT}/missing.jpg`)).toBe(false);
  });

  it("with caseInsensitive, finds a name written in another case or Unicode form", async () => {
    const fs = new MemoryFs(ROOT).put(`${ROOT}/IMG_0001.JPG`, "a").put(`${ROOT}/Café.jpg`, "b");
    const dir = folder(fs, native);

    await expect(folderHolds(dir, "img_0001.jpg", { caseInsensitive: true })).resolves.toBe(true);
    await expect(folderHolds(dir, "CAFÉ.JPG", { caseInsensitive: true })).resolves.toBe(true);
    await expect(folderHolds(dir, "img_0002.jpg", { caseInsensitive: true })).resolves.toBe(false);
  });

  it("refuses a name that isn't one plain entry name", async () => {
    const dir = folder(new MemoryFs(ROOT), native);

    await expect(folderHolds(dir, "../secret")).rejects.toBeInstanceOf(TypeError);
    await expect(folderHolds(dir, "a/b.jpg", { caseInsensitive: true })).rejects.toBeInstanceOf(TypeError);
    await expect(folderHolds(dir, "..", { caseInsensitive: true })).rejects.toBeInstanceOf(TypeError);
  });
});

describe("reads through a desktop folder", () => {
  it("read a file in one trip over the bridge, without asking whether it is there first", async () => {
    const fs = new MemoryFs(ROOT).put(`${ROOT}/a.json`, '{"a":1}');
    const dir = folder(fs, true);
    const exists = vi.spyOn(fs, "exists");

    await expect(readJSON(dir, "a.json")).resolves.toEqual({ a: 1 });
    await expect(readJSONFile(dir, "a.json")).resolves.toMatchObject({ kind: "ok", value: { a: 1 } });
    await expect((await readBlob(dir, "a.json"))?.text()).resolves.toBe('{"a":1}');
    await expect((await readBlobIfThere(dir, "a.json"))?.text()).resolves.toBe('{"a":1}');
    expect(exists).not.toHaveBeenCalled();
  });

  it("still tells a missing file from one that couldn't be read", async () => {
    const fs = new MemoryFs(ROOT);
    const dir = folder(fs, true);

    await expect(readJSON(dir, "gone.json")).resolves.toBeNull();
    await expect(readJSONFile(dir, "gone.json")).resolves.toEqual({ kind: "missing" });
    await expect(readBlob(dir, "gone.json")).resolves.toBeNull();
    await expect(readBlobIfThere(dir, "gone.json")).resolves.toBeNull();
  });
});

describe.each(BUILDS)("fileInfo ($label)", ({ native }) => {
  it("gives a file's size and when it was last written, and null for one that isn't there", async () => {
    const dir = folder(new MemoryFs(ROOT).put(`${ROOT}/a.jpg`, "abc"), native);
    const info = await fileInfo(dir, "a.jpg");
    expect(info).toEqual({ size: 3, modified: expect.any(Number) });
    await expect(fileInfo(dir, "gone.jpg")).resolves.toBeNull();
  });

  it("refuses a name that leaves the folder", async () => {
    const dir = folder(new MemoryFs(ROOT), native);
    await expect(fileInfo(dir, "../secret")).rejects.toBeInstanceOf(TypeError);
  });
});
