// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The pixels of a photo's layers (catalog/pixel-layers.ts) for the stage that
// draws them: core is the provider of its texture's variants
// (stage-texture-providers.ts), each the pixels of one photo's layers, packed at
// one size. The live view, thumbnails and headless frames share a copy held to
// what every graphics card can take with its mip levels; an export gets its own,
// at the layers' own size. One goes once no frame draws with it. The live
// view keeps drawing the last layers it had while the next are read, so adding one
// doesn't blink the others off.

import { create } from "zustand";
import type { StageTextureData } from "@/extensions/types";
import { useRegistry } from "@/extensions/registry";
import { MAX_LAYER_EDGE, layersIn } from "@/catalog/pixel-layers";
import { MessageError } from "@/i18n/message-error";
import { readPixels } from "@/state/layer-files";
import { layersVariant } from "../stage-bag";
import { MAX_LAYERS_BYTES, drawingStageOf, layersTextureKey, layersUniformKeys, type LayersTextureData } from "../webgl/stage-layers";
import {
  dropStageTextureVariants,
  holdsStageVariant,
  prepareStageVariant,
  setStageTextureProvider,
  stageTextureProviderOwner,
  stageVariantInUse,
} from "./stage-texture-providers";

/** The most one shared copy takes: with its mip levels 128 MB, which Direct3D
 *  11 promises for one texture on any card. */
export const SHARED_LAYERS_BYTES = 96 * 1024 * 1024;
export const SHARED_LAYERS_EDGE = 4096;

/** What an export's own copy is held to. Only pictures of unlike shapes, packed at
 *  the largest width and height among them, come to more. */
export const EXPORT_LAYERS = { edge: MAX_LAYER_EDGE, bytes: MAX_LAYERS_BYTES } as const;

/** The size the pictures of `pixels` are packed at: wide and high enough for the
 *  largest, and no larger than the limits leave `pixels.length` of them. */
export function packedLayersSize(
  pixels: readonly { width: number; height: number }[],
  limits: { edge?: number; bytes?: number } = {},
): { width: number; height: number } {
  const width = Math.max(1, ...pixels.map((p) => p.width));
  const height = Math.max(1, ...pixels.map((p) => p.height));
  const scale = Math.min(
    1,
    (limits.edge ?? Infinity) / Math.max(width, height),
    Math.sqrt((limits.bytes ?? Infinity) / (width * height * 4 * Math.max(1, pixels.length))),
  );
  return { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)) };
}

/** Writes straight RGBA `from` into `to` with each colour multiplied by its
 *  alpha, as a picture must be to be sampled between its texels. */
export function premultiplied(from: Uint8ClampedArray, to: Uint8Array): void {
  to.set(from);
  for (let i = 3; i < to.length; i += 4) {
    const a = to[i];
    if (a === 255) continue;
    to[i - 3] = Math.round((to[i - 3] * a) / 255);
    to[i - 2] = Math.round((to[i - 2] * a) / 255);
    to[i - 1] = Math.round((to[i - 1] * a) / 255);
  }
}

const ROWS_AT_ONCE = 512;
const nextTurn = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** `image`, drawn `width` × `height`, into `to`. The rows come back a band at a
 *  time, so the window goes on answering meanwhile. */
async function packLayer(image: ImageBitmap, width: number, height: number, to: Uint8Array): Promise<void> {
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("no 2D canvas for the layers");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, 0, 0, width, height);
  for (let y = 0; y < height; y += ROWS_AT_ONCE) {
    const rows = Math.min(ROWS_AT_ONCE, height - y);
    const start = y * width * 4;
    premultiplied(ctx.getImageData(0, y, width, rows).data, to.subarray(start, start + rows * width * 4));
    await nextTurn();
  }
}

/** The pixels that weren't on this computer when they were last looked for, by id. */
export const useMissingLayerPixels = create<ReadonlySet<string>>(() => new Set<string>());

function noteMissing(id: string, missing: boolean): void {
  const held = useMissingLayerPixels.getState();
  if (held.has(id) === missing) return;
  const next = new Set(held);
  if (missing) next.add(id);
  else next.delete(id);
  useMissingLayerPixels.setState(next, true);
}

let version = 0;

async function provide(
  variant: string,
  signal: AbortSignal,
  bag: Readonly<Record<string, unknown>>,
  forExport: boolean,
): Promise<StageTextureData | null> {
  const wanted = layersVariant(variant);
  if (!wanted) return null;
  const { owner, pixels } = wanted;
  const { width, height } = packedLayersSize(pixels, forExport ? EXPORT_LAYERS : { edge: SHARED_LAYERS_EDGE, bytes: SHARED_LAYERS_BYTES });
  const bytes = width * height * 4;
  const data = new Uint8Array(bytes * pixels.length);
  // One at a time: each decoded picture takes as much as its place here.
  for (const [i, { id }] of pixels.entries()) {
    if (signal.aborted) return null;
    const image = await readPixels(owner, id);
    noteMissing(id, !image);
    if (!image) {
      // A view draws the others; a file mustn't be written without one that shows.
      const layer = layersIn(bag).find((l) => l.pixels.id === id && l.visible && l.opacity > 0);
      if (forExport && layer) throw new MessageError("develop.layers.pixelsMissing", { name: layer.name });
      continue;
    }
    try {
      await packLayer(image, width, height, data.subarray(i * bytes, (i + 1) * bytes));
    } finally {
      image.close();
    }
  }
  const packed: LayersTextureData = { data, width, height, layers: pixels.length, format: "rgba8", version: ++version };
  return packed;
}

/** The shared variants made for each layers texture. */
const made = new Map<string, Set<string>>();
let lettingGo: ReturnType<typeof setTimeout> | null = null;

/** Let go of every variant no frame draws with, once the live view has been told
 *  what it draws now, bar the one it last showed of the photo open: hiding its
 *  layers and showing them again must not read them anew. Each takes up to 128 MB
 *  on the graphics card for the view and again for thumbnails, and is read again
 *  in a fraction of a second. */
function letGoOfUnused(): void {
  lettingGo ??= setTimeout(() => {
    lettingGo = null;
    for (const [key, names] of made) {
      for (const name of names) {
        if (stageVariantInUse(key, name) || shown.get(key)?.name === name) continue;
        names.delete(name);
        dropStageTextureVariants(key, name);
      }
    }
  }, 0);
}

// The layers the live view last drew for each photo, by texture: its bag entries.
interface Shown {
  owner: string;
  name: string;
  entries: Record<string, unknown>;
}
const shown = new Map<string, Shown>();
const pending = new Set<string>();
const failed = new Set<string>();
let revision = 0;

/** Bumped when the layers the live view waited for are held, or can't be had. */
export const pixelLayersRevision = (): number => revision;

const listeners = new Set<() => void>();
/** Call `listener` on each pixelLayersRevision bump; returns the way to stop. */
export function subscribePixelLayers(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function changed(): void {
  revision++;
  for (const listener of listeners) listener();
}

// The variant the live view's first picture of a photo's layers waits for.
const FIRST_PICTURE_MS = 1_000;
let awaited: { asked: string; timer: ReturnType<typeof setTimeout> } | null = null;
let tookTooLong: string | null = null;

function awaitFirst(asked: string): void {
  if (awaited?.asked === asked || tookTooLong === asked) return;
  stopAwaiting();
  tookTooLong = null;
  const giveUp = (): void => {
    tookTooLong = asked;
    stopAwaiting(asked);
    changed();
  };
  awaited = { asked, timer: setTimeout(giveUp, FIRST_PICTURE_MS) };
}

function stopAwaiting(asked = awaited?.asked): void {
  if (!awaited || awaited.asked !== asked) return;
  clearTimeout(awaited.timer);
  awaited = null;
}

/** Whether the live view should leave the picture it shows a moment longer: the
 *  layers of the photo it draws are being read, and it has none of them to draw
 *  yet. A photo opened from memory would otherwise flash without its layers. False
 *  again once they land, can't be had or take too long, each of which has the view
 *  draw again (subscribePixelLayers). */
export const awaitsFirstLayers = (): boolean => awaited !== null;

function want(key: string, name: string): void {
  const asked = `${key}#${name}`;
  if (pending.has(asked)) return;
  pending.add(asked);
  prepareStageVariant(key, name)
    .catch((e: unknown) => {
      failed.add(asked);
      console.warn(`[render] ${e instanceof Error ? e.message : String(e)}`);
    })
    .finally(() => {
      pending.delete(asked);
      stopAwaiting(asked);
      changed();
    });
}

/** The layers texture of the stage that draws them, or none. */
function layersKeys(): string[] {
  const key = layersTextureKey(useRegistry.getState().processingStages);
  return key === undefined ? [] : [key];
}

/** The live view's `bag`, drawing the layers it last had of the photo in place
 *  of those it names while their pixels are read. */
export function liveLayersBag(bag: Record<string, unknown>): Record<string, unknown> {
  let out = bag;
  let first: string | null = null;
  letGoOfUnused();
  for (const key of layersKeys()) {
    const name = bag[key];
    if (layersIn(bag).length === 0) shown.delete(key);
    const owner = typeof name === "string" ? layersVariant(name)?.owner : undefined;
    if (typeof name !== "string" || owner === undefined || stageTextureProviderOwner(key) === undefined) continue;
    if (holdsStageVariant(key, name)) {
      const keys = [key, ...Object.values(layersUniformKeys(key))];
      shown.set(key, { owner, name, entries: Object.fromEntries(keys.map((k) => [k, bag[k]])) });
      continue;
    }
    if (failed.has(`${key}#${name}`)) continue;
    want(key, name);
    const last = shown.get(key);
    if (last?.owner === owner && holdsStageVariant(key, last.name)) out = { ...out, ...last.entries };
    else first = `${key}#${name}`;
  }
  if (first) awaitFirst(first);
  else stopAwaiting();
  return out;
}

/** Core provides the layers texture of the stage that draws the layers, in the name
 *  of its extension. */
function syncProviders(): void {
  const stages = useRegistry.getState().processingStages;
  const now = new Set(layersKeys());
  let moved = false;
  for (const key of [...made.keys()]) {
    if (now.has(key)) continue;
    made.delete(key);
    shown.delete(key);
    setStageTextureProvider(key, "", null);
    moved = true;
  }
  for (const key of now) {
    const owner = drawingStageOf(stages)?.extensionId ?? "";
    if (made.has(key) && stageTextureProviderOwner(key) === owner) continue;
    made.set(key, new Set());
    shown.delete(key);
    moved = true;
    setStageTextureProvider(
      key,
      owner,
      async (variant, signal, bag, use) => {
        const packed = await provide(variant, signal, bag, use.export);
        if (packed && !use.export) {
          made.get(key)?.add(variant);
          letGoOfUnused();
        }
        return packed;
      },
      { exportCopies: true },
    );
  }
  if (moved) changed();
}

let started = false;

/** Follow the stages that draw layers from now on. */
export function startPixelLayers(): void {
  if (started) return;
  started = true;
  useRegistry.subscribe((s, prev) => {
    if (s.processingStages !== prev.processingStages) syncProviders();
  });
  syncProviders();
}

/** `bag` without the pixels of the photo's layers, for a frame read ahead of
 *  them, which needn't wait for them. */
export function withoutLayerPixels(bag: Record<string, unknown>): Record<string, unknown> {
  const out = { ...bag };
  for (const key of layersKeys()) out[key] = undefined;
  return out;
}


