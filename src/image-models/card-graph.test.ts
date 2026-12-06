// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A model rewritten in memory so the graphics card backend runs it whole: a
// Split or Concat that reads or writes more tensors than a card's shader takes
// at once (16 storage buffers on many) becomes a tree of smaller ones, and a
// Sum, which the backend leaves to the processor, a chain of Adds. Each gives
// the same answer: checked by running both through ONNX Runtime's processor
// backend.

import { readFileSync } from "node:fs";
import * as ort from "onnxruntime-web";
import { beforeAll, describe, expect, it } from "vitest";
import { addsForSums, limitFanOut } from "./card-graph";
import { fieldsOf, text } from "./onnx";

type Field = [number, number | Uint8Array | string];
const enc = new TextEncoder();

function varint(v: number): number[] {
  const out: number[] = [];
  while (v >= 0x80) {
    out.push((v & 0x7f) | 0x80);
    v = Math.floor(v / 128);
  }
  out.push(v);
  return out;
}

function message(fields: Field[]): Uint8Array {
  const out: number[] = [];
  for (const [n, v] of fields) {
    if (typeof v === "number") out.push(...varint(n << 3), ...varint(v));
    else {
      const bytes = typeof v === "string" ? enc.encode(v) : v;
      out.push(...varint((n << 3) | 2), ...varint(bytes.length), ...bytes);
    }
  }
  return Uint8Array.from(out);
}

const FLOAT = 1;
const INT64 = 7;
const ROWS = 9;

const int64s = (values: number[]) => new Uint8Array(BigInt64Array.from(values.map(BigInt)).buffer);
const typed = (name: string, dims: number[]) =>
  message([[1, name], [2, message([[1, message([[1, FLOAT], [2, message(dims.map((d) => [1, message([[1, d]])] as Field))]])]])]]);
const intAttr = (name: string, value: number) => message([[1, name], [3, value], [20, 2]]);
const node = (op: string, name: string, inputs: string[], outputs: string[], attrs: Uint8Array[] = []) =>
  message([...inputs.map((i) => [1, i] as Field), ...outputs.map((o) => [2, o] as Field), [3, name], [4, op], ...attrs.map((a) => [5, a] as Field)]);

/** x (9 × 2) split into its rows, one Split from a Constant's sizes and one
 *  from an initializer's, then put back together in reverse order. */
function model(): Uint8Array {
  const rows = Array.from({ length: ROWS }, (_, i) => `r${i}`);
  const halves = Array.from({ length: ROWS }, (_, i) => `h${i}`);
  const sizes = message([[1, ROWS], [2, INT64], [9, int64s(new Array(ROWS).fill(1))]]);
  const constant = node("Constant", "sizes", [], ["split_sizes"], [message([[1, "value"], [5, sizes], [20, 4]])]);
  const split = node("Split", "split", ["x", "split_sizes"], rows, [intAttr("axis", 0)]);
  const cols = message([[1, 2], [2, INT64], [8, "col_sizes"], [9, int64s([1, 1])]]);
  const splits = rows.map((r, i) => node("Split", `cols${i}`, [r, "col_sizes"], [`${r}a`, halves[i]], [intAttr("axis", 1)]));
  const concat = node("Concat", "concat", [...halves].reverse(), ["y"], [intAttr("axis", 0)]);
  const graph = message([
    [1, constant],
    [1, split],
    ...splits.map((s) => [1, s] as Field),
    [1, concat],
    [2, "g"],
    [5, cols],
    [11, typed("x", [ROWS, 2])],
    [12, typed("y", [ROWS, 1])],
  ]);
  return message([[1, 8], [7, graph], [8, message([[1, ""], [2, 17]])]]);
}

/** The widest Split or Concat: its inputs and outputs. */
function widest(bytes: Uint8Array): number {
  const graph = fieldsOf(fieldsOf(bytes).find((f) => f.n === 7)!.bytes);
  let most = 0;
  for (const f of graph.filter((g) => g.n === 1)) {
    const parts = fieldsOf(f.bytes);
    const op = text.decode(parts.find((p) => p.n === 4)!.bytes);
    if (op === "Split" || op === "Concat") most = Math.max(most, parts.filter((p) => p.n === 1 || p.n === 2).length);
  }
  return most;
}

async function run(bytes: Uint8Array): Promise<number[]> {
  const session = await ort.InferenceSession.create(bytes, { executionProviders: ["wasm"] });
  const x = new ort.Tensor("float32", Float32Array.from({ length: ROWS * 2 }, (_, i) => i), [ROWS, 2]);
  const { y } = await session.run({ x });
  await session.release();
  return [...(y.data as Float32Array)];
}

beforeAll(() => {
  ort.env.wasm.wasmBinary = readFileSync("node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm");
  ort.env.wasm.numThreads = 1;
});

describe("limitFanOut", () => {
  it("keeps every Split and Concat within the card's buffers, with the same answer", async () => {
    const original = model();
    const limited = limitFanOut(original, 4);
    expect(widest(original)).toBe(ROWS + 2);
    expect(widest(limited)).toBeLessThanOrEqual(4);
    const want = Array.from({ length: ROWS }, (_, i) => 2 * (ROWS - 1 - i) + 1);
    await expect(run(original)).resolves.toEqual(want);
    await expect(run(limited)).resolves.toEqual(want);
  });

  it("hands back a model that fits as it is", () => {
    const original = model();
    expect(limitFanOut(original, 16)).toBe(original);
  });
});

/** x + 2x + 3x + 4x through one Sum, as a deformable convolution adds its
 *  four corners. */
function sumModel(): Uint8Array {
  const scaled = [1, 2, 3, 4].map((k) => {
    const c = message([[1, 1], [2, FLOAT], [8, `k${k}`], [9, new Uint8Array(new Float32Array([k]).buffer)]]);
    return { init: c, node: node("Mul", `mul${k}`, ["x", `k${k}`], [`x${k}`]) };
  });
  const sum = node("Sum", "sum", scaled.map((_, i) => `x${i + 1}`), ["y"]);
  const graph = message([
    ...scaled.map((s) => [1, s.node] as Field),
    [1, sum],
    [2, "g"],
    ...scaled.map((s) => [5, s.init] as Field),
    [11, typed("x", [ROWS, 2])],
    [12, typed("y", [ROWS, 2])],
  ]);
  return message([[1, 8], [7, graph], [8, message([[1, ""], [2, 17]])]]);
}

const ops = (bytes: Uint8Array) =>
  fieldsOf(fieldsOf(bytes).find((f) => f.n === 7)!.bytes)
    .filter((f) => f.n === 1)
    .map((f) => text.decode(fieldsOf(f.bytes).find((p) => p.n === 4)!.bytes));

async function runSum(bytes: Uint8Array): Promise<number[]> {
  const session = await ort.InferenceSession.create(bytes, { executionProviders: ["wasm"] });
  const x = new ort.Tensor("float32", Float32Array.from({ length: ROWS * 2 }, (_, i) => i), [ROWS, 2]);
  const { y } = await session.run({ x });
  await session.release();
  return [...(y.data as Float32Array)];
}

describe("addsForSums", () => {
  it("adds a Sum's inputs one at a time, with the same answer", async () => {
    const original = sumModel();
    const chained = addsForSums(original);
    expect(ops(chained)).toEqual(["Mul", "Mul", "Mul", "Mul", "Add", "Add", "Add"]);
    const want = Array.from({ length: ROWS * 2 }, (_, i) => 10 * i);
    await expect(runSum(original)).resolves.toEqual(want);
    await expect(runSum(chained)).resolves.toEqual(want);
  });

  it("hands back a model with no Sum untouched", () => {
    const original = model();
    expect(addsForSums(original)).toBe(original);
  });
});
