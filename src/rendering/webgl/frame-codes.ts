// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A frame drawn beside the canvas, as 16-bit codes: what a 16-bit file is made
// of, and the way out for an 8-bit frame larger than the canvas's own buffer
// (WebGLRenderer.canvasHoldsFrame), which would hold only a corner of it.

import type { Sharpen, TakeRows } from "./export-draw";
import type { WebGLRenderer } from "./renderer";

/** 16-bit codes, RGBA, top-down. */
export interface FrameCodes {
  data: Uint16Array;
  width: number;
  height: number;
}

/** The current frame's codes. Version 3 (`signedOutput`) draws into a true 16-bit
 *  target where the device has one, sharpened there when asked; versions 1 and 2
 *  quantise their RGBA16F capture as they always have, unsharpened. `reduced`: a
 *  version 3 frame that found only an RGBA16F target. Null when the device can
 *  render neither, or read the frame back. */
export function frameCodes(
  renderer: WebGLRenderer,
  signedOutput: boolean,
  sharpen?: Sharpen,
): (FrameCodes & { reduced: boolean }) | null {
  if (signedOutput) {
    const pixels = renderer.exportPixels({ sharpen });
    if (!pixels) return null;
    const { data, width, height, target } = pixels;
    return { data, width, height, reduced: target === "float16" };
  }
  const capture = renderer.captureCodes16();
  return capture && { ...capture, reduced: false };
}

/** frameCodes' frame handed to `take` a band of rows at a time, so that nothing holds
 *  all of it: for a file made of fewer bits. Null in the same cases, bar a frame too
 *  large for one array. */
export function frameRows(
  renderer: WebGLRenderer,
  signedOutput: boolean,
  sharpen: Sharpen | undefined,
  take: TakeRows,
): { width: number; height: number } | null {
  return signedOutput ? renderer.exportRows(take, { sharpen }) : renderer.captureRows16(take);
}

/** 16-bit codes as the 8-bit ones nearest them: code / 257 rounded, in whole numbers,
 *  which takes a quarter of the time over a full-size frame. */
export function narrowCodes(codes: Uint16Array): Uint8ClampedArray<ArrayBuffer> {
  const bytes = new Uint8ClampedArray(codes.length);
  for (let i = 0; i < codes.length; i++) bytes[i] = (codes[i] * 255 + 32895) >>> 16;
  return bytes;
}
