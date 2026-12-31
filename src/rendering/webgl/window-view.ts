// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What the develop renderer decides about a native window view before any GL:
// whether a frame's prepass stages can run on a crop of the photo, how far
// they reach, the crop of the native frame a settled zoomed view asks for,
// and whether a crop already held serves the view. A settled frame then reads
// the crop's pixels wherever it holds them and runs the stages on it, as an
// export of that window does (renderer.ts windowViewNow).

import { WINDOW_ALIGN, WINDOW_LEVELS, type FrameRect, type WindowCutRequest } from "@/raw/native-frame";
import { DETAIL_THRESHOLD, GEOMETRY_MARGIN, KEEP_DENSITY, gainScale, sourceBox, sourceCorners, type Size, type ViewGeometry, type ViewWindow } from "./detail-gain";
import { passDraws } from "./pass-draws";
import type { PrepassPass, PrepassStage } from "./stage-injection";

/** A window the renderer asks for, under its request number: `rect` of the
 *  native frame held for `key`, cut at no more than `outMaxPixels` pixels. */
export type WindowRequest = WindowCutRequest;

export { WINDOW_ALIGN, WINDOW_LEVELS };

/** A cut holds at most this many pixels; a larger crop is cut at a lower density. */
export const WINDOW_MAX_PIXELS = 12_000_000;

type ReachingPass = Pick<PrepassPass, "iterations" | "drawCount" | "reach">;

/** Native pixels the draws a stage takes on a frame drawn from `bag` can move
 *  information by, on a photo `longEdge` native pixels on its long side: over
 *  its passes, each one's draws times its reach, or for a keyed reach, the
 *  bag's value for the pass's whole reach, its uniform's default where the
 *  bag leaves it out. A keyed reach in shares of the long edge is that share
 *  of `longEdge` rounded up, and a pixel for each draw. Null when a pass that
 *  draws has a keyed reach that comes to no finite number of 0 or more, or one
 *  in shares of a long edge that isn't a positive finite number. */
export function stageReach(
  stage: { readonly passes: readonly ReachingPass[] },
  bag: Readonly<Record<string, unknown>>,
  longEdge: number,
): number | null {
  let reach = 0;
  for (const pass of stage.passes) {
    const draws = passDraws(pass, bag);
    const own = pass.reach;
    if (draws === 0 || own === undefined) continue;
    if (typeof own === "number") {
      reach += draws * own;
      continue;
    }
    const total = own.qualifiedKey in bag ? bag[own.qualifiedKey] : own.fallback;
    if (typeof total !== "number" || !Number.isFinite(total) || total < 0) return null;
    if (!own.longEdge) {
      reach += total;
      continue;
    }
    if (!Number.isFinite(longEdge) || longEdge <= 0) return null;
    reach += Math.ceil(total * longEdge) + draws;
  }
  return reach;
}

interface WindowStage extends Pick<PrepassStage, "windowSafe" | "layerUniform"> {
  readonly passes: readonly ReachingPass[];
}

/** Whether a frame's prepass stages can run on a window: the program reads no
 *  result array, and every stage `atWork` is window-safe. */
export function windowRunnable(stages: readonly WindowStage[], atWork: readonly boolean[]): boolean {
  if (stages.some((s) => s.layerUniform !== undefined)) return false;
  return stages.every((s, i) => !atWork[i] || s.windowSafe === true);
}

/** How far the stages at work reach together, in native pixels, on a photo
 *  `longEdge` native pixels on its long side; null when one of them doesn't
 *  know its reach this frame (stageReach). */
export function windowReach(
  stages: readonly WindowStage[],
  atWork: readonly boolean[],
  bag: Readonly<Record<string, unknown>>,
  longEdge: number,
): number | null {
  let reach = 0;
  for (let i = 0; i < stages.length; i++) {
    if (!atWork[i]) continue;
    const own = stageReach(stages[i], bag, longEdge);
    if (own === null) return null;
    reach += own;
  }
  return reach;
}

/** A box of whole native pixels. */
export interface PixelBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const clampTo = (v: number, max: number): number => Math.min(max, Math.max(0, v));

/** The native pixels a window run over `box` covers, and the source UV rect
 *  they make: the box grown by `reach` native pixels and `margin` of source UV
 *  on every side, its edges moved out to multiples of WINDOW_ALIGN and kept
 *  inside the frame. The grid keeps a CFA's phase and a wavelet's where the
 *  whole frame has them, and the cut (native-frame.ts cutWindow) snaps to it
 *  too. Null for a box that is empty or not finite. */
export function windowCrop(
  box: FrameRect,
  reach: number,
  margin: number,
  native: Size,
): { rect: FrameRect; pixels: PixelBox } | null {
  const { width: W, height: H } = native;
  if (![box.x, box.y, box.w, box.h, reach, margin].every(Number.isFinite) || box.w <= 0 || box.h <= 0) return null;
  const down = (v: number, max: number): number => Math.floor(clampTo(Math.floor(v), max) / WINDOW_ALIGN) * WINDOW_ALIGN;
  const up = (v: number, max: number): number => Math.min(max, Math.ceil(clampTo(Math.ceil(v), max) / WINDOW_ALIGN) * WINDOW_ALIGN);
  const x0 = down((box.x - margin) * W - reach, W);
  const y0 = down((box.y - margin) * H - reach, H);
  const x1 = up((box.x + box.w + margin) * W + reach, W);
  const y1 = up((box.y + box.h + margin) * H + reach, H);
  if (x1 <= x0 || y1 <= y0) return null;
  const pixels = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  return { rect: { x: x0 / W, y: y0 / H, w: pixels.w / W, h: pixels.h / H }, pixels };
}

/** A zoomed window a native window run can serve. */
export interface WindowView {
  /** The source box the view shows. */
  box: FrameRect;
  /** The box grown by the stages' reach (and a warp's margin): what a held
   *  window must contain. */
  padded: FrameRect;
  /** The crop to ask for, aligned (windowCrop). */
  crop: FrameRect;
  pixels: PixelBox;
  /** The view's density over the held source, no more than a cut of its crop holds. */
  density: number;
}

/** Whether any corner `roi` shows reads past the photo's frame, or may once a
 *  contributed geometry stage has moved it (`warped`). The view is a quad in
 *  the source, so it lies inside the frame when its corners do. */
export function showsPastEdge(roi: ViewWindow, geometry: ViewGeometry, warped: boolean): boolean {
  const margin = warped ? GEOMETRY_MARGIN : 0;
  const inside = (v: number): boolean => v >= margin && v <= 1 - margin;
  return !sourceCorners(roi, geometry).every((p) => inside(p.x) && inside(p.y));
}

/** The window `roi`, drawn at `out` pixels, wants of a `native` frame of a
 *  `base` source, for stages reaching `reach` native pixels: null when it shows
 *  none of the source or is drawn no denser than DETAIL_THRESHOLD past the
 *  source's texels. Its density is no more than a cut of its crop reaches
 *  under windowOutMax with textures `maxEdge` long. `warped`: a contributed geometry stage may move the points
 *  the window shows, so its crop is padded by GEOMETRY_MARGIN. */
export function windowView(args: {
  roi: ViewWindow;
  out: { w: number; h: number };
  geometry: ViewGeometry;
  warped: boolean;
  base: Size;
  native: Size;
  reach: number;
  maxEdge: number;
}): WindowView | null {
  const { roi, out, geometry, warped, base, native, reach, maxEdge } = args;
  const shown = sourceBox(roi, geometry);
  if (!shown) return null;
  const density = Math.sqrt((out.w * out.h) / (shown.area * base.width * base.height));
  const nativeDensity = Math.min(native.width / base.width, native.height / base.height);
  const need = Math.min(density, nativeDensity);
  if (!(need > DETAIL_THRESHOLD)) return null;
  const margin = warped ? GEOMETRY_MARGIN : 0;
  const cut = windowCrop(shown.rect, reach, margin, native);
  if (!cut) return null;
  const { w, h } = cut.pixels;
  const reachable = Math.sqrt(windowOutMax(cut.pixels, maxEdge) / (w * h));
  const { rect } = shown;
  const left = Math.max(0, rect.x - margin - reach / native.width);
  const top = Math.max(0, rect.y - margin - reach / native.height);
  const right = Math.min(1, rect.x + rect.w + margin + reach / native.width);
  const bottom = Math.min(1, rect.y + rect.h + margin + reach / native.height);
  return {
    box: rect,
    padded: { x: left, y: top, w: right - left, h: bottom - top },
    crop: cut.rect,
    pixels: cut.pixels,
    density: Math.min(need, nativeDensity * reachable),
  };
}

/** A window source as the renderer holds it: the source epoch it was cut for,
 *  the rect it covers exactly, and its level 0's size. */
export interface HeldWindow {
  epoch: number;
  rect: FrameRect;
  width: number;
  height: number;
}

/** Whether `held` serves `view` on the source drawn under `epoch`: cut for
 *  that source, containing the view's padded box to within half a native
 *  pixel of its own (half a texel of the cut), and at KEEP_DENSITY of the
 *  view's density or more. */
export function windowServes(held: HeldWindow, view: WindowView, epoch: number, base: Size): boolean {
  if (held.epoch !== epoch) return false;
  const { rect } = held;
  const { padded } = view;
  const sx = (0.5 * rect.w) / held.width;
  const sy = (0.5 * rect.h) / held.height;
  const contains =
    rect.x <= padded.x + sx &&
    rect.y <= padded.y + sy &&
    rect.x + rect.w >= padded.x + padded.w - sx &&
    rect.y + rect.h >= padded.y + padded.h - sy;
  return contains && gainScale(held, base) >= KEEP_DENSITY * view.density;
}

/** The most pixels a cut of `pixels` may hold: all of them, but no more than
 *  WINDOW_MAX_PIXELS, nor than keep both its edges within `maxEdge`. */
export function windowOutMax(pixels: PixelBox, maxEdge: number): number {
  const fit = Math.min(1, maxEdge / pixels.w, maxEdge / pixels.h);
  return Math.min(WINDOW_MAX_PIXELS, Math.floor(pixels.w * fit * pixels.h * fit));
}

/** The levels of the held source one level of `held` stands for: log2 of its
 *  density over the source's, never below 0. */
export function windowLodShift(held: Pick<HeldWindow, "rect" | "width" | "height">, base: Size): number {
  return Math.max(0, Math.log2(gainScale(held, base)));
}

/** What names a crop asked for, for DetailAsks. */
export function windowSignature(epoch: number, crop: FrameRect): string {
  return `${epoch}|${crop.x}|${crop.y}|${crop.w}|${crop.h}`;
}
