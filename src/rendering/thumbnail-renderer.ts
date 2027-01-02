// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { CatalogPhoto, DevelopParams } from "@/catalog/types";
import type { DecodedImage } from "@/catalog/load-image";
import { loadPhotoImage } from "@/catalog/load-image";
import { isSourceFile } from "@/project/library-sources";
import { computeHistogram, type HistogramData } from "@/rendering/histogram";
import { resolvePipelineFor, setPhotoParams } from "@/extensions/pipelines";
import { useRegistry } from "@/extensions/registry";
import { getSettings } from "@/state/settings-store";
import { renderBag } from "@/state/render-look";
import { getStageTextures, needStageVariants } from "./render-bridge";
import { frameStageBag, windowFrameBag } from "./stage-bag";
import { WebGLRenderer } from "./webgl/renderer";
import { windowDerived } from "./window-derive";
import { blameLostContext, confirmedDrawsOf, noteStageBuild, withoutCrashed } from "./gpu-crash-guard";

// The histogram renderer still runs on the main thread — it's lightweight
// (256px) and uses thumbnail bitmaps that are already in memory.
interface Ctx {
  canvas: HTMLCanvasElement;
  renderer: WebGLRenderer;
  /** The call whose source and edit the renderer holds; null for another's edit
   *  without its source. Calls share the renderer, and take turns on it. */
  heldFor: object | null;
}
let histCtx: Ctx | null = null;
let histDead = false;
// The last build failure reported. The renderer rethrows a remembered failure as the
// same object, so one that every photo meets is logged once, not once per photo.
let lastBuildError: unknown = null;

// Drop a context that can no longer be used. Calls aren't serialized and a lost
// context is dropped by its listener, so another call may have replaced it by now;
// that replacement is not to be touched.
function dropHistCtx(ctx: Ctx): void {
  ctx.renderer.dispose();
  if (histCtx === ctx) histCtx = null;
}

// The histogram is over for the session: no renderer can be created, or the driver
// can't build the stock program, and neither recovers on retry. `ctx` is the context
// that failed. If another has replaced it, its failure says nothing about the
// replacement and nothing changes.
function endHistogram(ctx: Ctx | null, err: unknown): void {
  if (ctx && histCtx !== ctx) return;
  console.error("[histogram] the renderer is unavailable:", err);
  if (ctx) dropHistCtx(ctx);
  histDead = true;
}

// A lost context fails every compile, the stock program's too. That says nothing
// about the machine: its listener drops the context and the next call starts afresh.
function contextLost(ctx: Ctx): boolean {
  return ctx.canvas.getContext("webgl2")?.isContextLost() ?? false;
}

// Builds the develop program for a photo's process version, which a renderer would
// otherwise build on the first frame it draws. False when it can't be. If even the
// stock program can't, the histogram is over for the session. Otherwise only these
// stages or this transform fail: this photo gets no histogram and a later one can,
// the renderer rethrowing its remembered failure so a retry is cheap.
function prepare(ctx: Ctx, processVersion: number): boolean {
  try {
    ctx.renderer.prepareProgram(processVersion);
    return true;
  } catch (err) {
    if (contextLost(ctx)) return false;
    try {
      ctx.renderer.prepareStockProgram(processVersion);
    } catch (stockErr) {
      endHistogram(ctx, stockErr);
      return false;
    }
    if (err !== lastBuildError) {
      lastBuildError = err;
      console.error(
        "[histogram] stages or display transform can't be built; no histogram until they change:",
        err,
      );
    }
    return false;
  }
}

async function getHistCtx(params: DevelopParams, bag: Record<string, unknown>): Promise<Ctx | null> {
  if (histDead) return null;
  let ctx = histCtx;
  if (!ctx) {
    try {
      const canvas = document.createElement("canvas");
      // The stages are read from the registry every frame: this renderer lives for
      // the session, across extensions turning on and off.
      const renderer = new WebGLRenderer(canvas, {
        highBitDepth: getSettings().highBitDepth,
        stages: () => withoutCrashed(useRegistry.getState().processingStages),
        pipeline: resolvePipelineFor(null),
        derive: windowDerived,
        // A program of every installed stage takes Direct3D 11 ten seconds and
        // more to build. One of the stages in use takes two, and is built again
        // only for a photo that uses one no photo before it did.
        skipDormantStages: true,
        onStageBuild: noteStageBuild,
        // A stage registered later is waited on once, as on a renderer told nothing.
        confirmedDraws: confirmedDrawsOf(Object.values(useRegistry.getState().processingStages)),
      });
      const created: Ctx = { canvas, renderer, heldFor: null };
      // A GPU reset kills the singleton's context; drop it so the next call
      // rebuilds instead of rendering into a dead renderer (histDead stays a
      // latch for what won't recover on retry: see endHistogram).
      canvas.addEventListener("webglcontextlost", () => {
        blameLostContext();
        dropHistCtx(created);
      });
      histCtx = created;
      ctx = created;
    } catch (err) {
      endHistogram(null, err);
      return null;
    }
  }
  // Building the program here, not on the first frame, fails a photo before it is
  // decoded. The photo's transform, masks and stages pick it, and the driver
  // builds it while the window goes on; prepare then finds it built, or meets
  // the failure.
  holdEdit(ctx, params, bag);
  await ctx.renderer.prepareProgramAsync(params.processVersion);
  // Another call may have set its photo meanwhile, and called for stages this
  // program lacks: prepare would build those on this thread, so histogramOf
  // waits for them instead.
  holdEdit(ctx, params, bag);
  return ctx.renderer.frameBuilding() || prepare(ctx, params.processVersion) ? ctx : null;
}

function holdEdit(ctx: Ctx, params: DevelopParams, bag: Record<string, unknown>): void {
  ctx.heldFor = null;
  ctx.renderer.setContributedParams(bag);
  setPhotoParams(ctx.renderer, params);
}

/** How often the driver is asked whether a build has ended: it never says so
 *  itself. */
const BUILD_LOOK_MS = 30;

/** Resolves once a build the renderer started ahead of a frame has ended, or
 *  its context is gone. */
async function buildEnded(ctx: Ctx): Promise<void> {
  const ended = ctx.renderer.buildsEnded;
  while (ctx.renderer.buildsEnded === ended && !contextLost(ctx)) {
    await new Promise((resolve) => setTimeout(resolve, BUILD_LOOK_MS));
    ctx.renderer.settlePrograms();
  }
}

const MAX_HIST_EDGE = 256;

// Compute the histogram of a photo rendered through the develop pipeline with the
// given params and stage bag, drawn as Develop draws them, so the Library
// histogram reflects the saved edits.
//
// Lightweight by design: the Library Info histogram fires on every photo
// selection, so it renders the already-decoded grid thumbnail (≤768px, in
// memory) through the pipeline rather than re-running loadPhotoImage — which
// would gunzip the multi-MB develop-cache blob (or do a full libraw decode) each
// time you arrow through the grid. The trade-off is thumbnail-grade precision and
// (for RAW) the camera's baked tone instead of the base curve; the full-precision
// histogram still lives in Develop. Falls back to the full decode only when the
// thumbnail isn't loaded yet.
export async function renderPhotoHistogram(
  photo: CatalogPhoto,
  params: DevelopParams,
  paramBag: Record<string, unknown> = {},
  maxEdge: number = MAX_HIST_EDGE,
  startedBy?: string,
): Promise<HistogramData | null> {
  // The stage texture variants made on demand that the frame's bag names (the
  // photo's own per-photo variants among them), held until the frame is drawn:
  // no histogram, and nothing decoded, without one.
  const needed = needStageVariants(frameStageBag(params, paramBag, photo.id));
  const lease = needed && (await needed);
  try {
    if (lease?.failure) {
      console.warn(`[histogram] ${lease.failure}`);
      return null;
    }
    return await histogramOf(photo, params, paramBag, maxEdge, startedBy);
  } finally {
    lease?.release();
  }
}

async function histogramOf(
  photo: CatalogPhoto,
  params: DevelopParams,
  paramBag: Record<string, unknown>,
  maxEdge: number,
  startedBy: string | undefined,
): Promise<HistogramData | null> {
  const ctx = await getHistCtx(params, windowFrameBag(params, paramBag, photo.id));
  if (!ctx) return null;
  // The bag as a render outside Develop draws it (render-look.ts).
  const bag = await renderBag(photo, paramBag, startedBy);

  let image: DecodedImage | null = null;
  if (photo.thumbnailBlob) {
    try {
      // Grid thumbnails are baked upright, so no extra orientation needed.
      const bitmap = await createImageBitmap(photo.thumbnailBlob);
      image = { kind: "bitmap", bitmap };
    } catch {
      image = null;
    }
  }
  // A library source's original comes over the network: a selection never fetches it.
  if (!image) image = await loadPhotoImage(photo, isSourceFile(photo.fileHandle) ? { background: true } : undefined);
  if (!image) return null;

  try {
    const asShotTemp = photo.exif.colorTemperature ?? 6500;
    const isFallback = image.kind === "float" ? (image.isFallbackPreview ?? false) : false;
    const call = {};
    const source = image.kind === "bitmap" ? image.bitmap : image;
    for (;;) {
      if (ctx.heldFor !== call) {
        ctx.renderer.setAsShotTemperature(asShotTemp);
        // A cached RAW (float16) is capped to the histogram edge like a thumbnail:
        // this renderer runs on the main thread, and a 256 px render needs no more.
        ctx.renderer.setImage(source, maxEdge, isFallback, true);
      }
      // Whole and by reference, as an export's renderer takes them: stages that
      // sample a texture draw black without it.
      ctx.renderer.setStageTextures(getStageTextures());
      holdEdit(ctx, params, windowFrameBag(params, bag, photo.id));
      ctx.heldFor = call;
      // The photo's computed values, or another photo met meanwhile, can call for
      // stages the program was built without, and its passes' programs come last.
      // Drawn now, the frame would hold the window until they were built.
      if (!ctx.renderer.frameBuilding()) break;
      await buildEnded(ctx);
    }
    // The program for this photo's display transform and version, unless an earlier
    // photo built it. Left to render(), a build failure would throw out of this async
    // function; any other failure of the frame still does, and leaves the histogram
    // for the next photo.
    if (!prepare(ctx, params.processVersion)) return null;
    ctx.renderer.render();
    return computeHistogram(ctx.canvas);
  } finally {
    if (image.kind === "bitmap") image.bitmap.close();
  }
}
