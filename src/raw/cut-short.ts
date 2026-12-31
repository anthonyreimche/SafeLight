// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Whether a RAW lost its end on disk: a copy that stopped partway, a card pulled
// out early. Some decoders make a frame of what is left and say nothing, so it
// is told from where the file itself says its picture data ends: a TIFF's strips
// and tiles, a CR3's boxes, a RAF's header. A few small reads, whatever its size.

import type { ReadRange } from "./file-probe";

/** The bytes read first. Most files say all of it in there. */
export const CUT_SHORT_HEAD_BYTES = 64 * 1024;

const WIDTH = 256;
const HEIGHT = 257;
const BITS_PER_SAMPLE = 258;
const COMPRESSION = 259;
const SAMPLES_PER_PIXEL = 277;
const SUB_IFDS = 330;
const UNCOMPRESSED = 1;
/** Where the picture data starts and how long each piece is, by tag. A
 *  preview's (513 and 514) is left out: it says nothing of the photo. */
const EXTENTS = [
  { offsets: 273, lengths: 279 },
  { offsets: 324, lengths: 325 },
];
const READ_TAGS: ReadonlySet<number> = new Set([
  WIDTH, HEIGHT, BITS_PER_SAMPLE, COMPRESSION, SAMPLES_PER_PIXEL, SUB_IFDS,
  ...EXTENTS.flatMap(({ offsets, lengths }) => [offsets, lengths]),
]);
// A TIFF's own, and those Olympus writes in its place. Panasonic's (0x55) isn't
// here: its strip offsets don't say where the data is.
const TIFF_MAGICS: ReadonlySet<number> = new Set([42, 0x4f52, 0x5352]);
const VALUE_BYTES: Readonly<Record<number, 2 | 4>> = { 3: 2, 4: 4, 13: 4 };
const ENTRY_BYTES = 12;
const MAX_IFDS = 64;
/** More strips or tiles than this in one picture belong to a damaged directory. */
const MAX_VALUES = 1 << 18;

const RAF_MAGIC = "FUJIFILM";
/** Where a RAF's header keeps each part's offset, its length after it: the
 *  preview, the metadata and the sensor data. */
const RAF_PARTS = [84, 92, 100];

/** The file's structure can't be followed, which says nothing either way. */
class Unreadable extends Error {}

type Views = (start: number, length: number) => Promise<DataView>;

/** Whether `lengths` give the picture's size unpacked although it is compressed,
 *  as Hasselblad's older cameras write it: no length of what is in the file. */
function unpackedSize(values: ReadonlyMap<number, readonly number[]>, lengths: readonly number[]): boolean {
  const first = (tag: number, otherwise: number) => values.get(tag)?.[0] ?? otherwise;
  if (first(COMPRESSION, UNCOMPRESSED) === UNCOMPRESSED) return false;
  const bits = first(WIDTH, 0) * first(HEIGHT, 0) * first(SAMPLES_PER_PIXEL, 1) * first(BITS_PER_SAMPLE, 0);
  return bits > 0 && lengths.reduce((sum, length) => sum + length, 0) >= bits / 8;
}

async function tiffEnd(view: Views): Promise<number> {
  const header = await view(0, 8);
  const le = header.getUint16(0) === 0x4949;
  if (!TIFF_MAGICS.has(header.getUint16(2, le))) throw new Unreadable();
  const pending = [header.getUint32(4, le)];
  const seen = new Set<number>();
  let end = 0;
  for (let at = pending.shift(); at !== undefined; at = pending.shift()) {
    if (at === 0 || seen.has(at)) continue;
    if (seen.size === MAX_IFDS) throw new Unreadable();
    seen.add(at);
    const count = (await view(at, 2)).getUint16(0, le);
    const ifd = await view(at + 2, count * ENTRY_BYTES + 4);
    const values = new Map<number, number[]>();
    for (let entry = 0; entry < count * ENTRY_BYTES; entry += ENTRY_BYTES) {
      const tag = ifd.getUint16(entry, le);
      if (!READ_TAGS.has(tag)) continue;
      const bytes = VALUE_BYTES[ifd.getUint16(entry + 2, le)];
      const length = ifd.getUint32(entry + 4, le);
      if (!bytes || length > MAX_VALUES) throw new Unreadable();
      const inline = length * bytes <= 4;
      const from = inline ? ifd : await view(ifd.getUint32(entry + 8, le), length * bytes);
      const start = inline ? entry + 8 : 0;
      values.set(
        tag,
        Array.from({ length }, (_, i) => (bytes === 2 ? from.getUint16(start + i * 2, le) : from.getUint32(start + i * 4, le))),
      );
    }
    for (const { offsets, lengths } of EXTENTS) {
      const sizes = values.get(lengths) ?? [];
      if (unpackedSize(values, sizes)) continue;
      values.get(offsets)?.forEach((offset, i) => {
        end = Math.max(end, offset + (sizes[i] ?? 0));
      });
    }
    pending.push(...(values.get(SUB_IFDS) ?? []), ifd.getUint32(count * ENTRY_BYTES, le));
  }
  return end;
}

/** The end of a CR3's last box: they follow one another to the end of the file. */
async function boxesEnd(view: Views, size: number): Promise<number> {
  let at = 0;
  while (at + 16 <= size) {
    const header = await view(at, 16);
    const short = header.getUint32(0);
    // 0: the box runs to the end of the file, wherever that is.
    if (short === 0) return size;
    const length = short === 1 ? Number(header.getBigUint64(8)) : short;
    if (length < 8) throw new Unreadable();
    at += length;
  }
  return at;
}

async function rafEnd(view: Views): Promise<number> {
  const header = await view(0, 108);
  return Math.max(...RAF_PARTS.map((at) => header.getUint32(at) + header.getUint32(at + 4)));
}

const text = (head: Uint8Array, start: number, end: number): string => String.fromCharCode(...head.subarray(start, end));

/** Whether a RAW of `size` bytes ends before its picture data does. False as well
 *  for a format that doesn't say where that ends, and for a file whose structure
 *  can't be followed. `head`: its first CUT_SHORT_HEAD_BYTES. Rejects when
 *  `read` does. */
export async function isCutShort(head: Uint8Array, size: number, read: ReadRange): Promise<boolean> {
  const view: Views = async (start, length) => {
    const bytes = start + length <= head.length ? head.subarray(start, start + length) : await read(start, start + length);
    if (bytes.length < length) throw new Unreadable();
    return new DataView(bytes.buffer, bytes.byteOffset, length);
  };
  const order = text(head, 0, 2);
  try {
    if (order === "II" || order === "MM") return (await tiffEnd(view)) > size;
    if (text(head, 4, 8) === "ftyp") return (await boxesEnd(view, size)) > size;
    if (text(head, 0, RAF_MAGIC.length) === RAF_MAGIC) return (await rafEnd(view)) > size;
    return false;
  } catch (error) {
    if (error instanceof Unreadable) return false;
    throw error;
  }
}
