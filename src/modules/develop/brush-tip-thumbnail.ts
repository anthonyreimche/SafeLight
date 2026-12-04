// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A brush tip's thumbnail (api.develop.brushTipThumbnail): white paint whose
// alpha is the tip's, as a PNG data URL, for a CSS mask over a theme colour so
// it follows the theme. Cached by the tip's alpha bytes, which registering a
// tip over another replaces, so a cached one never goes stale.

import type { BrushTipContribution } from "@/extensions/api/contributions";

export const TIP_THUMBNAIL_EDGE = 48;

type TipAlpha = BrushTipContribution["alpha"];

function fitSize(width: number, height: number, max: number): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= max) return { width, height };
  const scale = max / longest;
  return {
    width: Math.max(1, Math.min(max, Math.round(width * scale))),
    height: Math.max(1, Math.min(max, Math.round(height * scale))),
  };
}

/** For each output cell along an axis, the source cells it overlaps and by
 *  how much, as [index, weight] pairs. */
function spans(from: number, to: number): [number, number][][] {
  const step = from / to;
  const out: [number, number][][] = [];
  for (let i = 0; i < to; i++) {
    const start = i * step;
    const end = start + step;
    const cells: [number, number][] = [];
    for (let s = Math.floor(start); s < end && s < from; s++) {
      const w = Math.min(end, s + 1) - Math.max(start, s);
      if (w > 0) cells.push([s, w]);
    }
    out.push(cells);
  }
  return out;
}

function resampleArea(a: TipAlpha, width: number, height: number): Uint8Array {
  if (width === a.width && height === a.height) return a.data;
  const xs = spans(a.width, width);
  const ys = spans(a.height, height);
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      let area = 0;
      for (const [sy, wy] of ys[y]) {
        const row = sy * a.width;
        for (const [sx, wx] of xs[x]) {
          sum += a.data[row + sx] * wx * wy;
          area += wx * wy;
        }
      }
      data[y * width + x] = Math.round(sum / area);
    }
  }
  return data;
}

/** The thumbnail's pixels: `alpha` brought down to at most `edge` px a side,
 *  each pixel the mean of the area it covers, its densest shown as full paint
 *  so a faint tip (haze, fog) still reads. */
export function tipThumbnailPixels(
  alpha: TipAlpha,
  edge: number,
): { width: number; height: number; rgba: Uint8ClampedArray } {
  const size = fitSize(alpha.width, alpha.height, edge);
  const small = resampleArea(alpha, size.width, size.height);
  let max = 0;
  for (const a of small) if (a > max) max = a;
  const rgba = new Uint8ClampedArray(small.length * 4);
  for (let i = 0; i < small.length; i++) {
    rgba[i * 4] = 255;
    rgba[i * 4 + 1] = 255;
    rgba[i * 4 + 2] = 255;
    rgba[i * 4 + 3] = max > 0 ? Math.round((small[i] * 255) / max) : 0;
  }
  return { ...size, rgba };
}

const drawn = new WeakMap<Uint8Array, Map<number, string>>();

/** `tip`'s thumbnail at most `edge` px a side, as a PNG data URL; empty for a
 *  shape with no pixels or too few values, or where the window can't draw. */
export function brushTipThumbnail(tip: BrushTipContribution, edge: number = TIP_THUMBNAIL_EDGE): string {
  const { width, height, data } = tip.alpha;
  if (!(width > 0 && height > 0) || data.length < width * height) return "";
  const side = Number.isFinite(edge) ? Math.max(1, Math.round(edge)) : TIP_THUMBNAIL_EDGE;
  const sizes = drawn.get(tip.alpha.data);
  const cached = sizes?.get(side);
  if (cached !== undefined) return cached;
  const px = tipThumbnailPixels(tip.alpha, side);
  const canvas = document.createElement("canvas");
  canvas.width = px.width;
  canvas.height = px.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  const image = ctx.createImageData(px.width, px.height);
  image.data.set(px.rgba);
  ctx.putImageData(image, 0, 0);
  const url = canvas.toDataURL("image/png");
  if (sizes) sizes.set(side, url);
  else drawn.set(tip.alpha.data, new Map([[side, url]]));
  return url;
}
