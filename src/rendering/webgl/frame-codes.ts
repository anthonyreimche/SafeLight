// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A frame drawn beside the canvas, as 16-bit codes: what a 16-bit file is made
// of, and the way out for an 8-bit frame larger than the canvas's own buffer
// (WebGLRenderer.canvasHoldsFrame), which would hold only a corner of it.

import type { Sharpen } from "./export-draw";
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

/** 16-bit codes as the 8-bit ones nearest them. */
export function narrowCodes(codes: Uint16Array): Uint8ClampedArray<ArrayBuffer> {
  const bytes = new Uint8ClampedArray(codes.length);
  for (let i = 0; i < codes.length; i++) bytes[i] = Math.round(codes[i] / 257);
  return bytes;
}
