// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The image models' worker as the window drives it: started at the first run,
// a model handed over once (the window lets go of its bytes) and kept by its
// SHA-256 until another model is loaded, which lets it go, so two models never
// hold the graphics card's memory at once; one run at a time; ended after a
// minute without work, a run that takes too long, or a crash. A model no backend could start is remembered until Safelight
// restarts, so each photo doesn't load it again only to fail.

import type { ImageModelBackend } from "@/extensions/api/image-models";
import type { ModelFrame } from "./photo-masks";
import type { Raster } from "./shape";
import type { CheckedModel } from "./spec";
import type { ModelWorkerReply, ModelWorkerRequest } from "./worker-protocol";

export interface RunnerTimes {
  /** How long a model may take to start. */
  loadMs: number;
  /** How long one run may take. */
  runMs: number;
  /** How long the worker is kept without work. */
  idleMs: number;
}

export const RUNNER_TIMES: RunnerTimes = { loadMs: 120_000, runMs: 180_000, idleMs: 60_000 };

/** The part of a Worker the runner uses. */
export interface WorkerLike {
  onmessage: ((e: MessageEvent<ModelWorkerReply>) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
  postMessage(message: ModelWorkerRequest, transfer: Transferable[]): void;
  terminate(): void;
}

export interface RunnerOptions {
  open?: () => WorkerLike;
  times?: RunnerTimes;
  threads?: number;
  /** Tells Safelight whether a model found the graphics card; `restart` when
   *  the next launch starts it for the model (main.cjs graphicsCardFound). */
  graphicsCard?: (found: boolean) => Promise<{ restart: boolean }>;
}

const BACKEND_NAMES: Record<ImageModelBackend, string> = { webgpu: "graphics card", wasm: "processor" };

/** Threads for the processor backend: a few, leaving a core for the window,
 *  where the page may share memory between them. */
export function modelThreads(): number {
  if (typeof crossOriginIsolated === "undefined" || !crossOriginIsolated) return 1;
  return Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
}

function openWorker(): WorkerLike {
  return new Worker(new URL("./model-worker.ts", import.meta.url), { type: "module", name: "Safelight image models" });
}

function unavailable(name: string, reasons: Extract<ModelWorkerReply, { kind: "unavailable" }>["reasons"], restart: boolean): Error {
  const detail = reasons.map((r) => r.reason).join("; ");
  const cardOnly = reasons.length > 0 && reasons.every((r) => r.backend === "webgpu");
  if (cardOnly && restart)
    return new Error(`“${name}” needs the graphics card, which Safelight starts for it from the next launch. Restart Safelight to use it.`);
  if (cardOnly)
    return new Error(`“${name}” needs a graphics card Safelight can use, and none could run it here (${detail}).`);
  const labelled = reasons.map((r) => `${BACKEND_NAMES[r.backend]}: ${r.reason}`).join("; ");
  return new Error(`“${name}” couldn't start on this computer (${labelled}).`);
}

export class ModelRunner {
  private worker: WorkerLike | null = null;
  private readonly loaded = new Set<string>();
  private readonly refused = new Map<string, Error>();
  private queue: Promise<unknown> = Promise.resolve();
  private idle: ReturnType<typeof setTimeout> | null = null;
  private next = 1;
  private readonly open: () => WorkerLike;
  private readonly times: RunnerTimes;
  private readonly threads: number;
  private readonly graphicsCard: RunnerOptions["graphicsCard"];

  constructor(options: RunnerOptions = {}) {
    this.open = options.open ?? openWorker;
    this.times = options.times ?? RUNNER_TIMES;
    this.threads = options.threads ?? modelThreads();
    this.graphicsCard = options.graphicsCard;
  }

  /** Whether a restart brings the graphics card, once Safelight has heard
   *  whether the model found it. */
  private async tellGraphicsCard(found: boolean | undefined): Promise<boolean> {
    if (found === undefined || !this.graphicsCard) return false;
    try {
      return (await this.graphicsCard(found)).restart;
    } catch {
      return false;
    }
  }

  private stop(): void {
    this.worker?.terminate();
    this.worker = null;
    this.loaded.clear();
  }

  /** One request's answer, or the reason there is none; the worker is ended
   *  when it crashes or takes longer than `ms`. */
  private ask(worker: WorkerLike, request: ModelWorkerRequest, transfer: Transferable[], ms: number, late: string, name: string): Promise<ModelWorkerReply> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.stop();
        reject(new Error(late));
      }, ms);
      worker.onmessage = ({ data }) => {
        if (request.kind === "run" && "id" in data && data.id !== request.id) return;
        clearTimeout(timer);
        resolve(data);
      };
      worker.onerror = (e) => {
        clearTimeout(timer);
        e.preventDefault?.();
        this.stop();
        reject(new Error(`“${name}” stopped: ${e.message || "its worker ended"}`));
      };
      worker.postMessage(request, transfer);
    });
  }

  private async ensureLoaded(model: CheckedModel, load: () => Promise<ArrayBuffer>): Promise<WorkerLike> {
    const refused = this.refused.get(model.sha256);
    if (refused) throw refused;
    this.worker ??= this.open();
    const worker = this.worker;
    if (this.loaded.has(model.sha256)) return worker;
    this.loaded.clear();
    const bytes = await load();
    const answer = await this.ask(
      worker,
      { kind: "load", key: model.sha256, bytes, backends: model.backends, threads: this.threads },
      [bytes],
      this.times.loadMs,
      `“${model.name}” took too long to start.`,
      model.name,
    );
    const restart = answer.kind === "loaded" || answer.kind === "unavailable" ? await this.tellGraphicsCard(answer.card) : false;
    if (answer.kind === "unavailable") {
      const error = unavailable(model.name, answer.reasons, restart);
      this.refused.set(model.sha256, error);
      throw error;
    }
    if (answer.kind !== "loaded") throw new Error(`“${model.name}” couldn't start.`);
    this.loaded.add(model.sha256);
    return worker;
  }

  private async runNow(model: CheckedModel, load: () => Promise<ArrayBuffer>, frame: ModelFrame): Promise<Raster> {
    const worker = await this.ensureLoaded(model, load);
    const rgba = frame.rgba.slice();
    const { inputSize, mean, std, activation } = model;
    const answer = await this.ask(
      worker,
      { kind: "run", id: this.next++, key: model.sha256, reading: { inputSize, mean, std, activation }, rgba, width: frame.width, height: frame.height },
      [rgba.buffer],
      this.times.runMs,
      `“${model.name}” took too long to read the photo.`,
      model.name,
    );
    if (answer.kind === "error") throw new Error(`“${model.name}” couldn't read the photo: ${answer.message}.`);
    if (answer.kind !== "mask") throw new Error(`“${model.name}” couldn't read the photo.`);
    return { width: answer.width, height: answer.height, data: answer.data };
  }

  /** What `model` finds in `frame`: its mask at the frame's size. `load` reads
   *  the model's file, when the worker doesn't hold it yet. */
  run(model: CheckedModel, load: () => Promise<ArrayBuffer>, frame: ModelFrame): Promise<Raster> {
    const job = this.queue.then(async () => {
      if (this.idle) clearTimeout(this.idle);
      try {
        return await this.runNow(model, load, frame);
      } finally {
        this.idle = setTimeout(() => this.stop(), this.times.idleMs);
      }
    });
    this.queue = job.catch(() => undefined);
    return job;
  }

  /** Ends the worker; the next run starts another. */
  dispose(): void {
    if (this.idle) clearTimeout(this.idle);
    this.stop();
  }
}
