// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// An ONNX model kept in half floats, rewritten in memory to full floats, for a
// graphics card without half-float shaders: the download stays half the size.
// Only the messages that can hold a type are walked.

import { halfToFloatTable } from "@/raw/half-float";
import {
  ATTRIBUTE,
  ELEMENT_TYPE,
  FUNCTION,
  GRAPH,
  MAP_TYPE,
  MODEL,
  NODE,
  TENSOR,
  TENSOR_TYPE,
  TYPE,
  VALUE_INFO,
  WIRE_BYTES,
  WIRE_VARINT,
  encode,
  fieldsOf,
  numberOf,
  readVarint,
  rewrite,
  text,
  varint,
  type Field,
} from "./onnx";

const FLOAT = 1;
const FLOAT16 = 10;

/** The half floats of a tensor, from raw_data or packed in int32_data. */
function halfBits(fields: readonly Field[]): Uint16Array {
  const raw = fields.find((f) => f.n === TENSOR.rawData && f.wire === WIRE_BYTES);
  if (raw) {
    const view = new DataView(raw.bytes.buffer, raw.bytes.byteOffset, raw.bytes.byteLength);
    const out = new Uint16Array(raw.bytes.byteLength >> 1);
    for (let i = 0; i < out.length; i++) out[i] = view.getUint16(2 * i, true);
    return out;
  }
  const values: number[] = [];
  for (const f of fields) {
    if (f.n !== TENSOR.int32Data) continue;
    if (f.wire === WIRE_VARINT) values.push(numberOf(f));
    else
      for (let at = 0; at < f.bytes.length; ) {
        const [v, next] = readVarint(f.bytes, at);
        values.push(v);
        at = next;
      }
  }
  return Uint16Array.from(values);
}

function tensor(bytes: Uint8Array): Uint8Array {
  const fields = fieldsOf(bytes);
  const type = fields.find((f) => f.n === TENSOR.dataType && f.wire === WIRE_VARINT);
  if (!type || numberOf(type) !== FLOAT16) return bytes;
  const table = halfToFloatTable();
  const bits = halfBits(fields);
  const floats = new Float32Array(bits.length);
  for (let i = 0; i < bits.length; i++) floats[i] = table[bits[i]];
  const kept = fields.filter((f) => f.n !== TENSOR.dataType && f.n !== TENSOR.rawData && f.n !== TENSOR.int32Data);
  return encode([
    ...kept,
    { n: TENSOR.dataType, wire: WIRE_VARINT, bytes: varint(FLOAT) },
    { n: TENSOR.rawData, wire: WIRE_BYTES, bytes: new Uint8Array(floats.buffer) },
  ]);
}

const toFloat = (field: Field): Uint8Array | null => (numberOf(field) === FLOAT16 ? varint(FLOAT) : null);

function typeProto(bytes: Uint8Array): Uint8Array {
  return rewrite(bytes, {
    [TYPE.tensor]: (t) => rewrite(t, {}, (f) => (f.n === TENSOR_TYPE.elemType ? toFloat(f) : null)),
    [TYPE.sparseTensor]: (t) => rewrite(t, {}, (f) => (f.n === TENSOR_TYPE.elemType ? toFloat(f) : null)),
    [TYPE.sequence]: (s) => rewrite(s, { [ELEMENT_TYPE.elemType]: typeProto }),
    [TYPE.optional]: (s) => rewrite(s, { [ELEMENT_TYPE.elemType]: typeProto }),
    [TYPE.map]: (m) => rewrite(m, { [MAP_TYPE.valueType]: typeProto }),
  });
}

const valueInfo = (bytes: Uint8Array): Uint8Array => rewrite(bytes, { [VALUE_INFO.type]: typeProto });

function attribute(bytes: Uint8Array, opType: string): Uint8Array {
  const name = fieldsOf(bytes).find((f) => f.n === ATTRIBUTE.name);
  const castTo = opType === "Cast" && name !== undefined && text.decode(name.bytes) === "to";
  return rewrite(
    bytes,
    {
      [ATTRIBUTE.t]: tensor,
      [ATTRIBUTE.tensors]: tensor,
      [ATTRIBUTE.g]: graph,
      [ATTRIBUTE.graphs]: graph,
      [ATTRIBUTE.tp]: typeProto,
      [ATTRIBUTE.typeProtos]: typeProto,
    },
    (f) => (castTo && f.n === ATTRIBUTE.i ? toFloat(f) : null),
  );
}

function node(bytes: Uint8Array): Uint8Array {
  const op = fieldsOf(bytes).find((f) => f.n === NODE.opType);
  const opType = op ? text.decode(op.bytes) : "";
  return rewrite(bytes, { [NODE.attribute]: (a) => attribute(a, opType) });
}

function graph(bytes: Uint8Array): Uint8Array {
  return rewrite(bytes, {
    [GRAPH.node]: node,
    [GRAPH.initializer]: tensor,
    [GRAPH.input]: valueInfo,
    [GRAPH.output]: valueInfo,
    [GRAPH.valueInfo]: valueInfo,
  });
}

const fn = (bytes: Uint8Array): Uint8Array => rewrite(bytes, { [FUNCTION.node]: node, [FUNCTION.valueInfo]: valueInfo });

/** `model` with every half float made a full float: the same bytes when it
 *  has none. Throws a RangeError for bytes that aren't a whole protobuf. */
export function upcastFloat16(model: Uint8Array): Uint8Array {
  return rewrite(model, { [MODEL.graph]: graph, [MODEL.functions]: fn });
}
