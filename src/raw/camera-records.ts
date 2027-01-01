// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The camera, capture time and exposure of the two RAW kinds that keep them past
// the picture data, where a directory at the very end of the file leads: Sigma's
// X3F, as the EXIF of the preview it embeds or, from the first bodies, as named
// properties; and Canon's CRW, as records in nested heaps (CIFF). What isn't EXIF
// already is written out as an EXIF block, so that one reader reads them all.
// Both keep the time in seconds from 1970 on the camera's own clock.

import {
  asciiEntry,
  rationalEntry,
  serializeExifTiff,
  shortEntry,
  signedRationalEntry,
  type RawExifEntry,
} from "@/catalog/exif-block";
import type { FileParts } from "./file-parts";

const TAG = {
  Make: 0x010f,
  Model: 0x0110,
  Orientation: 0x0112,
  ExposureTime: 0x829a,
  FNumber: 0x829d,
  ISO: 0x8827,
  DateTimeOriginal: 0x9003,
  ExposureBias: 0x9204,
  FocalLength: 0x920a,
  FocalLength35mm: 0xa405,
} as const;

/** Clockwise degrees a photo is to be turned by, as EXIF's Orientation. */
const ORIENTATION: Record<number, number | undefined> = { 0: 1, 90: 6, 180: 3, 270: 8 };

interface Shot {
  make?: string;
  model?: string;
  /** Seconds from 1970 on the camera's clock; 0 for one that was never set. */
  taken?: number;
  /** Clockwise degrees the picture is to be turned by. */
  rotation?: number;
  iso?: number;
  aperture?: number;
  /** Exposure time in seconds. */
  exposure?: number;
  /** Exposure compensation in EV. */
  bias?: number;
  /** Focal length in mm, the lens's own and as on a 35 mm camera. */
  focal?: number;
  focal35?: number;
}

const above0 = (v: number | undefined): v is number => v !== undefined && v > 0 && Number.isFinite(v);

const ratio = (v: number, den: number): [number, number] => [Math.round(v * den), den];

function exifBlock(shot: Shot): Uint8Array {
  const ifd0: RawExifEntry[] = [];
  const exif: RawExifEntry[] = [];
  if (shot.make) ifd0.push(asciiEntry(TAG.Make, shot.make));
  if (shot.model) ifd0.push(asciiEntry(TAG.Model, shot.model));
  const orientation = shot.rotation === undefined ? undefined : ORIENTATION[((shot.rotation % 360) + 360) % 360];
  if (orientation) ifd0.push(shortEntry(TAG.Orientation, orientation));
  if (above0(shot.taken)) {
    const [day, time] = new Date(shot.taken * 1000).toISOString().split("T");
    exif.push(asciiEntry(TAG.DateTimeOriginal, `${day.replaceAll("-", ":")} ${time.slice(0, 8)}`));
  }
  if (above0(shot.iso)) exif.push(shortEntry(TAG.ISO, Math.round(shot.iso)));
  if (above0(shot.aperture)) exif.push(rationalEntry(TAG.FNumber, [ratio(shot.aperture, 100)]));
  if (above0(shot.exposure)) exif.push(rationalEntry(TAG.ExposureTime, [ratio(shot.exposure, 1e6)]));
  if (shot.bias !== undefined && Number.isFinite(shot.bias)) {
    exif.push(signedRationalEntry(TAG.ExposureBias, [ratio(shot.bias, 100)]));
  }
  if (above0(shot.focal)) exif.push(rationalEntry(TAG.FocalLength, [ratio(shot.focal, 10)]));
  if (above0(shot.focal35)) exif.push(shortEntry(TAG.FocalLength35mm, Math.round(shot.focal35)));
  return serializeExifTiff({ ifd0, exif, gps: [] });
}

/** Bytes `[start, end)` of the file; throws for a range that isn't all in it. */
async function bytesAt(file: FileParts, start: number, end: number): Promise<DataView> {
  if (start < 0 || end < start || end > file.size) throw new RangeError("outside the file");
  const view = new DataView(await file.slice(start, end).arrayBuffer());
  if (view.byteLength !== end - start) throw new RangeError("outside the file");
  return view;
}

const textAt = (view: DataView, at: number, length: number): string =>
  String.fromCharCode(...new Uint8Array(view.buffer, view.byteOffset + at, length));

const holds = (head: Uint8Array, at: number, text: string): boolean =>
  [...text].every((c, i) => head[at + i] === c.charCodeAt(0));

// ─── Sigma X3F ───────────────────────────────────────────────────────────────

const X3F_ROTATION_AT = 36;
/** From this version on (Quattro) the header is another one. */
const X3F_VERSION_4 = 0x40000;
export const X3F_IMAGE_HEADER = 28;
export const X3F_PREVIEW = 2;
const X3F_JPEG = 18;
/** A JPEG's EXIF is one segment, near its start. */
const JPEG_EXIF_BYTES = 80_000;
/** Far more than a camera writes. */
const MAX_RECORDS_BYTES = 1 << 20;

export interface X3fSection {
  type: string;
  at: number;
  length: number;
}

export async function x3fSections(file: FileParts): Promise<X3fSection[]> {
  const end = file.size - 4;
  const at = (await bytesAt(file, end, file.size)).getUint32(0, true);
  if (end - at > MAX_RECORDS_BYTES) return [];
  const directory = await bytesAt(file, at, end);
  if (textAt(directory, 0, 4) !== "SECd") return [];
  return Array.from({ length: directory.getUint32(8, true) }, (_, i) => {
    const entry = 12 + i * 12;
    return {
      at: directory.getUint32(entry, true),
      length: directory.getUint32(entry + 4, true),
      type: textAt(directory, entry + 8, 4),
    };
  });
}

/** Where the TIFF structure of the EXIF in the JPEG at `at` starts, or -1. */
type FindExif = (view: DataView, at: number) => number;

/** The EXIF block of the first preview that is a JPEG with one. */
async function x3fPreviewExif(file: FileParts, sections: X3fSection[], findExif: FindExif): Promise<Uint8Array | null> {
  for (const { type, at, length } of sections) {
    if (type !== "IMA2" && type !== "IMAG") continue;
    const image = await bytesAt(file, at, at + X3F_IMAGE_HEADER);
    if (image.getUint32(8, true) !== X3F_PREVIEW || image.getUint32(12, true) !== X3F_JPEG) continue;
    const start = await bytesAt(file, at, at + Math.min(length, JPEG_EXIF_BYTES));
    const exif = findExif(start, X3F_IMAGE_HEADER);
    if (exif >= 0) return new Uint8Array(start.buffer, exif).slice();
  }
  return null;
}

/** A PROP section's names and values: pairs of offsets into the UTF-16 text after them. */
function x3fProperties(section: DataView): Map<string, string> {
  const count = section.getUint32(8, true);
  const text = 24 + count * 8;
  const textFrom = (offset: number): string => {
    let out = "";
    for (let at = text + offset * 2; ; at += 2) {
      const code = section.getUint16(at, true);
      if (code === 0) return out.trim();
      out += String.fromCharCode(code);
    }
  };
  return new Map(
    Array.from({ length: count }, (_, i) => [
      textFrom(section.getUint32(24 + i * 8, true)),
      textFrom(section.getUint32(28 + i * 8, true)),
    ]),
  );
}

/** "1/160" or "0.8" in seconds. */
function secondsOf(speed: string | undefined): number | undefined {
  const [over, under = "1"] = speed?.split("/") ?? [];
  return over ? Number(over) / Number(under) : undefined;
}

async function readX3f(file: FileParts, findExif: FindExif): Promise<Uint8Array | null> {
  const sections = await x3fSections(file);
  const preview = await x3fPreviewExif(file, sections, findExif);
  if (preview) return preview;
  const prop = sections.find(({ type }) => type === "PROP");
  if (!prop || prop.length > MAX_RECORDS_BYTES) return null;
  const properties = x3fProperties(await bytesAt(file, prop.at, prop.at + prop.length));
  const header = await bytesAt(file, 0, X3F_ROTATION_AT + 4);
  const number = (name: string): number | undefined => {
    const text = properties.get(name);
    return text ? Number(text) : undefined;
  };
  // The camera names the stop it was set to; what it measured lies a little off.
  const [aperture, exposure] = [number("AP_DESC"), secondsOf(properties.get("SH_DESC"))];
  return exifBlock({
    make: properties.get("CAMMANUF"),
    model: properties.get("CAMMODEL"),
    taken: number("TIME"),
    rotation: header.getUint32(4, true) < X3F_VERSION_4 ? header.getInt32(X3F_ROTATION_AT, true) : undefined,
    iso: number("ISO"),
    aperture: above0(aperture) ? aperture : number("APERTURE"),
    exposure: above0(exposure) ? exposure : number("SHUTTER"),
    bias: number("EXPCOMP"),
    focal: number("FLENGTH"),
    focal35: number("FLEQ35MM"),
  });
}

// ─── Canon CRW ───────────────────────────────────────────────────────────────

const CIFF = {
  MakeModel: 0x080a,
  FocalLength: 0x1029,
  ShotInfo: 0x102a,
  ImageInfo: 0x1810,
  Exposure: 0x1818,
  CapturedTime: 0x180e,
  Properties: 0x300a,
} as const;

/** A tag's bits: held in the directory itself, its number, and its kind, of
 *  which two are heaps. */
const CIFF_INLINE = 0x4000;
const CIFF_NUMBER = 0x3fff;
const CIFF_KIND = 0x3800;
const CIFF_HEAPS: readonly number[] = [0x2800, 0x3000];
const CIFF_ENTRY = 10;
const MAX_HEAP_DEPTH = 8;

const viewOf = (view: DataView, at: number, length: number): DataView => {
  if (at + length > view.byteLength) throw new RangeError("outside the heap");
  return new DataView(view.buffer, view.byteOffset + at, length);
};

interface CiffEntry {
  tag: number;
  at: number;
  length: number;
}

/** The entries of the heap that `directory` ends, the last four bytes of which
 *  say where in the heap it starts. An inline one's bytes lie at `at` in it. */
function* ciffEntries(directory: DataView): Generator<CiffEntry & { inline: boolean }> {
  const count = directory.getUint16(0, true);
  for (let i = 0; i < count; i++) {
    const at = 2 + i * CIFF_ENTRY;
    const type = directory.getUint16(at, true);
    const tag = type & CIFF_NUMBER;
    if (type & CIFF_INLINE) yield { tag, at: at + 2, length: 8, inline: true };
    else yield { tag, at: directory.getUint32(at + 6, true), length: directory.getUint32(at + 2, true), inline: false };
  }
}

/** The records of `heap` and the heaps in it, the first of each tag. */
function ciffRecords(heap: DataView, records = new Map<number, DataView>(), depth = 0): Map<number, DataView> {
  if (depth > MAX_HEAP_DEPTH) throw new RangeError("heaps too deep");
  const from = heap.getUint32(heap.byteLength - 4, true);
  const directory = viewOf(heap, from, heap.byteLength - 4 - from);
  for (const { tag, at, length, inline } of ciffEntries(directory)) {
    const value = viewOf(inline ? directory : heap, at, length);
    if (CIFF_HEAPS.includes(tag & CIFF_KIND)) ciffRecords(value, records, depth + 1);
    else if (!records.has(tag)) records.set(tag, value);
  }
  return records;
}

/** An exposure value Canon holds in 32nds, 12 and 20 of which stand for a third
 *  and two thirds. */
function canonEv(value: number): number {
  const size = Math.abs(value);
  const part = size % 32;
  const thirds = part === 12 ? 32 / 3 : part === 20 ? 64 / 3 : part;
  return (Math.sign(value) * (size - part + thirds)) / 32;
}

/** The exposure in ShotInfo's words, where 1 EV is f/1.4, 1/2 s or twice the ISO. */
function shotInfoExposure(shot: DataView): Shot {
  const ev = (word: number) => canonEv(shot.getInt16(word * 2, true));
  const [auto, base, aperture] = [ev(1), ev(2), ev(4)];
  return {
    iso: base > 0 ? 100 * 2 ** (auto + base - 5) : undefined,
    ...(aperture > 0 ? { aperture: 2 ** (aperture / 2), exposure: 2 ** -ev(5) } : {}),
    bias: ev(6),
  };
}

const apexExposure = (values: DataView): Shot => ({
  bias: values.getFloat32(0, true),
  exposure: 2 ** -values.getFloat32(4, true),
  aperture: 2 ** (values.getFloat32(8, true) / 2),
});

function focalLength(record: DataView): number {
  const length = record.getUint16(2, true);
  // The PowerShots give it in 32nds of a millimetre.
  return record.getUint16(0, true) === 2 ? length / 32 : length;
}

async function readCrw(file: FileParts): Promise<Uint8Array | null> {
  const heapAt = (await bytesAt(file, 2, 6)).getUint32(0, true);
  const end = file.size - 4;
  const from = heapAt + (await bytesAt(file, end, file.size)).getUint32(0, true);
  if (end - from > MAX_RECORDS_BYTES) return null;
  const root = await bytesAt(file, from, end);
  const held = [...ciffEntries(root)].find(({ tag, inline }) => tag === CIFF.Properties && !inline);
  if (!held || held.length > MAX_RECORDS_BYTES) return null;
  const records = ciffRecords(await bytesAt(file, heapAt + held.at, heapAt + held.at + held.length));

  const named = records.get(CIFF.MakeModel);
  // Two texts, each ended by a zero; what follows them is whatever was in memory.
  const [make, model] = named ? textAt(named, 0, named.byteLength).split("\0") : [];
  const shotInfo = records.get(CIFF.ShotInfo);
  const apex = records.get(CIFF.Exposure);
  const focal = records.get(CIFF.FocalLength);
  const shot: Shot = {
    make: make?.trim(),
    model: model?.trim(),
    taken: records.get(CIFF.CapturedTime)?.getUint32(0, true),
    rotation: records.get(CIFF.ImageInfo)?.getInt32(12, true),
    ...(shotInfo ? shotInfoExposure(shotInfo) : apex ? apexExposure(apex) : {}),
    focal: focal && focalLength(focal),
  };
  return shot.make || above0(shot.taken) ? exifBlock(shot) : null;
}

// ─────────────────────────────────────────────────────────────────────────────

export const isX3f = (head: Uint8Array): boolean => holds(head, 0, "FOVb");
const isCrw = (head: Uint8Array): boolean => holds(head, 0, "II") && holds(head, 6, "HEAPCCDR");

/** Whether `head`, a file's first bytes, opens a RAW that keeps its details past
 *  the picture data. */
export const keepsRecordsLast = (head: Uint8Array): boolean => isX3f(head) || isCrw(head);

/** What such a RAW says of its photo, as an EXIF block; null for a file that is
 *  cut off or damaged. Never rejects, but where reading the file does. */
export async function readCameraRecords(
  file: FileParts,
  head: Uint8Array,
  findExif: FindExif,
): Promise<Uint8Array | null> {
  try {
    return isX3f(head) ? await readX3f(file, findExif) : await readCrw(file);
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}
