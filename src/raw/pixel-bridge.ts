// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The main thread's side of pixel.worker.ts: an extension decoder's pixels become
// a frame or a thumbnail in at most two dedicated workers. An opened photo's work
// goes ahead of background work, which never takes the last worker. A worker that
// doesn't answer in time is ended and its job fails; workers that keep failing to
// start are given up on, and every later job fails at once rather than running on
// the main thread. With no Worker at all (vitest's node) the job runs inline.
// Workers left idle are ended, as each keeps the memory of the largest image it
// held.

import { decodeTimeLimit } from "@/catalog/image-decoders";
import {
  answerPixelRequest,
  type CodesImage,
  type PixelImage,
  type PixelReply,
  type PixelRequest,
  type ThumbImage,
} from "./pixel-job";
import type { HalfFrame } from "./profile-frame";

const POOL_SIZE = 2;
const BACKGROUND_LIMIT = POOL_SIZE - 1;
/** With no job queued or running for this long, the workers are ended. */
export const IDLE_MS = 30_000;
// A bundle that fails to load must not respawn forever; one bad image must not
// end the conversions of the session.
const MAX_CONSECUTIVE_FAILURES = 3;

export type PixelFailure = { ok: false; reason: string; aborted?: boolean };

export type PixelFrameResult = { ok: true; frame: HalfFrame; hdr: boolean } | PixelFailure;

export type PixelThumbResult = { ok: true; bitmap: ImageBitmap; width: number; height: number } | PixelFailure;

interface Priority {
  background: boolean;
  signal?: AbortSignal;
}

interface Task {
  request: PixelRequest;
  transfer: Transferable[];
  background: boolean;
  timeoutMs: number;
  settle: (reply: PixelReply | Error) => void;
}

interface Slot {
  worker: Worker;
  task: Task | null;
  timer: ReturnType<typeof setTimeout> | null;
}

const slots: Slot[] = [];
const waiting: { interactive: Task[]; background: Task[] } = { interactive: [], background: [] };
let broken = false;
let failures = 0;
let idleTimer: ReturnType<typeof setTimeout> | undefined;
let nextId = 1;

const ABORTED: PixelFailure = { ok: false, reason: "the conversion was abandoned", aborted: true };
const UNAVAILABLE = "the worker that converts pixels could not be started";

function armIdleTimer(): void {
  clearTimeout(idleTimer);
  idleTimer = undefined;
  if (slots.length === 0 || slots.some((s) => s.task) || waiting.interactive.length || waiting.background.length) return;
  idleTimer = setTimeout(() => {
    idleTimer = undefined;
    for (const slot of slots.splice(0)) slot.worker.terminate();
  }, IDLE_MS);
}

function noteFailure(): void {
  if (++failures < MAX_CONSECUTIVE_FAILURES) return;
  broken = true;
  const queued = [...waiting.interactive, ...waiting.background];
  waiting.interactive = [];
  waiting.background = [];
  for (const task of queued) task.settle(new Error(UNAVAILABLE));
}

function retire(slot: Slot): void {
  const at = slots.indexOf(slot);
  if (at >= 0) slots.splice(at, 1);
  clearTimeout(slot.timer ?? undefined);
  slot.timer = null;
  slot.worker.terminate();
}

/** `counts`: whether the failure says the workers can't run at all, which a
 *  file that hangs one doesn't. */
function fail(slot: Slot, reason: string, counts = true): void {
  if (!slots.includes(slot)) return;
  const task = slot.task;
  slot.task = null;
  retire(slot);
  if (counts) noteFailure();
  task?.settle(new Error(reason));
  pump();
}

function spawn(): Slot | null {
  try {
    const worker = new Worker(new URL("./pixel.worker.ts", import.meta.url), { type: "module" });
    const slot: Slot = { worker, task: null, timer: null };
    worker.onmessage = (e: MessageEvent<PixelReply>) => {
      const task = slot.task;
      if (!task || e.data.id !== task.request.id) return;
      clearTimeout(slot.timer ?? undefined);
      slot.timer = null;
      slot.task = null;
      failures = 0;
      task.settle(e.data);
      pump();
    };
    worker.onerror = (e) => {
      e.preventDefault();
      fail(slot, `the pixel worker failed: ${e.message || "no message"}`);
    };
    slots.push(slot);
    return slot;
  } catch {
    noteFailure();
    return null;
  }
}

function dispatch(slot: Slot, task: Task): void {
  slot.task = task;
  try {
    slot.worker.postMessage(task.request, task.transfer);
  } catch (e) {
    slot.task = null;
    task.settle(new Error(`the job could not be sent to the pixel worker: ${e instanceof Error ? e.message : String(e)}`));
    return;
  }
  slot.timer = setTimeout(() => fail(slot, "the pixel worker gave no answer", false), task.timeoutMs);
}

const backgroundBusy = (): number => slots.filter((s) => s.task?.background).length;

function next(): Task | undefined {
  const interactive = waiting.interactive.shift();
  if (interactive) return interactive;
  return backgroundBusy() < BACKGROUND_LIMIT ? waiting.background.shift() : undefined;
}

function pump(): void {
  clearTimeout(idleTimer);
  idleTimer = undefined;
  while (!broken && (waiting.interactive.length > 0 || waiting.background.length > 0)) {
    const slot = slots.find((s) => !s.task) ?? (slots.length < POOL_SIZE ? spawn() : null);
    if (!slot) {
      if (slots.length === 0) continue;
      break;
    }
    const task = next();
    if (!task) break;
    dispatch(slot, task);
  }
  armIdleTimer();
}

async function runInline(task: Task): Promise<void> {
  const { reply } = await answerPixelRequest(task.request);
  task.settle(reply);
}

function closeReplyImage(reply: PixelReply): void {
  if (reply.op === "thumb" && reply.image.kind === "bitmap") reply.image.bitmap.close();
}

/** The job's reply, or why there is none. A job whose signal fires answers
 *  aborted at once: dropped unsent while it waits, its reply ignored once a
 *  worker has it. */
function submit(
  make: (id: number) => PixelRequest,
  transfer: Transferable[],
  priority: Priority,
  timeoutMs: number,
): Promise<PixelReply | PixelFailure> {
  const { background, signal } = priority;
  if (signal?.aborted) return Promise.resolve(ABORTED);
  const request = make(nextId++);
  return new Promise((resolve) => {
    let done = false;
    const finish = (value: PixelReply | PixelFailure) => {
      if (done) {
        if (!("ok" in value)) closeReplyImage(value);
        return;
      }
      done = true;
      signal?.removeEventListener("abort", onAbort);
      resolve(value);
    };
    const task: Task = {
      request,
      transfer,
      background,
      timeoutMs,
      settle: (reply) => finish(reply instanceof Error ? { ok: false, reason: reply.message } : reply),
    };
    function onAbort() {
      for (const queue of [waiting.interactive, waiting.background]) {
        const at = queue.indexOf(task);
        if (at >= 0) queue.splice(at, 1);
      }
      finish(ABORTED);
      armIdleTimer();
    }
    signal?.addEventListener("abort", onAbort, { once: true });
    if (typeof Worker === "undefined") {
      void runInline(task);
      return;
    }
    if (broken) {
      task.settle(new Error(UNAVAILABLE));
      return;
    }
    (background ? waiting.background : waiting.interactive).push(task);
    pump();
  });
}


function unexpected(reply: PixelReply): PixelFailure {
  return { ok: false, reason: reply.op === "error" ? reply.message : "the pixel worker answered another request" };
}

async function bitmapOf(image: ThumbImage, width: number, height: number): Promise<ImageBitmap | null> {
  if (image.kind === "bitmap") return image.bitmap;
  if (typeof createImageBitmap !== "function" || typeof ImageData !== "function") return null;
  return createImageBitmap(new ImageData(image.data, width, height));
}

const NO_BITMAP: PixelFailure = { ok: false, reason: "no ImageBitmap can be made on this thread" };

interface FrameOptions extends Priority {
  targetEdge?: number;
  turn?: number;
}

/** Whether `data` fills an ArrayBuffer of its own, which can be handed to the worker. */
const fillsBuffer = (data: ArrayBufferView): data is ArrayBufferView<ArrayBuffer> =>
  data.buffer instanceof ArrayBuffer && data.byteOffset === 0 && data.byteLength === data.buffer.byteLength;

const handedOver = (data: ArrayBufferView): Transferable[] => (fillsBuffer(data) ? [data.buffer] : []);

async function frameResult(pending: Promise<PixelReply | PixelFailure>): Promise<PixelFrameResult> {
  const reply = await pending;
  if ("ok" in reply) return reply;
  return reply.op === "frame" ? { ok: true, frame: reply.frame, hdr: reply.hdr } : unexpected(reply);
}

async function thumbResult(pending: Promise<PixelReply | PixelFailure>): Promise<PixelThumbResult> {
  const reply = await pending;
  if ("ok" in reply) return reply;
  if (reply.op !== "thumb") return unexpected(reply);
  const { image, width, height } = reply;
  const bitmap = await bitmapOf(image, width, height);
  return bitmap ? { ok: true, bitmap, width, height } : NO_BITMAP;
}

// Pixels on a whole ArrayBuffer of their own are handed to the worker in each of
// these, so the caller must not use them after; others are copied.

/** An extension decoder's linear Rec.709 RGBA (`width` × `height`) as a frame of
 *  half floats, averaged down to `targetEdge` and turned clockwise by `turn`. */
export function convertLinearFrame(data: Float32Array, width: number, height: number, opts: FrameOptions): Promise<PixelFrameResult> {
  const { targetEdge, turn = 0 } = opts;
  return frameResult(
    submit((id) => ({ id, op: "linear-frame", data, width, height, targetEdge, turn }), handedOver(data), opts, decodeTimeLimit(data.byteLength)),
  );
}

/** The codes of the HEIF `file` as a linear Rec.709 frame, display-referred and
 *  unclipped, through the colour the file names. */
export function convertCodesFrame(image: CodesImage, file: Blob, opts: FrameOptions): Promise<PixelFrameResult> {
  const { targetEdge, turn = 0 } = opts;
  return frameResult(
    submit(
      (id) => ({ id, op: "codes-frame", source: { image, file }, targetEdge, turn }),
      handedOver(image.data),
      opts,
      decodeTimeLimit(image.data.byteLength),
    ),
  );
}

/** An extension decoder's pixels as an sRGB thumbnail no longer than `maxEdge`. */
export function convertPixelsThumb(image: PixelImage, opts: Priority & { maxEdge: number }): Promise<PixelThumbResult> {
  return thumbResult(
    submit((id) => ({ id, op: "pixels-thumb", image, maxEdge: opts.maxEdge }), handedOver(image.data), opts, decodeTimeLimit(image.data.byteLength)),
  );
}

/** The codes of the HEIF `file` as an sRGB thumbnail no longer than `maxEdge`. */
export function convertCodesThumb(image: CodesImage, file: Blob, opts: Priority & { maxEdge: number }): Promise<PixelThumbResult> {
  return thumbResult(
    submit(
      (id) => ({ id, op: "codes-thumb", source: { image, file }, maxEdge: opts.maxEdge }),
      handedOver(image.data),
      opts,
      decodeTimeLimit(image.data.byteLength),
    ),
  );
}
