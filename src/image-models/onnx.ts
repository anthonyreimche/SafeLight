// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Reading and rewriting an ONNX model file in memory: a protobuf ModelProto,
// walked field by field. Only the field numbers of onnx.proto that the
// rewrites need are named; every other field is copied as it was.

export const WIRE_VARINT = 0;
export const WIRE_64 = 1;
export const WIRE_BYTES = 2;
export const WIRE_32 = 5;

export const MODEL = { graph: 7, functions: 25 } as const;
export const GRAPH = { node: 1, initializer: 5, input: 11, output: 12, valueInfo: 13 } as const;
export const FUNCTION = { node: 7, valueInfo: 12 } as const;
export const NODE = { opType: 4, attribute: 5 } as const;
export const ATTRIBUTE = { name: 1, i: 3, t: 5, g: 6, tensors: 10, graphs: 11, tp: 14, typeProtos: 15 } as const;
export const TENSOR = { dataType: 2, int32Data: 5, rawData: 9 } as const;
export const VALUE_INFO = { type: 2 } as const;
export const TYPE = { tensor: 1, sequence: 4, map: 5, sparseTensor: 8, optional: 9 } as const;
export const TENSOR_TYPE = { elemType: 1 } as const;
export const MAP_TYPE = { valueType: 2 } as const;
export const ELEMENT_TYPE = { elemType: 1 } as const;

export interface Field {
  n: number;
  wire: number;
  /** A varint's own bytes, a fixed field's bytes, or a length-delimited
   *  field's payload. */
  bytes: Uint8Array;
}

export function readVarint(bytes: Uint8Array, at: number): [number, number] {
  let value = 0;
  let scale = 1;
  for (;;) {
    if (at >= bytes.length) throw new RangeError("the model file ends inside a number");
    const b = bytes[at++];
    value += (b & 0x7f) * scale;
    if (b < 0x80) return [value, at];
    scale *= 128;
  }
}

export function varint(value: number): Uint8Array {
  const out: number[] = [];
  let v = value;
  while (v >= 0x80) {
    out.push((v % 128) | 0x80);
    v = Math.floor(v / 128);
  }
  out.push(v);
  return Uint8Array.from(out);
}

export function fieldsOf(bytes: Uint8Array): Field[] {
  const out: Field[] = [];
  let at = 0;
  while (at < bytes.length) {
    const [key, next] = readVarint(bytes, at);
    const n = Math.floor(key / 8);
    const wire = key % 8;
    at = next;
    if (wire === WIRE_VARINT) {
      const [, end] = readVarint(bytes, at);
      out.push({ n, wire, bytes: bytes.subarray(at, end) });
      at = end;
    } else if (wire === WIRE_64 || wire === WIRE_32) {
      const end = at + (wire === WIRE_64 ? 8 : 4);
      out.push({ n, wire, bytes: bytes.subarray(at, end) });
      at = end;
    } else if (wire === WIRE_BYTES) {
      const [length, start] = readVarint(bytes, at);
      if (start + length > bytes.length) throw new RangeError("the model file ends inside a field");
      out.push({ n, wire, bytes: bytes.subarray(start, start + length) });
      at = start + length;
    } else {
      throw new RangeError(`the model file has a field of an unknown kind (${wire})`);
    }
  }
  return out;
}

export function encode(fields: readonly Field[]): Uint8Array {
  const parts: Uint8Array[] = [];
  let size = 0;
  for (const { n, wire, bytes } of fields) {
    const key = varint(n * 8 + wire);
    const length = wire === WIRE_BYTES ? varint(bytes.length) : null;
    parts.push(key);
    if (length) parts.push(length);
    parts.push(bytes);
    size += key.length + (length?.length ?? 0) + bytes.length;
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

export const numberOf = (field: Field): number => readVarint(field.bytes, 0)[0];
export const text = new TextDecoder();

/** A message whose length-delimited fields `n` are rewritten by `edit`; the
 *  same bytes when none changed. */
export function rewrite(bytes: Uint8Array, edits: Partial<Record<number, (payload: Uint8Array) => Uint8Array>>, varints?: (field: Field) => Uint8Array | null): Uint8Array {
  const fields = fieldsOf(bytes);
  let changed = false;
  const out = fields.map((field) => {
    const edit = field.wire === WIRE_BYTES ? edits[field.n] : undefined;
    const next = edit ? edit(field.bytes) : field.wire === WIRE_VARINT && varints ? varints(field) : null;
    if (!next || next === field.bytes) return field;
    changed = true;
    return { ...field, bytes: next };
  });
  return changed ? encode(out) : bytes;
}
