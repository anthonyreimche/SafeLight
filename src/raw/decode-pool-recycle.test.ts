// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// WASM memory only grows, so an instance that decoded a big frame keeps its heap
// for good. The pool ends such an instance once it has sat idle, and puts a fresh
// one in its place, so a decode that follows soon after still finds it warm.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  made: 0,
  ended: [] as unknown[],
  /** Instances made and not yet ended, the fewest seen at any end. */
  alive: 0,
  fewestAlive: Infinity,
}));

vi.mock("libraw-wasm", () => ({
  default: class {
    worker = {
      terminate: () => {
        h.ended.push(this);
        h.alive--;
        h.fewestAlive = Math.min(h.fewestAlive, h.alive);
      },
    };
    constructor() {
      h.made++;
      h.alive++;
    }
  },
}));

import {
  acquireInstance,
  disposeDecodePool,
  endHeavyInstances,
  releaseInstance,
  warmDecodePool,
} from "./decode-pool";

const BIG = 900_000_000;
const SMALL = 100_000_000;
const IDLE_MS = 30_000;

type Instance = NonNullable<Awaited<ReturnType<typeof acquireInstance>>>;

async function take(): Promise<Instance> {
  const inst = await acquireInstance();
  if (!inst) throw new Error("pool unavailable");
  return inst;
}

beforeEach(() => {
  h.made = 0;
  h.ended = [];
  h.alive = 0;
  h.fewestAlive = Infinity;
  vi.stubGlobal("Worker", class {});
  vi.useFakeTimers();
  disposeDecodePool();
});

afterEach(() => {
  disposeDecodePool();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("recycling an instance that decoded a big frame", () => {
  it("ends it after the pool has been idle, and refills the pool", async () => {
    await warmDecodePool();
    const big = await take();
    releaseInstance(big, BIG);

    await vi.advanceTimersByTimeAsync(IDLE_MS);

    expect(h.ended).toEqual([big]);
    expect(h.made).toBe(4);
    const next = [await take(), await take(), await take()];
    expect(next).not.toContain(big);
    expect(h.made).toBe(4);
  });

  it("waits while another instance is still held", async () => {
    await warmDecodePool();
    const big = await take();
    const other = await take();
    releaseInstance(big, BIG);

    await vi.advanceTimersByTimeAsync(IDLE_MS * 2);
    expect(h.ended).toEqual([]);

    releaseInstance(other);
    await vi.advanceTimersByTimeAsync(IDLE_MS);
    expect(h.ended).toEqual([big]);
  });

  it("does not recycle when a decode arrives before the timer", async () => {
    await warmDecodePool();
    const big = await take();
    releaseInstance(big, BIG);

    await vi.advanceTimersByTimeAsync(IDLE_MS - 1_000);
    const again = await take();
    await vi.advanceTimersByTimeAsync(IDLE_MS * 2);
    expect(h.ended).toEqual([]);

    releaseInstance(again, SMALL);
    await vi.advanceTimersByTimeAsync(IDLE_MS);
    expect(h.ended).toEqual([again]);
  });

  // Workers share LibRaw's compiled wasm, its optimized code among it, only
  // while one of them lives: with none, the next decode starts unoptimized
  // (xtrans-bands.ts runs several times slower).
  it("makes each replacement before ending what it replaces", async () => {
    await warmDecodePool();
    const all = [await take(), await take(), await take()];
    for (const inst of all) releaseInstance(inst, BIG);

    await vi.advanceTimersByTimeAsync(IDLE_MS);

    expect(h.ended).toHaveLength(3);
    expect(h.fewestAlive).toBeGreaterThanOrEqual(3);
  });

  it("ends it at once for work that needs its memory, unless the pool is decoding", async () => {
    await warmDecodePool();
    const big = await take();
    const other = await take();
    releaseInstance(big, BIG);
    endHeavyInstances();
    expect(h.ended).toEqual([]);

    releaseInstance(other);
    endHeavyInstances();
    expect(h.ended).toEqual([big]);
    expect(h.made).toBe(4);

    await vi.advanceTimersByTimeAsync(IDLE_MS * 2);
    expect(h.ended).toEqual([big]);
  });

  it("never recycles small decodes", async () => {
    await warmDecodePool();
    const small = await take();
    releaseInstance(small, SMALL);
    releaseInstance(await take());

    await vi.advanceTimersByTimeAsync(IDLE_MS * 4);

    expect(h.ended).toEqual([]);
    expect(h.made).toBe(3);
  });
});
