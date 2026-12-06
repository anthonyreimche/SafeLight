// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The image models' worker as the window drives it: started at the first run,
// each model handed over once and kept, one run at a time, ended after a
// minute without work or when it stops answering, and every failure worded
// for the person, naming the model.
// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { ModelRunner, type RunnerTimes, type WorkerLike } from "./runner";
import { checkedModel } from "./spec";
import type { ModelWorkerReply, ModelWorkerRequest } from "./worker-protocol";

type Behaviour = (req: ModelWorkerRequest, worker: FakeWorker) => void;

class FakeWorker implements WorkerLike {
  onmessage: ((e: MessageEvent<ModelWorkerReply>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  terminated = false;
  readonly requests: ModelWorkerRequest[] = [];
  private readonly behave: Behaviour;
  constructor(behave: Behaviour) {
    this.behave = behave;
  }
  postMessage(req: ModelWorkerRequest): void {
    this.requests.push(req);
    this.behave(req, this);
  }
  answer(reply: ModelWorkerReply): void {
    queueMicrotask(() => this.onmessage?.(new MessageEvent("message", { data: reply })));
  }
  terminate(): void {
    this.terminated = true;
  }
}

const TIMES: RunnerTimes = { loadMs: 1_000, runMs: 2_000, idleMs: 60_000 };
const MODEL = checkedModel({
  url: "https://huggingface.co/m/resolve/abc/model.onnx",
  sha256: "d39b897ceb16ae654c1731f3dba0cf9b368d9cae74b5a57459b455cc8bfec402",
  name: "Subject model",
  inputSize: 1024,
  mean: [0.485, 0.456, 0.406],
  std: [0.229, 0.224, 0.225],
  activation: "sigmoid",
  backends: ["webgpu"],
});
const FRAME = { rgba: new Uint8ClampedArray(4 * 8 * 4), width: 8, height: 4, final: true };

const works: Behaviour = (req, w) => {
  if (req.kind === "load") w.answer({ kind: "loaded", key: req.key, backend: "webgpu", ms: 5 });
  else w.answer({ kind: "mask", id: req.id, width: 8, height: 4, data: new Uint8Array(32).fill(9), ms: 7 });
};

function runner(behaviours: Behaviour[]) {
  const workers: FakeWorker[] = [];
  const load = vi.fn(async () => new ArrayBuffer(4));
  const r = new ModelRunner({
    times: TIMES,
    threads: 1,
    open: () => {
      const w = new FakeWorker(behaviours[Math.min(workers.length, behaviours.length - 1)]);
      workers.push(w);
      return w;
    },
  });
  return { r, workers, load };
}

afterEach(() => vi.useRealTimers());

describe("ModelRunner", () => {
  it("starts the worker at the first run, hands the model over once and keeps it", async () => {
    const { r, workers, load } = runner([works]);
    await expect(r.run(MODEL, load, FRAME)).resolves.toEqual({ width: 8, height: 4, data: new Uint8Array(32).fill(9) });
    await r.run(MODEL, load, FRAME);
    expect(workers).toHaveLength(1);
    expect(load).toHaveBeenCalledTimes(1);
    expect(workers[0].requests.map((q) => q.kind)).toEqual(["load", "run", "run"]);
    const loadRequest = workers[0].requests[0] as Extract<ModelWorkerRequest, { kind: "load" }>;
    expect(loadRequest).toMatchObject({ key: MODEL.sha256, backends: ["webgpu"], threads: 1 });
  });

  it("holds one model at a time: another model's load lets the first go, and it is handed over again", async () => {
    const { r, workers, load } = runner([works]);
    const SKY = checkedModel({ ...MODEL, sha256: "a".repeat(64), name: "Sky model" });
    await r.run(MODEL, load, FRAME);
    await r.run(SKY, load, FRAME);
    await r.run(MODEL, load, FRAME);
    expect(load).toHaveBeenCalledTimes(3);
    expect(workers[0].requests.filter((q) => q.kind === "load").map((q) => q.key)).toEqual([MODEL.sha256, SKY.sha256, MODEL.sha256]);
  });

  it("runs one at a time", async () => {
    const pending: (() => void)[] = [];
    const slow: Behaviour = (req, w) => {
      if (req.kind === "load") return works(req, w);
      pending.push(() => works(req, w));
    };
    const { r, workers, load } = runner([slow]);
    const a = r.run(MODEL, load, FRAME);
    const b = r.run(MODEL, load, FRAME);
    await vi.waitFor(() => expect(pending).toHaveLength(1));
    pending.shift()!();
    await a;
    await vi.waitFor(() => expect(pending).toHaveLength(1));
    pending.shift()!();
    await b;
    expect(workers[0].requests.filter((q) => q.kind === "run")).toHaveLength(2);
  });

  it("says the model needs a graphics card when none could run it, and doesn't try again", async () => {
    const none: Behaviour = (req, w) => {
      if (req.kind === "load") w.answer({ kind: "unavailable", key: req.key, reasons: [{ backend: "webgpu", reason: "no graphics card could be used" }] });
    };
    const { r, load } = runner([none]);
    await expect(r.run(MODEL, load, FRAME)).rejects.toThrow("“Subject model” needs a graphics card Safelight can use, and none could run it here (no graphics card could be used).");
    await expect(r.run(MODEL, load, FRAME)).rejects.toThrow("graphics card");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("tells Safelight whether the graphics card was found, for the next launch", async () => {
    const found: Behaviour = (req, w) => {
      if (req.kind === "load") w.answer({ kind: "loaded", key: req.key, backend: "webgpu", ms: 5, card: true });
      else works(req, w);
    };
    const graphicsCard = vi.fn(async () => ({ restart: false }));
    const r = new ModelRunner({ times: TIMES, threads: 1, open: () => new FakeWorker(found), graphicsCard });
    await r.run(MODEL, vi.fn(async () => new ArrayBuffer(4)), FRAME);
    expect(graphicsCard.mock.calls).toEqual([[true]]);
  });

  it("says to restart when the next launch starts the graphics card for the model", async () => {
    const none: Behaviour = (req, w) => {
      if (req.kind === "load")
        w.answer({ kind: "unavailable", key: req.key, card: false, reasons: [{ backend: "webgpu", reason: "no graphics card could be used" }] });
    };
    const graphicsCard = vi.fn(async () => ({ restart: true }));
    const r = new ModelRunner({ times: TIMES, threads: 1, open: () => new FakeWorker(none), graphicsCard });
    await expect(r.run(MODEL, vi.fn(async () => new ArrayBuffer(4)), FRAME)).rejects.toThrow(
      "“Subject model” needs the graphics card, which Safelight starts for it from the next launch. Restart Safelight to use it.",
    );
    expect(graphicsCard.mock.calls).toEqual([[false]]);
  });

  it("words a missing graphics card as before when telling Safelight fails", async () => {
    const none: Behaviour = (req, w) => {
      if (req.kind === "load")
        w.answer({ kind: "unavailable", key: req.key, card: false, reasons: [{ backend: "webgpu", reason: "no graphics card could be used" }] });
    };
    const graphicsCard = vi.fn(async () => Promise.reject(new Error("no bridge")));
    const r = new ModelRunner({ times: TIMES, threads: 1, open: () => new FakeWorker(none), graphicsCard });
    await expect(r.run(MODEL, vi.fn(async () => new ArrayBuffer(4)), FRAME)).rejects.toThrow("needs a graphics card Safelight can use");
  });

  it("says why the model wouldn't start on the processor", async () => {
    const none: Behaviour = (req, w) => {
      if (req.kind === "load") w.answer({ kind: "unavailable", key: req.key, reasons: [{ backend: "wasm", reason: "std::bad_alloc" }] });
    };
    const { r, load } = runner([none]);
    await expect(r.run(checkedModel({ ...MODEL, backends: ["wasm"] }), load, FRAME)).rejects.toThrow(
      "“Subject model” couldn't start on this computer (processor: std::bad_alloc).",
    );
  });

  it("says why a run failed, and runs the next", async () => {
    let first = true;
    const flaky: Behaviour = (req, w) => {
      if (req.kind === "run" && first) {
        first = false;
        return w.answer({ kind: "error", id: req.id, message: "out of memory" });
      }
      works(req, w);
    };
    const { r, load } = runner([flaky]);
    await expect(r.run(MODEL, load, FRAME)).rejects.toThrow("“Subject model” couldn't read the photo: out of memory.");
    await expect(r.run(MODEL, load, FRAME)).resolves.toMatchObject({ width: 8 });
  });

  it("ends a worker that stopped, and starts another with the model handed over again", async () => {
    const crashes: Behaviour = (req, w) => {
      if (req.kind === "load") return works(req, w);
      queueMicrotask(() => w.onerror?.(new ErrorEvent("error", { message: "worker died" })));
    };
    const { r, workers, load } = runner([crashes, works]);
    await expect(r.run(MODEL, load, FRAME)).rejects.toThrow("“Subject model” stopped: worker died");
    expect(workers[0].terminated).toBe(true);
    await expect(r.run(MODEL, load, FRAME)).resolves.toMatchObject({ width: 8 });
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("ends a run that takes too long", async () => {
    vi.useFakeTimers();
    const silent: Behaviour = (req, w) => {
      if (req.kind === "load") works(req, w);
    };
    const { r, workers, load } = runner([silent]);
    const pending = r.run(MODEL, load, FRAME);
    const caught = pending.catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(TIMES.runMs + 10);
    await expect(caught).resolves.toMatchObject({ message: "“Subject model” took too long to read the photo." });
    expect(workers[0].terminated).toBe(true);
  });

  it("ends the worker after a minute without work", async () => {
    vi.useFakeTimers();
    const { r, workers, load } = runner([works]);
    await r.run(MODEL, load, FRAME);
    await vi.advanceTimersByTimeAsync(TIMES.idleMs + 10);
    expect(workers[0].terminated).toBe(true);
    await r.run(MODEL, load, FRAME);
    expect(workers).toHaveLength(2);
  });
});
