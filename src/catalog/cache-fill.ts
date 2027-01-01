// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// One photo's unit of work for the RAW cache: decode it as background work,
// judge the decode as Develop's open does, and write the entry (raw-cache.ts).
// The cache pass (import-photos.ts) runs it over a project; Develop runs it
// behind an open served from an entry written before 3.1.0, which lacks the
// decoded size and the centre sample the entry now keeps (cache-encode.ts).
// Each entry written is announced (cache-events.ts), so a view holding the
// photo from the entry as it was takes the decoded size and the sample at once.

import type { CatalogPhoto } from "./types";
import { bakeRotation, manualRotation, normalizeRotation, rotateFloatRGBA } from "./orient";
import { decodeRawToFloat } from "@/raw/decode";
import { worthKeeping } from "@/raw/decode-result";
import { acceptDecode } from "@/raw/accept-decode";
import { extractRawPreview } from "@/raw/raw-preview";
import { decoderMarkerId, hasDecodeMarker, markDecode, rawCacheGeneration, writeCachedPreview } from "@/raw/raw-cache";
import {
  photoCacheKey,
  photoMarkerKey,
  rawDecoders,
  rawSignature,
  recallDecoderVerdicts,
  settleDecoderVerdicts,
} from "@/raw/photo-cache-key";
import type { ChainEntry } from "./image-decoders";
import { cutSourceSample } from "@/rendering/source-sample";
import { getSettings } from "@/state/settings-store";
import { fileReadAgainSince, rememberLearned, hasCameraMatch, learnedMatch } from "./decode-learned";
import { emitCacheEntryFilled } from "./cache-events";
import { readsRawAsBefore } from "./file-reading";
import { keepsOlderReading } from "./raw-reading";
import { isSourceFile, sourceOriginalHeld } from "@/project/library-sources";

/** "refused": a write the cache could not take (the disk or the quota is full),
 *  which a pass counts to know when to stop. "busy": the photo is being decoded
 *  for another request, which may write its entry. "nothing": a failed or rejected
 *  decode (marked as the pass marks them), an abandoned one, a photo without
 *  a file, or one every decoder has failed on for good. */
export type CacheFillResult = "taken" | "refused" | "busy" | "nothing";

/** Which of `decoders` have failed on the photo for good, by marker id. */
async function ruledOutOf(markerKey: string, decoders: readonly ChainEntry[]): Promise<ReadonlySet<string>> {
  const ids = decoders.map(decoderMarkerId);
  const marked = await Promise.all(ids.map((id) => hasDecodeMarker(markerKey, "unsupported", id)));
  return new Set(ids.filter((_, i) => marked[i]));
}

const filling = new Map<string, Promise<unknown>>();

/** Resolves once the photo's entry isn't being filled: written, or given up on. */
export async function fillUnderWay(photo: CatalogPhoto): Promise<void> {
  await filling.get(photo.id)?.catch(() => undefined);
}

/** Decode the photo and write its cache entry, or mark what the decode showed.
 *  `generation` is the cache's when the work began (rawCacheGeneration), so the
 *  write and any marker land only in the project the work began in. `signal`
 *  abandons a decode still waiting for the pool, and once aborted nothing is
 *  written or marked. `keep`: the entry stays until the person removes it. */
export async function fillCacheEntry(
  photo: CatalogPhoto,
  generation: number,
  signal?: AbortSignal,
  keep = false,
): Promise<CacheFillResult> {
  const fill = decodeIntoCache(photo, generation, signal, keep);
  filling.set(photo.id, fill);
  try {
    return await fill;
  } finally {
    if (filling.get(photo.id) === fill) filling.delete(photo.id);
  }
}

async function decodeIntoCache(
  photo: CatalogPhoto,
  generation: number,
  signal: AbortSignal | undefined,
  keep: boolean,
): Promise<CacheFillResult> {
  if (!photo.fileHandle) return "nothing";
  // Background work never fetches a library source's original.
  if (isSourceFile(photo.fileHandle) && !(await sourceOriginalHeld(photo.fileHandle))) return "nothing";
  // A leading decoder that checks files first keys the photo by its answer.
  const recalling = recallDecoderVerdicts(photo);
  if (recalling) await recalling;
  // Markers are kept per decoder, under the key without the chain.
  const markerKey = photoMarkerKey(photo);
  // libraw's own marker, while it is the only decoder, keeps the photo out of
  // the cache pass's list already.
  let decoders = rawDecoders(photo);
  let ruledOut = decoders.some((entry) => "decoder" in entry) ? await ruledOutOf(markerKey, decoders) : undefined;
  if (ruledOut?.size === decoders.length) return "nothing";
  const file = await photo.fileHandle.getFile();
  if (signal?.aborted) return "nothing";
  const settling = settleDecoderVerdicts(photo, file, generation);
  if (settling && (await settling)) {
    decoders = rawDecoders(photo);
    ruledOut = decoders.some((entry) => "decoder" in entry) ? await ruledOutOf(markerKey, decoders) : undefined;
    if (ruledOut?.size === decoders.length) return "nothing";
  }
  const key = photoCacheKey(photo);
  const signature = rawSignature(photo);
  // Read once for the decode and the preview it is judged against, and only
  // by a decode that goes ahead: one passed over reads nothing.
  let bytes: ArrayBuffer | undefined;
  const read = async () => (bytes = await file.arrayBuffer());
  // Background: a photo opened in Develop meanwhile goes ahead of the queue.
  // Full size, not half: the entry's centre sample is read as native
  // resolution. The turn and the entry are made off this thread.
  const { rawCacheMaxEdge } = getSettings();
  const orientation = photo.exif?.orientation;
  const turn = manualRotation(photo.rotation ?? 0, orientation);
  const asShotMultipliers = photo.exif?.asShotMultipliers;
  const olderReading = readsRawAsBefore(photo);
  const f = await decodeRawToFloat(
    file,
    {
      background: true,
      signal,
      cacheEdge: rawCacheMaxEdge,
      ...(turn ? { turn } : {}),
      ...(orientation !== undefined ? { orientation } : {}),
      ...(asShotMultipliers ? { asShotMultipliers } : {}),
      ...(olderReading ? { olderReading } : {}),
      ...(ruledOut ? { ruledOut } : {}),
    },
    photo.relPath,
    read,
  );
  if (signal?.aborted) return "nothing";
  // Only a failure that would recur is remembered; any other is retried on a
  // later pass. A decoder that names none is libraw alone.
  for (const decoder of f.unsupportedBy ?? []) await markDecode(markerKey, "unsupported", generation, decoder);
  if ("failure" in f) {
    if (f.busy) return "busy";
    if (f.failure === "unsupported" && !f.unsupportedBy) await markDecode(markerKey, "unsupported", generation);
    return "nothing";
  }

  const rotateDeg = normalizeRotation(
    bakeRotation(photo.rotation ?? 0, photo.exif?.orientation, f.oriented ?? false) - (f.turned ?? 0),
  );
  const r = rotateFloatRGBA(f.data, f.width, f.height, rotateDeg);

  // Same ruling as Develop's open. A cached decode is served without a second
  // look, so a marginal or wrong-colour one would show on every open. The
  // preview is read only now, once there is a decode to judge.
  const preview = await extractRawPreview(file, bytes);
  bytes = undefined; // the whole file, held no longer than the preview needs it
  const { use: usable, newly, cache, match } = await acceptDecode(f, r, preview);
  if (signal?.aborted || !worthKeeping(f)) return "nothing";
  const use = usable && !(newly && (await keepsOlderReading(photo, false)));
  // Decoders that changed while the decode was asked for made a frame kept
  // under neither their key nor these; a later pass decodes the photo again.
  const keyed = (f.signature ?? "") === signature;
  // The camera match, as Develop's open learns it: most RAWs are decoded here
  // before they are first opened.
  if (use && keyed && !hasCameraMatch(photo, signature)) rememberLearned(photo, learnedMatch(match, photo, signature));
  if (!use || !cache) {
    // Either verdict would come out the same on every pass. A marginal decode
    // is still shown in Develop; a rejected one never is.
    await markDecode(photoMarkerKey(photo), use ? "suspicious" : "unsupported", generation, f.decoder);
    return "nothing";
  }
  if (!keyed || fileReadAgainSince(photo)) return "nothing";
  const verdicts = f.decoder === undefined ? undefined : { markerKey, decoder: f.decoder };
  if (!(await writeCachedPreview(key, r.data, r.width, r.height, generation, f.entry, verdicts, keep))) return "refused";
  // A write dropped because the project changed meanwhile also answers true;
  // its photo is no longer any view's to update.
  if (rawCacheGeneration() === generation) {
    emitCacheEntryFilled({
      photo,
      fullWidth: r.width,
      fullHeight: r.height,
      cutSample: () => cutSourceSample(r.data, r.width, r.height),
    });
  }
  return "taken";
}

// The entry being rewritten, by cache key and the project it began in.
let running: { key: string; generation: number } | null = null;
let waiting: { photo: CatalogPhoto; generation: number } | null = null;

/** Rewrite one entry from before 3.1.0 with the decoded size and the sample,
 *  behind the open it was served to; returns at once. One runs at a time (a
 *  decode holds hundreds of megabytes); the newest request made meanwhile
 *  waits and runs next, so the photo the user went to last is completed next,
 *  and any request waiting before it is dropped. A request for the entry
 *  already being rewritten is ignored: a photo shown again during its own
 *  rewrite asks again, and a second decode would write the same entry and
 *  push the photo waiting out of its place. The write lands only in the
 *  project the request began in (the generation guard in raw-cache.ts). */
export function completeCachedEntry(photo: CatalogPhoto, generation: number): void {
  const key = photoCacheKey(photo);
  if (running) {
    if (running.key === key && running.generation === generation) return;
    waiting = { photo, generation };
    return;
  }
  running = { key, generation };
  void fillCacheEntry(photo, generation)
    // The entry still serves as it is, so a failure is logged and let go.
    .catch((err: unknown) => console.warn("[cache] completion failed:", err))
    .finally(() => {
      running = null;
      const next = waiting;
      waiting = null;
      if (next) completeCachedEntry(next.photo, next.generation);
    });
}
