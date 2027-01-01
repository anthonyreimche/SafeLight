// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Where a copy from the Microsoft Store keeps its data: outside AppData, which Windows
// gives a Store app privately and deletes with it. Any other copy keeps Electron's folder.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useStoreDataFolder } from "./store-copy.cjs";

let home: string;
beforeEach(() => void (home = fs.mkdtempSync(path.join(os.tmpdir(), "safelight-store-"))));
afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

function start({ windowsStore, argv = [] }: { windowsStore?: boolean; argv?: string[] }) {
  const set: Record<string, string> = {};
  const app = {
    getPath: () => home,
    // Electron refuses a folder that isn't there.
    setPath: (name: string, dir: string) => {
      if (!fs.existsSync(dir)) throw new Error(`no such folder: ${dir}`);
      set[name] = dir;
    },
  };
  useStoreDataFolder(app, { windowsStore, argv: ["Safelight.exe", ...argv] });
  return set;
}

describe("a copy from the Microsoft Store", () => {
  it("keeps everything in the user's own folder, so removing the app leaves it", () => {
    const dir = path.join(home, ".safelight-app");
    expect(start({ windowsStore: true })).toEqual({ userData: dir, sessionData: dir });
    expect(start({ windowsStore: true })).toEqual({ userData: dir, sessionData: dir });
  });

  it("uses the profile it was started with", () => {
    expect(start({ windowsStore: true, argv: ["--user-data-dir=C:\\other"] })).toEqual({});
  });
});

it("leaves every other copy's data where it is", () => {
  expect(start({})).toEqual({});
  expect(fs.readdirSync(home)).toEqual([]);
});
