// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { CatalogPhoto } from "./types";
import {
  extractRawPreview,
  extractRawPreviewDecoded,
  isRawFile,
  sensorNativeImage,
} from "@/raw/raw-preview";
import { rgbaBitmap, type CodesFrom } from "@/raw/file-codes";
import { decodeRawToBitmap, decodeRawToFloat, decodeUnderWay, type RawDecodeRequest } from "@/raw/decode";
import { worthKeeping, type DecodeFailure } from "@/raw/decode-result";
import { acceptDecode, matchCameraPreview } from "@/raw/accept-decode";
import { samplePreview, type PreviewSample } from "@/raw/preview-sample";
import { halfLumaSamples } from "@/raw/camera-match";
import { baselineExposureFor } from "@/rendering/baseline-tone";
import type { Float16Source, StoredSample } from "@/rendering/source-sample";
import { encodeCacheEntry, type CachedPreview, type EncodedEntry } from "@/raw/cache-encode";
import { completeCachedEntry, fillUnderWay } from "./cache-fill";
import {
  bakeRotation,
  manualRotation,
  normalizeRotation,
  previewUprightRotation,
  rotateBitmap,
  rotateFloatRGBA,
} from "./orient";
import { verifyPermission } from "./permissions";
import {
  decoderMarkerId,
  hasDecodeMarker,
  markDecode,
  rawCacheGeneration,
  readCachedPreview,
  writeCachedPreview,
  type DecodeMarker,
} from "@/raw/raw-cache";
import { getSettings } from "@/state/settings-store";
import { convertInputFrame, readFilePicture } from "@/raw/frame-bridge";
import { mayHoldOwnCodes, type CodeDecoder } from "@/raw/file-probe";
import { catchUpOnLearned, fileReadAgainSince, hasCameraMatch, learnedMatch, rememberLearned, rememberSourceFrame, type DecodeLearned } from "./decode-learned";
import { decodedVersion, readAsOf } from "./decoded-as";
import { readsOwnCodes } from "./file-reading";
import { keepsOlderReading } from "./raw-reading";
import { readPicture } from "./file-types";
import { inputProfileKey, resolveInputTransform } from "./input-profiles";
import { isSourceFile, sourceOriginalHeld } from "@/project/library-sources";
import {
  photoCacheKey,
  photoMarkerKey,
  rawDecoders,
  rawSignature,
  recallDecoderVerdicts,
  settleDecoderVerdicts,
} from "@/raw/photo-cache-key";
import {
  decoderChain,
  formatOf,
  runExtensionDecoder,
  runningDecoder,
  signatureOf,
  UNNAMED_FORMAT_DECODER,
  type ChainEntry,
  type ExtensionChainEntry,
} from "./image-decoders";
import { earlierVersion, isOfficialDecoder, officialDecoder, officialDecoderComing } from "./official-decoders";
import { convertCodesFrame, convertLinearFrame } from "@/raw/pixel-bridge";
import type { HalfFrame } from "@/raw/profile-frame";
import { isOutOfMemory, OutOfMemoryError } from "@/raw/out-of-memory";

/** Why a load's first choice gave nothing. */
export interface Shortfall {
  /** The RAW is marked unsupported: decoding it again won't help until the decoder
   *  changes. */
  unsupported: boolean;
  /** The decoder that reads it isn't running: its extension is turned off, or didn't start. */
  noDecoder?: boolean;
  /** libraw gave no answer within its time limit. */
  timedOut: boolean;
  /** The computer ran out of memory over the original, which can be read. */
  outOfMemory?: boolean;
  /** Why the decode gave no image, in the decoder's words. */
  reason?: string;
}

/** What a load settled on in place of the photo's own pixels, and why. */
export interface Fallback extends Shortfall {
  /** Which preview, when the original couldn't be read or nothing in it decoded:
   *  - "embedded": the camera's preview inside the RAW;
   *  - "stored": the photo's stored preview, rendered with no edit;
   *  - "stored-edited": the stored preview rendered with the edit `photo.previewEdit`
   *    names. It already shows that edit, so it is never a source to render an edit
   *    over: that would apply the edit twice. */
  from: "embedded" | "stored" | "stored-edited";
  /** The original couldn't be read: no handle on it, no access, or the file is gone. */
  offline: boolean;
}

/** The photo's own pixels, but not as they were asked for, and why:
 *  - "copy": the RAW cache's, smaller than `minEdge`, as the original gave nothing;
 *  - "decoder": as a decoder behind the photo's usual one reads them, that one
 *    having failed for now. Colours and detail may differ. */
export interface StandIn extends Shortfall {
  by: "copy" | "decoder";
}

// A decoded image for the renderer: a linear float buffer (full sensor precision,
// HDR-capable), the cached develop preview (the same linear scene RGBA as
// binary16 bit patterns), or an 8-bit sRGB bitmap (a JPEG, or a fallback).
export type DecodedImage = (
  | {
      kind: "float";
      data: Float32Array;
      width: number;
      height: number;
      isFallbackPreview?: boolean;
      /** The photo's full frame, when the decode is a smaller one: at full size it
       *  needs more memory than there is, or than the decoder can take. */
      wholeFrame?: { width: number; height: number };
      baselineExposure?: number;
      baselineShadows?: number;
    }
  | Float16Source
  | { kind: "bitmap"; bitmap: ImageBitmap; fallback?: Fallback }
) & { standIn?: StandIn; /** Part of the file is missing or damaged, its decoder says. */ incomplete?: boolean };

const NOT_DECODED: Shortfall = { unsupported: false, timedOut: false };
const brokeOff = (e: unknown): Shortfall => ({
  ...NOT_DECODED,
  ...(isOutOfMemory(e) ? { outOfMemory: true } : {}),
  reason: e instanceof Error ? e.message : String(e),
});
const shortfallOf = ({ failure, timedOut, outOfMemory, noDecoder, reason }: DecodeFailure): Shortfall => ({
  unsupported: failure === "unsupported",
  timedOut: timedOut ?? false,
  ...(outOfMemory ? { outOfMemory } : {}),
  ...(noDecoder ? { noDecoder } : {}),
  reason,
});

// Stable key for a photo's decoded source pixels, used by the GPU source cache.
// Develop edits are parameters (not pixels), so only identity + baked rotation
// change the decoded buffer. A rotation change re-decodes under a new key; the old
// entry ages out via LRU. A non-RAW photo's pixels also depend on how its input
// profile is read (input-profiles.ts), which a RAW's never do, and a TIFF's or
// PNG's on whether it is read at its own bit depth (file-reading.ts). A RAW's
// depend on the decoders that read it once an extension's leads them
// (rawSignature). A file saved again holds other pixels (fileRevision).
export function photoSourceKey(photo: CatalogPhoto): string {
  const revision = photo.fileRevision ? `:f${photo.fileRevision}` : "";
  const key = `${photo.id}:${photo.rotation ?? 0}${revision}`;
  if (isRawFile({ name: photo.filename } as File)) {
    const signature = rawSignature(photo);
    return signature ? `${key}:d${signature}` : key;
  }
  const format = formatOf(photo.filename);
  const signature = format ? signatureOf(decoderChain(format.id), decodedVersion(photo)) : "";
  const decoded = signature ? `${key}:d${signature}` : key;
  const readsCodes = format === null || decoderChain(format.id).some((entry) => isCodeDecoder(entry.id));
  if (!readsCodes) return decoded;
  return `${decoded}${readsOwnCodes(photo) ? ":own" : ""}${inputProfileKey(photo)}`;
}

export interface LoadImageOptions {
  // Called with a fast, near-full-res intermediate (the camera's embedded JPEG)
  // as soon as it's available, BEFORE the slow libraw float decode finishes.
  // Lets Develop paint a sharp image in ~1s on a cache miss instead of holding
  // the soft 768px thumbnail for 5-10s while libraw runs. Only fires on the RAW
  // slow path (a cache hit is already fast and skips it).
  onPreview?: (image: DecodedImage) => void;
  // Smallest long edge (px) the caller can accept from the cached develop
  // preview. The cache is downsampled to the rawCacheMaxEdge preference, so an
  // export at a larger size must skip it and re-run the full RAW decode
  // (Infinity = always decode at the largest native size). Default 0: any
  // cached preview qualifies.
  minEdge?: number;
  // Work the user is not waiting on (Develop's neighbour prefetch, edited-
  // thumbnail regeneration): its libraw decode queues behind any photo being
  // opened instead of ahead of it (see image-decoders.ts). A RAW the decoder passes
  // over for it resolves null, not the camera's preview.
  background?: boolean;
  // Abandons the load (the user moved on): it resolves null without reading
  // the original or falling back to a lesser image. A libraw decode that has
  // already started runs to the end and is still cached.
  signal?: AbortSignal;
  // Ask the RAW cache for the entry's centre sample at native resolution as
  // well, about 8 MB more per hit (source-sample.ts), for
  // api.develop.readSourceSample. Develop's opens set it; thumbnails, headless
  // renders and exports leave it off.
  sample?: boolean;
  // The long edge, in pixels, the caller renders from. A RAW whose half size
  // still reaches it is decoded at half size (see DecodeRequest.targetEdge),
  // and a non-RAW photo read through its input profile is averaged down to it.
  // Default: full size. A load that writes the RAW cache must stay full size:
  // the entry's centre sample is read as native resolution.
  targetEdge?: number;
  // For a render that must come out the same whenever it is made: an export, a
  // stored preview, a measurement. A RAW decoded now is handed over as the RAW
  // cache keeps it, so it draws as the cached one a later load serves (a decode
  // of more than the cache keeps, asked for by `minEdge`, as it is). An entry
  // without the centre sample `sample` asks for is decoded again rather than
  // served, and a background load waits for a decode of the file under way
  // instead of resolving null.
  repeatable?: boolean;
  // Told why when the load resolves null with nothing to show for the photo,
  // not even its stored preview. An abandoned load tells nothing.
  onUnread?: (why: Shortfall) => void;
}

/** Whether the RAW cache keeps photos large enough for a load that asks for `minEdge`. */
const rawCacheReaches = (minEdge = 0): boolean => getSettings().rawCacheMaxEdge >= minEdge;

/** What to ask of the decode of `photo`'s RAW: the manual turns baked in, the
 *  cache entry built if this load will write one, the edge it may stop at, the
 *  photo's orientation and white balance when known, the decoder version its edits
 *  were made on, and the decoders to pass by.
 *  `cached`: the entry this load found for the photo, if any. */
function decodeRequestFor(
  photo: CatalogPhoto,
  cached: CachedPreview | null,
  opts: LoadImageOptions | undefined,
  ruledOut: ReadonlySet<string> | undefined,
): RawDecodeRequest {
  const { rawCacheEnabled, rawCacheMaxEdge } = getSettings();
  const cachedEdge = cached ? Math.max(cached.width, cached.height) : 0;
  const fills = rawCacheEnabled && (cached === null || cached.full === null || cachedEdge < rawCacheMaxEdge);
  const handsOverEntry = opts?.repeatable === true && rawCacheReaches(opts.minEdge);
  const targetEdge = opts?.targetEdge;
  const orientation = photo.exif?.orientation;
  const turn = manualRotation(photo.rotation ?? 0, orientation);
  const asShotMultipliers = photo.exif?.asShotMultipliers;
  return {
    background: opts?.background,
    signal: opts?.signal,
    ...(turn ? { turn } : {}),
    ...(fills || handsOverEntry ? { cacheEdge: rawCacheMaxEdge } : {}),
    ...(targetEdge ? { targetEdge } : {}),
    ...(orientation !== undefined ? { orientation } : {}),
    ...(asShotMultipliers ? { asShotMultipliers } : {}),
    ...readAsOf(photo),
    ...(ruledOut ? { ruledOut } : {}),
  };
}

/** What earlier sessions settled about the photo's RAW decoders. */
interface Verdicts {
  /** Every one has failed on the photo for good. */
  unsupported: boolean;
  /** Those that have, by marker id, once an extension's decoder is among them. */
  ruledOut?: ReadonlySet<string>;
}

const NO_VERDICTS: Verdicts = { unsupported: false };

/** The photo's decoders' final "unsupported" markers, kept under `markerKey`.
 *  libraw's alone is asked as it always was. */
async function verdictsOn(markerKey: string, decoders: readonly ChainEntry[]): Promise<Verdicts> {
  if (!decoders.some((entry) => "decoder" in entry)) {
    return { unsupported: await hasDecodeMarker(markerKey, "unsupported") };
  }
  const ids = decoders.map(decoderMarkerId);
  const marked = await Promise.all(ids.map((id) => hasDecodeMarker(markerKey, "unsupported", id)));
  const ruledOut = new Set(ids.filter((_, i) => marked[i]));
  return { unsupported: ruledOut.size === ids.length, ruledOut };
}

// Paint the embedded preview (camera-rendered, decodes in ~1s) so the user sees
// a sharp frame while libraw grinds. The precise float decode swaps in after; a
// slight tonal shift on swap is expected (preview is camera-toned, the float
// decode is linear + base curve). `bm` is the preview as its search decoded it,
// sensor-native, and is the painter's from here on.
async function paintPreview(
  bm: ImageBitmap,
  photo: CatalogPhoto,
  onPreview: (image: DecodedImage) => void,
): Promise<void> {
  try {
    // Embedded previews are usually sensor-native and carry no orientation
    // tag — orient from the master EXIF, aspect-gated (see orient.ts).
    const deg = previewUprightRotation(
      bm.width, bm.height, photo.rotation ?? 0, photo.exif?.orientation,
    );
    const upright = await rotateBitmap(bm, deg);
    if (upright !== bm) bm.close();
    onPreview({ kind: "bitmap", bitmap: upright });
  } catch { /* preview paint is best-effort */ }
}

interface CameraPreview {
  blob: Blob;
  /** Its sample for the colour check on the decode, begun as the preview was
   *  found so that it is read while libraw works, not after. */
  sample?: PreviewSample;
}

/** The RAW's camera preview, painted through `onPreview` when one is given, from
 *  the decode that found it rather than a second one of the same bytes.
 *  `sampleAhead`: an opened photo's decode is under way, which the preview will
 *  check. Background work reads the sample only once it has a decode to check:
 *  the decoder may pass its request over, and then nothing reads the preview. */
async function cameraPreview(
  file: File,
  photo: CatalogPhoto,
  onPreview: ((image: DecodedImage) => void) | undefined,
  sampleAhead: boolean,
): Promise<CameraPreview | null> {
  const found = (blob: Blob): CameraPreview =>
    sampleAhead ? { blob, sample: samplePreview(blob) } : { blob };
  if (!onPreview) {
    const blob = await extractRawPreview(file);
    return blob && found(blob);
  }
  const decoded = await extractRawPreviewDecoded(file);
  if (!decoded) return null;
  const preview = found(decoded.blob);
  await paintPreview(decoded.bitmap, photo, onPreview);
  return preview;
}

/** What the renderer adds with the camera baseline (baseline-tone.ts): the
 *  photo's camera match once it has one learned from the decoders `signature`
 *  names, else its maker's exposure offset. */
function cameraBaseline(
  photo: CatalogPhoto,
  signature: string,
): { baselineExposure?: number; baselineShadows?: number } {
  const learned = (photo.exif?.cameraMatchDecoders ?? "") === signature;
  const matched = learned ? photo.exif?.baselineExposure : undefined;
  const ev =
    typeof matched === "number" ? matched : baselineExposureFor(photo.exif?.cameraMake, photo.exif?.cameraModel);
  const shadows = typeof matched === "number" ? (photo.exif?.baselineShadows ?? 0) : 0;
  return { ...(ev ? { baselineExposure: ev } : {}), ...(shadows ? { baselineShadows: shadows } : {}) };
}

/** A cache entry written before its photo learned the camera match: read the
 *  original's preview once and match the entry against it, so this open renders
 *  with it. An original out of reach leaves the maker's offset for now, and a
 *  later open asks again. */
async function learnFromEntry(photo: CatalogPhoto, cached: CachedPreview, signature: string): Promise<void> {
  if (!photo.fileHandle || !(await verifyPermission(photo.fileHandle))) return;
  try {
    const preview = await extractRawPreview(await photo.fileHandle.getFile());
    const match = preview ? await matchCameraPreview(halfLumaSamples(cached), preview) : undefined;
    rememberLearned(photo, learnedMatch(match, photo, signature));
  } catch {
    // unreadable now: a later open asks again
  }
}

/** The keys of the entries this session's loads wrote. */
const writtenHere = new Set<string>();

/** An entry as far as it can be trusted. Before 3.2.9 a pooled LibRaw instance
 *  kept a half-size setting from the decode before, so full-size decodes came
 *  back halved and their entries hold a frame well short of the photo's own:
 *  such an entry keeps its preview but stands as one from before 3.1.0, with
 *  neither the decoded size nor a native sample, and is completed as one is.
 *  One written by this session's decode is as large as the photo decodes. */
function trustedEntry(cached: CachedPreview | null, photo: CatalogPhoto): CachedPreview | null {
  if (!cached?.full || writtenHere.has(photoCacheKey(photo))) return cached;
  const photoEdge = Math.max(photo.width ?? 0, photo.height ?? 0);
  const frameEdge = Math.max(cached.full.width, cached.full.height);
  return photoEdge > 0 && 4 * frameEdge < 3 * photoEdge ? { ...cached, full: null, sample: null } : cached;
}

/** For a photo whose original is missing: the entry made before it was turned,
 *  turned the rest of the way, or null. The centre sample isn't: it is only read
 *  beside its original. */
async function turnedEntry(photo: CatalogPhoto): Promise<CachedPreview | null> {
  for (const turn of [90, 180, 270]) {
    const before = { ...photo, rotation: normalizeRotation((photo.rotation ?? 0) - turn) };
    const entry = trustedEntry(await readCachedPreview(photoCacheKey(before)), photo);
    if (!entry) continue;
    const { full } = entry;
    const sideways = turn !== 180;
    return {
      ...rotateFloatRGBA(entry.data, entry.width, entry.height, turn),
      full: full && sideways ? { width: full.height, height: full.width } : full,
      sample: null,
    };
  }
  return null;
}

/** Learn what the photo's cache entry is rendered with (its camera match) while its
 *  original can still be read, so it renders the same without it. */
export async function settleCameraMatch(photo: CatalogPhoto): Promise<void> {
  const signature = rawSignature(photo);
  if (hasCameraMatch(photo, signature)) return;
  const cached = trustedEntry(await readCachedPreview(photoCacheKey(photo)), photo);
  if (cached) await learnFromEntry(photo, cached, signature);
}

/** The cached entry as the renderer takes it: the decoded size and the sample
 *  only when the entry kept them (3.1.0 and later) and the load asked.
 *  `signature`: what made the entry (rawSignature). */
function float16Of(cached: CachedPreview, photo: CatalogPhoto, signature: string): Float16Source {
  const image: Float16Source = {
    kind: "float16",
    data: cached.data,
    width: cached.width,
    height: cached.height,
    ...cameraBaseline(photo, signature),
  };
  if (cached.full) {
    image.fullWidth = cached.full.width;
    image.fullHeight = cached.full.height;
  }
  if (cached.sample) image.sample = cached.sample;
  return image;
}

/** A decode as readCachedPreview gives it back once it is cached, turned upright
 *  in `r`. Copied: the write to the cache takes the entry's buffers with it. */
function asCached(
  entry: EncodedEntry | undefined,
  r: { data: Float32Array; width: number; height: number },
  withSample = false,
): CachedPreview {
  const { preview, fullWidth, fullHeight, sample } =
    entry ?? encodeCacheEntry(r.data, r.width, r.height, getSettings().rawCacheMaxEdge);
  return {
    ...preview,
    data: preview.data.slice(),
    full: { width: fullWidth, height: fullHeight },
    sample: withSample ? { ...sample, data: sample.data.slice() } : null,
  };
}

/** Ask for the entry's rewrite unless the decoder already failed on the photo
 *  or doubted it, which would only mark it again. Settles behind the caller.
 *  An entry old enough to need it was written while libraw led, so libraw's
 *  markers (under `markerKey`) are the ones asked. */
function completeUnlessMarked(
  photo: CatalogPhoto,
  markerKey: string,
  generation: number,
  unsupported: Promise<boolean> = hasDecodeMarker(markerKey, "unsupported"),
): void {
  void Promise.all([unsupported, hasDecodeMarker(markerKey, "suspicious")]).then(
    ([isUnsupported, isSuspicious]) => {
      if (!isUnsupported && !isSuspicious) completeCachedEntry(photo, generation);
    },
  );
}

// Prefer a full-precision linear RAW decode (so exposure/highlight recovery work
// on the sensor's real data), and for any other photo its input profile's
// conversion when the resolver gives one; otherwise the 8-bit bitmap path.
export async function loadPhotoImage(
  photo: CatalogPhoto,
  opts?: LoadImageOptions,
): Promise<DecodedImage | null> {
  // Fast path: return the cached develop preview (half floats, gzip) from a
  // previous full decode. Skips libraw entirely — ~50ms vs 3-8s. It holds the
  // same scene-linear values the full decode produced, headroom and negatives
  // included, so the renderer takes the same float path and the photo renders
  // as it did on first open.
  //
  // The key comes from the catalogue record alone, so the lookup runs before the
  // original is read (in Electron getFile() pulls the whole RAW over IPC), and
  // a hit is served even when the original is offline or its permission was
  // not re-granted: the cache is our own data.
  //
  // The cache is capped at the rawCacheMaxEdge preference; when the caller
  // needs more pixels than it holds (export at "Original"/large sizes), fall
  // through to the full decode below.
  const isRaw = isRawFile({ name: photo.filename } as File);
  if (isRaw) catchUpOnLearned(photo);
  // A leading decoder that checks files first keys the photo by its answer,
  // which an earlier session may have kept.
  const cacheGeneration = rawCacheGeneration();
  const recalling = isRaw ? recallDecoderVerdicts(photo) : null;
  if (recalling) await recalling;
  let cacheKey = photoCacheKey(photo);
  const markerKey = photoMarkerKey(photo);
  let signature = isRaw ? rawSignature(photo) : "";
  // Which of its decoders have already failed on this RAW for good. Asked along
  // with the cache read, so a miss doesn't wait on a second round trip.
  let verdicts = isRaw ? verdictsOn(markerKey, rawDecoders(photo)) : Promise.resolve(NO_VERDICTS);
  let unsupportedLookup = verdicts.then((v) => v.unsupported);
  // The entry, when it holds as many pixels as the caller needs.
  const largeEnough = (entry: CachedPreview | null): CachedPreview | null =>
    entry && Math.max(entry.width, entry.height) >= (opts?.minEdge ?? 0) ? entry : null;
  const servable = (entry: CachedPreview | null): CachedPreview | null =>
    opts?.repeatable && opts.sample && !entry?.sample ? null : largeEnough(entry);
  const serve = async (entry: CachedPreview): Promise<Float16Source> => {
    // An entry from before 3.1.0 kept neither the decoded size nor the centre
    // sample. It serves as it is, and the photo is decoded again behind the
    // open so a later open has both (cache-fill.ts). A background load
    // (Develop's neighbour prefetch) does not ask: its request would push the
    // open photo's out of the waiting slot, and the neighbour is refreshed when
    // it is shown (refreshStaleSource).
    if (opts?.sample && !opts.background && !entry.full) {
      completeUnlessMarked(photo, markerKey, cacheGeneration, unsupportedLookup);
    }
    if (!hasCameraMatch(photo, signature)) await learnFromEntry(photo, entry, signature);
    return float16Of(entry, photo, signature);
  };
  let cached = isRaw ? trustedEntry(await readCachedPreview(cacheKey, { sample: opts?.sample }), photo) : null;
  const hit = servable(cached);
  if (hit) return serve(hit);
  if (isRaw && photo.missing) {
    const turned = largeEnough(await turnedEntry(photo));
    if (turned) return float16Of(turned, photo, signature);
  }

  const signal = opts?.signal;
  if (signal?.aborted) return null;
  // With the original out of reach, an entry passed by for what it lacks still
  // holds the photo's own pixels.
  const lesser = () => {
    const entry = largeEnough(cached);
    return entry && float16Of(entry, photo, signature);
  };
  // A library source's original comes over the network: only a load someone
  // waits on fetches it.
  if (opts?.background && isSourceFile(photo.fileHandle) && !(await sourceOriginalHeld(photo.fileHandle)))
    return lesser();

  let shortfall = NOT_DECODED;
  // A non-RAW original, read once here for the resolver and kept for the
  // bitmap path below.
  let original: File | null = null;
  if (photo.fileHandle && (await verifyPermission(photo.fileHandle))) {
    try {
      const file = await readPicture(photo.fileHandle, signal);
      if (signal?.aborted) return null;
      if (!isRaw) original = file;
      else {
        // A leading decoder that checks files first and declines the photo
        // leaves it keyed as libraw alone keys it, so libraw's entry may serve.
        const settling = settleDecoderVerdicts(photo, file, cacheGeneration);
        if (settling && (await settling)) {
          cacheKey = photoCacheKey(photo);
          signature = rawSignature(photo);
          verdicts = verdictsOn(markerKey, rawDecoders(photo));
          unsupportedLookup = verdicts.then((v) => v.unsupported);
          cached = trustedEntry(await readCachedPreview(cacheKey, { sample: opts?.sample }), photo);
          const settledHit = servable(cached);
          if (settledHit) return serve(settledHit);
          if (signal?.aborted) return null;
        }
        // Such a RAW goes straight to its camera preview: the decode would only
        // fail again.
        const { unsupported, ruledOut } = await verdicts;
        if (unsupported) shortfall = { unsupported: true, timedOut: false };

        // Slow path: full libraw decode. Write result to cache asynchronously
        // so the next open hits the fast path above.
        // Extract the embedded JPEG preview once — used both for the colour
        // validation below and as the fallback if the RAW decode looks wrong.
        // The decode runs alongside the extraction rather than after it. The
        // preview is painted as soon as it's ready, but inside the awaited
        // chain, so it can never land on top of the final image.
        const [camera, f] = await Promise.all([
          cameraPreview(file, photo, opts?.onPreview, !unsupported && !opts?.background),
          unsupported
            ? null
            : decodeRawToFloat(file, decodeRequestFor(photo, cached, opts, ruledOut), photo.relPath),
        ]);
        const preview = camera?.blob ?? null;
        // Kept for later opens and the background pass, by the decoder they
        // are about (libraw's when the decode names none); an abandoned open
        // settles nothing about the file.
        const remember = (marker: DecodeMarker, decoder?: string) => {
          if (!signal?.aborted) void markDecode(markerKey, marker, cacheGeneration, decoder);
        };
        for (const decoder of f?.unsupportedBy ?? []) remember("unsupported", decoder);
        if (f && "failure" in f) {
          // Passed over (background work only): the file is being decoded for another
          // request, or gave no answer earlier this session. The camera's preview served
          // instead would stand for the photo where the caller keeps what it loads.
          if (f.passedOver) {
            if (!opts?.repeatable || !f.busy) return null;
            await decodeUnderWay(file, photo.relPath);
            await fillUnderWay(photo);
            return loadPhotoImage(photo, opts);
          }
          if (f.failure === "unsupported" && !f.unsupportedBy) remember("unsupported");
          shortfall = shortfallOf(f);
        } else if (f) {
          const standIn: { standIn?: StandIn } = f.insteadOf ? { standIn: { by: "decoder", ...shortfallOf(f.insteadOf) } } : {};
          const lasting = worthKeeping(f);
          // What the decode learned (as-shot WB, the exposure bias a Fujifilm
          // DR mode left in the raw, the camera match below) goes on the
          // photo's EXIF and is stored, so the cached-preview fast path has it
          // next time.
          const learned: DecodeLearned = {};
          if (f.colorTemperature && !photo.exif.colorTemperature) learned.colorTemperature = f.colorTemperature;
          if (f.asShotMultipliers && !photo.exif.asShotMultipliers) learned.asShotMultipliers = f.asShotMultipliers;
          if (f.rawExposureBias !== undefined && photo.exif.rawExposureBias !== f.rawExposureBias) {
            learned.rawExposureBias = f.rawExposureBias;
          }

          // photo.rotation = EXIF orientation + manual user rotation (from import).
          // When the decoder already oriented the pixels, subtract the EXIF portion
          // so only manual rotation remains — otherwise we'd double-rotate.
          // The decode turned the frame as it was asked to (DecodeRequest.turn),
          // off this thread; only what it left undone is turned here.
          const rotateDeg = normalizeRotation(
            bakeRotation(photo.rotation ?? 0, photo.exif?.orientation, f.oriented ?? false) -
              (f.turned ?? 0),
          );
          const r = rotateFloatRGBA(f.data, f.width, f.height, rotateDeg);

          // Validate the decode's colour against the embedded JPEG preview.
          // An unrecognized camera body (e.g. newer Canon EOS R bodies with
          // LibRaw <0.21) produces grossly wrong R/G and B/G ratios. If either
          // is off by more than 2× vs the preview, reject the decode and fall
          // through to the JPEG-based float path below. The same ruling keeps
          // marginal decodes out of the cache (see accept-decode.ts).
          const { use: usable, newly, cache, match } = await acceptDecode(f, r, preview, camera?.sample);
          const use = usable && !(newly && keepsOlderReading(photo, cached !== null));
          // Decoders that changed while the decode was asked for made a frame
          // that is shown but kept under neither their key nor these.
          const keyed = (f.signature ?? "") === signature;
          // A photo keeps the first match it learns, so its look doesn't move
          // between a cached open and a larger export's fresh decode.
          if (use && keyed && lasting && !hasCameraMatch(photo, signature)) {
            Object.assign(learned, learnedMatch(match, photo, signature));
          }
          rememberLearned(photo, learned);
          if (use) {
            const again =
              opts?.repeatable && rawCacheReaches(opts.minEdge) ? largeEnough(asCached(f.entry, r, opts.sample)) : null;
            // Write the cache when the photo has no entry yet, upgrade one
            // written under a smaller rawCacheMaxEdge than the current setting
            // allows, and complete one from before 3.1.0, which kept neither the
            // decoded size nor the centre sample. Skip marginal decodes
            // (inferred dimensions).
            const cachedEdge = cached ? Math.max(cached.width, cached.height) : 0;
            const bestEdge = Math.min(getSettings().rawCacheMaxEdge, Math.max(r.width, r.height));
            const incomplete = cached !== null && cached.full === null;
            if (cache && keyed && lasting && !fileReadAgainSince(photo) && (cachedEdge < bestEdge || incomplete)) {
              const verdicts = f.decoder === undefined ? undefined : { markerKey, decoder: f.decoder };
              writtenHere.add(cacheKey);
              writeCachedPreview(cacheKey, r.data, r.width, r.height, cacheGeneration, f.entry, verdicts);
            }
            if (!cache) remember("suspicious", f.decoder);
            const full = fullFrame(f, r);
            rememberSourceFrame(photo, full.width, full.height);
            if (again) return { ...float16Of(again, photo, signature), ...standIn, ...(f.incomplete ? { incomplete: true } : {}) };
            return {
              kind: "float",
              data: r.data,
              width: r.width,
              height: r.height,
              ...(f.halfSize ? { wholeFrame: full } : {}),
              ...cameraBaseline(photo, signature),
              ...standIn,
              ...(f.incomplete ? { incomplete: true } : {}),
            };
          }
          console.warn("[load] RAW colour mismatch vs embedded JPEG — using JPEG fallback");
          if (!signal?.aborted) void markDecode(photoMarkerKey(photo), "unsupported", cacheGeneration, f.decoder);
          shortfall = {
            unsupported: true,
            timedOut: false,
            reason: "its colours don't match the camera's preview",
          };
        }
        if (signal?.aborted) return null;

        // The full decode failed or was rejected, but a cached preview exists
        // (smaller than the caller asked for): prefer it over the embedded
        // JPEG. It is the exact linear source Develop rendered the edit
        // against, so colours stay consistent even if resolution falls short.
        if (cached) {
          const image = float16Of(cached, photo, signature);
          return largeEnough(cached) ? image : { ...image, standIn: { by: "copy", ...shortfall } };
        }

        // libraw failed or produced bad colors: fall back to the embedded JPEG
        // preview as an 8-bit bitmap. We deliberately do NOT route it through
        // accept-decode's WebGL2 readback here — that spins up a second GL
        // context (fragile on old Mesa/Linux GPUs, where readback can silently
        // return all zeros → a black export/preview) and quadruples memory for
        // no gain: the JPEG is already 8-bit sRGB with the camera's tone baked
        // in, so there's no extra dynamic range to recover. The renderer's 8-bit
        // bitmap path handles edits the same way it does for any JPEG.
        if (preview) {
          const bitmap = await createImageBitmap(preview, { imageOrientation: "none" });
          const deg = previewUprightRotation(
            bitmap.width, bitmap.height, photo.rotation ?? 0, photo.exif?.orientation,
          );
          const upright = await rotateBitmap(bitmap, deg);
          if (upright !== bitmap) bitmap.close();
          const fallback: Fallback = { from: "embedded", offline: false, ...shortfall };
          return { kind: "bitmap", bitmap: upright, fallback };
        }
      }
    } catch (e) {
      // on to the bitmap path
      shortfall = brokeOff(e);
    }
  }
  if (signal?.aborted) return null;
  if (original) {
    const own = await decodeNonRaw(photo, original, opts).catch((e: unknown) => {
      if (!isOutOfMemory(e)) throw e;
      shortfall = brokeOff(e);
      return null;
    });
    if (own?.kind === "float16") rememberSourceFrame(photo, own.fullWidth ?? own.width, own.fullHeight ?? own.height);
    else if (own?.kind === "bitmap") rememberSourceFrame(photo, own.bitmap.width, own.bitmap.height);
    if (own || signal?.aborted) return own;
    const id = formatOf(original.name)?.core;
    if (id && isOfficialDecoder(id) && !officialDecoder(id)) shortfall = { ...shortfall, noDecoder: true };
  }
  const kept = lesser();
  if (kept) return kept;
  // The bitmap path reads a RAW's original again and decodes it outside the
  // pool; for any other photo it is left with the stored preview.
  const loaded = await loadBitmap(photo, opts, original);
  if (!loaded) {
    if (!signal?.aborted) opts?.onUnread?.(shortfall);
    return null;
  }
  const { bitmap, fallback } = loaded;
  // A RAW's bitmap may be a reduced decode: it says nothing of the frame's size.
  if (!fallback && !isRaw) rememberSourceFrame(photo, bitmap.width, bitmap.height);
  return fallback
    ? { kind: "bitmap", bitmap, fallback: { ...fallback, ...shortfall } }
    : { kind: "bitmap", bitmap, standIn: { by: "decoder", ...shortfall } };
}

/** The full frame a float decode stands for, turned as `upright` is: a decode
 *  made at half size stands for its source's frame. */
function fullFrame(
  decode: { width: number; height: number; halfSize?: boolean; sourceWidth?: number; sourceHeight?: number },
  upright: { width: number; height: number },
): { width: number; height: number } {
  const { halfSize, sourceWidth, sourceHeight } = decode;
  if (!halfSize || !sourceWidth || !sourceHeight) return upright;
  const long = Math.max(sourceWidth, sourceHeight);
  const short = Math.min(sourceWidth, sourceHeight);
  return upright.width >= upright.height ? { width: long, height: short } : { width: short, height: long };
}

/** For a photo Develop holds on the GPU from a RAW cache entry written before
 *  3.1.0: the entry's decoded size and centre sample when it has been
 *  rewritten since (by the cache pass, or a completion that landed while no
 *  view was listening), else null, having asked for the rewrite. Costs one
 *  read of the entry; the preview it carries is dropped. */
export async function refreshStaleSource(
  photo: CatalogPhoto,
): Promise<{ fullWidth: number; fullHeight: number; sample: StoredSample } | null> {
  const cacheKey = photoCacheKey(photo);
  const generation = rawCacheGeneration();
  const cached = trustedEntry(await readCachedPreview(cacheKey, { sample: true }), photo);
  if (!cached) return null;
  if (cached.full && cached.sample) {
    return { fullWidth: cached.full.width, fullHeight: cached.full.height, sample: cached.sample };
  }
  if (!cached.full) completeUnlessMarked(photo, photoMarkerKey(photo), generation);
  return null;
}

interface LoadedBitmap {
  bitmap: ImageBitmap;
  /** Set when it is a preview in place of the original's own pixels. */
  fallback?: Pick<Fallback, "from" | "offline">;
}

// Decode a photo to a full(er)-resolution bitmap for editing/preview. Prefers
// the original file via its handle; for RAW it attempts a true sensor decode and
// falls back to the embedded JPEG preview, then to the stored thumbnail when the
// handle is gone or permission was not re-granted.
//
// We decode raw pixels — a JPEG with its Exif segment left out, since the
// decoder would otherwise apply the tag itself (sensorNativeImage) — and apply
// the photo's baked rotation ourselves, so orientation is consistent across JPEG
// and RAW. The stored thumbnail is already upright, so it is used as-is.
export async function loadPhotoBitmap(
  photo: CatalogPhoto,
): Promise<ImageBitmap | null> {
  return (await loadBitmap(photo))?.bitmap ?? null;
}

/** Core's decoders that read a non-RAW file's own 8-bit codes, which an input
 *  profile can read instead (profile-frame.ts). */
const CODE_DECODERS: ReadonlySet<string> = new Set<CodeDecoder>(["browser", "tiff", "netpbm"]);

const isCodeDecoder = (id: string): id is CodeDecoder => CODE_DECODERS.has(id);

/** Told of a reading of the photo that failed for now, before the next is tried. */
type NoteFailure = (why: Shortfall) => void;

/** A non-RAW photo's own pixels from the first of its format's decoders, in
 *  the person's order, that reads `file`; null when none does. */
async function decodeNonRaw(
  photo: CatalogPhoto,
  file: File,
  opts: LoadImageOptions | undefined,
): Promise<DecodedImage | null> {
  const format = formatOf(file.name);
  const failed: Shortfall[] = [];
  for (const entry of format ? decoderChain(format.id) : [UNNAMED_FORMAT_DECODER]) {
    if (isOfficialDecoder(entry.id)) await officialDecoderComing(entry.id);
    if (opts?.signal?.aborted) return null;
    const decoded = await decodeNonRawWith(entry, photo, file, opts, (why) => failed.push(why));
    if (decoded) return failed.length > 0 ? { ...decoded, standIn: { by: "decoder", ...failed[0] } } : decoded;
  }
  return null;
}

/** Whether `file` is read at its own bit depth: its photo is, and it is a kind
 *  Safelight reads so. */
async function hasOwnCodes(photo: CatalogPhoto, file: File, decoder: CodeDecoder): Promise<boolean> {
  return readsOwnCodes(photo) && (await mayHoldOwnCodes(file, decoder));
}

function displayReferred(frame: HalfFrame): Float16Source {
  return {
    kind: "float16",
    data: frame.data,
    width: frame.width,
    height: frame.height,
    fullWidth: frame.fullWidth,
    fullHeight: frame.fullHeight,
    displayReferred: true,
  };
}

async function decodeNonRawWith(
  entry: ChainEntry,
  photo: CatalogPhoto,
  file: File,
  opts: LoadImageOptions | undefined,
  note: NoteFailure,
): Promise<DecodedImage | null> {
  const decoder = runningDecoder(entry);
  if (decoder) return decodeByExtension(decoder, entry.id, photo, file, opts, note);
  if (entry.id !== "browser") return null;
  let source: Blob | undefined;
  const read = async () => ({ file: (source ??= await sensorNativeImage(file)) });
  return codesImage(photo, file, read, await hasOwnCodes(photo, file, "browser"), opts, note);
}

/** A non-RAW photo by an extension's decoder, one of Safelight's own (`id`) included. */
async function decodeByExtension(
  decoder: ExtensionChainEntry,
  id: string,
  photo: CatalogPhoto,
  file: File,
  opts: LoadImageOptions | undefined,
  note: NoteFailure,
): Promise<DecodedImage | null> {
  const official = isOfficialDecoder(id);
  const readAs = official ? earlierVersion(id, readAsOf(photo).readAs) : undefined;
  const codeFormat = formatOf(file.name)?.id;
  const readsCodes = codeFormat === "tiff" || codeFormat === "netpbm";
  const targetEdge = opts?.targetEdge;
  const priority = { background: opts?.background ?? false, ...(opts?.signal ? { signal: opts.signal } : {}) };
  const ask = (own: boolean) =>
    runExtensionDecoder(decoder, file, {
      name: file.name,
      // Safelight's own would take a smaller copy the file carries for it.
      ...(targetEdge && !(official && readsCodes) ? { targetEdge } : {}),
      fullSize: false,
      ...(readAs === undefined ? {} : { readAs }),
      ...(readsCodes && !own ? { eightBit: true } : {}),
      ...priority,
    });
  const ownDepth = readsCodes && (await hasOwnCodes(photo, file, codeFormat));
  const outcome = await ask(ownDepth);
  if (!outcome.ok && official && outcome.outOfMemory) throw new OutOfMemoryError();
  if (!outcome.ok && !(ownDepth && official && !outcome.aborted)) {
    if (outcome.timedOut || outcome.transient) note({ ...brokeOff(outcome.reason), timedOut: outcome.timedOut ?? false });
    return null;
  }
  if (readsCodes && (!outcome.ok || outcome.image.kind === "codes")) {
    let first = outcome.ok && outcome.image.kind === "codes" ? outcome.image : null;
    return codesImage(
      photo,
      file,
      async (own) => {
        // Each reading is handed to a worker, so the next is asked for again.
        const held = own === ownDepth ? first : null;
        first = null;
        if (held) return { codes: held };
        const again = await ask(own);
        if (!again.ok && again.outOfMemory) throw new OutOfMemoryError();
        return again.ok && again.image.kind === "codes" ? { codes: again.image } : null;
      },
      ownDepth,
      opts,
      note,
    );
  }
  if (!outcome.ok || outcome.image.kind === "samples") return null;
  const { image } = outcome;
  const rotation = photo.rotation ?? 0;
  const turn = image.oriented ? manualRotation(rotation, photo.exif?.orientation) : rotation;
  if (image.kind === "linear" || image.kind === "codes") {
    const shape = { ...(targetEdge ? { targetEdge } : {}), turn, ...priority };
    const converted =
      image.kind === "codes"
        ? await convertCodesFrame(image, file, shape)
        : await convertLinearFrame(image.data, image.width, image.height, shape);
    if (!converted.ok) return null;
    const frame = { ...displayReferred(converted.frame), ...(converted.hdr ? { hdrShownAsSdr: true as const } : {}) };
    const full = fullFrame(
      { ...image, halfSize: (image.sourceWidth ?? 0) > image.width },
      { width: frame.width, height: frame.height },
    );
    return frame.fullWidth && full.width > frame.fullWidth
      ? { ...frame, fullWidth: full.width, fullHeight: full.height }
      : frame;
  }
  return uprightBitmap(rgbaBitmap(image), turn).catch(() => null);
}

async function uprightBitmap(decoding: Promise<ImageBitmap>, turn: number): Promise<DecodedImage> {
  const raw = await decoding;
  const upright = await rotateBitmap(raw, turn);
  if (upright !== raw) raw.close();
  return { kind: "bitmap", bitmap: upright };
}

/** The codes of a file, at its own bit depth or at 8 bits; null when they can't be
 *  had. The browser's file is the same for both. */
type ReadCodes = (own: boolean) => Promise<CodesFrom | null>;

/** A photo whose file's codes are read through a colour: its input profile's, else, at
 *  its own bit depth (`ownDepth`), the file's own, else sRGB at 8 bits. */
async function codesImage(
  photo: CatalogPhoto,
  file: File,
  read: ReadCodes,
  ownDepth: boolean,
  opts: LoadImageOptions | undefined,
  note: NoteFailure,
): Promise<DecodedImage | null> {
  const signal = opts?.signal;
  const converted = await convertedImage(photo, file, read, ownDepth, opts, note);
  if (converted || signal?.aborted) return converted;
  if (ownDepth) {
    const own = await ownImage(photo, read, opts, note);
    if (own || signal?.aborted) return own;
  }
  try {
    const from = await read(false);
    if (!from) return null;
    const decoding = from.codes ? rgbaBitmap(from.codes) : createImageBitmap(from.file, { imageOrientation: "none" });
    return await uprightBitmap(decoding, photo.rotation ?? 0);
  } catch (e) {
    if (isOutOfMemory(e)) throw e;
    return null;
  }
}

/** A TIFF, 16-bit PNG or 16-bit netpbm file at its own bit depth and through its
 *  own profile; null when that can't be read, which leaves the photo to the 8-bit
 *  decode. Running out of memory throws: at 8 bits its colours would be others. */
async function ownImage(
  photo: CatalogPhoto,
  read: ReadCodes,
  opts: LoadImageOptions | undefined,
  note: NoteFailure,
): Promise<DecodedImage | null> {
  const turn = photo.rotation ?? 0;
  try {
    const from = await read(true);
    const picture =
      from &&
      (await readFilePicture(
        { from, turn, ...(opts?.targetEdge ? { targetEdge: opts.targetEdge } : {}) },
        { background: opts?.background, signal: opts?.signal },
      ));
    if (!picture) return null;
    return picture.frame ? displayReferred(picture.frame) : await uprightBitmap(Promise.resolve(picture.bitmap), turn);
  } catch (e) {
    if (isOutOfMemory(e)) throw e;
    if (!opts?.signal?.aborted) console.warn("[load] reading the file at its own bit depth failed; decoding at 8 bits:", e);
    note(brokeOff(e));
    return null;
  }
}

/** A non-RAW photo read through the input profile resolver's transform, as
 *  display-referred linear halves; null when there is no transform for it, or
 *  when anything after the resolve fails, which leaves the photo to the
 *  browser's decode (and nothing else: the original is still there). */
async function convertedImage(
  photo: CatalogPhoto,
  file: File,
  read: ReadCodes,
  ownDepth: boolean,
  opts: LoadImageOptions | undefined,
  note: NoteFailure,
): Promise<Float16Source | null> {
  const transform = await resolveInputTransform(photo, file);
  if (!transform || opts?.signal?.aborted) return null;
  try {
    const from = await read(ownDepth);
    if (!from) return null;
    const frame = await convertInputFrame(
      { from, transform, turn: photo.rotation ?? 0, ownDepth, ...(opts?.targetEdge ? { targetEdge: opts.targetEdge } : {}) },
      { background: opts?.background, signal: opts?.signal },
    );
    return displayReferred(frame);
  } catch (e) {
    if (isOutOfMemory(e)) throw e;
    if (!opts?.signal?.aborted) console.warn("[load] input profile conversion failed; decoding as sRGB:", e);
    note(brokeOff(e));
    return null;
  }
}

/** The photo's original, or null when it can't be read. */
async function readOriginal(photo: CatalogPhoto): Promise<File | null> {
  if (!photo.fileHandle || !(await verifyPermission(photo.fileHandle))) return null;
  try {
    return await readPicture(photo.fileHandle);
  } catch {
    return null;
  }
}

/** A RAW's bitmap decode, or the stored preview of any photo. `held`: the
 *  original, already read by the caller. A non-RAW photo's own decoders have
 *  run by now (decodeNonRaw). */
async function loadBitmap(
  photo: CatalogPhoto,
  opts?: LoadImageOptions,
  held: File | null = null,
): Promise<LoadedBitmap | null> {
  const file = held ?? (await readOriginal(photo));
  const read = file !== null;
  if (opts?.signal?.aborted) return null;
  if (file) {
    try {
      let raw: ImageBitmap | null = null;
      let decoderOriented = false;
      // True when `raw` is an embedded camera preview (sensor-native, no own
      // orientation tag): orient it from the master EXIF, aspect-gated, rather
      // than blindly applying photo.rotation as if it were already correct.
      let fromPreview = false;

      if (isRawFile(file)) {
        const result = await decodeRawToBitmap(file);
        if (result) {
          raw = result.bitmap;
          decoderOriented = result.oriented;
        } else {
          const preview = await extractRawPreview(file);
          raw = preview
            ? await createImageBitmap(preview, { imageOrientation: "none" })
            : null;
          fromPreview = raw !== null;
        }
      }

      if (raw) {
        let rotateDeg = photo.rotation ?? 0;
        if (decoderOriented) {
          rotateDeg = manualRotation(rotateDeg, photo.exif?.orientation);
        } else if (fromPreview) {
          rotateDeg = previewUprightRotation(
            raw.width, raw.height, rotateDeg, photo.exif?.orientation,
          );
        }
        const upright = await rotateBitmap(raw, rotateDeg);
        if (upright !== raw) raw.close();
        return fromPreview
          ? { bitmap: upright, fallback: { from: "embedded", offline: false } }
          : { bitmap: upright };
      }
    } catch {
      // fall through to the stored thumbnail
    }
  }

  // Fallback: the stored thumbnail is already baked upright. An edited photo's is
  // rendered with the edit previewEdit names.
  if (photo.thumbnailBlob) {
    try {
      const bitmap = await createImageBitmap(photo.thumbnailBlob, {
        imageOrientation: "none",
      });
      const from = photo.previewEdit === undefined ? "stored" : "stored-edited";
      return { bitmap, fallback: { from, offline: !read } };
    } catch {
      return null;
    }
  }
  return null;
}
