// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { CropRect, DevelopParams } from "@/catalog/types";
import type { BrushTipContribution, ProcessingStageContribution, StageTextureData } from "@/extensions/types";
import type { ResolvedPipeline } from "@/extensions/pipelines";
import { resolvePipelineFor } from "@/extensions/pipelines";
import type { HistogramData } from "./histogram";
import type {
  DevelopedPixels, SourceImage, ThumbEncodeOptions, ThumbRequest, WorkerRequest, WorkerResponse,
} from "./render-protocol";
import type { ProbePoint } from "./webgl/renderer";
import type { MonitorTransform } from "./display-profile";
import type { ColorSpaceId, DisplaySpace } from "./color-space";
import {
  DEFAULT_CAPTURE_SPACE, captureMaxEdge, type FloatCaptureOptions, type FloatFrame, type LiveFloatCaptureOptions,
  type StageSource,
} from "./float-frame";
import type { SourceSample, StoredSample } from "./source-sample";
import type { RegionPixels, RegionRequest } from "./region-capture";
import type { DetailGain, FrameRect, WindowCut } from "@/raw/native-frame";
import type { SourceRead } from "./webgl/source-read";
import { setSourcePixels } from "./source-pixels";
import {
  RenderTransport, type AvailabilityCallback, type RendererAvailability, type WorkerAnswer,
} from "./render-bridge/transport";
import { FrameTooLarge, RenderRequests, blankBitmap } from "./render-bridge/requests";
import { RenderMailbox } from "./render-bridge/mailbox";
import { ParamSync, derivedFor } from "./render-bridge/param-sync";
import { flushStageSync, flushStageTextures, stagesForWorker, unwireBridge, wireBridge } from "./render-bridge/wiring";
import { needStageVariants, noteLiveStageBag } from "./render-bridge/stage-texture-providers";
import { startMaskRasters, withoutMaskRasters } from "./render-bridge/mask-rasters";
import { startPixelLayers, withoutLayerPixels } from "./render-bridge/pixel-layers";
import { unwireBrushTips, wireBrushTips } from "./brush-tip-registry";
import {
  forgetStageFailures,
  recordStageFailure,
  stageFailureText,
  syncCrashFailures,
} from "./render-bridge/stage-failures";
import {
  GPU_CRASH_LOG,
  blameLostContext,
  confirmedDrawsOf,
  noteStageBuild,
  settleLeftoverBuild,
  stageKey,
  subscribeCrashes,
} from "./gpu-crash-guard";
import { stageSignature } from "./webgl/stage-injection";
import { clearLiveOverflowed, noteLiveFrame, noteProgramStatus, noteRenderError, resetLiveStatus } from "./render-bridge/live-status";
import { useRegistry } from "@/extensions/registry";
import { stageKeys } from "./webgl/mask-stage-instances";
import { privilegedGpu } from "@/native/privileged";

export type { RendererAvailability } from "./render-bridge/transport";
export {
  flushStageTextures,
  getStageTextures,
  setExtensionTextureBudget,
  setStageTexture,
  stagesForWorker,
} from "./render-bridge/wiring";
export {
  STAGE_VARIANT_TIMEOUT_MS,
  dropStageTextureVariants,
  exportStageVariants,
  needStageVariants,
  noteLiveStageBag,
  prepareStageVariant,
  setStageTextureProvider,
  stageTextureProviderOwner,
  type StageTextureProvide,
  type StageVariantLease,
} from "./render-bridge/stage-texture-providers";
export {
  liveMaskRasterBag,
  maskRastersRevision,
  masksLeftOut,
  subscribeMaskRasters,
  withoutMaskRasters,
} from "./render-bridge/mask-rasters";
export {
  awaitsFirstLayers,
  liveLayersBag,
  pixelLayersRevision,
  subscribePixelLayers,
  useMissingLayerPixels,
} from "./render-bridge/pixel-layers";

export interface FrameResult {
  /** The seq of the render it answers (RenderBridge.lastRenderSeq): a frame of a seq
   *  above one read when the worker was handed a state draws that state. */
  seq: number;
  bitmap: ImageBitmap;
  width: number;
  height: number;
  /** The size the renderer holds the source this frame was drawn from at. */
  sourceWidth: number;
  sourceHeight: number;
  /** The number of that source; see RenderBridge.sourceGen. */
  sourceGen: number;
  /** The decoded frame's size before the upload cap, and whether `readSourceSample`
   *  has a sample of the source: a live float decode, or a cached preview stored with one. */
  sourceFullWidth: number;
  sourceFullHeight: number;
  sourceNative: boolean;
  /** The window of the image it was drawn for (setViewport); null, the whole image. */
  roi: { x: number; y: number; w: number; h: number } | null;
  /** The size a frame of the whole image would have, which a window is part of; 0,
   *  unknown. */
  wholeWidth: number;
  wholeHeight: number;
  /** The region of the transformed image it is of: the crop drawn, which crop mode
   *  widens to the whole image; null, unknown. */
  crop: CropRect | null;
  histogram?: HistogramData;
  /** It asked for a histogram that arrives on its own (setOnHistogram), after it. */
  histogramFollows?: boolean;
  /** The prepass stages it was drawn without, for want of a texture unit. */
  overflowedStages: readonly string[];
}

/** A detail gain the develop renderer wants cut (detailWanted): answer it with
 *  RenderBridge.setDetailGain under its `request`. */
export type DetailWant = Omit<Extract<WorkerResponse, { type: "detailWanted" }>, "type">;

/** A native window the develop renderer wants cut (windowWanted): answer it with
 *  RenderBridge.setWindowSource under its `request`. */
export type WindowWant = Omit<Extract<WorkerResponse, { type: "windowWanted" }>, "type">;

type FrameCallback = (frame: FrameResult) => void;
type HistogramCallback = (histogram: HistogramData) => void;
type HistogramErrorCallback = () => void;
type ErrorCallback = (message: string) => void;
/** The number (RenderBridge.sourceGen) of a develop source the worker couldn't take,
 *  and why. */
type SourceErrorCallback = (sourceGen: number, message: string) => void;
type SourcePixelsCallback = (src: { data: Uint8ClampedArray; width: number; height: number }) => void;

/** What moves to the worker with a source rather than being copied: its pixels,
 *  and the sample a cached preview carries (8 MB). */
function transferOf(image: SourceImage): Transferable[] {
  if (image.kind === "bitmap") return [image.bitmap];
  const transfer: Transferable[] = [image.data.buffer];
  if (image.kind === "float16" && image.sample) transfer.push(image.sample.data.buffer);
  return transfer;
}

/** Where a float frame is read and the space it is converted into: pre-output
 *  in linear Rec.709 unless asked otherwise, and at "stage-input" the stage
 *  whose input it is. */
function floatRead(
  opts: Pick<FloatCaptureOptions, "point" | "space" | "stage">,
): Pick<FloatFrame, "point" | "space" | "stage"> {
  const point = opts.point ?? "pre-output";
  const stage = point === "stage-input" && opts.stage !== undefined ? { stage: opts.stage } : {};
  return { point, space: opts.space ?? DEFAULT_CAPTURE_SPACE, ...stage };
}

export class RenderBridge {
  private readonly transport: RenderTransport;
  private readonly requests: RenderRequests;
  private readonly mailbox: RenderMailbox;
  private readonly paramSync: ParamSync;
  /** Settles once the worker's renderer is ready, or once the bridge gives up on it
   *  (availability "failed") or is disposed: it never rejects, so read `availability`
   *  or `pipelineFloat` after it. */
  readonly ready: Promise<void>;
  private onFrame: FrameCallback | null = null;
  private onHistogram: HistogramCallback | null = null;
  private onHistogramError: HistogramErrorCallback | null = null;
  private onError: ErrorCallback | null = null;
  private onRenderError: (() => void) | null = null;
  private onSourceError: SourceErrorCallback | null = null;
  private onSourcePixels: SourcePixelsCallback | null = null;
  private onDetailWant: ((want: DetailWant) => void) | null = null;
  private onWindowWant: ((want: WindowWant) => void) | null = null;
  private sourcesBound = 0;
  // The source number clearSource was called at: its pixels may still be on their way.
  private pixelsClearedGen: number | null = null;
  // Set by clearSource until the next source is handed over: the frames that arrive
  // meanwhile are the last photo's, and the live status leaves them out.
  private sourceCleared = false;
  // The ids of the stages last posted, to tell when the set loses one.
  private postedStageIds: ReadonlySet<string> = new Set();
  /** The live photo's stage bag, as the Develop view last set it. */
  private liveStageBag: Record<string, unknown> = {};
  // The stages the GPU crash guard leaves out changed: the worker is sent the set without them.
  private readonly unsubCrashes = subscribeCrashes(() => {
    syncCrashFailures(useRegistry.getState().processingStages);
    this.syncStages();
  });

  constructor() {
    this.transport = new RenderTransport({
      message: (msg) => this.handleMessage(msg),
      beforeInit: () => {
        this.paramSync.reset();
        this.mailbox.clear();
        forgetStageFailures();
        // The worker builds its first develop program while it handles init, from the
        // stages and pipeline it holds by then, so the current ones go first: on a
        // retry too, since either may have changed while the last init was failing.
        this.syncStages();
        this.syncPipeline();
      },
      ready: () => this.mailbox.armWatchdog(),
      stopped: () => this.mailbox.clear(),
      settlePending: () => this.requests.settleAll(),
      contextLost: () => this.blameCrash(),
      error: (message) => this.onError?.(message),
      unusable: (detail) => {
        void privilegedGpu()?.rendererFailed(detail).catch(() => undefined);
      },
    });
    this.ready = this.transport.ready;
    this.requests = new RenderRequests(this.transport);
    this.mailbox = new RenderMailbox(
      this.transport,
      () => this.transport.unresponsive(),
      () => this.requests.longRunning,
    );
    this.paramSync = new ParamSync(this.transport);
    // A build the last window died in stays blamed only if the graphics process crashed.
    void settleLeftoverBuild(async () => window.safelightNative?.diagnostics?.crashes?.());
  }

  /** Whether the worker's WebGL2 context has renderable float colour buffers;
   *  undefined until the worker reports ready. */
  get pipelineFloat(): boolean | undefined {
    return this.transport.pipelineFloat;
  }

  get availability(): RendererAvailability {
    return this.transport.availability;
  }

  /** Only the shared bridge serves the Develop view: others, made for a test, have no
   *  live view to report. */
  private get servesLiveView(): boolean {
    return this === singleton;
  }

  private handleMessage(msg: WorkerAnswer) {
    const requests = this.requests;
    switch (msg.type) {
      case "frame": {
        const again = this.mailbox.answered(msg.seq, msg.prepassPending);
        if (again) this.render(again.wantHistogram, again.wantExtended);
        // No view listens (Develop closed, or between one photo's view and the
        // next's): nothing will close the bitmap, which holds a decoded image.
        if (!this.onFrame) {
          msg.bitmap.close();
          break;
        }
        // A frame numbered below the source last handed over is the last photo's, still
        // in flight; a bindSource hit counts in the worker before it is answered here.
        if (this.servesLiveView && !this.sourceCleared && msg.sourceGen >= this.sourcesBound) {
          noteLiveFrame({
            overflowed: msg.overflowedStages ?? [],
            frameMs: this.mailbox.lastAnswerMs,
            building: msg.programPending,
          });
        }
        // Drawn even when the mailbox no longer waits for it (given up on, or from
        // before a re-init): it is still newer than what the view shows.
        this.onFrame({
          seq: msg.seq,
          bitmap: msg.bitmap,
          width: msg.width,
          height: msg.height,
          sourceWidth: msg.sourceWidth,
          sourceHeight: msg.sourceHeight,
          sourceGen: msg.sourceGen,
          sourceFullWidth: msg.sourceFullWidth ?? msg.sourceWidth,
          sourceFullHeight: msg.sourceFullHeight ?? msg.sourceHeight,
          sourceNative: msg.sourceNative ?? false,
          roi: msg.roi ?? null,
          wholeWidth: msg.wholeWidth ?? 0,
          wholeHeight: msg.wholeHeight ?? 0,
          crop: msg.crop ?? null,
          histogram: msg.histogram,
          histogramFollows: msg.histogramFollows,
          overflowedStages: msg.overflowedStages ?? [],
        });
        break;
      }
      case "detailWanted": {
        const { request, key, rect, outW, outH, baseW, baseH } = msg;
        this.onDetailWant?.({ request, key, rect, outW, outH, baseW, baseH });
        break;
      }
      case "windowWanted": {
        const { request, key, rect, outMaxPixels } = msg;
        this.onWindowWant?.({ request, key, rect, outMaxPixels });
        break;
      }
      case "frameSkipped":
        this.mailbox.answered(msg.seq);
        break;
      case "programStatus":
        if (this.servesLiveView) noteProgramStatus({ programStages: msg.programStages, dormant: msg.dormant });
        break;
      case "renderError":
        this.mailbox.answered(msg.seq);
        if (this.servesLiveView) noteRenderError(msg.message);
        this.onRenderError?.();
        this.onError?.(`render failed: ${msg.message}`);
        break;
      case "sourceError":
        this.onSourceError?.(msg.sourceGen, msg.message);
        this.onError?.(`source failed: ${msg.message}`);
        break;
      case "histogram":
        this.onHistogram?.(msg.histogram);
        break;
      case "histogramError":
        this.onHistogramError?.();
        this.onError?.(msg.message);
        break;
      // A thumbnail request settles once, by its requestId: with its answer, or with
      // null for a miss or a failure.
      case "thumbnail":
      case "thumbnailFloat":
      case "thumbnailSource":
      case "thumbnailTooLarge":
        requests.answer(requests.thumbs, msg.requestId, msg);
        break;
      case "thumbnailMiss":
        requests.answer(requests.thumbs, msg.requestId, null);
        break;
      case "thumbnailError":
        // Reject the pending request (null -> renderThumbnailAsync rejects) so the
        // caller stops awaiting and can retry on the next edit, then surface the
        // underlying cause for diagnosis.
        requests.answer(requests.thumbs, msg.requestId, null);
        this.onError?.(`thumbnail render failed: ${msg.message}`);
        break;
      case "sourceBound":
        if (msg.hit) {
          this.sourcesBound++;
          this.sourceCleared = false;
        }
        requests.answer(requests.sourceBound, msg.reqId, msg.hit);
        break;
      case "hasSource":
        requests.answer(requests.hasSource, msg.reqId, msg.has);
        break;
      case "captured":
        // Given up on, or never asked: nothing will close it otherwise.
        if (!requests.answer(requests.captures, msg.reqId, msg.bitmap)) msg.bitmap.close();
        break;
      case "capturedFloat":
        requests.answer(requests.floatCaptures, msg.reqId, msg.frame);
        break;
      case "capturedStageSource":
        requests.answer(requests.stageSources, msg.reqId, msg.source);
        break;
      case "sourceSample":
        requests.answer(requests.sourceSamples, msg.reqId, msg.sample);
        break;
      case "sourceRead":
        requests.answer(requests.sourceReads, msg.reqId, msg.read);
        break;
      case "probed":
        requests.answer(requests.probes, msg.reqId, msg.rgb);
        break;
      case "capturedRegion":
        requests.answer(requests.regions, msg.reqId, msg.region);
        break;
      case "developedPixels":
        requests.answer(requests.pixels, msg.reqId, msg.pixels);
        break;
      case "developedPixelsError":
        // Settle the pending read with nothing so the awaiting caller unblocks
        // instead of hanging, then surface the cause.
        requests.answer(requests.pixels, msg.reqId, null);
        this.onError?.(`reading the developed frame failed: ${msg.message}`);
        break;
      case "sourcePixels":
        // Pixels sent before the last source was handed over, or before it was cleared,
        // are another photo's.
        if (msg.sourceGen !== this.sourcesBound || msg.sourceGen === this.pixelsClearedGen) break;
        this.onSourcePixels?.({ data: msg.data, width: msg.width, height: msg.height });
        break;
      case "stageBuild":
        noteStageBuild(msg);
        break;
      case "stageQuarantined": {
        const stage = { stageId: msg.stageId, signature: msg.signature, log: msg.log };
        recordStageFailure(stage);
        this.onError?.(stageFailureText(stage, useRegistry.getState().processingStages));
        break;
      }
      case "error":
        // Not tied to a request, so per-request resolvers can't be settled from
        // here; each request path posts its own settling response on failure.
        this.onError?.(msg.message);
        break;
    }
  }

  // ------------------------------------------------------------------
  // Lifecycle
  // ------------------------------------------------------------------

  init(width: number, height: number) {
    this.transport.init(width, height);
  }

  dispose() {
    if (this.transport.disposed) return;
    this.unsubCrashes();
    this.paramSync.dispose();
    this.mailbox.clear();
    this.transport.dispose();
  }

  // ------------------------------------------------------------------
  // Callbacks
  // ------------------------------------------------------------------

  setOnFrame(cb: FrameCallback | null) { this.onFrame = cb; }
  setOnHistogram(cb: HistogramCallback | null) { this.onHistogram = cb; }
  /** Told when the histogram a frame said would follow it failed to be measured, so the
   *  view can ask for one at its next frame. */
  setOnHistogramError(cb: HistogramErrorCallback | null) { this.onHistogramError = cb; }
  setOnError(cb: ErrorCallback | null) { this.onError = cb; }
  /** Told when the worker answers a render with an error instead of a frame. */
  setOnRenderError(cb: (() => void) | null) { this.onRenderError = cb; }
  setOnSourceError(cb: SourceErrorCallback | null) { this.onSourceError = cb; }
  setOnSourcePixels(cb: SourcePixelsCallback | null) { this.onSourcePixels = cb; }
  /** Reports the current availability at once, then every change. */
  setOnAvailability(cb: AvailabilityCallback | null) {
    this.transport.setOnAvailability(cb);
  }

  // ------------------------------------------------------------------
  // Image data
  // ------------------------------------------------------------------

  /** The develop view moved to another photo: the worker draws no frame and measures
   *  no histogram until that photo's source is set or bound. */
  clearSource() {
    this.pixelsClearedGen = this.sourcesBound;
    this.sourceCleared = true;
    if (this.servesLiveView) clearLiveOverflowed();
    setSourcePixels(new Uint8ClampedArray(0), 0, 0);
    this.post({ cmd: "clearSource" });
  }

  /** The number the worker's frames carry for the develop source handed over last: it
   *  counts each setImage and each main uploadSource that binds, once it is posted, and
   *  each bindSource hit, as it is answered. So read it after awaiting bindSource, and bind
   *  nothing else while one is unanswered: the worker counts that hit first. */
  get sourceGen(): number {
    return this.sourcesBound;
  }

  setImage(
    image: SourceImage,
    maxEdge?: number,
    isFallbackPreview?: boolean,
  ) {
    const transfer = transferOf(image);
    this.post(
      { cmd: "setImage", image, maxEdge, isFallbackPreview },
      transfer,
    );
    this.sourcesBound++;
    this.sourceCleared = false;
  }

  // ------------------------------------------------------------------
  // GPU source cache
  // ------------------------------------------------------------------

  /** Bind a resident source as the develop renderer's active image. Resolves
   *  true on a cache hit, false if the caller must decode + uploadSource. */
  bindSource(key: string): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      const reqId = this.requests.nextId();
      this.requests.expect(this.requests.sourceBound, reqId, resolve, () => false);
      this.post({ cmd: "bindSource", reqId, key });
    });
  }

  uploadSource(
    target: "main" | "thumb",
    key: string,
    image: SourceImage,
    maxEdge?: number,
    isFallbackPreview?: boolean,
    // false = upload into the cache without changing the active source (prefetch).
    bind = true,
  ) {
    const transfer = transferOf(image);
    this.post(
      { cmd: "uploadSource", target, key, image, maxEdge, isFallbackPreview, bind },
      transfer,
    );
    if (bind && target === "main") {
      this.sourcesBound++;
      this.sourceCleared = false;
    }
  }

  /** Is a source already resident in the given renderer's cache? */
  hasSource(target: "main" | "thumb", key: string): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      const reqId = this.requests.nextId();
      this.requests.expect(this.requests.hasSource, reqId, resolve, () => false);
      this.post({ cmd: "hasSource", reqId, target, key });
    });
  }

  setCacheBudget(bytes: number) {
    this.post({ cmd: "setCacheBudget", bytes });
  }

  /** A resident cached source takes the decoded size and centre sample its
   *  completed RAW cache entry now holds; the worker ignores a key it doesn't
   *  hold. The sample moves to the worker. */
  setSourceSample(key: string, update: { fullWidth: number; fullHeight: number; sample: StoredSample }) {
    this.post(
      { cmd: "setSourceSample", key, fullWidth: update.fullWidth, fullHeight: update.fullHeight, sample: update.sample },
      [update.sample.data.buffer],
    );
  }

  /** The size of the open photo's native frame, held under the source key its
   *  develop source is bound by (native-frame-bridge.ts holdNativeLuma). The
   *  develop renderer keeps it only while that source is bound and asks for
   *  detail gains for zoomed windows (onDetailWanted); it drops one that doesn't
   *  fit. */
  setNativeFrame(key: string, size: { width: number; height: number }): void {
    this.post({ cmd: "setNativeFrame", key, width: size.width, height: size.height });
  }

  /** The worker lets go of the native frame and any detail cut from it. */
  clearNativeFrame(): void {
    this.post({ cmd: "clearNativeFrame" });
  }

  /** Called with each detail gain the develop renderer wants cut, until
   *  replaced; with none set, the wants are dropped. Each is answered with
   *  setDetailGain under its request number. */
  onDetailWanted(handler: ((want: DetailWant) => void) | null): void {
    this.onDetailWant = handler;
  }

  /** The answer to detail want `request`: the gain cut for it, or null for
   *  none. The worker takes only the newest want's. The gain's pixels move to the
   *  worker. */
  setDetailGain(request: number, gain: DetailGain | null): void {
    if (!gain) {
      this.post({ cmd: "setDetailGain", request, data: null, width: 0, height: 0, rect: { x: 0, y: 0, w: 0, h: 0 } });
      return;
    }
    const { data, width, height, rect } = gain;
    this.post({ cmd: "setDetailGain", request, data, width, height, rect }, [data.buffer]);
  }

  /** Called with each native window the develop renderer wants cut, until
   *  replaced; with none set, the wants are dropped. Each is answered with
   *  setWindowSource under its request number. */
  onWindowWanted(handler: ((want: WindowWant) => void) | null): void {
    this.onWindowWant = handler;
  }

  /** The answer to window want `request`: the window cut for it, or null for
   *  none. Every level's pixels move to the worker. */
  setWindowSource(request: number, cut: WindowCut | null): void {
    if (!cut) {
      this.post({ cmd: "setWindowSource", request, levels: null, width: 0, height: 0, rect: { x: 0, y: 0, w: 0, h: 0 } });
      return;
    }
    const { levels, width, height, rect } = cut;
    this.post({ cmd: "setWindowSource", request, levels, width, height, rect }, levels.map((level) => level.buffer));
  }

  setViewport(
    roi: { x: number; y: number; w: number; h: number } | null,
    outW?: number,
    outH?: number,
  ) {
    this.post({ cmd: "setViewport", roi, outW, outH });
  }

  // Render a thumbnail from a resident source. Resolves null on a cache miss so
  // the caller can decode + uploadSource("thumb", …) and retry, and rejects with
  // FrameTooLarge, as renderThumbnailAsync does, for one that can't be drawn whole.
  // `lossless` wins over `quality`.
  renderThumbnailFromSource(opts: ThumbEncodeOptions & { key: string }): Promise<Blob | null> {
    return this.withStageVariants(opts.contributedParams, () => new Promise<Blob | null>((resolve, reject) => {
      this.requests.expect(
        this.requests.thumbs,
        opts.requestId,
        (answer) => {
          if (answer?.type === "thumbnailTooLarge") reject(new FrameTooLarge(answer));
          else resolve(answer?.type === "thumbnail" ? answer.blob : null);
        },
        () => null,
      );
      flushStageSync();
      const pipeline = resolvePipelineFor(opts.params.displayTransform);
      const contributedParams = this.paramSync.thumbBag(pipeline, opts.contributedParams);
      this.post({
        cmd: "renderThumbnailFromSource",
        ...opts,
        pipeline,
        contributedParams,
        derived: derivedFor(opts.params),
      });
    }), () => null);
  }

  /** `draw` a headless frame of `bag` once the stage texture variants made on
   *  demand that it names are held and in the worker; `failed` with the reason
   *  when one can't be had. A bag that names none draws at once. */
  private withStageVariants<T>(
    bag: Record<string, unknown> | undefined,
    draw: () => Promise<T>,
    failed: (reason: string) => T | Promise<T>,
  ): Promise<T> {
    const needed = bag && needStageVariants(bag, { worker: true });
    if (!needed) return draw();
    return needed.then(async (lease) => {
      try {
        if (lease.failure) return await failed(lease.failure);
        flushStageTextures();
        return await draw();
      } finally {
        lease.release();
      }
    });
  }

  // ------------------------------------------------------------------
  // Parameters
  // ------------------------------------------------------------------

  /** The live photo's params. Posting structured-clones every brush dab, and the
   *  worker's renderer signs the masks and retouch again whenever they are not the
   *  arrays it drew last, so only the difference from the params last posted goes: the
   *  top-level fields that are new or not the same value, and the keys dropped. The
   *  first params, and the first after an init, go whole. Callers replace `params`,
   *  and each field in it, on change and never mutate one in place. */
  setParams(params: DevelopParams) {
    this.paramSync.setParams(params);
  }

  /** Generic param bag for extension-contributed processing-stage uniforms,
   *  keyed by qualified key "{stageId}.{key}". Pushed to both the develop and
   *  thumbnail renderers in the worker. Posting clones every value, brush dabs
   *  included, into objects the renderer then bakes coverage from again, and the
   *  Develop view offers a bag on every change, so only the difference from the last
   *  bag posted goes: the entries that are new or not the same value, and the keys
   *  dropped. The first bag, and the first after an init, goes whole. Callers replace
   *  the bag and the values in it on change and never mutate them. The live display
   *  transform's derived uniforms are added to it (bagForRender). `own` is the
   *  photo's own bag when view values are drawn over it: the stage texture
   *  variants it names are made meanwhile (noteLiveStageBag). */
  setContributedParams(bag: Record<string, unknown>, own?: Record<string, unknown>) {
    this.paramSync.setLiveBag(bag);
    this.liveStageBag = bag;
    noteLiveStageBag(bag, own);
  }

  /** The values the live photo's frames draw `stageId`'s uniforms with, by uniform
   *  key: the bag's, with the values the stage derives from the params over them. */
  liveStageValues(stageId: string): Record<string, unknown> {
    const held = { ...this.liveStageBag, ...this.paramSync.derived };
    const prefix = `${stageId}.`;
    const stage = useRegistry.getState().processingStages[stageId];
    const keys = stage
      ? stageKeys(stage)
      : Object.keys(held).filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length));
    const values: Record<string, unknown> = {};
    for (const key of keys) if (held[prefix + key] !== undefined) values[key] = held[prefix + key];
    return values;
  }

  /** The live bag with `patch` over it, for a measurement of the live photo. */
  private liveBagWith(patch: Record<string, unknown> | undefined): Record<string, unknown> {
    return patch ? { ...this.liveStageBag, ...patch } : this.liveStageBag;
  }

  /** Pixel data (baked LUT atlases, etc.) for processing-stage textures, keyed
   *  by qualified key "{stageId}.{key}". Structured-cloned to the worker (not
   *  transferred) so the caller keeps its buffers and can re-push on a swap. */
  setStageTextures(bag: Record<string, StageTextureData>) {
    this.post({ cmd: "setStageTextures", bag });
  }

  /** The brush tips the worker's bakes stamp with, the whole set: it replaces the
   *  one the worker holds. Structured-cloned, as the textures are. */
  setBrushTips(tips: Record<string, BrushTipContribution>) {
    this.post({ cmd: "setBrushTips", tips });
  }

  /** Start building, in the background, the program that would wake those of
   *  `stageIds` that are dormant (WebGLRenderer.prewarmStages). */
  prewarmStages(stageIds: string[]) {
    this.post({ cmd: "prewarmStages", stageIds });
  }

  /** The stage textures set and the keys cleared since the bag last posted, whole
   *  or by patches; the worker merges them into the bag it holds. */
  patchStageTextures(set: Record<string, StageTextureData>, remove: string[]) {
    this.post({ cmd: "patchStageTextures", set, remove });
  }

  /** Render one frame with `params` (at the current source + viewport) to an
   *  ImageBitmap, without touching the live display. Used to grab a "before"
   *  frame for before/after comparison overlays. The live params are restored
   *  in the worker afterwards. The frame is sRGB unless `asShown` asks for it
   *  as the screen shows it, through the display profile. `paramBag` is merged
   *  over the live stage params for this capture only. */
  capture(
    params: DevelopParams,
    opts: { asShown?: boolean; paramBag?: Record<string, unknown> } = {},
  ): Promise<ImageBitmap> {
    return this.withStageVariants(this.liveBagWith(opts.paramBag), () => new Promise<ImageBitmap>((resolve) => {
      const reqId = this.requests.nextId();
      this.requests.expect(this.requests.captures, reqId, resolve, blankBitmap);
      flushStageSync();
      const pipeline = resolvePipelineFor(params.displayTransform);
      const bagPatch = this.paramSync.capturePatch(pipeline, opts.paramBag, params.masks);
      this.post({
        cmd: "capture",
        reqId,
        params,
        derived: derivedFor(params),
        pipeline,
        asShown: opts.asShown === true,
        ...(bagPatch ? { bagPatch } : {}),
      });
    }), (reason) => {
      console.warn(`[render] ${reason}`);
      return blankBitmap();
    });
  }

  /** Render one frame with `params` as capture() does, for measuring, and read
   *  it as floats at `opts.point` (default "pre-output"), converted into
   *  `opts.space` (default linear Rec.709) on the GPU. It is read at most
   *  `opts.maxEdge` px on its long edge (default DEFAULT_CAPTURE_MAX_EDGE;
   *  Infinity for the full view). Null when the worker has no renderer, no
   *  source or no float render targets, or is disposed. */
  captureFloat(
    params: DevelopParams,
    opts: LiveFloatCaptureOptions = {},
  ): Promise<FloatFrame | null> {
    if (this.transport.disposed) return Promise.resolve(null);
    const bag = this.liveBagWith(opts.paramBag);
    return this.withStageVariants(opts.point === "mask" ? withoutMaskRasters(bag) : bag, () => new Promise<FloatFrame | null>((resolve) => {
      const reqId = this.requests.nextId();
      this.requests.expect(this.requests.floatCaptures, reqId, resolve, () => null, { long: true });
      flushStageSync();
      const pipeline = resolvePipelineFor(params.displayTransform);
      const bagPatch = this.paramSync.capturePatch(pipeline, opts.paramBag, params.masks);
      this.post({
        cmd: "captureFloat",
        reqId,
        params,
        derived: derivedFor(params),
        pipeline,
        ...floatRead(opts),
        // Not in floatRead: the thumbnails that share it are drawn small already.
        maxEdge: captureMaxEdge(opts.maxEdge),
        ...(bagPatch ? { bagPatch } : {}),
      });
    }), (reason) => {
      console.warn(`[render] ${reason}`);
      return null;
    });
  }

  /** The colour stage `stage` receives over the live photo's whole uncropped
   *  source, drawn with `params` over the live bag: 8-bit sRGB, at most `maxEdge`
   *  px on its long edge, and never more than the view's own source. The photo's
   *  layers, which come after, aren't waited for. Null as captureFloat is. */
  captureStageSource(params: DevelopParams, stage: string, maxEdge: number): Promise<StageSource | null> {
    if (this.transport.disposed) return Promise.resolve(null);
    const bag = withoutLayerPixels(this.liveStageBag);
    return this.withStageVariants(bag, () => new Promise<StageSource | null>((resolve) => {
      const reqId = this.requests.nextId();
      this.requests.expect(this.requests.stageSources, reqId, resolve, () => null, { long: true });
      flushStageSync();
      const pipeline = resolvePipelineFor(params.displayTransform);
      const bagPatch = this.paramSync.capturePatch(pipeline, undefined, params.masks);
      this.post({
        cmd: "captureStageSource",
        reqId,
        params,
        derived: derivedFor(params),
        pipeline,
        stage,
        maxEdge: captureMaxEdge(maxEdge),
        ...(bagPatch ? { bagPatch } : {}),
      });
    }), (reason) => {
      console.warn(`[render] ${reason}`);
      return null;
    });
  }

  /** The native-resolution centre of the live photo's decode (source-sample.ts),
   *  cut before the upload cap: a fresh copy each call. A cached preview stored
   *  with its sample (3.1.0 and later) answers one too. Null when the worker has
   *  no renderer or no source, between photos, when the bound source is a bitmap,
   *  the camera preview or a cache entry written before the sample was kept, or
   *  when disposed. */
  readSourceSample(): Promise<SourceSample | null> {
    if (this.transport.disposed) return Promise.resolve(null);
    return new Promise<SourceSample | null>((resolve) => {
      const reqId = this.requests.nextId();
      this.requests.expect(this.requests.sourceSamples, reqId, resolve, () => null);
      this.post({ cmd: "readSourceSample", reqId });
    });
  }

  /** The part `rect` (source UV) of the source the live frame develops from, as
   *  it is stored, at most `maxEdge` on the long edge: what the stages that
   *  redraw the source left, ahead of Heal and every edit. Null when there is
   *  nothing to read, or when disposed. */
  readSource(rect: FrameRect, maxEdge: number): Promise<SourceRead | null> {
    if (this.transport.disposed) return Promise.resolve(null);
    return new Promise<SourceRead | null>((resolve) => {
      const reqId = this.requests.nextId();
      this.requests.expect(this.requests.sourceReads, reqId, resolve, () => null);
      flushStageSync();
      this.post({ cmd: "readSource", reqId, rect, maxEdge });
    });
  }

  /** The linear colour around (u, v) of the live frame, x right and y down in
   *  [0, 1] across its buffer, averaged over 5×5 of its pixels: "output" is the
   *  colour the output stage receives, "mask" the scene-linear colour the mask
   *  components compare. Drawn from what the worker holds when the request
   *  arrives, so it follows params posted before it. Null when the worker has
   *  nothing to read it from, or is disposed. */
  probe(u: number, v: number, point: ProbePoint): Promise<[number, number, number] | null> {
    if (this.transport.disposed) return Promise.resolve(null);
    return new Promise<[number, number, number] | null>((resolve) => {
      const reqId = this.requests.nextId();
      this.requests.expect(this.requests.probes, reqId, resolve, () => null);
      flushStageSync();
      this.post({ cmd: "probe", reqId, u, v, point });
    });
  }

  /** A patch of the live frame at the frame's own pixels, as the canvas shows
   *  it (WebGLRenderer.readRegion), or null: no renderer, no source, no float
   *  render targets, a patch outside the frame, or disposed. */
  captureRegion(request: RegionRequest): Promise<RegionPixels | null> {
    if (this.transport.disposed) return Promise.resolve(null);
    return new Promise<RegionPixels | null>((resolve) => {
      const reqId = this.requests.nextId();
      this.requests.expect(this.requests.regions, reqId, resolve, () => null);
      flushStageSync();
      const { x, y, width, height } = request;
      this.post({ cmd: "captureRegion", reqId, x, y, width, height });
    });
  }

  /** The monitor's profile for the live view (Linux), or null for none. */
  setMonitorTransform(transform: MonitorTransform | null) {
    this.post({ cmd: "setMonitorTransform", transform });
  }

  /** The space the screen shows, for the live view's version 3 frames. */
  setDisplaySpace(space: DisplaySpace) {
    this.post({ cmd: "setDisplaySpace", space });
  }

  /** Soft proof the live view's version 3 frames in `space`, the export's,
   *  or stop with null. */
  setProof(space: ColorSpaceId | null) {
    this.post({ cmd: "setProof", space });
  }

  setAsShotTemperature(kelvin: number) {
    this.post({ cmd: "setAsShotTemperature", kelvin });
  }

  // ------------------------------------------------------------------
  // Rendering
  // ------------------------------------------------------------------

  /** Draw a frame of the state the worker holds. While one is in flight only the
   *  newest request waits, asking for every histogram the requests it replaced asked
   *  for, and goes once the worker answers. Messages that set state still go at once,
   *  so the worker has them before the render that waits. The stage textures set
   *  since the last frame go first too: a bag naming a variant set in the same
   *  task would otherwise draw it with no data, as black. */
  render(wantHistogram = false, wantExtended = false) {
    flushStageSync();
    flushStageTextures();
    this.mailbox.render(wantHistogram, wantExtended);
  }

  /** The seq of the last render posted to the worker. The worker handles messages in
   *  order, so every frame of a higher seq draws the state set before it was read. */
  get lastRenderSeq(): number {
    return this.mailbox.lastSeq;
  }

  /** Told true when a render asked for has had no frame for a while (a program
   *  being built, a slow software frame), and false when the worker answers. Only
   *  timed while someone listens. */
  setOnStall(cb: ((stalled: boolean) => void) | null) {
    this.mailbox.setOnStall(cb);
  }

  /** Resolves once no render has been requested for `ms`: work that would land on
   *  the worker mid-drag (a neighbour's decode) waits for the edit to go quiet. Aborting
   *  `signal` stops the wait and resolves it at once. */
  whenRenderQuiet(ms = 300, signal?: AbortSignal): Promise<void> {
    return new Promise<void>((resolve) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const check = () => {
        const wait = this.mailbox.lastRequestedAt + ms - performance.now();
        if (wait <= 0) resolve();
        else timer = setTimeout(check, wait);
      };
      signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        resolve();
      }, { once: true });
      if (signal?.aborted) resolve();
      else check();
    });
  }

  renderThumbnail(opts: ThumbEncodeOptions & {
    image: SourceImage;
    float?: Pick<FloatFrame, "point" | "space" | "stage">;
    stageSource?: string;
  }) {
    const { image } = opts;
    flushStageSync();
    const transfer = [image.kind === "bitmap" ? image.bitmap : image.data.buffer];
    const pipeline = resolvePipelineFor(opts.params.displayTransform);
    const contributedParams = this.paramSync.thumbBag(pipeline, opts.contributedParams);
    this.post(
      { cmd: "renderThumbnail", ...opts, pipeline, contributedParams, derived: derivedFor(opts.params) },
      transfer,
    );
  }

  renderThumbnailAsync(opts: ThumbEncodeOptions & { image: SourceImage }): Promise<Blob> {
    return this.withStageVariants(opts.contributedParams, () => new Promise<Blob>((resolve, reject) => {
      this.requests.expect(
        this.requests.thumbs,
        opts.requestId,
        (answer) => {
          if (answer?.type === "thumbnail") resolve(answer.blob);
          else reject(answer?.type === "thumbnailTooLarge" ? new FrameTooLarge(answer) : new Error("thumbnail render failed"));
        },
        () => null,
      );
      this.renderThumbnail(opts);
    }), (reason) => {
      // Not handed to the worker, which would have taken it.
      if (opts.image.kind === "bitmap") opts.image.bitmap.close();
      throw new Error(reason);
    });
  }

  /** A thumbnail read as floats rather than encoded (renderPhotoFloatFrame): at
   *  `float.point`, converted into `float.space` on the GPU, pre-output in
   *  linear Rec.709 unless asked otherwise. Drawn from the thumb renderer's
   *  resident source under `key`, or from `image`, which it doesn't keep. Null
   *  on a cache miss, as renderThumbnailFromSource resolves, and when the render
   *  fails, the worker has no float render targets or doesn't answer, or the
   *  bridge is disposed. */
  renderThumbnailFloat(
    opts: ThumbRequest & { float: Pick<FloatCaptureOptions, "point" | "space" | "stage"> },
  ): Promise<FloatFrame | null> {
    if (this.transport.disposed) return Promise.resolve(null);
    return this.withStageVariants(opts.contributedParams, () => new Promise<FloatFrame | null>((resolve) => {
      this.requests.expect(
        this.requests.thumbs,
        opts.requestId,
        (answer) => resolve(answer?.type === "thumbnailFloat" ? answer.frame : null),
        () => null,
      );
      const float = floatRead(opts.float);
      if (opts.key !== undefined) {
        flushStageSync();
        const pipeline = resolvePipelineFor(opts.params.displayTransform);
        const contributedParams = this.paramSync.thumbBag(pipeline, opts.contributedParams);
        this.post({
          cmd: "renderThumbnailFromSource",
          ...opts,
          float,
          pipeline,
          contributedParams,
          derived: derivedFor(opts.params),
        });
      } else {
        this.renderThumbnail({ ...opts, float });
      }
    }), (reason) => {
      if (opts.image?.kind === "bitmap") opts.image.bitmap.close();
      console.warn(`[render] ${reason}`);
      return null;
    });
  }

  /** captureStageSource for any photo, drawn from the thumb renderer's resident
   *  source under `key` or from `image` at its own size (renderThumbnailFloat). */
  renderThumbnailSource(opts: ThumbRequest & { stageSource: string }): Promise<StageSource | null> {
    if (this.transport.disposed) return Promise.resolve(null);
    return this.withStageVariants(opts.contributedParams, () => new Promise<StageSource | null>((resolve) => {
      this.requests.expect(
        this.requests.thumbs,
        opts.requestId,
        (answer) => resolve(answer?.type === "thumbnailSource" ? answer.source : null),
        () => null,
      );
      if (opts.key === undefined) {
        this.renderThumbnail(opts);
        return;
      }
      flushStageSync();
      const pipeline = resolvePipelineFor(opts.params.displayTransform);
      const contributedParams = this.paramSync.thumbBag(pipeline, opts.contributedParams);
      this.post({ cmd: "renderThumbnailFromSource", ...opts, pipeline, contributedParams, derived: derivedFor(opts.params) });
    }), (reason) => {
      if (opts.image?.kind === "bitmap") opts.image.bitmap.close();
      console.warn(`[render] ${reason}`);
      return null;
    });
  }

  // ------------------------------------------------------------------
  // Display overlays
  // ------------------------------------------------------------------

  setShowClipping(mode: number) {
    this.post({ cmd: "setShowClipping", mode });
  }

  // Colour (display-space, 0..1) for out-of-image crop-mode margins, so the
  // develop view frames the photo in the canvas surround rather than black.
  setOutsideColor(rgb: [number, number, number]) {
    this.post({ cmd: "setOutsideColor", rgb });
  }

  // Coverage overlay: tint the given mask index (or -1 = off) in `color` at
  // `strength` (animated fade).
  setMaskViz(index: number, color: [number, number, number], strength: number) {
    this.post({ cmd: "setMaskViz", index, color, strength });
  }

  // Sharpening preview (Alt/Ctrl-drag): 0 = off, 1 = masking, 2 = detail, 3 = luma.
  setSharpenViz(mode: number) {
    this.post({ cmd: "setSharpenViz", mode });
  }

  /** Measure the worker's last render. While a render waits in the mailbox the
   *  measurement rides on it: sent on its own, the worker would measure the render in
   *  flight, and the newer one waiting would go unmeasured. */
  computeHistogram(wantExtended?: boolean) {
    flushStageSync();
    this.mailbox.computeHistogram(wantExtended);
  }

  /** The live photo's developed frame of the whole image, untransformed and
   *  uncropped, with its long edge at `edge` px; null without a frame. */
  readDevelopedPixels(edge: number): Promise<DevelopedPixels | null> {
    return this.withStageVariants(this.liveStageBag, () => new Promise<DevelopedPixels | null>((resolve) => {
      const reqId = this.requests.nextId();
      this.requests.expect(this.requests.pixels, reqId, resolve, () => null, { long: true });
      flushStageSync();
      this.post({ cmd: "readDevelopedPixels", reqId, edge });
    }), (reason) => {
      console.warn(`[render] ${reason}`);
      return null;
    });
  }

  // ------------------------------------------------------------------
  // Extension stages & pipeline
  // ------------------------------------------------------------------

  setStages(stages: ProcessingStageContribution[]) {
    const ids = new Set(stages.map((s) => s.id));
    if ([...this.postedStageIds].some((id) => !ids.has(id))) forgetStageFailures();
    syncCrashFailures(useRegistry.getState().processingStages);
    this.postedStageIds = ids;
    this.post({ cmd: "setStages", stages, confirmedDraws: confirmedDrawsOf(stages) });
  }

  /** Re-send the processing stages the registry holds now, and the live
   *  params' values they derive. */
  syncStages() {
    this.setStages(stagesForWorker());
    this.paramSync.refreshDerived();
  }

  setPipeline(pipeline: ResolvedPipeline) {
    this.post({ cmd: "setPipeline", pipeline });
  }

  /** Re-send the live pipeline: the live photo's pick resolved against the
   *  current registry and Preferences default. */
  syncPipeline() {
    this.paramSync.syncPipeline();
  }

  // A context lost while a build had stages in hand that never built on this
  // machine is pinned on them (gpu-crash-guard.ts), and each is named once.
  private blameCrash() {
    const blamed = new Set(blameLostContext());
    if (blamed.size === 0) return;
    const stages = useRegistry.getState().processingStages;
    for (const stage of Object.values(stages)) {
      if (!blamed.has(stageKey(stage))) continue;
      const failure = { stageId: stage.id, signature: stageSignature(stage), log: GPU_CRASH_LOG };
      this.onError?.(stageFailureText(failure, stages));
    }
  }

  private post(msg: WorkerRequest, transfer?: Transferable[]) {
    this.transport.post(msg, transfer);
  }
}

// Core makes Masking's raster of extension mask components wherever a frame
// is drawn in this window, the live view's, a thumbnail's or an export's.
startMaskRasters();
// And loads the pixels of the photos' layers for the stage that draws them.
startPixelLayers();

// Singleton bridge — shared across all hooks that need rendering.
let singleton: RenderBridge | null = null;

export function getRenderBridge(): RenderBridge {
  if (!singleton) {
    singleton = new RenderBridge();
    // init posts the current stages and pipeline ahead of itself.
    singleton.init(2560, 2560);
    wireBridge(singleton);
    wireBrushTips(singleton);
  }
  return singleton;
}

/** The shared bridge, or null before anything has asked for it: reading it is
 *  never a reason to start the render worker. */
export function peekRenderBridge(): RenderBridge | null {
  return singleton;
}

/** Pass a prewarm hint to the shared bridge, if there is one: a hint is never a
 *  reason to start the render worker. */
export function hintStages(stageIds: string[]): void {
  singleton?.prewarmStages(stageIds);
}

export function disposeRenderBridge() {
  unwireBridge();
  unwireBrushTips();
  singleton?.dispose();
  singleton = null;
  resetLiveStatus();
}
