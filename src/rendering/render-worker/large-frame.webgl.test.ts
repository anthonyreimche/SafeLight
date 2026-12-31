// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Frames past what Chromium gives a canvas (5760² pixels) come out whole: one an
// extension asks for at that size, from the thumbnail renderer, at the size asked
// for, and the live view's, drawn a little smaller, which is all it is shown at.

import { afterEach, describe, expect, it, vi } from "vitest";
import { CURRENT_PROCESS_VERSION, LEGACY_PROCESS_VERSION, normalizeParams, type DevelopParams } from "@/catalog/types";
import { BUILTIN_RESOLVED } from "@/extensions/pipelines";
import type { WorkerRequest, WorkerResponse } from "../render-protocol";
import { LARGE, WHOLE, cornersOf, largePicture } from "../webgl/large-frame.test-support";
import { WebGLRenderer } from "../webgl/renderer";
import { captureHandlers } from "./capture";
import { initialState, type WorkerContext } from "./context";
import { thumbnailHandlers } from "./thumbnails";

const PARAMS = normalizeParams({ processVersion: CURRENT_PROCESS_VERSION });

let release: (() => void)[] = [];
afterEach(() => {
  for (const free of release) free();
  release = [];
  vi.restoreAllMocks();
});

function workerContext(): { ctx: WorkerContext; answers: WorkerResponse[] } {
  const answers: WorkerResponse[] = [];
  const ctx: WorkerContext = {
    state: initialState(),
    respond: (msg) => void answers.push(msg),
    setBag: (target, bag) => target.setContributedParams(bag),
  };
  release.push(() => {
    ctx.state.thumbRenderer?.dispose();
    ctx.state.thumbCanvas?.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
  });
  return { ctx, answers };
}

type Asked = Extract<WorkerRequest, { cmd: "renderThumbnail" }>;

async function frameOf(params: DevelopParams, size = LARGE): Promise<WorkerResponse> {
  const { ctx, answers } = workerContext();
  const request: Asked = {
    cmd: "renderThumbnail",
    requestId: "large",
    image: { kind: "bitmap", bitmap: largePicture(size).transferToImageBitmap() },
    params,
    derived: {},
    asShotTemperature: 6500,
    maxEdge: Infinity,
    contributedParams: {},
    pipeline: BUILTIN_RESOLVED,
    lossless: true,
  };
  thumbnailHandlers(ctx).renderThumbnail(request);
  return vi.waitFor(
    () => {
      if (answers.length === 0) throw new Error("no answer");
      return answers[answers.length - 1];
    },
    { timeout: 60_000 },
  );
}

async function pictureIn(answer: WorkerResponse) {
  if (answer.type !== "thumbnail") throw new Error(JSON.stringify(answer));
  const bitmap = await createImageBitmap(answer.blob);
  release.push(() => bitmap.close());
  return { width: bitmap.width, height: bitmap.height, corners: cornersOf(bitmap) };
}

describe("a frame an extension asks for past the largest canvas", { timeout: 120_000 }, () => {
  it.each([["the current version", PARAMS], ["an older one", normalizeParams({ processVersion: LEGACY_PROCESS_VERSION })]])("is whole, at its size, on %s", async (_name, params) => {
    expect(await pictureIn(await frameOf(params))).toEqual({ ...LARGE, corners: WHOLE });
  });

  it("is refused, with its size, when it can't be drawn beside the canvas either", async () => {
    vi.spyOn(WebGLRenderer.prototype, "captureCodes16").mockReturnValue(null);
    expect(await frameOf(PARAMS)).toEqual({ type: "thumbnailTooLarge", requestId: "large", ...LARGE });
  });

  it("is drawn on the canvas, as ever, while that holds it", async () => {
    const beside = vi.spyOn(WebGLRenderer.prototype, "captureCodes16");
    const size = { width: 800, height: 420 };
    expect(await pictureIn(await frameOf(PARAMS, size))).toEqual({ ...size, corners: WHOLE });
    expect(beside).not.toHaveBeenCalled();
  });
});

describe("the live view past the largest canvas", { timeout: 120_000 }, () => {
  function liveView() {
    const canvas = new OffscreenCanvas(1, 1);
    const renderer = new WebGLRenderer(canvas, { fitCanvas: true });
    release.push(() => {
      renderer.dispose();
      canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
    });
    renderer.setImage(largePicture().transferToImageBitmap(), Infinity);
    renderer.setParams(PARAMS, {});
    return { canvas, renderer };
  }

  it("draws the whole photo, a little smaller, at the photo's shape", () => {
    const { canvas, renderer } = liveView();
    renderer.render();
    expect(renderer.canvasHoldsFrame).toBe(true);
    expect(cornersOf(canvas)).toEqual(WHOLE);
    expect(canvas.width).toBeGreaterThan(7900);
    expect(canvas.width / canvas.height).toBeCloseTo(LARGE.width / LARGE.height, 2);
    // Zoom and overlays count in the photo's own pixels.
    expect([renderer.wholeWidth, renderer.wholeHeight]).toEqual([LARGE.width, LARGE.height]);
  });

  it("keeps its buffer from frame to frame", () => {
    const { canvas, renderer } = liveView();
    renderer.render();
    const sized = vi.spyOn(canvas, "width", "set");
    renderer.setParams({ ...PARAMS, exposure: 0.1 }, {});
    renderer.render();
    expect(sized).not.toHaveBeenCalled();
  });

  it("measures and captures the whole photo", () => {
    const { canvas, renderer } = liveView();
    const { ctx, answers } = workerContext();
    Object.assign(ctx.state, { canvas, renderer, lastParams: PARAMS });
    captureHandlers(ctx).capture({ cmd: "capture", reqId: 1, params: PARAMS, derived: {}, pipeline: BUILTIN_RESOLVED });
    const [captured] = answers;
    if (captured?.type !== "captured") throw new Error("nothing was captured");
    release.push(() => captured.bitmap.close());
    expect(cornersOf(captured.bitmap)).toEqual(WHOLE);
    expect(renderer.readFloatFrame("pre-output", 4000)).toMatchObject({ width: 4000, height: 2100 });
  });
});
