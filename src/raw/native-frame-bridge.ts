// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The main thread's side of native-frame-worker.ts. One worker, made on the
// first hold and kept, holds the open photo's native luminance and RGB and cuts
// detail gains and native windows from them. It runs one cut at a time; of the
// cuts asked for meanwhile only the newest of each kind waits, since a view that
// moved on has no use for the ones before. Nothing is ever cut here: without a
// worker there is no gain and no window.

import type { DetailGain, NativeFrame, WindowCut, WindowCutRequest } from "./native-frame";
import type { NativeCutWant, NativeFrameReply, NativeFrameRequest, NativeWindowReply } from "./native-frame-job";

type Reply = NativeFrameReply | NativeWindowReply;
// Called with the worker's reply, or null when the cut was overtaken or lost.
type Settle = (reply: Reply | null) => void;

let worker: Worker | null = null;
let running: { id: number; settle: Settle } | null = null;
let waitingGain: { want: NativeCutWant; settle: Settle } | null = null;
let waitingWindow: { want: WindowCutRequest; settle: Settle } | null = null;
let nextId = 1;

function post(w: Worker, msg: NativeFrameRequest, transfer: Transferable[] = []): boolean {
  try {
    w.postMessage(msg, transfer);
    return true;
  } catch (err) {
    console.error("[native-frame] the worker refused a message:", err);
    fail();
    return false;
  }
}

function start(): Worker | null {
  if (worker) return worker;
  if (typeof Worker === "undefined") return null;
  let made: Worker;
  try {
    made = new Worker(new URL("./native-frame-worker.ts", import.meta.url), { type: "module" });
  } catch (err) {
    console.error("[native-frame] no worker:", err);
    return null;
  }
  made.onmessage = (e: MessageEvent<Reply>) => {
    if (worker !== made || running?.id !== e.data.id) return;
    const { settle } = running;
    running = null;
    settle(e.data);
    pump();
  };
  made.onerror = (e) => {
    if (worker !== made) return;
    console.error(`[native-frame] the worker failed: ${e.message || "no message"}`);
    fail();
  };
  worker = made;
  return made;
}

// The frame went with the worker; the next hold makes another.
function fail(): void {
  const gone = worker;
  worker = null;
  try {
    gone?.terminate();
  } catch {
    // nothing to stop
  }
  const lost = [running?.settle, waitingGain?.settle, waitingWindow?.settle];
  running = null;
  waitingGain = null;
  waitingWindow = null;
  for (const settle of lost) settle?.(null);
}

function pump(): void {
  if (running || !worker) return;
  const id = nextId++;
  if (waitingGain) {
    const next = waitingGain;
    waitingGain = null;
    running = { id, settle: next.settle };
    post(worker, { op: "cut", id, want: next.want });
  } else if (waitingWindow) {
    const next = waitingWindow;
    waitingWindow = null;
    running = { id, settle: next.settle };
    post(worker, { op: "window", id, want: next.want });
  }
}

/** Hands `frame` to the worker (its luminance and RGB buffers are transferred); it replaces any frame held. */
export function holdNativeLuma(key: string, frame: NativeFrame): void {
  const w = start();
  if (!w) return;
  const transfer: Transferable[] = [];
  for (const samples of [frame.data, frame.rgb]) {
    if (samples && samples.buffer instanceof ArrayBuffer) transfer.push(samples.buffer);
  }
  post(w, { op: "hold", key, frame }, transfer);
}

/** Lets go of the held frame; with `key`, only when it is that photo's. */
export function dropNativeLuma(key?: string): void {
  if (worker) post(worker, { op: "drop", key });
}

/** Cuts a gain map from the frame held for `key`. Null when none is held for it, the cut is empty, or a newer request overtook this one. */
export function cutNativeGain(want: {
  key: string;
  rect: NativeCutWant["rect"];
  outW: number;
  outH: number;
  baseW: number;
  baseH: number;
}): Promise<DetailGain | null> {
  if (!worker) return Promise.resolve(null);
  return new Promise<DetailGain | null>((resolve) => {
    waitingGain?.settle(null);
    waitingGain = { want, settle: (reply) => resolve(reply && "gain" in reply ? reply.gain : null) };
    pump();
  });
}

/** Cuts a native window from the frame held for `want.key`. Null when none with RGB is held for it, the window is empty, or a newer window request overtook this one. */
export function cutNativeWindow(want: WindowCutRequest): Promise<WindowCut | null> {
  if (!worker) return Promise.resolve(null);
  return new Promise<WindowCut | null>((resolve) => {
    waitingWindow?.settle(null);
    waitingWindow = { want, settle: (reply) => resolve(reply && "window" in reply ? reply.window : null) };
    pump();
  });
}
