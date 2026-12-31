// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// EXIF as entries whose value bytes stand on their own, and the little-endian TIFF
// block that carries them: what an export embeds, and what the details of a RAW that
// keeps them in records of its own are read through (raw/camera-records.ts).

const EXIF_IFD = 0x8769;
const GPS_IFD = 0x8825;

export interface RawExifEntry {
  tag: number;
  /** TIFF field type (1 BYTE, 2 ASCII, 3 SHORT, 4 LONG, 5 RATIONAL, …). */
  type: number;
  count: number;
  /** Value bytes, little-endian regardless of the source file's byte order. */
  value: Uint8Array;
}

export interface RawExifIfds {
  ifd0: RawExifEntry[];
  exif: RawExifEntry[];
  gps: RawExifEntry[];
}

/** An ASCII entry, in the Latin-1 asciiTag decodes on re-import. Full Unicode
 *  belongs to XMP, not this tag type. */
export function asciiEntry(tag: number, text: string): RawExifEntry {
  const value = new Uint8Array(text.length + 1);
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    value[i] = c <= 0xff ? c : 0x3f; // '?'
  }
  return { tag, type: 2, count: value.length, value };
}

export function shortEntry(tag: number, v: number): RawExifEntry {
  const value = new Uint8Array(2);
  new DataView(value.buffer).setUint16(0, v, true);
  return { tag, type: 3, count: 1, value };
}

export function longEntry(tag: number, v: number): RawExifEntry {
  const value = new Uint8Array(4);
  new DataView(value.buffer).setUint32(0, v, true);
  return { tag, type: 4, count: 1, value };
}

export function byteEntry(tag: number, bytes: number[]): RawExifEntry {
  return { tag, type: 1, count: bytes.length, value: Uint8Array.from(bytes) };
}

export function rationalEntry(tag: number, pairs: [number, number][]): RawExifEntry {
  const value = new Uint8Array(pairs.length * 8);
  const dv = new DataView(value.buffer);
  pairs.forEach(([num, den], i) => {
    dv.setUint32(i * 8, num, true);
    dv.setUint32(i * 8 + 4, den, true);
  });
  return { tag, type: 5, count: pairs.length, value };
}

export function signedRationalEntry(tag: number, pairs: [number, number][]): RawExifEntry {
  // Two's complement: the bytes of a negative numerator are those of a LONG.
  return { ...rationalEntry(tag, pairs), type: 10 };
}

interface IfdLayout {
  /** Deduplicated (last write wins) and sorted ascending by tag, as TIFF requires. */
  entries: RawExifEntry[];
  /** Total byte span: directory, then each out-of-line value at an even offset. */
  size: number;
  /** Per-entry local value offset; 0 when the value fits inline. */
  valueAt: number[];
}

function layoutIfd(entries: RawExifEntry[]): IfdLayout {
  const sorted = [...new Map(entries.map((e) => [e.tag, e])).values()].sort(
    (a, b) => a.tag - b.tag,
  );
  let size = 2 + sorted.length * 12 + 4; // count + entries + next-IFD pointer
  const valueAt = sorted.map((e) => {
    if (e.value.length <= 4) return 0;
    size += size & 1; // offsets must be even
    const at = size;
    size += e.value.length;
    return at;
  });
  size += size & 1; // keep whatever follows this block even-aligned
  return { entries: sorted, size, valueAt };
}

function writeIfd(l: IfdLayout, baseOffset: number): Uint8Array {
  const out = new Uint8Array(l.size);
  const dv = new DataView(out.buffer);
  dv.setUint16(0, l.entries.length, true);
  let p = 2;
  l.entries.forEach((e, i) => {
    dv.setUint16(p, e.tag, true);
    dv.setUint16(p + 2, e.type, true);
    dv.setUint32(p + 4, e.count, true);
    if (l.valueAt[i] === 0) {
      out.set(e.value, p + 8); // inline, left-justified; the rest stays zero
    } else {
      dv.setUint32(p + 8, baseOffset + l.valueAt[i], true);
      out.set(e.value, l.valueAt[i]);
    }
    p += 12;
  });
  dv.setUint32(p, 0, true); // no next IFD
  return out;
}

/** Serialize one IFD (directory + values) as a self-contained block whose
 *  internal offsets assume the block starts at `baseOffset` in the final file.
 *  Used by the TIFF encoder to weave Exif/GPS sub-IFDs into its own chain. */
export function serializeSubIfd(entries: RawExifEntry[], baseOffset: number): Uint8Array {
  return writeIfd(layoutIfd(entries), baseOffset);
}

/** Serialize the complete EXIF TIFF block (IFD0 with Exif/GPS sub-IFD
 *  pointers) that JPEG APP1, PNG eXIf and WebP EXIF all carry verbatim. */
export function serializeExifTiff(ifds: RawExifIfds): Uint8Array {
  const exifPtr = ifds.exif.length ? longEntry(EXIF_IFD, 0) : null;
  const gpsPtr = ifds.gps.length ? longEntry(GPS_IFD, 0) : null;
  const ifd0 = layoutIfd([
    ...ifds.ifd0,
    ...(exifPtr ? [exifPtr] : []),
    ...(gpsPtr ? [gpsPtr] : []),
  ]);
  const exif = exifPtr ? layoutIfd(ifds.exif) : null;
  const gps = gpsPtr ? layoutIfd(ifds.gps) : null;

  // Pointer values are patched once the sub-IFD offsets are known; the
  // pointer entries are already part of the IFD0 layout, so its size is final.
  const HEADER = 8;
  let cursor = HEADER + ifd0.size;
  if (exifPtr && exif) {
    new DataView(exifPtr.value.buffer).setUint32(0, cursor, true);
    cursor += exif.size;
  }
  if (gpsPtr && gps) {
    new DataView(gpsPtr.value.buffer).setUint32(0, cursor, true);
    cursor += gps.size;
  }

  const out = new Uint8Array(cursor);
  const dv = new DataView(out.buffer);
  out[0] = 0x49; // 'I'
  out[1] = 0x49; // 'I' — little-endian, matching the harvested value bytes
  dv.setUint16(2, 42, true);
  dv.setUint32(4, HEADER, true);
  let at = HEADER;
  out.set(writeIfd(ifd0, at), at);
  at += ifd0.size;
  if (exif) {
    out.set(writeIfd(exif, at), at);
    at += exif.size;
  }
  if (gps) out.set(writeIfd(gps, at), at);
  return out;
}
