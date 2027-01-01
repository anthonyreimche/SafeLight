// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The white balance in a Sony DSC-F828's SRF: a file laid out and ciphered as the
// camera does it, holding just that.

import { describe, expect, it } from "vitest";
import { cipherSrf, gainsForRed, srfGains } from "./sony-srf";
import { asciiField, buildTiff, field, TYPE } from "./tiff.test-support";

const KEY_TABLE_AT = 0x310c0;
const NOTE_AT = 0x1000;

interface SrfSpec {
  red?: number;
  model?: string;
}

function srf({ red = 405, model = "DSC-F828" }: SrfSpec = {}): ArrayBuffer {
  const exifAt = 0x800;
  const out = new ArrayBuffer(KEY_TABLE_AT + 64);
  const view = new DataView(out);
  const main = buildTiff([{ fields: [asciiField(0x010f, "SONY"), asciiField(0x0110, model), field(0x8769, TYPE.LONG, exifAt)] }]);
  new Uint8Array(out).set(new Uint8Array(main));

  const directory = (at: number, entries: [tag: number, type: number, value: number][], next: number) => {
    view.setUint16(at, entries.length, true);
    entries.forEach(([tag, type, value], i) => {
      const entry = at + 2 + i * 12;
      view.setUint16(entry, tag, true);
      view.setUint16(entry + 2, type, true);
      view.setUint32(entry + 4, 1, true);
      // What fills a short's other half says nothing.
      if (type === TYPE.SHORT) view.setUint16(entry + 10, 0xbeef, true);
      if (type === TYPE.SHORT) view.setUint16(entry + 8, value, true);
      else view.setUint32(entry + 8, value, true);
    });
    view.setUint32(at + 2 + entries.length * 12, next, true);
  };
  const [first, second] = [NOTE_AT + 20, NOTE_AT + 60];
  const [mainKey, secondKey] = [0x2bdcc388, 0x7b85aa15];
  directory(exifAt, [[0x927c, TYPE.LONG, NOTE_AT]], 0);
  directory(NOTE_AT, [[3, TYPE.LONG, 0]], first);
  directory(first, [[0, TYPE.LONG, secondKey], [1, TYPE.LONG, 9]], second);
  directory(second, [[0xd0, TYPE.SHORT, red], [0xd1, TYPE.SHORT, 256], [0xd2, TYPE.SHORT, 742]], 0);
  view.setUint8(KEY_TABLE_AT, 5);
  view.setUint32(KEY_TABLE_AT + 20, mainKey);
  cipherSrf(view, second, (KEY_TABLE_AT - second) >> 2, secondKey);
  cipherSrf(view, first, (KEY_TABLE_AT - first) >> 2, mainKey);
  return out;
}

describe("srfGains", () => {
  it("has Sony's cipher", () => {
    const view = new DataView(new ArrayBuffer(12));
    cipherSrf(view, 0, 3, 0x2bdcc388);
    expect([0, 4, 8].map((at) => view.getUint32(at))).toEqual([0x04cf5ca1, 0x45339813, 0x943f57fb]);
  });

  it("gives the gains of the light the camera balanced the photo for", () => {
    const gains = srfGains(srf());
    expect(gains?.[0]).toBeCloseTo(405 / 256, 3);
    expect(gains).toEqual(gainsForRed(405 / 256));
  });

  it("is null for another camera's file, and for one without a balance", () => {
    expect(srfGains(srf({ model: "DSC-V3" }))).toBeNull();
    expect(srfGains(srf({ red: 0 }))).toBeNull();
    expect(srfGains(srf().slice(0, KEY_TABLE_AT))).toBeNull();
    expect(srfGains(new ArrayBuffer(2_000_000))).toBeNull();
  });
});

describe("gainsForRed", () => {
  it("has red grow and blue fall as the light cools, emerald with blue", () => {
    const [tungsten, mixed, daylight] = [1.14, 1.58, 2.2].map(gainsForRed);
    for (const [warmer, cooler] of [[tungsten, mixed], [mixed, daylight]]) {
      expect(cooler[0]).toBeGreaterThan(warmer[0]);
      expect(cooler[2]).toBeLessThan(warmer[2]);
      expect(cooler[3]).toBeLessThan(warmer[3]);
      expect(cooler[1]).toBe(1);
    }
  });

  it("stays within the lights there are", () => {
    for (const red of [0.01, 50]) expect(gainsForRed(red).every((gain) => gain > 0.5 && gain < 5)).toBe(true);
  });
});
