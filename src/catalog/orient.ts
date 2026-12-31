// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Bake 90°-step rotation into pixels with an OffscreenCanvas, so the GL renderer
// and the thumbnail grid stay orientation-agnostic. EXIF orientation is read at
// import and applied here; manual rotate buttons add further 90° steps.

export function normalizeRotation(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  return (((Math.round(deg / 90) * 90) % 360) + 360) % 360;
}

// EXIF Orientation tag -> clockwise rotation in degrees. The mirrored
// orientations (2/4/5/7) are uncommon; we approximate them to no rotation.
export function orientationToRotation(orientation: number | undefined): number {
  switch (orientation) {
    case 3:
      return 180;
    case 6:
      return 90;
    case 8:
      return 270;
    default:
      return 0;
  }
}

// The manual 90° turns a photo's canonical `rotation` (EXIF + manual) holds on
// top of its EXIF orientation.
export function manualRotation(rotation: number, orientation: number | undefined): number {
  return normalizeRotation(rotation - orientationToRotation(orientation));
}

// What a decode's pixels still need turned to reach `rotation`: only the manual
// portion when the decoder already applied the EXIF orientation, else all of it.
export function bakeRotation(
  rotation: number,
  orientation: number | undefined,
  oriented: boolean,
): number {
  return oriented ? manualRotation(rotation, orientation) : rotation;
}

// A photo's canonical rotation (its EXIF orientation until a manual turn is
// stored), the manual portion of it, and what a decode with the given
// orientedness still needs baked.
export function bakeFor(
  photo: { rotation?: number; exif: { orientation?: number } },
  oriented: boolean,
): { rotation: number; manual: number; bake: number } {
  const { orientation } = photo.exif;
  const rotation = photo.rotation ?? orientationToRotation(orientation);
  return {
    rotation,
    manual: manualRotation(rotation, orientation),
    bake: bakeRotation(rotation, orientation, oriented),
  };
}

// How much to rotate a camera's EMBEDDED preview JPEG (decoded sensor-native,
// imageOrientation:"none") to bring it upright. Embedded previews are usually
// stored sensor-native — they carry NO orientation tag of their own, so the
// master RAW's EXIF Orientation is the only source of truth — but some cameras
// store the preview already uprighted. Disambiguate by aspect: a quarter-turn
// EXIF orientation means the upright frame is portrait, so a still-landscape
// preview is sensor-native (apply the rotation) while an already-portrait one was
// pre-uprighted (apply nothing). `rotation` is the photo's canonical rotation
// (EXIF + any manual turns); only the EXIF portion is aspect-gated, manual turns
// always apply. (180°/no-turn orientations can't be told apart by aspect, so the
// EXIF rotation is applied as-is — the same assumption the sensor-native path
// makes.)
export function previewUprightRotation(
  previewW: number,
  previewH: number,
  rotation: number,
  orientation: number | undefined,
): number {
  const exifRot = orientationToRotation(orientation);
  const manual = manualRotation(rotation, orientation);
  const quarter = exifRot === 90 || exifRot === 270;
  const alreadyUpright = quarter && previewH > previewW;
  return normalizeRotation((alreadyUpright ? 0 : exifRot) + manual);
}

// Rotate a linear float RGBA buffer by a 90° step (for the high-bit-depth RAW
// path, which has no ImageBitmap to draw through a canvas).
export function rotateFloatRGBA<T extends Float32Array | Uint16Array>(
  data: T,
  w: number,
  h: number,
  deg: number,
): { data: T; width: number; height: number } {
  const d = normalizeRotation(deg);
  if (d === 0) return { data, width: w, height: h };
  const swap = d === 90 || d === 270;
  const nw = swap ? h : w;
  const nh = swap ? w : h;
  const size = nw * nh * 4;
  const out = (data instanceof Float32Array ? new Float32Array(size) : new Uint16Array(size)) as T;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let nx: number;
      let ny: number;
      if (d === 90) {
        nx = h - 1 - y;
        ny = x;
      } else if (d === 180) {
        nx = w - 1 - x;
        ny = h - 1 - y;
      } else {
        nx = y;
        ny = w - 1 - x;
      }
      const si = (y * w + x) * 4;
      const di = (ny * nw + nx) * 4;
      out[di] = data[si];
      out[di + 1] = data[si + 1];
      out[di + 2] = data[si + 2];
      out[di + 3] = data[si + 3];
    }
  }
  return { data: out, width: nw, height: nh };
}

function drawRotated(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  deg: number,
): OffscreenCanvas {
  const swap = deg === 90 || deg === 270;
  const w = swap ? srcH : srcW;
  const h = swap ? srcW : srcH;
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext("2d")!;
  ctx.translate(w / 2, h / 2);
  ctx.rotate((deg * Math.PI) / 180);
  ctx.drawImage(source, -srcW / 2, -srcH / 2, srcW, srcH);
  return canvas;
}

// Returns a new upright bitmap. When no rotation is needed, returns the input
// unchanged (the caller keeps ownership and is responsible for closing it).
export async function rotateBitmap(
  bitmap: ImageBitmap,
  deg: number,
): Promise<ImageBitmap> {
  const d = normalizeRotation(deg);
  if (d === 0) return bitmap;
  const canvas = drawRotated(bitmap, bitmap.width, bitmap.height, d);
  return createImageBitmap(canvas);
}

// Rotate an encoded image blob by a 90° step, re-encoding to JPEG.
export async function rotateBlob(blob: Blob, deg: number): Promise<Blob> {
  const d = normalizeRotation(deg);
  if (d === 0) return blob;
  const bitmap = await createImageBitmap(blob);
  const canvas = drawRotated(bitmap, bitmap.width, bitmap.height, d);
  bitmap.close();
  return canvas.convertToBlob({ type: "image/jpeg", quality: 0.85 });
}
