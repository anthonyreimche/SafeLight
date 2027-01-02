// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CatalogPhoto } from "@/catalog/types";
import { useT } from "@/i18n";
import { useDevelopRenderer } from "@/hooks/use-develop-renderer";
import { nativeDetailCapable } from "@/hooks/use-native-frame";
import { useDevelopStore } from "@/state/develop-store";
import { useSettings } from "@/state/settings-store";
import { mat3Apply } from "@/rendering/transform";
import { photoGeometry } from "@/rendering/photo-geometry";
import { ViewportImage, assessMatPx } from "@/ui/ViewportImage";
import { leavePicture, releaseHandover, takeHandover } from "@/ui/canvas-handover";
import { Slot } from "@/extensions/Slot";
import { boundaryKey, guardCallback } from "@/extensions/guard";
import { ErrorBoundary } from "@/ui/components/ErrorBoundary";
import { LoadingDots } from "@/ui/components/LoadingDots";
import { useDelayedFlag } from "@/ui/use-delayed-flag";
import { useCanvasGesture } from "@/state/canvas-gesture";
import { DevelopOverlayProvider } from "@/extensions/develop-host";
import type { OverlayRect } from "@/extensions/develop-host";
import { getRenderBridge } from "@/rendering/render-bridge";
import { useRegistry } from "@/extensions/registry";
import {
  graphicsUnavailableDetail,
  probeGraphics,
  useGraphics,
} from "@/state/graphics-store";
import { overflowNotice } from "./stage-overflow";
import { usePickDragStore, type CanvasPoint, type FrameUv, type PickDragTool } from "./pick-drag";
import { useCanvasToolStore } from "./canvas-tool";
import { brushWheel } from "./brush-wheel";
import { lendCanvasProbe, shownColour } from "./canvas-probe";
import { heldDevelopView, holdDevelopView, showDevelopView, type DevelopView } from "./develop-view";

interface GuardedPickDrag {
  onPress(point: CanvasPoint, uv: FrameUv | null): void;
  onDown(rgb: readonly [number, number, number], point: CanvasPoint, uv: FrameUv | null): void;
  onMove(point: CanvasPoint, uv: FrameUv | null): void;
  onUp(): void;
}

// One guarded set per tool: guardCallback counts throws per function, so a
// fresh wrapper per press would never switch a failing tool off.
const guardedPickDrags = new WeakMap<PickDragTool, GuardedPickDrag>();

function guardedPickDrag(owner: string, tool: PickDragTool): GuardedPickDrag {
  let g = guardedPickDrags.get(tool);
  if (!g) {
    g = {
      onPress: guardCallback(
        owner,
        "pick-drag press",
        (point: CanvasPoint, uv: FrameUv | null) => tool.onPress?.(point, uv),
        undefined,
      ),
      onDown: guardCallback(
        owner,
        "pick-drag down",
        (rgb: readonly [number, number, number], point: CanvasPoint, uv: FrameUv | null) =>
          tool.onDown?.(rgb, point, uv),
        undefined,
      ),
      onMove: guardCallback(
        owner,
        "pick-drag move",
        (point: CanvasPoint, uv: FrameUv | null) => tool.onMove?.(point, uv),
        undefined,
      ),
      onUp: guardCallback(owner, "pick-drag up", () => tool.onUp?.(), undefined),
    };
    guardedPickDrags.set(tool, g);
  }
  return g;
}

export function DevelopCanvas({
  photo,
  zoom,
  onZoomChange,
}: {
  photo: CatalogPhoto;
  zoom: number | null;
  onZoomChange: (zoom: number | null) => void;
}) {
  const t = useT();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // The crossfade overlay over the canvas: the renderer fades one tier of the photo
  // into the next on it, and a discrete edit or the Presets hover into its look.
  const fadeCanvasRef = useRef<HTMLCanvasElement>(null);
  const {
    supported,
    availability,
    availabilityReason,
    status,
    statusLoading,
    fullPending,
    renderStalled,
    adjustmentPending,
    overflowedStages,
    width,
    height,
    bufferWindow,
    wholeWidth,
    wholeHeight,
    bufferCrop,
    sourceWidth,
    sourceHeight,
    setViewport,
    pictureCanvas,
  } = useDevelopRenderer(canvasRef, photo, fadeCanvasRef);
  const processingStages = useRegistry((s) => s.processingStages);
  const notice = overflowNotice(t, overflowedStages, processingStages);
  const stalled = availability !== "starting" && availability !== "ready";
  // The thin bar along the frame's top: the full image still coming, once that has
  // lasted, or a render that has had no frame for a while (which has waited already).
  // It also shows while an adjustment's first use is still getting ready.
  const imageComing = useDelayedFlag(fullPending) || renderStalled;
  const adjustmentComing = useDelayedFlag(adjustmentPending);
  const shownStatus = useMemo(
    () => (statusLoading ? <LoadingDots label={t("develop.loading")} /> : status),
    [status, statusLoading, t],
  );
  const noWebGL2 = useGraphics((s) => s.webgl2 === "no");
  const graphicsReason = useGraphics((s) => s.reason);
  useEffect(() => {
    if (stalled) probeGraphics();
  }, [stalled]);

  // Geometry of the displayed image + a nonce that bumps on any view change, so
  // extension overlays (e.g. before/after) can align and refresh. Generic: core
  // doesn't know what's mounted into the develop-canvas-overlay slot.
  const [overlayRect, setOverlayRect] = useState<OverlayRect | null>(null);
  const [overlayImageRect, setOverlayImageRect] = useState<OverlayRect | null>(null);
  const [overlayNonce, setOverlayNonce] = useState(0);
  // Where the pixels last showed and where the whole image sits, in the viewport's
  // own CSS px, and its size.
  const layoutRef = useRef<{ visible: OverlayRect; image: OverlayRect; frame: { w: number; h: number } } | null>(
    null,
  );
  const sameRect = (a: OverlayRect | null, r: OverlayRect) =>
    !!a && a.x === r.x && a.y === r.y && a.w === r.w && a.h === r.h;
  const handleLayout = useCallback(
    (r: OverlayRect, image: OverlayRect, frame: { w: number; h: number }) => {
      layoutRef.current = { visible: r, image, frame };
      setOverlayRect((prev) => (sameRect(prev, r) ? prev : r));
      setOverlayImageRect((prev) => (sameRect(prev, image) ? prev : image));
      setOverlayNonce((n) => n + 1);
    },
    [],
  );

  // DevelopStage builds this view anew for every photo, so the picture on screen is
  // handed to the next view as this one goes, and the one the view before left is
  // shown until this photo's first picture (canvas-handover.ts). Layout effects: the
  // view going away and the one coming run theirs in the same commit, before paint.
  const handoverRef = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const handover = handoverRef.current;
    if (handover) takeHandover(handover);
    return () => {
      if (handover) releaseHandover(handover);
      const picture = pictureCanvas();
      const layout = layoutRef.current;
      if (!picture || !layout) return;
      const { colorAssessment: assessing } = useDevelopStore.getState();
      const { assessBorderPct: border } = useSettings.getState();
      leavePicture({
        canvas: picture,
        rect: layout.visible,
        mat: assessing ? assessMatPx(layout.frame.w, layout.frame.h, border / 100) : 0,
      });
    };
  }, [pictureCanvas]);

  // Shift+wheel over the photo resizes a held brush, ahead of the wheel zoom.
  const frameRef = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const onWheel = brushWheel();
    el.addEventListener("wheel", onWheel, { capture: true, passive: false });
    return () => el.removeEventListener("wheel", onWheel, { capture: true });
  }, []);

  const openZoom = useSettings((s) => s.developOpenZoom);
  // The view held for this photo over a reopen of the project, which it opens at.
  const [heldView] = useState(() => heldDevelopView(photo.id));
  useEffect(() => holdDevelopView(null), []);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  useEffect(
    () =>
      showDevelopView((): DevelopView => {
        const shown = zoomRef.current;
        const image = layoutRef.current?.image;
        const frame = layoutRef.current?.frame;
        if (shown === null || !image || !frame || image.w <= 0 || image.h <= 0)
          return { photoId: photo.id, zoom: shown, centre: null };
        return {
          photoId: photo.id,
          zoom: shown,
          centre: { x: (frame.w / 2 - image.x) / image.w, y: (frame.h / 2 - image.y) / image.h },
        };
      }),
    [photo.id],
  );
  const maxZoom = useSettings((s) => s.developMaxZoom);
  // Dynamic mode measures the zoom in the photo's own pixels (the decoded frame's size
  // over the source's) only where native detail can reach them; elsewhere 100% would
  // be an upscale of the source.
  const dynamicDetail = useSettings((s) => s.developDynamicDetail);
  const logicalScale = useDevelopStore(({ sourceSize: s }) =>
    dynamicDetail && nativeDetailCapable(photo, s) ? s.fullWidth / s.width : 1,
  );
  const assessBorderPct = useSettings((s) => s.assessBorderPct);
  // An extension's on-image tool holding the canvas (canvas-tool.ts): crop mode,
  // Guided Upright's lines.
  const canvasTool = useCanvasToolStore((s) => s.held?.tool ?? null);
  const canvasToolOwner = useCanvasToolStore((s) => s.held?.owner ?? null);
  const canvasToolKey =
    canvasTool && canvasToolOwner ? boundaryKey(canvasToolOwner, canvasTool.overlay) : undefined;
  const colorAssessment = useDevelopStore((s) => s.colorAssessment);
  // While a pan/zoom gesture key is held, force the extension-overlay slot
  // click-through (global passthrough — see canvas-gesture + ViewportImage).
  const overlayPassthrough = useCanvasGesture((s) => s.zoomGesture);
  const pickDrag = usePickDragStore((s) => s.held?.tool ?? null);
  const pickDragOwner = usePickDragStore((s) => s.held?.owner ?? null);

  // The eyedropper's convergence loop and extensions probe by canvas point
  // (canvas-probe.ts).
  useEffect(
    () =>
      lendCanvasProbe(({ x, y }) =>
        width > 0 && height > 0 ? getRenderBridge().probe(x / width, y / height, "output") : Promise.resolve(null),
      ),
    [width, height],
  );

  // An extension's pick-drag tool (pick-drag.ts): the press, then the colour the
  // view shows there, then the drag. A probe answers after the press that
  // asked, so its colour is used only while that press is still the latest. A
  // press already released by then still lands, as a press and its release.
  const pickPress = useRef<{ released: boolean } | null>(null);
  const pickDragging = useRef(false);
  const onPickDrag = useMemo(() => {
    if (!pickDrag || !pickDragOwner || canvasTool) return null;
    const tool = guardedPickDrag(pickDragOwner, pickDrag);
    // The linear colour the output stage gives the buffer pixel (bx, by), read from
    // the worker's live frame; null when it has none.
    const probeOutput = (bx: number, by: number) =>
      width > 0 && height > 0
        ? getRenderBridge().probe(bx / width, by / height, "output")
        : Promise.resolve(null);
    // The buffer is the frame captures render, so its share is the frame's UV.
    const uvOf = (bx: number, by: number): FrameUv | null =>
      width > 0 && height > 0 ? { x: bx / width, y: by / height } : null;
    return {
      onDown: async (bx: number, by: number) => {
        const press = { released: false };
        pickPress.current = press;
        const uv = uvOf(bx, by);
        tool.onPress({ x: bx, y: by }, uv);
        if (!pickDrag.onDown) return;
        const rgb = await probeOutput(bx, by).catch(() => null);
        if (!rgb || !pickDrag.onDown || press !== pickPress.current) return;
        tool.onDown(shownColour(rgb), { x: bx, y: by }, uv);
        if (press.released) tool.onUp();
        else pickDragging.current = true;
      },
      onMove: (bx: number, by: number) => {
        if (pickDragging.current) tool.onMove({ x: bx, y: by }, uvOf(bx, by));
      },
      onUp: () => {
        if (pickPress.current) pickPress.current.released = true;
        if (!pickDragging.current) return;
        pickDragging.current = false;
        tool.onUp();
      },
    };
  }, [pickDrag, pickDragOwner, canvasTool, width, height]);

  // Use the real decoded source aspect (upright) when available, so aspect-locked
  // crops match the pixels on screen even when stored metadata is transposed by
  // a decode path that orients differently (see use-develop-renderer). Falls back
  // to metadata until the first frame decodes.
  const imageAspect =
    sourceWidth > 0 && sourceHeight > 0
      ? sourceWidth / sourceHeight
      : photo.height > 0
        ? photo.width / photo.height
        : 1;

  // The photo's geometry as the geometry stage derives it (photo-geometry.ts): the
  // crop, and the transformed image to the source and back. Read in the selector,
  // so a params change that leaves the geometry be hands back the same object;
  // re-read on every render too, so installing Crop & Straighten (processingStages
  // above) maps through it at once.
  const geometry = useDevelopStore((s) => photoGeometry(s.params, imageAspect));
  const crop = geometry.region;
  const invRaw = geometry.inverse;
  const forwardRaw = geometry.forward;

  // Mapping helpers handed to develop-canvas-overlay extensions, so interactive
  // marks anchored to the image stay correct through zoom/pan/crop/straighten —
  // the same source-UV <-> screen mapping the built-in mask/heal overlay uses.
  const overlayState = useMemo(() => {
    const ir = overlayImageRect;
    if (!ir) {
      return {
        rect: overlayRect, imageRect: null, nonce: overlayNonce,
        toScreen: null, toImage: null, radiusToScreen: null, radiusToImage: null,
        region: null, imageAspect, zoomScale: logicalScale,
      };
    }
    // Through the region the canvas shows: crop mode shows the whole image past the
    // crop, and a slow frame can still show the one before.
    const shown = bufferCrop ?? crop;
    return {
      rect: overlayRect,
      imageRect: ir,
      nonce: overlayNonce,
      region: shown,
      imageAspect,
      zoomScale: logicalScale,
      toScreen: (u: number, v: number) => {
        const t = mat3Apply(forwardRaw, u, v);
        const ox = (t.x - shown.x) / shown.width;
        const oy = (t.y - shown.y) / shown.height;
        return { x: ir.x + ox * ir.w, y: ir.y + oy * ir.h };
      },
      toImage: (px: number, py: number) => {
        const ox = (px - ir.x) / ir.w;
        const oy = (py - ir.y) / ir.h;
        return mat3Apply(invRaw, shown.x + ox * shown.width, shown.y + oy * shown.height);
      },
      radiusToScreen: (r: number) => (r / shown.height) * ir.h,
      radiusToImage: (px: number) => (px / ir.h) * shown.height,
    };
  }, [overlayRect, overlayImageRect, overlayNonce, crop, bufferCrop, geometry, imageAspect, logicalScale]);

  const toolOverlay = useMemo(
    () =>
      canvasTool && canvasToolOwner
        ? (rect: OverlayRect) => (
            <DevelopOverlayProvider value={overlayState}>
              <ErrorBoundary
                key={canvasToolKey}
                part="canvasTool"
                id={canvasToolOwner}
                className="text-[11px] text-danger"
              >
                <canvasTool.overlay rect={rect} />
              </ErrorBoundary>
            </DevelopOverlayProvider>
          )
        : undefined,
    [canvasTool, canvasToolOwner, canvasToolKey, overlayState],
  );

  if (!supported) {
    return (
      <div className="flex flex-col items-center gap-2 text-center text-text-muted">
        {photo.thumbnailUrl && (
          <img
            src={photo.thumbnailUrl}
            alt={photo.filename}
            className="max-h-[calc(80vh/var(--sl-ui-scale,1))] max-w-full object-contain opacity-80"
          />
        )}
        <p className="text-xs">{t("develop.cantShowEdits")}</p>
        {availabilityReason && <p className="text-[10px]">{t("develop.reason", { reason: availabilityReason })}</p>}
      </div>
    );
  }

  return (
    <div ref={frameRef} className="relative h-full w-full">
    {stalled && (
      <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
        <div className="max-w-md rounded bg-surface-2 px-3 py-2 text-center text-xs text-text-muted">
          {noWebGL2 ? (
            <>
              <p className="break-words" title={graphicsUnavailableDetail(t, graphicsReason)}>
                {t("graphics.unavailable")}
              </p>
              <p className="mt-1 text-[10px]">{t("graphics.stillWorks")}</p>
            </>
          ) : (
            <>
              <p>
                {availability === "failed"
                  ? t("develop.engine.failed")
                  : availability === "unresponsive"
                    ? t("develop.engine.unresponsive")
                    : availability === "lost"
                      ? t("develop.engine.lost")
                      : t("develop.engine.retrying")}
              </p>
              {availabilityReason && (
                <p className="mt-1 break-words text-[10px]">{t("develop.reason", { reason: availabilityReason })}</p>
              )}
            </>
          )}
        </div>
      </div>
    )}
    {(imageComing || adjustmentComing) && (
      <div
        role="progressbar"
        aria-label={t(imageComing ? "develop.loadingFull" : "develop.gettingReady")}
        className="sl-enter-fade pointer-events-none absolute inset-x-0 top-0 z-10 h-0.5 overflow-hidden"
      >
        <div className="sl-indeterminate absolute inset-y-0 w-1/3 bg-slider-fill" />
      </div>
    )}
    {notice && (
      <div className="pointer-events-none absolute inset-x-0 top-2 z-10 flex justify-center">
        <p className="rounded bg-surface-2 px-3 py-2 text-xs text-text-muted">{notice}</p>
      </div>
    )}
    <ViewportImage
      canvasRef={canvasRef}
      fadeCanvasRef={fadeCanvasRef}
      bufferWidth={width}
      bufferHeight={height}
      bufferWindow={bufferWindow}
      imageWidth={wholeWidth}
      imageHeight={wholeHeight}
      zoom={zoom}
      onZoomChange={onZoomChange}
      logicalScale={logicalScale}
      onViewport={setViewport}
      onLayout={handleLayout}
      colorAssessment={colorAssessment}
      assessBorder={assessBorderPct / 100}
      status={shownStatus}
      resetKey={photo.id}
      initialZoom={heldView ? heldView.zoom : openZoom === "100" ? 1 : null}
      initialCentre={heldView?.centre}
      maxZoom={maxZoom}
      overlayKey={canvasToolKey}
      overlayZoomable={!!canvasTool?.zoomable}
      onPickDrag={onPickDrag}
      overlay={toolOverlay}
    />
      {/* The photo before, where it showed, until this photo's first picture. Placed
          and sized by canvas-handover; hidden until then. */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <canvas
          ref={handoverRef}
          data-handover=""
          aria-hidden
          style={{ position: "absolute", display: "none", pointerEvents: "none" }}
        />
      </div>
      {/* Extension overlay layer (e.g. before/after split). Click-through by
          default; interactive children opt back in via pointerEvents. While a
          zoom-gesture key (Ctrl/⌘/Space) is held, the whole subtree is forced
          click-through so pan/zoom underneath works under ANY extension overlay
          — the global passthrough trait, so extensions don't each re-implement it.
          A held canvas tool's overlay stacks above this layer (ViewportImage). */}
      <DevelopOverlayProvider value={overlayState}>
        <div
          className={
            overlayPassthrough
              ? "canvas-overlay-passthrough absolute inset-0"
              : "pointer-events-none absolute inset-0"
          }
        >
          <Slot name="develop-canvas-overlay" />
        </div>
      </DevelopOverlayProvider>
    </div>
  );
}
