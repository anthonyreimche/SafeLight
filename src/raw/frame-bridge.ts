// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The main thread's side of frame-worker.ts. A decode's pixel work (frame-job.ts,
// and profile-frame.ts for a non-RAW photo read through a colour profile)
// goes to a small pool of dedicated workers, its buffers transferred each way, so
// no loop over a frame's pixels and no copy of the frame runs here. Not the cache
// worker, which serializes gzip and serves Develop's reads, and not the libraw
// workers, which are busy decoding. With no Worker, or once the workers prove
// unusable, the same function runs inline.

import {
  handleFrameRequest,
  type BuiltFrame,
  type FrameJob,
  type FrameReply,
  type FrameRequest,
  type FrameResult,
  type LinearFrameJob,
} from "./frame-job";
import type { AverageJob, AveragedFrame } from "./area-average";
import type { LinearDngJob, LinearDngResult } from "./linear-dng";
import type { CodesFrom, FilePicture, FilePreview } from "./file-codes";
import { OutOfMemoryError } from "./out-of-memory";
import {
  answerFrameRequest,
  decodesFile,
  type FileJob,
  type HalfFrame,
  type PreviewJob,
  type ProfileJob,
} from "./profile-frame";

const POOL_SIZE = 2;
// Background work (Cache all, the import pass) leaves one worker free for the
// photo the user opens.
const BACKGROUND_LIMIT = POOL_SIZE - 1;
// A conversion of even a 150 MP frame takes seconds; only a worker that will
// never answer reaches this.
const TASK_TIMEOUT_MS = 120_000;

interface Task {
  request: FrameRequest;
  transfer: Transferable[];
  background: boolean;
  settle: (reply: FrameReply | Error) => void;
}

interface Slot {
  worker: Worker;
  task: Task | null;
  timer: ReturnType<typeof setTimeout> | null;
}

const slots: Slot[] = [];
const waiting: { interactive: Task[]; background: Task[] } = { interactive: [], background: [] };
// Set once the workers can't be had or trusted: every later job runs inline.
let unusable = false;
let nextId = 1;

const backgroundBusy = (): number => slots.filter((s) => s.task?.background).length;

function spawn(): Slot | null {
  try {
    const worker = new Worker(new URL("./frame-worker.ts", import.meta.url), { type: "module" });
    const slot: Slot = { worker, task: null, timer: null };
    worker.onmessage = (e: MessageEvent<FrameReply>) => {
      const task = slot.task;
      if (!task || e.data.id !== task.request.id) return;
      clearTimeout(slot.timer ?? undefined);
      slot.task = null;
      slot.timer = null;
      task.settle(e.data);
      pump();
    };
    worker.onerror = (e) => retire(`frame worker failed: ${e.message || "no message"}`);
    slots.push(slot);
    return slot;
  } catch {
    giveUp();
    return null;
  }
}

// A worker that is already gone, or never was one, has nothing to stop.
function stop(worker: Worker): void {
  try {
    worker.terminate();
  } catch {
    // nothing to stop
  }
}

function runInline(task: Task): void {
  const { request } = task;
  if (decodesFile(request)) {
    void answerFrameRequest(request).then(({ reply }) => task.settle(reply));
  } else task.settle(handleFrameRequest(request).reply);
}

// What the workers still hold is lost with them (its buffers were transferred);
// what waits still has its buffers and runs inline.
function giveUp(): void {
  unusable = true;
  for (const t of [...waiting.interactive, ...waiting.background]) runInline(t);
  waiting.interactive = [];
  waiting.background = [];
}

function retire(reason: string): void {
  const lost = slots.splice(0).map((s) => {
    clearTimeout(s.timer ?? undefined);
    stop(s.worker);
    return s.task;
  });
  for (const task of lost) task?.settle(new Error(reason));
  giveUp();
}

function timeOut(slot: Slot): void {
  if (!slots.includes(slot)) return;
  slots.splice(slots.indexOf(slot), 1);
  stop(slot.worker);
  slot.task?.settle(new Error("the frame worker gave no answer"));
  pump();
}

function dispatch(slot: Slot, task: Task): void {
  slot.task = task;
  try {
    slot.worker.postMessage(task.request, task.transfer);
  } catch {
    // Refused before anything moved (a value that can't be transferred, or no
    // real worker): the buffers are still here, so this job alone runs inline.
    slot.task = null;
    runInline(task);
    return;
  }
  slot.timer = setTimeout(() => timeOut(slot), TASK_TIMEOUT_MS);
}

function next(): Task | undefined {
  const interactive = waiting.interactive.shift();
  if (interactive) return interactive;
  return backgroundBusy() < BACKGROUND_LIMIT ? waiting.background.shift() : undefined;
}

function pump(): void {
  while (!unusable && (waiting.interactive.length > 0 || waiting.background.length > 0)) {
    const slot = slots.find((s) => !s.task) ?? (slots.length < POOL_SIZE ? spawn() : null);
    if (!slot) return;
    const task = next();
    if (!task) return;
    dispatch(slot, task);
  }
}

const abandoned = (): DOMException => new DOMException("the decode was abandoned", "AbortError");

/** Whether `e` is the refusal of a job whose decode was abandoned while it waited. */
export const isAbandoned = (e: unknown): boolean => e instanceof DOMException && e.name === "AbortError";

// A job whose signal fires while it waits is dropped unsent; one already in a
// worker finishes.
function submit(
  make: (id: number) => FrameRequest,
  transfer: Transferable[],
  priority: FramePriority | undefined,
): Promise<FrameReply> {
  const background = priority?.background ?? false;
  const signal = priority?.signal;
  if (signal?.aborted) return Promise.reject(abandoned());
  const request = make(nextId++);
  return new Promise((resolve, reject) => {
    const drop = () => {
      const queue = background ? waiting.background : waiting.interactive;
      const at = queue.indexOf(task);
      if (at < 0) return;
      queue.splice(at, 1);
      reject(abandoned());
    };
    const task: Task = {
      request,
      transfer,
      background,
      settle: (reply) => {
        signal?.removeEventListener("abort", drop);
        if (reply instanceof Error) reject(reply);
        else resolve(reply);
      },
    };
    if (unusable || typeof Worker === "undefined") return runInline(task);
    (background ? waiting.background : waiting.interactive).push(task);
    signal?.addEventListener("abort", drop, { once: true });
    pump();
  });
}

/** Who waits on a job: background work goes behind an opened photo's, and a job
 *  whose `signal` fires before a worker takes it is dropped. */
export interface FramePriority {
  background?: boolean;
  signal?: AbortSignal;
}

function failure(reply: FrameReply): Error | null {
  if (reply.op !== "error") return null;
  return reply.outOfMemory ? new OutOfMemoryError() : new Error(reply.message);
}

/** The job's frame, turned upright, with its cache entry when asked for: built
 *  off the main thread. The job's samples are handed to the worker, not copied. */
export async function finishFrame(job: FrameJob, priority?: FramePriority): Promise<FrameResult> {
  const reply = await submit((id) => ({ id, op: "build", job }), [job.pixels.buffer], priority);
  const error = failure(reply);
  if (error) throw error;
  if (reply.op !== "build") throw new Error("the frame worker answered another request");
  return reply.result;
}

/** An extension decoder's linear frame, cleaned and turned upright, with its
 *  cache entry when asked for (frame-job.ts buildLinearFrame): built off the
 *  main thread. The job's floats are handed to the worker, not copied. */
export async function finishLinearFrame(job: LinearFrameJob, priority?: FramePriority): Promise<BuiltFrame> {
  const reply = await submit((id) => ({ id, op: "linear", job }), [job.pixels.buffer], priority);
  const error = failure(reply);
  if (error) throw error;
  if (reply.op !== "linear") throw new Error("the frame worker answered another request");
  return reply.result;
}

/** A linear DNG decoded whole (linear-dng.ts): its frame turned upright, with
 *  its cache entry when asked for, or why it can't be read. The file's bytes
 *  are handed to the worker, not copied. */
export async function decodeLinearDngFrame(job: LinearDngJob, priority?: FramePriority): Promise<LinearDngResult> {
  const reply = await submit((id) => ({ id, op: "dng", job }), [job.buffer], priority);
  const error = failure(reply);
  if (error) throw error;
  if (reply.op !== "dng") throw new Error("the frame worker answered another request");
  return reply.result;
}

/** `data` as 8-bit sRGB RGBA, for a thumbnail; `data` is handed to the worker. */
export async function encodeSrgb8(
  data: Float32Array,
  priority?: { background?: boolean },
): Promise<Uint8ClampedArray<ArrayBuffer>> {
  const reply = await submit((id) => ({ id, op: "srgb8", data }), [data.buffer], {
    background: priority?.background,
  });
  const error = failure(reply);
  if (error) throw error;
  if (reply.op !== "srgb8") throw new Error("the frame worker answered another request");
  return reply.bytes;
}

/** A decoder's codes go to the worker whole, and can't be used here after. */
const handedOver = ({ codes }: CodesFrom): Transferable[] => (codes?.data.buffer instanceof ArrayBuffer ? [codes.data.buffer] : []);

/** A non-RAW photo read through its input profile (profile-frame.ts): its
 *  file decoded without colour management, its codes through the transform,
 *  averaged down to `job.targetEdge` and turned, as halves, off the main
 *  thread. The file and transform are copied to the worker, not handed over:
 *  the resolver may keep the transform. */
export async function convertInputFrame(job: ProfileJob, priority?: FramePriority): Promise<HalfFrame> {
  const reply = await submit((id) => ({ id, op: "profile", job }), handedOver(job.from), priority);
  const error = failure(reply);
  if (error) throw error;
  if (reply.op !== "profile") throw new Error("the frame worker answered another request");
  return reply.frame;
}

/** A TIFF, 16-bit PNG or 16-bit netpbm file read at its own bit depth and through
 *  its own profile (file-codes.ts), averaged down to `job.targetEdge` and turned, off the main
 *  thread; a bitmap, neither averaged nor turned, where 8-bit sRGB holds all of
 *  it, and null for a file to decode another way. */
export async function readFilePicture(job: FileJob, priority?: FramePriority): Promise<FilePicture | null> {
  const reply = await submit((id) => ({ id, op: "file", job }), handedOver(job.from), priority);
  const error = failure(reply);
  if (error) throw error;
  if (reply.op !== "file") throw new Error("the frame worker answered another request");
  return reply.picture;
}

/** The same file's thumbnail (file-codes.ts readFilePreview), or null. */
export async function readFileThumb(job: PreviewJob, priority?: FramePriority): Promise<FilePreview | null> {
  const reply = await submit((id) => ({ id, op: "preview", job }), handedOver(job.from), priority);
  const error = failure(reply);
  if (error) throw error;
  if (reply.op !== "preview") throw new Error("the frame worker answered another request");
  return reply.preview;
}

/** The linear luminance of the RGBA frame `data`, one binary16 pattern per
 *  pixel (frame-job.ts lumaHalves); `data` is handed to the worker. */
export async function encodeFrameLuma(data: Float32Array, priority?: FramePriority): Promise<Uint16Array<ArrayBuffer>> {
  const reply = await submit((id) => ({ id, op: "luma", data }), [data.buffer], priority);
  const error = failure(reply);
  if (error) throw error;
  if (reply.op !== "luma") throw new Error("the frame worker answered another request");
  return reply.data;
}

/** The luminance (as encodeFrameLuma) and the linear RGB, three halves per
 *  pixel, of the RGBA frame `data` (frame-job.ts nativeHalves); `data` is
 *  handed to the worker. */
export async function encodeFrameHalves(
  data: Float32Array,
  priority?: FramePriority,
): Promise<{ luma: Uint16Array<ArrayBuffer>; rgb: Uint16Array<ArrayBuffer> }> {
  const reply = await submit((id) => ({ id, op: "native", data }), [data.buffer], priority);
  const error = failure(reply);
  if (error) throw error;
  if (reply.op !== "native") throw new Error("the frame worker answered another request");
  return { luma: reply.luma, rgb: reply.rgb };
}

/** The frame averaged down to `job.maxEdge` by exact areas, as halves
 *  (area-average.ts), off the main thread; `job.data` is handed to the worker. */
export async function averageFrameDown(job: AverageJob, priority?: FramePriority): Promise<AveragedFrame> {
  const reply = await submit((id) => ({ id, op: "average", job }), [job.data.buffer], priority);
  const error = failure(reply);
  if (error) throw error;
  if (reply.op !== "average") throw new Error("the frame worker answered another request");
  return reply.frame;
}
