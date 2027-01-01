// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// api.layers: pictures laid over a photo's development, without changing the
// original. Core keeps them and their pixels; the extension whose stage has a
// "layers" texture (TextureRequirement) draws them; any extension may make them.

import type { LayerPixels, PixelLayer } from "@/catalog/pixel-layers";

export type { LayerPixels, PixelLayer };

/** What a layer's pixels may be given as. They are read as sRGB and kept as
 *  8-bit PNG files, made smaller when there are more than 16.7 million of them or
 *  an edge is longer than 8192. */
export type LayerPicture = ImageData | ImageBitmap | Blob;

/** A photo as it reaches its layers: what to make a layer from. */
export interface LayerInput {
  photoId: string;
  /** The whole photo, before its crop, straighten, Transform and lens correction,
   *  as 8-bit sRGB with every pixel opaque, rows from the top. */
  image: ImageData;
  /** Names the edit it was made from: what the layer's `madeFrom` holds. */
  key: string;
  /** The photo's rotation in degrees as it was read. */
  turn: number;
}

/** What a layer may be given when it is made and changed to afterwards. */
export interface LayerSettings {
  /** Your extension's name when left out. */
  name?: string;
  visible?: boolean;
  /** 0 to 1. */
  opacity?: number;
  /** A blend mode's number: its index in api.develop.blendModes. */
  blend?: number;
  /** The id of one of the photo's masks, whose coverage then limits the layer, or
   *  null for none. The layer isn't drawn while that mask is hidden or deleted. */
  mask?: string | null;
  /** What you need to make the layer again: plain JSON, yours alone. */
  recipe?: unknown;
}

/** Which photo a call is for: the one open in Develop when left out. */
export interface LayerPhoto {
  photoId?: string;
}

export interface LayerSource extends LayerPhoto {
  /** The input the picture was made from, whatever size the picture came out: it
   *  covers the whole photo. Left out, the picture is of the photo as its crop,
   *  straighten and Transform show it now, and stays over that part when they
   *  change; with a lens correction it may sit slightly off. */
  from?: LayerInput;
}

export interface LayerAddition extends LayerSettings, LayerSource {
  /** Other values of yours to set in the step that adds the layer, of those the
   *  photo holds then: switch off a panel the layer stands in for here, so its
   *  work is never done twice and one undo brings it back. */
  also?(paramBag: Readonly<Record<string, unknown>>): Record<string, unknown>;
}

/** How your extension makes a layer again, for a person who asks for one that
 *  was made before the photo's latest edits (api.layers.remake). */
export interface LayerMaker {
  /** Why this layer of yours can't be made again now, in the person's language
   *  (a recipe you can't read, a program that is gone), or null when it can.
   *  Left out, every layer of yours can. Register the maker again when the
   *  answer changes. */
  blocked?(layer: PixelLayer): string | null;
  /** The layer's picture again, by its `recipe`, from the whole photo as it is
   *  now, at the size the layer has. Core lays it over the photo and keeps the
   *  layer's settings. Reject to leave the layer as it is, and stop when `signal`
   *  aborts. */
  make(input: LayerInput, layer: PixelLayer, signal: AbortSignal): Promise<LayerPicture>;
}

/** A layer of the open photo made before what is under it was last changed. */
export interface OutdatedLayer {
  id: string;
  /** Its maker is making it again. */
  updating: boolean;
  /** Why it can't be made again, for a tooltip, or null when it can. */
  blocked: string | null;
}

/** Every change is one history step in your extension's name, on a photo that
 *  isn't open in Develop too, and virtual copies share the pixels. Layers stay
 *  with their photo: Copy Settings, Paste and presets leave them out. Needs
 *  Safelight 3.4.0; on older builds api.layers is undefined. */
export interface LayersAPI {
  /** The most layers a photo may have. */
  readonly max: number;
  /** A photo's layers, bottom to top. */
  list(photoId?: string): Promise<readonly PixelLayer[]>;
  /** React hook: the open photo's layers as Develop draws them, bottom to top. */
  useLayers(): readonly PixelLayer[];
  /** React hook: the ids of the open photo's layers whose pixels aren't on this
   *  computer. An edit that came in a sidecar names its layers without them. */
  useMissing(): readonly string[];
  /** The photo as it reaches its layers, whole, at most `maxEdge` px on its long
   *  edge, 8192 px and 16.7 million pixels. Without `maxEdge` it is as large as Develop
   *  holds the open photo, at most 4096 px: the first of a session takes a few
   *  seconds, the next ones come at once. A larger one, or one of another photo,
   *  is decoded first, which takes seconds for a RAW. Null
   *  when it can't be drawn; rejects while no extension that draws layers is on
   *  (drawnBy). */
  input(options?: LayerPhoto & { maxEdge?: number }): Promise<LayerInput | null>;
  /** Lay `picture` over the photo as its top layer. Resolves with the layer's id,
   *  and rejects when the photo has `max` already or the pixels can't be stored. */
  add(picture: LayerPicture, options?: LayerAddition): Promise<string>;
  /** Give a layer, whoever made it, other pixels. Its name, blend mode, opacity,
   *  mask and place in the order stay. It is your extension's from then on
   *  (`by`): without a `recipe`, one of another extension's goes. */
  replace(id: string, picture: LayerPicture, options?: LayerSource & { recipe?: unknown }): Promise<void>;
  /** Say how your extension makes a layer of its own again. One maker per
   *  extension: registering another takes its place. */
  registerMaker(maker: LayerMaker): void;
  /** React hook: the open photo's layers made before what is under them was last
   *  changed: a setting, a mask's adjustment or an effect ahead of the layers, not
   *  the crop or what is laid over them. */
  useOutdated(): readonly OutdatedLayer[];
  /** Have a layer, whoever's it is, made again by its maker from the photo as it is
   *  now, as one step in the maker's name that keeps its settings. Rejects when it
   *  can't be made (OutdatedLayer.blocked) or `signal` aborts. */
  remake(id: string, options?: LayerPhoto & { signal?: AbortSignal }): Promise<void>;
  /** Change a layer's settings. With `live` the change is drawn without a history
   *  step, as a slider does while it is dragged: call once more without it at the
   *  end. `live` does nothing for a photo that isn't open. */
  update(id: string, settings: LayerSettings, options?: LayerPhoto & { live?: boolean }): Promise<void>;
  /** Move a layer to place `index`: 0 is the bottom. */
  move(id: string, index: number, options?: LayerPhoto): Promise<void>;
  /** Take a layer off the photo. Nothing is developed again, and undo brings it
   *  back with its pixels. */
  remove(id: string, options?: LayerPhoto): Promise<void>;
  /** A layer's own picture, without its opacity and blend mode, or null when its
   *  pixels aren't on this computer. Close it when done. */
  picture(id: string, options?: LayerPhoto): Promise<ImageBitmap | null>;
  /** The extension that draws the photos' layers, the first to start of those that
   *  can, or null when none is on: layers are kept then, but don't show in the view
   *  or in exports. */
  drawnBy(): { id: string; name: string } | null;
}
