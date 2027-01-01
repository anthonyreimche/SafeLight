// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.
// How a decoder's own word on scheduling is kept: how many decodes at once, one
// that can't be stopped, and one that asks for longer.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ImageDecodeRequest, ImageDecoderContribution } from "@/extensions/api/library";
import { decoderChain, dropImageDecoders, isExtensionEntry, registerImageDecoder, runExtensionDecoder } from "./image-decoders";

let running: { name: string; request: ImageDecodeRequest; finish: () => void }[];

function register(more: Partial<ImageDecoderContribution>) {
  registerImageDecoder("ext.raw", {
    id: "fast",
    label: "Fast",
    extensions: [".nef"],
    decode: (_file, request) =>
      new Promise((resolve) => {
        running.push({ name: request.name, request, finish: () => resolve(null) });
      }),
    ...more,
  });
}

function decode(name: string, over: { background?: boolean; signal?: AbortSignal } = {}) {
  const entry = decoderChain("nef").find(isExtensionEntry);
  if (!entry) throw new Error("no decoder");
  return runExtensionDecoder(entry, new Blob([name]), { name, fullSize: true, background: false, ...over });
}
const names = () => running.map((r) => r.name);
const settled = () => new Promise((resolve) => setImmediate(resolve));

beforeEach(() => {
  running = [];
});
afterEach(() => {
  dropImageDecoders("ext.raw");
  vi.useRealTimers();
});

describe("concurrency", () => {
  it("runs one decode at a time without it", async () => {
    register({});
    void decode("1.nef");
    void decode("2.nef");
    await settled();
    expect(names()).toEqual(["1.nef"]);
    running[0].finish();
    await settled();
    expect(names()).toEqual(["1.nef", "2.nef"]);
    running[1].finish();
  });

  it("runs as many as it says, the last left to a photo someone waits for", async () => {
    register({ concurrency: 3 });
    for (const n of ["1", "2", "3"]) void decode(`${n}.nef`, { background: true });
    await settled();
    expect(names()).toEqual(["1.nef", "2.nef"]);
    void decode("open.nef");
    await settled();
    expect(names()).toEqual(["1.nef", "2.nef", "open.nef"]);
    running[0].finish();
    await settled();
    expect(names()).toEqual(["1.nef", "2.nef", "open.nef", "3.nef"]);
    for (const r of running) r.finish();
  });
});

describe("runsToEnd", () => {
  it("keeps its place and its answer when the caller leaves", async () => {
    register({ runsToEnd: true });
    const caller = new AbortController();
    const first = decode("1.nef", { signal: caller.signal });
    void decode("2.nef");
    await settled();
    caller.abort();
    await settled();
    expect(names()).toEqual(["1.nef"]);
    expect(running[0].request.signal.aborted).toBe(false);
    running[0].finish();
    expect(await first).toMatchObject({ ok: false, reason: "Fast couldn't read this file." });
    await settled();
    running[1].finish();
  });

  it("still drops a request that never started", async () => {
    register({ runsToEnd: true });
    const caller = new AbortController();
    void decode("1.nef");
    const second = decode("2.nef", { signal: caller.signal });
    await settled();
    caller.abort();
    expect(await second).toMatchObject({ ok: false, aborted: true });
    running[0].finish();
    await settled();
    expect(names()).toEqual(["1.nef"]);
  });
});

describe("a decoder that stops", () => {
  it("answers what it was asked, and leaves its successor every place", async () => {
    register({ runsToEnd: true });
    const asked = [decode("1.nef"), decode("2.nef")];
    await settled();
    dropImageDecoders("ext.raw");
    for (const answer of await Promise.all(asked)) {
      expect(answer).toMatchObject({ ok: false, transient: true, reason: "Fast was stopped." });
    }
    register({ runsToEnd: true });
    void decode("3.nef");
    await settled();
    expect(names()).toEqual(["1.nef", "3.nef"]);
  });
});

describe("extendTime", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it("gives the decode the time it asks for, counted from its start", async () => {
    register({});
    let done = false;
    const decoded = decode("1.nef").finally(() => (done = true));
    await vi.advanceTimersByTimeAsync(10_000);
    running[0].request.extendTime(120_000);
    await vi.advanceTimersByTimeAsync(109_000);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(await decoded).toMatchObject({ ok: false, timedOut: true });
  });

  it("never shortens it, and stops at ten minutes", async () => {
    register({});
    const decoded = decode("1.nef");
    await vi.advanceTimersByTimeAsync(0);
    running[0].request.extendTime(1);
    await vi.advanceTimersByTimeAsync(50_000);
    expect(running[0].request.signal.aborted).toBe(false);
    running[0].request.extendTime(10_000_000);
    await vi.advanceTimersByTimeAsync(551_000);
    expect(await decoded).toMatchObject({ ok: false, timedOut: true });
  });
});
