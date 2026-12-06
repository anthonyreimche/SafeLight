// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Messages between the window and the image models' worker (model-worker.ts).

import type { ImageModelBackend, ImageModelSpec } from "@/extensions/api/image-models";
import type { Triple } from "./spec";

/** How a model reads a photo and what is made of its answer. */
export interface ModelReading {
  inputSize: number;
  mean: Triple;
  std: Triple;
  activation: ImageModelSpec["activation"];
}

/** A "load" lets go of the model the worker held before: it holds one. */
export type ModelWorkerRequest =
  | { kind: "load"; key: string; bytes: ArrayBuffer; backends: readonly ImageModelBackend[]; threads: number }
  | { kind: "run"; id: number; key: string; reading: ModelReading; rgba: Uint8ClampedArray; width: number; height: number };

/** `card`, where the model may run on the graphics card: whether WebGPU found one. */
export type ModelWorkerReply =
  | { kind: "loaded"; key: string; backend: ImageModelBackend; ms: number; card?: boolean }
  /** No backend the model may use could start it: why, per backend tried. */
  | { kind: "unavailable"; key: string; reasons: { backend: ImageModelBackend; reason: string }[]; card?: boolean }
  | { kind: "mask"; id: number; width: number; height: number; data: Uint8Array; ms: number }
  | { kind: "error"; id: number; message: string };
