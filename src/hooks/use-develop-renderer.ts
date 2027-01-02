// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useCallback, useEffect, useRef, useState } from "react";
import type { Dispatch, RefObject, SetStateAction } from "react";
import type { CatalogPhoto, CropRect, DevelopParams } from "@/catalog/types";
import { usesSignedOutput } from "@/catalog/types";
import type { ImageWindow } from "@/ui/viewport-view";
import { MASK_TINT, MASK_TINT_STRENGTH } from "@/rendering/mask-tint";

// Coverage overlay: a single red tint, faded in/out for all masks.
const VIZ_COLOR: [number, number, number] = [...MASK_TINT];
const VIZ_STRENGTH = MASK_TINT_STRENGTH;
import { useMaskCoverageView } from "@/modules/develop/mask-coverage-view";
import { useStageViewValues } from "@/modules/develop/stage-view-values";
import { currentDisplaySpace } from "@/rendering/display-space";
import {
  getRenderBridge,
  liveMaskRasterBag,
  awaitsFirstLayers,
  liveLayersBag,
  maskRastersRevision,
  pixelLayersRevision,
  noteLiveStageBag,
  subscribeMaskRasters,
  subscribePixelLayers,
} from "@/rendering/render-bridge";
import { setLiveViewSource, useLiveStatus } from "@/rendering/render-bridge/live-status";
import { shaderVariantFor } from "@/rendering/webgl/shaders";
import type { RendererAvailability } from "@/rendering/render-bridge";
import type { RenderBridge, FrameResult } from "@/rendering/render-bridge";
import { setSourcePixels } from "@/rendering/source-pixels";
import { useDevelopStore, type DevelopState } from "@/state/develop-store";
import { t, useT, type CoreKey } from "@/i18n";
import { useCatalogStore } from "@/state/catalog-store";
import { useSettings } from "@/state/settings-store";
import { usePipelineStore } from "@/extensions/pipelines";
import { useRegistry } from "@/extensions/registry";
import { applyPanelBypass, bypassParamBag } from "@/modules/develop/panel-bypass";
import { frameStageBag } from "@/rendering/stage-bag";
import { createRenderParams, withMaskViews, type MaskViewValues, type ViewParams } from "./render-params";
import { canvasToolView, useCanvasToolStore } from "@/modules/develop/canvas-tool";
import { watchCacheFills } from "./develop-sources";
import { createHistogramScheduler } from "./histogram-scheduler";
import { NO_STAGES, useDevelopPhotoLoad } from "./use-develop-photo-load";
import { useNativeFrame } from "./use-native-frame";
import { useDevelopPicture, type DevelopTier } from "./use-develop-picture";
import { createEditFade } from "./edit-fade";
import { useFullPending } from "./use-full-pending";
import { cancelCrossfade, crossfading } from "@/ui/canvas-crossfade";

export type { DevelopTier };

// Resolve the colour actually painted behind the image (the canvas surround) to
// linear-display RGB in 0..1, by reading the surround element's computed
// background. Reading the DOM rather than re-deriving from settings keeps the
// crop-mode margin matching every case at once — theme surface and the fixed
// surround override. Falls back to the legacy dark. While assessing, the
// buffer sits inside Assess's white mat (ViewportImage), so the margin is the
// mat's white rather than the grey around it.
function surroundRGB(assessing: boolean): [number, number, number] {
  if (assessing) return [1, 1, 1];
  if (typeof document !== "undefined") {
    const el = document.querySelector("[data-canvas-surround]");
    if (el) {
      const m = getComputedStyle(el).backgroundColor.match(/[\d.]+/g);
      if (m && m.length >= 3) {
        return [Number(m[0]) / 255, Number(m[1]) / 255, Number(m[2]) / 255];
      }
    }
  }
  return [0.04, 0.04, 0.04];
}

/** The stage bag the worker draws with: the photo's own and the built-in stages'
 *  entries (frameStageBag) under the extensions' view values, with what
 *  bypassed panels own taken out. The masks' view values reach the stages'
 *  derived uniforms as they reach the masks drawn (renderParams). */
function stageBag(
  params: DevelopParams,
  paramBag: Record<string, unknown>,
  bypassed: Record<string, boolean>,
  viewValues: Readonly<Record<string, unknown>>,
  maskViews: MaskViewValues,
  photoId: string | null,
): Record<string, unknown> {
  const shown = Object.keys(viewValues).length > 0 ? { ...paramBag, ...viewValues } : paramBag;
  const drawn = applyPanelBypass(withMaskViews(params, maskViews), bypassed);
  return liveLayersBag(liveMaskRasterBag(frameStageBag(drawn, bypassParamBag(shown, bypassed), photoId ?? undefined)));
}

// The edit the view draws: a hover preview (e.g. from the Presets panel) stands in
// for the committed params and bag, for rendering only, without touching history.
// The bag holds the params of extension-contributed stages (e.g. denoise), so a
// preset's extension adjustments preview too.
const drawnParams = (s: DevelopState): DevelopParams => s.previewParams ?? s.params;
const drawnBag = (s: DevelopState): Record<string, unknown> => s.previewParamBag ?? s.paramBag;

/** Whether `s`, a discrete edit, ended the Presets hover by making the hovered look
 *  the edit (the hovered preset applied), rather than another look (some other preset
 *  applied while hovering). Compared by value, since applying normalizes the preset
 *  afresh; runs once per apply. */
function appliesHover(s: DevelopState, prev: DevelopState): boolean {
  const hovered = prev.previewParams;
  if (!hovered || s.previewParams) return false;
  const bag = prev.previewParamBag ?? prev.paramBag;
  return JSON.stringify(s.params) === JSON.stringify(hovered) && JSON.stringify(s.paramBag) === JSON.stringify(bag);
}

/** What a push handed the worker (the edit drawn and the bag), and what each was
 *  made from. */
interface Pushed {
  params: DevelopParams;
  paramBag: Record<string, unknown>;
  drawn: DevelopParams;
  view: ViewParams | null;
  viewAspect: number;
  bypassed: Record<string, boolean>;
  viewValues: Readonly<Record<string, unknown>>;
  pipelineId: string;
  asShotTemperature: number;
  /** maskRastersRevision: the mask raster the view names may have changed. */
  maskRasters: number;
  /** pixelLayersRevision: the layers the view waited for may have come. */
  layers: number;
  /** The photo's rotation, which its layers are turned by. */
  rotation: number;
}

/** Whether `b` draws what `a` did. The params a push was made from count only through
 *  what is drawn of them: a drag of the crop box in crop mode changes nothing drawn,
 *  and the stage bag doesn't read the crop either. */
function drawsSame(a: Pushed, b: Pushed): boolean {
  return (
    a.drawn === b.drawn &&
    a.paramBag === b.paramBag &&
    a.view === b.view &&
    a.viewAspect === b.viewAspect &&
    a.bypassed === b.bypassed &&
    a.viewValues === b.viewValues &&
    a.pipelineId === b.pipelineId &&
    a.asShotTemperature === b.asShotTemperature &&
    a.maskRasters === b.maskRasters &&
    a.layers === b.layers &&
    a.rotation === b.rotation
  );
}

// The canvas corner says "Preview" once a preview has shown for LABEL_DELAY_MS, and
// "Full quality" for FULL_QUALITY_MS when the full image then replaces it. A photo
// that opens quickly says nothing.
const LABEL_DELAY_MS = 300;
const FULL_QUALITY_MS = 1000;

type TierLabel = "loading" | "preview" | "fullQuality";

const TIER_LABEL_TEXT: Record<TierLabel, CoreKey> = {
  loading: "common.loading",
  preview: "develop.preview",
  fullQuality: "develop.fullQuality",
};

interface LabelState {
  load: string | undefined;
  late: boolean;
  sawPreview: boolean;
  doneFull: boolean;
}

const freshLabel = (load: string | undefined): LabelState => ({
  load,
  late: false,
  sawPreview: false,
  doneFull: false,
});

/** The develop canvas's corner label, given the tier shown (DevelopRenderer.tier) and
 *  whether the photo's load still runs. `load` names one load of a photo: a new one,
 *  the next photo's or the same photo loaded again, starts the label over. */
export function useTierLabel(
  tier: DevelopTier | null,
  loading: boolean,
  load: string | undefined,
): TierLabel | null {
  const [held, setHeld] = useState(() => freshLabel(load));
  const state = held.load === load ? held : freshLabel(load);

  let label: TierLabel | null = null;
  if (state.late) {
    if (tier === "final") label = state.sawPreview && !state.doneFull ? "fullQuality" : null;
    else if (tier !== null) label = "preview";
    else if (loading) label = "loading";
  }

  useEffect(() => {
    const timer = setTimeout(
      () => setHeld({ ...freshLabel(load), late: true }),
      LABEL_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (label === "preview") {
      setHeld((s) => (s.load === load && !s.sawPreview ? { ...s, sawPreview: true } : s));
      return;
    }
    if (label !== "fullQuality") return;
    const timer = setTimeout(
      () => setHeld((s) => (s.load === load ? { ...s, doneFull: true } : s)),
      FULL_QUALITY_MS,
    );
    return () => clearTimeout(timer);
  }, [label, load]);

  return label;
}

interface RendererStatus {
  supported: boolean;
  /** Whether the worker's renderer exists (it can fail to create a WebGL2
   *  context after a GPU reset; the bridge retries). */
  availability: RendererAvailability;
  /** Why edits can't be drawn: the last init failure while availability is
   *  "retrying" or "failed", the worker's silence or lost context while it is
   *  "unresponsive" or "lost", or the missing canvas when not supported. */
  availabilityReason: string | null;
  width: number;
  height: number;
  // The window of the image the canvas holds, committed with its pixels and size;
  // null, the whole image.
  bufferWindow: ImageWindow | null;
  // The size of a picture of the whole image at the canvas's resolution, which its
  // window is part of; 0 when nothing says.
  wholeWidth: number;
  wholeHeight: number;
  // The region of the transformed image the canvas is of (the crop it was drawn with,
  // which crop mode widens), committed with its pixels; null when nothing says.
  bufferCrop: CropRect | null;
  // Size of the source the last frame was drawn from (upright, as the renderer
  // holds it), for image-aspect-dependent UI like the crop overlay. 0 until a
  // frame of the photo is drawn.
  sourceWidth: number;
  sourceHeight: number;
  // null until anything of the photo is drawn.
  tier: DevelopTier | null;
  // The canvas corner's label for it (useTierLabel), or why nothing of the photo shows.
  status: string | null;
  // Whether `status` says the photo is loading, with nothing of it drawn yet.
  statusLoading: boolean;
  // Whether the photo's full image is still on its way: from the load's start until
  // its first frame, unless the load ends with none to come (useFullPending).
  fullPending: boolean;
  // Whether a render asked for has had no frame for a while (RenderBridge.setOnStall).
  renderStalled: boolean;
  // Whether the last frame was drawn without an adjustment whose program is still
  // building, which its first use waits for: seconds on some graphics cards.
  adjustmentPending: boolean;
  // The processing stages the last frame of the photo was drawn without, for want
  // of a GPU texture unit: they are on, but change nothing.
  overflowedStages: readonly string[];
  // The display canvas while it holds a picture of the open photo, else null: what a
  // view going away hands to the next (canvas-handover.ts).
  pictureCanvas: () => HTMLCanvasElement | null;
  // Render only `roi` (a window into the displayed image, normalized [0,1]) at
  // outW×outH device pixels — crisp zoom from the resident full-res source. Pass
  // null to return to the whole-frame fit render.
  setViewport: (
    roi: { x: number; y: number; w: number; h: number } | null,
    outW?: number,
    outH?: number,
  ) => void;
}

export function useDevelopRenderer(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  photo: CatalogPhoto | undefined,
  // The overlay laid over the canvas with the same placement, which a tier of the
  // photo fades out on over the next (see fadeMs).
  fadeCanvasRef?: RefObject<HTMLCanvasElement | null>,
): RendererStatus {
  const bridgeRef = useRef<RenderBridge | null>(null);
  // The photo this view draws, for listeners that outlive a render.
  const openPhotoIdRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    openPhotoIdRef.current = photo?.id;
  }, [photo?.id]);
  // The push of the edit to the worker (below), for the store's subscription, and
  // what it last handed the worker.
  const pushRef = useRef<() => boolean>(() => false);
  const pushedRef = useRef<Pushed | null>(null);
  // Whether an edit's render waits for its microtask (queueRender).
  const renderQueuedRef = useRef(false);
  // Renders once the task's store writes are done, so a tick that sets a param and a
  // stage param renders once. Not on an animation frame: a slider writes once a frame
  // already, and the bridge holds back all but the newest render while the worker draws.
  const [queueRender] = useState(() => () => {
    if (renderQueuedRef.current) return;
    renderQueuedRef.current = true;
    queueMicrotask(() => {
      if (!renderQueuedRef.current) return;
      renderQueuedRef.current = false;
      bridgeRef.current?.render(false);
    });
  });
  const awaitingSourceRef = useRef(true);
  const finalGenRef = useRef<number | null>(null);
  const sentGenRef = useRef<number | null>(null);
  const [histogram] = useState(() =>
    createHistogramScheduler({
      renderQueued: () => renderQueuedRef.current,
      compute: () => bridgeRef.current?.computeHistogram(true),
      publish: (data) => useDevelopStore.getState().setHistogram(data),
    }),
  );
  const tr = useT();
  const [cantShow, setCantShow] = useState<string | null>(null);
  const [settledReason, setSettledReason] = useState<CoreKey | null>(null);
  const [sourceNotice, setSourceNotice] = useState<CoreKey | null>(null);
  const [supported, setSupported] = useState(true);
  const [availability, setAvailability] = useState<RendererAvailability>("starting");
  const [availabilityReason, setAvailabilityReason] = useState<string | null>(null);
  // Counts the worker's renderer coming back after its graphics context was lost, which
  // took every source it held: each time, the photo is loaded again.
  const [restores, setRestores] = useState(0);
  const [loading, setLoading] = useState(false);
  const fullWait = useFullPending();
  const [renderStalled, setRenderStalled] = useState(false);
  const picture = useDevelopPicture(canvasRef, fadeCanvasRef);
  const { size, tier, ctxRef, present, dropPending } = picture;
  // Whether the next frame eases in: armed by a discrete edit or the Presets hover,
  // taken by the first frame drawn after it (edit-fade.ts).
  const [editFade] = useState(createEditFade);
  // Size of the source the last frame was drawn from, as the renderer holds it
  // (already upright). Drives the image aspect — see `aspect` below.
  const [sourceSize, setSourceSize] = useState({ width: 0, height: 0 });
  // The stages the last frame of the photo was drawn without (FrameResult), which the
  // bridge keeps with the rest of what the live view drew.
  const overflowedStages = useLiveStatus((s) => s.live?.overflowed ?? NO_STAGES);
  const building = useLiveStatus((s) => s.building);
  // The edit itself isn't read here: it goes to the worker from the store (push below),
  // so a slider tick renders nothing of the view. What the view needs of it is read
  // narrowly, through the edit drawn (drawnParams).
  const asShotTemperature = useDevelopStore((s) => s.asShotTemperature);
  // The held canvas tool's view of the edit (crop mode widens the crop).
  const view = useCanvasToolStore((s) => canvasToolView(s.held));
  const showClipping = useDevelopStore((s) => s.showClipping);
  // The space the soft proof previews, the export default, or none: the proof is
  // version 3's (usesSignedOutput), and says so rather than leave it to the worker.
  const signedProof = useDevelopStore((s) => s.proof && usesSignedOutput(drawnParams(s)));
  const exportColorSpace = useSettings((s) => s.exportColorSpace);
  const proofSpace = signedProof ? exportColorSpace : null;
  // Drives the crop-mode margin colour (canvas surround). Read reactively so the
  // margin tracks the assessment toggle and the surround override/shade live.
  const colorAssessment = useDevelopStore((s) => s.colorAssessment);
  const canvasSurround = useSettings((s) => s.canvasSurround);
  const canvasSurroundOverride = useSettings((s) => s.canvasSurroundOverride);
  const shownMaskId = useMaskCoverageView((s) => s.maskId);
  // Where the mask whose coverage shows sits among the drawn edit's masks; -1, none.
  const shownMaskIndex = useDevelopStore((s) =>
    shownMaskId ? drawnParams(s).masks.findIndex((m) => m.id === shownMaskId) : -1,
  );
  const viewValues = useStageViewValues((s) => s.merged);
  const maskViewValues = useStageViewValues((s) => s.masks);
  const sharpenViz = useDevelopStore((s) => s.sharpenViz);
  const bypassedPanels = useDevelopStore((s) => s.bypassedPanels);
  const fileAccessNonce = useCatalogStore((s) => s.fileAccessNonce);
  const pipelineId = usePipelineStore((s) => s.activeId);

  // Aspect of the image as actually decoded and shown on screen. We prefer the
  // real buffer dims (reported by every frame drawn) over
  // photo.width/height, because RAW decode paths disagree on whether they bake
  // EXIF orientation: libraw rotates the pixels, the CFA and embedded-JPEG
  // fallbacks don't. When the path that ran at develop differs from the one that
  // ran at import, stored metadata can be transposed relative to the pixels on
  // screen — which skewed every aspect-locked crop (e.g. 1:1 drawn tall). Using
  // the live buffer keeps the GPU transform and the crop overlay in agreement.
  const aspect =
    sourceSize.width > 0 && sourceSize.height > 0
      ? sourceSize.width / sourceSize.height
      : photo && photo.height > 0
        ? photo.width / photo.height
        : 1;
  // Both places below that hand the bridge params ask through this one memo, so a run
  // that changed none of its inputs gets back the object the bridge already posted,
  // instead of a rebuilt copy it would clone to the worker again.
  const [renderParams] = useState(createRenderParams);
  const forRender = (p: DevelopParams, v: ViewParams | null): DevelopParams =>
    renderParams(p, v, aspect, useDevelopStore.getState().bypassedPanels, useStageViewValues.getState().masks);

  // Draws the source just handed over (sent, or bound from the GPU cache) with the
  // photo's edit. The frame carries its own histogram, extended for the clipping
  // readouts.
  const drawSource = (bridge: RenderBridge, opened: CatalogPhoto) => {
    awaitingSourceRef.current = false;
    sentGenRef.current = bridge.sourceGen;
    setCantShow(null);
    bridge.setAsShotTemperature(opened.exif.colorTemperature ?? 6500);
    const st = useDevelopStore.getState();
    bridge.setContributedParams(
      stageBag(
        st.params,
        st.paramBag,
        st.bypassedPanels,
        useStageViewValues.getState().merged,
        useStageViewValues.getState().masks,
        st.photoId,
      ),
      st.paramBag,
    );
    bridge.setParams(forRender(st.params, canvasToolView(useCanvasToolStore.getState().held)));
    histogram.clearDirty();
    bridge.render(true, true);
  };
  // The load runs on across renders, so it draws through the latest one: a panel
  // bypassed or an aspect learnt while it waits must not be undone by its first draw.
  const drawSourceRef = useRef(drawSource);
  drawSourceRef.current = drawSource;

  // Set up the bridge + 2D display canvas. The worker owns the WebGL context;
  // this canvas just blits ImageBitmap frames from the worker.
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    // A context's colour space is fixed by its first getContext, which is why
    // DevelopStage builds the canvas again when the screen's space changes. A P3
    // frame keeps its gamut on a P3 screen; an sRGB one converts exactly onto it.
    const ctx = cv.getContext("2d", { colorSpace: currentDisplaySpace() });
    if (!ctx) {
      setSupported(false);
      setAvailabilityReason("this window has no 2D canvas to draw on.");
      return;
    }
    ctxRef.current = ctx;

    const bridge = getRenderBridge();
    bridgeRef.current = bridge;
    setLiveViewSource({
      photoId: () => useDevelopStore.getState().photoId,
      processVersion: () => shaderVariantFor(drawnParams(useDevelopStore.getState()).processVersion).version,
      finalSource: () => finalGenRef.current !== null && bridge.sourceGen >= finalGenRef.current,
    });

    const offFilled = watchCacheFills(bridge, openPhotoIdRef);

    bridge.setOnFrame((frame: FrameResult) => {
      if (awaitingSourceRef.current || awaitsFirstLayers()) {
        frame.bitmap.close();
        return;
      }
      const finalGen = finalGenRef.current;
      const frameTier: DevelopTier =
        finalGen !== null && frame.sourceGen >= finalGen ? "final" : "preview";
      if (frameTier === "final") fullWait.shownFinal();
      present({
        fade: editFade.take(frame.seq) ?? undefined,
        bitmap: frame.bitmap,
        width: frame.width,
        height: frame.height,
        tier: frameTier,
        window: frame.roi,
        whole:
          frame.wholeWidth > 0 && frame.wholeHeight > 0
            ? { width: frame.wholeWidth, height: frame.wholeHeight }
            : null,
        crop: frame.crop,
      });
      // The renderer's own size of the source, which the drawn transform's aspect
      // comes from, so the crop overlay agrees with the pixels on screen. A source
      // bound from the GPU cache is reported by its frames alone.
      const { sourceWidth, sourceHeight, sourceFullWidth, sourceFullHeight, sourceNative } = frame;
      if (sourceWidth > 0 && sourceHeight > 0) {
        setSourceSize((s) =>
          s.width === sourceWidth && s.height === sourceHeight
            ? s
            : { width: sourceWidth, height: sourceHeight },
        );
        // Panels (Crop/Transform) derive imageAspect from the store, not this hook.
        useDevelopStore
          .getState()
          .setSourceSize(sourceWidth, sourceHeight, { width: sourceFullWidth, height: sourceFullHeight, native: sourceNative });
      }
      histogram.onFrame(frame.histogram, frame.histogramFollows);
    });
    bridge.setOnHistogram((data) => {
      if (!awaitingSourceRef.current) histogram.onHistogram(data);
    });
    // Not recomputed at once, so a failure that keeps failing can't loop: the next
    // frame or edit asks again.
    bridge.setOnHistogramError(() => histogram.markDirty());

    bridge.setOnError((msg) => {
      console.error("[render-worker]", msg);
    });
    bridge.setOnSourceError((gen, message) => {
      if (gen === sentGenRef.current) setCantShow(t("project.cantShow.because", { reason: message }));
    });
    let lost = false;
    bridge.setOnAvailability((next, detail) => {
      if (next === "lost") lost = true;
      if (next === "ready" && lost) {
        lost = false;
        setRestores((n) => n + 1);
      }
      setAvailability(next);
      setAvailabilityReason(detail ?? null);
    });

    // The worker owns the decoded source; mirror its downscaled copy into this
    // (window) module instance, where extensions search it.
    bridge.setOnSourcePixels(({ data, width, height }) => {
      setSourcePixels(data, width, height);
    });
    bridge.setOnStall(setRenderStalled);
    // A worker answering renders with errors (a stage throwing) draws no frame of the
    // full image, so the bar would wait on one for good.
    bridge.setOnRenderError(() => fullWait.settle(false));

    // The bridge repaints stage and pipeline swaps itself, past the push.
    const stopWatchingStages = useRegistry.subscribe((s, prev) => {
      if (s.processingStages !== prev.processingStages || s.pipelines !== prev.pipelines) {
        histogram.markDirty();
      }
    });

    // How a change of what is drawn reaches the canvas: a discrete edit or the Presets
    // hover arms a fade for the first frame of a render posted after it; anything else
    // is a live write, which cuts, and stops a fade still running so the picture
    // follows the hand. Another photo's edit landing (the hover cleared with it) is no
    // edit of this one. An apply of the preset the hover shows draws the same look, so
    // the hover's fade, if its frame is still to come, is the only one. Returns whether
    // this change armed a fade.
    const noteFade = (s: DevelopState, prev: DevelopState): boolean => {
      const after = bridge.lastRenderSeq;
      const samePhoto = s.photoId === prev.photoId;
      if (samePhoto && s.discreteEdits !== prev.discreteEdits) {
        if (appliesHover(s, prev)) return false;
        if (editFade.discrete(after)) return true;
      } else if (
        samePhoto &&
        (s.previewParams !== prev.previewParams || s.previewParamBag !== prev.previewParamBag)
      ) {
        editFade.preview(after);
        return true;
      } else {
        editFade.live();
      }
      const overlay = fadeCanvasRef?.current;
      if (overlay && crossfading(overlay)) cancelCrossfade(overlay);
      return false;
    };

    // The edit goes to the worker from the store, with no render of the view between.
    // A fade armed for an edit that draws nothing new would ease the next unrelated
    // frame (the clipping toggle, a mask hover), so it is dropped.
    const stopWatchingEdit = useDevelopStore.subscribe((s, prev) => {
      if (drawnParams(s) !== drawnParams(prev) || drawnBag(s) !== drawnBag(prev)) {
        const armed = noteFade(s, prev);
        if (!pushRef.current() && armed) editFade.live();
      }
    });

    // A mask raster the view waited for landed, or a mask component kind changed.
    const stopWatchingRasters = subscribeMaskRasters(() => pushRef.current());
    const stopWatchingLayers = subscribePixelLayers(() => pushRef.current());

    setSupported(true);
    return () => {
      offFilled();
      stopWatchingStages();
      stopWatchingRasters();
      stopWatchingLayers();
      stopWatchingEdit();
      renderQueuedRef.current = false;
      // A view set up again (StrictMode) pushes the edit again, and renders it.
      pushedRef.current = null;
      histogram.dispose();
      setLiveViewSource(null);
      bridge.setOnFrame(null);
      bridge.setOnHistogram(null);
      bridge.setOnHistogramError(null);
      bridge.setOnError(null);
      bridge.setOnSourceError(null);
      bridge.setOnAvailability(null);
      bridge.setOnSourcePixels(null);
      bridge.setOnStall(null);
      bridge.setOnRenderError(null);
      setRenderStalled(false);
      bridgeRef.current = null;
      ctxRef.current = null;
      dropPending();
      // No photo is open: the stage textures it drew with may be let go of.
      noteLiveStageBag({});
    };
  }, [canvasRef, fadeCanvasRef, present, dropPending, editFade, fullWait.shownFinal, fullWait.settle]);

  // A load's first picture cuts, so a fade an edit armed before it is dropped.
  const { beginPhoto } = picture;
  const beginLoad = useCallback(
    (bridge: RenderBridge, photoId: string) => {
      editFade.clear();
      beginPhoto(bridge, photoId);
    },
    [beginPhoto, editFade],
  );

  // A load's start and end also start and settle the wait for its full image: at its
  // end, the image it settled on is the full one when finalGenRef holds its number.
  const { begin: beginWait, settle: settleWait } = fullWait;
  const setLoad = useCallback<Dispatch<SetStateAction<boolean>>>(
    (next) => {
      setLoading(next);
      if (next === true) beginWait();
      else if (next === false) settleWait(finalGenRef.current !== null);
    },
    [beginWait, settleWait],
  );

  const { holdEditedPreview } = useDevelopPhotoLoad({
    photo,
    // The load runs again when either moves on.
    fileAccessNonce: fileAccessNonce + restores,
    bridgeRef,
    picture: { ...picture, beginPhoto: beginLoad },
    openPhotoIdRef,
    awaitingSourceRef,
    finalGenRef,
    sentGenRef,
    setLoading: setLoad,
    setCantShow,
    setSettledReason,
    setSourceNotice,
    drawSourceRef,
  });

  // Only a tool's view draws with the aspect (crop mode's widened crop), so outside
  // one the source's own size, which comes with its first frame, doesn't render and
  // measure that frame a second time.
  const viewAspect = view ? aspect : 0;

  // Hands the worker the edit as the stores hold it now, and renders it, unless it
  // draws what was pushed last. The frame that answers asks for the histogram
  // (setOnFrame above), throttled or settled per Preferences. Returns whether it
  // queued a render.
  const push = (): boolean => {
    const bridge = bridgeRef.current;
    if (!bridge) return false;
    const st = useDevelopStore.getState();
    const params = drawnParams(st);
    const paramBag = drawnBag(st);
    const toolView = canvasToolView(useCanvasToolStore.getState().held);
    const next: Pushed = {
      params,
      paramBag,
      // The same object while an edit changes nothing drawn.
      drawn: forRender(params, toolView),
      view: toolView,
      viewAspect: toolView ? aspect : 0,
      bypassed: st.bypassedPanels,
      viewValues: useStageViewValues.getState().merged,
      pipelineId: usePipelineStore.getState().activeId,
      asShotTemperature: st.asShotTemperature,
      maskRasters: maskRastersRevision(),
      layers: pixelLayersRevision(),
      rotation: photo?.rotation ?? 0,
    };
    const last = pushedRef.current;
    pushedRef.current = next;
    const renders = !last || !drawsSame(last, next);
    if (renders) {
      bridge.setAsShotTemperature(next.asShotTemperature);
      const maskViews = useStageViewValues.getState().masks;
      bridge.setContributedParams(stageBag(params, paramBag, next.bypassed, next.viewValues, maskViews, st.photoId), paramBag);
      bridge.setParams(next.drawn);
      histogram.markDirty();
      queueRender();
    }
    // An edited stored preview standing in for the photo holds only while it shows the edit.
    if (!last || last.params !== params || last.paramBag !== paramBag) holdEditedPreview(null);
    return renders;
  };
  pushRef.current = push;

  // The edit itself comes through the store's subscription (setup above); these are
  // what it doesn't watch.
  useEffect(() => {
    pushRef.current();
  }, [view, pipelineId, asShotTemperature, viewAspect, bypassedPanels, viewValues, maskViewValues, photo?.rotation]);

  // A new photo, or one whose file was saved again, starts from metadata aspect until
  // a frame of its source is drawn, so a failed/slow decode never leaves the previous
  // source's aspect in place, and what follows sourceSize sees a new source arrive.
  useEffect(() => {
    setSourceSize({ width: 0, height: 0 });
    useDevelopStore.getState().setSourceSize(0, 0);
  }, [photo?.id, photo?.fileRevision]);

  useEffect(() => {
    const bridge = bridgeRef.current;
    if (!bridge) return;
    bridge.setShowClipping(showClipping);
    bridge.render(false);
  }, [showClipping]);

  useEffect(() => {
    const bridge = bridgeRef.current;
    if (!bridge) return;
    bridge.setProof(proofSpace);
    bridge.render(false);
  }, [proofSpace]);

  // Paint out-of-image margins (crop mode, out-of-frame straighten) in the canvas
  // surround so the photo isn't framed in a black border. Re-reads the resolved
  // surround whenever it can change; the DOM read happens after layout commits.
  useEffect(() => {
    const bridge = bridgeRef.current;
    if (!bridge) return;
    bridge.setOutsideColor(surroundRGB(colorAssessment));
    bridge.render(false);
  }, [colorAssessment, canvasSurround, canvasSurroundOverride]);

  // Coverage overlay: shown when a mask row is hovered, or when the selected
  // mask is open on the Coverage tab. The Adjust tab hides it — so adjustment
  // sliders aren't dragged over a tinted preview, and (crucially) the worker
  // isn't rendering the coverage pass on every frame while you adjust.
  // Always red; the strength fades in/out.
  // `posted` is what the worker last drew. A mask edit renders through the push, so
  // the overlay re-renders only when its own index or strength moves.
  // Unknown when the view opens: the worker may still hold one the last view
  // left showing.
  const vizAnim = useRef({
    idx: -1,
    cur: 0,
    target: 0,
    raf: null as number | null,
    posted: null as { idx: number; strength: number } | null,
  });
  useEffect(() => {
    const idx = shownMaskIndex;
    const a = vizAnim.current;
    if (idx >= 0) a.idx = idx; // keep last index while fading out
    a.target = idx >= 0 ? VIZ_STRENGTH : 0;
    const tick = () => {
      const bridge = bridgeRef.current;
      if (!bridge) { a.raf = null; return; }
      a.cur += (a.target - a.cur) * 0.3;
      if (Math.abs(a.target - a.cur) < 0.01) a.cur = a.target;
      const activeIdx = a.cur > 0.002 ? a.idx : -1;
      const last = a.posted;
      if (!last || last.idx !== activeIdx || last.strength !== a.cur) {
        a.posted = { idx: activeIdx, strength: a.cur };
        bridge.setMaskViz(activeIdx, VIZ_COLOR, a.cur);
        bridge.render(false);
      }
      a.raf = a.cur !== a.target ? requestAnimationFrame(tick) : null;
    };
    if (a.raf == null) a.raf = requestAnimationFrame(tick);
    return () => {
      if (a.raf != null) { cancelAnimationFrame(a.raf); a.raf = null; }
    };
  }, [shownMaskIndex]);

  // Sharpening preview: while Alt/Ctrl-dragging a Detail-panel sharpening slider,
  // the shader renders a greyscale visualization of that sub-signal. Push the mode
  // straight through and re-render; releasing the key/drag sets it back to 0.
  useEffect(() => {
    const bridge = bridgeRef.current;
    if (!bridge) return;
    bridge.setSharpenViz(sharpenViz);
    bridge.render(false);
  }, [sharpenViz]);

  const noteWindowed = useNativeFrame(bridgeRef, photo, tier === "final", restores);

  const setViewport = useCallback(
    (
      roi: { x: number; y: number; w: number; h: number } | null,
      outW?: number,
      outH?: number,
    ) => {
      const bridge = bridgeRef.current;
      if (!bridge) return;
      noteWindowed(roi !== null);
      bridge.setViewport(roi, outW, outH);
      // On the edit's microtask, so a window and an edit of one task draw once; not on
      // the next animation frame: the bridge holds back all but the newest render
      // while the worker draws.
      queueRender();
    },
    [queueRender, noteWindowed],
  );

  const label = useTierLabel(tier, loading, photo && `${photo.id}:${fileAccessNonce}`);
  const said = label ? TIER_LABEL_TEXT[label] : sourceNotice;
  const status =
    cantShow ??
    (label === "preview" && settledReason
      ? tr("develop.previewBecause", { reason: tr(settledReason) })
      : said && tr(said));

  return {
    supported,
    availability,
    availabilityReason,
    width: size.width,
    height: size.height,
    bufferWindow: size.window,
    wholeWidth: size.whole?.width ?? 0,
    wholeHeight: size.whole?.height ?? 0,
    bufferCrop: size.crop,
    sourceWidth: sourceSize.width,
    sourceHeight: sourceSize.height,
    tier,
    status,
    statusLoading: cantShow === null && label === "loading",
    // Not beside the notice of a renderer that is lost or failed: no frame is coming.
    fullPending: fullWait.pending && cantShow === null && availability === "ready",
    renderStalled,
    adjustmentPending: building && cantShow === null && availability === "ready",
    overflowedStages,
    pictureCanvas: picture.pictureCanvas,
    setViewport,
  };
}
