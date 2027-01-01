// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Develop-preview cache: store decoded RAW files in the open project's
// .safelight/raw folder (in IndexedDB, scoped to the project, where the cache
// worker can't reach the folder) so subsequent Develop opens load fast instead
// of re-running libraw (~50ms vs 3-8s).
//
// Cache key = relPath + fileSize + baked rotation, and the decoders that read
// the file when an extension's leads them (image-decoders.ts chainSignature).
// Derived entirely from the
// catalogue record so the prefetch skip-check needs no getFile (which reads the
// whole RAW off disk in Electron). A size-changing edit misses automatically; an
// in-place edit that preserves byte size (e.g. EXIF/metadata rewrite) keeps the
// stale entry until the file is read again, which drops it and names the new
// contents in the key (see reimportPhotos in import-passes.ts, photo-cache-key.ts).
//
// Format: scene-linear RGBA as IEEE 754 half floats, gzip-compressed. The first
// cache stored an 8-bit JPEG, which only has ~256 levels/channel — a +5 exposure
// push (×32) then stretched the bright sky into visible posterizing bands (and
// JPEG's lossy chroma made it rainbow). The next stored 16-bit sRGB: smooth
// under a push, but clamped to [0, 1], so a reopened RAW lost the highlight
// headroom and the camera matrix's small negatives its first open rendered
// from. Half floats keep both at ~11 bits of relative precision in the same
// 2 bytes/channel; gzip keeps the blob near a large JPEG's size. On load the
// renderer decodes them and takes the same scene-linear float path as a fresh
// decode; see WebGLRenderer.setImage.
//
// All heavy I/O (gzip/gunzip, IndexedDB transactions, filesystem reads/writes,
// downsample + half-float encoding for writes) runs in a dedicated cache worker
// so the main thread is never blocked.

import { getSettings } from "@/state/settings-store";
import type { ChainEntry } from "@/catalog/image-decoders";
import { isOfficialDecoder, officialMarkerId } from "@/catalog/official-decoders";
import type { CachedPreview, EncodedEntry } from "./cache-encode";
import {
  setCacheDirOnWorker,
  workerReadCachedPreview,
  workerWriteCachedPreview,
  workerWriteMarker,
  workerReadMarker,
  workerDeleteCachedPreview,
  workerClearRawCache,
  workerCachedKeys,
} from "./cache-bridge";

// ─── Key helpers ─────────────────────────────────────────────────────────────

// The version prefix is the cache contract: bump it whenever the float decode
// or the stored encoding changes (v6: half-float entries that keep headroom and
// negatives; v5: libraw output linearized, white point restored, Fujifilm
// exposure bias applied). `signature`: image-decoders.ts chainSignature for the
// file's format, "" while libraw leads, so the keys libraw's decodes were
// always kept under stay as they were.
export function rawCacheKey(
  relPath: string,
  fileSize: number,
  rotation = 0,
  signature = "",
): string {
  const key = `${rawCacheKeyStart(relPath)}:${fileSize}:${rotation}`;
  return signature ? `${key}:${signature}` : key;
}

/** What every key of `relPath` starts with, whatever its size and turn. */
export const rawCacheKeyStart = (relPath: string): string => `v6:${relPath}`;

// ─── Decode markers ──────────────────────────────────────────────────────────

/** The id libraw's markers are kept under: "libraw-" and the version of its
 *  decoder, the LibRaw release and the revision of what it calls unsupported.
 *  Another version leaves every older marker unread, so each marked photo is
 *  tried once more. */
export const librawMarkerId = (): string => officialMarkerId("libraw");

/** The id `entry`'s markers are kept under: librawMarkerId for libraw, an
 *  extension's decoder's id and version for one of an extension's, so its next
 *  version tries each marked photo again. */
export function decoderMarkerId(entry: ChainEntry): string {
  if ("decoder" in entry) return `${entry.id}@${entry.version}`;
  return isOfficialDecoder(entry.id) ? officialMarkerId(entry.id) : librawMarkerId();
}

// A RAW the decoder can't use would be decoded again on every Develop open and
// every "Cache all" pass. A marker beside its cache entry keeps the verdict:
// "unsupported" (nothing usable: Develop shows the camera's preview at once) or
// "suspicious" (shown but never cached: only the background pass skips it).
// Each decoder keeps its own, under the key the photo's cache entry has while
// libraw leads (rawCacheKey with no signature); `decoder` is its marker id and
// libraw's by default.
export type DecodeMarker = "unsupported" | "suspicious";
const MARKERS: readonly DecodeMarker[] = ["unsupported", "suspicious"];

// A verdict counts once two sessions have reached it. One session's failure
// may be its own (a file read while it was still being copied), and the marker
// would travel with the project folder to other machines. So the first strike
// leaves a tentative marker that nothing honours; a strike from a session
// loaded after it makes it final. A window already open at the first strike
// can't confirm it: two windows open at once aren't two launches. Each marker
// holds who struck it last and when: one random id per page load, and the time.
type Strikes = 1 | 2;
const SESSION = Array.from(crypto.getRandomValues(new Uint32Array(2)), (n) =>
  n.toString(36),
).join("");
const LOADED_AT = Date.now();

function strikeText(): string {
  return `${SESSION} ${Date.now()}`;
}

/** Whether this session's strike makes a tentative marker holding `text` final. */
function confirms(text: string): boolean {
  const [session, at] = text.split(" ");
  // A marker from before strikes carried a time (or with an unreadable one)
  // has no time to compare: it counts as struck before this load.
  return session !== SESSION && !(Number(at) >= LOADED_AT);
}

function markerKey(cacheKey: string, marker: DecodeMarker, strikes: Strikes, decoder = librawMarkerId()): string {
  return `${marker}@${decoder}#${strikes}:${cacheKey}`;
}

/** The key of the photo's final marker of that kind, the one lookups honour. */
export function decodeMarkerKey(cacheKey: string, marker: DecodeMarker, decoder = librawMarkerId()): string {
  return markerKey(cacheKey, marker, 2, decoder);
}

function markerKeysOf(cacheKey: string, decoders: readonly string[] = [librawMarkerId()]): string[] {
  return decoders.flatMap((decoder) =>
    MARKERS.flatMap((marker) => [markerKey(cacheKey, marker, 1, decoder), markerKey(cacheKey, marker, 2, decoder)]),
  );
}

/** The cache key a current final marker stands for, or null for any other key. */
function markedKey(stored: string): string | null {
  for (const marker of MARKERS) {
    const prefix = decodeMarkerKey("", marker);
    if (stored.startsWith(prefix)) return stored.slice(prefix.length);
  }
  return null;
}

// ─── Project-folder cache ────────────────────────────────────────────────────

// A key names a file by its path and size inside its project, so the same key
// in another project's folder stands for another photo. Work that decodes for
// the cache takes the generation when it begins and hands it to the write,
// which is dropped once the folder has changed.
let cacheDir: FileSystemDirectoryHandle | null | undefined;
let generation = 0;

export function setRawCacheDir(dir: FileSystemDirectoryHandle | null): void {
  if (dir !== cacheDir) {
    cacheDir = dir;
    generation++;
  }
  setCacheDirOnWorker(dir);
}

export function rawCacheGeneration(): number {
  return generation;
}

// ─── Public API ──────────────────────────────────────────────────────────────

export async function readCachedPreview(
  key: string,
  opts?: { sample?: boolean },
): Promise<CachedPreview | null> {
  try {
    // With the cache off, only what the person asked to keep is served.
    return await workerReadCachedPreview(key, opts?.sample ?? false, !getSettings().rawCacheEnabled);
  } catch {
    return null;
  }
}

/** What the cache holds, by key. `done`: the keys nothing needs decoding for,
 *  each photo with a final marker from the current decoder and each entry that
 *  keeps the decoded size and the centre sample. `stale`: entries written before
 *  3.1.0, which serve but keep neither; a photo in `done` is never in it. */
export async function cacheListing(): Promise<{ done: Set<string>; stale: Set<string> }> {
  const done = new Set<string>();
  const stale = new Set<string>();
  if (!getSettings().rawCacheEnabled) return { done, stale };
  try {
    for (const { key, complete } of await workerCachedKeys()) {
      const marked = markedKey(key);
      if (marked !== null) done.add(marked);
      else if (complete) done.add(key);
      else stale.add(key);
    }
  } catch {
    // An unreadable cache reads as empty: the pass decodes, the writes land or
    // are refused on their own merits.
  }
  // An old entry can outlive a later verdict on its photo, and decoding the
  // photo again would only reach the same verdict.
  for (const key of done) stale.delete(key);
  return { done, stale };
}

/** The keys nothing needs decoding for; see cacheListing. */
export async function cachedKeys(): Promise<Set<string>> {
  return (await cacheListing()).done;
}

/**
 * Whether the cache could take the write: false only when the write itself
 * failed (the disk or the storage quota is full, say), which a caller filling
 * the cache in bulk needs to know. A write left undone because the cache is
 * off or the project changed is not a failure. `entry`: the entry the decode
 * already built from `data`, off the main thread (see workerWriteCachedPreview).
 * `verdicts`: whose markers the accepted decode clears, and the key they are
 * kept under; libraw's under `key` when not given. `keep`: the person asked for
 * this entry (offline-copies.ts), so it is written with the cache off too and
 * stays until they remove it.
 */
export async function writeCachedPreview(
  key: string,
  data: Float32Array,
  width: number,
  height: number,
  begunIn: number,
  entry?: EncodedEntry,
  verdicts?: { markerKey: string; decoder?: string },
  keep = false,
): Promise<boolean> {
  if (!getSettings().rawCacheEnabled && !keep) return true;
  // Checked in the same synchronous step that queues the write, so a folder
  // change made after the check is queued, and reaches the worker, after it.
  if (begunIn !== generation) return true;
  const cleared = verdicts
    ? markerKeysOf(verdicts.markerKey, [verdicts.decoder ?? librawMarkerId()])
    : markerKeysOf(key);
  try {
    // An accepted decode outranks any verdict struck against the photo before.
    const [stored] = await Promise.all([
      workerWriteCachedPreview(key, data, width, height, getSettings().rawCacheMaxEdge, entry, keep),
      ...cleared.map((k) => workerDeleteCachedPreview(k)),
    ]);
    return stored;
  } catch {
    // Cache write failure is non-fatal — the next load will just re-decode.
    return false;
  }
}

/** One strike against the photo by `decoder`: a definitive failure of this kind. */
export async function markDecode(
  cacheKey: string,
  marker: DecodeMarker,
  begunIn: number,
  decoder = librawMarkerId(),
): Promise<void> {
  if (!getSettings().rawCacheEnabled) return;
  // As for writeCachedPreview: a decode begun in another project marks nothing.
  if (begunIn !== generation) return;
  const tentative = markerKey(cacheKey, marker, 1, decoder);
  const final = markerKey(cacheKey, marker, 2, decoder);
  try {
    const [finalBy, firstBy] = await Promise.all([
      workerReadMarker(final),
      workerReadMarker(tentative),
    ]);
    // Checked again in the step that queues the writes, as above.
    if (finalBy !== null || begunIn !== generation) return;
    if (firstBy === null) {
      await workerWriteMarker(tentative, strikeText());
    } else if (confirms(firstBy)) {
      await Promise.all([
        workerWriteMarker(final, strikeText()),
        workerDeleteCachedPreview(tentative),
      ]);
    }
  } catch {
    // Without the strike the photo is only decoded again.
  }
}

/** Whether the photo carries a final marker of that kind from `decoder`. */
export async function hasDecodeMarker(
  cacheKey: string,
  marker: DecodeMarker,
  decoder = librawMarkerId(),
): Promise<boolean> {
  if (!getSettings().rawCacheEnabled) return false;
  try {
    return (await workerReadMarker(decodeMarkerKey(cacheKey, marker, decoder))) !== null;
  } catch {
    return false;
  }
}

// The photo's markers go with its preview: whatever makes the preview stale
// (Reimport, the file leaving the disk) makes the decoder's verdict stale too.
// `spareKept`: an entry the person asked to keep (offline-copies.ts) stays.
export async function deleteCachedPreview(
  key: string,
  decoders?: readonly string[],
  { spareKept = false }: { spareKept?: boolean } = {},
): Promise<void> {
  const keys = [key, ...markerKeysOf(key, decoders), ...(decoders ?? []).map((decoder) => verdictKey(key, decoder))];
  await Promise.all(keys.map((k) => workerDeleteCachedPreview(k, spareKept).catch(() => {})));
}

// What a decoder that checks files first (ImageDecoderContribution.accepts)
// answered about the photo, beside its markers, so a later session keys the
// photo without reading the original (photo-cache-key.ts). One answer stands:
// it depends on the file and the decoder's version alone.
function verdictKey(cacheKey: string, decoder: string): string {
  return `verdict@${decoder}:${cacheKey}`;
}

const ACCEPTS = "accepts";
const DECLINES = "declines";

/** What `decoder` answered about the photo when asked whether it reads it, or
 *  undefined when no answer is kept. */
export async function readDecoderVerdict(cacheKey: string, decoder: string): Promise<boolean | undefined> {
  if (!getSettings().rawCacheEnabled) return undefined;
  try {
    const text = await workerReadMarker(verdictKey(cacheKey, decoder));
    return text === ACCEPTS ? true : text === DECLINES ? false : undefined;
  } catch {
    return undefined;
  }
}

/** Keep `decoder`'s answer about the photo; as for markDecode, only in the
 *  project the question began in. */
export async function writeDecoderVerdict(
  cacheKey: string,
  decoder: string,
  accepts: boolean,
  begunIn: number,
): Promise<void> {
  if (!getSettings().rawCacheEnabled || begunIn !== generation) return;
  try {
    await workerWriteMarker(verdictKey(cacheKey, decoder), accepts ? ACCEPTS : DECLINES);
  } catch {
    // Without it the photo's original is read once more to ask again.
  }
}

/** Rejects when the cache worker can't be reached at all. */
export function clearRawCache(): Promise<{ failed: number }> {
  return workerClearRawCache();
}
