// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import {
  TEMPERATURE_MAX_K,
  TEMPERATURE_MIN_K,
  kelvinFromWhiteBalanceGains,
  whiteBalanceMultipliers,
} from "@/rendering/blackbody";
import { keepsRecordsLast, readCameraRecords } from "@/raw/camera-records";
import type { FileParts } from "@/raw/file-parts";
import { isHeifHead, readHeifExif, readHeifXmp } from "@/raw/heif-container";
import { asciiEntry, type RawExifEntry, type RawExifIfds } from "./exif-block";
import type { ExifData } from "./types";

// Lightweight, dependency-free EXIF reader. Handles JPEG (Exif APP1), TIFF-based
// formats including RAW (NEF, DNG, CR2, ARW, and RW2 and ORF, which write their
// maker's version word), Fujifilm RAF, which keeps its EXIF in the JPEG preview
// it embeds, Minolta MRW, which holds a TIFF structure in a block of its own, HEIF,
// which keeps it in an item anywhere in the file, and Sigma X3F and Canon CRW,
// which keep theirs past the picture data (raw/camera-records.ts). We only
// read the tags the app surfaces; everything else is ignored. All parsing stays client-side.

/** Which version of this reader reads a file: raised when it learns to find a
 *  capture time it missed, so the photos it found none in are read again
 *  (CatalogPhoto.undatedBy). */
export const EXIF_READER = 2;

/** As far into a file as parseExif reads, but for those that keep their EXIF
 *  elsewhere (readsPastHead): EXIF and MakerNotes sit near the file start. */
export const EXIF_HEAD_BYTES = 1 << 20;
// Text tags land in catalog.json, which is written on every save.
const ASCII_MAX_CHARS = 8 << 10;

// TIFF field type -> byte size.
const TYPE_SIZE: Record<number, number> = {
  1: 1, // BYTE
  2: 1, // ASCII
  3: 2, // SHORT
  4: 4, // LONG
  5: 8, // RATIONAL
  7: 1, // UNDEFINED
  9: 4, // SLONG
  10: 8, // SRATIONAL
};

const TIFF_VERSION = 42;
const PANASONIC_VERSION = 0x55; // RW2, RWL and Panasonic's RAW
const OLYMPUS_VERSIONS = [0x4f52, 0x5352]; // ORF: "RO" and "RS"
const VERSIONS = new Set([TIFF_VERSION, PANASONIC_VERSION, ...OLYMPUS_VERSIONS]);

const TAG = {
  JpgFromRaw: 0x002e, // Panasonic's embedded JPEG
  ImageDescription: 0x010e,
  Make: 0x010f,
  Model: 0x0110,
  Orientation: 0x0112,
  Software: 0x0131,
  DateTime: 0x0132,
  Artist: 0x013b,
  Copyright: 0x8298,
  ExifIFD: 0x8769,
  GPSIFD: 0x8825,
  MakerNote: 0x927c,
  PixelXDimension: 0xa002,
  PixelYDimension: 0xa003,
  InteropIFD: 0xa005,
  MsPadding: 0xea1c,
  ExposureTime: 0x829a,
  FNumber: 0x829d,
  ExposureProgram: 0x8822,
  ISO: 0x8827,
  DateTimeOriginal: 0x9003,
  SubSecTimeOriginal: 0x9291,
  ExposureBias: 0x9204,
  MaxAperture: 0x9205,
  SubjectDistance: 0x9206,
  MeteringMode: 0x9207,
  LightSource: 0x9208,
  Flash: 0x9209,
  FocalLength: 0x920a,
  ColorSpace: 0xa001,
  ExposureMode: 0xa402,
  WhiteBalance: 0xa403,
  FocalLength35mm: 0xa405,
  SceneCaptureType: 0xa406,
  BodySerial: 0xa431,
  LensMake: 0xa433,
  LensModel: 0xa434,
  LensSerial: 0xa435,
  UniqueCameraModel: 0xc614,
  ColorMatrix1: 0xc621,
  ColorMatrix2: 0xc622,
  AsShotNeutral: 0xc628,
  CalibrationIlluminant1: 0xc65a,
  CalibrationIlluminant2: 0xc65b,
} as const;

const GPS_TAG = {
  LatitudeRef: 0x0001,
  Latitude: 0x0002,
  LongitudeRef: 0x0003,
  Longitude: 0x0004,
  AltitudeRef: 0x0005,
  Altitude: 0x0006,
} as const;

interface Reader {
  view: DataView;
  base: number; // byte offset of the TIFF header within the buffer
  le: boolean; // little-endian
}

interface Entry {
  type: number;
  count: number;
  valueOffset: number; // offset of the inline value / value-pointer field
}

/** A reader of the TIFF structure whose header is at `base`, with its first IFD,
 *  or null when the version word there isn't one Safelight reads. */
function openTiff(view: DataView, base: number): { r: Reader; ifd0: Map<number, Entry> } | null {
  const le = view.getUint16(base, false) === 0x4949;
  if (!VERSIONS.has(view.getUint16(base + 2, le))) return null;
  const r: Reader = { view, base, le };
  return { r, ifd0: readIFD(r, view.getUint32(base + 4, le)) };
}

/** Offset of the TIFF header in the EXIF of the JPEG a Panasonic RAW embeds, or
 *  -1. Older bodies write most of their EXIF only there. A structure inside a
 *  JPEG has none of its own. */
function panasonicJpegExif(r: Reader, ifd0: Map<number, Entry>): number {
  const jpg = ifd0.get(TAG.JpgFromRaw);
  if (!jpg || r.base !== 0 || r.view.getUint16(2, r.le) !== PANASONIC_VERSION) return -1;
  const at = dataOffset(r, jpg);
  if (at + 4 > r.view.byteLength || r.view.getUint16(at, false) !== 0xffd8) return -1;
  return jpegExif(r.view, at);
}

const readHead = (file: FileParts): Promise<ArrayBuffer> =>
  file.slice(0, Math.min(file.size, EXIF_HEAD_BYTES)).arrayBuffer();

/** Whether the file that opens with `head` keeps its EXIF where only the whole
 *  file, or FileParts of it, can lead: the head alone gives none. */
export const readsPastHead = (head: Uint8Array): boolean => isHeifHead(head) || keepsRecordsLast(head);

const jpegExif = (view: DataView, soi: number): number => findApp1(view, soi, EXIF_JPEG_SIG)?.start ?? -1;

/** The file's EXIF TIFF structure and where in `view` it starts. */
async function locateTiff(file: FileParts, head: ArrayBuffer): Promise<{ view: DataView; base: number } | null> {
  const bytes = new Uint8Array(head);
  if (readsPastHead(bytes)) {
    const tiff = isHeifHead(bytes) ? await readHeifExif(file) : await readCameraRecords(file, bytes, jpegExif);
    return tiff ? { view: new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength), base: 0 } : null;
  }
  const view = new DataView(head);
  const base = findTiffStart(view);
  return base < 0 ? null : { view, base };
}

export async function parseExif(file: FileParts): Promise<ExifData> {
  try {
    const head = await readHead(file);
    const view = new DataView(head);
    if (isCr3Head(view)) return parseCr3(view) ?? {};
    const tiff = await locateTiff(file, head);
    return tiff ? parseTiff(tiff.view, tiff.base) : {};
  } catch {
    return {};
  }
}

// Convert an EXIF "YYYY:MM:DD HH:MM:SS" string to an epoch millisecond value.
export function parseExifDate(s: string | undefined): number | undefined {
  if (!s) return undefined;
  const m = s.match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (!m) return undefined;
  const [, y, mo, d, h, mi, se] = m;
  // An unset camera clock writes zeros, which Date would roll back to 1899.
  if (+y < 1800 || +mo === 0 || +d === 0) return undefined;
  const t = new Date(+y, +mo - 1, +d, +h, +mi, +se).getTime();
  return Number.isNaN(t) ? undefined : t;
}

const CAPTURE_TIME = /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/;

/** When a photo was taken, in milliseconds on one fixed clock: the camera's
 *  reading taken as UTC, with its sub-seconds, so a time-lapse keeps its order
 *  across a daylight-saving change and only differences mean anything. Null
 *  without a usable time. */
export function captureTimeMs(exif: Pick<ExifData, "dateTimeOriginal" | "subSecTimeOriginal">): number | null {
  const match = exif.dateTimeOriginal ? CAPTURE_TIME.exec(exif.dateTimeOriginal.trim()) : null;
  if (!match) return null;
  const [year, month, day, hour, minute, second] = match.slice(1).map(Number);
  if (year < 1800 || month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) return null;
  const digits = (exif.subSecTimeOriginal ?? "").replace(/\D/g, "").slice(0, 3).padEnd(3, "0");
  return Date.UTC(year, month - 1, day, hour, minute, second) + Number(digits);
}

const SHUTTER = /^(\d+(?:\.\d+)?)(?:\/(\d+(?:\.\d+)?))?s?$/;

/** A photo's shutter speed in seconds, from the text parseExif writes ("1/250",
 *  "2.5s") or a bare number; null without a usable speed. */
export function shutterSeconds(exif: Pick<ExifData, "shutterSpeed">): number | null {
  const match = exif.shutterSpeed ? SHUTTER.exec(exif.shutterSpeed.trim()) : null;
  if (!match) return null;
  const seconds = match[2] === undefined ? Number(match[1]) : Number(match[1]) / Number(match[2]);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

// ---------------------------------------------------------------------------
// Raw-entry harvest for export
//
// parseExif above interprets tags for display; exports instead need the source
// file's entries back intact so they can be re-serialized into the exported
// image (see modules/export/exif-write). Only entries that survive relocation
// are returned: IFD0 by whitelist (its remaining tags describe the source
// raster — strips, tiles, sub-IFDs, thumbnails), the Exif IFD by blocklist
// (MakerNotes and the Interop pointer embed source-file offsets; colour space
// and pixel dimensions are rewritten by the export), the GPS IFD wholesale.
// Value bytes are normalized to little-endian so the writer needs no
// byte-order handling.
// ---------------------------------------------------------------------------

const IFD0_HARVEST = new Set<number>([
  TAG.ImageDescription,
  TAG.Make,
  TAG.Model,
  TAG.DateTime,
  TAG.Artist,
  TAG.Copyright,
]);

const EXIF_HARVEST_SKIP = new Set<number>([
  TAG.MakerNote,
  TAG.InteropIFD,
  TAG.ColorSpace,
  TAG.PixelXDimension,
  TAG.PixelYDimension,
  TAG.MsPadding,
]);

const HARVEST_MAX_VALUE = 8 << 10; // sanity cap; no relocatable tag is bigger

export async function readExifEntries(file: FileParts): Promise<RawExifIfds | null> {
  try {
    const head = await readHead(file);
    const view = new DataView(head);
    let ifds: RawExifIfds | null;
    if (isCr3Head(view)) ifds = harvestCr3(view);
    else {
      const tiff = await locateTiff(file, head);
      ifds = tiff && harvestIfds(tiff.view, tiff.base);
    }
    return ifds && (ifds.ifd0.length || ifds.exif.length || ifds.gps.length) ? ifds : null;
  } catch {
    return null;
  }
}

function harvestIfds(view: DataView, base: number): RawExifIfds | null {
  const tiff = openTiff(view, base);
  if (!tiff) return null;
  const { r, ifd0: ifd0Map } = tiff;
  const sub = (ptr: Entry | undefined): Map<number, Entry> => {
    const off = numTag(r, ptr);
    return off === undefined ? new Map() : readIFD(r, off);
  };
  const own: RawExifIfds = {
    ifd0: withMissing(
      uniqueCameraEntries(r, ifd0Map),
      harvestEntries(r, ifd0Map, (tag) => IFD0_HARVEST.has(tag)),
    ),
    exif: withMissing(
      harvestEntries(r, sub(ifd0Map.get(TAG.ExifIFD)), (tag) => !EXIF_HARVEST_SKIP.has(tag)),
      harvestEntries(r, ifd0Map, (tag) => tag === TAG.DateTimeOriginal),
    ),
    gps: harvestEntries(r, sub(ifd0Map.get(TAG.GPSIFD)), () => true),
  };
  const jpg = panasonicJpegExif(r, ifd0Map);
  const embedded = jpg < 0 ? null : harvestIfds(view, jpg);
  if (!embedded) return own;
  return {
    ifd0: withMissing(own.ifd0, embedded.ifd0),
    exif: withMissing(own.exif, embedded.exif),
    gps: own.gps.length ? own.gps : embedded.gps,
  };
}

function harvestCr3(view: DataView): RawExifIfds | null {
  const blocks = cr3Blocks(view);
  if (!blocks) return null;
  const own = harvestIfds(blocks.ifd0, 0) ?? { ifd0: [], exif: [], gps: [] };
  const { exif, gps } = blocks;
  return {
    ifd0: own.ifd0,
    exif: exif ? harvestEntries(exif.r, exif.ifd, (tag) => !EXIF_HARVEST_SKIP.has(tag)) : own.exif,
    gps: gps ? harvestEntries(gps.r, gps.ifd, () => true) : own.gps,
  };
}

/** Make and Model entries for a camera only UniqueCameraModel names. */
function uniqueCameraEntries(r: Reader, ifd0: Map<number, Entry>): RawExifEntry[] {
  const camera = uniqueCamera(r, ifd0);
  return camera ? [asciiEntry(TAG.Make, camera.make), asciiEntry(TAG.Model, camera.model)] : [];
}

/** `entries`, then those of `more` whose tags it lacks. */
function withMissing(entries: RawExifEntry[], more: RawExifEntry[]): RawExifEntry[] {
  const held = new Set(entries.map((e) => e.tag));
  return [...entries, ...more.filter((e) => !held.has(e.tag))];
}

function harvestEntries(
  r: Reader,
  entries: Map<number, Entry>,
  keep: (tag: number) => boolean,
): RawExifEntry[] {
  const out: RawExifEntry[] = [];
  for (const [tag, e] of entries) {
    if (!keep(tag)) continue;
    const value = valueBytesLE(r, e);
    if (value) out.push({ tag, type: e.type, count: e.count, value });
  }
  return out;
}

function valueBytesLE(r: Reader, e: Entry): Uint8Array | null {
  const unit = TYPE_SIZE[e.type];
  if (!unit) return null;
  const size = unit * e.count;
  if (size === 0 || size > HARVEST_MAX_VALUE) return null;
  const at = dataOffset(r, e);
  if (at < 0 || at + size > r.view.byteLength) return null;
  const out = new Uint8Array(size);
  // Word width for byte swapping: SHORT is 2, the LONG-based types 4 (a
  // RATIONAL is two LONG words). Byte-granular types copy verbatim.
  const word = unit === 1 ? 1 : e.type === 3 ? 2 : 4;
  if (word === 1 || r.le) {
    for (let i = 0; i < size; i++) out[i] = r.view.getUint8(at + i);
  } else {
    for (let i = 0; i < size; i += word) {
      for (let k = 0; k < word; k++) out[i + k] = r.view.getUint8(at + i + (word - 1 - k));
    }
  }
  return out;
}

// XMP photo metadata (star rating, colour label, keywords, title). Cameras and
// editing apps write these into an XMP packet rather than EXIF tags — Nikon
// stores the in-camera star rating here, which is what Windows Explorer shows.
// We read the packet (TIFF/RAW tag 0x02bc, or a JPEG XMP APP1 segment) and pull
// out the handful of fields the catalogue tracks.
export interface XmpData {
  rating?: number; // 0..5 stars
  colorLabel?: string; // raw label string, e.g. "Red"
  keywords?: string[];
  title?: string;
}

const XMP_TAG = 0x02bc; // TIFF IFD0 tag carrying the XMP packet
const XMP_JPEG_SIG = "http://ns.adobe.com/xap/1.0/\0"; // JPEG XMP APP1 header

export async function parseXmp(file: FileParts): Promise<XmpData> {
  try {
    const head = await readHead(file);
    if (isHeifHead(new Uint8Array(head))) {
      const xmp = await readHeifXmp(file);
      return xmp ? parseXmpText(new TextDecoder("utf-8").decode(xmp)) : {};
    }
    const text = extractXmpText(new DataView(head));
    return text ? parseXmpText(text) : {};
  } catch {
    return {};
  }
}

function extractXmpText(view: DataView): string | null {
  const container = locateMetadata(view);
  if (!container) return null;
  if (container.kind === "tiff") return extractXmpFromTiff(view, container.start);
  const xmp = findApp1(view, container.start, XMP_JPEG_SIG);
  return xmp ? decodeUtf8(view, xmp.start, xmp.end) : null;
}

function extractXmpFromTiff(view: DataView, base: number): string | null {
  const tiff = openTiff(view, base);
  if (!tiff) return null;
  const { r, ifd0 } = tiff;
  const e = ifd0.get(XMP_TAG);
  if (!e) return null;
  const start = dataOffset(r, e);
  if (start < 0 || start >= view.byteLength) return null;
  return decodeUtf8(view, start, Math.min(start + e.count, view.byteLength));
}

function matchAscii(view: DataView, at: number, sig: string): boolean {
  if (at + sig.length > view.byteLength) return false;
  for (let i = 0; i < sig.length; i++) {
    if (view.getUint8(at + i) !== sig.charCodeAt(i)) return false;
  }
  return true;
}

function decodeUtf8(view: DataView, start: number, end: number): string {
  const bytes = new Uint8Array(view.buffer, view.byteOffset + start, end - start);
  return new TextDecoder("utf-8").decode(bytes);
}

function parseXmpText(xmp: string): XmpData {
  const out: XmpData = {};
  const rating = xmpValue(xmp, "xmp:Rating");
  if (rating !== undefined) {
    const n = Math.round(Number(rating));
    if (Number.isFinite(n) && n >= 0 && n <= 5) out.rating = n;
  }
  const label = xmpValue(xmp, "xmp:Label");
  if (label) out.colorLabel = label;
  const title = rdfBagItems(xmp, "dc:title")[0];
  if (title) out.title = title;
  const keywords = rdfBagItems(xmp, "dc:subject");
  if (keywords.length) out.keywords = keywords;
  return out;
}

// The packet can be a megabyte of a damaged file, so elements are found with
// forward-only scans: a regex retrying from every opener of an unclosed
// element costs quadratic time.
const XMP_MAX_ITEMS = 10_000;

// Index just past the '>' of the first `<tag ...>` start tag at or after
// `from`, or -1. The name must end at whitespace or '>', so a name that's a
// prefix of another (xmp:Rating vs xmp:RatingPercent) doesn't collide. When
// the first such opener never reaches a '>', no later one can either.
function startTagEnd(xmp: string, tag: string, from: number): number {
  const open = `<${tag}`;
  for (let at = xmp.indexOf(open, from); at >= 0; at = xmp.indexOf(open, at + 1)) {
    const next = xmp.charAt(at + open.length);
    if (next === ">") return at + open.length + 1;
    if (/\s/.test(next)) {
      const end = xmp.indexOf(">", at + open.length);
      return end < 0 ? -1 : end + 1;
    }
  }
  return -1;
}

// An XMP property is serialized either as an element (<xmp:Rating>1</xmp:Rating>)
// or as an attribute on rdf:Description (xmp:Rating="1") — handle both forms. An
// element counts only when plain text runs up to its closing tag. The attribute
// regex stays linear: every candidate holds a quote, so each value scan ends at
// the next candidate at the latest.
function xmpValue(xmp: string, tag: string): string | undefined {
  const close = `</${tag}>`;
  // Openers before the first '<' past a failed one share its '>' and so fail too.
  for (let start = startTagEnd(xmp, tag, 0); start >= 0; ) {
    const end = xmp.indexOf("<", start);
    if (end < 0) break;
    if (xmp.startsWith(close, end)) return decodeEntities(xmp.slice(start, end).trim());
    start = startTagEnd(xmp, tag, end);
  }
  const attr = new RegExp(`\\s${tag}="([^"]*)"`).exec(xmp);
  if (attr) return decodeEntities(attr[1].trim());
  return undefined;
}

// dc:subject (keywords) and dc:title are rdf:Bag / rdf:Alt containers of
// rdf:li entries.
function rdfBagItems(xmp: string, tag: string): string[] {
  const blockStart = startTagEnd(xmp, tag, 0);
  if (blockStart < 0) return [];
  const blockEnd = xmp.indexOf(`</${tag}>`, blockStart);
  if (blockEnd < 0) return [];
  const block = xmp.slice(blockStart, blockEnd);
  const close = "</rdf:li>";
  const items: string[] = [];
  for (let start = startTagEnd(block, "rdf:li", 0); start >= 0 && items.length < XMP_MAX_ITEMS; ) {
    const end = block.indexOf(close, start);
    if (end < 0) break;
    const v = decodeEntities(block.slice(start, end).trim());
    if (v) items.push(v);
    start = startTagEnd(block, "rdf:li", end + close.length);
  }
  return items;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

// Where a file keeps its EXIF and XMP: a TIFF header (TIFF-based RAW, or the one
// in a Minolta MRW's TTW block), or the APP segments of a JPEG — the file itself, or the preview a Fujifilm RAF
// embeds, which carries the RAF's whole EXIF block. The RAF header stores that
// preview's offset at byte 84 and its length at 88, big-endian.
interface MetadataContainer {
  kind: "tiff" | "jpeg";
  /** Offset of the TIFF header, or of the JPEG's SOI marker. */
  start: number;
}

const RAF_MAGIC = "FUJIFILMCCD-RAW";
const RAF_JPEG_OFFSET_AT = 84;
const EXIF_JPEG_SIG = "Exif\0\0";

/** Whether a file is a Fujifilm RAW (RAF), by its opening bytes. */
export function isFujifilmRaw(buffer: ArrayBuffer): boolean {
  return matchAscii(new DataView(buffer), 0, RAF_MAGIC);
}

const MRW_BLOCKS_AT = 8;
const MRW_EXIF_BLOCK = "\0TTW";

/** Offset of the TIFF header a Minolta MRW holds, or -1: the file opens with
 *  blocks, each a name, a length and that many bytes. */
function mrwTiff(view: DataView): number {
  const le = matchAscii(view, 0, "\0MRI");
  if (!le && !matchAscii(view, 0, "\0MRM")) return -1;
  for (let at = MRW_BLOCKS_AT; at + 12 <= view.byteLength; at += 8 + view.getUint32(at + 4, le)) {
    if (matchAscii(view, at, MRW_EXIF_BLOCK)) return at + 8;
  }
  return -1;
}

function locateMetadata(view: DataView): MetadataContainer | null {
  if (view.byteLength < 4) return null;
  const head = view.getUint16(0, false);
  if (head === 0xffd8) return { kind: "jpeg", start: 0 };
  if (head === 0x4949 || head === 0x4d4d) return { kind: "tiff", start: 0 };
  const mrw = mrwTiff(view);
  if (mrw >= 0) return { kind: "tiff", start: mrw };
  if (!matchAscii(view, 0, RAF_MAGIC) || view.byteLength < RAF_JPEG_OFFSET_AT + 4) return null;
  const jpeg = view.getUint32(RAF_JPEG_OFFSET_AT, false);
  if (jpeg + 4 > view.byteLength || view.getUint16(jpeg, false) !== 0xffd8) return null;
  return { kind: "jpeg", start: jpeg };
}

/** Payload bounds of the first APP1 segment opening with `signature`, walking
 *  the JPEG's segments from its SOI at `soi` up to the scan data. */
function findApp1(
  view: DataView,
  soi: number,
  signature: string,
): { start: number; end: number } | null {
  let off = soi + 2;
  while (off + 4 <= view.byteLength) {
    if (view.getUint8(off) !== 0xff) break;
    const marker = view.getUint8(off + 1);
    if (marker === 0xda || marker === 0xd9) break; // SOS / EOI -> no more metadata
    const len = view.getUint16(off + 2, false);
    if (marker === 0xe1 && matchAscii(view, off + 4, signature)) {
      return { start: off + 4 + signature.length, end: Math.min(off + 2 + len, view.byteLength) };
    }
    off += 2 + len;
  }
  return null;
}

/** Offset of the TIFF header holding the file's EXIF, or -1. */
function findTiffStart(view: DataView): number {
  const container = locateMetadata(view);
  if (!container) return -1;
  if (container.kind === "tiff") return container.start;
  return jpegExif(view, container.start);
}

/** The camera UniqueCameraModel names, when Make and Model don't: some linear
 *  DNG writers keep it there alone, its maker's name first ("NIKON D3400"). */
function uniqueCamera(r: Reader, ifd0: Map<number, Entry>): { make: string; model: string } | null {
  if (asciiTag(r, ifd0.get(TAG.Make)) || asciiTag(r, ifd0.get(TAG.Model))) return null;
  const model = asciiTag(r, ifd0.get(TAG.UniqueCameraModel));
  return model ? { make: model.split(/\s+/)[0], model } : null;
}

function parseTiff(view: DataView, base: number): ExifData {
  const tiff = openTiff(view, base);
  if (!tiff) return {};
  const { r, ifd0 } = tiff;
  const exif: ExifData = {};

  const desc = asciiTag(r, ifd0.get(TAG.ImageDescription));
  if (desc) exif.imageDescription = desc;
  const make = asciiTag(r, ifd0.get(TAG.Make));
  if (make) exif.cameraMake = make;
  const model = asciiTag(r, ifd0.get(TAG.Model));
  if (model) exif.cameraModel = model;
  const unique = uniqueCamera(r, ifd0);
  if (unique) {
    exif.cameraMake = unique.make;
    exif.cameraModel = unique.model;
  }
  const software = asciiTag(r, ifd0.get(TAG.Software));
  if (software) exif.software = software;
  const artist = asciiTag(r, ifd0.get(TAG.Artist));
  if (artist) exif.artist = artist;
  const copyright = asciiTag(r, ifd0.get(TAG.Copyright));
  if (copyright) exif.copyright = copyright;

  const orientation = numTag(r, ifd0.get(TAG.Orientation));
  if (orientation !== undefined) exif.orientation = orientation;

  // Where TIFF/EP puts it: the Leica M8's DNGs have none in their Exif IFD.
  const date = asciiTag(r, ifd0.get(TAG.DateTimeOriginal));
  if (date) exif.dateTimeOriginal = date;

  const exifPtr = numTag(r, ifd0.get(TAG.ExifIFD));
  if (exifPtr !== undefined) readExifIfd(r, readIFD(r, exifPtr), exif);

  const gpsPtr = numTag(r, ifd0.get(TAG.GPSIFD));
  if (gpsPtr !== undefined) readGpsIfd(r, readIFD(r, gpsPtr), exif);

  // DNG AsShotNeutral — sits in IFD0, gives per-channel neutral values.
  const asnEntry = ifd0.get(TAG.AsShotNeutral);
  if (asnEntry) {
    const asn = readRationals(r, asnEntry);
    if (asn.length >= 3 && asn[0] > 0 && asn[1] > 0 && asn[2] > 0) {
      const neutral: Vec3 = [asn[0], asn[1], asn[2]];
      const multipliers = whiteBalanceMultipliers(1 / neutral[0], 1 / neutral[1], 1 / neutral[2]);
      if (multipliers) exif.asShotMultipliers = multipliers;
      const kelvin =
        cctFromCameraNeutral(neutral, readCalibrations(r, ifd0)) ??
        kelvinFromWhiteBalanceGains(1 / neutral[0], 1 / neutral[1], 1 / neutral[2]);
      if (kelvin !== undefined && kelvin >= TEMPERATURE_MIN_K && kelvin <= TEMPERATURE_MAX_K) {
        exif.colorTemperature = kelvin;
      }
    }
  }

  const jpg = panasonicJpegExif(r, ifd0);
  if (jpg < 0) return exif;
  // Not the JPEG's orientation: the decode turns the frame by the RAW's own.
  const { orientation: _, ...embedded } = parseTiff(view, jpg);
  return { ...embedded, ...exif };
}

/** The Exif IFD's tags, into `exif`. */
function readExifIfd(r: Reader, e: Map<number, Entry>, exif: ExifData): void {
  const fnumber = ratTag(r, e.get(TAG.FNumber));
  if (fnumber !== undefined) exif.aperture = round(fnumber, 1);

  const focal = ratTag(r, e.get(TAG.FocalLength));
  if (focal !== undefined) exif.focalLength = Math.round(focal);

  const focal35 = numTag(r, e.get(TAG.FocalLength35mm));
  if (focal35 !== undefined && focal35 > 0) exif.focalLength35mm = focal35;

  const iso = numTag(r, e.get(TAG.ISO));
  if (iso !== undefined) exif.iso = iso;

  const exposure = ratTag(r, e.get(TAG.ExposureTime));
  if (exposure !== undefined) exif.shutterSpeed = formatShutter(exposure);

  const bias = ratTag(r, e.get(TAG.ExposureBias));
  if (bias !== undefined) exif.exposureCompensation = round(bias, 2);

  const program = numTag(r, e.get(TAG.ExposureProgram));
  if (program !== undefined) exif.exposureProgram = formatExposureProgram(program);

  const metering = numTag(r, e.get(TAG.MeteringMode));
  if (metering !== undefined) exif.meteringMode = formatMeteringMode(metering);

  const wb = resolveWhiteBalance(
    numTag(r, e.get(TAG.LightSource)),
    numTag(r, e.get(TAG.WhiteBalance)),
  );
  if (wb) exif.whiteBalance = wb;

  const flash = numTag(r, e.get(TAG.Flash));
  if (flash !== undefined) exif.flash = formatFlash(flash);

  const date = asciiTag(r, e.get(TAG.DateTimeOriginal));
  if (date) exif.dateTimeOriginal = date;

  const subSec = asciiTag(r, e.get(TAG.SubSecTimeOriginal))?.replace(/\D/g, "");
  if (subSec) exif.subSecTimeOriginal = subSec;

  const maxAp = ratTag(r, e.get(TAG.MaxAperture));
  if (maxAp !== undefined) exif.maxAperture = round(Math.pow(Math.SQRT2, maxAp), 1);

  const subDist = ratTag(r, e.get(TAG.SubjectDistance));
  if (subDist !== undefined && subDist > 0 && subDist < 65535) exif.subjectDistance = round(subDist, 2);

  const colorSpace = numTag(r, e.get(TAG.ColorSpace));
  if (colorSpace !== undefined) exif.colorSpace = formatColorSpace(colorSpace);

  const expMode = numTag(r, e.get(TAG.ExposureMode));
  if (expMode !== undefined) exif.exposureMode = formatExposureMode(expMode);

  const scene = numTag(r, e.get(TAG.SceneCaptureType));
  if (scene !== undefined) exif.sceneCaptureType = formatSceneCaptureType(scene);

  const bodySerial = asciiTag(r, e.get(TAG.BodySerial));
  if (bodySerial) exif.bodySerial = bodySerial;
  const lensMake = asciiTag(r, e.get(TAG.LensMake));
  if (lensMake) exif.lensMake = lensMake;
  const lens = asciiTag(r, e.get(TAG.LensModel));
  if (lens) exif.lens = lens;
  const lensSerial = asciiTag(r, e.get(TAG.LensSerial));
  if (lensSerial) exif.lensSerial = lensSerial;
}

/** The GPS IFD's position, into `exif`. */
function readGpsIfd(r: Reader, g: Map<number, Entry>, exif: ExifData): void {
  const lat = parseGpsCoord(r, g.get(GPS_TAG.Latitude), g.get(GPS_TAG.LatitudeRef), 90);
  const lon = parseGpsCoord(r, g.get(GPS_TAG.Longitude), g.get(GPS_TAG.LongitudeRef), 180);
  if (lat !== undefined) exif.gpsLatitude = lat;
  if (lon !== undefined) exif.gpsLongitude = lon;
  const altEntry = g.get(GPS_TAG.Altitude);
  if (altEntry) {
    let alt = ratTag(r, altEntry);
    if (alt !== undefined) {
      const altRef = numTagByte(r, g.get(GPS_TAG.AltitudeRef));
      if (altRef === 1) alt = -alt;
      exif.gpsAltitude = round(alt, 1);
    }
  }
}

// ---------------------------------------------------------------------------
// Canon CR3
//
// An ISO media file whose moov box holds a Canon uuid box, in which CMT1, CMT2
// and CMT4 are each a whole TIFF block: CMT1 IFD0, CMT2 the Exif IFD and CMT4
// the GPS IFD, each as its block's first IFD. They sit ahead of the picture
// data, within the head parseExif reads.
// ---------------------------------------------------------------------------

const CR3_UUID = [0x85, 0xc0, 0xb6, 0x87, 0x82, 0x0f, 0x11, 0xe0, 0x81, 0x11, 0xf4, 0xce, 0x46, 0x2b, 0x6a, 0x48];

function isCr3Head(view: DataView): boolean {
  return view.byteLength >= 12 && matchAscii(view, 4, "ftyp") && matchAscii(view, 8, "crx ");
}

interface Box {
  type: string;
  start: number;
  end: number;
}

/** The boxes between `start` and `end`, each whole within the view; a box cut
 *  off by the end of what was read ends the list. */
function boxes(view: DataView, start: number, end: number): Box[] {
  const out: Box[] = [];
  let at = start;
  while (at + 8 <= end) {
    let size = view.getUint32(at, false);
    let header = 8;
    if (size === 1) {
      if (at + 16 > end) break;
      size = Number(view.getBigUint64(at + 8, false));
      header = 16;
    } else if (size === 0) size = end - at;
    if (size < header || at + size > end) break;
    let type = "";
    for (let i = 0; i < 4; i++) type += String.fromCharCode(view.getUint8(at + 4 + i));
    out.push({ type, start: at + header, end: at + size });
    at += size;
  }
  return out;
}

function isCanonUuid(view: DataView, box: Box): boolean {
  return box.end - box.start >= 16 && CR3_UUID.every((b, i) => view.getUint8(box.start + i) === b);
}

interface TiffBlock {
  r: Reader;
  ifd: Map<number, Entry>;
}

/** A TIFF block's reader and its first IFD, or null when it isn't one. */
function tiffBlock(view: DataView, box: Box | undefined): TiffBlock | null {
  if (!box || box.end - box.start < 8) return null;
  const block = new DataView(view.buffer, view.byteOffset + box.start, box.end - box.start);
  const order = block.getUint16(0, false);
  if (order !== 0x4949 && order !== 0x4d4d) return null;
  const le = order === 0x4949;
  if (block.getUint16(2, le) !== TIFF_VERSION) return null;
  const r: Reader = { view: block, base: 0, le };
  return { r, ifd: readIFD(r, block.getUint32(4, le)) };
}

/** The blocks of a CR3's metadata: CMT1 whole, and the IFDs of CMT2 and CMT4. */
function cr3Blocks(view: DataView): { ifd0: DataView; exif: TiffBlock | null; gps: TiffBlock | null } | null {
  const moov = boxes(view, 0, view.byteLength).find((b) => b.type === "moov");
  const canon = moov && boxes(view, moov.start, moov.end).find((b) => b.type === "uuid" && isCanonUuid(view, b));
  if (!canon) return null;
  const parts = boxes(view, canon.start + 16, canon.end);
  const part = (type: string) => parts.find((b) => b.type === type);
  const cmt1 = part("CMT1");
  if (!cmt1) return null;
  return {
    ifd0: new DataView(view.buffer, view.byteOffset + cmt1.start, cmt1.end - cmt1.start),
    exif: tiffBlock(view, part("CMT2")),
    gps: tiffBlock(view, part("CMT4")),
  };
}

function parseCr3(view: DataView): ExifData | null {
  const blocks = cr3Blocks(view);
  if (!blocks) return null;
  const exif = parseTiff(blocks.ifd0, 0);
  if (blocks.exif) readExifIfd(blocks.exif.r, blocks.exif.ifd, exif);
  if (blocks.gps) readGpsIfd(blocks.gps.r, blocks.gps.ifd, exif);
  return exif;
}

// Read an array of RATIONAL or SRATIONAL values as numbers; a zero denominator
// reads as `zeroDenominator`.
function readRationals(r: Reader, e: Entry, zeroDenominator = 0): number[] {
  if (e.type !== 5 && e.type !== 10) return [];
  const signed = e.type === 10;
  const sz = 8;
  const start = dataOffset(r, e);
  const out: number[] = [];
  for (let i = 0; i < e.count; i++) {
    const off = start + i * sz;
    if (off + sz > r.view.byteLength) break;
    const num = signed ? r.view.getInt32(off, r.le) : r.view.getUint32(off, r.le);
    const den = signed ? r.view.getInt32(off + 4, r.le) : r.view.getUint32(off + 4, r.le);
    out.push(den === 0 ? zeroDenominator : num / den);
  }
  return out;
}

// ---------------------------------------------------------------------------
// DNG colour temperature
//
// AsShotNeutral is expressed in the camera's own raw space, so its channel
// ratios say nothing about Kelvin until they are carried into XYZ through the
// camera's colour matrix. The DNG colour-calibration tags carry that matrix —
// up to two of them, each tied to a calibration illuminant — and the pair is
// interpolated by temperature, which is the value we are solving for. Hence the
// fixed point below: guess a chromaticity, build the matrix its temperature
// selects, map the neutral through it, and repeat until the guess stops moving.
// ---------------------------------------------------------------------------

type Vec3 = readonly [number, number, number];
// Row-major 3×3. The nine-element length is gated where the tag is read, which
// is the only place a matrix enters this file.
type Matrix3 = readonly number[];

interface Calibration {
  matrix: Matrix3; // XYZ (D50) -> camera raw
  kelvin: number; // calibration illuminant, 0 when unrecognized
}

// EXIF LightSource codes -> Kelvin, following dng_sdk's
// dng_camera_profile::IlluminantToTemperature. Fluorescent entries are the
// midpoint of the range the standard gives them. Codes outside this table
// (including 0 "unknown" and 255 "other") leave the matrix uninterpolatable.
const ILLUMINANT_KELVIN: Record<number, number> = {
  1: 5500, // Daylight
  2: 4200, // Fluorescent
  3: 2850, // Tungsten
  4: 5500, // Flash
  9: 5500, // Fine weather
  10: 6500, // Cloudy weather
  11: 7500, // Shade
  12: 6400, // Daylight fluorescent
  13: 5000, // Day white fluorescent
  14: 4200, // Cool white fluorescent
  15: 3450, // White fluorescent
  17: 2850, // Standard light A
  18: 5500, // Standard light B
  19: 6500, // Standard light C
  20: 5500, // D55
  21: 6500, // D65
  22: 7500, // D75
  23: 5000, // D50
  24: 3200, // ISO studio tungsten
};

// Seed for the fixed point — the DNG spec's own reference white.
const D50_XY: readonly [number, number] = [0.3457, 0.3585];
const CCT_PASSES = 30;
const CCT_EPSILON = 1e-7;

function readCalibrations(r: Reader, ifd0: Map<number, Entry>): Calibration[] {
  const pairs: Array<[number, number]> = [
    [TAG.ColorMatrix1, TAG.CalibrationIlluminant1],
    [TAG.ColorMatrix2, TAG.CalibrationIlluminant2],
  ];
  const out: Calibration[] = [];
  for (const [matrixTag, illuminantTag] of pairs) {
    const entry = ifd0.get(matrixTag);
    if (!entry) continue;
    const matrix = readRationals(r, entry);
    // 9 values = a 3-colour camera. 4-colour bodies write 12 and their neutral
    // has four channels, which this 3×3 path cannot represent.
    if (matrix.length !== 9) continue;
    out.push({ matrix, kelvin: ILLUMINANT_KELVIN[numTag(r, ifd0.get(illuminantTag)) ?? 0] ?? 0 });
  }
  return out;
}

// Correlated colour temperature of an xy chromaticity — McCamy's cubic
// approximation, within a few Kelvin across the range cameras calibrate over.
function cctFromXy(x: number, y: number): number {
  const n = (x - 0.332) / (0.1858 - y);
  return ((449 * n + 3525) * n + 6823.3) * n + 5520.33;
}

function invert3(m: Matrix3): Matrix3 | undefined {
  const [a, b, c, d, e, f, g, h, i] = m;
  const c0 = e * i - f * h;
  const c1 = f * g - d * i;
  const c2 = d * h - e * g;
  const det = a * c0 + b * c1 + c * c2;
  if (!isFinite(det) || Math.abs(det) < 1e-12) return undefined;
  const s = 1 / det;
  return [
    c0 * s, (c * h - b * i) * s, (b * f - c * e) * s,
    c1 * s, (a * i - c * g) * s, (c * d - a * f) * s,
    c2 * s, (b * g - a * h) * s, (a * e - b * d) * s,
  ];
}

function apply3(m: Matrix3, v: Vec3): Vec3 {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ];
}

// The XYZ->camera matrix for a given white point. Two calibrations are blended
// in reciprocal-Kelvin space (the DNG spec's rule); anything else — one matrix,
// an unrecognized illuminant, or two calibrations sharing a temperature — uses
// the first matrix as written.
function xyzToCamera(calibrations: readonly Calibration[], kelvin: number): Matrix3 {
  if (calibrations.length < 2) return calibrations[0].matrix;
  const [low, high] = [...calibrations].sort((a, b) => a.kelvin - b.kelvin);
  if (!low.kelvin || !high.kelvin || low.kelvin === high.kelvin) return calibrations[0].matrix;
  if (kelvin <= low.kelvin) return low.matrix;
  if (kelvin >= high.kelvin) return high.matrix;
  const w = (1 / kelvin - 1 / high.kelvin) / (1 / low.kelvin - 1 / high.kelvin);
  return low.matrix.map((v, i) => w * v + (1 - w) * high.matrix[i]);
}

/**
 * True correlated colour temperature of a camera-space neutral, or undefined
 * when the DNG calibration tags are absent or unusable (singular matrix, a
 * neutral that maps outside the visible cone). Rounded to the 10 K the
 * temperature slider steps in.
 */
function cctFromCameraNeutral(
  neutral: Vec3,
  calibrations: readonly Calibration[],
): number | undefined {
  if (calibrations.length === 0) return undefined;
  let [x, y] = D50_XY;
  for (let pass = 0; pass < CCT_PASSES; pass++) {
    const inverse = invert3(xyzToCamera(calibrations, cctFromXy(x, y)));
    if (!inverse) return undefined;
    const [X, Y, Z] = apply3(inverse, neutral);
    const sum = X + Y + Z;
    if (!(sum > 0) || !isFinite(sum)) return undefined;
    const nextX = X / sum;
    const nextY = Y / sum;
    const settled = Math.abs(nextX - x) + Math.abs(nextY - y) < CCT_EPSILON;
    x = nextX;
    y = nextY;
    if (settled) break;
  }
  const kelvin = cctFromXy(x, y);
  return isFinite(kelvin) ? Math.round(kelvin / 10) * 10 : undefined;
}

function readIFD(r: Reader, ifdOffset: number): Map<number, Entry> {
  const map = new Map<number, Entry>();
  const { view, base, le } = r;
  const at = base + ifdOffset;
  if (at < 0 || at + 2 > view.byteLength) return map;
  const count = view.getUint16(at, le);
  let p = at + 2;
  for (let i = 0; i < count; i++) {
    if (p + 12 > view.byteLength) break;
    const tag = view.getUint16(p, le);
    map.set(tag, {
      type: view.getUint16(p + 2, le),
      count: view.getUint32(p + 4, le),
      valueOffset: p + 8,
    });
    p += 12;
  }
  return map;
}

// Absolute buffer offset where an entry's data lives (inline when it fits in
// the 4-byte field, otherwise a TIFF-relative pointer).
function dataOffset(r: Reader, e: Entry): number {
  const size = (TYPE_SIZE[e.type] ?? 1) * e.count;
  return size <= 4 ? e.valueOffset : r.base + r.view.getUint32(e.valueOffset, r.le);
}

function asciiTag(r: Reader, e: Entry | undefined): string | undefined {
  if (!e || e.type !== 2) return undefined;
  const start = dataOffset(r, e);
  if (start < 0 || start + e.count > r.view.byteLength) return undefined;
  const end = start + Math.min(e.count, ASCII_MAX_CHARS);
  let s = "";
  for (let i = start; i < end; i++) {
    const c = r.view.getUint8(i);
    if (c === 0) break;
    s += String.fromCharCode(c);
  }
  return s.trim() || undefined;
}

function numTag(r: Reader, e: Entry | undefined): number | undefined {
  if (!e) return undefined;
  const off = dataOffset(r, e);
  if (off < 0 || off + (TYPE_SIZE[e.type] ?? 0) > r.view.byteLength) return undefined;
  switch (e.type) {
    case 3:
      return r.view.getUint16(off, r.le);
    case 4:
      return r.view.getUint32(off, r.le);
    case 9:
      return r.view.getInt32(off, r.le);
    default:
      return undefined;
  }
}

function ratTag(r: Reader, e: Entry | undefined): number | undefined {
  if (!e || (e.type !== 5 && e.type !== 10)) return undefined;
  const off = dataOffset(r, e);
  if (off < 0 || off + 8 > r.view.byteLength) return undefined;
  const signed = e.type === 10;
  const num = signed ? r.view.getInt32(off, r.le) : r.view.getUint32(off, r.le);
  const den = signed
    ? r.view.getInt32(off + 4, r.le)
    : r.view.getUint32(off + 4, r.le);
  return den === 0 ? undefined : num / den;
}

function numTagByte(r: Reader, e: Entry | undefined): number | undefined {
  if (!e || e.type !== 1) return undefined;
  const off = dataOffset(r, e);
  if (off < 0 || off >= r.view.byteLength) return undefined;
  return r.view.getUint8(off);
}

// A camera without a fix writes 0/0 rationals; read as 0 they would put the
// photo at 0°, 0° on the map. `maxDegrees`: 90 for latitude, 180 for longitude.
function parseGpsCoord(
  r: Reader,
  coordEntry: Entry | undefined,
  refEntry: Entry | undefined,
  maxDegrees: number,
): number | undefined {
  if (!coordEntry) return undefined;
  const parts = readRationals(r, coordEntry, NaN).slice(0, 3);
  if (parts.length < 3 || !parts.every(Number.isFinite)) return undefined;
  let deg = parts[0] + parts[1] / 60 + parts[2] / 3600;
  if (Math.abs(deg) > maxDegrees) return undefined;
  const ref = asciiTag(r, refEntry);
  if (ref === "S" || ref === "W") deg = -deg;
  return round(deg, 6);
}

const EXPOSURE_PROGRAM: Record<number, string> = {
  1: "Manual",
  2: "Program",
  3: "Aperture priority",
  4: "Shutter priority",
  5: "Creative",
  6: "Action",
  7: "Portrait",
  8: "Landscape",
};

function formatExposureProgram(v: number): string | undefined {
  return EXPOSURE_PROGRAM[v];
}

const METERING_MODE: Record<number, string> = {
  1: "Average",
  2: "Center-weighted",
  3: "Spot",
  4: "Multi-spot",
  5: "Multi-segment",
  6: "Partial",
};

function formatMeteringMode(v: number): string | undefined {
  return METERING_MODE[v];
}

const LIGHT_SOURCE: Record<number, string> = {
  1: "Daylight",
  2: "Fluorescent",
  3: "Tungsten",
  4: "Flash",
  9: "Fine weather",
  10: "Cloudy",
  11: "Shade",
  12: "Daylight fluorescent",
  13: "Day white fluorescent",
  14: "Cool white fluorescent",
  15: "White fluorescent",
  17: "Standard light A",
  18: "Standard light B",
  19: "Standard light C",
  20: "D55",
  21: "D65",
  22: "D75",
  23: "D50",
  24: "ISO studio tungsten",
};

function resolveWhiteBalance(
  lightSource: number | undefined,
  whiteBalance: number | undefined,
): string | undefined {
  if (lightSource !== undefined && LIGHT_SOURCE[lightSource]) return LIGHT_SOURCE[lightSource];
  if (whiteBalance === 0) return "Auto";
  if (whiteBalance === 1) return "Manual";
  return undefined;
}

function formatColorSpace(v: number): string | undefined {
  if (v === 1) return "sRGB";
  if (v === 2) return "Adobe RGB";
  if (v === 65535) return "Uncalibrated";
  return undefined;
}

const EXPOSURE_MODE: Record<number, string> = {
  0: "Auto",
  1: "Manual",
  2: "Auto bracket",
};

function formatExposureMode(v: number): string | undefined {
  return EXPOSURE_MODE[v];
}

const SCENE_CAPTURE: Record<number, string> = {
  0: "Standard",
  1: "Landscape",
  2: "Portrait",
  3: "Night",
};

function formatSceneCaptureType(v: number): string | undefined {
  return SCENE_CAPTURE[v];
}

function formatFlash(v: number): string {
  const fired = (v & 1) !== 0;
  const mode = (v >> 3) & 3; // 0=unknown, 1=compulsory, 2=suppressed, 3=auto
  if (mode === 3) return fired ? "Auto, fired" : "Auto, did not fire";
  if (mode === 2) return "Off";
  if (mode === 1) return fired ? "On, fired" : "On, did not fire";
  return fired ? "Fired" : "Did not fire";
}

function formatShutter(t: number): string {
  if (t <= 0) return "";
  if (t >= 1) return `${round(t, 1)}s`;
  return `1/${Math.round(1 / t)}`;
}

function round(v: number, dp: number): number {
  const f = 10 ** dp;
  return Math.round(v * f) / f;
}
