// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// @vitest-environment node

// The real half-float subject model (BiRefNet-lite), run as downloaded, as
// upcastFloat16 makes it for the processor, and as fitForCard then makes it
// for the graphics card, on ONNX Runtime's processor backend: each answers
// alike: the rewrites to the bit, the half floats within their rounding.
// Opt-in, since it needs the 114 MB model file; the verbose reporter shows the
// differences and timings it prints:
//   SAFELIGHT_SUBJECT_MODEL=<path> npx vitest run src/image-models/real-model.test.ts --reporter=verbose
// The whole graph at 1024 px is past the processor backend's 4 GB in Node, and
// its deformable convolutions fix that size, so each test runs the graph cut
// back to inner tensors: all of it but decoder block 1's 7 × 7 deformable
// branch (a 64 × 1792 × 1792 tensor per corner) and the few layers after it.

import { existsSync, readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import * as ort from "onnxruntime-web";
import { beforeAll, describe, expect, it } from "vitest";
import { halfToFloat32 } from "@/raw/half-float";
import { fitForCard } from "./card-graph";
import { upcastFloat16 } from "./float16";
import { modelInput } from "./maths";
import { GRAPH, MODEL, WIRE_BYTES, encode, fieldsOf, text, type Field } from "./onnx";

const FILE = process.env.SAFELIGHT_SUBJECT_MODEL;
const SIZE = 1024;
const CARD_BUFFERS = 16;
/** How far the half floats may stray: their mean difference over the full
 *  floats' mean magnitude. */
const HALF_TOLERANCE = 0.01;
/** How far a rewrite for the card may stray, which only reorders sums. */
const CARD_TOLERANCE = 1e-5;
const NODE_IO = { input: 1, output: 2, opType: 4 } as const;
const NAMED = { valueInfo: 1, tensor: 8 } as const;

const strings = (fields: readonly Field[], n: number) => fields.filter((f) => f.n === n).map((f) => text.decode(f.bytes));
const nameOf = (bytes: Uint8Array, n: number) => strings(fieldsOf(bytes), n)[0] ?? "";

/** `model` cut back to the nodes `outputs` need, with `outputs` its only
 *  outputs, typed as the model's value_info types them. */
function prefix(model: Uint8Array, outputs: readonly string[]): Uint8Array {
  const top = fieldsOf(model);
  const graphAt = top.findIndex((f) => f.n === MODEL.graph);
  const graph = fieldsOf(top[graphAt].bytes);
  const nodes = graph.filter((f) => f.n === GRAPH.node).map((f) => fieldsOf(f.bytes));
  const producer = new Map<string, number>();
  nodes.forEach((node, i) => strings(node, NODE_IO.output).forEach((o) => producer.set(o, i)));
  const needed = new Set<string>();
  const kept = new Set<number>();
  const pending = [...outputs];
  for (let name = pending.pop(); name !== undefined; name = pending.pop()) {
    if (needed.has(name)) continue;
    needed.add(name);
    const at = producer.get(name);
    if (at === undefined || kept.has(at)) continue;
    kept.add(at);
    pending.push(...strings(nodes[at], NODE_IO.input).filter((i) => i !== ""));
  }
  const typed = new Map<string, Uint8Array>();
  let nodeAt = 0;
  const cut = graph.filter((f) => {
    if (f.n === GRAPH.node) return kept.has(nodeAt++);
    if (f.n === GRAPH.initializer) return needed.has(nameOf(f.bytes, NAMED.tensor));
    if (f.n === GRAPH.input) return needed.has(nameOf(f.bytes, NAMED.valueInfo));
    if (f.n === GRAPH.output) return false;
    if (f.n === GRAPH.valueInfo) {
      const name = nameOf(f.bytes, NAMED.valueInfo);
      if (outputs.includes(name)) typed.set(name, f.bytes);
      return needed.has(name) && !outputs.includes(name);
    }
    return true;
  });
  const declared = outputs.map((name): Field => {
    const own = graph.find((f) => f.n === GRAPH.output && nameOf(f.bytes, NAMED.valueInfo) === name);
    const bytes = typed.get(name) ?? own?.bytes ?? encode([{ n: NAMED.valueInfo, wire: WIRE_BYTES, bytes: new TextEncoder().encode(name) }]);
    return { n: GRAPH.output, wire: WIRE_BYTES, bytes };
  });
  const out = [...top];
  out[graphAt] = { ...top[graphAt], bytes: encode([...cut, ...declared]) };
  return encode(out);
}

/** How many of each operator `model` runs. */
function opCounts(model: Uint8Array): Map<string, number> {
  const graph = fieldsOf(fieldsOf(model).find((f) => f.n === MODEL.graph)?.bytes ?? new Uint8Array());
  const counts = new Map<string, number>();
  for (const f of graph.filter((g) => g.n === GRAPH.node)) {
    const op = nameOf(f.bytes, NODE_IO.opType);
    counts.set(op, (counts.get(op) ?? 0) + 1);
  }
  return counts;
}

/** The most tensors a Split or Concat of `model` reads and writes. */
function widest(model: Uint8Array): number {
  const graph = fieldsOf(fieldsOf(model).find((f) => f.n === MODEL.graph)?.bytes ?? new Uint8Array());
  let most = 0;
  for (const f of graph.filter((g) => g.n === GRAPH.node)) {
    const node = fieldsOf(f.bytes);
    const op = strings(node, NODE_IO.opType)[0];
    if (op === "Split" || op === "Concat") most = Math.max(most, node.filter((p) => p.n === NODE_IO.input || p.n === NODE_IO.output).length);
  }
  return most;
}

/** A seeded stand-in for a photo: a lit disc on a graded sky, with grain. */
function photo(size: number): Uint8ClampedArray {
  let seed = 0x5eed;
  const grain = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed / 2 ** 32 - 0.5) * 16;
  };
  const rgba = new Uint8ClampedArray(4 * size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const r2 = (u - 0.5) ** 2 + (v - 0.55) ** 2;
      const lit = 1 - 1.5 * Math.hypot(u - 0.42, v - 0.45);
      const colour = r2 < 0.07 ? [200 * lit + 40, 140 * lit + 30, 90 * lit + 20] : [90 + 80 * v, 130 + 60 * v, 200 - 60 * v];
      const at = 4 * (y * size + x);
      for (let c = 0; c < 3; c++) rgba[at + c] = colour[c] + grain();
      rgba[at + 3] = 255;
    }
  }
  return rgba;
}

function floats(tensor: ort.Tensor): Float32Array {
  const { data } = tensor;
  if (data instanceof Float32Array) return data.slice();
  if (tensor.type === "float16" && data instanceof Uint16Array) return halfToFloat32(data);
  throw new Error(`the model answers in ${tensor.type}`);
}

interface Answer {
  values: Float32Array[];
  createMs: number;
  runMs: number;
}

async function answer(model: Uint8Array, input: Float32Array, outputs: readonly string[]): Promise<Answer> {
  const t0 = performance.now();
  const session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"], logSeverityLevel: 3 });
  const t1 = performance.now();
  const tensor = new ort.Tensor("float32", input, [1, 3, SIZE, SIZE]);
  const result = await session.run({ [session.inputNames[0]]: tensor });
  const t2 = performance.now();
  const values = outputs.map((name) => floats(result[name]));
  for (const t of Object.values(result)) t.dispose();
  await session.release();
  return { values, createMs: Math.round(t1 - t0), runMs: Math.round(t2 - t1) };
}

interface Difference {
  max: number;
  mean: number;
  /** The reference's mean magnitude, for reading the two above. */
  scale: number;
  nans: number;
}

function difference(want: Float32Array, got: Float32Array): Difference {
  let max = 0;
  let sum = 0;
  let scale = 0;
  let nans = 0;
  let counted = 0;
  for (let i = 0; i < want.length; i++) {
    if (!Number.isFinite(want[i]) || !Number.isFinite(got[i])) {
      nans++;
      continue;
    }
    const d = Math.abs(want[i] - got[i]);
    max = Math.max(max, d);
    sum += d;
    scale += Math.abs(want[i]);
    counted++;
  }
  return { max, mean: sum / Math.max(1, counted), scale: scale / Math.max(1, counted), nans };
}

const shown = (d: Difference) => `max ${d.max.toExponential(2)}, mean ${d.mean.toExponential(2)} (mean |value| ${d.scale.toExponential(2)}, non-finite ${d.nans})`;

/** Where the graph is cut, from its first layers to the last that fit. */
const CUTS: { label: string; outputs: string[] }[] = [
  { label: "the decoder's patch Concats (32-way Splits, 1024-input Concat)", outputs: ["/decoder/Concat_output_0", "/decoder/Concat_7_output_0", "/decoder/Concat_14_output_0", "/decoder/Concat_21_output_0"] },
  { label: "the backbone's four stages", outputs: ["/bb/Reshape_1_output_0", "/bb/Reshape_2_output_0", "/bb/Reshape_3_output_0", "/bb/Reshape_4_output_0"] },
  { label: "the squeeze module (four deformable-convolution Sums)", outputs: ["/squeeze_module/squeeze_module.0/conv_out/Conv_output_0"] },
  { label: "decoder block 4", outputs: ["/decoder/decoder_block4/conv_out/Conv_output_0"] },
  { label: "decoder block 3", outputs: ["/decoder/decoder_block3/conv_out/Conv_output_0"] },
  { label: "decoder block 2", outputs: ["/decoder/decoder_block2/conv_out/Conv_output_0"] },
  {
    label: "decoder block 1's first three branches",
    outputs: ["aspp1", "aspp_deforms.0", "aspp_deforms.1"].map((branch) => `/decoder/decoder_block1/dec_att/${branch}/relu/Relu_output_0`),
  },
];

describe.skipIf(!FILE || !existsSync(FILE))("the real subject model, rewritten", () => {
  let original: Uint8Array = new Uint8Array();
  let upcast: Uint8Array = new Uint8Array();
  let card: Uint8Array = new Uint8Array();
  let input: Float32Array = new Float32Array();

  beforeAll(() => {
    ort.env.wasm.wasmBinary = readFileSync("node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm");
    ort.env.wasm.numThreads = Math.min(8, availableParallelism());
    ort.env.logLevel = "error";
    original = new Uint8Array(readFileSync(FILE ?? ""));
    upcast = upcastFloat16(original);
    card = fitForCard(upcast, CARD_BUFFERS);
    input = modelInput(photo(SIZE), SIZE, SIZE, SIZE, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]);
  }, 300_000);

  for (const { label, outputs } of CUTS) {
    it(`answers alike up to ${label}`, async () => {
      const cuts = { original: prefix(original, outputs), upcast: prefix(upcast, outputs), card: prefix(card, outputs) };
      const ops = { original: opCounts(cuts.original), card: opCounts(cuts.card) };
      console.log(
        `${label}: ${[...ops.original.values()].reduce((a, b) => a + b, 0)} nodes; Sum ${ops.original.get("Sum") ?? 0} -> ${ops.card.get("Sum") ?? 0}, widest Split/Concat ${widest(cuts.original)} -> ${widest(cuts.card)}`,
      );
      const half = await answer(cuts.original, input, outputs);
      const full = await answer(cuts.upcast, input, outputs);
      const fitted = await answer(cuts.card, input, outputs);
      console.log(`  timings (create / run ms): original ${half.createMs} / ${half.runMs}, upcast ${full.createMs} / ${full.runMs}, fitForCard ${fitted.createMs} / ${fitted.runMs}`);
      outputs.forEach((name, i) => {
        const halfVsFull = difference(full.values[i], half.values[i]);
        const fullVsCard = difference(full.values[i], fitted.values[i]);
        console.log(`  ${name} (${full.values[i].length} values)\n    original vs upcast: ${shown(halfVsFull)}\n    upcast vs fitForCard: ${shown(fullVsCard)}`);
        expect(halfVsFull.nans).toBe(0);
        expect(halfVsFull.mean).toBeLessThanOrEqual(HALF_TOLERANCE * halfVsFull.scale);
        expect(fullVsCard.nans).toBe(0);
        expect(fullVsCard.max).toBeLessThanOrEqual(CARD_TOLERANCE);
      });
      expect(ops.card.get("Sum") ?? 0).toBe(0);
      expect(widest(cuts.card)).toBeLessThanOrEqual(CARD_BUFFERS);
    }, 1_800_000);
  }
});
