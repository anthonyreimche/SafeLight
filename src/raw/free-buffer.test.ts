// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { describe, expect, it } from "vitest";
import { freeBuffer } from "./free-buffer";

describe("freeBuffer", () => {
  it("empties the buffer and every view of it", () => {
    const floats = new Float32Array(8);
    const bytes = new Uint8Array(floats.buffer);
    freeBuffer(floats.buffer);

    expect([floats.length, bytes.length]).toEqual([0, 0]);
  });

  it("takes one already empty, or shared, as it is", () => {
    const shared = new SharedArrayBuffer(8);
    const once = new ArrayBuffer(8);
    freeBuffer(once);

    expect(() => freeBuffer(once)).not.toThrow();
    expect(() => freeBuffer(shared)).not.toThrow();
    expect(shared.byteLength).toBe(8);
  });
});
