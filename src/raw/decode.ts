// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// RAW decode orchestrator. Decodes a RAW file to a full-precision linear float
// image (decodeRawToFloat), by the decoders the person ordered for the file's format
// (catalog/image-decoders.ts); the first to give an image wins:
//
//   - Safelight's own: LibRaw (handles everything, best colour science), which
//     its LibRaw Decoder extension runs (libraw-decode.ts), with the DNG Decoder
//     extension on either side of it for the DNGs it can't read (dng-decode.ts);
//   - another extension's (api.library.registerDecoder, extension-decode.ts).
//
// When none gives one the float decode says why (DecodeFailure) and the caller
// falls back to the embedded JPEG preview, so RAW files always display.

import { decodeAheadOfLibRaw, decodeInsteadOfLibRaw, isDng } from "./dng-decode";
import { ABORTED, decodeWithExtension, describeError, failedForNow, type RawDecodeRequest } from "./extension-decode";
import { decodeByLibRaw } from "./libraw-decode";
import { decoderMarkerId } from "./raw-cache";
import {
  acceptsVerdict,
  answeringChain,
  askAccepts,
  decoderChain,
  formatOf,
  signatureOf,
  type ChainEntry,
  type ExtensionChainEntry,
} from "@/catalog/image-decoders";
import { earlierVersion, officialDecoderComing } from "@/catalog/official-decoders";
import { orientationToRotation } from "@/catalog/orient";
import { noteUndecoded } from "@/catalog/undecoded";
import type { DecodeRequest } from "./decode-request";
import type { DecodeFailure, RawFloatImage } from "./decode-result";

export type { DecodeFailure, RawDecodeRequest, RawFloatImage };

// A file a decoder gave no answer for holds that decoder for its whole time
// limit, so background work (the "Cache all" pass, the preview repair,
// Develop's prefetch) asks that decoder about it once a session; the file's
// other decoders are still asked. Background work also leaves a file alone
// while any decode of it is under way, which fills the cache itself. A photo
// the user opens is always decoded. A file is told apart by its path (its name
// when the caller gives none), size and modification time, and a decoder's
// answers by the file and the decoder (answerKey). Only the latest unanswered
// ones are kept; one that later decodes is forgotten.
const UNANSWERED_LIMIT = 256;
const decoding = new Map<string, number>();
/** Who waits for the decodes of a file to end (decodeUnderWay). */
const waitingForEnd = new Map<string, (() => void)[]>();
const unanswered = new Set<string>();

type Decoded = RawFloatImage | DecodeFailure;

// A decode under way, by file. Its caller may leave while libraw runs (Develop
// prefetches the next photo for the one that is open, and leaving that one
// abandons the prefetch); libraw can't be stopped, so the decode would end for
// nobody. A photo opened meanwhile takes it over instead of decoding the file
// again from the start. Only a decode nobody waits for is taken over: its
// frame's buffers go to one caller. An extension's decoder is stopped when its
// caller leaves, so a decode taken over then answers "aborted" and the photo
// decodes for itself.
interface Flight {
  /** What was asked of the decode, as far as its frame depends on it. */
  asked: string;
  /** The caller it began for. */
  signal: AbortSignal | undefined;
  /** The caller that took it over, and how it is answered. */
  heir: { signal: AbortSignal | undefined; answer: (decoded: Decoded) => void } | null;
}
const flights = new Map<string, Flight>();

const LIBRAW: ChainEntry = { id: "libraw", owner: "core", label: "Built-in" };

/** What a decode by `chain` is asked, as far as its frame depends on it: an
 *  extension's decoder among the chain's makes it depend on the decoders and
 *  the photo's orientation too. */
function askedOf(request: RawDecodeRequest | undefined, chain: RawChain): string {
  const asked = [request?.targetEdge ?? 0, request?.turn ?? 0, request?.cacheEdge ?? 0].join(":");
  if (!chain.entries.some(isExtension)) return chain.signature ? `${asked}:${chain.signature}` : asked;
  return `${asked}:${orientationToRotation(request?.orientation)}:${chain.signature}`;
}

/** Whether nobody waits on a decode any more: its caller has left, and no other
 *  has taken it over. */
function abandoned(request: DecodeRequest | undefined): boolean {
  if (!request?.signal?.aborted) return false;
  const heir = request.heir?.();
  return !heir || !!heir.signal?.aborted;
}

/** The decode of file `id` that `request` takes over, if one is running for
 *  nobody and makes the frame it asks for: its answer, once it has one. */
function takeOver(id: string, request: RawDecodeRequest | undefined, chain: RawChain): Promise<Decoded> | null {
  const flight = flights.get(id);
  if (!flight?.signal?.aborted || flight.asked !== askedOf(request, chain)) return null;
  if (flight.heir && !flight.heir.signal?.aborted) return null;
  flight.heir?.answer(ABORTED);
  return new Promise((answer) => {
    flight.heir = { signal: request?.signal, answer };
  });
}

function fileId(file: Blob, path?: string): string | undefined {
  return file instanceof File
    ? `${path ?? file.name}:${file.size}:${file.lastModified}`
    : undefined;
}

const isExtension = (entry: ChainEntry): entry is ExtensionChainEntry => "decoder" in entry;

/** How the answers of `entry` on file `id` are remembered: libraw's under the
 *  file's id alone. */
function answerKey(id: string, entry: ChainEntry): string {
  return isExtension(entry) ? `${id}|${decoderMarkerId(entry)}` : id;
}

function markUnanswered(key: string): void {
  unanswered.delete(key);
  unanswered.add(key);
  if (unanswered.size > UNANSWERED_LIMIT) {
    const oldest = unanswered.values().next().value;
    if (oldest !== undefined) unanswered.delete(oldest);
  }
}

/** The decoders that read a RAW, in the person's order, and their signature
 *  (image-decoders.ts signatureOf): "" while libraw leads. */
interface RawChain {
  entries: readonly ChainEntry[];
  signature: string;
}

/** The decoders that read the RAW named `name` of `size` bytes, without
 *  those known to decline it; libraw alone for a name no RAW format claims.
 *  `readAs`: the version libraw reads it as, when that isn't the one that runs. */
function rawChain(name: string, size: number, readAs?: string): RawChain {
  const format = formatOf(name);
  const entries = format?.raw ? answeringChain(format.id, name, size) : [];
  if (!format?.raw || entries.length === 0) return { entries: [LIBRAW], signature: "" };
  return { entries, signature: signatureOf(entries, readAs) };
}

/** Ask the decoders ahead of libraw that check files first whether they read
 *  `file`, so its chain leaves out those that don't; null, at once, when none
 *  is left to ask, so a decode without one waits on nothing. */
function askLeadingDecoders(file: Blob, name: string): Promise<unknown> | null {
  const format = formatOf(name);
  if (!format?.raw) return null;
  const chain = decoderChain(format.id);
  const ahead = chain.slice(0, Math.max(0, chain.findIndex((entry) => entry.owner === "core")));
  const unasked = ahead.filter((entry) => acceptsVerdict(entry, name, file.size) === undefined);
  return unasked.length > 0 ? Promise.all(unasked.map((entry) => askAccepts(entry, file, name))) : null;
}

// Decode to a full-precision LINEAR float image, for the high-bit-depth editing
// pipeline, by the file's decoders in turn (see the header). When none yields
// an image, the caller falls back to the camera's embedded preview. `path`: the
// photo's, which names its format and tells files apart. `bytes`: the file's,
// for a caller that goes on using them, either read already or read by the
// function given, which is called only once libraw's decode goes ahead; they
// are left intact.
export async function decodeRawToFloat(
  file: Blob,
  request?: RawDecodeRequest,
  path?: string,
  bytes?: ArrayBuffer | (() => Promise<ArrayBuffer>),
): Promise<RawFloatImage | DecodeFailure> {
  if (request?.signal?.aborted) return { failure: "aborted" };
  const name = path ?? (file instanceof File ? file.name : "");
  const asking = askLeadingDecoders(file, name);
  if (asking) await asking;
  // Its version is part of what the decode is kept under.
  const coming = officialDecoderComing("libraw");
  if (coming) await coming;
  const readAs = earlierVersion("libraw", request?.readAs);
  if (request?.readAs !== readAs) request = { ...request, readAs };
  const chain = rawChain(name, file.size, readAs);
  const ruledOut = request?.ruledOut;
  const tried = ruledOut ? chain.entries.filter((entry) => !ruledOut.has(decoderMarkerId(entry))) : chain.entries;
  const decoders = { tried, extended: chain.entries.some(isExtension), signature: chain.signature };
  const id = fileId(file, path);
  if (id === undefined) return told(name, readAs, await decodeFloat(file, name, decoders, request, undefined, bytes));
  if (request?.background) {
    if (tried.length > 0 && tried.every((entry) => unanswered.has(answerKey(id, entry))))
      return { failure: "transient", reason: "no answer earlier this session", passedOver: true };
    if (decoding.has(id))
      return { failure: "transient", reason: "being decoded already", passedOver: true, busy: true };
  } else {
    const taken = takeOver(id, request, chain);
    if (taken) {
      const decoded = await taken;
      // A decode still waiting for a decoder when its caller left has left the
      // queue with it: this request decodes for itself after all.
      const dropped = "failure" in decoded && decoded.failure === "aborted";
      if (!dropped || request?.signal?.aborted) return decoded;
    }
  }
  const flight: Flight = { asked: askedOf(request, chain), signal: request?.signal, heir: null };
  // Of two decodes of one file begun side by side, the first is the one to take over.
  if (!flights.has(id)) flights.set(id, flight);
  decoding.set(id, (decoding.get(id) ?? 0) + 1);
  try {
    const decoded = told(name, readAs, await decodeFloat(file, name, decoders, { ...request, heir: () => flight.heir }, id, bytes));
    if (!flight.heir) return decoded;
    flight.heir.answer(flight.heir.signal?.aborted ? ABORTED : decoded);
    return ABORTED;
  } finally {
    if (flights.get(id) === flight) flights.delete(id);
    const left = (decoding.get(id) ?? 1) - 1;
    if (left > 0) decoding.set(id, left);
    else {
      decoding.delete(id);
      const ended = waitingForEnd.get(id);
      waitingForEnd.delete(id);
      for (const resolve of ended ?? []) resolve();
    }
  }
}

/** `decoded`, once the person can be told that nothing reads the file named `name`.
 *  One that only an earlier version was asked for (`readAs`) may be read all the same. */
function told(name: string, readAs: string | undefined, decoded: Decoded): Decoded {
  if ("failure" in decoded && (readAs === undefined || decoded.noDecoder)) {
    if (decoded.noDecoder) noteUndecoded(name, "off");
    else if (decoded.failure === "unsupported") noteUndecoded(name, "failed");
  }
  return decoded;
}

/** Resolves once no decode of `file` is under way, at once when none is: for
 *  background work that decodeRawToFloat passed over as busy but which must
 *  have the photo's own pixels. `path` as decodeRawToFloat was given it. */
export function decodeUnderWay(file: Blob, path?: string): Promise<void> {
  const id = fileId(file, path);
  if (id === undefined || !decoding.has(id)) return Promise.resolve();
  return new Promise((resolve) => waitingForEnd.set(id, [...(waitingForEnd.get(id) ?? []), resolve]));
}

/** The file by the decoders `tried`. While libraw's is the file's only
 *  decoder the answer is libraw's as it gave it; once an extension's is among
 *  them (`extended`), an image names the decoder that made it and the chain's
 *  `signature`, and a failure each decoder that found nothing usable. */
async function decodeFloat(
  file: Blob,
  name: string,
  { tried: chain, extended, signature }: { tried: readonly ChainEntry[]; extended: boolean; signature: string },
  request: RawDecodeRequest | undefined,
  id: string | undefined,
  bytes: ArrayBuffer | (() => Promise<ArrayBuffer>) | undefined,
): Promise<RawFloatImage | DecodeFailure> {
  if (chain.length === 0) {
    return { failure: "unsupported", reason: "every decoder has failed on this file before", unsupportedBy: [] };
  }
  if (!extended) {
    const decoded = await decodeWithLibRaw(file, name, request, id, bytes);
    return signature && !("failure" in decoded) ? { ...decoded, signature } : decoded;
  }
  const unsupportedBy: string[] = [];
  const failures: DecodeFailure[] = [];
  let skipped = false;
  for (const entry of chain) {
    const key = id === undefined ? undefined : answerKey(id, entry);
    if (request?.background && key !== undefined && unanswered.has(key)) {
      skipped = true;
      continue;
    }
    const decoded = isExtension(entry)
      ? await decodeWithExtension(entry, file, name, request)
      : await decodeWithLibRaw(file, name, request, id, bytes);
    if (key !== undefined && isExtension(entry)) {
      if (!("failure" in decoded)) unanswered.delete(key);
      else if (decoded.timedOut) markUnanswered(key);
    }
    const decoder = decoderMarkerId(entry);
    if (!("failure" in decoded)) {
      const insteadOf = failures.find((f) => f.failure === "transient" && !f.declined);
      return {
        ...decoded,
        decoder,
        ...(insteadOf ? { insteadOf } : {}),
        ...(unsupportedBy.length > 0 ? { unsupportedBy } : {}),
        ...(signature ? { signature } : {}),
      };
    }
    if (decoded.failure === "aborted" || abandoned(request)) return ABORTED;
    if (decoded.failure === "unsupported") unsupportedBy.push(decoder);
    failures.push(decoded);
  }
  // A decoder passed by for having given no answer may still answer later.
  const unsupported = !skipped && failures.every((f) => f.failure === "unsupported");
  const reason = failures.flatMap((f) => (f.reason ? [f.reason] : [])).join("; ");
  return {
    failure: unsupported ? "unsupported" : "transient",
    ...(reason ? { reason } : {}),
    ...(failures.some((f) => f.timedOut) ? { timedOut: true } : {}),
    ...(failures.some((f) => f.outOfMemory) ? { outOfMemory: true } : {}),
    ...(failures.some((f) => f.noDecoder) ? { noDecoder: true } : {}),
    ...(unsupported && failures.some((f) => f.tooLarge) ? { tooLarge: true } : {}),
    unsupportedBy,
  };
}

async function decodeWithLibRaw(
  file: Blob,
  name: string,
  request: RawDecodeRequest | undefined,
  id: string | undefined,
  bytes: ArrayBuffer | (() => Promise<ArrayBuffer>) | undefined,
): Promise<RawFloatImage | DecodeFailure> {
  let buffer: ArrayBuffer;
  try {
    buffer = typeof bytes === "function" ? await bytes() : (bytes ?? (await file.arrayBuffer()));
  } catch (e) {
    return failedForNow(`couldn't read the file (${describeError(e)})`, e);
  }

  const read = bytesOnce(buffer, !bytes, file);
  const answered = <T extends Decoded>(decoded: T): T => {
    if (id === undefined) return decoded;
    if (!("failure" in decoded)) unanswered.delete(id);
    else if (decoded.timedOut) markUnanswered(id);
    return decoded;
  };

  // A floating-point linear DNG is the DNG Decoder's alone.
  const ahead = await decodeAheadOfLibRaw(file, name, request, read);
  if (ahead) return answered(ahead);

  // Otherwise prefer libraw: it decodes every compression (incl. Nikon NEF), applies
  // camera WB and orientation, and outputs full-precision linear data.
  const mayBeDng = isTiffStream(buffer);
  const viaLib = answered(await decodeByLibRaw(file, name, request, read));
  if (!("failure" in viaLib)) return { ...viaLib, oriented: true };
  if (abandoned(request)) return ABORTED;

  // A file the DNG Decoder can't take either keeps libraw's verdict.
  if (!mayBeDng) return viaLib;
  const instead = await decodeInsteadOfLibRaw(file, name, request, read);
  if (!instead) {
    // Turned on, it may read it: no verdict to keep.
    return viaLib.failure === "unsupported" && isDng(name) ? { ...viaLib, failure: "transient", noDecoder: true } : viaLib;
  }
  if (!("failure" in instead)) return { ...instead, ...(viaLib.failure === "transient" ? { insteadOf: viaLib } : {}) };
  if (instead.failure === "aborted") return instead;
  return neither(viaLib, instead);
}

/** How a decoder reads the file whose bytes are in `buffer`: that buffer the first
 *  time, or a copy when it is still wanted (`transfer` false), and from the file
 *  after that. */
function bytesOnce(buffer: ArrayBuffer, transfer: boolean, file: Blob): () => Promise<ArrayBuffer> {
  let handed = false;
  return () => {
    if (!transfer) return Promise.resolve(buffer.slice(0));
    if (handed) return file.arrayBuffer();
    handed = true;
    return Promise.resolve(buffer);
  };
}

/** libraw's verdict on a file the DNG Decoder couldn't read either: one that it ran
 *  out of memory over it might yet. */
function neither(viaLib: DecodeFailure, { outOfMemory, reason }: DecodeFailure): DecodeFailure {
  return {
    ...viaLib,
    ...(outOfMemory ? { failure: "transient", outOfMemory } : {}),
    reason: `${viaLib.reason ?? "no decoder took the file"} (${reason ?? "nor did DNG Decoder, for no reason given"})`,
  };
}

/** Whether `buffer` opens as a TIFF does: a byte-order mark, then 42. */
function isTiffStream(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 8) return false;
  const view = new DataView(buffer);
  const order = view.getUint16(0, false);
  if (order !== 0x4949 && order !== 0x4d4d) return false;
  return view.getUint16(2, order === 0x4949) === 42;
}
