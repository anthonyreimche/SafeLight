// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A model kept in half floats, rewritten in memory to full floats for a
// graphics card without half-float shaders: every half-float tensor (an
// initializer, a Constant's value) becomes float32 with the same values, a
// Cast to float16 casts to float32, and the declared types follow. A model
// with no half floats is handed back as it is.

import { describe, expect, it } from "vitest";
import { upcastFloat16 } from "./float16";

type Field = [number, number | Uint8Array | string];

const enc = new TextEncoder();
const dec = new TextDecoder();

function varint(v: number): number[] {
  const out: number[] = [];
  while (v >= 0x80) {
    out.push((v & 0x7f) | 0x80);
    v = Math.floor(v / 128);
  }
  out.push(v);
  return out;
}

/** A protobuf message: numbers are varints, strings and bytes are
 *  length-delimited. */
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

function read(bytes: Uint8Array): [number, number | Uint8Array][] {
  const out: [number, number | Uint8Array][] = [];
  let at = 0;
  const vint = () => {
    let v = 0;
    let scale = 1;
    for (;;) {
      const b = bytes[at++];
      v += (b & 0x7f) * scale;
      if (b < 0x80) return v;
      scale *= 128;
    }
  };
  while (at < bytes.length) {
    const key = vint();
    if ((key & 7) === 0) out.push([key >> 3, vint()]);
    else {
      const len = vint();
      out.push([key >> 3, bytes.subarray(at, at + len)]);
      at += len;
    }
  }
  return out;
}

const field = (bytes: Uint8Array, n: number) => read(bytes).filter(([k]) => k === n).map(([, v]) => v);
const one = (bytes: Uint8Array, n: number) => field(bytes, n)[0];
const sub = (bytes: Uint8Array, n: number) => one(bytes, n) as Uint8Array;

const halves = (values: number[]) => {
  const out = new Uint8Array(2 * values.length);
  const view = new DataView(out.buffer);
  const bits: Record<number, number> = { 1.5: 0x3e00, [-2]: 0xc000, 0.5: 0x3800, 1: 0x3c00 };
  values.forEach((v, i) => view.setUint16(2 * i, bits[v], true));
  return out;
};
const floats = (bytes: Uint8Array) => [...new Float32Array(bytes.slice().buffer)];

const FLOAT = 1;
const FLOAT16 = 10;

const K = message([[2, FLOAT], [8, "k"], [9, new Uint8Array(new Float32Array([3]).buffer)]]);

function model(): Uint8Array {
  const w = message([[1, 2], [2, FLOAT16], [8, "w"], [9, halves([1.5, -2])]]);
  const k = K;
  const packed = message([[2, FLOAT16], [8, "p"], [5, Uint8Array.from([...varint(0x3800), ...varint(0x3c00)])]]);
  const cast = message([[1, "x"], [2, "y"], [4, "Cast"], [5, message([[1, "to"], [3, FLOAT16], [20, 2]])]]);
  const constant = message([[2, "c"], [4, "Constant"], [5, message([[1, "value"], [5, message([[2, FLOAT16], [9, halves([1])]])], [20, 4]])]]);
  const typed = (name: string, elem: number) => message([[1, name], [2, message([[1, message([[1, elem]])]])]]);
  const graph = message([[1, cast], [1, constant], [5, w], [5, k], [5, packed], [11, typed("x", FLOAT)], [12, typed("y", FLOAT16)], [13, typed("c", FLOAT16)]]);
  return message([[1, 8], [7, graph]]);
}

describe("upcastFloat16", () => {
  const out = upcastFloat16(model());
  const graph = sub(out, 7);
  const initializers = field(graph, 5) as Uint8Array[];
  const byName = (name: string) => initializers.find((t) => dec.decode(sub(t, 8)) === name)!;

  it("leaves nothing more to do", () => {
    expect(upcastFloat16(out)).toBe(out);
  });

  it("turns a half-float initializer into float32 with the same values", () => {
    const w = byName("w");
    expect(one(w, 2)).toBe(FLOAT);
    expect(floats(sub(w, 9))).toEqual([1.5, -2]);
    expect(field(w, 1)).toEqual([2]);
    expect(dec.decode(sub(w, 8))).toBe("w");
  });

  it("reads half floats kept packed in int32_data too", () => {
    const p = byName("p");
    expect(one(p, 2)).toBe(FLOAT);
    expect(floats(sub(p, 9))).toEqual([0.5, 1]);
    expect(field(p, 5)).toEqual([]);
  });

  it("leaves a float32 tensor as it was", () => {
    expect(byName("k")).toEqual(K);
  });

  it("casts to float32 where the model cast to float16, and a Constant's value follows", () => {
    const [cast, constant] = field(graph, 1) as Uint8Array[];
    expect(one(sub(cast, 5), 3)).toBe(FLOAT);
    const value = sub(sub(constant, 5), 5);
    expect(one(value, 2)).toBe(FLOAT);
    expect(floats(sub(value, 9))).toEqual([1]);
  });

  it("declares the types it changed", () => {
    const elem = (vi: Uint8Array) => one(sub(sub(vi, 2), 1), 1);
    expect(elem(sub(graph, 12))).toBe(FLOAT);
    expect(elem(sub(graph, 13))).toBe(FLOAT);
    expect(elem(sub(graph, 11))).toBe(FLOAT);
  });

  it("hands back a model without half floats untouched", () => {
    const plain = message([[1, 8], [7, message([[5, message([[2, FLOAT], [8, "k"]])]])]]);
    expect(upcastFloat16(plain)).toBe(plain);
  });
});
