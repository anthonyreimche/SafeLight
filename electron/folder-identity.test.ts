// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A folder is told by its drive's own id and its file id there: the same after a
// rename or under another mount, another for a copy. Finding it looks at each place
// a drive can be, one at a time, and leaves one that stalls alone for a while.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFolderFinder, mountIn } from "./folder-identity.cjs";
import { createFsBridge } from "./fs-bridge.cjs";

let root: string;
beforeEach(() => void (root = fs.mkdtempSync(path.join(os.tmpdir(), "safelight-identity-"))));
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe("identify", () => {
  const { identify } = createFolderFinder();

  it("is the same for a folder that was moved, and another for a copy of it", async () => {
    const [first, moved, copy] = ["first", "moved", "copy"].map((name) => path.join(root, name));
    fs.mkdirSync(first);
    const before = (await identify(first))!;
    fs.renameSync(first, moved);
    fs.mkdirSync(copy);

    const after = (await identify(moved))!;
    const other = (await identify(copy))!;

    expect([after.volume, after.file]).toEqual([before.volume, before.file]);
    expect(after.path.endsWith("/moved")).toBe(true);
    expect(other.file).not.toBe(before.file);
  });

  it("is null for a folder that isn't there, and for a file", async () => {
    fs.writeFileSync(path.join(root, "a.txt"), "");
    expect(await identify(path.join(root, "gone"))).toBeNull();
    expect(await identify(path.join(root, "a.txt"))).toBeNull();
  });

  it.runIf(process.platform === "win32")("knows the drive on Windows", async () => {
    expect((await identify(root))?.volume).toMatch(/^[0-9a-f]+$/);
  });
});

describe("find", () => {
  const wanted = { volume: "v1", file: "7", path: "Photos/Shoot" };
  const at = (...parts: string[]) => path.win32.join(...parts);
  const finder = (found: Record<string, { volume: string; file: string } | "hang">, clock = { now: 0 }) => {
    const looked: string[] = [];
    const { find } = createFolderFinder({
      platform: "win32",
      now: () => clock.now,
      timeoutMs: 5,
      mounts: async () => ["D:\\", "E:\\", "F:\\"],
      identify: async (dir: string) => {
        looked.push(dir);
        const hit = found[dir];
        if (hit === "hang") return new Promise<never>(() => {});
        return hit ? { ...hit, path: "Photos/Shoot" } : null;
      },
    });
    return { find, looked };
  };

  it("gives the letter the drive has now", async () => {
    const { find } = finder({ [at("F:\\", "Photos", "Shoot")]: { volume: "v1", file: "7" } });
    expect(await find(wanted)).toBe("F:\\Photos\\Shoot");
  });

  it("passes over a copy on another drive, and another folder on the same one", async () => {
    const { find } = finder({
      [at("D:\\", "Photos", "Shoot")]: { volume: "v2", file: "7" },
      [at("E:\\", "Photos", "Shoot")]: { volume: "v1", file: "8" },
    });
    expect(await find(wanted)).toBeNull();
  });

  it("looks for nothing without a drive id", async () => {
    const { find, looked } = finder({});
    expect(await find({ ...wanted, volume: null })).toBeNull();
    expect(looked).toEqual([]);
  });

  it("leaves a drive that stalls alone for a minute", async () => {
    const clock = { now: 0 };
    const { find, looked } = finder(
      { [at("D:\\", "Photos", "Shoot")]: "hang", [at("E:\\", "Photos", "Shoot")]: { volume: "v1", file: "7" } },
      clock,
    );
    expect(await find(wanted)).toBe("E:\\Photos\\Shoot");
    await find(wanted);
    expect(looked.filter((dir) => dir.startsWith("D:"))).toHaveLength(1);
    clock.now = 61_000;
    await find(wanted);
    expect(looked.filter((dir) => dir.startsWith("D:"))).toHaveLength(2);
  });
});

describe("mountIn", () => {
  const info = [
    "22 1 259:2 / / rw,relatime shared:1 - ext4 /dev/nvme0n1p2 rw",
    "91 22 8:17 / /media/me/My\\040Drive rw shared:50 - exfat /dev/sdb1 rw",
  ].join("\n");

  it("finds the mount a folder is on, with a space in its name", () => {
    expect(mountIn(info, "/media/me/My Drive/Shoot")).toEqual({ point: "/media/me/My Drive", source: "/dev/sdb1" });
    expect(mountIn(info, "/media/me/My Drives")).toEqual({ point: "/", source: "/dev/nvme0n1p2" });
  });
});

describe("keptCatalogs", () => {
  const writer = { write: async (file: string, data: Uint8Array) => fs.writeFileSync(file, data) };
  const catalog = (name: string, files: Record<string, string>) => {
    const dir = path.join(root, "external-catalogs", name, ".safelight");
    fs.mkdirSync(dir, { recursive: true });
    for (const [file, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, file), text);
    return dir;
  };

  it("lists the marked catalogues with what each recorded, and no other", async () => {
    const dir = catalog("shoot-0123abcd", { "catalog.json": "{}", ".kept-here": "D:\\Shoot", ".kept-folder.json": '{"seenAt":5}' });
    catalog("bare-0123abcd-2", { "catalog.json": "{}", ".kept-here": "D:\\Bare", ".kept-folder.json": "{ cut" });
    catalog("back-0123abcd", { "catalog.json": "{}", ".kept-here": "D:\\Back", ".moved-back": "" });
    catalog("spill-0123abcd", { "catalog.json": "{}" });
    catalog("unfinished-0123abcd", { ".kept-here": "D:\\Unfinished" });
    catalog("someone elses", { "catalog.json": "{}", ".kept-here": "D:\\Else" });

    const listed = await createFsBridge({ userData: root, writer }).keptCatalogs(null);

    expect(listed.map((entry) => entry.path).sort()).toEqual(["D:\\Bare", "D:\\Shoot"]);
    expect(listed.find((entry) => entry.path === "D:\\Shoot")).toMatchObject({ dir, folder: { seenAt: 5 }, markedAt: expect.any(Number) });
    expect(listed.find((entry) => entry.path === "D:\\Bare")?.folder).toBeNull();
  });

  it("lists those moved back to their folder when asked, with when", async () => {
    catalog("shoot-0123abcd", { "catalog.json": "{}", ".kept-here": "D:\\Shoot" });
    const dir = catalog("back-0123abcd", { "catalog.json": "{}", ".moved-back": "D:\\Back", ".kept-folder.json": '{"seenAt":5}' });
    const listed = await createFsBridge({ userData: root, writer }).keptCatalogs(null, true);
    expect(listed).toEqual([{ dir, path: "D:\\Back", folder: { seenAt: 5 }, markedAt: expect.any(Number) }]);
  });

  it("is empty before any was made", async () => {
    expect(await createFsBridge({ userData: root, writer }).keptCatalogs(null)).toEqual([]);
  });
});
