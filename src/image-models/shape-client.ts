// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// api.imageModels.shapeMask: Edge and Feather in workers of their own, so a
// slider's release never waits behind a model. A small pool of workers is kept
// between calls (a slider's drag makes many) and ended after a while without
// work; a job aborted while it waits never reaches one, and one aborted while
// it runs is answered at once and its worker used again once it is done.
// Inline where there is no Worker.

import type { MaskShape } from "@/extensions/api/image-models";
import { shapeMask, type Raster } from "./shape";
import type { ShapeJob, ShapeReply } from "./shape-worker";

/** The part of a Worker the client uses. */
export interface ShapeWorkerLike {
  onmessage: ((e: MessageEvent<ShapeReply>) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
  postMessage(job: ShapeJob, transfer: Transferable[]): void;
  terminate(): void;
}

export interface ShapeClientOptions {
  open?: () => ShapeWorkerLike;
  /** How many masks are shaped at once. */
  size?: number;
  /** How long the workers are kept without work. */
  idleMs?: number;
}

type ShapeOptions = { signal?: AbortSignal };

interface Pending {
  id: number;
  raster: Raster;
  shape: MaskShape;
  signal: AbortSignal | undefined;
  resolve(coverage: Uint8Array): void;
  reject(error: unknown): void;
}

interface Slot {
  worker: ShapeWorkerLike;
  job: Pending | null;
}

const abortError = () => new DOMException("The mask was stopped.", "AbortError");

/** `mask` checked: a whole raster of one byte a pixel. */
function checkedRaster(mask: Raster): Raster {
  const { width, height, data } = mask;
  const whole = (v: number) => Number.isSafeInteger(v) && v > 0;
  if (!whole(width) || !whole(height) || !(data instanceof Uint8Array) || data.length !== width * height)
    throw new TypeError("A mask must be a width × height Uint8Array of one byte a pixel.");
  return mask;
}

function shapeInline(job: Pending): void {
  queueMicrotask(() => {
    if (job.signal?.aborted) return job.reject(abortError());
    try {
      job.resolve(shapeMask(job.raster, job.shape));
    } catch (e) {
      job.reject(e);
    }
  });
}

function openWorker(): ShapeWorkerLike {
  return new Worker(new URL("./shape-worker.ts", import.meta.url), { type: "module", name: "Safelight mask edge" });
}

export function createShapeClient(options: ShapeClientOptions = {}) {
  const open = options.open ?? openWorker;
  const size = Math.max(1, options.size ?? 2);
  const idleMs = options.idleMs ?? 30_000;
  const slots: Slot[] = [];
  const queue: Pending[] = [];
  let idle: ReturnType<typeof setTimeout> | null = null;
  let nextId = 1;

  function drop(slot: Slot): void {
    const at = slots.indexOf(slot);
    if (at >= 0) slots.splice(at, 1);
    slot.worker.terminate();
  }

  function start(): Slot | null {
    let worker: ShapeWorkerLike;
    try {
      worker = open();
    } catch {
      return null;
    }
    const slot: Slot = { worker, job: null };
    worker.onmessage = ({ data }) => {
      const job = slot.job;
      if (!job || data.id !== job.id) return;
      slot.job = null;
      if ("coverage" in data) job.resolve(data.coverage);
      else job.reject(new Error(data.error));
      pump();
    };
    worker.onerror = (e) => {
      e.preventDefault();
      const job = slot.job;
      slot.job = null;
      drop(slot);
      job?.reject(new Error(e.message || "the mask's edge worker stopped"));
      pump();
    };
    slots.push(slot);
    return slot;
  }

  function settleIdle(): void {
    if (idle) clearTimeout(idle);
    idle = null;
    if (queue.length > 0 || slots.some((s) => s.job)) return;
    idle = setTimeout(() => {
      idle = null;
      for (const slot of [...slots]) if (!slot.job) drop(slot);
    }, idleMs);
  }

  function pump(): void {
    while (queue.length > 0) {
      const slot = slots.find((s) => !s.job) ?? (slots.length < size ? start() : null);
      if (!slot) {
        if (slots.length === 0) for (const job of queue.splice(0)) shapeInline(job);
        break;
      }
      const job = queue.shift();
      if (!job) break;
      slot.job = job;
      const data = job.raster.data.slice();
      const message: ShapeJob = { id: job.id, width: job.raster.width, height: job.raster.height, data, shape: job.shape };
      slot.worker.postMessage(message, [data.buffer]);
    }
    settleIdle();
  }

  /** See ImageModelsAPI.shapeMask. */
  function shape(mask: Raster, shape: MaskShape, { signal }: ShapeOptions = {}): Promise<Uint8Array> {
    let raster: Raster;
    try {
      raster = checkedRaster(mask);
    } catch (e) {
      return Promise.reject(e);
    }
    if (signal?.aborted) return Promise.reject(abortError());
    const plain: MaskShape = { edge: shape?.edge, feather: shape?.feather, invert: shape?.invert === true };
    return new Promise<Uint8Array>((resolve, reject) => {
      let settled = false;
      const onAbort = () => {
        const at = queue.indexOf(job);
        if (at >= 0) queue.splice(at, 1);
        job.reject(abortError());
        settleIdle();
      };
      const finish = <T>(settle: (value: T) => void) => (value: T) => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener("abort", onAbort);
        settle(value);
      };
      const job: Pending = { id: nextId++, raster, shape: plain, signal, resolve: finish(resolve), reject: finish(reject) };
      signal?.addEventListener("abort", onAbort, { once: true });
      if (typeof Worker === "undefined" && !options.open) return shapeInline(job);
      queue.push(job);
      pump();
    });
  }

  return { shape };
}

const client = createShapeClient();

/** See ImageModelsAPI.shapeMask. */
export const shapeMaskOffThread = (mask: Raster, shape: MaskShape, options: ShapeOptions = {}): Promise<Uint8Array> =>
  client.shape(mask, shape, options);
