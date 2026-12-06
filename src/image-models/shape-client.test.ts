// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// api.imageModels.shapeMask as an extension calls it: the mask is checked,
// left as it was, and shaped as shapeMask shapes it; an abort rejects. Its
// workers are kept between calls, a few at once, and ended once idle.
// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { shapeMask } from "./shape";
import { createShapeClient, shapeMaskOffThread, type ShapeWorkerLike } from "./shape-client";
import type { ShapeJob, ShapeReply } from "./shape-worker";

const mask = { width: 40, height: 20, data: Uint8Array.from({ length: 800 }, (_, i) => (i % 40 < 20 ? 255 : 0)) };

describe("shapeMaskOffThread", () => {
  it("shapes as shapeMask does, leaving the mask it was handed alone", async () => {
    const before = mask.data.slice();
    await expect(shapeMaskOffThread(mask, { edge: 40, feather: 30, invert: true })).resolves.toEqual(shapeMask(mask, { edge: 40, feather: 30, invert: true }));
    expect(mask.data).toEqual(before);
  });

  it("refuses a mask that isn't one byte a pixel", async () => {
    await expect(shapeMaskOffThread({ ...mask, width: 41 }, {})).rejects.toThrow(TypeError);
  });

  it("rejects when aborted", async () => {
    const ac = new AbortController();
    ac.abort();
    await expect(shapeMaskOffThread(mask, {}, { signal: ac.signal })).rejects.toMatchObject({ name: "AbortError" });
  });
});

class FakeShapeWorker implements ShapeWorkerLike {
  onmessage: ((e: MessageEvent<ShapeReply>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  terminated = false;
  readonly jobs: ShapeJob[] = [];
  held = false;
  private readonly waiting: (() => void)[] = [];
  postMessage(job: ShapeJob): void {
    this.jobs.push(job);
    const answer = () => {
      const coverage = shapeMask(job, job.shape);
      this.onmessage?.(new MessageEvent("message", { data: { id: job.id, coverage } }));
    };
    if (this.held) this.waiting.push(answer);
    else queueMicrotask(answer);
  }
  release(): void {
    this.held = false;
    for (const answer of this.waiting.splice(0)) answer();
  }
  crash(): void {
    this.onerror?.(new ErrorEvent("error", { message: "out of memory" }));
  }
  terminate(): void {
    this.terminated = true;
  }
}

function pool(size = 2) {
  const workers: FakeShapeWorker[] = [];
  const client = createShapeClient({
    size,
    idleMs: 1_000,
    open: () => {
      const w = new FakeShapeWorker();
      workers.push(w);
      return w;
    },
  });
  return { client, workers };
}

afterEach(() => vi.useRealTimers());

describe("createShapeClient", () => {
  it("keeps its workers between calls, as a slider's drag makes many", async () => {
    const { client, workers } = pool();
    for (const edge of [10, 20, 30]) await expect(client.shape(mask, { edge })).resolves.toEqual(shapeMask(mask, { edge }));
    expect(workers).toHaveLength(1);
    expect(workers[0].jobs).toHaveLength(3);
  });

  it("shapes two masks at once, and no more than its size", async () => {
    const { client, workers } = pool(2);
    await Promise.all([1, 2, 3, 4].map((edge) => client.shape(mask, { edge })));
    expect(workers).toHaveLength(2);
  });

  it("never hands a worker a job aborted while it waited", async () => {
    const { client, workers } = pool(1);
    const first = client.shape(mask, { edge: 1 });
    workers[0].held = true;
    const ac = new AbortController();
    const second = client.shape(mask, { edge: 2 }, { signal: ac.signal });
    ac.abort();
    await expect(second).rejects.toMatchObject({ name: "AbortError" });
    workers[0].release();
    await first;
    expect(workers[0].jobs.map((j) => j.shape.edge)).toEqual([1]);
  });

  it("rejects a running job as soon as it is aborted, and reuses its worker once it answers", async () => {
    const { client, workers } = pool(1);
    const ac = new AbortController();
    const running = client.shape(mask, { edge: 1 }, { signal: ac.signal });
    workers[0].held = true;
    const next = client.shape(mask, { edge: 2 });
    ac.abort();
    await expect(running).rejects.toMatchObject({ name: "AbortError" });
    workers[0].release();
    await expect(next).resolves.toEqual(shapeMask(mask, { edge: 2 }));
    expect(workers).toHaveLength(1);
    expect(workers[0].terminated).toBe(false);
  });

  it("replaces a worker that crashed, rejecting its job", async () => {
    const { client, workers } = pool(1);
    await client.shape(mask, {});
    workers[0].held = true;
    const lost = client.shape(mask, { edge: 3 });
    workers[0].crash();
    await expect(lost).rejects.toThrow("out of memory");
    expect(workers[0].terminated).toBe(true);
    await expect(client.shape(mask, { edge: 4 })).resolves.toEqual(shapeMask(mask, { edge: 4 }));
    expect(workers).toHaveLength(2);
  });

  it("ends its workers after a while without work", async () => {
    vi.useFakeTimers();
    const { client, workers } = pool();
    const done = client.shape(mask, {});
    await vi.advanceTimersByTimeAsync(0);
    await done;
    await vi.advanceTimersByTimeAsync(999);
    expect(workers[0].terminated).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(workers[0].terminated).toBe(true);
    await client.shape(mask, {});
    expect(workers).toHaveLength(2);
  });
});
