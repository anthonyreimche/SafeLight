// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A RAW by a decoder an extension registered (api.library.registerDecoder): its
// samples or linear floats finished into the frame core keeps, off the main thread
// (frame-job.ts), with what the decoder reported of the photo.

import { runExtensionDecoder, type ExtensionChainEntry, type OwnedDecodedImage } from "@/catalog/image-decoders";
import { isOfficialOwner } from "@/catalog/official-decoders";
import { normalizeRotation, orientationToRotation } from "@/catalog/orient";
import type { DecodeRequest } from "./decode-request";
import type { DecodeFailure, RawFloatImage } from "./decode-result";
import { positive, reportedOf } from "./decoder-report";
import { finishFrame, finishLinearFrame, isAbandoned } from "./frame-bridge";
import type { FrameResult } from "./frame-job";
import { isOutOfMemory } from "./out-of-memory";

/** What a float decode is asked. */
export interface RawDecodeRequest extends DecodeRequest {
  /** The photo's as-shot white balance multipliers, green at 1, when known:
   *  an extension's decoder balances the frame by them. */
  asShotMultipliers?: readonly [number, number, number];
  /** The photo's EXIF orientation tag, when it has one: an extension's frame
   *  that isn't upright is turned upright by it along with `turn`, so the frame
   *  and its cache entry come out as libraw's do. */
  orientation?: number;
  /** The version of Safelight's own decoder to read the file as, when it isn't the
   *  one that runs (catalog/decoded-as.ts). Another extension's decoder isn't told. */
  readAs?: string;
  /** Decoders whose final verdict on the file is "unsupported", by marker id
   *  (raw-cache.ts decoderMarkerId): the decode passes them by. */
  ruledOut?: ReadonlySet<string>;
}

export const ABORTED: DecodeFailure = { failure: "aborted" };

export const failedForNow = (reason: string, error: unknown): DecodeFailure => ({
  failure: "transient",
  reason,
  ...(isOutOfMemory(error) ? { outOfMemory: true } : {}),
});

export const describeError = (e: unknown): string =>
  e instanceof Error ? `${e.name}: ${e.message}` : String(e);

type RawImage = Exclude<OwnedDecodedImage, { kind: "rgba8" | "codes" }>;

const frameSide = (v: unknown, decoded: number): number => (Number.isInteger(v) && positive(v) ? v : decoded);

/** `image` as core keeps a frame: linear, turned by `turn` once it stands upright
 *  by `upright`, with its cache entry when asked for; made off the main thread. */
function finish(image: RawImage, upright: number, turn: number, request: RawDecodeRequest | undefined): Promise<FrameResult> {
  const { width, height } = image;
  const shared = { width, height, cacheEdge: request?.cacheEdge };
  const priority = { background: request?.background, signal: request?.signal };
  if (image.kind === "linear") {
    return finishLinearFrame({ ...shared, pixels: image.data, turn: normalizeRotation(upright + turn) }, priority);
  }
  return finishFrame(
    {
      ...shared,
      pixels: image.data,
      stride: image.channels,
      ...(image.curve ? { curve: image.curve } : {}),
      ...(image.matrix ? { matrix: image.matrix } : {}),
      gain: image.gain ?? 1,
      turn: normalizeRotation(upright + (image.turn ?? 0) + turn),
      checkColour: image.checkColour === true,
    },
    priority,
  );
}

/** The file by an extension's decoder: its frame finished as libraw's is, and
 *  what it reported of the photo. `read`: the file's bytes, when held already. A
 *  decoder that answers nothing, throws, or answers an image core can't use has
 *  found nothing usable in the file. */
export async function decodeWithExtension(
  entry: ExtensionChainEntry,
  file: Blob,
  name: string,
  request: RawDecodeRequest | undefined,
  read?: () => Promise<ArrayBuffer>,
): Promise<RawFloatImage | DecodeFailure> {
  const readAs = isOfficialOwner(entry.owner) ? request?.readAs : undefined;
  const outcome = await runExtensionDecoder(entry, file, {
    name,
    ...(request?.targetEdge ? { targetEdge: request.targetEdge } : {}),
    // The cache entry's centre sample and a frame read at native resolution
    // need the whole frame.
    fullSize: !request?.targetEdge || request.cacheEdge !== undefined,
    ...(request?.asShotMultipliers ? { asShotMultipliers: request.asShotMultipliers } : {}),
    background: request?.background ?? false,
    ...(request?.orientation !== undefined ? { orientation: request.orientation } : {}),
    ...(readAs !== undefined ? { readAs } : {}),
    ...(read ? { read } : {}),
    ...(request?.signal ? { signal: request.signal } : {}),
  });
  if (!outcome.ok) {
    if (outcome.aborted) return ABORTED;
    // Passed on unread, or a failure that may pass: nothing held against the file.
    if (outcome.declined) return { failure: "transient", reason: outcome.reason, declined: true };
    const { reason, timedOut, outOfMemory, tooLarge } = outcome;
    if (!outcome.transient && !timedOut) return { failure: "unsupported", reason, ...(tooLarge ? { tooLarge } : {}) };
    return { failure: "transient", reason, ...(timedOut ? { timedOut } : {}), ...(outOfMemory ? { outOfMemory } : {}) };
  }
  const { image } = outcome;
  if (image.kind === "rgba8" || image.kind === "codes")
    return { failure: "unsupported", reason: `${entry.label} answered pixels that aren't a RAW's` };
  const turn = request?.turn ? normalizeRotation(request.turn) : 0;
  // A frame left as the sensor lay is turned upright here, as libraw's is.
  const uprights = image.oriented !== true && request?.orientation !== undefined;
  const upright = uprights ? orientationToRotation(request?.orientation) : 0;
  // Left while a decoder that runs to its end ran: the frame is made only for a
  // caller that took the decode over, and as that caller's, an opened photo's.
  let waiting = request;
  if (request?.signal?.aborted) {
    const heir = request.heir?.();
    if (!heir || heir.signal?.aborted) return ABORTED;
    waiting = { ...request, signal: heir.signal, background: false };
  }
  let built: FrameResult;
  try {
    built = await finish(image, upright, turn, waiting);
  } catch (e) {
    if (isAbandoned(e)) return ABORTED;
    return failedForNow(`${entry.label}: the frame couldn't be finished (${describeError(e)})`, e);
  }
  if ("rejected" in built) return { failure: "unsupported", reason: built.rejected };
  const sourceWidth = frameSide(image.sourceWidth, image.width);
  const sourceHeight = frameSide(image.sourceHeight, image.height);
  const reduced = sourceWidth > image.width || sourceHeight > image.height;
  return {
    data: built.data,
    width: built.width,
    height: built.height,
    oriented: image.oriented === true || uprights,
    ...(image.kind === "samples" && image.uncertain ? { suspicious: true } : {}),
    ...(image.incomplete === true ? { incomplete: true } : {}),
    ...reportedOf(image),
    ...(reduced ? { halfSize: true, sourceWidth, sourceHeight } : {}),
    ...(turn ? { turned: turn } : {}),
    ...(built.entry ? { entry: built.entry } : {}),
  };
}
