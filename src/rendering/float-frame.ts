// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Frames as floats for extensions (api.develop.captureFloatFrame). The
// renderer draws a frame at a capture point as perceptual Rec.709, the display
// working values, and converts it into the space the extension asked for on
// the GPU, so neither the worker nor the main thread does work per pixel.

import type { StageSpace } from "@/extensions/types";

/** "pre-output": the signed colour every stage has finished with, as the
 *  output stage receives it. "output": what the output stage makes of it in
 *  sRGB, in [0, 1]. "scene": the scene-linear colour the display transform
 *  receives, signed, before any display tool. The core shoulder has already
 *  compressed its highlights wherever it runs: always on version 1, and on
 *  version 2 and later unless the photo's display transform sets
 *  `skipToneShoulder`; elsewhere it is unclamped. "decode": the linear colour
 *  the decode and noise-reduction stages leave, ahead of the built-in noise
 *  reduction, white balance and every later tool. "mask": the scene-linear
 *  colour the mask components compare (after white balance and the tone
 *  tools, before any mask applies), over the whole uncropped source, without
 *  the crop or the geometry stages, row 0 at source v 0: the orientation of a
 *  brush dab's y. Needs Safelight 3.2.8. "stage-input": the colour the stage
 *  `stage` names receives, right ahead of its own block and its mask copies,
 *  in the view's frame as at "scene": `lin` for a stage from decode through
 *  tone-map, `c` for a display stage. A dormant stage's input is taken where
 *  it would run. Needs Safelight 3.2.9. */
export type CapturePoint = "pre-output" | "output" | "scene" | "decode" | "mask" | "stage-input";

/** Where core itself reads a frame: a CapturePoint, or "stage-source", the input
 *  of a stage over the whole uncropped source, as "mask" draws it. */
export type ReadPoint = CapturePoint | "stage-source";

/** The colour a stage receives over the whole uncropped source ("stage-source"),
 *  as 8-bit sRGB: RGBA, its rows from the top. */
export interface StageSource {
  data: Uint8ClampedArray<ArrayBuffer>;
  width: number;
  height: number;
}

/** Every point this build captures at (api.develop.capturePoints). */
export const CAPTURE_POINTS: readonly CapturePoint[] = Object.freeze([
  "pre-output",
  "output",
  "scene",
  "decode",
  "mask",
  "stage-input",
]);

export interface FloatCaptureOptions {
  /** Default DEFAULT_CAPTURE_SPACE. */
  space?: StageSpace;
  /** Default "pre-output". */
  point?: CapturePoint;
  /** For "stage-input": the id of the stage whose input is read. */
  stage?: string;
  /** Merged over the photo's extension-stage params for this capture only. */
  paramBag?: Record<string, unknown>;
  /** For renderPhotoFloatFrame: the frame's long edge, up to
   *  MASK_CAPTURE_MAX_EDGE; read small without it. */
  maxEdge?: number;
}

/** What a live capture (api.develop.captureFloatFrame) takes: the options of
 *  any float frame, and the size it is read at. renderPhotoFloatFrame's
 *  frames are held to MASK_CAPTURE_MAX_EDGE. */
export type LiveFloatCaptureOptions = FloatCaptureOptions & {
  /** The frame's long edge in pixels, as captureMaxEdge reads it. */
  maxEdge?: number;
};

/** A frame as floats: RGBA, top-down, in `space`. Alpha is 1. */
export interface FloatFrame {
  data: Float32Array;
  width: number;
  height: number;
  space: StageSpace;
  point: CapturePoint;
  /** For a "stage-input" frame: the stage whose input it is. */
  stage?: string;
  /** For a "mask" frame: what the colour the mask components compare is made
   *  from (maskInputKey's key for the frame's params and source). Needs
   *  Safelight 3.2.8. */
  inputKey?: string;
  /** False while the frame was drawn from a stand-in for the photo (the camera
   *  preview before a RAW decodes, or while its original is out of reach), true
   *  from the photo's own decode. On a "mask" frame since Safelight 3.2.8, and
   *  on every renderPhotoFloatFrame frame since 3.3.1. */
  finalSource?: boolean;
}

/** The long edge a "mask" frame may be read at: the size masks made from it
 *  are packed at. */
export const MASK_CAPTURE_MAX_EDGE = 2048;

export const DEFAULT_CAPTURE_SPACE: StageSpace = { encoding: "linear", primaries: "rec709" };

/** The long edge a live capture is read at unless asked for another. At fit
 *  the view is the Develop render resolution, 4096 px by default, whose
 *  floats take about 180 MB to read back. */
export const DEFAULT_CAPTURE_MAX_EDGE = 1280;

/** A capture's `maxEdge` as it is read: floored and at least 1, Infinity as
 *  it is, and the default for anything but a positive number, which a
 *  plain-JS extension can pass. */
export function captureMaxEdge(maxEdge: number | undefined): number {
  return typeof maxEdge === "number" && maxEdge > 0 ? Math.max(1, Math.floor(maxEdge)) : DEFAULT_CAPTURE_MAX_EDGE;
}

/** The size a width×height frame is read at for a capture: scaled evenly so
 *  its long edge is at most `maxEdge` (validated by captureMaxEdge), never scaled
 *  up, each side rounded and at least 1 px. */
export function measureSize(width: number, height: number, maxEdge: number): { width: number; height: number } {
  const scale = Math.min(1, captureMaxEdge(maxEdge) / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

