// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A picture past what Chromium gives a canvas (5760² pixels), each corner its own
// colour, and which corners a frame drawn from it holds. Imported only by tests.

// As wide as the tests' software renderer lets a texture be, or nearly.
export const LARGE = { width: 8000, height: 4200 };

const CORNERS = {
  topLeft: [200, 40, 40],
  topRight: [40, 200, 40],
  bottomLeft: [40, 40, 200],
  bottomRight: [200, 200, 40],
} as const;

type Corners = Record<keyof typeof CORNERS, string>;

const nameOf = (r: number, g: number, b: number): string =>
  [r > 110 && "red", g > 110 && "green", b > 110 && "blue"].filter(Boolean).join(" ") || "none";

/** What cornersOf says of the whole picture. */
export const WHOLE: Corners = { topLeft: "red", topRight: "green", bottomLeft: "blue", bottomRight: "red green" };

// Smaller than the strips such a frame loses at the top (27 px) and the right
// (51 px), so a cut picture has none of a lost corner's colour, stretched or not.
const BLOCK = 24;

/** The picture: a mid grey with a block of colour in each corner. */
export function largePicture({ width, height } = LARGE): OffscreenCanvas {
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("no 2D context");
  ctx.fillStyle = "rgb(90 90 90)";
  ctx.fillRect(0, 0, width, height);
  for (const [corner, rgb] of Object.entries(CORNERS)) {
    ctx.fillStyle = `rgb(${rgb.join(" ")})`;
    ctx.fillRect(corner.endsWith("Left") ? 0 : width - BLOCK, corner.startsWith("top") ? 0 : height - BLOCK, BLOCK, BLOCK);
  }
  return canvas;
}

/** The colour in each corner of a frame, read by `at` (x, y from its top left). */
export function cornersAt(
  { width, height }: { width: number; height: number },
  at: (x: number, y: number) => ArrayLike<number>,
): Corners {
  const read = (x: number, y: number): string => {
    const [r, g, b] = Array.from(at(x, y));
    return nameOf(r, g, b);
  };
  const inset = BLOCK / 2;
  return {
    topLeft: read(inset, inset),
    topRight: read(width - inset, inset),
    bottomLeft: read(inset, height - inset),
    bottomRight: read(width - inset, height - inset),
  };
}

/** The colour in each corner of a picture. */
export function cornersOf(picture: ImageBitmap | HTMLCanvasElement | OffscreenCanvas): Corners {
  const canvas = new OffscreenCanvas(1, 1);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("no 2D context");
  return cornersAt(picture, (x, y) => {
    ctx.drawImage(picture, x, y, 1, 1, 0, 0, 1, 1);
    return ctx.getImageData(0, 0, 1, 1).data;
  });
}
