// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Captures and read-backs from the develop renderer: frames drawn with other
// params (extensions measure them), float frames, the source sample, probes and
// Upright's downscale. Each is answered by its reqId whatever happens: the
// generic "error" carries none, so the awaiting promise would hang. One whose
// programs aren't built yet waits for them (waiting-frames.ts), then is drawn as
// the view stood when it was asked for.

import type { DevelopParams } from "@/catalog/types";
import type { ResolvedPipeline } from "@/extensions/pipelines";
import { withPipeline } from "@/extensions/pipelines";
import type { FloatFrame, StageSource } from "../float-frame";
import { blankBitmap } from "../render-bridge/requests";
import type { RegionPixels } from "../region-capture";
import type { SourceSample } from "../source-sample";
import type { SourceRead } from "../webgl/source-read";
import type { FrameMeasure, WebGLRenderer } from "../webgl/renderer";
import {
  bindLiveView,
  messageOf,
  showScreen,
  type HandlersFor,
  type LiveViewport,
  type WorkerContext,
} from "./context";
import { drawOnceBuilt, waitOn } from "./waiting-frames";

// A capture's values drawn over the region the live view shows, which is what a
// capture is aligned to: crop mode widens the view past the crop to the whole image,
// and the params an extension hands over carry the crop itself. The region is the
// geometry stage's derived value (geometry.ts).
function inLiveRegion(
  live: WebGLRenderer,
  lastDerived: Record<string, unknown>,
  derived: Record<string, unknown>,
): Record<string, unknown> {
  const keys = live.geometryKeys;
  if (!keys || !(keys.region in lastDerived)) return derived;
  return { ...derived, [keys.region]: lastDerived[keys.region] };
}

/** What a capture draws: its params, pipeline and whole bag, over the view as it
 *  stood when the capture was asked for. */
interface CaptureView {
  params: DevelopParams;
  derived: Record<string, unknown>;
  pipeline: ResolvedPipeline;
  bag: Record<string, unknown>;
  viewport: LiveViewport;
}

function viewOf(
  { state }: WorkerContext,
  live: WebGLRenderer,
  capture: Pick<CaptureView, "params" | "derived" | "pipeline"> & { bagPatch?: Record<string, unknown> },
): CaptureView {
  const { params, pipeline, bagPatch } = capture;
  const bag = bagPatch === undefined ? state.latestParamBag : { ...state.latestParamBag, ...bagPatch };
  return { params, derived: inLiveRegion(live, state.lastDerived, capture.derived), pipeline, bag, viewport: state.viewport };
}

// Runs `use` with a capture's view on the live renderer, then gives the renderer
// back what its next render binds.
function withView<T>({ state, setBag }: WorkerContext, live: WebGLRenderer, view: CaptureView, use: () => T): T {
  const ownBag = view.bag !== state.latestParamBag;
  const moved = view.viewport !== state.viewport;
  const show = ({ roi, outW, outH }: LiveViewport) => live.setViewport(roi, outW, outH);
  try {
    if (ownBag) setBag(live, view.bag);
    if (moved) show(view.viewport);
    return withPipeline(live, view.pipeline, state.latestPipeline, () => {
      live.setParams(view.params, view.derived);
      return use();
    });
  } finally {
    if (ownBag) setBag(live, state.latestParamBag);
    if (moved) show(state.viewport);
    if (state.lastParams) live.setParams(state.lastParams, state.lastDerived);
  }
}

// Draws a capture in the view withView has set, on the screen when `shown`;
// extensions measure captures, so they stay sRGB and unproofed unless one asks for
// the frame as it is shown. liveStateStale has a readback before the next live
// render draw that first.
function drawCapture<T>({ state }: WorkerContext, live: WebGLRenderer, shown: boolean, draw: () => T): T {
  showScreen(state, live, shown);
  try {
    return draw();
  } finally {
    showScreen(state, live, true);
    state.liveStateStale = true;
  }
}

/** How a capture or a read ends: with what it drew, or none when it threw, the
 *  renderer went or the live view left the photo. */
interface Ending<T> {
  answer(result: T | null): void;
  /** Answers one that threw. By default the error is logged under `what` and
   *  the answer is none. */
  fail?(err: unknown): void;
  what: string;
}

const BUILDING = Symbol("building");

// Answers with what `draw` drew, unless it says its programs are still building.
function settle<T>({ answer, fail, what }: Ending<T>, draw: () => T | typeof BUILDING): "answered" | "building" {
  let result: T | typeof BUILDING;
  try {
    result = draw();
  } catch (err) {
    if (fail) {
      fail(err);
    } else {
      console.error(`[render-worker] ${what} failed:`, err);
      answer(null);
    }
    return "answered";
  }
  if (result === BUILDING) return "building";
  answer(result);
  return "answered";
}

interface Capture<T> extends Ending<T> {
  view: CaptureView;
  measure?: FrameMeasure;
  draw(): T;
  /** Whether it is drawn as the live view leaves its photo, waiting for what it
   *  lacks, rather than answered with none. */
  drawnOnLeave?: boolean;
}

function captureOnceBuilt<T>(ctx: WorkerContext, live: WebGLRenderer, capture: Capture<T>): void {
  const { view, measure, draw } = capture;
  drawOnceBuilt(ctx, {
    attempt() {
      if (ctx.state.renderer !== live) {
        capture.answer(null);
        return "answered";
      }
      const ended = settle(capture, () =>
        withView(ctx, live, view, () => (live.frameBuilding(measure) ? BUILDING : draw())),
      );
      return ended === "building" ? waitOn(live) : ended;
    },
    leavePhoto() {
      if (capture.drawnOnLeave) settle(capture, () => withView(ctx, live, view, draw));
      else capture.answer(null);
    },
  });
}

interface Read<T> extends Ending<T> {
  measure?: FrameMeasure;
  /** `waited`: the live renderer has drawn no frame of the view it is asked of. */
  read(live: WebGLRenderer, waited: boolean): T;
}

// Reads the live view as it stands: at once, or when its programs are still
// building, from a frame of the view as it was when asked.
function readOnceBuilt<T>(ctx: WorkerContext, live: WebGLRenderer | null, asked: Read<T>): void {
  const { state } = ctx;
  if (!live) {
    asked.answer(null);
    return;
  }
  const { lastParams: params, lastDerived: derived, latestPipeline: pipeline } = state;
  if (!params || !live.frameBuilding(asked.measure)) {
    settle(asked, () => asked.read(live, false));
    return;
  }
  const draw = (): T => drawCapture(ctx, live, true, () => asked.read(live, true));
  captureOnceBuilt(ctx, live, { ...asked, view: viewOf(ctx, live, { params, derived, pipeline }), draw });
}

type CaptureCmd = "capture" | "captureFloat" | "captureStageSource" | "readSourceSample" | "readSource" | "probe" | "captureRegion" | "readDevelopedPixels";

export function captureHandlers(ctx: WorkerContext): HandlersFor<CaptureCmd> {
  const { state, respond } = ctx;
  // Between photos the bound source is the last photo's, so nothing is read from it.
  const liveOnPhoto = (): WebGLRenderer | null => (state.awaitingSource ? null : state.renderer);
  return {
    capture(msg) {
      // Render `params` with their photo's pipeline to a detached bitmap
      // without touching the display canvas the main thread blits from.
      // transferToImageBitmap() resets the offscreen, so the next live
      // render() repaints it, with what withView puts back.
      const { reqId } = msg;
      const { renderer: live, canvas: target } = state;
      const shown = msg.asShown === true;
      const answer = (captured: ImageBitmap | null): void => {
        const bitmap = captured ?? blankBitmap();
        respond({ type: "captured", reqId, bitmap }, [bitmap]);
      };
      if (!live || !target) {
        answer(null);
        return;
      }
      captureOnceBuilt(ctx, live, {
        view: viewOf(ctx, live, msg),
        draw: () =>
          drawCapture(ctx, live, shown, () => {
            // Only a frame drawn over the canvas keeps what the view draws for
            // the eye; a measured one would carry it into its numbers.
            live.render({ viewOverlays: shown, whole: true });
            return target.transferToImageBitmap();
          }),
        answer,
        what: "capture",
        drawnOnLeave: true,
      });
    },

    captureFloat(msg) {
      const { reqId, point, space, stage, maxEdge } = msg;
      const live = liveOnPhoto();
      const answer = (read: ReturnType<WebGLRenderer["readFloatFrame"]>): void => {
        const frame: FloatFrame | null = read && { ...read, space, point, ...(stage === undefined ? {} : { stage }) };
        respond({ type: "capturedFloat", reqId, frame }, frame ? [frame.data.buffer] : undefined);
      };
      if (!live) {
        answer(null);
        return;
      }
      captureOnceBuilt(ctx, live, {
        view: viewOf(ctx, live, msg),
        measure: { measure: point, stage },
        draw: () => drawCapture(ctx, live, false, () => live.readFloatFrame(point, maxEdge, space, stage)),
        answer,
        what: "float capture",
      });
    },

    captureStageSource(msg) {
      const { reqId, stage, maxEdge } = msg;
      const live = liveOnPhoto();
      const answer = (source: StageSource | null): void =>
        respond({ type: "capturedStageSource", reqId, source }, source ? [source.data.buffer] : undefined);
      if (!live) {
        answer(null);
        return;
      }
      captureOnceBuilt(ctx, live, {
        view: viewOf(ctx, live, msg),
        measure: { measure: "stage-source", stage },
        draw: () => drawCapture(ctx, live, false, () => live.readStageSource(stage, maxEdge)),
        answer,
        what: "stage source capture",
      });
    },

    readSourceSample(msg) {
      let sample: SourceSample | null = null;
      const live = liveOnPhoto();
      if (live) {
        try {
          sample = live.readSourceSample();
        } catch (err) {
          console.error("[render-worker] source sample failed:", err);
        }
      }
      respond({ type: "sourceSample", reqId: msg.reqId, sample }, sample ? [sample.data.buffer] : undefined);
    },

    readSource(msg) {
      const { reqId, rect, maxEdge } = msg;
      const live = liveOnPhoto();
      readOnceBuilt(ctx, live, {
        read(live) {
          // Stages redraw the source as a frame is drawn, so one is drawn for
          // what the view holds now.
          live.render({ whole: true });
          state.liveStateStale = true;
          return live.readSource(rect, maxEdge);
        },
        answer: (read: SourceRead | null) => respond({ type: "sourceRead", reqId, read }, read ? [read.data.buffer] : undefined),
        what: "source read",
      });
    },

    probe(msg) {
      // The probe binds the live frame's program again itself, so a readback
      // after it needs no redraw.
      const { reqId, u, v, point } = msg;
      const answer = (rgb: [number, number, number] | null): void => respond({ type: "probed", reqId, rgb });
      readOnceBuilt(ctx, liveOnPhoto(), {
        measure: { probe: { point } },
        read(live, waited) {
          // It places its patch by the size of the frame last drawn.
          if (waited) live.render({ whole: true });
          return live.probe(u, v, point);
        },
        answer,
        what: "probe",
      });
    },

    captureRegion(msg) {
      // The patch is drawn away from the canvas and binds the live frame's state
      // again itself, so the next frame needs no redraw first.
      const { reqId } = msg;
      const answer = (region: RegionPixels | null): void =>
        respond({ type: "capturedRegion", reqId, region }, region ? [region.data.buffer] : undefined);
      readOnceBuilt(ctx, liveOnPhoto(), {
        read: (live) => live.readRegion(msg),
        answer,
        what: "region capture",
      });
    },

    readDevelopedPixels(msg) {
      // Always answered, even with no renderer or no readable pixels: the bridge's
      // promise has no timeout. A throw settles via developedPixelsError, which
      // carries the reqId.
      const { reqId, edge } = msg;
      readOnceBuilt(ctx, state.renderer, {
        read(live, waited) {
          // The view's last frame may have gone without a program built since.
          if (waited || live.programPending) state.liveStateStale = true;
          bindLiveView(ctx, live);
          const read = live.readDownscaledPixels(edge);
          return read && { data: read.data, width: read.w, height: read.h };
        },
        answer: (pixels) => respond({ type: "developedPixels", reqId, pixels }, pixels ? [pixels.data.buffer] : undefined),
        fail: (err) => respond({ type: "developedPixelsError", reqId, message: messageOf(err) }),
        what: "developed read",
      });
    },
  };
}
