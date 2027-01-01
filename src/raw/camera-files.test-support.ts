// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Minolta MRW, Sigma X3F and Canon CRW files made of their metadata alone, laid
// out as the cameras' own are, with `pixels` bytes where the picture would be.

import { concat, exifPayload, jpeg, latin1, segment, APP1, type Bytes } from "@/catalog/tiff-fixture";

const words =
  (size: 2 | 4, le: boolean) =>
  (...values: number[]): Bytes => {
    const bytes = new Uint8Array(values.length * size);
    const view = new DataView(bytes.buffer);
    values.forEach((v, i) => (size === 2 ? view.setInt16(i * 2, v, le) : view.setInt32(i * 4, v, le)));
    return bytes;
  };
const u16 = words(2, true);
const u32 = words(4, true);

/** An MRW whose TTW block, after its PRD one, is `tiff`. */
export function mrw(tiff: Uint8Array, pixels = 0, le = false): Bytes {
  const long = words(4, le);
  const block = (name: string, body: Uint8Array) => concat([latin1(`\0${name}`), long(body.length), body]);
  const blocks = concat([block("PRD", new Uint8Array(24)), block("TTW", tiff), block("WBG", new Uint8Array(12))]);
  return concat([latin1(le ? "\0MRI" : "\0MRM"), long(blocks.length), blocks, new Uint8Array(pixels)]);
}

export interface X3fSpec {
  /** What its PROP section holds; none without. */
  properties?: Record<string, string>;
  /** The EXIF of its preview, a JPEG; none without. */
  tiff?: Uint8Array;
  /** The header's rotation, clockwise degrees. */
  rotation?: number;
  version?: number;
  pixels?: number;
  /** Previews kept as pixels, in the X3F's own format of that number. */
  pictures?: { format: number; width: number; height: number; rowBytes: number; data: Uint8Array }[];
}

export function x3f({ properties, tiff, rotation = 0, version = 0x20002, pixels = 0, pictures = [] }: X3fSpec): Bytes {
  const header = new Uint8Array(232);
  header.set(latin1("FOVb"));
  const view = new DataView(header.buffer);
  view.setUint32(4, version, true);
  view.setUint32(36, rotation, true);

  const image = (type: number, format: number, data: Uint8Array, [width, height, rowBytes] = [2640, 1760, 0]) =>
    concat([latin1("SECi"), u32(0x20000, type, format, width, height, rowBytes), data]);
  const sections: [type: string, bytes: Uint8Array][] = [["IMA2", image(3, 30, new Uint8Array(pixels))]];
  if (properties) {
    const offsets: number[] = [];
    let text = "";
    for (const [name, value] of Object.entries(properties)) {
      for (const part of [name, value]) {
        offsets.push(text.length);
        text += `${part}\0`;
      }
    }
    const table = [0x20000, offsets.length / 2, 0, 0, text.length, ...offsets];
    sections.push(["PROP", concat([latin1("SECp"), u32(...table), u16(...[...text].map((c) => c.charCodeAt(0)))])]);
  }
  for (const { format, width, height, rowBytes, data } of pictures) {
    sections.push(["IMAG", image(2, format, data, [width, height, rowBytes])]);
  }
  if (tiff) sections.push(["IMA2", image(2, 18, jpeg([segment(APP1, exifPayload(tiff))]))]);

  let at = header.length;
  const entries = sections.map(([type, bytes]) => {
    const entry = concat([u32(at, bytes.length), latin1(type)]);
    at += bytes.length;
    return entry;
  });
  const directory = concat([latin1("SECd"), u32(0x20000, sections.length), ...entries]);
  return concat([header, ...sections.map(([, bytes]) => bytes), directory, u32(at)]);
}

/** A record of a CIFF heap: a heap of its own, or bytes, kept in the directory
 *  itself when `inline`. */
export type CiffRecord = [tag: number, value: Uint8Array | CiffRecord[], inline?: "inline"];

function ciffHeap(records: CiffRecord[]): Bytes {
  const bodies: Uint8Array[] = [];
  const entries: Uint8Array[] = [];
  let at = 0;
  for (const [tag, value, inline] of records) {
    const bytes = Array.isArray(value) ? ciffHeap(value) : value;
    if (inline) {
      const held = new Uint8Array(8);
      held.set(bytes);
      entries.push(concat([u16(tag | 0x4000), held]));
      continue;
    }
    entries.push(concat([u16(tag), u32(bytes.length, at)]));
    bodies.push(bytes);
    at += bytes.length;
  }
  return concat([...bodies, u16(records.length), ...entries, u32(at)]);
}

/** A CRW: the sensor data, then the heap of the photo's properties. */
export function crw(properties: CiffRecord[], pixels = 0): Bytes {
  const header = concat([latin1("II"), u32(26), latin1("HEAPCCDR"), new Uint8Array(12)]);
  return concat([header, ciffHeap([[0x2005, new Uint8Array(pixels)], [0x300a, properties]])]);
}

const SHOT_INFO_WORDS = 33;

/** The records of a photo taken with an EOS 10D, turned `rotation` degrees. */
export function eos10D({ taken = Date.UTC(2004, 3, 2, 9, 53, 0), rotation = 270, bias = -32 } = {}): CiffRecord[] {
  const shotInfo = new Array<number>(SHOT_INFO_WORDS).fill(0);
  // Two bytes a word: its size, ISO 100 (twice), then f/10, 1/800 and `bias` in 32nds of an EV.
  shotInfo.splice(0, 7, SHOT_INFO_WORDS * 2, 0, 160, 336, 213, 309, bias);
  return [
    [0x1810, u32(3072, 2048, 0x3f800000, rotation)],
    [0x180e, u32(taken / 1000, 0, 0)],
    [0x2807, [[0x080a, latin1("Canon\0Canon EOS 10D\0\x64\xdc\x06b")]]],
    [
      0x300b,
      [
        [0x1029, u16(0, 400, 914, 610), "inline"],
        [0x102a, u16(...shotInfo)],
      ],
    ],
  ];
}

/** An APEX triple as the PowerShot Pro70 records its exposure. */
export function pro70(): CiffRecord[] {
  const exposure = new Uint8Array(new Float32Array([1 / 3, 8.28125, 6]).buffer);
  return [
    [0x180e, u32(Date.UTC(2000, 3, 8, 11, 15, 46) / 1000, 0, 0)],
    [0x3002, [[0x1818, exposure]]],
    [0x2807, [[0x080a, latin1("Canon\0Canon PowerShot Pro70\0")]]],
  ];
}
