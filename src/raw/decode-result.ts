// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { EncodedEntry } from "./cache-encode";

/** What LibRaw gives for a Fujifilm exposure shift the file doesn't name. */
export const UNSTATED_EXPOSURE_SHIFT = -999;

export interface RawFloatImage {
  data: Float32Array; // linear RGBA, row-major, top-left origin
  width: number;
  height: number;
  oriented?: boolean;   // true when the decoder already applied EXIF orientation
  suspicious?: boolean; // true when the decode passed sanity checks but was marginal
                        // — do not write to cache, let the next open re-decode
  colorTemperature?: number; // as-shot WB in Kelvin, derived from camera multipliers
  asShotMultipliers?: [number, number, number]; // those multipliers, green at 1
  rawExposureBias?: number;  // EV the sensor sat below the tagged ISO (Fujifilm DR modes), compensated in `data`
  halfSize?: boolean;        // decoded at half the frame's width and height: the caller's target
                             // edge didn't need more, or at full size it needs more memory
                             // than libraw's heap holds
  sourceWidth?: number;      // with halfSize: the frame's size at full resolution
  sourceHeight?: number;
  turned?: number;           // clockwise degrees DecodeRequest.turn baked into `data` and its size
  entry?: EncodedEntry;      // with DecodeRequest.cacheEdge: the develop-preview cache entry for `data`
  /** The decoder that made it, by the id its markers are kept under
   *  (raw-cache.ts decoderMarkerId). Set only when an extension's decoder is
   *  among the file's decoders: libraw's alone marks as librawMarkerId. */
  decoder?: string;
  /** Decoders tried before it that found nothing usable, by marker id. */
  unsupportedBy?: string[];
  /** The decoder found part of the file missing or damaged. */
  incomplete?: boolean;
  /** Why a decoder ahead of the one that made it failed for now (no memory left, no
   *  answer in time, a crash): that one, asked again, may make another frame. */
  insteadOf?: DecodeFailure;
  /** The decoders the file was decoded by (image-decoders.ts chainSignature),
   *  set only when an extension's leads them: a caller that keyed the photo
   *  under other decoders keeps the frame but stores nothing it learned from it. */
  signature?: string;
}

/** Whether a frame is worth keeping for later loads. One made because a decoder
 *  ahead of its own failed for now isn't: the next decode makes the photo's usual
 *  one. A decoder that gave no answer in time would only be waited on again. Nor is
 *  one of a file with a part missing, which a kept copy couldn't tell of. */
export const worthKeeping = ({ insteadOf, incomplete }: RawFloatImage): boolean =>
  !incomplete && (!insteadOf || insteadOf.timedOut === true);

/**
 * Why a float decode produced no image. `unsupported`: the file was read and
 * nothing usable came of it, so reading it again won't help until the decoder
 * changes. `transient`: the decoder or the file wasn't available this time.
 * `aborted`: the request was abandoned (see DecodeRequest).
 */
export interface DecodeFailure {
  failure: "unsupported" | "transient" | "aborted";
  /** Why, in the decoder's words, for the grid's warning and Develop's status
   *  line. An abandoned request has none: nobody is waiting to learn it. */
  reason?: string;
  /** libraw gave no answer within its time limit (see decodeTimeLimit). */
  timedOut?: boolean;
  /** The computer had no memory left for it. */
  outOfMemory?: boolean;
  /** No decoder for it is running: the extension that has it is off or didn't start. */
  noDecoder?: boolean;
  /** The decoder leaves the file to the next one: nothing failed. */
  declined?: boolean;
  /** Unsupported because the frame ran libraw out of memory even at half
   *  size: decoding it again would only do the same. */
  tooLarge?: boolean;
  /** Background work passed the file over (see decodeRawToFloat): its decode
   *  is running elsewhere or ran out of time. Nothing is wrong with the file,
   *  so nothing should stand in for its decode. */
  passedOver?: boolean;
  /** Passed over because the file is being decoded for another request right now. */
  busy?: boolean;
  /** The decoders that found nothing usable in the file, by marker id
   *  (raw-cache.ts decoderMarkerId). Set only when an extension's decoder is
   *  among the file's decoders; with libraw's alone, `unsupported` says it. */
  unsupportedBy?: string[];
}
