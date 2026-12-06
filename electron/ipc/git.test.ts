// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The git channels: every one privileged, the preload's list of them complete,
// and a window reaching only a history it opened in a folder with a catalogue.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fsp from "node:fs/promises";
import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { gitChannels } from "./git.cjs";

let dir: string;

beforeEach(async () => {
  dir = await fsp.mkdtemp(path.join(os.tmpdir(), "sl-ipc-git-"));
});

afterEach(async () => {
  await fsp.rm(dir, { recursive: true, force: true });
});

function channels() {
  const list = gitChannels({
    BrowserWindow: { fromWebContents: () => null, getAllWindows: () => [] } as never,
    dialog: { showMessageBox: async () => ({ response: 1 }) } as never,
    net: { fetch: async () => new Response("") } as never,
    safeStorage: { isEncryptionAvailable: () => false } as never,
    userData: () => dir,
    fileWriter: { write: async () => {} },
    listPlugins: async () => [],
    devFolderFile: () => path.join(dir, "dev.json"),
  });
  return new Map(list.map((c: { channel: string; privileged: boolean; handler: (...a: unknown[]) => unknown }) => [c.channel, c]));
}

const sender = (id: number) => ({ sender: { id, once: () => {}, isDestroyed: () => false, send: () => {} } });

describe("git channels", () => {
  it("are all privileged, and the preload lists every one", () => {
    const all = [...channels().values()];
    expect(all.every((c) => c.privileged)).toBe(true);
    const preload = readFileSync(path.join(__dirname, "..", "preload.cjs"), "utf8");
    const listed = [...preload.matchAll(/"git:(\w+)"/g)].map((m) => m[1]);
    for (const c of all) expect(listed).toContain(c.channel.replace(/^git:/, ""));
  });

  it("open only a working dir that holds a catalogue", async () => {
    const open = channels().get("git:open")!;
    expect(await open.handler(sender(1), dir, { create: true })).toMatchObject({ error: { code: "no-project" } });
    await fsp.writeFile(path.join(dir, "catalog.json"), "{}");
    expect(await open.handler(sender(1), dir, { create: true })).toMatchObject({ ok: { initialized: true, branch: "main" } });
  });

  it("answer a window only for histories it opened", async () => {
    const c = channels();
    await fsp.writeFile(path.join(dir, "catalog.json"), "{}");
    await c.get("git:open")!.handler(sender(1), dir, { create: true });
    expect(await c.get("git:info")!.handler(sender(1), dir)).toMatchObject({ ok: { initialized: true } });
    expect(await c.get("git:info")!.handler(sender(2), dir)).toMatchObject({ error: { code: "not-open" } });
    await c.get("git:close")!.handler(sender(1), dir);
  });
});

describe("leaving a history cleanly", () => {
  function withEvents(id: number) {
    const listeners: Record<string, (() => void)[]> = {};
    return {
      sender: {
        id,
        once: (name: string, cb: () => void) => void (listeners[name] ??= []).push(cb),
        isDestroyed: () => false,
        send: () => {},
      },
      destroy: () => (listeners.destroyed ?? []).forEach((cb) => cb()),
      count: (name: string) => (listeners[name] ?? []).length,
    };
  }

  function build() {
    let stop: (() => void) | null = null;
    const list = gitChannels({
      BrowserWindow: { fromWebContents: () => null, getAllWindows: () => [] } as never,
      dialog: { showMessageBox: async () => ({ response: 1 }) } as never,
      net: { fetch: async () => new Response("") } as never,
      safeStorage: { isEncryptionAvailable: () => false } as never,
      userData: () => dir,
      fileWriter: { write: async () => {} },
      listPlugins: async () => [],
      devFolderFile: () => path.join(dir, "dev.json"),
      onShutdown: (s: () => void) => void (stop = s),
    });
    return { channels: new Map(list.map((c: { channel: string; handler: (...a: unknown[]) => unknown }) => [c.channel, c])), stop: () => stop?.() };
  }

  const marker = () => path.join(dir, "git", "safelight", "open");

  it("removes the open marker when the last window holding it goes, following each window once", async () => {
    await fsp.writeFile(path.join(dir, "catalog.json"), "{}");
    const { channels: c } = build();
    const win = withEvents(7);
    await c.get("git:open")!.handler(win, dir, { create: true });
    await c.get("git:open")!.handler(win, dir, {});
    expect(win.count("destroyed")).toBe(1);
    const other = withEvents(8);
    await c.get("git:open")!.handler(other, dir, {});
    win.destroy();
    expect((await fsp.stat(marker())).isFile()).toBe(true);
    other.destroy();
    await expect(fsp.stat(marker())).rejects.toThrow();
  });

  it("removes it at quit, synchronously, with every window already gone", async () => {
    await fsp.writeFile(path.join(dir, "catalog.json"), "{}");
    const { channels: c, stop } = build();
    await c.get("git:open")!.handler(withEvents(9), dir, { create: true });
    stop();
    await expect(fsp.stat(marker())).rejects.toThrow();
  });

  it("leaves no marker for a history only read", async () => {
    await fsp.writeFile(path.join(dir, "catalog.json"), "{}");
    const { channels: c } = build();
    await c.get("git:open")!.handler(withEvents(10), dir, { create: true });
    await c.get("git:close")!.handler(withEvents(10), dir);
    await c.get("git:open")!.handler(withEvents(11), dir, { readOnly: true });
    await expect(fsp.stat(marker())).rejects.toThrow();
  });
});
