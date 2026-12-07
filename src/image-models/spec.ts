// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A model as an extension names it to api.imageModels, checked before anything
// runs.

import type { ImageModelBackend, ImageModelSpec } from "@/extensions/api/image-models";
import { checkedSpec } from "@/extensions/cached-file";

export const MIN_INPUT_SIZE = 64;
export const MAX_INPUT_SIZE = 2048;
const BACKENDS: readonly ImageModelBackend[] = ["webgpu", "wasm"];
const ACTIVATIONS = new Set<string>(["sigmoid", "linear", "stretch"]);

export type Triple = readonly [number, number, number];

export interface CheckedModel {
  url: string;
  sha256: string;
  bytes?: number;
  name: string;
  inputSize: number;
  mean: Triple;
  std: Triple;
  activation: ImageModelSpec["activation"];
  backends: readonly ImageModelBackend[];
}

function triple(value: unknown, field: string, positive: boolean): Triple {
  const ok =
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((v) => typeof v === "number" && Number.isFinite(v) && (!positive || v > 0));
  if (!ok) throw new TypeError(`An image model's ${field} must be three finite numbers${positive ? " above 0" : ""}.`);
  return [value[0], value[1], value[2]];
}

/** `model` checked, its hash in lower case and its backends filled in; throws
 *  a TypeError naming the field that is wrong. */
export function checkedModel(model: ImageModelSpec): CheckedModel {
  const file = checkedSpec(model);
  const { inputSize, activation, backends } = model;
  if (!Number.isInteger(inputSize) || inputSize < MIN_INPUT_SIZE || inputSize > MAX_INPUT_SIZE)
    throw new TypeError(`An image model's inputSize must be a whole number from ${MIN_INPUT_SIZE} to ${MAX_INPUT_SIZE}.`);
  if (!ACTIVATIONS.has(activation)) throw new TypeError(`An image model's activation must be "sigmoid", "linear" or "stretch".`);
  const tried = backends ?? BACKENDS;
  if (!Array.isArray(tried) || tried.length === 0 || !tried.every((b) => BACKENDS.includes(b)))
    throw new TypeError(`An image model's backends must name "webgpu", "wasm" or both.`);
  return {
    ...file,
    inputSize,
    mean: triple(model.mean, "mean", false),
    std: triple(model.std, "std", true),
    activation,
    backends: [...new Set(tried)],
  };
}
