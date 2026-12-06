// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The writer locks each window holds, released by main when the window goes
// without releasing them itself (lock-registry.cjs), against temp folders.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { acquireLock } from "./file-lock.cjs";
import { createLockRegistry } from "./lock-registry.cjs";

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "safelight-registry-"));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

async function take(name: string): Promise<{ file: string; token: string }> {
  const file = path.join(dir, name);
  const got = await acquireLock(file, "safelight");
  if (!got.ok) throw new Error("lock not taken");
  return { file, token: got.token };
}

describe("createLockRegistry", () => {
  it("releaseAllSync removes every tracked lock", async () => {
    const registry = createLockRegistry();
    const a = await take("a.lock");
    const b = await take("b.lock");
    registry.track(1, a.file, a.token);
    registry.track(2, b.file, b.token);
    registry.releaseAllSync();
    expect(fs.existsSync(a.file)).toBe(false);
    expect(fs.existsSync(b.file)).toBe(false);
  });

  it("leaves a lock another holder has taken over", async () => {
    const registry = createLockRegistry();
    const a = await take("a.lock");
    registry.track(1, a.file, a.token);
    fs.writeFileSync(a.file, JSON.stringify({ app: "slu", pid: 1, host: "x", token: "theirs" }));
    registry.releaseAllSync();
    expect(fs.existsSync(a.file)).toBe(true);
  });

  it("has nothing to release once the window released its own", async () => {
    const registry = createLockRegistry();
    const a = await take("a.lock");
    registry.track(1, a.file, a.token);
    registry.untrack(1, a.file, a.token);
    fs.rmSync(a.file);
    fs.writeFileSync(a.file, JSON.stringify({ app: "slu", pid: 1, host: "x", token: "later" }));
    registry.releaseAllSync();
    expect(fs.existsSync(a.file)).toBe(true);
  });

  it("releaseAllFor frees only that window's locks", async () => {
    const registry = createLockRegistry();
    const a = await take("a.lock");
    const b = await take("b.lock");
    registry.track(1, a.file, a.token);
    registry.track(2, b.file, b.token);
    registry.releaseAllFor(1);
    expect(fs.existsSync(a.file)).toBe(false);
    expect(fs.existsSync(b.file)).toBe(true);
    registry.releaseAllSync();
    expect(fs.existsSync(b.file)).toBe(false);
  });

  it("releases a lock once, and a second call finds nothing", async () => {
    const registry = createLockRegistry();
    const a = await take("a.lock");
    registry.track(1, a.file, a.token);
    registry.releaseAllFor(1);
    registry.releaseAllSync();
    expect(fs.existsSync(a.file)).toBe(false);
  });
});
