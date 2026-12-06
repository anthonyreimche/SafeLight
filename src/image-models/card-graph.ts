// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A model rewritten in memory so the graphics card backend runs it whole, each
// rewrite giving the same answer. A Split or Concat that reads and writes more
// tensors than a card's shader takes at once (maxStorageBuffersPerShaderStage,
// 16 on many cards) becomes a tree of smaller ones; a Split whose sizes aren't
// constant is left as it is. A Sum, which the backend leaves to the processor
// (moving its inputs there, past the processor's memory for a large model),
// becomes a chain of Adds, which run on the card.

import { GRAPH, MODEL, NODE, TENSOR, WIRE_BYTES, WIRE_VARINT, encode, fieldsOf, readVarint, text, varint, type Field } from "./onnx";

const INT64 = 7;
const NODE_IO = { input: 1, output: 2, name: 3 } as const;
const ATTRIBUTE_FIELDS = { name: 1, t: 5 } as const;
const TENSOR_FIELDS = { dims: 1, name: 8, int64Data: 7 } as const;

const encoder = new TextEncoder();
const bytesField = (n: number, value: string | Uint8Array): Field => ({
  n,
  wire: WIRE_BYTES,
  bytes: typeof value === "string" ? encoder.encode(value) : value,
});
const numberField = (n: number, value: number): Field => ({ n, wire: WIRE_VARINT, bytes: varint(value) });

/** An int64 tensor's values, or null for another type. */
function int64Values(tensor: Uint8Array): number[] | null {
  const fields = fieldsOf(tensor);
  const type = fields.find((f) => f.n === TENSOR.dataType);
  if (!type || readVarint(type.bytes, 0)[0] !== INT64) return null;
  const raw = fields.find((f) => f.n === TENSOR.rawData);
  if (raw) {
    const view = new DataView(raw.bytes.buffer, raw.bytes.byteOffset, raw.bytes.byteLength);
    return Array.from({ length: raw.bytes.byteLength / 8 }, (_, i) => Number(view.getBigInt64(8 * i, true)));
  }
  const values: number[] = [];
  for (const f of fields) {
    if (f.n !== TENSOR_FIELDS.int64Data) continue;
    if (f.wire === WIRE_VARINT) values.push(readVarint(f.bytes, 0)[0]);
    else for (let at = 0; at < f.bytes.length; ) {
      const [v, next] = readVarint(f.bytes, at);
      values.push(v);
      at = next;
    }
  }
  return values;
}

function int64Tensor(name: string, values: readonly number[]): Uint8Array {
  return encode([
    numberField(TENSOR_FIELDS.dims, values.length),
    numberField(TENSOR.dataType, INT64),
    bytesField(TENSOR_FIELDS.name, name),
    bytesField(TENSOR.rawData, new Uint8Array(BigInt64Array.from(values.map(BigInt)).buffer)),
  ]);
}

const chunks = <T>(items: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));

interface ParsedNode {
  op: string;
  name: string;
  inputs: string[];
  outputs: string[];
  /** Every other field (attributes, domain), copied to each node made from it. */
  rest: Field[];
}

function parseNode(bytes: Uint8Array): ParsedNode {
  const fields = fieldsOf(bytes);
  const strings = (n: number) => fields.filter((f) => f.n === n).map((f) => text.decode(f.bytes));
  return {
    op: strings(NODE.opType)[0] ?? "",
    name: strings(NODE_IO.name)[0] ?? "",
    inputs: strings(NODE_IO.input),
    outputs: strings(NODE_IO.output),
    rest: fields.filter((f) => f.n !== NODE_IO.input && f.n !== NODE_IO.output && f.n !== NODE_IO.name),
  };
}

const nodeField = (from: ParsedNode, name: string, inputs: readonly string[], outputs: readonly string[]): Field =>
  bytesField(
    GRAPH.node,
    encode([...inputs.map((i) => bytesField(NODE_IO.input, i)), ...outputs.map((o) => bytesField(NODE_IO.output, o)), bytesField(NODE_IO.name, name), ...from.rest]),
  );

/** `model` with no Split or Concat reading and writing more than `maxBuffers`
 *  tensors: the same bytes when none does. */
export function limitFanOut(model: Uint8Array, maxBuffers: number): Uint8Array {
  const top = fieldsOf(model);
  const graphAt = top.findIndex((f) => f.n === MODEL.graph);
  if (graphAt < 0) return model;
  const graph = fieldsOf(top[graphAt].bytes);
  const sizes = new Map<string, number[] | null>();
  for (const f of graph) {
    if (f.n === GRAPH.initializer) {
      const name = fieldsOf(f.bytes).find((t) => t.n === TENSOR_FIELDS.name);
      if (name) sizes.set(text.decode(name.bytes), int64Values(f.bytes));
    } else if (f.n === GRAPH.node) {
      const node = parseNode(f.bytes);
      if (node.op !== "Constant" || node.outputs.length !== 1) continue;
      const value = node.rest
        .filter((r) => r.n === NODE.attribute)
        .map((r) => fieldsOf(r.bytes))
        .find((a) => a.some((p) => p.n === ATTRIBUTE_FIELDS.name && text.decode(p.bytes) === "value"))
        ?.find((p) => p.n === ATTRIBUTE_FIELDS.t);
      if (value) sizes.set(node.outputs[0], int64Values(value.bytes));
    }
  }

  const added: Field[] = [];
  let changed = false;

  function splitNodes(from: ParsedNode, name: string, input: string, parts: readonly number[], outputs: readonly string[]): Field[] {
    const most = Math.max(1, maxBuffers - 2);
    if (outputs.length <= most) {
      added.push(bytesField(GRAPH.initializer, int64Tensor(`${name}/sizes`, parts)));
      return [nodeField(from, name, [input, `${name}/sizes`], outputs)];
    }
    const groups = chunks(outputs.map((o, i) => ({ o, size: parts[i] })), most);
    const partNames = groups.map((_, i) => `${name}/part${i}`);
    const partSizes = groups.map((g) => g.reduce((n, p) => n + p.size, 0));
    return [
      ...splitNodes(from, `${name}/top`, input, partSizes, partNames),
      ...groups.flatMap((g, i) => splitNodes(from, `${name}/p${i}`, partNames[i], g.map((p) => p.size), g.map((p) => p.o))),
    ];
  }

  function concatNodes(from: ParsedNode, name: string, inputs: readonly string[], output: string): Field[] {
    const most = Math.max(2, maxBuffers - 1);
    if (inputs.length <= most) return [nodeField(from, name, inputs, [output])];
    const groups = chunks(inputs, most);
    const partNames = groups.map((_, i) => `${name}/part${i}`);
    return [...groups.flatMap((g, i) => concatNodes(from, `${name}/p${i}`, g, partNames[i])), ...concatNodes(from, `${name}/top`, partNames, output)];
  }

  const rewritten = graph.flatMap((f): Field[] => {
    if (f.n !== GRAPH.node) return [f];
    const node = parseNode(f.bytes);
    if (node.inputs.length + node.outputs.length <= maxBuffers) return [f];
    const name = node.name || node.outputs[0];
    if (node.op === "Split" && node.inputs.length === 2) {
      const parts = sizes.get(node.inputs[1]);
      if (!parts || parts.length !== node.outputs.length) return [f];
      changed = true;
      return splitNodes(node, `${name}/fan`, node.inputs[0], parts, node.outputs);
    }
    if (node.op === "Concat" && node.outputs.length === 1) {
      changed = true;
      return concatNodes(node, `${name}/fan`, node.inputs, node.outputs[0]);
    }
    return [f];
  });
  if (!changed) return model;
  const out = [...top];
  out[graphAt] = { ...top[graphAt], bytes: encode([...rewritten, ...added]) };
  return encode(out);
}

/** `model` with every Sum of three or more inputs a chain of Adds: the same
 *  bytes when it has none. */
export function addsForSums(model: Uint8Array): Uint8Array {
  const top = fieldsOf(model);
  const graphAt = top.findIndex((f) => f.n === MODEL.graph);
  if (graphAt < 0) return model;
  let changed = false;
  const rewritten = fieldsOf(top[graphAt].bytes).flatMap((f): Field[] => {
    if (f.n !== GRAPH.node) return [f];
    const node = parseNode(f.bytes);
    if (node.op !== "Sum" || node.inputs.length < 3 || node.outputs.length !== 1) return [f];
    changed = true;
    const name = `${node.name || node.outputs[0]}/add`;
    const add: ParsedNode = { ...node, op: "Add", rest: [bytesField(NODE.opType, "Add"), ...node.rest.filter((r) => r.n !== NODE.opType && r.n !== NODE.attribute)] };
    let sum = node.inputs[0];
    return node.inputs.slice(1).map((input, i, rest) => {
      const output = i === rest.length - 1 ? node.outputs[0] : `${name}${i}`;
      const field = nodeField(add, `${name}${i}`, [sum, input], [output]);
      sum = output;
      return field;
    });
  });
  if (!changed) return model;
  const out = [...top];
  out[graphAt] = { ...top[graphAt], bytes: encode(rewritten) };
  return encode(out);
}

/** `model` as the graphics card backend runs it whole, for a card whose
 *  shaders take `maxBuffers` tensors: addsForSums, then limitFanOut. */
export const fitForCard = (model: Uint8Array, maxBuffers: number): Uint8Array => limitFanOut(addsForSums(model), maxBuffers);
