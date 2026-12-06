// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A model as an extension names it to api.imageModels, checked before
// anything runs: a mistake is a TypeError naming the field.

import { describe, expect, it } from "vitest";
import { checkedModel } from "./spec";
import type { ImageModelSpec } from "@/extensions/api/image-models";

const MODEL: ImageModelSpec = {
  url: "https://huggingface.co/m/resolve/abc/model.onnx",
  sha256: "D39B897CEB16AE654C1731F3DBA0CF9B368D9CAE74B5A57459B455CC8BFEC402",
  bytes: 114_538_221,
  name: "Subject model",
  inputSize: 1024,
  mean: [0.485, 0.456, 0.406],
  std: [0.229, 0.224, 0.225],
  activation: "sigmoid",
  backends: ["webgpu"],
};

describe("checkedModel", () => {
  it("keeps a good spec, the hash in lower case, every backend tried when none is named", () => {
    const checked = checkedModel(MODEL);
    expect(checked.sha256).toBe(MODEL.sha256.toLowerCase());
    expect(checked.backends).toEqual(["webgpu"]);
    expect(checkedModel({ ...MODEL, backends: undefined }).backends).toEqual(["webgpu", "wasm"]);
    expect(checked.mean).toEqual([0.485, 0.456, 0.406]);
  });

  it.each([
    ["inputSize", { inputSize: 32 }],
    ["inputSize", { inputSize: 1024.5 }],
    ["mean", { mean: [0.5, 0.5] }],
    ["std", { std: [0.2, 0, 0.2] }],
    ["std", { std: [0.2, Number.NaN, 0.2] }],
    ["activation", { activation: "softmax" }],
    ["backends", { backends: [] }],
    ["backends", { backends: ["webgl"] }],
    ["sha256", { sha256: "abc" }],
    ["url", { url: "http://huggingface.co/m" }],
    ["name", { name: "" }],
  ])("refuses a bad %s", (name, patch) => {
    // A spec comes from an extension's code at runtime: any field can be wrong.
    const bad = { ...MODEL, ...patch } as ImageModelSpec;
    expect(() => checkedModel(bad)).toThrow(TypeError);
    expect(() => checkedModel(bad)).toThrow(name);
  });
});
