// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// preload.cjs, run in a VM with a faked Electron: what the renderer's fs.read
// gets back from the fs:read channel.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";

const PRELOAD = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "preload.cjs"), "utf8");

type Read = (p: string, range?: { start: number; end: number }) => Promise<unknown>;

function privilegedRead(
  answer: () => Promise<unknown>,
  timers: (() => void)[] = [],
): { read: Read; invoke: ReturnType<typeof vi.fn> } {
  const exposed: Record<string, { claimPrivileged(): { fs: { read: Read } } }> = {};
  const invoke = vi.fn(answer);
  vm.runInNewContext(PRELOAD, {
    require: () => ({
      contextBridge: { exposeInMainWorld: (key: string, api: never) => void (exposed[key] = api) },
      ipcRenderer: { invoke, on: vi.fn(), removeListener: vi.fn() },
    }),
    process: { platform: "win32", versions: {}, arch: "x64", getSystemVersion: () => "10" },
    location: new URL("app://bundle/index.html"),
    setTimeout: (run: () => void) => timers.push(run),
    MessageChannel,
  });
  return { read: exposed.safelightNative.claimPrivileged().fs.read, invoke };
}

describe("fs.read in the preload", () => {
  it("passes a read straight through", async () => {
    const file = { data: new Uint8Array([1]), mtimeMs: 2, size: 1 };
    const { read, invoke } = privilegedRead(async () => file);
    await expect(read("/a.jpg", { start: 0, end: 1 })).resolves.toBe(file);
    expect(invoke).toHaveBeenCalledWith("fs:read", "/a.jpg", { start: 0, end: 1 });
  });

  // The page is handed a copy as the promise resolves; the one left here would
  // wait for a collection this world, idle between reads, may not make for minutes.
  it("lets go of a large file's bytes once the page has them, and leaves a small one's", async () => {
    const timers: (() => void)[] = [];
    const large = { data: new Uint8Array(20 * 2 ** 20), mtimeMs: 2 };
    await expect(privilegedRead(async () => large, timers).read("/scan.tif")).resolves.toBe(large);
    expect(large.data.length).toBe(20 * 2 ** 20);
    for (const run of timers.splice(0)) run();
    expect(large.data.length).toBe(0);

    const small = { data: new Uint8Array(8), mtimeMs: 2 };
    await privilegedRead(async () => small, timers).read("/a.jpg");
    expect(timers).toHaveLength(0);
  });

  it("rejects a missing file with the message a thrown ENOENT carried", async () => {
    const message = "ENOENT: no such file or directory, open '/p/catalog.json'";
    const { read } = privilegedRead(async () => ({ notFound: message }));
    await expect(read("/p/catalog.json")).rejects.toThrow(
      new Error(`Error invoking remote method 'fs:read': Error: ${message}`),
    );
  });

  it("passes any other failure on as it came", async () => {
    const failure = new Error("Error invoking remote method 'fs:read': Error: EACCES: permission denied");
    const { read } = privilegedRead(async () => {
      throw failure;
    });
    await expect(read("/locked")).rejects.toBe(failure);
  });
});
