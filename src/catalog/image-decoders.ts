// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Which decoders read each photo format, and in what order. Core has one
// decoder per format, run by its own load paths (load-image.ts, decode.ts,
// import-decode.ts); extensions add more through api.library.registerDecoder,
// and the person orders them in Preferences ▸ File formats. Each load path
// walks decoderChain(format) and moves on when a decoder answers nothing.
//
// The decoders of Safelight's own extensions stand in core's place in the list
// rather than beside it (official-decoders.ts).
//
// Decodes core keeps across launches (the RAW cache, GPU sources) are keyed by
// chainSignature, which stays "" while core's decoder leads, so the default
// chain keeps every existing key. A decoder that checks files first
// (ImageDecoderContribution.accepts) and declines one is left out of that
// file's chain (answeringChain), so its keys stay as they would be without it.

import { useSyncExternalStore } from "react";
import type {
  DecodedImageResult,
  ImageDecodeRequest,
  ImageDecoderContribution,
  ImageDecoderInfo,
  RawImageInfo,
} from "@/extensions/api/library";
import { DECODER_FORMATS, FORMAT_BY_EXTENSION, FORMAT_BY_ID, type CoreDecoderId, type DecoderFormat } from "./decoder-formats";
import {
  decoderKeyName,
  isOfficialDecoder,
  officialDecoder,
  officialDecoderOf,
  officialOwner,
  setOfficialDecoder,
} from "./official-decoders";
import { getExtension } from "@/raw/raw-preview";
import { MAX_DECODE_PIXELS } from "@/raw/decode-limits";
import { isOutOfMemory } from "@/raw/out-of-memory";
import { getSettings, useSettings } from "@/state/settings-store";

export { DECODER_FORMATS, formatOf, type CoreDecoderId, type DecoderFormat } from "./decoder-formats";

export interface CoreChainEntry {
  id: CoreDecoderId;
  owner: "core";
  label: string;
}

export interface ExtensionChainEntry {
  /** "<extension id>/<decoder id>". */
  id: string;
  owner: string;
  label: string;
  version: string;
  formats: readonly string[];
  decoder: ImageDecoderContribution;
}

export type ChainEntry = CoreChainEntry | ExtensionChainEntry;

export function isExtensionEntry(entry: ChainEntry): entry is ExtensionChainEntry {
  return "decoder" in entry;
}

const CORE_LABEL = "Built-in";

/** The extension's decoder that runs `entry`: itself, or the one of Safelight's own
 *  that stands in its place; null for a decoder core runs, and for one that isn't
 *  running (official-decoders.ts). */
export function runningDecoder(entry: ChainEntry): ExtensionChainEntry | null {
  if (isExtensionEntry(entry)) return entry;
  return isOfficialDecoder(entry.id) ? officialDecoder(entry.id) : null;
}

/** For a non-RAW file taken by its MIME type alone, its name saying no format. */
export const UNNAMED_FORMAT_DECODER: CoreChainEntry = { id: "browser", owner: "core", label: CORE_LABEL };

const registered = new Map<string, ExtensionChainEntry>();
const listeners = new Set<() => void>();
let listed: readonly ImageDecoderInfo[] = [];

function coreEntry(format: DecoderFormat): CoreChainEntry {
  return { id: format.core, owner: "core", label: CORE_LABEL };
}

function savedOrder(formatId: string): string[] {
  const order: unknown = getSettings().decoderOrder?.[formatId];
  return Array.isArray(order) ? order.filter((id): id is string => typeof id === "string") : [];
}

/** The decoders that read format `formatId`, in the order to try them: the
 *  person's saved order, then those it leaves out (core's first, then
 *  extensions' as they registered). Decoders that aren't registered now are
 *  left out. */
export function decoderChain(formatId: string): readonly ChainEntry[] {
  const format = FORMAT_BY_ID.get(formatId);
  if (!format) return [];
  const available: ChainEntry[] = [
    coreEntry(format),
    ...[...registered.values()].filter((entry) => entry.formats.includes(formatId)),
  ];
  const byId = new Map(available.map((entry) => [entry.id, entry]));
  const chain: ChainEntry[] = [];
  for (const id of savedOrder(formatId)) {
    const entry = byId.get(id);
    if (!entry) continue;
    chain.push(entry);
    byId.delete(id);
  }
  return [...chain, ...byId.values()];
}

/** What the chain for `formatId` decodes with, for keys of decodes kept
 *  across launches: "" while core's decoder leads, else each decoder tried
 *  before core's with its version, then core's. Core's is named even when it
 *  leads once its extension runs another version than core last held
 *  (official-decoders.ts). */
export function chainSignature(formatId: string): string {
  return signatureOf(decoderChain(formatId));
}

/** What `chain` decodes with, as chainSignature says it. `version`: the one core's
 *  decoder reads the photo as, when that isn't the version it is at
 *  (decoded-as.ts). */
export function signatureOf(chain: readonly ChainEntry[], version?: string): string {
  const coreAt = chain.findIndex((entry) => entry.owner === "core");
  if (coreAt < 0) return "";
  const names = chain
    .slice(0, coreAt + 1)
    .map((entry) => (isExtensionEntry(entry) ? `${entry.id}@${entry.version}` : decoderKeyName(entry.id, version)));
  return names.length === 1 && names[0] === chain[0].id ? "" : names.join(">");
}

// ─── Decoders that check a file first ────────────────────────────────────────

// What each decoder with `accepts` answered, by decoder version and file (its
// name and size), for the session; the RAW cache keeps a photo's too
// (photo-cache-key.ts). Only the latest are kept.
const VERDICT_LIMIT = 20_000;
// A check is meant to read a header: one slower than this is taken as a yes.
const ACCEPTS_TIME_LIMIT_MS = 5_000;
const verdicts = new Map<string, boolean>();
const asking = new Map<string, Promise<boolean>>();

const verdictKey = (entry: ExtensionChainEntry, name: string, size: number): string =>
  `${entry.id}@${entry.version}|${name}:${size}`;

/** Whether `entry` reads the file `name` of `size` bytes: true for a decoder
 *  that doesn't check files first, undefined for one not asked yet. */
export function acceptsVerdict(entry: ChainEntry, name: string, size: number): boolean | undefined {
  if (!isExtensionEntry(entry) || !entry.decoder.accepts) return true;
  return verdicts.get(verdictKey(entry, name, size));
}

/** Keep what `entry` answered about the file `name` of `size` bytes. */
export function rememberAccepts(entry: ExtensionChainEntry, name: string, size: number, accepts: boolean): void {
  const key = verdictKey(entry, name, size);
  verdicts.delete(key);
  verdicts.set(key, accepts);
  if (verdicts.size <= VERDICT_LIMIT) return;
  const oldest = verdicts.keys().next().value;
  if (oldest !== undefined) verdicts.delete(oldest);
}

/** Whether `entry` reads `file` (named `name`): its remembered answer, or its
 *  `accepts` asked now, outside its decode queue. A check that throws, or
 *  answers late or with no boolean, counts as a yes and isn't remembered: the
 *  decode then decides. */
export function askAccepts(entry: ChainEntry, file: Blob, name: string): Promise<boolean> {
  const known = acceptsVerdict(entry, name, file.size);
  if (known !== undefined || !isExtensionEntry(entry)) return Promise.resolve(known ?? true);
  const key = verdictKey(entry, name, file.size);
  const pending = asking.get(key) ?? ask(entry, file, name).finally(() => asking.delete(key));
  asking.set(key, pending);
  return pending;
}

async function ask(entry: ExtensionChainEntry, file: Blob, name: string): Promise<boolean> {
  const { accepts } = entry.decoder;
  if (!accepts) return true;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"late">((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve("late");
    }, ACCEPTS_TIME_LIMIT_MS);
  });
  try {
    const checked = Promise.resolve().then(() => accepts.call(entry.decoder, file, { name, signal: controller.signal }));
    const answer: unknown = await Promise.race([checked, late]);
    if (typeof answer !== "boolean") {
      if (answer !== "late") warn(entry.owner, `decoder "${entry.id}": accepts answered ${String(answer)}, not a boolean`);
      return true;
    }
    rememberAccepts(entry, name, file.size, answer);
    return answer;
  } catch (e) {
    warn(entry.owner, `decoder "${entry.id}" couldn't check ${name}: ${e instanceof Error ? e.message : String(e)}`);
    return true;
  } finally {
    clearTimeout(timer);
  }
}

/** The decoders that read the file `name` of `size` bytes, of format
 *  `formatId`, in order: its chain without those known to decline it. */
export function answeringChain(formatId: string, name: string, size: number): readonly ChainEntry[] {
  return decoderChain(formatId).filter((entry) => acceptsVerdict(entry, name, size) !== false);
}

/** The extensions whose decoders come ahead of every decoder now registered for
 *  `formatId`, by the person's order: a photo of that format decodes differently
 *  once they register. A saved id is "<extension id>/<decoder id>". */
export function missingLeadOwners(formatId: string): string[] {
  const format = FORMAT_BY_ID.get(formatId);
  if (!format) return [];
  const own = isOfficialDecoder(format.core) && !officialDecoder(format.core) ? [officialOwner(format.core)] : [];
  const owners: string[] = [];
  for (const id of savedOrder(formatId)) {
    if (id === format.core) return [...owners, ...own];
    if (registered.has(id)) return owners;
    const slash = id.indexOf("/");
    if (slash > 0) owners.push(id.slice(0, slash));
  }
  return [...owners, ...own];
}

/** `ids`, a new order of the decoders in `formatId`'s chain now, with the
 *  saved ones that aren't registered now kept at their places, so an
 *  extension turned off keeps its place for when it is back. */
export function keepingAbsent(formatId: string, ids: readonly string[]): string[] {
  const present = new Set(ids);
  const order = [...ids];
  savedOrder(formatId).forEach((id, index) => {
    if (!present.has(id)) order.splice(Math.min(index, order.length), 0, id);
  });
  return order;
}

/** `order` with format `formatId` set to `ids`, or taken out with null. */
export function withDecoderOrder(
  order: Readonly<Record<string, string[]>>,
  formatId: string,
  ids: readonly string[] | null,
): Record<string, string[]> {
  const { [formatId]: _replaced, ...rest } = order;
  return ids ? { ...rest, [formatId]: [...ids] } : rest;
}

function relist(): void {
  const core: ImageDecoderInfo[] = (["browser", "tiff", "netpbm", "heif", "libraw"] as const).map((id) => ({
    id,
    label: CORE_LABEL,
    owner: "core",
    formats: DECODER_FORMATS.filter((format) => format.core === id).map((format) => format.id),
  }));
  const extensions = [...registered.values()].map(({ id, label, owner, formats }) => ({ id, label, owner, formats }));
  listed = [...core, ...extensions];
}

function changed(): void {
  relist();
  for (const listener of listeners) listener();
}

relist();

let stopHearingSettings: (() => void) | null = null;

/** Every decoder, core's then extensions', with the formats each reads. The
 *  same array until the set changes. */
export function decoderList(): readonly ImageDecoderInfo[] {
  return listed;
}

/** Calls `listener` when a decoder comes or goes or the order changes;
 *  returns the unsubscribe. */
export function onDecodersChanged(listener: () => void): () => void {
  listeners.add(listener);
  stopHearingSettings ??= useSettings.subscribe((state, previous) => {
    if (state.decoderOrder !== previous.decoderOrder) changed();
  });
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0 || !stopHearingSettings) return;
    stopHearingSettings();
    stopHearingSettings = null;
  };
}

/** React hook: decoderList(), re-rendering as it changes. */
export function useDecoders(): readonly ImageDecoderInfo[] {
  return useSyncExternalStore(onDecodersChanged, decoderList);
}

function warn(extensionId: string, message: string): void {
  console.warn(`[extensions] ${extensionId}: ${message}`);
}

/** Hold `contribution` for `extensionId`, for the formats among its
 *  extensions that core knows. An id another extension holds can't clash, as
 *  ids are kept per extension; an extension may replace its own. */
export function registerImageDecoder(extensionId: string, contribution: ImageDecoderContribution): void {
  const c = contribution as Partial<ImageDecoderContribution> | null;
  if (typeof c !== "object" || c === null || typeof c.id !== "string" || c.id.length === 0) {
    warn(extensionId, "a decoder needs an id; registerDecoder ignored");
    return;
  }
  if (typeof c.label !== "string" || c.label.length === 0 || typeof c.decode !== "function") {
    warn(extensionId, `decoder "${c.id}" needs a label and a decode function; registerDecoder ignored`);
    return;
  }
  const formats = new Set<string>();
  for (const ext of Array.isArray(c.extensions) ? c.extensions : []) {
    const format = typeof ext === "string" ? FORMAT_BY_EXTENSION.get(ext.toLowerCase()) : undefined;
    if (format) formats.add(format.id);
    else warn(extensionId, `decoder "${c.id}": ${String(ext)} isn't a format Safelight imports; left out`);
  }
  if (formats.size === 0) {
    warn(extensionId, `decoder "${c.id}" reads no format Safelight imports; registerDecoder ignored`);
    return;
  }
  if (c.readsAs !== undefined && !(Array.isArray(c.readsAs) && c.readsAs.every((v) => typeof v === "string"))) {
    warn(extensionId, `decoder "${c.id}": readsAs isn't a list of versions; registerDecoder ignored`);
    return;
  }
  const id = `${extensionId}/${c.id}`;
  const entry: ExtensionChainEntry = {
    id,
    owner: extensionId,
    label: c.label,
    version: typeof c.version === "string" && c.version.length > 0 ? c.version : "1",
    formats: [...formats],
    decoder: contribution,
  };
  const official = officialDecoderOf(extensionId, c.id);
  if (official) setOfficialDecoder(official, entry);
  else registered.set(id, entry);
  changed();
}

/** Drop decoder `id` that `extensionId` registered. */
export function unregisterImageDecoder(extensionId: string, id: string): void {
  const official = officialDecoderOf(extensionId, id);
  endLane(`${extensionId}/${id}`);
  if (official && officialDecoder(official)) {
    setOfficialDecoder(official, null);
    changed();
  } else if (registered.delete(`${extensionId}/${id}`)) changed();
}

/** Drop every decoder `extensionId` registered, as when it stops. */
export function dropImageDecoders(extensionId: string): void {
  let dropped = false;
  for (const [id, entry] of registered) {
    if (entry.owner !== extensionId) continue;
    registered.delete(id);
    endLane(id);
    dropped = true;
  }
  for (const { core } of DECODER_FORMATS) {
    const own = isOfficialDecoder(core) ? officialDecoder(core) : null;
    if (!isOfficialDecoder(core) || own?.owner !== extensionId) continue;
    endLane(own.id);
    setOfficialDecoder(core, null);
    dropped = true;
  }
  if (dropped) changed();
}

type OwnedCodes = Uint8Array<ArrayBuffer> | Uint8ClampedArray<ArrayBuffer> | Uint16Array<ArrayBuffer> | Float32Array<ArrayBuffer>;

/** A decoder's image on a buffer core holds alone. */
export type OwnedDecodedImage =
  | (Extract<DecodedImageResult, { kind: "rgba8" }> & { data: Uint8ClampedArray<ArrayBuffer> })
  | (Extract<DecodedImageResult, { kind: "linear" }> & { data: Float32Array<ArrayBuffer> })
  | (Extract<DecodedImageResult, { kind: "codes" }> & { data: OwnedCodes })
  | (Extract<DecodedImageResult, { kind: "samples" }> & { data: Uint8Array<ArrayBuffer> | Uint16Array<ArrayBuffer> });

/** A decoder's failed answer. `declined`: its `accepts` passed the file on, so
 *  it never ran. `transient`: it failed in a way that may pass, so the file isn't
 *  to be remembered as one it can't read. */
export interface ExtensionDecodeFailure {
  ok: false;
  reason: string;
  aborted?: boolean;
  timedOut?: boolean;
  outOfMemory?: boolean;
  tooLarge?: boolean;
  declined?: boolean;
  transient?: boolean;
}

export type ExtensionDecodeOutcome = { ok: true; image: OwnedDecodedImage } | ExtensionDecodeFailure;

/** What a decoder's throw says of the failure (api DecodeError). */
function failureOf(e: unknown): Pick<ExtensionDecodeFailure, "transient" | "timedOut" | "outOfMemory" | "tooLarge"> {
  const says = (flag: string): boolean => typeof e === "object" && e !== null && Reflect.get(e, flag) === true;
  const timedOut = says("timedOut");
  const outOfMemory = says("outOfMemory") || isOutOfMemory(e);
  if (timedOut || outOfMemory || says("transient") || e instanceof RangeError) {
    return { transient: true, ...(timedOut ? { timedOut } : {}), ...(outOfMemory ? { outOfMemory } : {}) };
  }
  return says("tooLarge") ? { tooLarge: true } : {};
}

export interface ExtensionDecodeRequest {
  name: string;
  targetEdge?: number;
  fullSize: boolean;
  asShotMultipliers?: readonly [number, number, number];
  background: boolean;
  orientation?: number;
  readAs?: string;
  eightBit?: boolean;
  /** The file's bytes in a buffer of the decoder's own; read from the file without it. */
  read?: () => Promise<ArrayBuffer>;
  signal?: AbortSignal;
}

const BASE_TIME_LIMIT_MS = 60_000;
const TIME_PER_MB_MS = 2_000;
/** The most a decoder may ask for with extendTime. */
const MOST_TIME_MS = 600_000;
const MOST_AT_ONCE = 8;

/** How long a decode of `bytes` may run before it is abandoned. */
export function decodeTimeLimit(bytes: number): number {
  return BASE_TIME_LIMIT_MS + TIME_PER_MB_MS * Math.ceil(bytes / (1 << 20));
}

interface Task {
  background: boolean;
  /** Runs it; settles once its decoder is free for the next. */
  run(): Promise<void>;
}

interface Lane {
  running: number;
  runningBackground: number;
  /** How many may run at once, as the decoder says. */
  most: number;
  interactive: Task[];
  background: Task[];
  /** Fires once the decoder is gone: nothing it was asked will be answered. */
  gone: AbortController;
}

const lanes = new Map<string, Lane>();

const ABORTED: ExtensionDecodeFailure = { ok: false, reason: "The decode was no longer needed.", aborted: true };

/** Why `image` can't stand for a photo of `format`, or null. */
function problem(image: DecodedImageResult | null, format: DecoderFormat, request: ExtensionDecodeRequest): string | null {
  if (typeof image !== "object" || image === null) return "answered no image";
  const { width, height } = image;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0)
    return `answered a size of ${width}×${height}`;
  if (width * height > MAX_DECODE_PIXELS) return `answered ${width}×${height}, more pixels than Safelight decodes`;
  if (image.kind === "rgba8") {
    if (format.raw) return "answered 8-bit pixels for a RAW photo, which needs linear ones";
    const data: unknown = image.data;
    if (!(data instanceof Uint8ClampedArray) && !(data instanceof Uint8Array))
      return "answered 8-bit pixels that aren't in a Uint8ClampedArray";
  } else if (image.kind === "linear") {
    if (!(image.data instanceof Float32Array)) return "answered linear pixels that aren't in a Float32Array";
    const fullWidth = image.sourceWidth ?? width;
    const fullHeight = image.sourceHeight ?? height;
    if (format.raw && request.fullSize && image.sizeLimited !== true && (fullWidth > width || fullHeight > height))
      return "answered a reduced decode where the full size is needed";
  } else if (image.kind === "samples") {
    return samplesProblem(image, format, request);
  } else if (image.kind === "codes") {
    return codesProblem(image, format);
  } else {
    const kind: unknown = Reflect.get(image, "kind");
    return `answered an image of unknown kind "${String(kind)}"`;
  }
  if (image.data.length !== width * height * 4)
    return `answered ${image.data.length} values where ${width}×${height} RGBA takes ${width * height * 4}`;
  if (format.id === "heif" && image.oriented !== true) return NOT_UPRIGHT;
  return null;
}

const NOT_UPRIGHT = "answered a HEIF image that isn't turned upright by its own rotation";

type SamplesImage = Extract<DecodedImageResult, { kind: "samples" }>;

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function samplesProblem(image: SamplesImage, format: DecoderFormat, request: ExtensionDecodeRequest): string | null {
  const { width, height, channels, curve, matrix, gain } = image;
  if (!format.raw) return "answered integer samples for a photo that isn't a RAW";
  const data: unknown = image.data;
  if (!(data instanceof Uint8Array) && !(data instanceof Uint16Array))
    return "answered samples that aren't in a Uint8Array or a Uint16Array";
  if (![1, 3, 4].includes(channels)) return `answered ${String(channels)} samples to a pixel`;
  if (data.length < width * height * channels)
    return `answered ${data.length} samples where ${width}×${height} takes ${width * height * channels}`;
  if (curve && !(finite(curve.power) && curve.power > 0 && finite(curve.toeSlope) && curve.toeSlope > 0))
    return "answered a curve core can't use";
  if (matrix && !(matrix.length === 9 && matrix.every(finite))) return "answered a matrix that isn't nine numbers";
  if (gain !== undefined && !(finite(gain) && gain > 0)) return `answered a gain of ${String(gain)}`;
  const reduced = (image.sourceWidth ?? width) > width || (image.sourceHeight ?? height) > height;
  if (request.fullSize && reduced && image.sizeLimited !== true)
    return "answered a reduced decode where the full size is needed";
  return null;
}

type CodesImage = Extract<DecodedImageResult, { kind: "codes" }>;

/** The formats whose own codes core reads (raw/file-codes.ts, raw/pixel-job.ts). */
const CODE_FORMATS: ReadonlySet<string> = new Set(["heif", "tiff", "netpbm"]);
const COLOUR_MODELS = { rgb: 1, cmyk: 4, lab: 3, "icc-lab": 3 } as const;

function codesProblem(image: CodesImage, format: DecoderFormat): string | null {
  const { width, height, channels, bitDepth, colourModel = "rgb", icc, alpha } = image;
  if (!CODE_FORMATS.has(format.id)) return "answered a file's own codes for a format Safelight doesn't read them of";
  const data: unknown = image.data;
  const float = data instanceof Float32Array;
  if (!float && !(data instanceof Uint8Array) && !(data instanceof Uint8ClampedArray) && !(data instanceof Uint16Array))
    return "answered codes that aren't in a typed array of 8 or 16 bits or of floats";
  if (!Object.hasOwn(COLOUR_MODELS, colourModel)) return `answered codes of an unknown kind "${String(colourModel)}"`;
  if (!Number.isInteger(channels) || channels < COLOUR_MODELS[colourModel]) return `answered ${String(channels)} samples to a pixel`;
  if (float ? bitDepth !== 32 : !Number.isInteger(bitDepth) || bitDepth < 1 || bitDepth > data.BYTES_PER_ELEMENT * 8)
    return `answered codes of ${String(bitDepth)} bits in samples of ${data.BYTES_PER_ELEMENT * 8}`;
  if (data.length !== width * height * channels)
    return `answered ${data.length} codes where ${width}×${height} takes ${width * height * channels}`;
  if (icc !== undefined && !(icc instanceof Uint8Array)) return "answered a profile that isn't in a Uint8Array";
  if (alpha !== undefined && !(Number.isInteger(alpha) && alpha >= 0 && alpha < channels)) return `answered alpha in sample ${String(alpha)}`;
  return format.id !== "heif" || image.oriented === true ? null : NOT_UPRIGHT;
}

/** `image` holding a buffer of its own: a view into a larger buffer, or into
 *  shared or wasm memory, is copied once. */
function owned(image: DecodedImageResult): OwnedDecodedImage {
  const { data } = image;
  const buffer: ArrayBuffer | SharedArrayBuffer = data.buffer;
  const whole = data.byteOffset === 0 && data.byteLength === buffer.byteLength ? buffer : null;
  const own = whole instanceof ArrayBuffer ? whole : null;
  if (image.kind === "rgba8") return { ...image, data: own ? new Uint8ClampedArray(own) : new Uint8ClampedArray(data) };
  if (image.kind === "codes") return { ...image, data: (own ? image.data : image.data.slice()) as OwnedCodes };
  if (image.kind === "samples") {
    const Samples = image.data instanceof Uint16Array ? Uint16Array : Uint8Array;
    return { ...image, data: own ? new Samples(own) : new Samples(image.data) };
  }
  return { ...image, data: own ? new Float32Array(own) : new Float32Array(image.data) };
}

/** Answer everything asked of decoder `id`, waiting or running, now that it is gone,
 *  so one that starts in its place starts with every place free. */
function endLane(id: string): void {
  const lane = lanes.get(id);
  if (!lane) return;
  lanes.delete(id);
  lane.gone.abort();
  for (const task of [...lane.interactive.splice(0), ...lane.background.splice(0)]) void task.run();
}

function next(laneId: string, lane: Lane): void {
  while (lane.running < lane.most) {
    const background = lane.runningBackground < Math.max(1, lane.most - 1) ? lane.background : [];
    const task = lane.interactive.shift() ?? background.shift();
    if (!task) break;
    lane.running++;
    if (task.background) lane.runningBackground++;
    void task.run().finally(() => {
      lane.running--;
      if (task.background) lane.runningBackground--;
      next(laneId, lane);
    });
  }
  const idle = lane.running === 0 && lane.interactive.length + lane.background.length === 0;
  if (idle && lanes.get(laneId) === lane) lanes.delete(laneId);
}

/** How many decodes `entry` may run at once. */
export function decodesAtOnce({ decoder }: ExtensionChainEntry): number {
  const asked = decoder.concurrency;
  return typeof asked === "number" && asked >= 1 ? Math.min(MOST_AT_ONCE, Math.floor(asked)) : 1;
}

type Answer<T> = { ok: true; image: T } | ExtensionDecodeFailure;

/** `ask` the decoder about `file`, within its time limit. A caller that gives up
 *  is answered at once and the decode abandoned, unless the decoder's run to
 *  their end. */
async function attempt<T>(
  entry: ExtensionChainEntry,
  file: Blob,
  request: ExtensionDecodeRequest,
  gone: AbortSignal,
  ask: (request: ImageDecodeRequest) => Promise<Answer<T>>,
): Promise<Answer<T>> {
  if (request.signal?.aborted) return ABORTED;
  const stopped: ExtensionDecodeFailure = { ok: false, reason: `${entry.label} was stopped.`, transient: true };
  if (gone.aborted) return stopped;
  const controller = new AbortController();
  let callerAborted: (outcome: ExtensionDecodeFailure) => void = () => {};
  const callerGaveUp = new Promise<ExtensionDecodeFailure>((resolve) => (callerAborted = resolve));
  const onCallerAbort = () => {
    controller.abort();
    callerAborted(ABORTED);
  };
  if (!entry.decoder.runsToEnd) request.signal?.addEventListener("abort", onCallerAbort, { once: true });
  let decoderGone = () => {};
  const decoderStopped = new Promise<ExtensionDecodeFailure>((resolve) => {
    decoderGone = () => {
      controller.abort();
      resolve(stopped);
    };
  });
  gone.addEventListener("abort", decoderGone, { once: true });
  const started = Date.now();
  let limit = decodeTimeLimit(file.size);
  let expire = () => {};
  const timedOut = new Promise<ExtensionDecodeFailure>((resolve) => {
    expire = () => {
      controller.abort();
      resolve({ ok: false, reason: `${entry.label} ran out of time.`, timedOut: true });
    };
  });
  let timer = setTimeout(expire, limit);
  const decodeRequest: ImageDecodeRequest = {
    name: request.name,
    ...(request.targetEdge !== undefined ? { targetEdge: request.targetEdge } : {}),
    fullSize: request.fullSize,
    ...(request.asShotMultipliers ? { asShotMultipliers: request.asShotMultipliers } : {}),
    background: request.background,
    ...(request.orientation !== undefined ? { orientation: request.orientation } : {}),
    ...(request.readAs !== undefined ? { readAs: request.readAs } : {}),
    ...(request.eightBit ? { eightBit: true } : {}),
    read: request.read ?? (() => file.arrayBuffer()),
    extendTime: (ms) => {
      const longer = Math.min(MOST_TIME_MS, Number(ms));
      if (!(longer > limit) || controller.signal.aborted) return;
      limit = longer;
      clearTimeout(timer);
      timer = setTimeout(expire, Math.max(0, started + limit - Date.now()));
    },
    signal: controller.signal,
  };
  const answered = (async (): Promise<Answer<T>> => {
    try {
      return await ask(decodeRequest);
    } catch (e) {
      return { ok: false, reason: `${entry.label} failed: ${e instanceof Error ? e.message : String(e)}`, ...failureOf(e) };
    }
  })();
  try {
    return await Promise.race([answered, timedOut, callerGaveUp, decoderStopped]);
  } finally {
    clearTimeout(timer);
    gone.removeEventListener("abort", decoderGone);
    request.signal?.removeEventListener("abort", onCallerAbort);
  }
}

/** Decode `file` with extension decoder `entry`, as many at a time as the
 *  decoder allows (one unless it says more, the last left to interactive
 *  requests), interactive requests ahead of background ones; a file the
 *  decoder's `accepts` declines is answered at once, never queued. Never
 *  rejects: a decoder that answers nothing, throws, answers an image core
 *  can't use or runs past its time limit (60 s and 2 s a megabyte, counted
 *  from when it starts, or what it asked for with extendTime) gives a reason
 *  instead. A decode past its limit, or one its caller gave up on, is abandoned
 *  with its signal aborted, and the next starts; one whose decoder runs to the
 *  end (`runsToEnd`) answers its caller all the same. */
export async function runExtensionDecoder(
  entry: ExtensionChainEntry,
  file: Blob,
  request: ExtensionDecodeRequest,
): Promise<ExtensionDecodeOutcome> {
  if (request.signal?.aborted) return ABORTED;
  if (!(await askAccepts(entry, file, request.name))) {
    return { ok: false, reason: `${entry.label} leaves this file to the next decoder.`, declined: true };
  }
  const format = FORMAT_BY_EXTENSION.get(getExtension(request.name));
  if (!format) return { ok: false, reason: `${request.name} isn't a format Safelight imports.` };
  return queued(entry, file, request, async (asked) => {
    const image = await entry.decoder.decode(file, asked);
    if (image === null) return { ok: false, reason: `${entry.label} couldn't read this file.` };
    const bad = problem(image, format, request);
    if (bad) {
      warn(entry.owner, `decoder "${entry.id}" ${bad}`);
      return { ok: false, reason: `${entry.label} ${bad}.` };
    }
    return { ok: true, image: owned(image) };
  });
}

/** What `entry`'s decoder tells of the RAW `file` from its headers, in its turn
 *  with its decodes; null when it doesn't, can't, or fails. */
export async function readExtensionInfo(
  entry: ExtensionChainEntry,
  file: Blob,
  request: ExtensionDecodeRequest,
): Promise<RawImageInfo | null> {
  if (!entry.decoder.readInfo) return null;
  const answer = await queued<RawImageInfo | null>(entry, file, request, async (asked) => ({
    ok: true,
    image: (await entry.decoder.readInfo?.(file, asked)) ?? null,
  }));
  return answer.ok && typeof answer.image === "object" ? answer.image : null;
}

function queued<T>(
  entry: ExtensionChainEntry,
  file: Blob,
  request: ExtensionDecodeRequest,
  ask: (request: ImageDecodeRequest) => Promise<Answer<T>>,
): Promise<Answer<T>> {
  const { signal, background } = request;
  if (signal?.aborted) return Promise.resolve(ABORTED);
  return new Promise((resolve) => {
    // The caller giving up answers it at once while it waits; attempt decides
    // once it runs.
    const onAbort = () => resolve(ABORTED);
    signal?.addEventListener("abort", onAbort, { once: true });
    const task: Task = {
      background,
      run: async () => {
        signal?.removeEventListener("abort", onAbort);
        resolve(await attempt(entry, file, request, lane.gone.signal, ask));
      },
    };
    const lane = lanes.get(entry.id) ?? newLane();
    lane.most = decodesAtOnce(entry);
    lanes.set(entry.id, lane);
    (background ? lane.background : lane.interactive).push(task);
    next(entry.id, lane);
  });
}

const newLane = (): Lane => ({
  running: 0,
  runningBackground: 0,
  most: 1,
  interactive: [],
  background: [],
  gone: new AbortController(),
});
