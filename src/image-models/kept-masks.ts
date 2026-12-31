// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The masks a photo keeps (api.imageModels.photoMask), one per model, in the
// photo's own data so reopening or exporting it, or another computer without
// the model, runs no model again. A mask depends on the photo's source and the
// model alone, not on the edit. The layout: version,
// count, then per entry the model's SHA-256 and the revision it was made for
// (each a u16 length and UTF-8), width and height (u32) and its bytes, the
// whole deflated after a one-byte tag.

import { contentsRevision } from "@/catalog/file-revision";
import type { CatalogPhoto } from "@/catalog/types";
import type { ImageModelSpec } from "@/extensions/api/image-models";

/** The photo data key: no dot, so no extension's key ("<id>.<key>") names it. */
export const KEPT_MASKS_KEY = "image-masks";
/** The long edge a mask is made at: the most a mask component's raster takes. */
export const MASK_EDGE = 2048;
/** Bumped when a change to how masks are made makes older ones worth redoing. */
export const MASK_VERSION = 1;

const VERSION = 1;
const PACKED_VERSION = 2;
const HEADER_BYTES = 3;
const MAX_ENTRIES = 16;
const MAX_UNPACKED_BYTES = MAX_ENTRIES * (MASK_EDGE * MASK_EDGE + 1024);
const SHA256 = /^[0-9a-f]{64}$/;

export interface KeptMask {
  sha256: string;
  /** What it was made from: maskRev's answer. */
  rev: string;
  width: number;
  height: number;
  data: Uint8Array;
}

/** A short hash of `text` (FNV-1a), for naming what it describes. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** What tells one photo's source from another. */
export type MaskSource = Pick<CatalogPhoto, "id" | "copyOf" | "relPath" | "fileSize" | "fileRevision"> &
  Partial<Pick<CatalogPhoto, "rotation">>;

/** What a photo's source is: a virtual copy shares its original's, and a
 *  replaced file or a rotation reads as another source. */
export function sourceKeyOf(photo: MaskSource): string {
  const change = contentsRevision(photo);
  return `${photo.copyOf ?? photo.id}|${photo.relPath}|${photo.fileSize}|${photo.rotation ?? 0}${change ? `|${change}` : ""}`;
}

/** What a mask was made from: the model's file, how it reads the photo, and
 *  the photo's source. */
export function maskRev(model: ImageModelSpec, sourceKey: string): string {
  const reads = [model.inputSize, ...model.mean, ...model.std, model.activation].join(",");
  return hash(`${model.sha256.toLowerCase()}|${reads}|${sourceKey}|${MASK_EDGE}|${MASK_VERSION}`);
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function encodeMasks(entries: readonly KeptMask[]): Uint8Array {
  const strings = entries.map((e) => [e.sha256, e.rev].map((s) => encoder.encode(s)));
  let size = HEADER_BYTES;
  entries.forEach((e, i) => {
    size += strings[i].reduce((n, s) => n + 2 + s.length, 0) + 8 + e.data.length;
  });
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  out[0] = VERSION;
  view.setUint16(1, entries.length, true);
  let at = HEADER_BYTES;
  entries.forEach((e, i) => {
    for (const s of strings[i]) {
      view.setUint16(at, s.length, true);
      out.set(s, at + 2);
      at += 2 + s.length;
    }
    view.setUint32(at, e.width, true);
    view.setUint32(at + 4, e.height, true);
    out.set(e.data, at + 8);
    at += 8 + e.data.length;
  });
  return out;
}

/** Null for anything that isn't a blob this version wrote whole. */
function decodeMasks(bytes: Uint8Array): KeptMask[] | null {
  if (bytes.length < HEADER_BYTES || bytes[0] !== VERSION) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint16(1, true);
  if (count > MAX_ENTRIES) return null;
  const entries: KeptMask[] = [];
  let at = HEADER_BYTES;
  for (let i = 0; i < count; i++) {
    const strings: string[] = [];
    for (let s = 0; s < 2; s++) {
      if (at + 2 > bytes.length) return null;
      const length = view.getUint16(at, true);
      if (at + 2 + length > bytes.length) return null;
      strings.push(decoder.decode(bytes.subarray(at + 2, at + 2 + length)));
      at += 2 + length;
    }
    if (at + 8 > bytes.length) return null;
    const width = view.getUint32(at, true);
    const height = view.getUint32(at + 4, true);
    at += 8;
    const n = width * height;
    const [sha256, rev] = strings;
    if (!SHA256.test(sha256) || width > MASK_EDGE || height > MASK_EDGE || at + n > bytes.length) return null;
    entries.push({ sha256, rev, width, height, data: bytes.slice(at, at + n) });
    at += n;
  }
  return at === bytes.length ? entries : null;
}

async function transform(bytes: Uint8Array, stream: CompressionStream | DecompressionStream, limit: number): Promise<Uint8Array | null> {
  const writer = stream.writable.getWriter();
  writer
    .write(new Uint8Array(bytes))
    .then(() => writer.close())
    .catch(() => undefined);
  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

/** The layout, deflated: a soft mask shrinks to a small fraction of its pixels. */
export async function packMasks(entries: readonly KeptMask[]): Promise<Uint8Array> {
  const deflated = await transform(encodeMasks(entries.slice(-MAX_ENTRIES)), new CompressionStream("deflate"), Infinity);
  if (!deflated) throw new RangeError("masks too large to pack");
  const out = new Uint8Array(1 + deflated.length);
  out[0] = PACKED_VERSION;
  out.set(deflated, 1);
  return out;
}

/** Null for anything this version didn't pack whole. */
export async function unpackMasks(bytes: Uint8Array): Promise<KeptMask[] | null> {
  if (bytes.length < 2 || bytes[0] !== PACKED_VERSION) return null;
  try {
    const inflated = await transform(bytes.subarray(1), new DecompressionStream("deflate"), MAX_UNPACKED_BYTES);
    return inflated && decodeMasks(inflated);
  } catch {
    return null;
  }
}
