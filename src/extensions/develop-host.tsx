// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Generic Develop-canvas integration points exposed to extensions via
// `api.develop`. Core stays blind to what extensions do with them: it only
// provides where the displayed image sits (so an overlay can align to it), a
// signal that the view geometry changed (so an overlay can refresh), and a way
// to render a "before"/override frame off-screen. The Image Comparison
// extension builds before/after modes entirely on top of these.

import { createContext, useContext } from "react";
import type { DevelopParams } from "@/catalog/types";
import type { StartedBy } from "./photo-work";
import { getRenderBridge } from "@/rendering/render-bridge";
import { liveSourceIsFinal } from "@/rendering/render-bridge/live-status";
import {
  MASK_CAPTURE_MAX_EDGE,
  captureMaxEdge,
  type FloatCaptureOptions,
  type FloatFrame,
  type LiveFloatCaptureOptions,
} from "@/rendering/float-frame";
import type { SourceSample } from "@/rendering/source-sample";
import type { SourceRead } from "@/rendering/webgl/source-read";
import type { SourceReadOptions } from "./api/develop";
import { regionCapture, type RegionCapture, type RegionRequest } from "@/rendering/region-capture";
import { renderPhotoFloatFrame, renderPhotoFrame } from "@/state/headless-frame";
import { liveMaskInputKey, photoMaskInputKey } from "@/state/mask-input-key";
import { useDevelopStore } from "@/state/develop-store";

export interface OverlayRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface OverlayPoint {
  x: number;
  y: number;
}

export interface DevelopOverlayState {
  /** Where the displayed image pixels sit on screen, in Develop-canvas-local
   *  coords. In a zoomed (ROI) view this is the visible window. Use it to align
   *  a captured "before" frame. Null until the first frame lays out. */
  rect: OverlayRect | null;
  /** Where the FULL image sits in the same coords (extends past the frame when
   *  zoomed) — the frame for the mapping helpers below. Null until first layout. */
  imageRect: OverlayRect | null;
  /** Bumped whenever the view geometry changes (zoom, pan, fit, resize, photo
   *  switch). An overlay watches this to re-grab a `captureFrame` aligned to the
   *  new view. */
  nonce: number;
  /** Source-UV (0..1 of the original image) -> screen point, in Develop-canvas
   *  coords. Accounts for zoom, pan, crop, and straighten/perspective — the same
   *  mapping the built-in mask/heal overlays use, so interactive marks anchored
   *  to the image stay correct at any zoom. Null until first layout. */
  toScreen: ((u: number, v: number) => OverlayPoint) | null;
  /** Screen point (Develop-canvas coords) -> source-UV. Inverse of toScreen. */
  toImage: ((x: number, y: number) => OverlayPoint) | null;
  /** A source-UV radius (fraction of image height) -> on-screen pixels. */
  radiusToScreen: ((r: number) => number) | null;
  /** On-screen pixels -> source-UV radius (fraction of image height). */
  radiusToImage: ((px: number) => number) | null;
  /** The region of the transformed image the frame shows (x, y, width,
   *  height, 0 to 1 of the image): the crop, or crop mode's wider view. Null
   *  until first layout. Needs Safelight 3.2.0. */
  region: import("@/catalog/types").CropRect | null;
  /** The decoded image's width over its height. Needs Safelight 3.2.0. */
  imageAspect: number;
  /** The device pixels a pixel of the view's whole frame (the pixels
   *  captureRegion draws in) spans at Develop's 100 %. 1, except with Dynamic
   *  render resolution on a RAW whose decoded size is larger than the source
   *  Develop holds, where zoom is measured in the photo's own pixels: the
   *  decoded width over the source's. Needs Safelight 3.2.7. */
  zoomScale: number;
}

const DevelopOverlayContext = createContext<DevelopOverlayState>({
  rect: null,
  imageRect: null,
  nonce: 0,
  toScreen: null,
  toImage: null,
  radiusToScreen: null,
  radiusToImage: null,
  region: null,
  imageAspect: 1,
  zoomScale: 1,
});

export const DevelopOverlayProvider = DevelopOverlayContext.Provider;

/** Read the live Develop-canvas overlay geometry. Call from a component mounted
 *  into the "develop-canvas-overlay" slot. */
export function useDevelopOverlay(): DevelopOverlayState {
  return useContext(DevelopOverlayContext);
}

/** Render one frame through the live Develop pipeline with `params` (at the
 *  current photo, source and viewport) to an ImageBitmap, without disturbing
 *  the on-screen view. Returns a bitmap aligned 1:1 with the displayed canvas —
 *  draw it into an overlay to show a "before" image, with `asShown: true` so
 *  it matches the canvas under a Linux display profile. */
export function captureDevelopFrame(
  params: DevelopParams,
  options?: { asShown?: boolean; paramBag?: Record<string, unknown> },
): Promise<ImageBitmap> {
  return getRenderBridge().capture(params, options);
}

/** Render one frame through the live Develop pipeline with `params`, as
 *  captureDevelopFrame does for measuring, and hand it over as floats at a
 *  capture point, in the space asked for, at most `options.maxEdge` px on its
 *  long edge. Null without float render targets. */
export async function captureDevelopFloatFrame(
  params: DevelopParams,
  options?: LiveFloatCaptureOptions,
): Promise<FloatFrame | null> {
  if (options?.point !== "mask") return getRenderBridge().captureFloat(params, options);
  // Read before the draw: a decode landing meanwhile only makes the frame better.
  const finalSource = liveSourceIsFinal();
  const { photoId, paramBag } = useDevelopStore.getState();
  const frame = await getRenderBridge().captureFloat(params, {
    ...options,
    maxEdge: Math.min(captureMaxEdge(options.maxEdge), MASK_CAPTURE_MAX_EDGE),
  });
  if (!frame) return null;
  const inputKey = photoId ? photoMaskInputKey(photoId, params, { ...paramBag, ...options.paramBag }) : null;
  return { ...frame, inputKey: inputKey ?? "", finalSource };
}

/** The key of what the open photo's mask components compare (maskInputKey):
 *  it changes when an edit, a stage or the source changes the colour they
 *  see, and holds through masks, the crop, geometry and anything after the
 *  masks. Null with no photo open. */
export function developMaskInputKey(): Promise<string | null> {
  return Promise.resolve(liveMaskInputKey());
}

/** A patch of the live frame at the frame's own pixels, drawn as the canvas
 *  shows it, without disturbing the view: what a magnifier shows at true pixel
 *  scale whatever the zoom. Null without a frame (see WebGLRenderer.readRegion). */
export async function captureDevelopRegion(request: RegionRequest): Promise<RegionCapture | null> {
  const pixels = await getRenderBridge().captureRegion(request);
  return pixels && regionCapture(pixels);
}

/** The native-resolution centre of the live photo's decode (source-sample.ts),
 *  or null: no photo, between photos, a bitmap, the camera preview or a stored
 *  preview standing in for the photo. */
export function readDevelopSourceSample(): Promise<SourceSample | null> {
  return getRenderBridge().readSourceSample();
}

/** The most pixels a side of a source read: 256 MB of floats. */
const SOURCE_READ_MAX_EDGE = 4096;

/** A part of the source the open photo develops from, as it is stored
 *  (api.develop.readSource). */
export async function readDevelopSource(options: SourceReadOptions = {}): Promise<SourceRead | null> {
  const { rect, maxEdge } = options;
  const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
  const x0 = clamp01(rect?.x ?? 0);
  const y0 = clamp01(rect?.y ?? 0);
  const x1 = clamp01(rect ? rect.x + rect.width : 1);
  const y1 = clamp01(rect ? rect.y + rect.height : 1);
  // NaN fails the comparison too.
  if (!(x1 > x0 && y1 > y0)) return null;
  const edge = Math.min(SOURCE_READ_MAX_EDGE, captureMaxEdge(maxEdge));
  return getRenderBridge().readSource({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, edge);
}

/** Render an arbitrary catalogue photo by id through the full develop pipeline with
 *  `params` (and that photo's own extension-stage `paramBag`) to an ImageBitmap,
 *  off-screen. Unlike captureFrame this is NOT tied to the live Develop source,
 *  so it measures the requested photo even when another (or none) is open —
 *  e.g. batch Auto Tone / Auto WB over a Library selection. Null if it can't
 *  render. `options.lossless` returns the frame exactly as the pipeline wrote it
 *  (PNG, not JPEG) for a frame that carries data; `options.maxEdge` draws it at
 *  that long edge, up to the photo's full size, rather than small. */
export function renderDevelopPhotoFrame(
  photoId: string,
  params: DevelopParams,
  paramBag?: Record<string, unknown>,
  options?: { lossless?: boolean; maxEdge?: number } & StartedBy,
): Promise<ImageBitmap | null> {
  return renderPhotoFrame(photoId, params, paramBag, options);
}

/** renderDevelopPhotoFrame's frame as floats, read at a capture point and
 *  converted into the space asked for, with `options.paramBag` as its bag.
 *  Null without float render targets, or where only the grid's camera preview
 *  could stand in for the photo. */
export function renderDevelopPhotoFloatFrame(
  photoId: string,
  params: DevelopParams,
  options?: FloatCaptureOptions & StartedBy,
): Promise<FloatFrame | null> {
  return renderPhotoFloatFrame(photoId, params, options);
}
