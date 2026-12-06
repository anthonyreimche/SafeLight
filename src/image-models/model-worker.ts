// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The image models' worker: ONNX Runtime Web's WebGPU build (MIT), which
// carries its processor backend too, loaded only when this worker starts. Each
// model is started on the first backend it may use that works here, and kept
// by its SHA-256 until another is loaded (one is held at a time) or the window
// ends the worker. A model kept in half floats
// is run in full floats: in half floats a model can overflow on some photos
// and answer nothing but NaN (BiRefNet-lite did on three of six test photos),
// and the processor's half-float kernels mostly convert anyway. For the card
// it is also rewritten so the card runs it whole (card-graph.ts).

import * as ort from "onnxruntime-web/webgpu";
import glueUrl from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url";
import type { ImageModelBackend } from "@/extensions/api/image-models";
import { fitForCard } from "./card-graph";
import { upcastFloat16 } from "./float16";
import { maskFromAnswer, modelInput } from "./maths";
import type { ModelWorkerReply, ModelWorkerRequest } from "./worker-protocol";

ort.env.wasm.wasmPaths = { mjs: glueUrl, wasm: wasmUrl };
ort.env.wasm.proxy = false;
// Its warnings (a constant it couldn't fold, a node left on the processor) are
// about the model, not the photo, and nothing the person can act on.
ort.env.logLevel = "error";
const SESSION = { logSeverityLevel: 3 } as const;

const sessions = new Map<string, ort.InferenceSession>();

const reply = (message: ModelWorkerReply, transfer: Transferable[] = []) => postMessage(message, { transfer });
const reasonOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Why the graphics card can't run a model, or how many tensors one of its
 *  shaders takes. */
async function graphicsCard(): Promise<{ buffers: number } | string> {
  if (!navigator.gpu) return "this computer offers no graphics card to programs here";
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) return "no graphics card could be used";
  return { buffers: adapter.limits.maxStorageBuffersPerShaderStage };
}

/** Lets go of every model but `key`'s, and the memory it holds. */
async function releaseAllBut(key: string): Promise<void> {
  for (const [held, session] of [...sessions]) {
    if (held === key) continue;
    sessions.delete(held);
    await session.release().catch(() => undefined);
  }
}

async function load(request: Extract<ModelWorkerRequest, { kind: "load" }>): Promise<void> {
  await releaseAllBut(request.key);
  const started = performance.now();
  ort.env.wasm.numThreads = request.threads;
  let upcast: Uint8Array | null = null;
  const full = () => (upcast ??= upcastFloat16(new Uint8Array(request.bytes)));
  const reasons: { backend: ImageModelBackend; reason: string }[] = [];
  let found: { card?: boolean } = {};
  for (const backend of request.backends) {
    try {
      if (backend === "webgpu") {
        const card = await graphicsCard();
        found = { card: typeof card !== "string" };
        if (typeof card === "string") {
          reasons.push({ backend, reason: card });
          continue;
        }
        const graph = fitForCard(full(), card.buffers);
        sessions.set(request.key, await ort.InferenceSession.create(graph, { ...SESSION, executionProviders: ["webgpu"] }));
      } else {
        sessions.set(request.key, await ort.InferenceSession.create(full(), { ...SESSION, executionProviders: ["wasm"] }));
      }
      reply({ kind: "loaded", key: request.key, backend, ms: Math.round(performance.now() - started), ...found });
      return;
    } catch (e) {
      reasons.push({ backend, reason: reasonOf(e) });
    }
  }
  reply({ kind: "unavailable", key: request.key, reasons, ...found });
}

/** The first plane of an output tensor. The model runs in full floats, so its
 *  answer is float32. */
function firstPlane(tensor: ort.Tensor): { data: Float32Array; width: number; height: number } {
  const { dims, data } = tensor;
  const width = dims[dims.length - 1];
  const height = dims.length > 1 ? dims[dims.length - 2] : 1;
  if (!(data instanceof Float32Array)) throw new Error(`the model answers in ${tensor.type}, not floats`);
  return { data: data.subarray(0, width * height), width, height };
}

async function run(request: Extract<ModelWorkerRequest, { kind: "run" }>): Promise<void> {
  const session = sessions.get(request.key);
  if (!session) throw new Error("the model isn't loaded");
  const started = performance.now();
  const { inputSize, mean, std, activation } = request.reading;
  const input = new ort.Tensor("float32", modelInput(request.rgba, request.width, request.height, inputSize, mean, std), [1, 3, inputSize, inputSize]);
  const outputs = await session.run({ [session.inputNames[0]]: input });
  const answer = outputs[session.outputNames[0]];
  const plane = firstPlane(answer);
  const mask = maskFromAnswer(plane.data, plane.width, plane.height, activation, request.rgba, request.width, request.height);
  for (const tensor of Object.values(outputs)) tensor.dispose();
  input.dispose();
  reply({ kind: "mask", id: request.id, ...mask, ms: Math.round(performance.now() - started) }, [mask.data.buffer]);
}

onmessage = (event: MessageEvent<ModelWorkerRequest>) => {
  const request = event.data;
  if (request.kind === "load") void load(request);
  else run(request).catch((e: unknown) => reply({ kind: "error", id: request.id, message: reasonOf(e) }));
};
