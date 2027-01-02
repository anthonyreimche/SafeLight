// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Thumbnails, drawn by their own renderer and canvas so a thumbnail render
// doesn't clobber the develop canvas mid-frame. One whose programs aren't built
// yet waits for them (waiting-frames.ts).

import { CURRENT_PROCESS_VERSION, type DevelopParams } from "@/catalog/types";
import type { ResolvedPipeline } from "@/extensions/pipelines";
import { withPipeline } from "@/extensions/pipelines";
import type { FloatFrame, StageSource } from "../float-frame";
import { frameCodes, narrowCodes, type FrameCodes } from "../webgl/frame-codes";
import { WebGLRenderer, type FrameMeasure } from "../webgl/renderer";
import {
  THUMB_CACHE_FRACTION,
  messageOf,
  reportQuarantine,
  reportStageBuilds,
  warmUp,
  type HandlersFor,
  type WorkerContext,
} from "./context";
import { drawOnceBuilt, waitOn } from "./waiting-frames";

const DEFAULT_THUMB_JPEG_QUALITY = 0.8;
const CONTEXT_LOST = "The thumbnail graphics context was lost.";

interface ThumbRenderRequest {
  requestId: string;
  params: DevelopParams;
  derived: Record<string, unknown>;
  asShotTemperature: number;
  quality?: number;
  lossless?: boolean;
  contributedParams?: Record<string, unknown>;
  pipeline: ResolvedPipeline;
  float?: Pick<FloatFrame, "point" | "space" | "stage">;
  stageSource?: string;
  preview?: boolean;
}

// A grid preview takes the stages the live view has awake, so the photo being
// edited is drawn by the program the live view draws it with, not by one built
// for every installed stage while the live view waits. Another photo's preview
// that needs more wakes them all at once (wakeTogether). A frame that carries
// data (a headless or float frame) gets every stage.
function wakeFor(ctx: WorkerContext, tr: WebGLRenderer, preview: boolean): void {
  if (preview) tr.wakeStages(ctx.state.renderer?.awakeStages ?? []);
  else tr.wakeAllStages();
}

const measureOf = ({ float, stageSource }: ThumbRenderRequest): FrameMeasure | undefined =>
  stageSource !== undefined
    ? { measure: "stage-source", stage: stageSource }
    : float && { measure: float.point, stage: float.stage };

// The thumbnail renderer, made when there is none. The first request drawn with
// it builds its program (firstProgram).
function thumbRendererFor(ctx: WorkerContext): WebGLRenderer {
  const { state } = ctx;
  if (state.thumbRenderer) return state.thumbRenderer;
  const canvas = new OffscreenCanvas(512, 512);
  const created = new WebGLRenderer(canvas, {
    highBitDepth: false,
    pipeline: state.latestPipeline,
    stages: state.latestStages,
    confirmedDraws: [...state.confirmedDraws],
    skipDormantStages: true,
    wakeTogether: true,
    framesStandAlone: true,
    onStageQuarantined: reportQuarantine(ctx),
    onStageBuild: reportStageBuilds(ctx),
  });
  ctx.setBag(created, state.latestParamBag);
  // Chromium evicts the least recently used context when a page holds too many, and
  // that can be this one alone. The renderer and its textures went with it.
  canvas.addEventListener("webglcontextlost", () => {
    if (state.thumbCanvas !== canvas) return;
    state.thumbRenderer?.dispose();
    state.thumbRenderer = null;
    state.thumbCanvas = null;
  });
  state.thumbCanvas = canvas;
  state.thumbRenderer = created;
  state.thumbWarm = false;
  state.thumbImageOf = null;
  if (state.cacheBudgetBytes > 0) created.setCacheBudget(state.cacheBudgetBytes * THUMB_CACHE_FRACTION);
  created.setStageTextures(state.latestStageTextures);
  return created;
}

// Builds the first program of a new thumbnail renderer: one that can't build at all
// fails the request it was made for and is not kept, instead of failing every
// frame after it.
function firstProgram(ctx: WorkerContext, target: WebGLRenderer, processVersion: number, measure?: FrameMeasure): void {
  const { state } = ctx;
  if (state.thumbWarm) return;
  try {
    warmUp(target, processVersion, measure);
    state.thumbWarm = true;
  } catch (err) {
    target.dispose();
    state.thumbRenderer = null;
    state.thumbCanvas = null;
    throw err;
  }
}

/** The thumbnail renderer for an upload. One the upload makes has no photo to go
 *  by: it builds the current version under the pipeline, stages and values the
 *  worker holds. */
export function thumbRendererForUpload(ctx: WorkerContext): WebGLRenderer {
  const made = ctx.state.thumbRenderer === null;
  ctx.state.thumbImageOf = null;
  const target = thumbRendererFor(ctx);
  if (made) {
    wakeFor(ctx, target, true);
    firstProgram(ctx, target, CURRENT_PROCESS_VERSION);
  }
  return target;
}

// Settle a thumbnail request that failed, so the caller's promise rejects (and
// its in-flight bookkeeping clears) instead of hanging on a lost requestId.
function respondThumbError(ctx: WorkerContext, requestId: string, err: unknown): void {
  ctx.respond({ type: "thumbnailError", requestId, message: messageOf(err) });
}

/** A request with the stage values it left to the worker, those of when it was
 *  asked for. */
type WholeRequest = ThumbRenderRequest & { contributedParams: Record<string, unknown> };

/** Runs `draw` with a request's params, bag and pipeline on the thumbnail
 *  renderer, then gives it back the bag and pipeline the worker holds. */
function withRequest<T>(ctx: WorkerContext, tr: WebGLRenderer, msg: WholeRequest, draw: () => T): T {
  const { state } = ctx;
  tr.setAsShotTemperature(msg.asShotTemperature);
  tr.setParams(msg.params, msg.derived);
  // Restore the global bag even if the draw throws, or a failed render leaves the
  // thumb renderer holding this photo's stage params and every later thumbnail
  // renders with the wrong photo's uniforms.
  try {
    ctx.setBag(tr, msg.contributedParams);
    wakeFor(ctx, tr, msg.preview === true);
    return withPipeline(tr, msg.pipeline, state.latestPipeline, draw);
  } finally {
    ctx.setBag(tr, state.latestParamBag);
  }
}

/** What a request drew: its floats, the canvas holding its picture, or the size
 *  of the frame that couldn't be drawn whole. */
type Drawn = { floats: FloatFrame | null } | { source: StageSource | null } | { picture: OffscreenCanvas } | { tooLarge: { width: number; height: number } };

// The request's frame, drawn on the thumbnail renderer (or read as floats).
function draw(ctx: WorkerContext, tr: WebGLRenderer, msg: ThumbRenderRequest): Drawn {
  firstProgram(ctx, tr, msg.params.processVersion, measureOf(msg));
  const { float, stageSource } = msg;
  if (stageSource !== undefined) return { source: tr.readStageSource(stageSource, Infinity) };
  if (float) {
    const { point, space, stage } = float;
    const read = tr.readFloatFrame(point, Infinity, space, stage);
    return { floats: read && { ...read, space, point, ...(stage === undefined ? {} : { stage }) } };
  }
  const { thumbCanvas } = ctx.state;
  if (!thumbCanvas) throw new Error("thumb canvas unavailable");
  if (tr.canvasHoldsFrame) {
    tr.render();
    return { picture: thumbCanvas };
  }
  const codes = frameCodes(tr, tr.signedOutputFor(msg.params));
  if (tr.contextLost) throw new Error(CONTEXT_LOST);
  return codes ? { picture: pictureOf(codes) } : { tooLarge: { width: thumbCanvas.width, height: thumbCanvas.height } };
}

function pictureOf({ data, width, height }: FrameCodes): OffscreenCanvas {
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("no 2D canvas for the frame");
  ctx.putImageData(new ImageData(narrowCodes(data), width, height), 0, 0);
  return canvas;
}

// Answers a drawn request with its floats or its encoded frame, the convertToBlob
// rejection included, so the caller's promise never hangs.
function answer(ctx: WorkerContext, msg: ThumbRenderRequest, drawn: Drawn): void {
  const { requestId } = msg;
  if ("tooLarge" in drawn) {
    ctx.respond({ type: "thumbnailTooLarge", requestId, ...drawn.tooLarge });
    return;
  }
  if ("source" in drawn) {
    const { source } = drawn;
    ctx.respond({ type: "thumbnailSource", requestId, source }, source ? [source.data.buffer] : undefined);
    return;
  }
  if ("floats" in drawn) {
    const frame = drawn.floats;
    ctx.respond({ type: "thumbnailFloat", requestId, frame }, frame ? [frame.data.buffer] : undefined);
    return;
  }
  // The event may not have been delivered yet; a lost context encodes a blank frame.
  if (drawn.picture.getContext("webgl2")?.isContextLost()) throw new Error(CONTEXT_LOST);
  const encoding: ImageEncodeOptions = msg.lossless
    ? { type: "image/png" }
    : { type: "image/jpeg", quality: msg.quality ?? DEFAULT_THUMB_JPEG_QUALITY };
  drawn.picture.convertToBlob(encoding).then(
    (blob) => ctx.respond({ type: "thumbnail", requestId, blob }),
    (err) => respondThumbError(ctx, requestId, err),
  );
}

// Draws a request and answers it, once its programs are built. `bind` gives the
// renderer the photo, or names the source it doesn't hold.
function drawThumbnail(
  ctx: WorkerContext,
  asked: ThumbRenderRequest,
  bind: (tr: WebGLRenderer) => string | null,
): void {
  const { state } = ctx;
  const msg: WholeRequest = { ...asked, contributedParams: asked.contributedParams ?? state.latestParamBag };
  const { requestId } = msg;
  let waitedOn: WebGLRenderer | null = null;
  drawOnceBuilt(ctx, {
    attempt() {
      try {
        if (waitedOn && waitedOn !== state.thumbRenderer) throw new Error(CONTEXT_LOST);
        // A grid preview is drawn by the live view's program: built once, for it.
        if (msg.preview && state.programWait !== null) return null;
        const tr = thumbRendererFor(ctx);
        // Ahead of the params, whose painted coverage is baked at the photo's size.
        const missing = bind(tr);
        const drawn = withRequest(ctx, tr, msg, () => {
          if (tr.frameBuilding(measureOf(msg))) return "building";
          return missing === null ? draw(ctx, tr, msg) : null;
        });
        if (drawn === "building") {
          waitedOn = tr;
          return waitOn(tr);
        }
        if (drawn) answer(ctx, msg, drawn);
        else if (missing !== null) ctx.respond({ type: "thumbnailMiss", requestId, key: missing });
      } catch (err) {
        respondThumbError(ctx, requestId, err);
      }
      return "answered";
    },
  });
}

export function thumbnailHandlers(ctx: WorkerContext): HandlersFor<"renderThumbnail" | "renderThumbnailFromSource"> {
  const { state } = ctx;
  return {
    renderThumbnail(msg) {
      const { image, maxEdge, requestId } = msg;
      drawThumbnail(ctx, msg, (tr) => {
        // Uploaded again only when another photo took its place while it waited.
        if (state.thumbImageOf === requestId) return null;
        state.thumbImageOf = null;
        if (image.kind === "bitmap") {
          tr.setImage(image.bitmap, maxEdge);
        } else {
          // Cap a cached float16 source, as uploadSource("thumb") does.
          tr.setImage(image, maxEdge, false, true);
        }
        state.thumbImageOf = requestId;
        return null;
      });
    },

    renderThumbnailFromSource(msg) {
      drawThumbnail(ctx, msg, (tr) => {
        state.thumbImageOf = null;
        // msg.maxEdge is the OUTPUT cap for this thumbnail — smaller than the
        // resident source's own upload cap — so pass it as the bind override.
        return tr.bindSource(msg.key, msg.maxEdge) ? null : msg.key;
      });
    },
  };
}
