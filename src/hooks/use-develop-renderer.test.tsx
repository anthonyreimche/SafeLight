// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Opening a photo in Develop shows its stored preview at once and swaps in the
// decoded source when it arrives. An edited photo's stored preview already has
// the edit in it (state/edited-thumbnail.ts), so it is drawn as it is, never
// rendered through the edit a second time: that double edit clipped every
// channel, which the histogram drew as white bars cut off at the top until the
// real source settled it. Nothing the worker renders before the photo's own
// source and edit are in place may reach the canvas or the histogram.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook } from "@testing-library/react";
import { Profiler, StrictMode, useLayoutEffect, useRef, useState } from "react";
import type { CatalogPhoto, DevelopParams, EditSnapshot, Mask } from "@/catalog/types";
import { DEFAULT_DEVELOP_PARAMS, defaultMaskAdjustments } from "@/catalog/types";
import { emitCacheEntryFilled } from "@/catalog/cache-events";
import { editFingerprint } from "@/catalog/edit-fingerprint";
import type { HistogramData } from "@/rendering/histogram";
import { denoiseBag } from "@/rendering/webgl/builtin-denoise";
import { RenderBridge, disposeRenderBridge, getRenderBridge, noteLiveStageBag } from "@/rendering/render-bridge";
import { dropStageViewValues, setStageViewValues } from "@/modules/develop/stage-view-values";
import type { WorkerRequest, WorkerResponse } from "@/rendering/render-protocol";
import { useDevelopStore } from "@/state/develop-store";
import { useMaskCoverageView } from "@/modules/develop/mask-coverage-view";
import { useCatalogStore } from "@/state/catalog-store";
import { useSettings } from "@/state/settings-store";
import { useUIStore } from "@/state/ui-store";
import { registerGridFilter, useRegistry, type RegisteredProcessingStage } from "@/extensions/registry";
import {
  useDisabledExtensions,
  useExternalPluginsSettled,
  useInstalledPlugins,
  useRunningPlugins,
} from "@/extensions/loader";
import { setExtensionName } from "@/extensions/param-registry";
import { dropInputProfiles, registerInputProfiles } from "@/catalog/input-profiles";
import { forgetCallbackFailures } from "@/extensions/guard";
import { NO_FILTER } from "@/modules/library/visible-photos";
import {
  loadPhotoImage,
  photoSourceKey,
  refreshStaleSource,
  type DecodedImage,
  type Fallback,
} from "@/catalog/load-image";
import { LIBRAW_PLACES, startLibRawPlaces, stopFakeLibRaw, type HeldPlace } from "@/raw/fake-libraw.test-support";
import { whiteBalanceStepFromLinear } from "@/rendering/auto-adjust";
import { encodePerceptual } from "@/rendering/stage-space";
import { setCanvasTool } from "@/modules/develop/canvas-tool";
import { ViewportImage, assessMatPx } from "@/ui/ViewportImage";
import type { ImageWindow } from "@/ui/viewport-view";
import { endHandover } from "@/ui/canvas-handover";
import { DevelopCanvas } from "@/modules/develop/DevelopCanvas";
import { tEnglish } from "@/i18n";
import { useGraphics } from "@/state/graphics-store";
import { DevelopStage } from "@/modules/develop/DevelopStage";
import { ProofToggle } from "@/modules/develop/view-toggles";
import { setPickDrag, usePickDragStore, type PickDragTool } from "@/modules/develop/pick-drag";
import { autoAdjust } from "@/hooks/use-auto-adjust";
import { prefetchNeighbors } from "./develop-sources";
import { useDevelopRenderer, useTierLabel } from "./use-develop-renderer";
import type { DevelopTier } from "./use-develop-renderer";

// Pass-through, so the options each load is asked with can be read back.
/** The Develop module's view as its extension draws it: core's stage holding
 *  the zoom, and the status bar's Proof toggle. */
function DevelopModule() {
  const [zoom, setZoom] = useState<number | null>(null);
  return (
    <>
      <DevelopStage zoom={zoom} onZoomChange={setZoom} />
      <ProofToggle />
    </>
  );
}

vi.mock("./develop-sources", async (importOriginal) => {
  const real = await importOriginal<typeof import("./develop-sources")>();
  return { ...real, prefetchNeighbors: vi.fn(real.prefetchNeighbors) };
});

vi.mock("@/catalog/load-image", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/catalog/load-image")>();
  return {
    ...real,
    loadPhotoImage: vi.fn(real.loadPhotoImage),
    refreshStaleSource: vi.fn(real.refreshStaleSource),
  };
});

// The decode pool's instances are only tokens handed round here.
// The live bag the providers of stage texture variants are told, watched as it goes.
vi.mock("@/rendering/render-bridge", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/rendering/render-bridge")>();
  return { ...real, noteLiveStageBag: vi.fn(real.noteLiveStageBag) };
});

type Render = Extract<WorkerRequest, { cmd: "render" }>;
type Frame = Extract<WorkerResponse, { type: "frame" }>;
type FrameSource = Pick<Frame, "sourceWidth" | "sourceHeight" | "sourceGen">;
type SourceImage = Extract<WorkerRequest, { cmd: "setImage" }>["image"];

// Like the worker, answers frameSkipped, in the order posted, to each render it has
// nothing to draw from: after clearSource, until a source is set, uploaded and bound,
// or bound from the cache. The renders it could draw are the test's to answer, and the
// bridge sends the next only once the one in flight is answered. `holding` keeps the
// worker's own answers back until `release()`. Each source it is handed gets the next
// number, and a render it could draw is drawn from the source it holds when it comes.
// A source it can't take is numbered too, answered sourceError, and leaves it nothing
// to draw from. Like the renderer, after an upload that doesn't bind (a neighbour decoded
// ahead) it binds back only a source it held under a key: one set with setImage leaves
// the upload bound in its place, and frames draw from that.
class FakeWorker {
  static instances: FakeWorker[] = [];
  /** Whether bindSource finds the photo resident; the test's sourceBound reply agrees. */
  static hits = false;
  /** The size of the photo's resident source. */
  static residentSize = { width: 0, height: 0 };
  /** The ways of handing over a source that fail, as an upload that throws does. */
  static failing = new Set<"setImage" | "uploadSource">();
  /** When set, the GPU source cache by key, in place of `hits`: a main upload puts its
   *  key in, and bindSource finds what was put in. */
  static cache: Set<string> | null = null;
  /** What each probe is answered with, in order; nothing to read once they run out. */
  static probed: ([number, number, number] | null)[] = [];
  /** Under `cache`, whether each bindSource found its key, by reqId. */
  readonly bindHits = new Map<number, boolean>();
  posted: WorkerRequest[] = [];
  onmessage: ((e: MessageEvent<WorkerResponse>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  holding = false;
  private bound = false;
  /** The key the bound source is held under; null for one set with setImage. */
  private boundKey: string | null = null;
  private held: WorkerResponse[] = [];
  private answered = new Set<number>();
  private source: FrameSource = { sourceWidth: 0, sourceHeight: 0, sourceGen: 0 };
  private drawnFrom = new Map<number, FrameSource>();

  constructor() {
    FakeWorker.instances.push(this);
  }

  postMessage(msg: WorkerRequest) {
    this.posted.push(msg);
    if (msg.cmd === "clearSource") this.bound = false;
    if (msg.cmd === "setImage") this.take(msg.cmd, msg.image, null);
    if (msg.cmd === "uploadSource" && msg.target === "main" && msg.bind !== false) {
      this.take(msg.cmd, msg.image, msg.key);
    }
    if (msg.cmd === "uploadSource" && msg.target === "main" && msg.bind === false) {
      if (this.boundKey === null) this.slipIn(msg.image);
    }
    if (msg.cmd === "uploadSource" && msg.target === "main" && !FakeWorker.failing.has(msg.cmd)) {
      FakeWorker.cache?.add(msg.key);
    }
    // A bitmap posted to a worker is transferred: the main thread holds it no longer.
    if ((msg.cmd === "setImage" || msg.cmd === "uploadSource") && msg.image.kind === "bitmap") {
      msg.image.bitmap.close();
    }
    if (msg.cmd === "bindSource") {
      const hit = FakeWorker.cache ? FakeWorker.cache.has(msg.key) : FakeWorker.hits;
      this.bindHits.set(msg.reqId, hit);
      if (hit) {
        this.hold(FakeWorker.residentSize);
        this.boundKey = msg.key;
      }
    }
    if (msg.cmd === "render") {
      if (this.bound) this.drawnFrom.set(msg.seq, this.source);
      else this.skip(msg.seq);
    }
    if (msg.cmd === "probe") {
      this.answer({ type: "probed", reqId: msg.reqId, rgb: FakeWorker.probed.shift() ?? null });
    }
  }

  private take(cmd: "setImage" | "uploadSource", image: SourceImage, key: string | null) {
    if (!FakeWorker.failing.has(cmd)) {
      this.hold(image);
      this.boundKey = key;
      return;
    }
    this.bound = false;
    this.source = { ...this.source, sourceGen: this.source.sourceGen + 1 };
    const { sourceGen } = this.source;
    this.answer({ type: "sourceError", sourceGen, message: "texImage2D failed" });
  }

  /** A non-binding upload over a source held under no key stays bound: frames draw from it,
   *  numbered as the source before, since nothing told the bridge. */
  private slipIn(image: SourceImage) {
    const size = image.kind === "bitmap" ? image.bitmap : image;
    this.source = { ...this.source, sourceWidth: size.width, sourceHeight: size.height };
  }

  private hold(image: SourceImage | { width: number; height: number }) {
    const size = "kind" in image && image.kind === "bitmap" ? image.bitmap : image;
    this.bound = true;
    this.source = {
      sourceWidth: size.width,
      sourceHeight: size.height,
      sourceGen: this.source.sourceGen + 1,
    };
  }

  /** What the frame answering render `seq` says it was drawn from. */
  sourceOf(seq: number): FrameSource {
    return this.drawnFrom.get(seq) ?? { sourceWidth: 0, sourceHeight: 0, sourceGen: 0 };
  }

  private skip(seq: number) {
    this.answered.add(seq);
    this.answer({ type: "frameSkipped", seq });
  }

  private answer(msg: WorkerResponse) {
    if (this.holding) this.held.push(msg);
    else queueMicrotask(() => this.reply(msg));
  }

  /** Sends the answers held back. */
  release() {
    const held = this.held;
    this.held = [];
    for (const answer of held) this.reply(answer);
  }

  /** The render it could draw that no answer has gone to yet. */
  inFlight(): Render | undefined {
    return this.posted.find((m): m is Render => m.cmd === "render" && !this.answered.has(m.seq));
  }

  terminate() {}

  reply(msg: WorkerResponse) {
    if (msg.type === "frame" || msg.type === "frameSkipped" || msg.type === "renderError") {
      this.answered.add(msg.seq);
    }
    this.onmessage?.({ data: msg } as MessageEvent<WorkerResponse>);
  }
}

class FakeBitmap {
  /** Every bitmap made in the test; each must end up closed (or transferred). */
  static made: FakeBitmap[] = [];
  readonly width: number;
  readonly height: number;
  closed = false;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    FakeBitmap.made.push(this);
  }

  close() {
    this.closed = true;
  }
}

const THUMB = new Blob(["stored preview"], { type: "image/jpeg" });
// The stored preview decodes small; the photo's own source, its original, decodes at
// full size.
const PREVIEW_SIZE = { width: 640, height: 427 };
const SOURCE_SIZE = { width: 6000, height: 4000 };
/** The store's sourceSize for a fake worker's frame: it reports no decoded size, so the held size stands, and never a native decode. */
const held = (size: { width: number; height: number }) => ({ ...size, fullWidth: size.width, fullHeight: size.height, native: false });

/** A readable original named `name`. */
function original(name: string): FileSystemFileHandle {
  const file = new File(["original"], name);
  return { kind: "file", name, getFile: async () => file } as FileSystemFileHandle;
}

let decoded: FakeBitmap[];
let holdSource: Promise<void> | null;
/** What was drawn on the develop canvas, in order (not the fade overlay's copies). */
let drawn: unknown[];
/** A draw or clear on a canvas, with the canvas's CSS width and pixel width then. */
interface Paint {
  canvas: HTMLCanvasElement;
  op: "draw" | "clear";
  image?: unknown;
  box: string;
  width: number;
}
/** Every draw and clear on any canvas, in order. */
let paints: Paint[];
/** Every getContext call on any canvas, in order. */
let contexts: { canvas: HTMLCanvasElement; type: string; options: unknown }[];
let canvasContext: PropertyDescriptor | undefined;

function photo(over: Partial<CatalogPhoto> = {}): CatalogPhoto {
  return {
    id: "next",
    filename: "next.jpg",
    relPath: "next.jpg",
    folder: "",
    directoryHandle: null,
    fileHandle: original("next.jpg"),
    thumbnailBlob: THUMB,
    thumbnailUrl: null,
    width: 6000,
    height: 4000,
    fileSize: 1000,
    mimeType: "image/jpeg",
    rating: 0,
    colorLabel: "none",
    flag: "none",
    rotation: 0,
    keywords: [],
    dateCreated: 0,
    dateImported: 0,
    exif: {},
    // The stored preview shows the edit the store holds for the photo (beforeEach).
    previewEdit: editFingerprint(edit(0.5), {}),
    ...over,
  };
}

let status: ReturnType<typeof useDevelopRenderer> | null = null;

function Develop({ subject }: { subject: CatalogPhoto }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const fade = useRef<HTMLCanvasElement>(null);
  status = useDevelopRenderer(canvas, subject, fade);
  return (
    <>
      <canvas ref={canvas} />
      <canvas ref={fade} data-fade="" />
    </>
  );
}

const fadeCanvas = (): HTMLCanvasElement | null => document.querySelector("canvas[data-fade]");

/** The viewport's frame: jsdom lays nothing out, so every frame is 1000×800. */
class FixedFrameObserver {
  private readonly cb: ResizeObserverCallback;
  constructor(cb: ResizeObserverCallback) {
    this.cb = cb;
  }
  observe(): void {
    this.cb([{ contentRect: { width: 1000, height: 800 } }] as never, this as never);
  }
  unobserve(): void {}
  disconnect(): void {}
}

const edit = (exposure: number): DevelopParams => ({ ...DEFAULT_DEVELOP_PARAMS, exposure });

/** The develop store once photo `id`'s edit has loaded: an Original, then `steps`,
 *  with the history cursor on the last. */
function loaded(id: string, ...steps: DevelopParams[]) {
  const snapshot = (label: string, params: DevelopParams): EditSnapshot => ({
    timestamp: 0,
    label,
    params,
    paramBag: {},
  });
  const history = [
    snapshot("Original", DEFAULT_DEVELOP_PARAMS),
    ...steps.map((params) => snapshot("Edit", params)),
  ];
  return {
    photoId: id,
    params: history[history.length - 1].params,
    paramBag: {},
    history,
    historyIndex: history.length - 1,
  };
}

function histogram(): HistogramData {
  const bins = () => new Uint32Array(256).fill(9);
  return { r: bins(), g: bins(), b: bins(), luma: bins() };
}

function renderWorker(): FakeWorker {
  const worker = FakeWorker.instances.find((w) => w.posted.some((m) => m.cmd === "init"));
  if (!worker) throw new Error("no render worker");
  return worker;
}

/** Lets what is under way run on until it waits on something the test controls. It
 *  counts turns of the event loop, not time: a timer takes 15 ms on Windows, and ten
 *  in a row made this the file the whole run waited for. */
async function settle() {
  for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
}

/** jsdom's, before a test runs its frames by hand or on fake timers. */
const clockFrame = globalThis.requestAnimationFrame;

/** Until the view opened after message `from` has drawn on its first animation frame,
 *  which posts the mask overlay and a render of its own one or two screen refreshes
 *  after it mounts. Left to come when it likes, that render can be in flight when a
 *  test counts the ones an edit asks for, or put the neighbours off (whenRenderQuiet). */
async function firstFrameDrawn(worker: FakeWorker, from: number) {
  if (globalThis.requestAnimationFrame !== clockFrame) return;
  const drawn = () => worker.posted.slice(from).some((m) => m.cmd === "setMaskViz");
  await act(async () => {
    while (!drawn()) await new Promise((r) => clockFrame(r));
  });
}

/** Answers that no neighbour is on the GPU each time one is asked about, until `seen`
 *  passes. They are asked for 250 ms after the photo opened (prefetchNeighbors) and
 *  decoded 300 ms after the last render asked for (whenRenderQuiet): a busy computer
 *  takes longer over both. */
async function decodeAhead(worker: FakeWorker, seen: () => void) {
  const asked = new Set<number>();
  await act(async () => {
    await vi.waitFor(
      () => {
        for (const m of worker.posted) {
          if (m.cmd !== "hasSource" || asked.has(m.reqId)) continue;
          asked.add(m.reqId);
          worker.reply({ type: "hasSource", reqId: m.reqId, has: false });
        }
        seen();
      },
      { timeout: 4_000, interval: 5 },
    );
    await settle();
  });
}

/** Passes once the open photo's neighbours have each been uploaded or passed over. */
function neighboursDone() {
  const ahead = vi.mocked(prefetchNeighbors).mock;
  expect(ahead.settledResults.at(-1)?.type).toBe("fulfilled");
}

/** Answers every bindSource the worker hasn't answered yet: with `hit`, or with what
 *  the worker's cache holds when it has one (FakeWorker.cache). */
function answerBinds(worker: FakeWorker, hit: boolean, answered: Set<number>) {
  for (const msg of worker.posted) {
    if (msg.cmd !== "bindSource" || answered.has(msg.reqId)) continue;
    answered.add(msg.reqId);
    const found = FakeWorker.cache ? (worker.bindHits.get(msg.reqId) ?? false) : hit;
    worker.reply({ type: "sourceBound", reqId: msg.reqId, hit: found });
  }
}

/** The worker's frame for `request`, carrying the histogram it asked for, drawn for
 *  `roi` of the image (all of it when absent). */
function frameFor(request: Render, size = { width: 10, height: 10 }, roi?: ImageWindow): Frame {
  return {
    type: "frame",
    seq: request.seq,
    bitmap: new FakeBitmap(size.width, size.height),
    width: size.width,
    height: size.height,
    ...renderWorker().sourceOf(request.seq),
    ...(roi ? { roi } : {}),
    ...(request.wantHistogram ? { histogram: histogram() } : {}),
  };
}

/** The worker catching up: answers the render in flight with its frame, then each
 *  one the bridge sends after it, until none is left. */
async function answerRenders(worker: FakeWorker, size?: { width: number; height: number }) {
  await act(async () => {
    for (let request = worker.inFlight(); request; request = worker.inFlight()) {
      worker.reply(frameFor(request, size));
      await Promise.resolve();
    }
  });
}

async function open(subject: CatalogPhoto, hit = false, View = Develop, strict = false) {
  FakeWorker.hits = hit;
  const from = FakeWorker.instances.find((w) => w.posted.some((m) => m.cmd === "init"))?.posted.length ?? 0;
  const view = render(<View subject={subject} />, strict ? { wrapper: StrictMode } : undefined);
  const worker = renderWorker();
  const answered = new Set<number>();
  const progress = async () => {
    await act(async () => {
      answerBinds(worker, hit, answered);
      await settle();
      answerBinds(worker, hit, answered);
      await settle();
    });
  };
  await act(async () => {
    worker.reply({ type: "ready", pipelineFloat: true });
    await settle();
  });
  await progress();
  await firstFrameDrawn(worker, from);
  return {
    worker,
    progress,
    rerender: view.rerender,
    unmount: view.unmount,
    container: view.container,
  };
}

/** Index of the first message from `from` on that hands the develop renderer a source. */
function sourceIndex(worker: FakeWorker, hit: boolean, from = 0): number {
  return worker.posted.findIndex(
    (m, i) =>
      i >= from &&
      (hit
        ? m.cmd === "bindSource"
        : (m.cmd === "uploadSource" && m.target === "main" && m.bind !== false) ||
          m.cmd === "setImage"),
  );
}

/** The params the worker holds when it handles the message at `index`: the last whole
 *  params posted before it, with the patches posted since merged in. */
function paramsAt(worker: FakeWorker, index: number): DevelopParams | undefined {
  let held: DevelopParams | undefined;
  for (const m of worker.posted.slice(0, index)) {
    if (m.cmd === "setParams") held = m.params;
    if (m.cmd === "patchParams" && held) {
      held = { ...held, ...m.set };
      for (const key of m.remove) Reflect.deleteProperty(held, key);
    }
  }
  return held;
}

/** The stage bag the worker holds when it handles the message at `index`, built the
 *  same way from the whole bags and patches posted before it. */
function bagAt(worker: FakeWorker, index: number): Record<string, unknown> | undefined {
  let held: Record<string, unknown> | undefined;
  for (const m of worker.posted.slice(0, index)) {
    if (m.cmd === "setContributedParams") held = m.bag;
    if (m.cmd === "patchContributedParams") {
      held = { ...held, ...m.set };
      for (const key of m.remove) delete held[key];
    }
  }
  return held;
}

/** The sources handed to the develop renderer, in order: "setImage", or "upload <key>"
 *  with " bind=false" for one that doesn't bind it. */
function sourceMessages(worker: FakeWorker): string[] {
  return worker.posted.flatMap((m) => {
    if (m.cmd === "setImage") return ["setImage"];
    if (m.cmd !== "uploadSource" || m.target !== "main") return [];
    return [`upload ${m.key}${m.bind === false ? " bind=false" : ""}`];
  });
}

/** The keys of the non-binding uploads posted while the develop renderer held a source
 *  under no key, which the renderer leaves bound in that source's place. */
function uploadsOverUnkeyed(worker: FakeWorker): string[] {
  let keyed = true;
  const found: string[] = [];
  for (const m of worker.posted) {
    if (m.cmd === "setImage") keyed = false;
    if (m.cmd === "bindSource" && worker.bindHits.get(m.reqId)) keyed = true;
    if (m.cmd !== "uploadSource" || m.target !== "main") continue;
    if (m.bind !== false) keyed = true;
    else if (!keyed) found.push(m.key);
  }
  return found;
}

beforeEach(() => {
  FakeWorker.instances = [];
  FakeWorker.hits = false;
  FakeWorker.residentSize = { width: 0, height: 0 };
  FakeWorker.failing = new Set();
  FakeWorker.cache = null;
  FakeWorker.probed = [];
  // Reset, not cleared: an answer a failed test left unused would go to the next one.
  vi.mocked(loadPhotoImage).mockReset();
  vi.mocked(prefetchNeighbors).mockClear();
  decoded = [];
  holdSource = null;
  drawn = [];
  paints = [];
  contexts = [];
  FakeBitmap.made = [];
  vi.stubGlobal("Worker", FakeWorker);
  vi.stubGlobal("ImageBitmap", FakeBitmap);
  vi.stubGlobal("createImageBitmap", async () => {
    const first = decoded.length === 0;
    if (!first && holdSource) await holdSource;
    const size = first ? PREVIEW_SIZE : SOURCE_SIZE;
    const bitmap = new FakeBitmap(size.width, size.height);
    decoded.push(bitmap);
    return bitmap;
  });
  canvasContext = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "getContext");
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
    configurable: true,
    value: function getContext(this: HTMLCanvasElement, type: string, options?: unknown) {
      const canvas = this;
      contexts.push({ canvas, type, options });
      const note = (op: "draw" | "clear", image?: unknown) =>
        paints.push({ canvas, op, image, box: canvas.style.width, width: canvas.width });
      return {
        drawImage: (image: unknown) => {
          if (!canvas.hasAttribute("data-fade")) drawn.push(image);
          note("draw", image);
        },
        clearRect: () => note("clear"),
      };
    },
  });
  useExternalPluginsSettled.setState({ settled: true });
  useDevelopStore.setState({
    ...loaded("next", edit(0.5)),
    histogram: null,
    sourceSize: held({ width: 0, height: 0 }),
  });
});

// Each bitmap holds a decoded image's memory until closed: one the view drops without
// closing stays allocated until garbage collection, a few MB per photo passed.
afterEach(async () => {
  cleanup();
  await settle();
  const leaked = FakeBitmap.made.filter((b) => !b.closed);
  disposeRenderBridge();
  vi.unstubAllGlobals();
  useCatalogStore.setState({ photos: [] });
  useRegistry.setState({ gridFilters: {} });
  if (canvasContext) {
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", canvasContext);
  }
  expect(leaked).toEqual([]);
});

describe("useDevelopRenderer opening a photo", () => {
  it("tells the worker the previous source is gone before anything renders", () => {
    render(<Develop subject={photo()} />);
    const cmds = renderWorker().posted.map((m) => m.cmd);
    expect(cmds).toContain("clearSource");
    expect(cmds.slice(0, cmds.indexOf("clearSource"))).not.toContain("render");
  });

  it("draws the stored preview as it is, without rendering the edit into it again", async () => {
    const { worker } = await open(photo());
    expect(drawn[0]).toBe(decoded[0]);
    expect(worker.posted.filter((m) => m.cmd === "setImage")).toEqual([]);
  });

  describe("while the essentials its edit needs are still loading", () => {
    // These photos are JPEGs, which also wait for an input profile resolver until
    // one registers: one has, so only the essentials hold them.
    beforeEach(() => {
      useExternalPluginsSettled.setState({ settled: false });
      useRunningPlugins.setState({ ids: [] });
      registerInputProfiles("ext.profiles", { resolve: async () => null });
    });
    afterEach(() => {
      dropInputProfiles("ext.profiles");
      useRunningPlugins.setState({ ids: [] });
      useDisabledExtensions.setState({ ids: [] });
      useInstalledPlugins.setState({ ids: null });
    });

    it("does not wait for an essential that is turned off", async () => {
      useDisabledExtensions.setState({ ids: ["safelight.basic", "safelight.detail"] });
      const { worker } = await open(photo());
      expect(sourceMessages(worker)).toHaveLength(1);
    });

    it("does not wait for an essential that isn't installed", async () => {
      useInstalledPlugins.setState({ ids: ["safelight.basic"] });
      useRunningPlugins.setState({ ids: ["safelight.basic"] });
      const { worker } = await open(photo());
      expect(sourceMessages(worker)).toHaveLength(1);
    });

    it("draws after waiting 3 s for an essential that is slow to start", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
      try {
        const { worker, progress } = await open(photo());
        expect(sourceMessages(worker)).toEqual([]);

        await act(async () => {
          await vi.advanceTimersByTimeAsync(2000);
        });
        await progress();
        expect(sourceMessages(worker)).toEqual([]);

        await act(async () => {
          await vi.advanceTimersByTimeAsync(1000);
        });
        await progress();
        expect(sourceMessages(worker)).toHaveLength(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it("keeps the stored preview and hands the worker no source until they settle", async () => {
      const { worker, progress } = await open(photo());
      expect(drawn[0]).toBe(decoded[0]);
      expect(sourceMessages(worker)).toEqual([]);

      useExternalPluginsSettled.setState({ settled: true });
      await progress();
      expect(sourceMessages(worker)).toHaveLength(1);
    });

    it("goes ahead once the stage the edit needs is running, settled or not", async () => {
      const { worker, progress } = await open(photo());
      expect(sourceMessages(worker)).toEqual([]);

      useRunningPlugins.setState({ ids: ["safelight.basic"] });
      await progress();
      expect(sourceMessages(worker)).toEqual([]);

      useRunningPlugins.setState({ ids: ["safelight.basic", "safelight.detail"] });
      await progress();
      expect(sourceMessages(worker)).toHaveLength(1);
    });

    it("does not wait for a photo whose edit needs no essential", async () => {
      useDevelopStore.setState(loaded("next", { ...DEFAULT_DEVELOP_PARAMS, sharpening: 0 }));
      const { worker } = await open(photo());
      expect(sourceMessages(worker)).toHaveLength(1);
    });
  });

  // The size is the one the frame reports: the renderer's own, which caps what it is sent,
  // and which the drawn transform's aspect comes from.
  it("keeps the photo's own aspect until a frame of its source is drawn", async () => {
    let release = () => {};
    holdSource = new Promise<void>((r) => (release = r));
    const { worker, progress } = await open(photo());
    expect(drawn).toHaveLength(1);
    expect(useDevelopStore.getState().sourceSize).toEqual(held({ width: 0, height: 0 }));

    release();
    await progress();
    expect(useDevelopStore.getState().sourceSize).toEqual(held({ width: 0, height: 0 }));

    await answerRenders(worker);
    expect(useDevelopStore.getState().sourceSize).toEqual(held(SOURCE_SIZE));
    expect(status).toMatchObject({
      sourceWidth: SOURCE_SIZE.width,
      sourceHeight: SOURCE_SIZE.height,
    });
  });

  it("starts the histogram fresh instead of showing the previous photo's", () => {
    useDevelopStore.setState({ histogram: histogram() });
    render(<Develop subject={photo()} />);
    expect(useDevelopStore.getState().histogram).toBeNull();
  });

  it("ignores a frame and histogram still in flight from the previous photo", async () => {
    render(<Develop subject={photo()} />);
    const worker = renderWorker();
    const stale = new FakeBitmap(10, 10);
    await act(async () => {
      worker.reply({
        type: "frame",
        seq: 0,
        bitmap: stale,
        width: 10,
        height: 10,
        sourceWidth: 3000,
        sourceHeight: 2000,
        sourceGen: 7,
        histogram: histogram(),
      });
      worker.reply({ type: "histogram", histogram: histogram() });
      await settle();
    });
    expect(drawn).not.toContain(stale);
    expect(useDevelopStore.getState().histogram).toBeNull();
    expect(useDevelopStore.getState().sourceSize).toEqual(held({ width: 0, height: 0 }));
    expect(status?.tier).not.toBe("final");
  });

  // The renderer caps a converted non-RAW source to the develop edge anyway; a RAW's
  // decode stays full size, as the RAW cache needs.
  it("asks a non-RAW photo's load for no more than the develop edge", async () => {
    await open(photo());
    const opened = vi.mocked(loadPhotoImage).mock.calls.find(([p]) => p.id === "next");
    expect(opened?.[1]?.targetEdge).toBe(useSettings.getState().developMaxEdge);
  });

  it("asks a RAW's load for all of it", async () => {
    await open(photo({ filename: "next.nef", relPath: "next.nef" }));
    const opened = vi.mocked(loadPhotoImage).mock.calls.find(([p]) => p.id === "next");
    expect(opened?.[1]).toBeDefined();
    expect(opened?.[1]).not.toHaveProperty("targetEdge");
  });

  it("prefetches the neighbours the grid shows, past photos an extension filters out", async () => {
    const shot = (id: string) => photo({ id, filename: `${id}.jpg`, relPath: `${id}.jpg` });
    useCatalogStore.setState({ photos: [shot("a"), shot("b"), shot("c")] });
    useUIStore.setState({
      filter: NO_FILTER,
      sortField: "filename",
      sortDirection: "asc",
      activeFolder: null,
    });
    registerGridFilter("search", { id: "search.text", test: (p) => p.id !== "b" });
    useDevelopStore.setState({ photoId: "a" });

    const { worker } = await open(shot("a"));
    await decodeAhead(worker, neighboursDone);
    const asked = worker.posted.flatMap((m) => (m.cmd === "hasSource" ? [m.key] : []));
    expect(asked[0]).toBe("c:0");
    expect(asked).not.toContain("b:0");
  });

  it("decodes a neighbour as background work, behind any photo being opened", async () => {
    const shot = (id: string) => photo({ id, filename: `${id}.jpg`, relPath: `${id}.jpg` });
    useCatalogStore.setState({ photos: [shot("a"), shot("b")] });
    useUIStore.setState({
      filter: NO_FILTER,
      sortField: "filename",
      sortDirection: "asc",
      activeFolder: null,
    });
    useDevelopStore.setState({ photoId: "a" });

    const { worker } = await open(shot("a"));
    await decodeAhead(worker, neighboursDone);
    const loads = vi.mocked(loadPhotoImage).mock.calls;
    const opened = loads.find(([p]) => p.id === "a");
    const neighbour = loads.find(([p]) => p.id === "b");
    expect(opened).toBeDefined();
    expect(neighbour).toBeDefined();
    expect(opened?.[1]?.background).toBeFalsy();
    expect(neighbour?.[1]).toMatchObject({ background: true });
    // Develop's renderer keeps the native sample, so both loads ask the RAW
    // cache for it; a neighbour bound later restores what was uploaded.
    expect(opened?.[1]).toMatchObject({ sample: true });
    expect(neighbour?.[1]).toMatchObject({ background: true, sample: true });
  });

  describe.each([
    ["decoded", false],
    ["already on the GPU", true],
  ])("with its source %s", (_label, hit) => {
    it("renders it with its own edit, not the previous photo's", async () => {
      useDevelopStore.setState({ photoId: "previous", params: edit(3) });
      const { worker, progress } = await open(photo(), hit);

      await act(async () => {
        useDevelopStore.setState({ photoId: "next", params: edit(0.5) });
      });
      await progress();

      const source = sourceIndex(worker, hit);
      expect(source).toBeGreaterThanOrEqual(0);
      const firstRender = worker.posted.findIndex((m, i) => i > source && m.cmd === "render");
      expect(firstRender).toBeGreaterThan(source);
      expect(paramsAt(worker, firstRender)?.exposure).toBe(0.5);
    });
  });
});

// The stored preview is the photo's look only while it shows the edit Develop opens
// with. Paste Settings, Update processing and extensions change a stored edit without
// a new preview, and rebuilding the previews puts one without any edit over an edited
// one. A preview that doesn't show the edit is left out: the decode's own frames come
// soon after, and the image doesn't change look under the user.
describe("useDevelopRenderer drawing the stored preview first", () => {
  const SHOWS_EDIT = editFingerprint(edit(0.5), {});

  afterEach(() => {
    status = null;
  });

  it("draws a preview of the edit the photo opens with", async () => {
    useDevelopStore.setState(loaded("next", edit(0.5)));
    await open(photo({ previewEdit: SHOWS_EDIT }));
    expect(drawn).toEqual([decoded[0]]);
    expect(status?.tier).toBe("stored");
  });

  it("leaves out a preview of the edit before one pasted onto it", async () => {
    useDevelopStore.setState(loaded("next", edit(0.5), edit(1.5)));
    await open(photo({ previewEdit: SHOWS_EDIT }));
    expect(drawn).toEqual([]);
    expect(status?.tier).toBeNull();
  });

  it("leaves out a preview of the same adjustments with other extension settings", async () => {
    useDevelopStore.setState({ ...loaded("next", edit(0.5)), paramBag: { "ext.film.grain": 0.3 } });
    await open(photo({ previewEdit: SHOWS_EDIT }));
    expect(drawn).toEqual([]);
  });

  it("draws a preview without any edit of a photo that has none", async () => {
    useDevelopStore.setState(loaded("next"));
    await open(photo({ previewEdit: undefined }));
    expect(drawn).toEqual([decoded[0]]);
    expect(status?.tier).toBe("stored");
  });

  it("leaves out a preview without any edit of an edited photo", async () => {
    useDevelopStore.setState(loaded("next", edit(0.5)));
    await open(photo({ previewEdit: undefined }));
    expect(drawn).toEqual([]);
    expect(status?.tier).toBeNull();
  });

  it("goes by the photo's own edit, not the one open before it", async () => {
    useDevelopStore.setState(loaded("previous", edit(0.5)));
    await open(photo({ previewEdit: SHOWS_EDIT }));
    expect(drawn).toEqual([]);

    await act(async () => {
      useDevelopStore.setState(loaded("next", edit(0.5), edit(1.5)));
      await settle();
    });
    expect(drawn).toEqual([]);
  });

  it("draws the preview once the photo's own edit has loaded and matches it", async () => {
    useDevelopStore.setState(loaded("previous", edit(3)));
    await open(photo({ previewEdit: SHOWS_EDIT }));
    expect(drawn).toEqual([]);

    await act(async () => {
      useDevelopStore.setState(loaded("next", edit(0.5)));
      await settle();
    });
    expect(drawn).toEqual([decoded[0]]);
    expect(status?.tier).toBe("stored");
  });

  it("still shows the decoded source of a photo whose preview was left out", async () => {
    useDevelopStore.setState(loaded("next", edit(0.5), edit(1.5)));
    const { worker } = await open(photo({ previewEdit: SHOWS_EDIT }));
    await answerRenders(worker);
    // The mask overlay's first post rides a real-time animation frame, which may land
    // after the upload and ask for one more render: check what is drawn, not how often.
    expect(drawn.length).toBeGreaterThan(0);
    expect(drawn).not.toContain(decoded[0]);
    expect(status?.tier).toBe("final");
  });
});

// What the canvas shows of the open photo, and the source size the crop and transform
// work from, come from the frames drawn. A source still resident on the GPU is drawn
// without being sent again, so no frame of it reported its size before.
describe("useDevelopRenderer telling what it shows", () => {
  // Stored the sensor's way round; the source on the GPU was decoded upright.
  const RESIDENT = { width: 4000, height: 6000 };
  const CAMERA_PREVIEW = { width: 1620, height: 1080 };

  beforeEach(() => {
    FakeWorker.residentSize = RESIDENT;
  });

  afterEach(() => {
    status = null;
  });

  /** The next load paints the camera's preview, then returns the full image once
   *  `finish` is called. */
  function loadWithCameraPreview(): () => void {
    let finish = () => {};
    const finished = new Promise<void>((r) => (finish = r));
    vi.mocked(loadPhotoImage).mockImplementationOnce(async (_photo, opts) => {
      const { width, height } = CAMERA_PREVIEW;
      opts?.onPreview?.({ kind: "bitmap", bitmap: new FakeBitmap(width, height) });
      await finished;
      return { kind: "bitmap", bitmap: new FakeBitmap(SOURCE_SIZE.width, SOURCE_SIZE.height) };
    });
    return finish;
  }

  it("publishes the size of a source still resident on the GPU", async () => {
    const { worker } = await open(photo(), true);
    await answerRenders(worker);
    expect(useDevelopStore.getState().sourceSize).toEqual(held(RESIDENT));
    expect(status).toMatchObject({ sourceWidth: RESIDENT.width, sourceHeight: RESIDENT.height });
  });

  it.each([
    ["decoded", false],
    ["already on the GPU", true],
  ])("shows the stored preview, then the source %s", async (_label, hit) => {
    const { worker } = await open(photo(), hit);
    expect(status?.tier).toBe("stored");
    await answerRenders(worker);
    expect(status?.tier).toBe("final");
  });

  it("shows the stored preview, then the camera's preview, then the decoded source", async () => {
    const finish = loadWithCameraPreview();
    const { worker, progress } = await open(photo());
    expect(status?.tier).toBe("stored");

    await answerRenders(worker);
    expect(status?.tier).toBe("preview");
    expect(useDevelopStore.getState().sourceSize).toEqual(held(CAMERA_PREVIEW));

    await act(async () => finish());
    await progress();
    expect(status?.tier).toBe("preview");

    await answerRenders(worker);
    expect(status?.tier).toBe("final");
    expect(useDevelopStore.getState().sourceSize).toEqual(held(SOURCE_SIZE));
  });

  it("knows a frame of the camera's preview that comes back after the decoded source went", async () => {
    const finish = loadWithCameraPreview();
    const { worker, progress } = await open(photo());
    const drawingPreview = worker.inFlight();
    if (!drawingPreview) throw new Error("no render in flight");

    await act(async () => finish());
    await progress();
    await act(async () => worker.reply(frameFor(drawingPreview)));
    expect(status?.tier).toBe("preview");
    expect(useDevelopStore.getState().sourceSize).toEqual(held(CAMERA_PREVIEW));

    await answerRenders(worker);
    expect(status?.tier).toBe("final");
  });

  it("starts over on the next photo, whatever comes back late from the one before", async () => {
    const shot = (id: string) => photo({ id, filename: `${id}.jpg`, relPath: `${id}.jpg` });
    useDevelopStore.setState({ photoId: "a" });
    const { worker, rerender } = await open(shot("a"), true);
    await answerRenders(worker);
    expect(status?.tier).toBe("final");
    act(() => getRenderBridge().render(false));
    const late = worker.inFlight();
    if (!late) throw new Error("no render in flight");
    const answered = new Set(worker.posted.flatMap((m) => (m.cmd === "bindSource" ? [m.reqId] : [])));

    // The next photo has no stored preview, and isn't on the GPU.
    FakeWorker.hits = false;
    const finish = loadWithCameraPreview();
    await act(async () => {
      useDevelopStore.setState({ photoId: "b" });
      rerender(<Develop subject={{ ...shot("b"), thumbnailBlob: null }} />);
      await settle();
    });
    await act(async () => worker.reply(frameFor(late)));
    expect(status?.tier).toBeNull();
    expect(useDevelopStore.getState().sourceSize).toEqual(held({ width: 0, height: 0 }));

    await act(async () => {
      answerBinds(worker, false, answered);
      await settle();
    });
    await answerRenders(worker);
    expect(status?.tier).toBe("preview");
    expect(useDevelopStore.getState().sourceSize).toEqual(held(CAMERA_PREVIEW));

    await act(async () => {
      finish();
      await settle();
    });
    await answerRenders(worker);
    expect(status?.tier).toBe("final");
    expect(useDevelopStore.getState().sourceSize).toEqual(held(SOURCE_SIZE));
  });

  // The decode failed or was turned down, and the load settled on the camera's own
  // preview: what shows is still a preview, however long it stays.
  describe("when the load settles on a preview", () => {
    const raw = (id: string) => photo({ id, filename: `${id}.nef`, relPath: `${id}.nef` });

    /** The next load returns the camera's embedded JPEG, as 8-bit, of a RAW the decoder
     *  can't use: the one fallback kept on the GPU under the photo's key. */
    function settlesOnEmbeddedJpeg() {
      vi.mocked(loadPhotoImage).mockImplementationOnce(async () => ({
        kind: "bitmap",
        bitmap: new FakeBitmap(CAMERA_PREVIEW.width, CAMERA_PREVIEW.height),
        fallback: { from: "embedded", offline: false, unsupported: true, timedOut: false },
      }));
    }

    it("calls a preview the decoder handed back as one a preview", async () => {
      vi.mocked(loadPhotoImage).mockImplementationOnce(async () => ({
        kind: "float",
        data: new Float32Array(24),
        width: 3,
        height: 2,
        isFallbackPreview: true,
      }));
      const { worker } = await open(raw("next"));
      await answerRenders(worker);
      expect(status?.tier).toBe("preview");
    });

    it("calls a RAW photo's embedded JPEG a preview", async () => {
      settlesOnEmbeddedJpeg();
      const { worker } = await open(raw("next"));
      await answerRenders(worker);
      expect(status?.tier).toBe("preview");
    });

    it("still calls it a preview when the photo opens again from the GPU", async () => {
      settlesOnEmbeddedJpeg();
      const { worker } = await open(raw("next"));
      await answerRenders(worker);
      const answered = new Set(
        worker.posted.flatMap((m) => (m.cmd === "bindSource" ? [m.reqId] : [])),
      );

      cleanup();
      FakeWorker.hits = true;
      render(<Develop subject={raw("next")} />);
      await act(async () => {
        await settle();
        answerBinds(worker, true, answered);
        await settle();
      });
      await answerRenders(worker);
      expect(status?.tier).toBe("preview");
    });

    it("still calls it a preview when it was decoded ahead as a neighbour", async () => {
      useCatalogStore.setState({ photos: [raw("a"), raw("b")] });
      useUIStore.setState({
        filter: NO_FILTER,
        sortField: "filename",
        sortDirection: "asc",
        activeFolder: null,
      });
      useDevelopStore.setState({ photoId: "a" });
      vi.mocked(loadPhotoImage).mockImplementationOnce(async () => ({
        kind: "float",
        data: new Float32Array(24),
        width: 3,
        height: 2,
      }));
      settlesOnEmbeddedJpeg();
      const { worker, rerender } = await open(raw("a"));
      await decodeAhead(worker, neighboursDone);
      expect(vi.mocked(loadPhotoImage).mock.calls.map(([p]) => p.id)).toEqual(["a", "b"]);
      const answered = new Set(
        worker.posted.flatMap((m) => (m.cmd === "bindSource" ? [m.reqId] : [])),
      );

      FakeWorker.hits = true;
      await act(async () => {
        useDevelopStore.setState({ photoId: "b" });
        rerender(<Develop subject={raw("b")} />);
        await settle();
      });
      await act(async () => {
        answerBinds(worker, true, answered);
        await settle();
      });
      await answerRenders(worker);
      expect(status?.tier).toBe("preview");
    });
  });
});

// The GPU keeps each source it is handed under the photo's key, and a later open of the
// photo binds it from there without loading anything. A fallback kept there would stand
// in for the photo for the rest of the session, so only the photo's own pixels go there,
// and the camera's preview of a RAW the decoder can't use, which nothing would better.
describe("useDevelopRenderer keeping fallbacks out of the GPU's source cache", () => {
  const raw = photo({ filename: "next.nef", relPath: "next.nef" });
  const key = photoSourceKey(raw);

  /** The next load settles on the camera's preview of the RAW, for `why`. */
  function settlesOnCameraPreview(why: Partial<Fallback>) {
    vi.mocked(loadPhotoImage).mockImplementationOnce(async () => ({
      kind: "bitmap",
      bitmap: new FakeBitmap(1620, 1080),
      fallback: { from: "embedded", offline: false, unsupported: false, timedOut: false, ...why },
    }));
  }

  /** The view is closed, and the photo opened again in a new one. */
  async function openAgain(subject: CatalogPhoto, worker: FakeWorker) {
    const answered = new Set(
      worker.posted.flatMap((m) => (m.cmd === "bindSource" ? [m.reqId] : [])),
    );
    cleanup();
    render(<Develop subject={subject} />);
    await act(async () => {
      await settle();
      answerBinds(worker, false, answered);
      await settle();
    });
    await answerRenders(worker);
  }

  /** Waits out the label's delay (LABEL_DELAY_MS) on the real clock. */
  const labelDue = () => act(() => new Promise((r) => setTimeout(r, 350)));

  beforeEach(() => {
    FakeWorker.cache = new Set();
  });

  it("decodes a RAW again when it opens again after a time-out left it on its preview", async () => {
    settlesOnCameraPreview({ timedOut: true, reason: "no answer in 60 s" });
    settlesOnCameraPreview({ timedOut: true, reason: "no answer in 60 s" });
    const { worker } = await open(raw);
    await answerRenders(worker);
    expect(status?.tier).toBe("preview");
    expect(FakeWorker.cache?.has(key)).toBe(false);

    await openAgain(raw, worker);
    expect(vi.mocked(loadPhotoImage)).toHaveBeenCalledTimes(2);
  });

  it("keeps the preview of a RAW marked unsupported, and opens it from there", async () => {
    settlesOnCameraPreview({ unsupported: true, reason: "Unsupported file format" });
    const { worker } = await open(raw);
    await answerRenders(worker);
    expect(FakeWorker.cache?.has(key)).toBe(true);

    await openAgain(raw, worker);
    expect(vi.mocked(loadPhotoImage)).toHaveBeenCalledTimes(1);
    expect(status?.tier).toBe("preview");
  });

  // The stored preview is rendered again with each edit, so it can't stand for the photo.
  it("keeps the stored thumbnail of a RAW the decoder can't use out of it", async () => {
    vi.mocked(loadPhotoImage).mockImplementationOnce(async () => ({
      kind: "bitmap",
      bitmap: new FakeBitmap(768, 512),
      fallback: { from: "stored", offline: false, unsupported: true, timedOut: false },
    }));
    const { worker } = await open(raw);
    await answerRenders(worker);
    expect(status?.tier).toBe("preview");
    expect(FakeWorker.cache?.has(key)).toBe(false);
  });

  // Before, a photo that isn't a RAW counted as full quality on its stored thumbnail.
  it("calls the stored thumbnail of a photo whose original can't be read a preview", async () => {
    const { worker } = await open(photo({ fileHandle: null, previewEdit: undefined }));
    await answerRenders(worker);
    expect(status?.tier).toBe("preview");
    expect(FakeWorker.cache?.has(photoSourceKey(photo()))).toBe(false);
  });

  it("reads the original once it can be read again", async () => {
    let online = false;
    const file = new File(["original"], "next.jpg");
    const handle = {
      kind: "file",
      name: "next.jpg",
      getFile: async () => {
        if (!online) throw new Error("NotFoundError");
        return file;
      },
    } as FileSystemFileHandle;
    const { worker, progress } = await open(photo({ fileHandle: handle, previewEdit: undefined }));
    await answerRenders(worker);
    expect(status?.tier).toBe("preview");

    online = true;
    act(() => {
      useCatalogStore.setState({ fileAccessNonce: useCatalogStore.getState().fileAccessNonce + 1 });
    });
    await progress();
    await answerRenders(worker);
    expect(vi.mocked(loadPhotoImage)).toHaveBeenCalledTimes(2);
    expect(status?.tier).toBe("final");
  });

  it.each<[string, Partial<Fallback>, string]>([
    ["the decoder can't use it", { unsupported: true }, "Preview (Safelight can't open this RAW yet)"],
    ["its decode took too long", { timedOut: true }, "Preview (this RAW took too long to open)"],
    ["its decode failed for now", { reason: "couldn't read the file" }, "Preview"],
  ])("says why it shows a RAW's camera preview when %s", async (_label, why, said) => {
    settlesOnCameraPreview(why);
    const { worker } = await open(raw);
    await answerRenders(worker);
    await labelDue();
    expect(status?.status).toBe(said);
  });

  describe("decoding the neighbours ahead", () => {
    const shot = (id: string) => photo({ id, filename: `${id}.nef`, relPath: `${id}.nef` });
    const decode = async (): Promise<DecodedImage> => ({
      kind: "float",
      data: new Float32Array(24),
      width: 3,
      height: 2,
    });

    beforeEach(() => {
      useCatalogStore.setState({ photos: [shot("a"), shot("b"), shot("c")] });
      useUIStore.setState({
        filter: NO_FILTER,
        sortField: "filename",
        sortDirection: "asc",
        activeFolder: null,
      });
    });

    /** Opens `id` and lets its neighbours be decoded ahead, none of them on the GPU. */
    async function openAndPrefetch(id: string) {
      useDevelopStore.setState({ photoId: id });
      const view = await open(shot(id));
      await decodeAhead(view.worker, neighboursDone);
      return view;
    }

    const loads = () =>
      vi.mocked(loadPhotoImage).mock.calls.map(([p, opts]) => `${p.id}${opts?.background ? " ahead" : ""}`);

    it("keeps one out of it whose decode timed out", async () => {
      vi.mocked(loadPhotoImage).mockImplementationOnce(decode);
      settlesOnCameraPreview({ timedOut: true, reason: "no answer in 60 s" });
      await openAndPrefetch("a");

      expect(loads()).toEqual(["a", "b ahead"]);
      expect(FakeWorker.cache?.has(photoSourceKey(shot("a")))).toBe(true);
      expect(FakeWorker.cache?.has(photoSourceKey(shot("b")))).toBe(false);
    });

    // The decoder passes a background decode over while the file is being decoded for
    // another request (the Cache all pass, say), and the load resolves null.
    it("uploads nothing for one passed over, goes on to the next, and decodes it when opened", async () => {
      vi.mocked(loadPhotoImage).mockImplementationOnce(decode);
      vi.mocked(loadPhotoImage).mockImplementationOnce(async () => null);
      vi.mocked(loadPhotoImage).mockImplementationOnce(decode);
      vi.mocked(loadPhotoImage).mockImplementationOnce(decode);
      const { worker, rerender } = await openAndPrefetch("b");

      expect(loads()).toEqual(["b", "c ahead", "a ahead"]);
      expect(FakeWorker.cache?.has(photoSourceKey(shot("c")))).toBe(false);
      expect(FakeWorker.cache?.has(photoSourceKey(shot("a")))).toBe(true);

      const answered = new Set(
        worker.posted.flatMap((m) => (m.cmd === "bindSource" ? [m.reqId] : [])),
      );
      await act(async () => {
        useDevelopStore.setState({ photoId: "c" });
        rerender(<Develop subject={shot("c")} />);
        await settle();
      });
      await act(async () => {
        answerBinds(worker, false, answered);
        await settle();
      });
      await answerRenders(worker);
      expect(loads().at(-1)).toBe("c");
      expect(status?.tier).toBe("final");
    });

    // The review's case: the open photo settles on a fallback, and 250 ms on its decoded
    // neighbour goes to the GPU without being bound. A slider drag then drew the
    // neighbour under this photo's edit, and Auto Tone, Auto WB and the crop measured it.
    it("keeps drawing the open photo, settled on a preview, once its neighbour is decoded ahead", async () => {
      settlesOnCameraPreview({ timedOut: true });
      vi.mocked(loadPhotoImage).mockImplementationOnce(decode);
      const { worker } = await openAndPrefetch("a");
      expect(sourceMessages(worker)).toEqual(["upload a:0#fallback", "upload b:0 bind=false"]);

      await answerRenders(worker);
      act(() => getRenderBridge().render(false));
      const after = worker.inFlight();
      if (!after) throw new Error("no render in flight");
      expect(worker.sourceOf(after.seq)).toMatchObject({ sourceWidth: 1620, sourceHeight: 1080 });
    });

    it.each<[string, Partial<Fallback>]>([
      ["the camera's preview after a time-out", { timedOut: true }],
      ["the camera's preview after a failure for now", { reason: "couldn't read the file" }],
      ["a stored preview with no edit, the original offline", { from: "stored", offline: true }],
    ])("never uploads a neighbour over a source held under no key: %s", async (_label, why) => {
      settlesOnCameraPreview(why);
      vi.mocked(loadPhotoImage).mockImplementationOnce(decode);
      const { worker } = await openAndPrefetch("a");

      expect(loads()).toEqual(["a", "b ahead"]);
      expect(uploadsOverUnkeyed(worker)).toEqual([]);
    });
  });

  it("still says why when it opens the preview of a RAW it can't decode from the GPU", async () => {
    settlesOnCameraPreview({ unsupported: true });
    const { worker } = await open(raw);
    await answerRenders(worker);

    await openAgain(raw, worker);
    await labelDue();
    expect(status?.status).toBe("Preview (Safelight can't open this RAW yet)");
  });

  // An edited photo's stored preview is rendered with its edit (previewEdit). With the
  // original out of reach and no decode cache, rendering the edit over it applied the
  // edit twice: a +1 EV edit showed about +2 EV.
  describe("when the original isn't available and the stored preview shows an edit", () => {
    const offline = photo({ fileHandle: null });

    it("shows it as it is, and hands the renderer nothing to draw an edit over", async () => {
      const { worker } = await open(offline);
      await labelDue();

      expect(sourceMessages(worker)).toEqual([]);
      expect(status?.tier).toBe("stored");
      expect(drawn).not.toEqual([]);
      expect(status?.status).toBe("Preview (the original isn't available)");
    });

    it("shows no picture, and says why, when it shows another edit than the one open", async () => {
      useDevelopStore.setState(loaded("next", edit(1)));
      const { worker } = await open(offline);

      expect(sourceMessages(worker)).toEqual([]);
      expect(drawn).toEqual([]);
      expect(status?.tier).toBeNull();
      expect(status?.status).toBe("The original isn't available.");
    });

    // The stored preview shows the edit it was rendered with, not the one being made.
    it("lets the picture go, and says why, once an edit moves off the stored one", async () => {
      const { worker } = await open(offline);
      expect(status?.tier).toBe("stored");

      act(() => useDevelopStore.setState({ params: edit(1) }));

      expect(status?.tier).toBeNull();
      expect(status?.width).toBe(0);
      expect(status?.status).toBe("The original isn't available.");
      expect(sourceMessages(worker)).toEqual([]);
    });

    it("shows the picture again when the edit is undone back to the stored one", async () => {
      await open(offline);
      act(() => useDevelopStore.setState({ params: edit(1) }));

      await act(async () => {
        useDevelopStore.setState({ params: edit(0.5) });
        await settle();
      });
      await labelDue();

      expect(status?.tier).toBe("stored");
      expect(status?.width).toBeGreaterThan(0);
      expect(status?.status).toBe("Preview (the original isn't available)");
    });

    it("renders the edit over a stored preview that shows none, as before", async () => {
      useDevelopStore.setState(loaded("next", edit(1)));
      const { worker } = await open(photo({ fileHandle: null, previewEdit: undefined }));
      await answerRenders(worker);
      await labelDue();

      expect(sourceMessages(worker)).toEqual(["upload next:0#fallback"]);
      expect(status?.tier).toBe("preview");
      expect(status?.status).toBe("Preview (the original isn't available)");
    });
  });
});

describe("useDevelopRenderer when the photo won't decode", () => {
  const undecodable = (over: Partial<CatalogPhoto>) => {
    vi.mocked(loadPhotoImage).mockImplementationOnce(async () => null);
    return open(photo({ previewEdit: undefined, thumbnailBlob: undefined, ...over }));
  };

  it("says why, from the reason import recorded", async () => {
    await undecodable({ decodeError: "Unsupported camera model" });
    expect(status?.status).toBe("Can't show this photo: Unsupported camera model");
  });

  it("says the file can't be read when no reason was recorded", async () => {
    await undecodable({});
    expect(status?.status).toBe("Can't read this file.");
  });

  it("says the original isn't available when there is no file to read", async () => {
    await undecodable({ fileHandle: null });
    expect(status?.status).toBe("The original isn't available.");
  });
});

// A source the worker can't take (an upload that throws for want of memory, say) leaves
// it nothing to draw the photo from: no frame comes, and the sliders change nothing.
describe("useDevelopRenderer when the worker can't take the photo's source", () => {
  const CAMERA_PREVIEW = { width: 1620, height: 1080 };
  const FAILED = "Can't show this photo: texImage2D failed";

  /** The next load hands over the camera's preview once `preview` is called, then
   *  settles on the full image once `full` is. */
  function loadInTwoSteps() {
    let preview = () => {};
    let full = () => {};
    const previewDue = new Promise<void>((r) => (preview = r));
    const fullDue = new Promise<void>((r) => (full = r));
    vi.mocked(loadPhotoImage).mockImplementationOnce(async (_photo, opts) => {
      await previewDue;
      const { width, height } = CAMERA_PREVIEW;
      opts?.onPreview?.({ kind: "bitmap", bitmap: new FakeBitmap(width, height) });
      await fullDue;
      return { kind: "bitmap", bitmap: new FakeBitmap(SOURCE_SIZE.width, SOURCE_SIZE.height) };
    });
    return { preview, full };
  }

  it("says it can't show the photo, over its stored preview", async () => {
    FakeWorker.failing = new Set(["setImage", "uploadSource"]);
    await open(photo());
    expect(status?.tier).toBe("stored");
    expect(status?.status).toBe(FAILED);
  });

  it("starts over when the photo loads again", async () => {
    FakeWorker.failing = new Set(["uploadSource"]);
    const { worker, progress } = await open(photo());
    expect(status?.status).toBe(FAILED);

    FakeWorker.failing = new Set();
    act(() => {
      useCatalogStore.setState({ fileAccessNonce: useCatalogStore.getState().fileAccessNonce + 1 });
    });
    expect(status?.status).not.toBe(FAILED);
    await progress();
    await answerRenders(worker);
    expect(status?.tier).toBe("final");
    expect(status?.status).not.toBe(FAILED);
  });

  it("stops saying so once a later source of the photo is taken", async () => {
    FakeWorker.failing = new Set(["setImage"]);
    const load = loadInTwoSteps();
    const { worker, progress } = await open(photo());
    load.preview();
    await progress();
    expect(status?.status).toBe(FAILED);

    load.full();
    await progress();
    await answerRenders(worker);
    expect(status?.tier).toBe("final");
    expect(status?.status).not.toBe(FAILED);
  });

  it("pays no heed to a source that failed once it has handed over the next", async () => {
    FakeWorker.failing = new Set(["setImage"]);
    const load = loadInTwoSteps();
    const { worker, progress } = await open(photo());
    worker.holding = true;
    load.preview();
    await progress();
    load.full();
    await progress();

    await act(async () => {
      worker.release();
      await settle();
    });
    await answerRenders(worker);
    expect(status?.tier).toBe("final");
    expect(status?.status).not.toBe(FAILED);
  });
});

// On a machine where WebGL2 can't start, the bridge gives up and `ready` settles: the
// photo would be decoded for a renderer that isn't there.
describe("useDevelopRenderer once the renderer has failed", () => {
  it("decodes nothing and hands the worker no source, showing the stored preview", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      render(<Develop subject={photo()} />);
      const worker = renderWorker();
      await act(async () => {
        worker.onerror?.(new ErrorEvent("error", { message: "Failed to fetch module" }));
        await settle();
      });

      expect(status?.availability).toBe("failed");
      expect(vi.mocked(loadPhotoImage)).not.toHaveBeenCalled();
      expect(worker.posted.map((m) => m.cmd)).not.toContain("bindSource");
      expect(drawn[0]).toBe(decoded[0]);
    } finally {
      vi.mocked(console.error).mockRestore();
    }
  });
});

// A lost graphics context takes every source the worker held with it: once the worker
// has rebuilt its renderer the photo is handed over again, which it otherwise draws
// nothing of.
describe("useDevelopRenderer after the graphics context is restored", () => {
  it("hands the worker the photo again", async () => {
    const { worker, progress } = await open(photo(), true);
    const binds = () => worker.posted.filter((m) => m.cmd === "bindSource").length;
    const before = binds();

    await act(async () => {
      worker.reply({ type: "contextLost" });
      await settle();
    });
    expect(status?.availability).toBe("lost");
    expect(binds()).toBe(before);

    await act(async () => {
      worker.reply({ type: "ready", pipelineFloat: true });
      await settle();
    });
    await progress();
    expect(status?.availability).toBe("ready");
    expect(binds()).toBe(before + 1);
  });

  it("hands nothing over again when the worker was only quiet", async () => {
    const { worker } = await open(photo(), true);
    const binds = () => worker.posted.filter((m) => m.cmd === "bindSource").length;
    const before = binds();
    await act(async () => {
      worker.reply({ type: "ready", pipelineFloat: true });
      await settle();
    });
    expect(binds()).toBe(before);
  });
});

// Every render and every histogram costs the worker a full pass over the
// source, so one edit asks for one of each. Animation frames are run by hand
// here, so what an edit posts doesn't depend on when jsdom's clock ticks.
describe("useDevelopRenderer during an edit", () => {
  const LIVE_HISTOGRAM = useSettings.getState().liveHistogram;
  let frameQueue: Map<number, FrameRequestCallback>;

  beforeEach(() => {
    frameQueue = new Map();
    let nextId = 1;
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      const id = nextId++;
      frameQueue.set(id, cb);
      return id;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => frameQueue.delete(id));
  });

  afterEach(() => {
    status = null;
    useSettings.setState({ liveHistogram: LIVE_HISTOGRAM });
    useMaskCoverageView.setState({ maskId: null });
  });

  /** Runs the animation frames queued so far; the ones they queue wait. */
  async function nextFrame() {
    await act(async () => {
      const due = [...frameQueue.values()];
      frameQueue.clear();
      for (const cb of due) cb(performance.now());
    });
  }

  async function frames(n: number) {
    for (let i = 0; i < n; i++) await nextFrame();
  }

  /** Animation frames run with a worker that keeps up: each render is answered before
   *  the next frame. */
  async function answeredFrames(worker: FakeWorker, n: number) {
    for (let i = 0; i < n; i++) {
      await nextFrame();
      await answerRenders(worker);
    }
  }

  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  const posts = (worker: FakeWorker, cmd: WorkerRequest["cmd"], from = 0) =>
    worker.posted.slice(from).filter((m) => m.cmd === cmd);

  const lastIndexOf = (worker: FakeWorker, cmd: WorkerRequest["cmd"]) =>
    worker.posted.findLastIndex((m) => m.cmd === cmd);

  /** The worker's frame for the render in flight (seq 0, answering nothing, if none is). */
  function frame(withHistogram = false): WorkerResponse {
    const seq = renderWorker().inFlight()?.seq ?? 0;
    return {
      type: "frame",
      seq,
      bitmap: new FakeBitmap(10, 10),
      width: 10,
      height: 10,
      ...renderWorker().sourceOf(seq),
      ...(withHistogram ? { histogram: histogram() } : {}),
    };
  }

  function mask(id: string): Mask {
    return {
      id,
      name: id,
      visible: true,
      invert: false,
      opacity: 100,
      adj: defaultMaskAdjustments(),
      panels: [],
      components: [],
    };
  }

  function withMasks(...ids: string[]): DevelopParams {
    return { ...edit(0.5), masks: ids.map(mask) };
  }

  function replaceMasks(ids: string[]) {
    const p = useDevelopStore.getState().params;
    const byId = new Map(p.masks.map((m) => [m.id, m]));
    useDevelopStore.setState({
      params: { ...p, masks: ids.map((id) => ({ ...(byId.get(id) ?? mask(id)) })) },
    });
  }

  function vizPosts(worker: FakeWorker, from: number) {
    return worker.posted
      .slice(from)
      .flatMap((m) => (m.cmd === "setMaskViz" ? [{ index: m.index, strength: m.strength }] : []));
  }

  /** The photo open, its first frames drawn, and a moment past the live histogram's
   *  80 ms throttle before the first edit. */
  async function opened(hit = false) {
    const { worker } = await open(photo(), hit);
    await nextFrame();
    await answerRenders(worker);
    await act(async () => {
      await wait(100);
    });
    return worker;
  }

  /** One edit, rendered and answered, its histogram asked for and settled. */
  async function editAndSettle(worker: FakeWorker, exposure: number) {
    await act(async () => {
      useDevelopStore.setState({ params: { ...useDevelopStore.getState().params, exposure } });
    });
    await nextFrame();
    await act(async () => {
      worker.reply(frame());
      await wait(400);
    });
  }

  describe("of the masks", () => {
    it("posts one render while no coverage overlay shows", async () => {
      useDevelopStore.setState({ params: withMasks("a") });
      const worker = await opened();
      const from = worker.posted.length;

      await act(async () => replaceMasks(["a"]));
      await frames(3);
      // A second request would wait behind the first until that one is answered.
      await answerRenders(worker);

      expect(posts(worker, "render", from)).toHaveLength(1);
      expect(posts(worker, "setMaskViz", from)).toEqual([]);
    });

    it("posts one render while the edited mask's overlay shows", async () => {
      useDevelopStore.setState({ params: withMasks("a") });
      const worker = await opened();
      await act(async () => useMaskCoverageView.setState({ maskId: "a" }));
      await answeredFrames(worker, 40);
      const from = worker.posted.length;

      await act(async () => replaceMasks(["a"]));
      await frames(3);
      await answerRenders(worker);

      expect(posts(worker, "render", from)).toHaveLength(1);
      expect(posts(worker, "setMaskViz", from)).toEqual([]);
    });

    it("moves the overlay with its mask when one ahead of it is removed", async () => {
      useDevelopStore.setState({ params: withMasks("a", "b") });
      const worker = await opened();
      await act(async () => useMaskCoverageView.setState({ maskId: "b" }));
      await answeredFrames(worker, 40);
      expect(vizPosts(worker, 0).at(-1)).toEqual({ index: 1, strength: 0.5 });
      const from = worker.posted.length;

      await act(async () => replaceMasks(["b"]));
      await frames(3);
      await answerRenders(worker);

      expect(vizPosts(worker, from)).toEqual([{ index: 0, strength: 0.5 }]);
      expect(lastIndexOf(worker, "render")).toBeGreaterThan(lastIndexOf(worker, "setMaskViz"));
    });
  });

  describe("hovering a mask", () => {
    it("fades the overlay in and out, rendering each step, then stops", async () => {
      useDevelopStore.setState({ params: withMasks("a") });
      const worker = await opened();
      const from = worker.posted.length;

      await act(async () => useMaskCoverageView.setState({ maskId: "a" }));
      await answeredFrames(worker, 40);
      const fadeIn = vizPosts(worker, from);
      expect(fadeIn.length).toBeGreaterThan(3);
      expect(fadeIn.every((v) => v.index === 0)).toBe(true);
      for (let i = 1; i < fadeIn.length; i++) {
        expect(fadeIn[i].strength).toBeGreaterThan(fadeIn[i - 1].strength);
      }
      expect(fadeIn.at(-1)?.strength).toBe(0.5);
      expect(posts(worker, "render", from)).toHaveLength(fadeIn.length);

      const shown = worker.posted.length;
      await frames(5);
      expect(worker.posted.length).toBe(shown);

      await act(async () => useMaskCoverageView.setState({ maskId: null }));
      await answeredFrames(worker, 40);
      const fadeOut = vizPosts(worker, shown);
      expect(fadeOut.length).toBeGreaterThan(3);
      for (let i = 1; i < fadeOut.length; i++) {
        expect(fadeOut[i].strength).toBeLessThan(fadeOut[i - 1].strength);
      }
      expect(fadeOut.at(-1)).toEqual({ index: -1, strength: 0 });
      expect(posts(worker, "render", shown)).toHaveLength(fadeOut.length);

      const hidden = worker.posted.length;
      await frames(5);
      expect(worker.posted.length).toBe(hidden);
    });

    it("clears an overlay the view left showing when it closed", async () => {
      useDevelopStore.setState({ params: withMasks("a") });
      const worker = await opened();
      await act(async () => useMaskCoverageView.setState({ maskId: "a" }));
      await frames(40);
      expect(vizPosts(worker, 0).at(-1)).toEqual({ index: 0, strength: 0.5 });

      cleanup();
      useMaskCoverageView.setState({ maskId: null });
      const from = worker.posted.length;
      render(<Develop subject={photo()} />);
      await nextFrame();

      expect(vizPosts(worker, from)).toEqual([{ index: -1, strength: 0 }]);
    });
  });

  // The renderer caps the source it holds, so its aspect can be a shade off the
  // photo's own: 4096×2731 against 6000×4000. Only the crop overlay draws with it.
  describe("drawing a photo's first decode", () => {
    /** The photo open with its first decode at `size`, the frames the view asked for
     *  before it drawn. Returns where the source was handed over. */
    async function openDecodedAt(size: { width: number; height: number }) {
      let finish = () => {};
      const finished = new Promise<void>((r) => (finish = r));
      vi.mocked(loadPhotoImage).mockImplementationOnce(async () => {
        await finished;
        return { kind: "bitmap", bitmap: new FakeBitmap(size.width, size.height) };
      });
      const { worker, progress } = await open(photo());
      await nextFrame();
      await act(async () => finish());
      await progress();
      const source = sourceIndex(worker, false);
      expect(source).toBeGreaterThanOrEqual(0);
      await answerRenders(worker);
      await answeredFrames(worker, 3);
      await act(async () => {
        await wait(400);
      });
      return { worker, source };
    }

    it("renders and measures it once while no tool's view is held", async () => {
      const { worker, source } = await openDecodedAt({ width: 4096, height: 2731 });

      expect(status?.sourceWidth).toBe(4096);
      expect(posts(worker, "render", source)).toHaveLength(1);
      expect(posts(worker, "computeHistogram", source)).toEqual([]);
    });

    it("draws the source with the panel bypass held when it lands, not when the photo opened", async () => {
      useDevelopStore.setState({ params: edit(0.5) });
      let finish = () => {};
      const finished = new Promise<void>((r) => (finish = r));
      vi.mocked(loadPhotoImage).mockImplementationOnce(async () => {
        await finished;
        return { kind: "bitmap", bitmap: new FakeBitmap(SOURCE_SIZE.width, SOURCE_SIZE.height) };
      });
      try {
        const { worker, progress } = await open(photo());
        await nextFrame();
        await act(async () => useDevelopStore.setState({ bypassedPanels: { "core.basic": true } }));
        await nextFrame();
        await act(async () => finish());
        await progress();

        const source = sourceIndex(worker, false);
        expect(source).toBeGreaterThanOrEqual(0);
        const [render] = posts(worker, "render", source);
        expect(paramsAt(worker, worker.posted.indexOf(render))?.exposure).toBe(
          DEFAULT_DEVELOP_PARAMS.exposure,
        );
      } finally {
        useDevelopStore.setState({ bypassedPanels: {} });
      }
    });

    // Crop mode's view widens the crop by the image's aspect, which the source's
    // first frame gives.
    it("draws a held tool's view again for the source's own aspect", async () => {
      const byAspect = (p: DevelopParams): DevelopParams => {
        const { width, height } = useDevelopStore.getState().sourceSize;
        return { ...p, crop: { x: 0, y: 0, width: width > 0 ? width / height : 1, height: 1 } };
      };
      useDevelopStore.setState({ params: { ...edit(0.5), straighten: 5 } });
      setCanvasTool("safelight.crop", { overlay: () => null, viewParams: byAspect });
      try {
        const upright = { width: 4000, height: 6000 };
        const { worker, source } = await openDecodedAt(upright);

        const renders = posts(worker, "render", source);
        expect(renders).toHaveLength(2);
        expect(paramsAt(worker, worker.posted.indexOf(renders[1]))?.crop).toEqual({ x: 0, y: 0, width: 4000 / 6000, height: 1 });
      } finally {
        setCanvasTool("safelight.crop", null);
      }
    });

    it("draws the edit as it is while a held tool's view throws", async () => {
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      useDevelopStore.setState({ params: edit(0.5) });
      setCanvasTool("acme.broken", {
        overlay: () => null,
        viewParams: () => {
          throw new Error("broken view");
        },
      });
      try {
        const { worker, source } = await openDecodedAt({ width: 4000, height: 6000 });
        const renders = posts(worker, "render", source);
        expect(renders.length).toBeGreaterThan(0);
        expect(paramsAt(worker, worker.posted.indexOf(renders[0]))?.exposure).toBe(0.5);
      } finally {
        setCanvasTool("acme.broken", null);
        forgetCallbackFailures("acme.broken");
        error.mockRestore();
      }
    });
  });

  describe("asking for the histogram", () => {
    it.each([
      ["decoded", false],
      ["already on the GPU", true],
    ])("asks for none beyond the one a photo's first render carries (%s)", async (_label, hit) => {
      const worker = await opened(hit);

      await act(async () => {
        worker.reply(frame(true));
        worker.reply(frame());
        await wait(400);
      });

      expect(posts(worker, "computeHistogram")).toEqual([]);
      // The clipping readouts need the extended histogram from the first one.
      const carrying = posts(worker, "render").filter((m) => m.cmd === "render" && m.wantHistogram);
      expect(carrying).not.toEqual([]);
      for (const m of carrying) expect(m).toMatchObject({ wantHistogram: true, wantExtended: true });
    });

    it("asks for one after one edit and its frame", async () => {
      const worker = await opened();
      const from = worker.posted.length;

      await editAndSettle(worker, 1);

      expect(posts(worker, "render", from)).toHaveLength(1);
      expect(posts(worker, "computeHistogram", from)).toHaveLength(1);
    });

    it("asks for none after a frame that only moved the view", async () => {
      const worker = await opened();
      await editAndSettle(worker, 1);
      const from = worker.posted.length;

      await act(async () => status?.setViewport({ x: 0, y: 0, w: 0.5, h: 0.5 }, 100, 100));
      await nextFrame();
      await act(async () => {
        worker.reply(frame());
        await wait(400);
      });

      expect(posts(worker, "render", from)).toHaveLength(1);
      expect(posts(worker, "computeHistogram", from)).toEqual([]);
    });

    it("asks for none while the coverage overlay fades", async () => {
      useDevelopStore.setState({ params: withMasks("a") });
      const worker = await opened();
      await editAndSettle(worker, 1);
      const from = worker.posted.length;

      await act(async () => useMaskCoverageView.setState({ maskId: "a" }));
      for (let i = 0; i < 40; i++) {
        await nextFrame();
        await act(async () => worker.reply(frame()));
      }
      await act(async () => {
        await wait(400);
      });

      expect(posts(worker, "setMaskViz", from).length).toBeGreaterThan(0);
      expect(posts(worker, "computeHistogram", from)).toEqual([]);
    });

    // Run twice: the bridge debounces its own repaints in a module-level frame
    // request that outlives it, so a test leaving one queued stops the next.
    it.each(["first", "second"])(
      "asks for one after an extension's stages change (%s time)",
      async () => {
        const worker = await opened();
        await editAndSettle(worker, 1);
        const from = worker.posted.length;
        const stages = useRegistry.getState().processingStages;
        let renders = 0;
        let histograms = 0;

        try {
          const added: RegisteredProcessingStage = {
            id: "acme.added",
            name: "Added",
            phase: "scene-linear",
            glsl: "",
            uniforms: [],
            extensionId: "acme",
          };
          await act(async () =>
            useRegistry.setState({ processingStages: { ...stages, [added.id]: added } }),
          );
          await nextFrame();
          await act(async () => {
            worker.reply(frame());
            await wait(400);
          });
          renders = posts(worker, "render", from).length;
          histograms = posts(worker, "computeHistogram", from).length;
        } finally {
          await act(async () => useRegistry.setState({ processingStages: stages }));
          await nextFrame();
        }

        expect(renders).toBe(1);
        expect(histograms).toBe(1);
      },
    );

    it("with live histogram off, settles into one after the last frame of a drag", async () => {
      useSettings.setState({ liveHistogram: false });
      const worker = await opened();
      const from = worker.posted.length;

      for (let i = 1; i <= 4; i++) {
        await act(async () => {
          useDevelopStore.setState({ params: edit(0.5 + i / 10) });
        });
        await nextFrame();
        await act(async () => {
          worker.reply(frame());
          await wait(40);
        });
      }
      expect(posts(worker, "computeHistogram", from)).toEqual([]);
      await act(async () => {
        await wait(400);
      });

      expect(posts(worker, "render", from)).toHaveLength(4);
      expect(posts(worker, "computeHistogram", from)).toHaveLength(1);
      expect(lastIndexOf(worker, "computeHistogram")).toBeGreaterThan(lastIndexOf(worker, "render"));
    });

    // Auto Tone and Auto WB wait for each step's histogram (use-auto-adjust.ts) before
    // measuring again; a slow render must not add the whole debounce to each step.
    it("with live histogram off, settles counted from the edit, not from a slow frame", async () => {
      useSettings.setState({ liveHistogram: false });
      const worker = await opened();
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
      try {
        const from = worker.posted.length;

        await act(async () => {
          useDevelopStore.setState({ params: edit(1) });
        });
        await nextFrame();
        await act(async () => {
          await vi.advanceTimersByTimeAsync(300);
          worker.reply(frame());
        });
        await act(async () => {
          await vi.advanceTimersByTimeAsync(20);
        });

        expect(posts(worker, "render", from)).toHaveLength(1);
        expect(posts(worker, "computeHistogram", from)).toHaveLength(1);
      } finally {
        vi.useRealTimers();
      }
    });

    // The next edit's render goes as the frame before it is answered, so the histogram
    // that frame schedules comes due behind it, and the worker measures it.
    it("with live histogram on, measures the last render of a drag", async () => {
      const worker = await opened();
      const from = worker.posted.length;

      await act(async () => {
        useDevelopStore.setState({ params: edit(1) });
      });
      await act(async () => {
        worker.reply(frame());
        useDevelopStore.setState({ params: edit(2) });
      });
      await act(async () => {
        await wait(40);
      });
      const sent = posts(worker, "render", from);
      expect(sent).toHaveLength(2);
      expect(paramsAt(worker, worker.posted.indexOf(sent[1]))?.exposure).toBe(2);
      expect(posts(worker, "computeHistogram", from)).toHaveLength(1);
      expect(lastIndexOf(worker, "computeHistogram")).toBeGreaterThan(lastIndexOf(worker, "render"));

      await act(async () => {
        worker.reply(frame());
        await wait(400);
      });

      expect(posts(worker, "render", from)).toHaveLength(2);
      expect(posts(worker, "computeHistogram", from)).toHaveLength(1);
    });

    // The histogram a frame schedules can come due while the render of the drag's last
    // edit waits its turn in the bridge. Sent on its own then, the worker would measure
    // the render ahead of it, and the last edit would go unmeasured.
    it("with live histogram on, measures the last render of a drag that waited its turn", async () => {
      useSettings.setState({ liveHistogram: true });
      const worker = await opened();
      const from = worker.posted.length;
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      try {
        await act(async () => useDevelopStore.setState({ params: edit(1) }));
        await nextFrame();
        await act(async () => useDevelopStore.setState({ params: edit(2) }));
        await nextFrame();
        // Edit 1's frame: edit 2's render goes, and the frame schedules a histogram.
        await act(async () => worker.reply(frame()));
        // The last edit, whose render waits behind edit 2's while the histogram comes due.
        await act(async () => useDevelopStore.setState({ params: edit(3) }));
        await nextFrame();
        await act(async () => {
          await vi.advanceTimersByTimeAsync(100);
        });
        // Edit 2's frame: the last edit's render goes.
        await act(async () => worker.reply(frame()));

        const sent = worker.posted.slice(from).filter((m): m is Render => m.cmd === "render");
        expect(sent).toHaveLength(3);
        const last = sent[2];
        expect(paramsAt(worker, worker.posted.indexOf(last))?.exposure).toBe(3);
        expect(last).toMatchObject({ wantHistogram: true, wantExtended: true });
        expect(posts(worker, "computeHistogram", from)).toEqual([]);

        const measured = histogram();
        await act(async () => {
          worker.reply({
            type: "frame",
            seq: last.seq,
            bitmap: new FakeBitmap(10, 10),
            width: 10,
            height: 10,
            ...worker.sourceOf(last.seq),
            histogram: measured,
          });
          await vi.advanceTimersByTimeAsync(500);
        });
        expect(useDevelopStore.getState().histogram).toBe(measured);
        expect(posts(worker, "computeHistogram", from)).toEqual([]);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  // The worker draws renders in the order they come. While it was slower than the
  // display, each render the view asked for queued behind the one it was drawing, and
  // the image kept changing after the user let go.
  describe("while the worker is slower than the display", () => {
    it("posts one render at a time, then only the last edit's", async () => {
      const worker = await opened();
      const from = worker.posted.length;

      for (let i = 1; i <= 5; i++) {
        await act(async () => useDevelopStore.setState({ params: edit(0.5 + i / 10) }));
        await nextFrame();
      }
      expect(posts(worker, "render", from)).toHaveLength(1);

      await act(async () => worker.reply(frame()));
      const sent = posts(worker, "render", from);
      expect(sent).toHaveLength(2);
      expect(paramsAt(worker, worker.posted.indexOf(sent[1]))?.exposure).toBe(1);

      await act(async () => worker.reply(frame()));
      await frames(3);
      expect(posts(worker, "render", from)).toHaveLength(2);
    });

    // Moving to another photo, the render that waited behind the last frame of the
    // photo before goes to a worker with no source yet, which skips it. The next
    // photo's own first render waits behind that one, and the skip must send it.
    it.each([
      ["decoded", false],
      ["already on the GPU", true],
    ])("draws the next photo, %s, once a render waiting at the switch is skipped", async (_label, hit) => {
      const shot = (id: string) => photo({ id, filename: `${id}.jpg`, relPath: `${id}.jpg` });
      useDevelopStore.setState({ photoId: "a", params: edit(0.5) });
      const { worker, rerender } = await open(shot("a"));
      await nextFrame();
      await answerRenders(worker);

      await act(async () => useDevelopStore.setState({ params: edit(1) }));
      await nextFrame();
      await act(async () => useDevelopStore.setState({ params: edit(1.5) }));
      await nextFrame();
      const drawing = worker.inFlight();
      if (!drawing) throw new Error("no render in flight");

      FakeWorker.hits = hit;
      worker.holding = true;
      const switchAt = worker.posted.length;
      act(() => {
        useDevelopStore.setState({ photoId: "b", params: edit(2) });
        rerender(<Develop subject={shot("b")} />);
      });
      // The first photo's frame comes back before the next one's source is asked for.
      const late = new FakeBitmap(10, 10);
      worker.reply({
        type: "frame",
        seq: drawing.seq,
        bitmap: late,
        width: 10,
        height: 10,
        ...worker.sourceOf(drawing.seq),
      });
      const answered = new Set<number>();
      await act(async () => {
        await settle();
        answerBinds(worker, hit, answered);
        await settle();
        answerBinds(worker, hit, answered);
        await settle();
      });

      const source = sourceIndex(worker, hit, switchAt);
      expect(source).toBeGreaterThanOrEqual(switchAt);
      const afterSource = () =>
        worker.posted.slice(source).filter((m): m is Render => m.cmd === "render");
      expect(afterSource()).toEqual([]);

      await act(async () => worker.release());
      const [first] = afterSource();
      expect(afterSource()).toHaveLength(1);
      expect(first).toMatchObject({ wantHistogram: true, wantExtended: true });
      expect(paramsAt(worker, worker.posted.indexOf(first))?.exposure).toBe(2);

      const shown = new FakeBitmap(10, 10);
      const measured = histogram();
      await act(async () => {
        worker.reply({
          type: "frame",
          seq: first.seq,
          bitmap: shown,
          width: 10,
          height: 10,
          ...worker.sourceOf(first.seq),
          histogram: measured,
        });
      });
      expect(drawn).not.toContain(late);
      expect(drawn.at(-1)).toBe(shown);
      expect(useDevelopStore.getState().histogram).toBe(measured);
    });
  });

  // The stage bag the worker draws with: the photo's own, and the built-in denoise
  // stage's entries made from its params.
  describe("the extension stages' params", () => {
    const nr = { ...edit(0.5), luminanceNR: 40 };
    const bag = { "ext.grain.amount": 0.3 };
    const expected = (params: DevelopParams) => ({ ...bag, ...denoiseBag(params) });

    beforeEach(() => {
      useDevelopStore.setState({ ...loaded("next", nr), paramBag: bag });
    });

    it.each([
      ["decoded", false],
      ["already on the GPU", true],
    ])("go with the photo's source %s, and with each edit", async (_label, hit) => {
      const { worker } = await open(photo(), hit);
      const first = worker.inFlight();
      if (!first) throw new Error("no render in flight");
      expect(bagAt(worker, worker.posted.indexOf(first))).toEqual(expected(nr));
      await answerRenders(worker);

      const more = { ...nr, luminanceNR: 60 };
      act(() => useDevelopStore.setState({ params: more }));
      await nextFrame();
      const after = worker.inFlight();
      if (!after) throw new Error("no render for the edit");
      expect(bagAt(worker, worker.posted.indexOf(after))).toEqual(expected(more));
    });
  });

  // A slider tick goes from the store to the worker: no render of the view, and no
  // animation frame after it, stands between them. No frame runs in these once the
  // photo is open.
  describe("pushing an edit to the worker", () => {
    const rendersFrom = (worker: FakeWorker, from: number) =>
      worker.posted.slice(from).filter((m): m is Render => m.cmd === "render");
    const exposureAt = (worker: FakeWorker, request: Render) =>
      paramsAt(worker, worker.posted.indexOf(request))?.exposure;

    afterEach(() => {
      useDevelopStore.setState({ previewParams: null, previewParamBag: null });
    });

    it("renders a param change at once", async () => {
      const worker = await opened();
      const from = worker.posted.length;

      await act(async () => useDevelopStore.getState().setParam("exposure", 1));

      const sent = rendersFrom(worker, from);
      expect(sent).toHaveLength(1);
      expect(exposureAt(worker, sent[0])).toBe(1);
    });

    it("renders a param and a stage param set in the same tick once, with both", async () => {
      const worker = await opened();
      const from = worker.posted.length;

      await act(async () => {
        useDevelopStore.getState().setParam("exposure", 1);
        useDevelopStore.getState().setDynParams({ "ext.grain.amount": 0.3 });
      });

      const sent = rendersFrom(worker, from);
      expect(sent).toHaveLength(1);
      const at = worker.posted.indexOf(sent[0]);
      expect(paramsAt(worker, at)?.exposure).toBe(1);
      expect(bagAt(worker, at)?.["ext.grain.amount"]).toBe(0.3);
    });

    it("renders a hover preview, and the edit again once it ends", async () => {
      const worker = await opened();
      let from = worker.posted.length;

      await act(async () => useDevelopStore.setState({ previewParams: edit(2) }));
      let sent = rendersFrom(worker, from);
      expect(sent).toHaveLength(1);
      expect(exposureAt(worker, sent[0])).toBe(2);

      await answerRenders(worker);
      from = worker.posted.length;
      await act(async () => useDevelopStore.setState({ previewParams: null }));
      sent = rendersFrom(worker, from);
      expect(sent).toHaveLength(1);
      expect(exposureAt(worker, sent[0])).toBe(0.5);
    });

    it("renders a held tool's view of the edit at once", async () => {
      const worker = await opened();
      const from = worker.posted.length;
      try {
        await act(async () =>
          setCanvasTool("acme.view", {
            overlay: () => null,
            viewParams: (p) => ({ ...p, exposure: 3 }),
          }),
        );
        const sent = rendersFrom(worker, from);
        expect(sent).toHaveLength(1);
        expect(exposureAt(worker, sent[0])).toBe(3);
      } finally {
        act(() => setCanvasTool("acme.view", null));
      }
    });

    it("draws a drag of a param the view doesn't show without drawing the view again", async () => {
      vi.stubGlobal("ResizeObserver", FixedFrameObserver);
      let commits = 0;
      const keepZoom = () => {};
      function Canvas({ subject }: { subject: CatalogPhoto }) {
        return (
          <Profiler id="develop-canvas" onRender={() => commits++}>
            <DevelopCanvas photo={subject} zoom={null} onZoomChange={keepZoom} />
          </Profiler>
        );
      }
      const { worker } = await open(photo(), false, Canvas);
      await nextFrame();
      await answerRenders(worker);
      await act(async () => {
        await wait(400);
      });
      const before = commits;

      for (let i = 1; i <= 10; i++) {
        await act(async () => useDevelopStore.getState().setParam("exposure", 0.5 + i / 10));
      }

      expect(commits - before).toBeLessThanOrEqual(1);
      expect(paramsAt(worker, worker.posted.length)?.exposure).toBe(1.5);
    });

    it("renders the window a zoom settles on at once", async () => {
      const worker = await opened();
      const from = worker.posted.length;

      await act(async () => status?.setViewport({ x: 0, y: 0, w: 0.5, h: 0.5 }, 100, 100));

      const sent = rendersFrom(worker, from);
      expect(sent).toHaveLength(1);
      const window = worker.posted.findIndex((m, i) => i >= from && m.cmd === "setViewport");
      expect(window).toBeGreaterThanOrEqual(from);
      expect(window).toBeLessThan(worker.posted.indexOf(sent[0]));
    });

    it("sends nothing for an edit made as the view goes", async () => {
      const { worker, unmount } = await open(photo());
      await nextFrame();
      await answerRenders(worker);
      const from = worker.posted.length;

      act(() => {
        useDevelopStore.getState().setParam("exposure", 1);
        unmount();
      });
      await act(async () => {
        await settle();
      });

      expect(rendersFrom(worker, from)).toEqual([]);
    });

    // The worker posts the histogram a render asked for after its frame (histogramFollows).
    it("asks for no histogram after a frame whose own histogram follows it", async () => {
      const worker = await opened();
      const from = worker.posted.length;

      await act(async () => useDevelopStore.getState().setParam("exposure", 1));
      const seq = worker.inFlight()?.seq ?? 0;
      await act(async () => {
        worker.reply({
          type: "frame",
          seq,
          bitmap: new FakeBitmap(10, 10),
          width: 10,
          height: 10,
          ...worker.sourceOf(seq),
          histogramFollows: true,
        });
        await wait(400);
      });

      expect(posts(worker, "computeHistogram", from)).toEqual([]);
    });

    function followingFrame(worker: FakeWorker): WorkerResponse {
      const seq = worker.inFlight()?.seq ?? 0;
      return {
        type: "frame",
        seq,
        bitmap: new FakeBitmap(10, 10),
        width: 10,
        height: 10,
        ...worker.sourceOf(seq),
        histogramFollows: true,
      };
    }

    it("asks for none after the histogram that followed a frame has arrived", async () => {
      const worker = await opened();
      await act(async () => useDevelopStore.getState().setParam("exposure", 1));
      await act(async () => {
        worker.reply(followingFrame(worker));
        worker.reply({ type: "histogram", histogram: histogram() });
        await wait(400);
      });
      const from = worker.posted.length;

      await act(async () => status?.setViewport({ x: 0, y: 0, w: 0.5, h: 0.5 }, 100, 100));
      await act(async () => {
        worker.reply(frame());
        await wait(400);
      });

      expect(posts(worker, "render", from)).toHaveLength(1);
      expect(posts(worker, "computeHistogram", from)).toEqual([]);
    });

    it("asks again at the next frame when the histogram that followed one failed", async () => {
      const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const worker = await opened();
      await act(async () => useDevelopStore.getState().setParam("exposure", 1));
      await act(async () => {
        worker.reply(followingFrame(worker));
        worker.reply({ type: "histogramError", message: "histogram failed: readPixels" });
        await wait(400);
      });
      const from = worker.posted.length;
      expect(posts(worker, "computeHistogram", from)).toEqual([]);

      await act(async () => status?.setViewport({ x: 0, y: 0, w: 0.5, h: 0.5 }, 100, 100));
      await act(async () => {
        worker.reply(frame());
        await wait(400);
      });

      expect(posts(worker, "computeHistogram", from)).toHaveLength(1);
      expect(error).toHaveBeenCalledWith("[render-worker]", expect.stringContaining("readPixels"));
      error.mockRestore();
    });

    it("renders a viewport change and an edit of the same task once", async () => {
      const worker = await opened();
      const from = worker.posted.length;

      await act(async () => {
        status?.setViewport({ x: 0, y: 0, w: 0.5, h: 0.5 }, 100, 100);
        useDevelopStore.getState().setParam("exposure", 1);
      });
      await answerRenders(worker);

      expect(posts(worker, "render", from)).toHaveLength(1);
    });
  });
});

// Holding the arrow key through a folder of RAWs asks for a decode of every photo
// passed. Each waits for one of a few decoders, so the photo stopped on would wait
// behind all of them. A photo left gives up its place in the queue.
describe("useDevelopRenderer leaving a photo before its decode starts", () => {
  const raw = (id: string) => photo({ id, filename: `${id}.nef`, relPath: `${id}.nef` });
  let order: string[];
  let libraw: ReturnType<typeof startLibRawPlaces>;

  /** Takes every decoder, as decodes of other photos would. */
  async function busyDecoders(): Promise<HeldPlace[]> {
    const held: HeldPlace[] = [];
    for (let i = 0; i < LIBRAW_PLACES; i++) {
      const place = await libraw.take();
      if (!place) throw new Error("no decoder to take");
      held.push(place);
    }
    return held;
  }

  /** Moves the open view to `next`, which isn't on the GPU. */
  async function moveTo(view: Awaited<ReturnType<typeof open>>, next: CatalogPhoto) {
    const { worker, rerender } = view;
    const answered = new Set(
      worker.posted.flatMap((m) => (m.cmd === "bindSource" ? [m.reqId] : [])),
    );
    await act(async () => {
      useDevelopStore.setState({ photoId: next.id });
      rerender(<Develop subject={next} />);
      await settle();
    });
    await act(async () => {
      answerBinds(worker, false, answered);
      await settle();
    });
  }

  beforeEach(() => {
    libraw = startLibRawPlaces();
    order = [];
    // A load waits for a decoder as libraw's does, and gives it back once done.
    vi.mocked(loadPhotoImage).mockImplementation(async (p, opts) => {
      const place = await libraw.take({ background: opts?.background, signal: opts?.signal });
      if (!place) {
        order.push(`${p.id} dropped`);
        return null;
      }
      order.push(p.id);
      place.release();
      return { kind: "float", data: new Float32Array(24), width: 3, height: 2 };
    });
  });

  afterEach(() => {
    vi.mocked(loadPhotoImage).mockReset();
    stopFakeLibRaw();
    status = null;
  });

  it("drops the decode of the photo left and decodes the next one first", async () => {
    const busy = await busyDecoders();
    useDevelopStore.setState({ photoId: "a" });
    const view = await open(raw("a"));
    expect(order).toEqual([]);

    await moveTo(view, raw("b"));
    await act(async () => {
      busy[0].release();
      await settle();
    });

    expect(order).toEqual(["a dropped", "b"]);
  });

  it("drops its waiting decode when the view closes", async () => {
    const busy = await busyDecoders();
    useDevelopStore.setState({ photoId: "a" });
    await open(raw("a"));

    cleanup();
    await act(async () => {
      busy[0].release();
      await settle();
    });

    expect(order).toEqual(["a dropped"]);
  });

  it("drops a neighbour's waiting decode when moving to another photo", async () => {
    useCatalogStore.setState({ photos: [raw("a"), raw("b"), raw("c")] });
    useUIStore.setState({
      filter: NO_FILTER,
      sortField: "filename",
      sortDirection: "asc",
      activeFolder: null,
    });
    useDevelopStore.setState({ photoId: "b" });
    const view = await open(raw("b"));
    expect(order).toEqual(["b"]);
    const busy = await busyDecoders();
    await decodeAhead(view.worker, () => {
      const prefetch = vi.mocked(loadPhotoImage).mock.calls.find(([p]) => p.id === "c");
      expect(prefetch?.[1]).toMatchObject({ background: true });
    });

    await moveTo(view, raw("a"));
    await act(async () => {
      for (const place of busy) place.release();
      await settle();
    });

    expect(order).toEqual(["b", "c dropped", "a"]);
  });

  // libraw can't be stopped once it runs; the decode fills the cache all the same.
  it("lets a decode already running finish, and hands nothing of it to the view", async () => {
    let finish = () => {};
    const finished = new Promise<void>((r) => (finish = r));
    vi.mocked(loadPhotoImage).mockImplementationOnce(async (p) => {
      order.push(p.id);
      await finished;
      return { kind: "float", data: new Float32Array(24), width: 3, height: 2 };
    });
    useDevelopStore.setState({ photoId: "a" });
    const view = await open(raw("a"));
    const switchAt = view.worker.posted.length;

    await moveTo(view, raw("b"));
    await act(async () => {
      finish();
      await settle();
    });

    const uploads = view.worker.posted
      .slice(switchAt)
      .flatMap((m) => (m.cmd === "uploadSource" && m.target === "main" ? [m.key] : []));
    expect(order).toEqual(["a", "b"]);
    expect(uploads).toEqual(["b:0"]);
  });
});

// Opening a photo shows its stored preview, then the camera's preview, then the full
// decode. They are the same photo, so each eases into the next; another photo, or
// photos passed in a rush, cut. Animation frames are run by hand.
describe("useDevelopRenderer easing between what it shows of a photo", () => {
  // The shape of the stored preview, so a fade of one into the other lines up.
  const FRAME = { width: 1500, height: 1000 };
  const shot = (id: string, over: Partial<CatalogPhoto> = {}) =>
    photo({ id, filename: `${id}.jpg`, relPath: `${id}.jpg`, ...over });
  let frameQueue: Map<number, FrameRequestCallback>;
  let clock: number;

  beforeEach(() => {
    frameQueue = new Map();
    let nextId = 1;
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      const id = nextId++;
      frameQueue.set(id, cb);
      return id;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => frameQueue.delete(id));
    clock = 10_000;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    FakeWorker.residentSize = SOURCE_SIZE;
    // The fade's CSS fallback, whose overlay styles say when a fade starts and stops.
    // The Element.animate path is canvas-crossfade's own to test.
    Object.defineProperty(HTMLCanvasElement.prototype, "animate", { configurable: true, value: undefined });
  });

  afterEach(() => {
    Reflect.deleteProperty(HTMLCanvasElement.prototype, "animate");
    vi.mocked(performance.now).mockRestore();
    status = null;
  });

  async function frames(n: number) {
    for (let i = 0; i < n; i++) {
      await act(async () => {
        const due = [...frameQueue.values()];
        frameQueue.clear();
        for (const cb of due) cb(0);
      });
    }
  }

  const developCanvas = () => document.querySelector<HTMLCanvasElement>("canvas:not([data-fade])");

  /** The copies the fade overlay took, in order. */
  const copies = () => paints.filter((p) => p.canvas === fadeCanvas() && p.op === "draw");

  /** Moves the open view to `next`, `after` ms after the photo before was opened. */
  async function moveTo(
    view: Awaited<ReturnType<typeof open>>,
    next: CatalogPhoto,
    after: number,
    hit: boolean,
  ) {
    const { worker, rerender } = view;
    const answered = new Set(
      worker.posted.flatMap((m) => (m.cmd === "bindSource" ? [m.reqId] : [])),
    );
    clock += after;
    FakeWorker.hits = hit;
    await act(async () => {
      useDevelopStore.setState({ photoId: next.id });
      rerender(<Develop subject={next} />);
      await settle();
    });
    await act(async () => {
      answerBinds(worker, hit, answered);
      await settle();
    });
  }

  it.each([
    ["decoded", false],
    ["already on the GPU", true],
  ])("eases the stored preview into the first frame of the source %s", async (_label, hit) => {
    const { worker } = await open(photo(), hit);
    expect(drawn).toEqual([decoded[0]]);

    await answerRenders(worker, FRAME);

    const order = paints
      .filter((p) => p.op === "draw")
      .map((p) => (p.canvas === fadeCanvas() ? "copy" : p.image === decoded[0] ? "stored" : "frame"));
    expect(order).toEqual(["stored", "copy", "frame"]);
    expect(copies()[0].image).toBe(developCanvas());
    const fade = fadeCanvas();
    expect(fade?.style.opacity).toBe("1");

    await frames(2);
    expect(fade?.style.transition).toBe("opacity 150ms ease-out");
    expect(fade?.style.opacity).toBe("0");
  });

  it("eases the camera's preview into the full decode, more slowly", async () => {
    let finish = () => {};
    const finished = new Promise<void>((r) => (finish = r));
    vi.mocked(loadPhotoImage).mockImplementationOnce(async (_photo, opts) => {
      opts?.onPreview?.({ kind: "bitmap", bitmap: new FakeBitmap(FRAME.width, FRAME.height) });
      await finished;
      return { kind: "bitmap", bitmap: new FakeBitmap(SOURCE_SIZE.width, SOURCE_SIZE.height) };
    });
    const { worker, progress } = await open(photo());

    await answerRenders(worker, FRAME);
    expect(status?.tier).toBe("preview");
    await frames(2);
    expect(fadeCanvas()?.style.transition).toBe("opacity 150ms ease-out");

    await act(async () => finish());
    await progress();
    await answerRenders(worker, FRAME);
    expect(status?.tier).toBe("final");
    expect(copies()).toHaveLength(2);
    await frames(2);
    expect(fadeCanvas()?.style.transition).toBe("opacity 220ms ease-out");
  });

  /** Photo "a" open, eased into its source, with nothing left for the worker to draw. */
  async function settledOnA() {
    useDevelopStore.setState({ photoId: "a" });
    const view = await open(shot("a"), true);
    await answerRenders(view.worker, FRAME);
    await frames(2);
    await answerRenders(view.worker, FRAME);
    return view;
  }

  it("cuts from another photo's camera preview to one still on the GPU", async () => {
    vi.mocked(loadPhotoImage).mockImplementationOnce(async (_photo, opts) => {
      opts?.onPreview?.({ kind: "bitmap", bitmap: new FakeBitmap(FRAME.width, FRAME.height) });
      return new Promise<null>(() => {});
    });
    useDevelopStore.setState({ photoId: "a" });
    const view = await open(shot("a"));
    await answerRenders(view.worker, FRAME);
    await frames(2);
    await answerRenders(view.worker, FRAME);
    expect(status?.tier).toBe("preview");
    const before = copies().length;

    await moveTo(view, shot("b", { thumbnailBlob: null }), 1000, true);
    await answerRenders(view.worker, FRAME);

    expect(status?.tier).toBe("final");
    expect(copies()).toHaveLength(before);
    expect(fadeCanvas()?.style.opacity).toBe("0");
  });

  it("cuts from another photo's stored preview to one still on the GPU", async () => {
    holdSource = new Promise<void>(() => {});
    useDevelopStore.setState({ photoId: "a" });
    const view = await open(shot("a"));
    expect(status?.tier).toBe("stored");

    await moveTo(view, shot("b", { thumbnailBlob: null }), 1000, true);
    await answerRenders(view.worker, FRAME);

    expect(status?.tier).toBe("final");
    expect(copies()).toEqual([]);
  });

  // React's StrictMode runs a view's effects twice as it mounts; that is one open.
  it("eases a photo whose view ran its effects twice as it opened", async () => {
    const { worker } = await open(photo(), true, Develop, true);
    expect(status?.tier).toBe("stored");

    await answerRenders(worker, FRAME);

    expect(status?.tier).toBe("final");
    expect(copies()).toHaveLength(1);
  });

  it("cuts to a frame of another shape than the stored preview", async () => {
    const { worker } = await open(photo(), true);
    await answerRenders(worker, { width: 1000, height: 1500 });
    expect(status?.tier).toBe("final");
    expect(copies()).toEqual([]);
  });

  // The overlay is placed by the canvas's window: left showing, the old picture would
  // sit where the new window's pixels belong until the fade ends.
  it("hides a fade still running when a frame of another window comes", async () => {
    const { worker } = await open(photo(), true);
    await answerRenders(worker, FRAME);
    const fade = fadeCanvas();
    expect(fade?.style.opacity).toBe("1");

    act(() => getRenderBridge().render(false));
    const next = worker.inFlight();
    if (!next) throw new Error("no render in flight");
    await act(async () => worker.reply(frameFor(next, FRAME, { x: 0, y: 0, w: 0.5, h: 0.5 })));

    expect(status?.bufferWindow).toEqual({ x: 0, y: 0, w: 0.5, h: 0.5 });
    expect(fade?.style.opacity).toBe("0");
    expect(fade?.style.transition).toBe("none");
  });

  // The overlay is laid out in the canvas's box, which follows the new shape: left
  // showing, the old picture would be stretched into it until the fade ends.
  it("hides a fade still running when a frame of another shape comes", async () => {
    const { worker } = await open(photo(), true);
    await answerRenders(worker, FRAME);
    const fade = fadeCanvas();
    expect(fade?.style.opacity).toBe("1");

    act(() => getRenderBridge().render(false));
    await answerRenders(worker, { width: 1000, height: 1500 });

    expect(developCanvas()?.width).toBe(1000);
    expect(fade?.style.opacity).toBe("0");
    expect(fade?.style.transition).toBe("none");
    await frames(2);
    expect(fade?.style.opacity).toBe("0");
  });

  it.each([
    [100, 0],
    [200, 1],
  ])("opened %i ms after the photo before, eases %i time(s) into its source", async (gap, eases) => {
    const view = await settledOnA();
    const before = copies().length;

    await moveTo(view, shot("b"), gap, true);
    expect(status?.tier).toBe("stored");
    await answerRenders(view.worker, FRAME);

    expect(status?.tier).toBe("final");
    expect(copies().length - before).toBe(eases);
  });

  it("stops a fade still running when it moves to another photo", async () => {
    useDevelopStore.setState({ photoId: "a" });
    const view = await open(shot("a"), true);
    await answerRenders(view.worker, FRAME);
    const fade = fadeCanvas();
    expect(fade?.style.opacity).toBe("1");

    await moveTo(view, shot("b", { thumbnailBlob: null }), 1000, false);
    expect(fade?.style.opacity).toBe("0");
    expect(fade?.style.transition).toBe("none");
    expect(fade?.width).toBe(0);

    await frames(2);
    expect(fade?.style.opacity).toBe("0");
    expect(fade?.style.transition).toBe("none");
  });

  it("cuts when Reduce motion is on", async () => {
    document.documentElement.classList.add("sl-reduce-motion");
    try {
      const { worker } = await open(photo(), true);
      await answerRenders(worker, FRAME);
      await frames(2);
      expect(status?.tier).toBe("final");
      expect(copies()).toEqual([]);
    } finally {
      document.documentElement.classList.remove("sl-reduce-motion");
    }
  });

  // Undo, redo, a History step, a preset, a reset: the look jumps to a known end, which
  // eases in. Drags and strokes follow the hand, and so cut.
  describe("into a discrete edit", () => {
    /** Lands a discrete edit, as undo does: the look and the count in one set. */
    const discrete = (exposure: number) =>
      act(async () => {
        useDevelopStore.setState((s) => ({ params: edit(exposure), discreteEdits: s.discreteEdits + 1 }));
      });

    it("eases in the first frame drawn after the edit, not the one already in flight", async () => {
      const view = await settledOnA();
      const before = copies().length;
      act(() => getRenderBridge().render(false));
      const old = view.worker.inFlight();
      if (!old) throw new Error("no render in flight");

      clock += 1000;
      await discrete(1);
      await act(async () => view.worker.reply(frameFor(old, FRAME)));
      expect(copies()).toHaveLength(before);

      await answerRenders(view.worker, FRAME);
      expect(copies()).toHaveLength(before + 1);
      await frames(2);
      expect(fadeCanvas()?.style.transition).toBe("opacity 140ms ease-out");
    });

    it("cuts to a live write, and stops a fade still running", async () => {
      const view = await settledOnA();
      clock += 1000;
      await discrete(1);
      await answerRenders(view.worker, FRAME);
      const before = copies().length;
      expect(fadeCanvas()?.style.opacity).toBe("1");

      await act(async () => useDevelopStore.getState().setParam("exposure", 1.2));
      expect(fadeCanvas()?.style.opacity).toBe("0");
      await answerRenders(view.worker, FRAME);
      expect(copies()).toHaveLength(before);
    });

    it("cuts steps taken in quick succession, as a held Ctrl+Z takes them", async () => {
      const view = await settledOnA();
      clock += 1000;
      await discrete(1);
      await answerRenders(view.worker, FRAME);
      const before = copies().length;

      clock += 100;
      await discrete(2);
      expect(fadeCanvas()?.style.opacity).toBe("0");
      await answerRenders(view.worker, FRAME);
      expect(copies()).toHaveLength(before);
    });

    // Undoing a crop-only step while crop mode holds the canvas draws nothing new (crop
    // mode draws the whole image): no render goes, and a fade left armed would ease the
    // next unrelated frame (the clipping toggle, say).
    it("leaves nothing armed for an edit that draws nothing new", async () => {
      const view = await settledOnA();
      act(() => setCanvasTool("acme.crop", { overlay: () => null, viewParams: (p) => ({ ...p, crop: { x: 0, y: 0, width: 1, height: 1 } }) }));
      await answerRenders(view.worker, FRAME);
      await frames(2);
      await answerRenders(view.worker, FRAME);
      const before = copies().length;
      const renders = () => view.worker.posted.filter((m) => m.cmd === "render").length;
      const rendersBefore = renders();
      try {
        clock += 1000;
        await act(async () => {
          useDevelopStore.setState((s) => ({
            params: { ...s.params, crop: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 } },
            discreteEdits: s.discreteEdits + 1,
          }));
        });
        expect(renders()).toBe(rendersBefore);

        act(() => getRenderBridge().render(false));
        await answerRenders(view.worker, FRAME);
        expect(copies()).toHaveLength(before);
      } finally {
        act(() => setCanvasTool("acme.crop", null));
      }
    });

    it("eases in a preset applied other than the one hovered", async () => {
      const view = await settledOnA();
      await act(async () => useDevelopStore.getState().setPreviewParams(edit(2)));
      await answerRenders(view.worker, FRAME);
      await frames(2);
      const before = copies().length;

      clock += 1000;
      await act(async () => {
        useDevelopStore.setState((s) => ({
          params: edit(3),
          previewParams: null,
          previewParamBag: null,
          discreteEdits: s.discreteEdits + 1,
        }));
      });
      await answerRenders(view.worker, FRAME);
      expect(copies()).toHaveLength(before + 1);
    });

    // The arrow key while a preset is hovered: loading the next photo's edit clears the
    // hover, which is no hover ending on this photo.
    it("doesn't take loading another photo's edit for the hover ending", async () => {
      const view = await settledOnA();
      await act(async () => useDevelopStore.getState().setPreviewParams(edit(2)));
      await answerRenders(view.worker, FRAME);
      await frames(2);
      const before = copies().length;

      act(() => getRenderBridge().render(false));
      await act(async () => {
        useDevelopStore.setState({ ...loaded("b", edit(1)), previewParams: null, previewParamBag: null });
      });
      await answerRenders(view.worker, FRAME);
      expect(copies()).toHaveLength(before);
    });

    it("eases the Presets hover in on the frame of its look, and the apply after it once", async () => {
      const view = await settledOnA();
      const before = copies().length;
      await act(async () => useDevelopStore.getState().setPreviewParams(edit(2)));
      expect(copies()).toHaveLength(before);
      await answerRenders(view.worker, FRAME);
      expect(copies()).toHaveLength(before + 1);
      await frames(2);
      expect(fadeCanvas()?.style.transition).toBe("opacity 220ms ease-out");

      // applyPreset's set: the hovered look becomes the edit.
      clock += 1000;
      await act(async () => {
        useDevelopStore.setState((s) => ({
          params: s.previewParams ?? s.params,
          paramBag: s.previewParamBag ?? s.paramBag,
          previewParams: null,
          previewParamBag: null,
          discreteEdits: s.discreteEdits + 1,
        }));
      });
      await answerRenders(view.worker, FRAME);
      expect(copies()).toHaveLength(before + 1);
    });
  });
});

// DevelopStage builds a new view per photo, and canvas-handover holds the photo before
// over the new view's blank canvas for a moment (see "DevelopCanvas handing its
// picture" below). A view keeps its picture only while its own photo loads again.
describe("useDevelopRenderer leaving the photo before", () => {
  const shot = (id: string, over: Partial<CatalogPhoto> = {}) =>
    photo({ id, filename: `${id}.jpg`, relPath: `${id}.jpg`, ...over });
  const clears = () => paints.filter((p) => p.op === "clear");

  afterEach(() => {
    vi.useRealTimers();
    status = null;
  });

  // Its folder came back, say: the same photo loads again, and what shows is still it.
  it("keeps the picture of a photo that loads again", async () => {
    useDevelopStore.setState({ photoId: "a" });
    const view = await open(shot("a", { thumbnailBlob: null }), true);
    await answerRenders(view.worker);
    const develop = document.querySelector<HTMLCanvasElement>("canvas:not([data-fade])");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldClearNativeTimers: true });
    await act(async () => {
      useCatalogStore.setState({ fileAccessNonce: useCatalogStore.getState().fileAccessNonce + 1 });
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });

    expect(status?.tier).toBeNull();
    expect(develop?.width).toBe(10);
    expect(status?.width).toBe(10);
    expect(clears()).toEqual([]);
  });

  // Holding the arrow key leaves each photo before its edit has loaded.
  it.each(["closing the view", "moving to another photo"])(
    "lets go of a stored preview decoded for a photo it left before its edit loaded (%s)",
    async (leaving) => {
      useDevelopStore.setState(loaded("previous", edit(0.5)));
      const view = await open(shot("a"));
      expect(decoded).toHaveLength(1);
      expect(decoded[0].closed).toBe(false);

      await act(async () => {
        if (leaving === "closing the view") cleanup();
        else view.rerender(<Develop subject={shot("b")} />);
        await settle();
      });

      expect(decoded[0].closed).toBe(true);
      expect(drawn).not.toContain(decoded[0]);
    },
  );
});

// The canvas's pixels and the box that scales them change together. Drawn ahead of
// its box, a frame of another shape showed stretched to the one before for a frame.
describe("useDevelopRenderer sizing the canvas", () => {
  const LANDSCAPE = { width: 600, height: 400 };
  const PORTRAIT = { width: 400, height: 600 };

  // Each commit where the canvas's box and its pixels disagree, as seen in the layout
  // phase: after React has written the box and before the browser paints.
  let misfits: string[];

  function DevelopInView({ subject }: { subject: CatalogPhoto }) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const fade = useRef<HTMLCanvasElement>(null);
    const [zoom, setZoom] = useState<number | null>(null);
    status = useDevelopRenderer(canvas, subject, fade);
    useLayoutEffect(() => {
      const cv = canvas.current;
      if (!cv || !status || status.width <= 0) return;
      if (cv.style.width !== `${cv.width}px`) misfits.push(`${cv.style.width} vs ${cv.width}px`);
    });
    return (
      <ViewportImage
        canvasRef={canvas}
        fadeCanvasRef={fade}
        bufferWidth={status.width}
        bufferHeight={status.height}
        bufferWindow={status.bufferWindow}
        zoom={zoom}
        onZoomChange={setZoom}
        resetKey={subject.id}
      />
    );
  }

  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", FixedFrameObserver);
    misfits = [];
  });

  afterEach(() => {
    status = null;
    expect(misfits).toEqual([]);
  });

  /** The frame `request` is answered with, and its bitmap. */
  function frameOf(request: Render, size: { width: number; height: number }) {
    const frame = frameFor(request, size);
    const bitmap = FakeBitmap.made.at(-1);
    if (frame.type !== "frame" || !bitmap) throw new Error("not a frame");
    return { frame, bitmap };
  }

  async function shown(size: { width: number; height: number }) {
    const view = await open(photo({ thumbnailBlob: null }), true, DevelopInView);
    await answerRenders(view.worker, size);
    const develop = view.container.querySelector("canvas");
    if (!develop) throw new Error("no canvas");
    expect(develop.width).toBe(size.width);
    expect(develop.style.width).toBe(`${size.width}px`);
    act(() => getRenderBridge().render(false));
    const next = view.worker.inFlight();
    if (!next) throw new Error("no render in flight");
    return { ...view, develop, next };
  }

  it("draws a frame of another shape in the commit that gives it its box", async () => {
    const { worker, develop, next } = await shown(LANDSCAPE);

    act(() => {
      worker.reply(frameFor(next, PORTRAIT));
      expect(develop.style.width).toBe(`${develop.width}px`);
    });

    expect(develop.width).toBe(PORTRAIT.width);
    expect(develop.style.width).toBe(`${PORTRAIT.width}px`);
    const draws = paints.filter((p) => p.canvas === develop && p.op === "draw");
    expect(draws.length).toBeGreaterThan(1);
    for (const d of draws) expect(d.box).toBe(`${d.width}px`);
  });

  // The viewport places the canvas by the window it holds; drawn ahead of the commit
  // that hands the window over, a zoomed frame showed at the whole image's place.
  it("draws a frame of another window in the commit that hands over its window", async () => {
    const { worker, next } = await shown(LANDSCAPE);
    const before = drawn.length;
    const half = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 };

    act(() => {
      worker.reply(frameFor(next, LANDSCAPE, half));
      expect(drawn).toHaveLength(before);
    });

    expect(drawn).toHaveLength(before + 1);
    expect(status?.bufferWindow).toEqual(half);
  });

  // A crop made while zoomed in changes the whole image's shape, with frames of the
  // same size and window as before. The view places the window by that shape.
  it("hands the view the whole image's size each window frame comes with", async () => {
    const { worker, next } = await shown(LANDSCAPE);
    const half = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 };

    act(() => worker.reply({ ...frameFor(next, LANDSCAPE, half), wholeWidth: 1200, wholeHeight: 800 }));
    expect([status?.wholeWidth, status?.wholeHeight]).toEqual([1200, 800]);
    act(() => getRenderBridge().render(false));
    const after = worker.inFlight();
    if (!after) throw new Error("no render in flight");
    act(() => worker.reply({ ...frameFor(after, LANDSCAPE, half), wholeWidth: 1200, wholeHeight: 900 }));

    expect([status?.wholeWidth, status?.wholeHeight]).toEqual([1200, 900]);
    expect(status?.bufferWindow).toEqual(half);
  });

  // The crop box is drawn over the region the canvas shows. Opening crop mode on a
  // photo whose picture is as big as the crop mode one, the frame comes the same size.
  it("hands the view the region each frame was drawn for, in the commit with its pixels", async () => {
    const { worker, next } = await shown(LANDSCAPE);
    const cropped = { x: 0, y: 0, width: 1, height: 1 };
    const view = { x: -0.03, y: -0.03, width: 1.06, height: 1.06 };

    act(() => worker.reply({ ...frameFor(next, LANDSCAPE), crop: cropped }));
    expect(status?.bufferCrop).toEqual(cropped);
    act(() => getRenderBridge().render(false));
    const after = worker.inFlight();
    if (!after) throw new Error("no render in flight");
    const before = drawn.length;
    act(() => {
      worker.reply({ ...frameFor(after, LANDSCAPE), crop: view });
      expect(drawn).toHaveLength(before);
    });

    expect(drawn).toHaveLength(before + 1);
    expect(status?.bufferCrop).toEqual(view);
  });

  it("draws a frame of the same shape at once, without waiting for a render", async () => {
    const { worker, develop, next } = await shown(LANDSCAPE);
    const before = drawn.length;

    act(() => {
      worker.reply(frameFor(next, LANDSCAPE));
      expect(drawn).toHaveLength(before + 1);
    });
    expect(develop.width).toBe(LANDSCAPE.width);
  });

  it("draws only the newest of two frames of new shapes that come before one commit", async () => {
    const { worker, develop, next } = await shown(LANDSCAPE);
    act(() => getRenderBridge().render(false));
    const square = { width: 500, height: 500 };
    const tall = frameOf(next, PORTRAIT);

    act(() => {
      worker.reply(tall.frame);
      const after = worker.inFlight();
      if (!after) throw new Error("no render in flight");
      worker.reply(frameOf(after, square).frame);
    });

    expect(develop.width).toBe(square.width);
    expect(develop.style.width).toBe(`${square.width}px`);
    expect(drawn).not.toContain(tall.bitmap);
    expect(tall.bitmap.closed).toBe(true);
  });

  it("lets go of a frame still waiting for its box when the view closes", async () => {
    const { worker, next, unmount } = await shown(LANDSCAPE);
    const tall = frameOf(next, PORTRAIT);

    act(() => {
      worker.reply(tall.frame);
      unmount();
    });

    expect(drawn).not.toContain(tall.bitmap);
    expect(tall.bitmap.closed).toBe(true);
  });

  // A frame of the photo before can come after the commit that moves to the next photo
  // and before that commit's effects start the next one. Here it is answered from a
  // layout effect of that commit.
  it("lets go of a frame still waiting for its box when the photo it shows is left", async () => {
    let answerNow: (() => void) | null = null;
    function Moving({ subject }: { subject: CatalogPhoto }) {
      const canvas = useRef<HTMLCanvasElement>(null);
      status = useDevelopRenderer(canvas, subject);
      useLayoutEffect(() => {
        const answer = answerNow;
        answerNow = null;
        answer?.();
      });
      return <canvas ref={canvas} />;
    }
    const a = photo({ id: "a", thumbnailBlob: null });
    const b = photo({ id: "b", thumbnailBlob: null });
    useDevelopStore.setState({ photoId: "a" });
    const view = await open(a, true, Moving);
    await answerRenders(view.worker, LANDSCAPE);
    act(() => getRenderBridge().render(false));
    const next = view.worker.inFlight();
    if (!next) throw new Error("no render in flight");
    const tall = frameOf(next, PORTRAIT);
    answerNow = () => view.worker.reply(tall.frame);

    await act(async () => {
      useDevelopStore.setState({ photoId: "b" });
      view.rerender(<Moving subject={b} />);
    });

    expect(answerNow).toBeNull();
    expect(drawn).not.toContain(tall.bitmap);
    expect(tall.bitmap.closed).toBe(true);
  });

  it("lets go of a frame that comes once the canvas is gone", async () => {
    let withCanvas = true;
    function CanvasGoes({ subject }: { subject: CatalogPhoto }) {
      const canvas = useRef<HTMLCanvasElement>(null);
      status = useDevelopRenderer(canvas, subject);
      return <>{withCanvas && <canvas ref={canvas} />}</>;
    }
    const subject = photo({ thumbnailBlob: null });
    const view = await open(subject, true, CanvasGoes);
    await answerRenders(view.worker, LANDSCAPE);
    withCanvas = false;
    view.rerender(<CanvasGoes subject={subject} />);
    act(() => getRenderBridge().render(false));
    const next = view.worker.inFlight();
    if (!next) throw new Error("no render in flight");
    const late = frameOf(next, LANDSCAPE);

    act(() => view.worker.reply(late.frame));

    expect(drawn).not.toContain(late.bitmap);
    expect(late.bitmap.closed).toBe(true);
  });
});

// DevelopStage builds a new DevelopCanvas, with a new display canvas, for every photo.
// The picture the view before showed stays where it was until the next photo's first
// picture, for at most 150 ms, so a switch never shows the bare surround between.
describe("DevelopCanvas handing its picture to the next photo's view", () => {
  const LANDSCAPE = { width: 600, height: 400 };
  const PORTRAIT = { width: 400, height: 600 };
  // A 600×400 picture fitted into the 1000×800 frame.
  const SHOWN_AT = { x: 0, y: (800 - 400 * (1000 / 600)) / 2, w: 1000, h: 400 * (1000 / 600) };
  const shot = (id: string) =>
    photo({ id, filename: `${id}.jpg`, relPath: `${id}.jpg`, thumbnailBlob: null });

  // What each commit that builds or drops a view leaves on screen, as the parent's
  // layout effect sees it after the views' own.
  let commits: { display: HTMLCanvasElement | null; picture: boolean; handover: boolean }[];
  let inDevelop: boolean;

  const display = () =>
    document.querySelector<HTMLCanvasElement>("canvas:not([aria-hidden]):not([data-handover])");
  const handoverCanvas = () => document.querySelector<HTMLCanvasElement>("canvas[data-handover]");
  const showing = (c: HTMLCanvasElement | null) =>
    !!c && c.style.display !== "none" && c.width > 0;
  const drawnOn = (c: HTMLCanvasElement | null) =>
    paints.some((p) => p.canvas === c && p.op === "draw");

  function Viewer({ subject }: { subject: CatalogPhoto }) {
    useLayoutEffect(() => {
      const shown = display();
      commits.push({ display: shown, picture: drawnOn(shown), handover: showing(handoverCanvas()) });
    });
    if (!inDevelop) return <></>;
    return <DevelopCanvas key={subject.id} photo={subject} zoom={null} onZoomChange={() => {}} />;
  }

  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", FixedFrameObserver);
    commits = [];
    inDevelop = true;
  });

  afterEach(() => {
    endHandover();
    vi.useRealTimers();
    status = null;
  });

  /** Photo "a" open in its view, its picture drawn. From here on the clock moves only
   *  with the fake timers, so the 150 ms cap runs when a test says. */
  async function openA(strict = false) {
    useDevelopStore.setState({ photoId: "a" });
    const view = await open(shot("a"), true, Viewer, strict);
    await answerRenders(view.worker, LANDSCAPE);
    expect(drawnOn(display())).toBe(true);
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "performance"],
      shouldClearNativeTimers: true,
    });
    return view;
  }

  /** Moves to `next`, whose view is built in place of the one before. */
  async function moveTo(view: Awaited<ReturnType<typeof open>>, next: CatalogPhoto, hit = false) {
    FakeWorker.hits = hit;
    const answered = new Set(
      view.worker.posted.flatMap((m) => (m.cmd === "bindSource" ? [m.reqId] : [])),
    );
    await act(async () => {
      useDevelopStore.setState({ photoId: next.id });
      view.rerender(<Viewer subject={next} />);
    });
    return answered;
  }

  it("shows the photo before where it was, in the commit that builds the next view", async () => {
    const view = await openA();
    const before = display();
    commits = [];

    await moveTo(view, shot("b"));

    const handover = handoverCanvas();
    expect(display()).not.toBe(before);
    expect(commits[0]).toMatchObject({ picture: false, handover: true });
    expect(paints.filter((p) => p.canvas === handover && p.op === "draw").map((p) => p.image))
      .toEqual([before]);
    expect(handover?.width).toBe(LANDSCAPE.width);
    expect(handover?.height).toBe(LANDSCAPE.height);
    expect(parseFloat(handover?.style.left ?? "")).toBeCloseTo(SHOWN_AT.x);
    expect(parseFloat(handover?.style.top ?? "")).toBeCloseTo(SHOWN_AT.y);
    expect(parseFloat(handover?.style.width ?? "")).toBeCloseTo(SHOWN_AT.w);
    expect(parseFloat(handover?.style.height ?? "")).toBeCloseTo(SHOWN_AT.h);
    expect(handover?.style.pointerEvents).toBe("none");
  });

  // Its folder came back, say: the photo loads again, and its last picture stays on
  // screen until the new one, so that is what the next view gets.
  it("hands over the photo's picture while the photo loads again", async () => {
    const view = await openA();
    const a = display();
    await act(async () => {
      useCatalogStore.setState({ fileAccessNonce: useCatalogStore.getState().fileAccessNonce + 1 });
    });

    await moveTo(view, shot("b"));

    const handover = handoverCanvas();
    expect(showing(handover)).toBe(true);
    expect(paints.filter((p) => p.canvas === handover && p.op === "draw").map((p) => p.image))
      .toEqual([a]);
  });

  it("hides it in the commit that draws the next photo's first picture, of any shape", async () => {
    const view = await openA();
    const answered = await moveTo(view, shot("b"), true);
    const handover = handoverCanvas();

    await act(async () => {
      answerBinds(view.worker, true, answered);
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(showing(handover)).toBe(true);
    expect(handover?.width).toBe(LANDSCAPE.width);
    await answerRenders(view.worker, PORTRAIT);

    expect(drawnOn(display())).toBe(true);
    expect(display()?.width).toBe(PORTRAIT.width);
    expect(showing(handover)).toBe(false);
    expect(handover?.width).toBe(0);
  });

  it("hides it 150 ms after it was left when the next photo has drawn nothing", async () => {
    const view = await openA();
    await moveTo(view, shot("b"));
    const handover = handoverCanvas();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(149);
    });
    expect(showing(handover)).toBe(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(showing(handover)).toBe(false);
    expect(handover?.width).toBe(0);
  });

  it("still shows it when React runs the new view's effects twice", async () => {
    const view = await openA(true);
    const a = display();
    commits = [];
    await moveTo(view, shot("b"));
    const handover = handoverCanvas();
    expect(commits[0]).toMatchObject({ handover: true });
    expect(showing(handover)).toBe(true);
    const copied = paints.filter((p) => p.canvas === handover && p.op === "draw");
    expect(copied.length).toBeGreaterThan(0);
    expect(copied.every((p) => p.image === a)).toBe(true);
  });

  // It holds a picture still; nothing moves.
  it("shows it under Reduce motion too", async () => {
    document.documentElement.classList.add("sl-reduce-motion");
    try {
      const view = await openA();
      await moveTo(view, shot("b"));
      expect(showing(handoverCanvas())).toBe(true);
    } finally {
      document.documentElement.classList.remove("sl-reduce-motion");
    }
  });

  it("frames it in the colour-assessment mat the photo before had", async () => {
    const assessing = useDevelopStore.getState().colorAssessment;
    useDevelopStore.setState({ colorAssessment: true });
    try {
      const view = await openA();
      await moveTo(view, shot("b"));
      const border = assessMatPx(1000, 800, useSettings.getState().assessBorderPct / 100);
      expect(handoverCanvas()?.style.boxShadow).toContain(`${border}px`);
    } finally {
      useDevelopStore.setState({ colorAssessment: assessing });
    }
  });

  it("shows the last picture through a quick run of views with none, and one at a time", async () => {
    const view = await openA();
    const a = display();
    await moveTo(view, shot("b"));
    const bHandover = handoverCanvas();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60);
    });

    await moveTo(view, shot("c"));
    const cHandover = handoverCanvas();

    expect(cHandover).not.toBe(bHandover);
    expect(bHandover?.width).toBe(0);
    expect(document.querySelectorAll("canvas[data-handover]")).toHaveLength(1);
    expect(showing(cHandover)).toBe(true);
    expect(paints.filter((p) => p.canvas === cHandover && p.op === "draw").map((p) => p.image))
      .toEqual([a]);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(89);
    });
    expect(showing(cHandover)).toBe(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(showing(cHandover)).toBe(false);
  });

  it("lets the picture go when Develop closes, and shows none on the next open", async () => {
    const view = await openA();
    await moveTo(view, shot("b"));
    const handover = handoverCanvas();
    expect(showing(handover)).toBe(true);

    inDevelop = false;
    await act(async () => {
      view.rerender(<Viewer subject={shot("b")} />);
    });
    expect(handover?.width).toBe(0);

    inDevelop = true;
    await act(async () => {
      useDevelopStore.setState({ photoId: "c" });
      view.rerender(<Viewer subject={shot("c")} />);
    });
    expect(showing(handoverCanvas())).toBe(false);
  });
});

describe("useDevelopRenderer labelling what it shows", () => {
  afterEach(() => {
    vi.useRealTimers();
    status = null;
  });

  // Reloading the photo (its folder came back) loads it from the start: its label
  // waits again, and can say Full quality again.
  it("starts the label over when the photo loads again", async () => {
    let release = () => {};
    holdSource = new Promise<void>((r) => (release = r));
    const { worker } = await open(photo());
    expect(status?.tier).toBe("stored");
    // The first open's label waits on the real clock, started as the view opened.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 320));
    });
    expect(status?.status).toBe("Preview");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldClearNativeTimers: true });
    const answered = new Set(
      worker.posted.flatMap((m) => (m.cmd === "bindSource" ? [m.reqId] : [])),
    );

    await act(async () => {
      useCatalogStore.setState({ fileAccessNonce: useCatalogStore.getState().fileAccessNonce + 1 });
    });
    expect(status?.tier).toBeNull();
    expect(status?.status).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(299);
    });
    expect(status?.status).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(status?.status).toBe("Loading…");

    await act(async () => {
      release();
      await vi.advanceTimersByTimeAsync(0);
      answerBinds(worker, false, answered);
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(status?.status).toBe("Preview");
    await answerRenders(worker);
    expect(status?.tier).toBe("final");
    expect(status?.status).toBe("Full quality");
  });
});

// Develop's loading bar waits on the photo's full image: past the end of the load,
// which hands the image over before its first frame is drawn, and no longer once the
// load ends with nothing more to come.
describe("useDevelopRenderer waiting for the full image", () => {
  afterEach(() => {
    status = null;
  });

  it("waits from the open until the first frame of the decoded source", async () => {
    let release = () => {};
    holdSource = new Promise<void>((r) => (release = r));
    const { worker, progress } = await open(photo());
    expect(status?.tier).toBe("stored");
    expect(status?.fullPending).toBe(true);

    await act(async () => release());
    await progress();
    expect(status?.fullPending).toBe(true);

    await answerRenders(worker);
    expect(status?.tier).toBe("final");
    expect(status?.fullPending).toBe(false);
  });

  it("waits for the first frame of a source still on the GPU", async () => {
    const { worker } = await open(photo(), true);
    expect(status?.fullPending).toBe(true);
    await answerRenders(worker);
    expect(status?.fullPending).toBe(false);
  });

  it("ends when the load settles on a preview", async () => {
    vi.mocked(loadPhotoImage).mockImplementationOnce(async () => ({
      kind: "float",
      data: new Float32Array(24),
      width: 3,
      height: 2,
      isFallbackPreview: true,
    }));
    const { worker } = await open(photo({ id: "next", filename: "next.nef", relPath: "next.nef" }));
    expect(status?.fullPending).toBe(false);
    await answerRenders(worker);
    expect(status?.tier).toBe("preview");
    expect(status?.fullPending).toBe(false);
  });

  it("ends when the photo can't be shown", async () => {
    vi.mocked(loadPhotoImage).mockImplementationOnce(async () => null);
    await open(photo({ previewEdit: undefined, thumbnailBlob: undefined }));
    expect(status?.status).toBe("Can't read this file.");
    expect(status?.fullPending).toBe(false);
  });

  // An extension stage throwing in the worker answers every render with renderError:
  // no frame of the full image ever comes.
  it("ends when the worker answers the source's render with an error", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { worker } = await open(photo(), true);
    expect(status?.fullPending).toBe(true);
    const request = worker.inFlight();
    if (!request) throw new Error("no render in flight");
    await act(async () => worker.reply({ type: "renderError", seq: request.seq, message: "stage threw" }));
    expect(status?.fullPending).toBe(false);
    error.mockRestore();
  });

  it("doesn't wait while the graphics context is lost", async () => {
    const { worker } = await open(photo(), true);
    expect(status?.fullPending).toBe(true);
    await act(async () => {
      worker.reply({ type: "contextLost" });
      await settle();
    });
    expect(status?.availability).toBe("lost");
    expect(status?.fullPending).toBe(false);
  });

  it("ends when the load fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(loadPhotoImage).mockImplementationOnce(async () => {
      throw new Error("read failed");
    });
    await open(photo({ previewEdit: undefined, thumbnailBlob: undefined }));
    expect(status?.status).toBe("Can't show this photo.");
    expect(status?.fullPending).toBe(false);
    error.mockRestore();
  });
});

// The corner of the canvas says how good what it shows is, once a photo takes long
// enough to open for it to matter.
describe("useTierLabel", () => {
  type Props = { tier: DevelopTier | null; loading: boolean; photoId: string };

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function label(initial: Partial<Props> = {}) {
    return renderHook((p: Props) => useTierLabel(p.tier, p.loading, p.photoId), {
      initialProps: { tier: null, loading: true, photoId: "a", ...initial },
    });
  }

  const after = (ms: number) => act(() => vi.advanceTimersByTime(ms));

  it("says Preview once a preview has shown for 300 ms", () => {
    const view = label({ tier: "stored" });
    after(299);
    expect(view.result.current).toBeNull();
    after(1);
    expect(view.result.current).toBe("preview");
    view.rerender({ tier: "preview", loading: true, photoId: "a" });
    expect(view.result.current).toBe("preview");
  });

  it("says Full quality for about a second when the full image replaces a Preview", () => {
    const view = label({ tier: "stored" });
    after(300);
    view.rerender({ tier: "final", loading: false, photoId: "a" });
    expect(view.result.current).toBe("fullQuality");
    after(999);
    expect(view.result.current).toBe("fullQuality");
    after(1);
    expect(view.result.current).toBeNull();
  });

  it("says nothing when the full image comes within 300 ms", () => {
    const view = label({ tier: "stored" });
    after(200);
    view.rerender({ tier: "final", loading: false, photoId: "a" });
    expect(view.result.current).toBeNull();
    after(2000);
    expect(view.result.current).toBeNull();
  });

  it("keeps saying Preview when the photo settles on a preview", () => {
    const view = label({ tier: "preview" });
    after(300);
    view.rerender({ tier: "preview", loading: false, photoId: "a" });
    after(5000);
    expect(view.result.current).toBe("preview");
  });

  it("says Loading… while nothing of the photo shows, and nothing once that load fails", () => {
    const view = label();
    after(300);
    expect(view.result.current).toBe("loading");
    view.rerender({ tier: null, loading: false, photoId: "a" });
    expect(view.result.current).toBeNull();
  });

  it("goes from Loading… to Preview, and says Full quality only after a Preview", () => {
    const view = label();
    after(300);
    view.rerender({ tier: "preview", loading: true, photoId: "a" });
    expect(view.result.current).toBe("preview");

    const quick = label();
    after(300);
    expect(quick.result.current).toBe("loading");
    quick.rerender({ tier: "final", loading: false, photoId: "a" });
    expect(quick.result.current).toBeNull();
  });

  it("starts over for the next photo", () => {
    const view = label({ tier: "preview" });
    after(300);
    expect(view.result.current).toBe("preview");

    view.rerender({ tier: null, loading: true, photoId: "b" });
    expect(view.result.current).toBeNull();
    view.rerender({ tier: "stored", loading: true, photoId: "b" });
    after(299);
    expect(view.result.current).toBeNull();
    after(1);
    expect(view.result.current).toBe("preview");
  });
});

// What Develop says when it can't show the photo's edits, in plain words.
describe("DevelopCanvas saying why it shows no edits", () => {
  const develop = <DevelopCanvas photo={photo()} zoom={null} onZoomChange={() => {}} />;
  const says = (text: string) => document.body.textContent?.includes(text) ?? false;

  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", FixedFrameObserver);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.mocked(console.error).mockRestore();
  });

  it("while it tries again to start drawing", () => {
    render(develop);
    act(() => renderWorker().reply({ type: "initError", message: "WebGL2 not supported" }));
    expect(says("Can't show images right now. Trying again…")).toBe(true);
    expect(says("Reason: WebGL2 not supported")).toBe(true);
  });

  it("once it has stopped trying", () => {
    render(develop);
    for (let attempt = 0; attempt < 10; attempt++) {
      act(() => {
        renderWorker().reply({ type: "initError", message: "WebGL2 not supported" });
        vi.advanceTimersByTime(30_000);
      });
    }
    expect(says("Can't show images right now. Restart Safelight.")).toBe(true);
    expect(says("Reason: WebGL2 not supported")).toBe(true);
  });

  // The words Export and the main window's notice use too.
  it("on a computer whose graphics can't run WebGL2", () => {
    useGraphics.setState({ webgl2: "no", reason: "Could not create a WebGL2 context" });
    try {
      render(develop);
      act(() => renderWorker().reply({ type: "initError", message: "WebGL2 not supported" }));
      expect(says(tEnglish("graphics.unavailable"))).toBe(true);
      expect(says(tEnglish("graphics.stillWorks"))).toBe(true);
      expect(says("Can't show images right now")).toBe(false);
    } finally {
      useGraphics.setState({ webgl2: "unknown", reason: null });
    }
  });

  it("on a computer that lost WebGL2 after it had started", () => {
    useGraphics.setState({ webgl2: "yes", reason: null });
    const twoD = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      configurable: true,
      value: function getContext(this: HTMLCanvasElement, type: string, options?: unknown) {
        return type === "webgl2" ? null : twoD.call(this, type as "2d", options);
      },
    });
    try {
      render(develop);
      act(() => renderWorker().reply({ type: "initError", message: "WebGL2 not supported" }));
      expect(says(tEnglish("graphics.unavailable"))).toBe(true);
      expect(says("Can't show images right now")).toBe(false);
    } finally {
      useGraphics.setState({ webgl2: "unknown", reason: null });
    }
  });

  it("on a computer that can't draw edits", () => {
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      configurable: true,
      value: () => null,
    });
    render(develop);
    expect(says("Can't show edits on this computer. Showing the unedited preview.")).toBe(true);
    expect(says("Reason: this window has no 2D canvas to draw on.")).toBe(true);
  });

  it("caps the unedited preview in window terms, undoing the UI-scale zoom's inflation of vh", () => {
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      configurable: true,
      value: () => null,
    });
    render(
      <DevelopCanvas photo={photo({ thumbnailUrl: "blob:thumb" })} zoom={null} onZoomChange={() => {}} />,
    );
    expect(document.querySelector('img[alt="next.jpg"]')?.className).toContain(
      "max-h-[calc(80vh/var(--sl-ui-scale,1))]",
    );
  });
});

// A stage the worker had no texture unit for this frame changes nothing, so
// Develop names its extension in plain words, until a frame runs it again.
describe("DevelopCanvas saying which effects it can't apply", () => {
  function CanvasView({ subject }: { subject: CatalogPhoto }) {
    return <DevelopCanvas photo={subject} zoom={null} onZoomChange={() => {}} />;
  }
  const says = (text: string) => document.body.textContent?.includes(text) ?? false;
  const TOO_MANY = "Too many effects are on for this graphics card.";

  function stage(id: string, extensionId: string): RegisteredProcessingStage {
    return { id, name: id, phase: "scene-linear", glsl: "", uniforms: [], extensionId };
  }

  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", FixedFrameObserver);
    setExtensionName("colour-equaliser", "Colour Equalizer");
    setExtensionName("contrast-equalizer", "Contrast Equalizer");
    useRegistry.setState({
      processingStages: Object.fromEntries(
        [
          stage("colour-equaliser.rings", "colour-equaliser"),
          stage("contrast-equalizer.luma", "contrast-equalizer"),
          stage("contrast-equalizer.chroma-red", "contrast-equalizer"),
        ].map((s) => [s.id, s]),
      ),
    });
  });

  afterEach(() => {
    useRegistry.setState({ processingStages: {} });
  });

  /** Answers every render the bridge sends with a frame drawn without `overflowed`. */
  async function framesWithout(worker: FakeWorker, overflowed: string[]) {
    await act(async () => {
      for (let request = worker.inFlight(); request; request = worker.inFlight()) {
        worker.reply({ ...frameFor(request), overflowedStages: overflowed });
        await Promise.resolve();
      }
    });
  }

  it("names the effect a frame was drawn without", async () => {
    const { worker } = await open(photo(), true, CanvasView);
    await framesWithout(worker, ["colour-equaliser.rings"]);
    expect(says(`Can't apply Colour Equalizer. ${TOO_MANY}`)).toBe(true);
  });

  it("names each extension once, however many of its stages went without", async () => {
    const { worker } = await open(photo(), true, CanvasView);
    await framesWithout(worker, [
      "contrast-equalizer.luma",
      "colour-equaliser.rings",
      "contrast-equalizer.chroma-red",
    ]);
    expect(says(`Can't apply Contrast Equalizer or Colour Equalizer. ${TOO_MANY}`)).toBe(true);
  });

  it("says an adjustment is getting ready while frames go without its program", async () => {
    const { worker } = await open(photo(), true, CanvasView);
    const bar = () => document.querySelector('[role="progressbar"]')?.getAttribute("aria-label");
    await act(async () => worker.reply({ ...frameFor(worker.inFlight()!), programPending: true }));
    await vi.waitFor(() => expect(bar()).toBe("Getting the adjustment ready"));
    act(() => getRenderBridge().render(false));
    await framesWithout(worker, []);
    expect(bar()).toBeUndefined();
  });

  it("says nothing once a frame runs them all", async () => {
    const { worker } = await open(photo(), true, CanvasView);
    await framesWithout(worker, ["colour-equaliser.rings"]);
    act(() => getRenderBridge().render(false));
    await framesWithout(worker, []);
    expect(says(TOO_MANY)).toBe(false);
  });
});

// The eyedroppers read the colour under the cursor from the render worker's live frame
// rather than off the 8-bit screen canvas, so the monitor transform, the display's
// rounding and anything drawn over the image can't skew a pick. The worker is asked at
// the click's place across the frame buffer, whatever the viewport does to the frame.
describe("DevelopCanvas eyedroppers", () => {
  const LANDSCAPE = { width: 600, height: 400 };
  // The 600×400 picture fitted into the 1000×800 frame: 1000 wide, from this y.
  const SHOWN = { y: (800 - 400 * (1000 / 600)) / 2, h: 400 * (1000 / 600) };
  const WARM: [number, number, number] = [0.8, 0.5, 0.3];
  const GREEN: [number, number, number] = [0.1, 0.7, 0.1];

  function CanvasView({ subject }: { subject: CatalogPhoto }) {
    return <DevelopCanvas photo={subject} zoom={null} onZoomChange={() => {}} />;
  }

  /** The pointer at (u, v) across the picture; jsdom lays nothing out, so client
   *  coordinates are frame coordinates. */
  const at = (u: number, v: number) => ({
    pointerId: 1,
    button: 0,
    clientX: u * 1000,
    clientY: SHOWN.y + v * SHOWN.h,
  });
  const frame = () => {
    const canvas = document.querySelector("canvas")?.parentElement;
    if (!canvas) throw new Error("no viewport frame");
    return canvas;
  };
  const probes = (worker: FakeWorker) =>
    worker.posted.flatMap((m) => (m.cmd === "probe" ? [m] : []));
  const store = () => useDevelopStore.getState();

  async function openDevelop() {
    vi.stubGlobal("ResizeObserver", FixedFrameObserver);
    const { worker } = await open(photo(), true, CanvasView);
    await answerRenders(worker, LANDSCAPE);
    return worker;
  }

  // White Balance's eyedropper: a pick tool that takes the press itself, at
  // once (a quick click releases before any probe answers), and hands its point
  // to core's auto-adjust loop, which probes the point after each step.
  describe("white balance at a canvas point", () => {
    afterEach(() => {
      vi.useRealTimers();
      setPickDrag("acme", null);
    });

    it("asks for the output colour where it was clicked, and sets Temp and Tint from the answer", async () => {
      const worker = await openDevelop();
      act(() => useDevelopStore.setState({ histogram: histogram() }));
      act(() =>
        setPickDrag("acme", {
          onPress: (point) => {
            setPickDrag("acme", null);
            void autoAdjust.whiteBalanceAt(point);
          },
        }),
      );
      const want = whiteBalanceStepFromLinear(...WARM, store().params, store().asShotTemperature);
      FakeWorker.probed = [WARM];
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

      await act(async () => {
        fireEvent.pointerDown(frame(), at(0.25, 0.75));
        fireEvent.pointerUp(frame(), at(0.25, 0.75));
        await vi.advanceTimersByTimeAsync(100);
      });
      // The worker draws the step, then measures it: the run probes again only then.
      expect(probes(worker)).toHaveLength(1);
      await answerRenders(worker, LANDSCAPE);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(100);
        worker.reply({ type: "histogram", histogram: histogram() });
        await vi.advanceTimersByTimeAsync(1000);
      });

      const asked = probes(worker);
      expect(asked.length).toBeGreaterThan(0);
      for (const probe of asked) {
        expect(probe.point).toBe("output");
        expect(probe.u).toBeCloseTo(0.25);
        expect(probe.v).toBeCloseTo(0.75);
      }
      expect(store().params.temperature).toBe(want.temperature);
      expect(store().params.tint).toBe(want.tint);
      expect(store().history.at(-1)?.label).toBe("White Balance");
      expect(usePickDragStore.getState().held).toBeNull();
    });
  });

  // An extension's on-image drag tool (HSL's target tool): core probes the
  // colour the view shows under the press and hands it on, with the drag.
  describe("the pick-drag tool", () => {
    const calls: unknown[] = [];
    const tool: PickDragTool = {
      onDown: (rgb, point) => void calls.push({ down: [...rgb], point }),
      onMove: (point) => void calls.push({ move: point }),
      onUp: () => void calls.push("up"),
    };

    beforeEach(() => {
      calls.length = 0;
      FakeWorker.probed = [GREEN, GREEN];
    });

    afterEach(() => {
      setPickDrag("acme", null);
    });

    it("asks for the output colour where it was pressed, and drags from what it gets", async () => {
      const worker = await openDevelop();
      act(() => setPickDrag("acme", tool));
      worker.holding = true;

      await act(async () => {
        fireEvent.pointerDown(frame(), at(0.25, 0.75));
      });
      await act(async () => {
        fireEvent.pointerMove(frame(), at(0.25, 0.5));
      });
      expect(calls).toEqual([]);

      await act(async () => {
        worker.release();
        await settle();
      });
      await act(async () => {
        fireEvent.pointerMove(frame(), at(0.25, 0.5));
      });

      const [probe] = probes(worker);
      expect(probe.point).toBe("output");
      expect(probe.u).toBeCloseTo(0.25);
      expect(probe.v).toBeCloseTo(0.75);
      expect(calls).toHaveLength(2);
      expect(calls[0]).toMatchObject({ down: GREEN.map(encodePerceptual) });
      expect(calls[1]).toMatchObject({ move: {} });

      await act(async () => {
        fireEvent.pointerUp(frame(), at(0.25, 0.5));
      });
      expect(calls.at(-1)).toBe("up");
    });

    it("hands a tool that takes presses the point at once, and probes nothing for it", async () => {
      const worker = await openDevelop();
      const pressed: unknown[] = [];
      act(() => setPickDrag("acme", { onPress: (point) => void pressed.push(point) }));
      worker.holding = true;
      await act(async () => {
        fireEvent.pointerDown(frame(), at(0.25, 0.75));
        fireEvent.pointerUp(frame(), at(0.25, 0.75));
      });
      expect(pressed).toHaveLength(1);
      expect(probes(worker)).toEqual([]);
    });

    // The probe reads the linear colour the output stage receives; the screen
    // shows it sRGB-encoded and clipped, which is what a picker takes.
    it("hands over the colour as the screen shows it, sRGB and clipped to [0, 1]", async () => {
      await openDevelop();
      act(() => setPickDrag("acme", tool));
      FakeWorker.probed = [[1.4, 0.18, -0.02]];

      await act(async () => {
        fireEvent.pointerDown(frame(), at(0.25, 0.75));
        await settle();
      });

      const [down] = calls as { down: number[] }[];
      expect(down.down[0]).toBe(1);
      expect(down.down[1]).toBeCloseTo(encodePerceptual(0.18), 6);
      expect(down.down[2]).toBe(0);
    });

    it("lands a click released before the colour comes back, as a press and its release", async () => {
      const worker = await openDevelop();
      act(() => setPickDrag("acme", tool));
      worker.holding = true;

      await act(async () => {
        fireEvent.pointerDown(frame(), at(0.25, 0.75));
        fireEvent.pointerUp(frame(), at(0.25, 0.75));
      });
      await act(async () => {
        worker.release();
        await settle();
      });
      await act(async () => {
        fireEvent.pointerMove(frame(), at(0.25, 0.5));
      });

      expect(calls).toEqual([{ down: GREEN.map(encodePerceptual), point: expect.anything() }, "up"]);
    });

    it("drops a released press's colour once a newer press has begun", async () => {
      const worker = await openDevelop();
      const pressed: unknown[] = [];
      act(() => setPickDrag("acme", { ...tool, onPress: (point) => void pressed.push(point) }));
      worker.holding = true;

      await act(async () => {
        fireEvent.pointerDown(frame(), at(0.25, 0.75));
        fireEvent.pointerUp(frame(), at(0.25, 0.75));
        fireEvent.pointerDown(frame(), at(0.5, 0.5));
      });
      await act(async () => {
        worker.release();
        await settle();
      });

      expect(pressed).toHaveLength(2);
      expect(calls).toEqual([{ down: GREEN.map(encodePerceptual), point: pressed[1] }]);
    });
  });

  // A frame of the image's middle half shows over the middle of the picture, and the
  // mask overlay's own rect still spans the whole image: the click maps through the
  // first, the rect the viewport places the buffer in.
});

// A 2D context's colour space is fixed by its first getContext, so Develop's canvases
// ask for the screen's own: P3 pixels on a P3 screen keep their gamut, and sRGB pixels
// convert exactly onto it. Moving the window to another screen builds them again.
describe("Develop's canvases in the screen's colour space", () => {
  /** A screen that does, or doesn't, reach P3, as display-space.ts asks the browser,
   *  and the window being dragged to another. */
  function stubScreen(p3: boolean) {
    const listeners = new Set<() => void>();
    let matches = p3;
    vi.stubGlobal("matchMedia", () => ({
      get matches() {
        return matches;
      },
      addEventListener: (_type: string, fn: () => void) => void listeners.add(fn),
      removeEventListener: (_type: string, fn: () => void) => void listeners.delete(fn),
    }));
    return {
      moveTo(next: boolean) {
        matches = next;
        for (const fn of [...listeners]) fn();
      },
    };
  }

  const displayCanvas = () =>
    document.querySelector<HTMLCanvasElement>("canvas:not([data-fade]):not([data-handover])");
  /** The options each 2D context of `canvas` was asked for with, in order. */
  const asked = (canvas: HTMLCanvasElement | null) =>
    contexts.filter((c) => c.canvas === canvas && c.type === "2d").map((c) => c.options);

  it.each([
    [true, "display-p3"],
    [false, "srgb"],
  ])("gives the display canvas a context for it (P3 screen: %s)", (p3, colorSpace) => {
    stubScreen(p3);
    render(<Develop subject={photo()} />);
    expect(asked(displayCanvas())).toEqual([{ colorSpace }]);
  });

  describe("when the window moves to another screen", () => {
    beforeEach(() => {
      vi.stubGlobal("ResizeObserver", FixedFrameObserver);
      useCatalogStore.setState({ photos: [photo()], activePhotoId: "next" });
    });

    afterEach(() => {
      useCatalogStore.setState({ activePhotoId: null });
    });

    it("builds the view again, with a new display canvas in the new space", () => {
      const screen = stubScreen(true);
      render(<DevelopModule />);
      const first = displayCanvas();
      expect(asked(first)).toEqual([{ colorSpace: "display-p3" }]);

      act(() => screen.moveTo(false));

      const second = displayCanvas();
      expect(second).not.toBe(first);
      expect(asked(second)).toEqual([{ colorSpace: "srgb" }]);
    });
  });
});

// The soft proof previews the export default colour space. The worker draws it for
// version 3 frames only, and the view asks for it only for a photo stored as one, so
// it says so outright: anything else is told "no proof".
describe("useDevelopRenderer soft proof", () => {
  const EXPORT_COLOR_SPACE = useSettings.getState().exportColorSpace;
  const V3 = { ...edit(0.5), processVersion: 3 };
  const V2 = { ...edit(0.5), processVersion: 2 };

  /** The proof spaces the worker has been told, in order. */
  const proofs = (worker: FakeWorker) =>
    worker.posted.flatMap((m) => (m.cmd === "setProof" ? [m.space] : []));
  const renders = (worker: FakeWorker) => worker.posted.filter((m) => m.cmd === "render").length;
  const toggle = () => act(() => useDevelopStore.getState().toggleProof());

  beforeEach(() => {
    useSettings.setState({ exportColorSpace: "adobe-rgb" });
  });

  afterEach(() => {
    useSettings.setState({ exportColorSpace: EXPORT_COLOR_SPACE });
    useDevelopStore.setState({ proof: false });
    status = null;
  });

  it("asks for the export space on a version 3 photo with the proof on", async () => {
    useDevelopStore.setState({ ...loaded("next", V3), proof: true });
    const { worker } = await open(photo());
    expect(proofs(worker)).toEqual(["adobe-rgb"]);
  });

  it("asks for none while the proof is off", async () => {
    useDevelopStore.setState(loaded("next", V3));
    const { worker } = await open(photo());
    expect(proofs(worker)).toEqual([null]);
  });

  it("asks for none on a version 2 photo, the proof on or not", async () => {
    useDevelopStore.setState({ ...loaded("next", V2), proof: true });
    const { worker } = await open(photo());
    expect(proofs(worker)).toEqual([null]);
  });

  it("follows the toggle, and draws again each time", async () => {
    useDevelopStore.setState(loaded("next", V3));
    const { worker } = await open(photo());
    await answerRenders(worker);

    let drawn = renders(worker);
    toggle();
    expect(proofs(worker)).toEqual([null, "adobe-rgb"]);
    expect(renders(worker)).toBeGreaterThan(drawn);
    await answerRenders(worker);

    drawn = renders(worker);
    toggle();
    expect(proofs(worker)).toEqual([null, "adobe-rgb", null]);
    expect(renders(worker)).toBeGreaterThan(drawn);
  });

  it("follows the export space while it is on, and ignores it while it is off", async () => {
    useDevelopStore.setState(loaded("next", V3));
    const { worker } = await open(photo());
    act(() => useSettings.setState({ exportColorSpace: "prophoto-rgb" }));
    expect(proofs(worker)).toEqual([null]);

    toggle();
    act(() => useSettings.setState({ exportColorSpace: "display-p3" }));
    expect(proofs(worker)).toEqual([null, "prophoto-rgb", "display-p3"]);
  });

  it("stops asking once the open photo isn't version 3", async () => {
    useDevelopStore.setState({ ...loaded("next", V3), proof: true });
    const { worker } = await open(photo());
    act(() => useDevelopStore.setState({ params: V2 }));
    expect(proofs(worker)).toEqual(["adobe-rgb", null]);
  });

  describe("with Develop's status bar", () => {
    const button = () => document.querySelector('button[aria-label="Toggle soft proof"]');

    beforeEach(() => {
      vi.stubGlobal("ResizeObserver", FixedFrameObserver);
      useCatalogStore.setState({ photos: [photo()], activePhotoId: "next" });
    });

    afterEach(() => {
      useCatalogStore.setState({ activePhotoId: null });
    });

    it("offers the Proof button on a photo stored as version 3 only", async () => {
      render(<DevelopModule />);
      await act(async () => {
        await settle();
      });
      expect(button()).toBeNull();

      act(() => useDevelopStore.setState({ params: V3 }));
      expect(button()).not.toBeNull();
    });
  });
});

// An entry written before 3.1.0 is rewritten in the background while its photo is
// open; the view hands the worker the decoded size and sample for the source it
// holds, then draws, so sourceSize.native turns true without a reload.
describe("a cached preview whose RAW cache entry is rewritten while it is held", () => {
  const SAMPLE = { data: new Uint16Array(4), width: 1, height: 1, x: 0, y: 0, sourceWidth: 6, sourceHeight: 4 };
  const stale = (): Extract<DecodedImage, { kind: "float16" }> => ({ kind: "float16", data: new Uint16Array(24), width: 3, height: 2 });
  const filled = (subject: CatalogPhoto) => ({ photo: subject, fullWidth: 6, fullHeight: 4, cutSample: () => SAMPLE });
  const updates = (worker: FakeWorker) => worker.posted.filter((m) => m.cmd === "setSourceSample");

  it("hands the open view the entry's size and sample, then draws", async () => {
    const subject = photo();
    vi.mocked(loadPhotoImage).mockImplementationOnce(async () => stale());
    const { worker } = await open(subject);
    const render = vi.spyOn(getRenderBridge(), "render");

    act(() => emitCacheEntryFilled(filled(subject)));

    expect(updates(worker)).toEqual([
      { cmd: "setSourceSample", key: photoSourceKey(subject), fullWidth: 6, fullHeight: 4, sample: SAMPLE },
    ]);
    expect(render).toHaveBeenCalledWith(false);
    render.mockRestore();
  });

  it("hands it over once", async () => {
    const subject = photo();
    vi.mocked(loadPhotoImage).mockImplementationOnce(async () => stale());
    const { worker } = await open(subject);

    act(() => emitCacheEntryFilled(filled(subject)));
    act(() => emitCacheEntryFilled(filled(subject)));

    expect(updates(worker)).toHaveLength(1);
  });

  it("ignores an entry of a photo it does not hold", async () => {
    vi.mocked(loadPhotoImage).mockImplementationOnce(async () => stale());
    const { worker } = await open(photo());

    act(() => emitCacheEntryFilled(filled(photo({ id: "other" }))));

    expect(updates(worker)).toEqual([]);
  });

  it("ignores an entry when the view already holds its sample", async () => {
    const subject = photo();
    vi.mocked(loadPhotoImage).mockImplementationOnce(async () => ({ ...stale(), fullWidth: 6, fullHeight: 4, sample: SAMPLE }));
    const { worker } = await open(subject);

    act(() => emitCacheEntryFilled(filled(subject)));

    expect(updates(worker)).toEqual([]);
  });

  it("hears nothing once it is unmounted", async () => {
    const subject = photo();
    vi.mocked(loadPhotoImage).mockImplementationOnce(async () => stale());
    const { worker, unmount } = await open(subject);
    unmount();

    act(() => emitCacheEntryFilled(filled(subject)));

    expect(updates(worker)).toEqual([]);
  });

  // A neighbour decoded ahead is held stale too; its entry's rewrite reaches it
  // without drawing, since the canvas shows another photo.
  it("hands a neighbour decoded ahead its entry's size and sample without drawing", async () => {
    const shot = (id: string) => photo({ id, filename: `${id}.jpg`, relPath: `${id}.jpg` });
    useCatalogStore.setState({ photos: [shot("a"), shot("b")] });
    useUIStore.setState({
      filter: NO_FILTER,
      sortField: "filename",
      sortDirection: "asc",
      activeFolder: null,
    });
    useDevelopStore.setState({ photoId: "a" });
    vi.mocked(loadPhotoImage).mockImplementationOnce(async () => stale());
    vi.mocked(loadPhotoImage).mockImplementationOnce(async () => stale());

    const { worker } = await open(shot("a"));
    await decodeAhead(worker, neighboursDone);
    expect(sourceMessages(worker)).toContain("upload b:0 bind=false");
    // A background load asks for no completion (load-image.ts), which would
    // push the open photo's out of the waiting slot.
    const neighbour = vi.mocked(loadPhotoImage).mock.calls.find(([p]) => p.id === "b");
    expect(neighbour?.[1]).toMatchObject({ background: true });
    const render = vi.spyOn(getRenderBridge(), "render");

    act(() => emitCacheEntryFilled(filled(shot("b"))));

    expect(updates(worker)).toEqual([
      { cmd: "setSourceSample", key: photoSourceKey(shot("b")), fullWidth: 6, fullHeight: 4, sample: SAMPLE },
    ]);
    expect(render).not.toHaveBeenCalledWith(false);

    act(() => emitCacheEntryFilled(filled(shot("a"))));

    expect(updates(worker).map((m) => m.key)).toEqual([photoSourceKey(shot("b")), photoSourceKey(shot("a"))]);
    expect(render).toHaveBeenCalledWith(false);
    render.mockRestore();
  });

  // Bound from the GPU again, a stale photo reads its entry: the rewrite may
  // have landed while no view was listening, or never been asked for.
  describe("opened again from the GPU", () => {
    type Refreshed = Awaited<ReturnType<typeof refreshStaleSource>>;
    const rewritten = { fullWidth: 6, fullHeight: 4, sample: SAMPLE };

    /** The view is closed, and the photo opened again in a new one. */
    async function openAgain(subject: CatalogPhoto, worker: FakeWorker) {
      const answered = new Set(
        worker.posted.flatMap((m) => (m.cmd === "bindSource" ? [m.reqId] : [])),
      );
      cleanup();
      render(<Develop subject={subject} />);
      await act(async () => {
        await settle();
        answerBinds(worker, false, answered);
        await settle();
      });
      await answerRenders(worker);
    }

    beforeEach(() => {
      FakeWorker.cache = new Set();
      vi.mocked(refreshStaleSource).mockClear();
    });

    it("asks for its entry, hands the worker the answer, then draws", async () => {
      const subject = photo();
      vi.mocked(loadPhotoImage).mockImplementationOnce(async () => stale());
      let answer = (_: Refreshed) => {};
      vi.mocked(refreshStaleSource).mockImplementationOnce(() => new Promise<Refreshed>((r) => (answer = r)));
      const { worker } = await open(subject);
      await answerRenders(worker);

      await openAgain(subject, worker);

      expect(vi.mocked(loadPhotoImage)).toHaveBeenCalledTimes(1);
      expect(vi.mocked(refreshStaleSource).mock.calls.map(([p]) => p.id)).toEqual([subject.id]);
      const draw = vi.spyOn(getRenderBridge(), "render");
      await act(async () => answer(rewritten));
      expect(updates(worker)).toEqual([{ cmd: "setSourceSample", key: photoSourceKey(subject), ...rewritten }]);
      expect(draw).toHaveBeenCalledWith(false);
      draw.mockRestore();
    });

    it("posts nothing on a null answer, and the rewrite it asked for still reaches the photo", async () => {
      const subject = photo();
      vi.mocked(loadPhotoImage).mockImplementationOnce(async () => stale());
      vi.mocked(refreshStaleSource).mockResolvedValueOnce(null);
      const { worker } = await open(subject);
      await answerRenders(worker);

      await openAgain(subject, worker);

      expect(vi.mocked(refreshStaleSource)).toHaveBeenCalledTimes(1);
      expect(updates(worker)).toEqual([]);
      act(() => emitCacheEntryFilled(filled(subject)));
      expect(updates(worker)).toHaveLength(1);
    });

    it("does not ask for a photo whose load had its sample", async () => {
      const subject = photo();
      vi.mocked(loadPhotoImage).mockImplementationOnce(async () => ({ ...stale(), fullWidth: 6, fullHeight: 4, sample: SAMPLE }));
      const { worker } = await open(subject);
      await answerRenders(worker);

      await openAgain(subject, worker);

      expect(vi.mocked(loadPhotoImage)).toHaveBeenCalledTimes(1);
      expect(vi.mocked(refreshStaleSource)).not.toHaveBeenCalled();
    });

    // The Library is shown meanwhile: nothing hears the rewrite, and the photo
    // still takes it when it is shown again.
    it("takes a rewrite that landed while no view was mounted", async () => {
      const subject = photo();
      vi.mocked(loadPhotoImage).mockImplementationOnce(async () => stale());
      vi.mocked(refreshStaleSource).mockResolvedValueOnce(rewritten);
      const { worker } = await open(subject);
      await answerRenders(worker);
      cleanup();
      act(() => emitCacheEntryFilled(filled(subject)));
      expect(updates(worker)).toEqual([]);

      await openAgain(subject, worker);

      expect(updates(worker)).toEqual([{ cmd: "setSourceSample", key: photoSourceKey(subject), ...rewritten }]);
    });
  });
});

// Assess frames the picture in a white mat, painted around the whole buffer.
// Crop mode's margin and the corners a straighten leaves are inside the
// buffer, so in the surround's grey they read as a grey band inside the mat.
describe("useDevelopRenderer painting outside the photo", () => {
  const outside = (worker: FakeWorker) =>
    worker.posted.flatMap((m) => (m.cmd === "setOutsideColor" ? [m.rgb] : []));

  afterEach(() => {
    useDevelopStore.setState({ colorAssessment: false });
  });

  it("paints it the mat's white while assessing, and the surround's colour again after", async () => {
    const { worker } = await open(photo());
    act(() => useDevelopStore.setState({ colorAssessment: true }));
    expect(outside(worker).at(-1)).toEqual([1, 1, 1]);
    act(() => useDevelopStore.setState({ colorAssessment: false }));
    expect(outside(worker).at(-1)).not.toEqual([1, 1, 1]);
  });
});

// Stage texture variants made on demand: the providers are told what the live
// view draws (the photo's bag under any view values), what the photo's own bag
// names (the variant being made while a view value keeps the old one on show),
// and that nothing is open once Develop closes.
describe("useDevelopRenderer's live stage bag", () => {
  afterEach(() => {
    act(() => dropStageViewValues("acme"));
    vi.mocked(noteLiveStageBag).mockClear();
  });

  it("hands the bridge the photo's own bag beside the bag it draws with view values over it", async () => {
    const handed = vi.spyOn(RenderBridge.prototype, "setContributedParams");
    useDevelopStore.setState({ ...loaded("p1", edit(0.5)), paramBag: { "acme.calib.table": "new" } });
    await open(photo());
    act(() => setStageViewValues("acme", { "acme.calib.table": "old" }));
    const [shown, own] = handed.mock.calls.at(-1)!;
    expect(shown["acme.calib.table"]).toBe("old");
    expect(own?.["acme.calib.table"]).toBe("new");
    handed.mockRestore();
  });

  /** The bag mask `id` holds in the worker: the last whole params' mask, with
   *  the mask patches posted since. */
  const maskBag = (worker: FakeWorker, id: string): Record<string, unknown> | undefined => {
    let bag: Record<string, unknown> | undefined;
    for (const m of worker.posted) {
      if (m.cmd === "setParams") bag = m.params.masks.find((k) => k.id === id)?.bag;
      if (m.cmd !== "patchParams") continue;
      for (const patch of m.masks ?? []) {
        if ("mask" in patch) {
          if (patch.mask.id === id) bag = patch.mask.bag;
        } else if (patch.id === id && "bag" in patch.set) bag = patch.set.bag;
      }
    }
    return bag;
  };

  // A mask's panel shows its own copy of a stage: the values go into that
  // mask's bag as drawn, not the photo's bag and not the stored edit.
  it("draws a mask's view values in that mask's bag only", async () => {
    const masked: DevelopParams = {
      ...edit(0.5),
      masks: ["m1", "m2"].map((id) => ({
        id,
        name: id,
        visible: true,
        invert: false,
        opacity: 100,
        adj: defaultMaskAdjustments(),
        panels: [],
        components: [],
        bag: { "acme.calib.amount": 1 },
      })),
    };
    useDevelopStore.setState(loaded("p1", masked));
    const handed = vi.spyOn(RenderBridge.prototype, "setContributedParams");
    const { worker } = await open(photo());
    act(() => setStageViewValues("acme", { "acme.calib.view": -1 }, "m1"));
    expect(maskBag(worker, "m1")).toEqual({ "acme.calib.amount": 1, "acme.calib.view": -1 });
    expect(maskBag(worker, "m2")).toEqual({ "acme.calib.amount": 1 });
    expect(handed.mock.calls.at(-1)![0]["acme.calib.view"]).toBeUndefined();
    expect(useDevelopStore.getState().params.masks[0].bag).toEqual({ "acme.calib.amount": 1 });
    act(() => setStageViewValues("acme", null, "m1"));
    expect(maskBag(worker, "m1")).toEqual({ "acme.calib.amount": 1 });
    handed.mockRestore();
  });

  // A stage's derived uniforms are worked out per mask copy from the values
  // the copy draws, a mask's view values included, under the copy ids the
  // renderer numbers from the masks as drawn.
  it("derives a mask copy's uniforms from that mask's view values", async () => {
    const glow: RegisteredProcessingStage = {
      id: "acme.glow",
      name: "Glow",
      phase: "scene-linear",
      glsl: "lin += size;",
      uniforms: [
        { key: "size", glslType: "float", default: 0 },
        { key: "draws", glslType: "float", default: 0, derived: true },
      ],
      mask: { maskable: true },
      deriveUniforms: (values) => ({ draws: Number(values.size) / 10 }),
      extensionId: "acme",
    };
    useRegistry.setState({ processingStages: { [glow.id]: glow } });
    const maskOf = (id: string, bag: Record<string, unknown>): Mask => ({
      id,
      name: id,
      visible: true,
      invert: false,
      opacity: 100,
      adj: defaultMaskAdjustments(),
      panels: [],
      components: [],
      bag,
    });
    useDevelopStore.setState(loaded("p1", { ...edit(0.5), masks: [maskOf("m1", {}), maskOf("m2", { "acme.glow.size": 20 })] }));
    const handed = vi.spyOn(RenderBridge.prototype, "setContributedParams");
    await open(photo());
    expect(handed.mock.calls.at(-1)![0]["acme.glow@0.draws"]).toBe(2);
    act(() => setStageViewValues("acme", { "acme.glow.size": 50 }, "m1"));
    const shown = handed.mock.calls.at(-1)![0];
    expect(shown["acme.glow@0.draws"]).toBe(5);
    expect(shown["acme.glow@1.draws"]).toBe(2);
    handed.mockRestore();
    useRegistry.setState({ processingStages: {} });
  });

  it("notes an empty live bag once Develop is unmounted", async () => {
    const { unmount } = await open(photo());
    vi.mocked(noteLiveStageBag).mockClear();
    unmount();
    expect(noteLiveStageBag).toHaveBeenCalledWith({});
  });
});
