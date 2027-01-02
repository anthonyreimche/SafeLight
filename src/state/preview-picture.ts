// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A grid preview's pixels, out of its encoded picture and back, for the
// extensions that finish it (finish-preview.ts).

import type { ThumbnailPicture } from "@/extensions/api/contributions";

/** The quality grid previews drawn from an edit are encoded at. */
export const PREVIEW_JPEG_QUALITY = 0.8;

function canvasOf(width: number, height: number): [OffscreenCanvas, OffscreenCanvasRenderingContext2D] {
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no 2D canvas for the preview");
  return [canvas, ctx];
}

export async function readPicture(blob: Blob): Promise<ThumbnailPicture> {
  const bitmap = await createImageBitmap(blob);
  const { width, height } = bitmap;
  const [, ctx] = canvasOf(width, height);
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return { data: ctx.getImageData(0, 0, width, height).data, width, height };
}

/** Whether what a finisher handed back is a picture: a plain-JS one can hand
 *  back anything. */
export function isPicture(value: unknown): value is ThumbnailPicture {
  if (typeof value !== "object" || value === null) return false;
  const { data, width, height } = value as Partial<Record<keyof ThumbnailPicture, unknown>>;
  const whole = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0;
  return data instanceof Uint8ClampedArray && whole(width) && whole(height) && data.length === width * height * 4;
}

/** `picture` as a preview, no longer than `maxEdge` on either side. */
export function encodePicture({ data, width, height }: ThumbnailPicture, maxEdge: number): Promise<Blob> {
  const [whole, ctx] = canvasOf(width, height);
  ctx.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
  const scale = maxEdge / Math.max(width, height);
  const encoding = { type: "image/jpeg", quality: PREVIEW_JPEG_QUALITY };
  if (scale >= 1) return whole.convertToBlob(encoding);
  const [fitted, fit] = canvasOf(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
  fit.imageSmoothingQuality = "high";
  fit.drawImage(whole, 0, 0, fitted.width, fitted.height);
  return fitted.convertToBlob(encoding);
}
