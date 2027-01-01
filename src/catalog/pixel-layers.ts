// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Pixel layers (#444): pictures laid over a photo's development, each with its
// opacity, blend mode and place, without changing the original. The list is part
// of the photo's edit, under LAYERS_KEY in its param bag, so it undoes, goes to
// virtual copies and is kept by a Safelight that doesn't know it. The pixels are
// files named by their content (state/pixel-layers.ts), stored under the
// original's id, so its copies and history steps share them. Core holds both; an
// extension's stage draws them (TextureRequirement "layers").

import { MAX_MASKS, type Mask } from "./develop-params";
import type { CatalogPhoto } from "./photo";

/** The param bag key a photo's layers are held under. */
export const LAYERS_KEY = "core.layers";

/** The most layers a photo may have. */
export const MAX_PIXEL_LAYERS = 4;

/** The most pixels one layer's picture may have: an 8-bit one of this size fills
 *  the 64 MB one stage texture may take. */
export const MAX_LAYER_PIXELS = 4096 * 4096;

/** A layer's pixels: a file named by its content, and the picture's size. */
export interface LayerPixels {
  id: string;
  width: number;
  height: number;
}

/** One pixel layer of a photo. The list runs bottom to top. Needs the version
 *  of Safelight after 3.4.0. */
export interface PixelLayer {
  id: string;
  name: string;
  /** The extension that made it. */
  by: string;
  visible: boolean;
  /** 0 to 1. */
  opacity: number;
  /** A blend mode's number: its index in api.develop.blendModes. */
  blend: number;
  pixels: LayerPixels;
  /** Where the picture lies: the matrix, in rows, that takes a place in the whole
   *  photo (0 to 1 each way, before its crop) to one in the picture. Left out for
   *  a picture of the whole photo. */
  place?: number[];
  /** The photo's rotation in degrees when the picture was made: a photo turned
   *  since takes the layer round with it. */
  turn: number;
  /** The id of the photo's mask that limits the layer, if one does. */
  mask?: string;
  /** The edit the picture was made from (layerInputKey). */
  madeFrom?: string;
  /** What its maker needs to make it again: plain JSON, its own. */
  recipe?: unknown;
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const text = (v: unknown): v is string => typeof v === "string" && v !== "";

/** A pixel file's id: the start of its content's SHA-256. */
export const isPixelId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{32}$/.test(v);

function isLayerPixels(v: unknown): v is LayerPixels {
  if (typeof v !== "object" || v === null) return false;
  const { id, width, height } = v as Partial<Record<keyof LayerPixels, unknown>>;
  return isPixelId(id) && finite(width) && finite(height) && width > 0 && height > 0;
}

export const clampOpacity = (v: unknown): number => (finite(v) ? Math.min(1, Math.max(0, v)) : 1);
export const blendNumber = (v: unknown): number => (finite(v) && v >= 0 ? Math.floor(v) : 0);

// The bag is deserialized sidecar JSON, so each field is checked before it is used.
function layerFrom(v: unknown): PixelLayer | null {
  if (typeof v !== "object" || v === null) return null;
  const l = v as Partial<Record<keyof PixelLayer, unknown>>;
  if (!text(l.id) || !isLayerPixels(l.pixels)) return null;
  const { id, width, height } = l.pixels;
  const placed = Array.isArray(l.place) && l.place.length === 9 && l.place.every(finite);
  return {
    id: l.id,
    name: typeof l.name === "string" ? l.name : "",
    by: typeof l.by === "string" ? l.by : "",
    visible: l.visible !== false,
    opacity: clampOpacity(l.opacity),
    blend: blendNumber(l.blend),
    pixels: { id, width, height },
    ...(placed ? { place: l.place as number[] } : {}),
    turn: finite(l.turn) ? l.turn : 0,
    ...(text(l.mask) ? { mask: l.mask } : {}),
    ...(text(l.madeFrom) ? { madeFrom: l.madeFrom } : {}),
    ...(l.recipe === undefined ? {} : { recipe: l.recipe }),
  };
}

const NO_LAYERS: readonly PixelLayer[] = [];
const read = new WeakMap<object, readonly PixelLayer[]>();

/** The layers `bag` holds, bottom to top: the same list while the bag's value is
 *  the same. An entry that can't be read is left out. */
export function layersIn(bag: Readonly<Record<string, unknown>> | undefined): readonly PixelLayer[] {
  const held = bag?.[LAYERS_KEY];
  if (!Array.isArray(held) || held.length === 0) return NO_LAYERS;
  let layers = read.get(held);
  if (!layers) {
    layers = held.flatMap((v: unknown) => layerFrom(v) ?? []).slice(0, MAX_PIXEL_LAYERS);
    read.set(held, layers);
  }
  return layers;
}

/** `bag` holding `layers`: without the key for none, as a photo never given one. */
export function withLayers(bag: Readonly<Record<string, unknown>>, layers: readonly PixelLayer[]): Record<string, unknown> {
  return layers.length > 0 ? { ...bag, [LAYERS_KEY]: layers } : withoutLayers(bag);
}

/** `bag` without its layers, which are of one photo alone: Copy Settings, Paste
 *  and presets leave them out. The very `bag` when it holds none. */
export function withoutLayers(bag: Record<string, unknown>): Record<string, unknown> {
  if (!Object.hasOwn(bag, LAYERS_KEY)) return bag;
  const { [LAYERS_KEY]: _layers, ...rest } = bag;
  return rest;
}

/** Every pixel file `steps` name. */
export function pixelIdsIn(steps: readonly { paramBag?: Record<string, unknown> }[]): Set<string> {
  const ids = new Set<string>();
  for (const { paramBag } of steps) for (const l of layersIn(paramBag)) ids.add(l.pixels.id);
  return ids;
}

const FILE_REST = new RegExp(`^${LAYERS_KEY.replace(".", "\\.")}\\.([0-9a-f]{32})\\.bin$`);

/** The pixel file a data file of a photo is, by what its name holds after the
 *  photo's, or null for another extension's data. */
export const pixelIdOfFile = (rest: string): string | null => FILE_REST.exec(rest)?.[1] ?? null;

/** The id a photo's pixel files are stored under: its original's, which its
 *  virtual copies share them with. */
export const layerOwner = (photo: Pick<CatalogPhoto, "id" | "copyOf">): string => photo.copyOf ?? photo.id;

/** The slot of `masks` that `layer` is limited by (its place among the masks
 *  drawn), -1 for a layer no mask limits, or null for one whose mask is gone or
 *  isn't drawn, which hides it. */
export function layerMaskSlot(layer: Pick<PixelLayer, "mask">, masks: readonly Pick<Mask, "id">[]): number | null {
  if (layer.mask === undefined) return -1;
  const slot = masks.findIndex((m) => m.id === layer.mask);
  return slot >= 0 && slot < MAX_MASKS ? slot : null;
}
