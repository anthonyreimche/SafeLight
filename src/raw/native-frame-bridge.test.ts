// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The native frame worker's client. The worker is faked by running the real
// handler on structured clones, so a buffer handed over is detached here as it
// is in a browser.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { halfBits } from "./half-float";
import type { NativeFrame, NativeLuma } from "./native-frame";
import { NativeFrameHolder, type NativeFrameRequest } from "./native-frame-job";

class FakeWorker {
  static all: FakeWorker[] = [];
  /** Cuts sit unanswered until answerNext(). */
  static hold = false;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: { message: string }) => void) | null = null;
  readonly holder = new NativeFrameHolder();
  readonly queue: NativeFrameRequest[] = [];
  /** The op of every message posted, in order. */
  readonly ops: string[] = [];
  terminated = false;

  constructor() {
    FakeWorker.all.push(this);
  }

  postMessage(msg: NativeFrameRequest, transfer: Transferable[]): void {
    this.ops.push(msg.op);
    this.queue.push(structuredClone(msg, { transfer }));
    if (!FakeWorker.hold) this.answerAll();
  }

  answerAll(): void {
    while (this.queue.length > 0) this.answerNext();
  }

  answerNext(): void {
    const req = this.queue.shift();
    if (!req) throw new Error("nothing to answer");
    const answer = this.holder.handle(req);
    if (!answer) return;
    const data = structuredClone(answer.reply, { transfer: answer.transfer });
    setTimeout(() => this.onmessage?.({ data }));
  }

  terminate(): void {
    this.terminated = true;
  }
}

async function load() {
  vi.resetModules();
  return import("./native-frame-bridge");
}

function frame(width = 8, height = 6): NativeLuma {
  const data = new Uint16Array(width * height);
  for (let i = 0; i < data.length; i++) data[i] = halfBits(0.1 + ((i * 7) % 11) / 20);
  return { data, width, height };
}

const want = (key = "a") => ({ key, rect: { x: 0, y: 0, w: 1, h: 1 }, outW: 8, outH: 6, baseW: 4, baseH: 3 });

beforeEach(() => {
  FakeWorker.all = [];
  FakeWorker.hold = false;
  vi.stubGlobal("Worker", FakeWorker);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the native frame worker's client", () => {
  it("makes one worker on the first hold, keeps it, and hands the frame over without a copy", async () => {
    const { holdNativeLuma } = await load();
    const first = frame();
    holdNativeLuma("a", first);
    holdNativeLuma("b", frame());
    expect(FakeWorker.all).toHaveLength(1);
    expect(first.data.buffer.byteLength).toBe(0);
  });

  it("cuts a gain from the frame held for the key, and none for another key", async () => {
    const { cutNativeGain, holdNativeLuma } = await load();
    holdNativeLuma("a", frame());
    const gain = await cutNativeGain(want());
    expect(gain?.width).toBe(8);
    expect(gain?.height).toBe(6);
    expect(await cutNativeGain(want("b"))).toBeNull();
  });

  it("drops the frame, or with a key only that photo's", async () => {
    const { cutNativeGain, dropNativeLuma, holdNativeLuma } = await load();
    holdNativeLuma("a", frame());
    dropNativeLuma("b");
    expect(await cutNativeGain(want())).not.toBeNull();
    dropNativeLuma("a");
    expect(await cutNativeGain(want())).toBeNull();
    holdNativeLuma("a", frame());
    dropNativeLuma();
    expect(await cutNativeGain(want())).toBeNull();
  });

  it("runs one cut at a time, and a newer request replaces the one waiting", async () => {
    const { cutNativeGain, holdNativeLuma } = await load();
    holdNativeLuma("a", frame());
    FakeWorker.hold = true;
    const running = cutNativeGain(want());
    const overtaken = cutNativeGain({ ...want(), outW: 4, outH: 3 });
    const newest = cutNativeGain({ ...want(), outW: 6, outH: 6 });
    const worker = FakeWorker.all[0];
    expect(worker.ops.filter((op) => op === "cut")).toHaveLength(1);
    expect(await overtaken).toBeNull();
    worker.answerNext();
    expect((await running)?.width).toBe(8);
    await new Promise((r) => setTimeout(r, 0));
    expect(worker.ops.filter((op) => op === "cut")).toHaveLength(2);
    worker.answerNext();
    expect((await newest)?.width).toBe(6);
  });

  it("answers null without a worker, and drops the frame it is handed", async () => {
    vi.stubGlobal("Worker", undefined);
    const { cutNativeGain, holdNativeLuma } = await load();
    const held = frame();
    holdNativeLuma("a", held);
    expect(await cutNativeGain(want())).toBeNull();
    expect(held.data.buffer.byteLength).toBeGreaterThan(0);
  });

  it("answers what waits with null when the worker fails, and the next hold makes another", async () => {
    const { cutNativeGain, holdNativeLuma } = await load();
    holdNativeLuma("a", frame());
    FakeWorker.hold = true;
    const running = cutNativeGain(want());
    const waiting = cutNativeGain(want());
    const failed = FakeWorker.all[0];
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    failed.onerror?.({ message: "crashed" });
    expect(await running).toBeNull();
    expect(await waiting).toBeNull();
    expect(failed.terminated).toBe(true);
    expect(await cutNativeGain(want())).toBeNull();

    FakeWorker.hold = false;
    holdNativeLuma("a", frame());
    expect(FakeWorker.all).toHaveLength(2);
    expect(await cutNativeGain(want())).not.toBeNull();
  });
});

describe("the native frame worker's client, windows", () => {
  const rgbFrame = (): NativeFrame => {
    const rgb = new Uint16Array(96 * 96 * 3).fill(halfBits(0.5));
    return { ...frame(96, 96), rgb };
  };
  const ask = (key = "a", request = 1) => ({ request, key, rect: { x: 0, y: 0, w: 1, h: 1 }, outMaxPixels: Infinity });

  it("hands the luminance and RGB buffers over without a copy, and cuts a window from them", async () => {
    const { cutNativeWindow, holdNativeLuma } = await load();
    const held = rgbFrame();
    holdNativeLuma("a", held);
    expect(held.data.buffer.byteLength).toBe(0);
    expect(held.rgb?.buffer.byteLength).toBe(0);
    const cut = await cutNativeWindow(ask("a", 5));
    expect(cut).toMatchObject({ request: 5, width: 96, height: 96 });
    expect(cut?.levels).toHaveLength(4);
    expect(await cutNativeWindow(ask("b"))).toBeNull();
  });

  it("runs one cut at a time across gains and windows, and a newer window replaces the one waiting", async () => {
    const { cutNativeGain, cutNativeWindow, holdNativeLuma } = await load();
    holdNativeLuma("a", rgbFrame());
    FakeWorker.hold = true;
    const running = cutNativeWindow(ask("a", 1));
    const overtaken = cutNativeWindow(ask("a", 2));
    const newest = cutNativeWindow(ask("a", 3));
    const gain = cutNativeGain(want());
    const worker = FakeWorker.all[0];
    expect(worker.ops.filter((op) => op === "window")).toHaveLength(1);
    expect(await overtaken).toBeNull();
    worker.answerNext();
    expect((await running)?.request).toBe(1);
    await new Promise((r) => setTimeout(r, 0));
    expect(worker.ops.filter((op) => op === "cut")).toHaveLength(1);
    worker.answerNext();
    expect(await gain).not.toBeNull();
    await new Promise((r) => setTimeout(r, 0));
    worker.answerNext();
    expect((await newest)?.request).toBe(3);
  });

  it("answers null without a worker, and when the worker fails", async () => {
    vi.stubGlobal("Worker", undefined);
    let mod = await load();
    expect(await mod.cutNativeWindow(ask())).toBeNull();
    vi.stubGlobal("Worker", FakeWorker);
    mod = await load();
    mod.holdNativeLuma("a", rgbFrame());
    FakeWorker.hold = true;
    const running = mod.cutNativeWindow(ask());
    const waiting = mod.cutNativeWindow(ask());
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    FakeWorker.all[0].onerror?.({ message: "crashed" });
    expect(await running).toBeNull();
    expect(await waiting).toBeNull();
  });
});
