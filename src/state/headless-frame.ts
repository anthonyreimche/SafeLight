// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Render ONE arbitrary catalogue photo through the full develop pipeline with
// caller-supplied params, off-screen, to an ImageBitmap or a frame of floats —
// without disturbing the live Develop view or its bound source.
//
// `api.develop.captureFrame` renders whatever source the live Develop renderer
// currently has bound (the active photo), so it can't measure a *different*
// photo. This binds the requested photo's source into the thumb renderer (the
// same resident-source path edited-thumbnail.ts uses), applies the photo's own
// stage `paramBag`, renders small, and hands back the frame. Extensions use it to
// build a per-photo histogram for batch Auto Tone / Auto WB across a selection.

import type { CatalogPhoto, DevelopParams } from "@/catalog/types";
import { getRenderBridge, needStageVariants, withoutMaskRasters, type RenderBridge } from "@/rendering/render-bridge";
import { FrameTooLarge } from "@/rendering/render-bridge/requests";
import type { SourceImage, ThumbRequest } from "@/rendering/render-protocol";
import { MASK_CAPTURE_MAX_EDGE, captureMaxEdge, type FloatCaptureOptions, type FloatFrame, type StageSource } from "@/rendering/float-frame";
import { frameStageBag } from "@/rendering/stage-bag";
import type { StartedBy } from "@/extensions/photo-work";
import { extensionsStarting } from "@/extensions/startup";
import { isRawFile } from "@/raw/raw-preview";
import { loadPhotoImage, photoSourceKey, type LoadImageOptions } from "@/catalog/load-image";
import { convertedTargetEdge } from "@/catalog/input-profiles";
import { useCatalogStore } from "./catalog-store";
import { showsEdit, standsForPhoto } from "./fallback-rules";
import { photoMaskInputKey } from "./mask-input-key";
import { renderBag } from "./render-look";

// Source cap mirrors edited-thumbnail.ts: small enough to stay cheap, with
// headroom above the measured frame so a tight crop still resolves.
const THUMB_SOURCE_MAX_EDGE = 1280;
// Measurement frames only feed a 256-bin histogram, so a small edge is plenty
// and keeps the per-photo convergence loop fast.
const MEASURE_MAX_EDGE = 640;
const MEASURE_JPEG_QUALITY = 0.9;

/** How big a measured frame is drawn, and its source held. A mask frame
 *  (point "mask") is drawn up to MASK_CAPTURE_MAX_EDGE from a source held that
 *  large, apart from the measurements' smaller one, and doesn't wait for the
 *  mask raster, which may be waiting for it. */
interface MeasureSize {
  render: number;
  source: number;
  mask: boolean;
}

const MEASURE: MeasureSize = { render: MEASURE_MAX_EDGE, source: THUMB_SOURCE_MAX_EDGE, mask: false };

/** The size renderPhotoFrame draws at for `maxEdge`: MEASURE for anything but
 *  a positive number, otherwise that edge (Infinity for the photo's own size)
 *  from a source held at least that large. */
function frameSize(maxEdge: number | undefined): MeasureSize {
  if (typeof maxEdge !== "number" || !(maxEdge > 0)) return MEASURE;
  const render = Math.max(1, Math.floor(maxEdge));
  return { render, source: Math.max(render, THUMB_SOURCE_MAX_EDGE), mask: false };
}

/** What the load is asked for a source held at `size`: a non-RAW photo read
 *  through its input profile no larger than that; a RAW's cached develop
 *  preview only when it reaches the edge drawn, since the cache is kept at
 *  the preview edge preference (3072 px at most) and a frame asked for larger
 *  would be drawn from it, soft. */
function loadSize(photo: CatalogPhoto, size: MeasureSize): LoadImageOptions {
  if (isRawFile({ name: photo.filename } as File)) return size.source === THUMB_SOURCE_MAX_EDGE ? {} : { minEdge: size.render };
  return Number.isFinite(size.source) ? convertedTargetEdge(photo, size.source) : {};
}

/** Which source a measured frame was drawn from: the photo's own (a decode, or
 *  the camera preview of a RAW nothing decodes), or a stand-in drawn once. */
interface Seen {
  final: boolean;
}

let reqSeq = 0;

/** How a measured frame is encoded for the trip back from the renderer: a JPEG,
 *  or a PNG when the frame carries data whose channel bytes must survive. */
function encodingFor(lossless: boolean): { quality: number } | { lossless: true } {
  return lossless ? { lossless: true } : { quality: MEASURE_JPEG_QUALITY };
}

// A frame too large to draw whole ends the search for a source: from any other
// it would be as large, or a small preview in the photo's place.
function nullUnlessTooLarge(err: unknown): null {
  if (err instanceof FrameTooLarge) throw err;
  return null;
}

/** Render `photoId` with `params` (and the photo's own extension-stage
 *  `paramBag`, drawn as the live view draws it: under the entries the built-in
 *  stages take from `params`) to an ImageBitmap, or null if the photo can't be
 *  rendered.
 *  `lossless` returns the frame from a PNG rather than a JPEG, so each channel
 *  byte the pipeline wrote reaches the bitmap exactly; it is also null where
 *  only the grid's camera preview could stand in for the photo.
 *  `maxEdge` draws the frame at that long edge instead of MEASURE_MAX_EDGE, up
 *  to the photo's own size (Infinity for all of it), from a source held that
 *  large apart from the measuring one. Null, with the reason in the console, for
 *  a frame the graphics card can't draw whole at that edge. */
export async function renderPhotoFrame(
  photoId: string,
  params: DevelopParams,
  paramBag?: Record<string, unknown>,
  options?: { lossless?: boolean; maxEdge?: number } & StartedBy,
): Promise<ImageBitmap | null> {
  const lossless = options?.lossless === true;
  const encoding = encodingFor(lossless);
  const blob = await measure(
    photoId,
    params,
    paramBag,
    !lossless,
    (bridge, request) =>
      request.key !== undefined
        ? bridge.renderThumbnailFromSource({ ...request, ...encoding })
        : bridge.renderThumbnailAsync({ ...request, ...encoding }).catch(nullUnlessTooLarge),
    frameSize(options?.maxEdge),
    undefined,
    options?.startedBy,
  ).catch((err: unknown) => {
    if (!(err instanceof FrameTooLarge)) throw err;
    console.warn(`[render] ${err.message}`);
    return null;
  });
  if (!blob) return null;
  try {
    return await createImageBitmap(blob);
  } catch {
    return null;
  }
}

/** renderPhotoFrame's frame as floats: read at `opts.point` and converted into
 *  `opts.space` (the bridge's defaults, pre-output in linear Rec.709, unless
 *  given), with `opts.paramBag` drawn as renderPhotoFrame draws its bag. Like a
 *  lossless frame it is drawn from the stored or embedded preview when the
 *  original can't be decoded, and is null where only the grid's camera preview
 *  could stand in for the photo. It is null too without float render targets. */
export async function renderPhotoFloatFrame(
  photoId: string,
  params: DevelopParams,
  opts: FloatCaptureOptions & StartedBy = {},
): Promise<FloatFrame | null> {
  const bridge = getRenderBridge();
  await bridge.ready;
  // The thumb renderer shares the worker's GPU: without float targets every rung
  // would read null, each after decoding the photo for nothing.
  if (!bridge.pipelineFloat) return null;
  const float = { point: opts.point, space: opts.space, stage: opts.stage };
  const mask = opts.point === "mask";
  const size: MeasureSize = mask
    ? {
        render: Math.min(opts.maxEdge === undefined ? MEASURE_MAX_EDGE : captureMaxEdge(opts.maxEdge), MASK_CAPTURE_MAX_EDGE),
        source: MASK_CAPTURE_MAX_EDGE,
        mask: true,
      }
    : frameSize(opts.maxEdge === undefined ? undefined : Math.min(opts.maxEdge, MASK_CAPTURE_MAX_EDGE));
  const seen: Seen = { final: true };
  const frame = await measure(
    photoId,
    params,
    opts.paramBag,
    false,
    (b, request) => b.renderThumbnailFloat({ ...request, float }),
    size,
    seen,
    opts.startedBy,
  );
  if (!frame) return null;
  const drawn = { ...frame, finalSource: seen.final };
  return mask ? { ...drawn, inputKey: photoMaskInputKey(photoId, params, opts.paramBag) ?? "" } : drawn;
}

/** The colour stage `stage` receives over photo `photoId`'s whole uncropped
 *  source, drawn with `params` and `paramBag`: 8-bit sRGB, its long edge at most
 *  `maxEdge`. From the photo's own source, never a stand-in. Null as
 *  renderPhotoFloatFrame is. */
export async function renderPhotoStageSource(
  photoId: string,
  params: DevelopParams,
  paramBag: Record<string, unknown>,
  stage: string,
  maxEdge: number,
): Promise<StageSource | null> {
  const bridge = getRenderBridge();
  await bridge.ready;
  if (!bridge.pipelineFloat) return null;
  const seen: Seen = { final: true };
  const source = await measure(
    photoId,
    params,
    paramBag,
    false,
    (b, request) => b.renderThumbnailSource({ ...request, stageSource: stage }),
    frameSize(maxEdge),
    seen,
  );
  return seen.final ? source : null;
}

/** measureFrom with the frame's whole stage bag, `paramBag` as a render
 *  outside Develop draws it (render-look.ts), once the stage texture variants
 *  made on demand that it names are held, and held across every source it
 *  tries: null without decoding anything when one can't be had. */
async function measure<T>(
  photoId: string,
  params: DevelopParams,
  paramBag: Record<string, unknown> | undefined,
  cameraPreview: boolean,
  render: (bridge: RenderBridge, request: ThumbRequest) => Promise<T | null>,
  size: MeasureSize = MEASURE,
  seen?: Seen,
  startedBy?: string,
): Promise<T | null> {
  // What it measures is often kept, as Batch Auto's values are.
  const starting = extensionsStarting(startedBy);
  if (starting && !(await starting)) return null;
  const photo = useCatalogStore.getState().photos.find((p) => p.id === photoId);
  if (!photo) return null;
  // Without a bag of its own the photo draws its params alone: a renderer's
  // own bag is another photo's.
  const whole = frameStageBag(params, await renderBag(photo, paramBag ?? {}, startedBy), photoId);
  const bag = size.mask ? withoutMaskRasters(whole) : whole;
  const needed = needStageVariants(bag, { worker: true });
  const lease = needed && (await needed);
  try {
    if (lease?.failure) {
      console.warn(`[render] ${lease.failure}`);
      return null;
    }
    return await measureFrom(photoId, params, bag, cameraPreview, render, size, seen);
  } finally {
    lease?.release();
  }
}

/** Render `photoId` with `params` small, through the thumb renderer, from the
 *  first source that has it, with `contributedParams`, the frame's whole stage
 *  bag (frameStageBag).
 *  `render` draws one request and gives null for a miss or a failure.
 *  `cameraPreview` lets the grid's camera JPEG stand in, last, for a photo with
 *  no source of its own. Null for a photo the catalogue doesn't hold, or one no
 *  source renders. */
async function measureFrom<T>(
  photoId: string,
  params: DevelopParams,
  contributedParams: Record<string, unknown>,
  cameraPreview: boolean,
  render: (bridge: RenderBridge, request: ThumbRequest) => Promise<T | null>,
  size: MeasureSize = MEASURE,
  seen?: Seen,
): Promise<T | null> {
  const photo = useCatalogStore.getState().photos.find((p) => p.id === photoId);
  if (!photo) return null;

  const bridge = getRenderBridge();
  await bridge.ready;

  const own = photoSourceKey(photo);
  const key =
    size.source === THUMB_SOURCE_MAX_EDGE ? own : `${own}@${Number.isFinite(size.source) ? size.source : "full"}`;
  const request = (source: { key: string } | { image: SourceImage }): ThumbRequest => ({
    requestId: "key" in source ? `measure-${source.key}-${++reqSeq}` : `measure-once-${++reqSeq}`,
    params,
    // Read at each render: a first decode stores the as-shot white balance it
    // learns on the photo, and a RAW whose import left it pending has none before.
    asShotTemperature: photo.exif.colorTemperature ?? 6500,
    maxEdge: size.render,
    contributedParams,
    ...source,
  });

  // 1) Render from the resident source if it's already cached in the thumb
  //    renderer (e.g. a prior measure of this photo this run).
  let frame = await render(bridge, request({ key }));

  // 2) First touch of this photo: decode, upload a capped source once, retry. A
  //    preview the load fell back on is rendered from once instead (standsForPhoto),
  //    and one that already shows an edit not at all: the photo isn't measured. The
  //    load is background work: callers measure a photo many times over (batch
  //    Auto's convergence, a sampler on a timer), and a RAW libraw gave no answer
  //    for is then passed over (null) instead of decoded again on every call.
  if (!frame) {
    const decoded = await loadPhotoImage(photo, { background: true, repeatable: true, ...loadSize(photo, size) });
    if (decoded?.kind === "bitmap" && showsEdit(decoded)) {
      decoded.bitmap.close();
      return null;
    }
    if (decoded) {
      const image =
        decoded.kind === "bitmap"
          ? { kind: "bitmap" as const, bitmap: decoded.bitmap }
          : decoded;
      if (standsForPhoto(decoded)) {
        bridge.uploadSource(
          "thumb",
          key,
          image,
          size.source,
          decoded.kind === "float" ? decoded.isFallbackPreview : false,
        );
        frame = await render(bridge, request({ key }));
      } else {
        frame = await render(bridge, request({ image }));
        if (seen) seen.final = false;
      }
    }
  }

  // 3) Last resort: the in-memory camera JPEG preview (flatter, but lets Auto
  //    still measure something rather than skipping the photo). One that already
  //    shows an edit would be measured with the edit twice. Never for a frame that
  //    carries data about the photo's own pixels (lossless, or floats): one
  //    rendered from another source is wrong, not just flat.
  if (!frame && cameraPreview && photo.thumbnailBlob && photo.previewEdit === undefined) {
    try {
      const bitmap = await createImageBitmap(photo.thumbnailBlob);
      frame = await render(bridge, request({ image: { kind: "bitmap", bitmap } }));
    } catch {
      // fall through to null
    }
  }
  return frame;
}
