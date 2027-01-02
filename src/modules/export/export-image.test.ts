// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A batch shares one renderer, which builds its develop program on the first
// frame it draws. The batch has the driver build the first photo's program while
// that photo decodes, before drawing anything. A stock program the driver can't
// build fails the whole batch up front, as a renderer that couldn't be created
// does, instead of decoding every photo only to fail each at its frame. Stages or a display transform that can't be built
// are logged and the photos fail one by one, as they always did. The renderer is
// faked: what it does with a program is covered on a real GL context by
// renderer.webgl.test.ts.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AMOUNT, TWICE, derivedStage } from "@/state/render-look.fixtures";
import { parseExif } from "@/catalog/exif";
import { dropFileTypes, registerFileType } from "@/catalog/file-types";
import type { DecodedImage } from "@/catalog/load-image";
import type { CatalogPhoto, DevelopParams, ExifData } from "@/catalog/types";
import { CURRENT_PROCESS_VERSION, LEGACY_PROCESS_VERSION, normalizeParams } from "@/catalog/types";
import type { AverageJob, AveragedFrame } from "@/raw/area-average";
import type { ExportFrame, ExportProcessorContext, ProcessingStageContribution } from "@/extensions/types";
import { buildIccProfile, type ColorSpaceId } from "@/rendering/color-space";
import { denoiseBag } from "@/rendering/webgl/builtin-denoise";
import { heifWithFarExif } from "@/raw/heif-fixtures.test-support";
import { quantise16, type ExportPixels, type ExportPixelsOptions, type ExportTarget, type Sharpen, type TakeRows } from "@/rendering/webgl/export-draw";

const h = vi.hoisted(() => {
  /** What happened, in order: "submit:<version>" and "built:<version>" (the driver's
   *  build), "prepare:<version>", "stock:<version>", "decode:<photo id>". */
  const events: string[] = [];
  /** The codes every version 3 16-bit export draws: 2×1, RGBA. */
  const exportCodes = new Uint16Array([1, 2, 3, 65535, 40000, 50000, 65535, 65535]);
  class FakeRenderer {
    static instances: FakeRenderer[] = [];
    /** Thrown by the constructor, as when no WebGL2 context can be had. */
    static createError: Error | null = null;
    static prepareError: Error | null = null;
    static stockError: Error | null = null;
    static texturesError: Error | null = null;
    /** The newest version the renderer draws; a photo past it renders as it. */
    static newestVersion = 3;
    /** The targets the next exportPixels calls land in, in turn: "float32" once
     *  they run out, and null for none the device can render. */
    static exportTargets: (ExportTarget | null)[] = [];
    /** Whether renderSharpened finds a float target. */
    static gpuSharpens = true;
    /** What captureFloatFrame reads back: null without a float target. */
    static floatCapture: { data: Float32Array; width: number; height: number } | null = null;
    /** The image (counted from 1) whose upload quarantines an extension stage, or null for none. */
    static quarantineAtImage: number | null = null;
    /** The image (counted from 1) whose first draw loses the WebGL context, or null for none. */
    static loseContextAtImage: number | null = null;
    /** The stages the frame of each image (counted from 1) is drawn without
     *  that its edit calls for: quarantined, or given no texture unit. */
    static drawnWithout: (image: number) => string[] = () => [];
    /** Those of drawnWithout that got no texture unit, target or layer. */
    static overflowed: (image: number) => string[] = () => [];
    /** Those of overflowed the GPU refused memory of the frame's size. */
    static overflowedForSize: (image: number) => string[] = () => [];

    pipeline: unknown = null;
    /** Each setExportImage call's image, the long edge its source is held at, and the frame's. */
    uploads: { image: unknown; sourceEdge: number; outputEdge: number }[] = [];
    /** Each setAsShotTemperature call's. */
    asShots: number[] = [];
    private lost = false;
    /** The browser tells of a lost context a task after the draw that lost it, not at once. */
    static tellsLossLate = false;
    /** Whether the driver runs out of memory drawing a frame. */
    static drawsOutOfMemory = false;
    private outOfMemory = false;
    ranOutOfMemory(): boolean {
      const ran = this.outOfMemory;
      this.outOfMemory = false;
      return ran;
    }
    /** Each prepareProgram call: its version, and the pipeline the renderer held. */
    prepared: { version: number; pipeline: unknown }[] = [];
    disposed = false;
    /** Each setContributedParams call's bag. */
    contributed: Record<string, unknown>[] = [];
    /** The graphics card's texture limit, for each renderer made. */
    static textureEdge = 16384;
    maxTextureEdge = FakeRenderer.textureEdge;
    /** Whether the canvas's own buffer holds the frame (canvasHoldsFrame). */
    static canvasHolds = true;
    get canvasHoldsFrame(): boolean {
      return FakeRenderer.canvasHolds;
    }
    /** The frames drawn, in order: "render", "renderSharpened", "exportPixels", "captureCodes16". */
    draws: string[] = [];
    /** Each exportPixels call's options. */
    exportOptions: ExportPixelsOptions[] = [];
    /** Each renderSharpened call's sharpening. */
    gpuSharpened: Sharpen[] = [];

    images = 0;
    readonly opts: {
      onStageQuarantined?: (stage: { stageId: string; signature: string; log: string }) => void;
      confirmedDraws?: readonly string[];
      skipDormantStages?: boolean;
      wakeTogether?: boolean;
    };

    constructor(_canvas: unknown, opts: FakeRenderer["opts"] = {}) {
      if (FakeRenderer.createError) throw FakeRenderer.createError;
      this.opts = opts;
      FakeRenderer.instances.push(this);
    }

    setActivePipeline(pipeline: unknown) {
      this.pipeline = pipeline;
    }

    /** How long, in ms, the driver takes over a prepareProgramAsync build; 0 is done at once. */
    static driverBuildMs = 0;
    /** The bag the renderer held when the driver was asked for the program. */
    bagAtSubmit: Record<string, unknown> | null = null;
    async prepareProgramAsync(version: number): Promise<void> {
      this.bagAtSubmit = this.contributed.at(-1) ?? null;
      events.push(`submit:${version}`);
      if (FakeRenderer.driverBuildMs) await new Promise((resolve) => setTimeout(resolve, FakeRenderer.driverBuildMs));
      events.push(`built:${version}`);
    }

    prepareProgram(version: number) {
      this.prepared.push({ version, pipeline: this.pipeline });
      events.push(`prepare:${version}`);
      if (FakeRenderer.prepareError) throw FakeRenderer.prepareError;
    }

    prepareStockProgram(version: number) {
      events.push(`stock:${version}`);
      if (FakeRenderer.stockError) throw FakeRenderer.stockError;
    }

    /** The stage textures it was handed, by reference as the export hands them. */
    stageTextures: Record<string, unknown> = {};
    /** The stage texture keys it held at each draw. */
    drawnTextures: string[][] = [];
    /** The keys of each setStageTextures call's bag, as handed over. */
    handedTextures: string[][] = [];
    setStageTextures(bag: Record<string, unknown>) {
      if (FakeRenderer.texturesError) throw FakeRenderer.texturesError;
      this.stageTextures = bag;
      this.handedTextures.push(Object.keys(bag));
    }
    /** Each setOutputColorSpace call's space. */
    outputSpaces: string[] = [];
    setOutputColorSpace(space: string) {
      this.outputSpaces.push(space);
    }
    setAsShotTemperature(kelvin: number) {
      this.asShots.push(kelvin);
    }
    setContributedParams(bag: Record<string, unknown>) {
      this.contributed.push(bag);
    }
    setExportImage(image: unknown, sourceEdge: number, outputEdge: number) {
      events.push("setImage");
      this.uploads.push({ image, sourceEdge, outputEdge });
      if (++this.images === FakeRenderer.quarantineAtImage)
        this.opts.onStageQuarantined?.({ stageId: "ext.film", signature: "abc", log: "syntax error" });
    }
    get contextLost(): boolean {
      return this.lost;
    }
    get stagesDrawnWithout(): readonly string[] {
      return FakeRenderer.drawnWithout(this.images);
    }
    get overflowedStages(): readonly string[] {
      return FakeRenderer.overflowed(this.images);
    }
    get overflowedForSize(): readonly string[] {
      return FakeRenderer.overflowedForSize(this.images);
    }
    private draw(): void {
      this.drawnTextures.push(Object.keys(this.stageTextures));
      if (FakeRenderer.drawsOutOfMemory) this.outOfMemory = true;
      if (this.images !== FakeRenderer.loseContextAtImage) return;
      if (!FakeRenderer.tellsLossLate) return void (this.lost = true);
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = () => {
        port1.close();
        this.lost = true;
      };
      port2.postMessage(null);
    }
    signedOutputFor(params: DevelopParams): boolean {
      return Math.min(params.processVersion, FakeRenderer.newestVersion) >= 3;
    }
    render() {
      this.draws.push("render");
      this.draw();
    }
    renderSharpened(sharpen: Sharpen): boolean {
      this.draws.push("renderSharpened");
      this.gpuSharpened.push(sharpen);
      this.draw();
      return FakeRenderer.gpuSharpens && !this.lost;
    }
    exportPixels(opts: ExportPixelsOptions = {}): ExportPixels | null {
      this.draws.push("exportPixels");
      this.exportOptions.push(opts);
      this.draw();
      const next = FakeRenderer.exportTargets.shift();
      const target = next === undefined ? "float32" : next;
      return this.lost ? null : target && { data: exportCodes.slice(), width: 2, height: 1, target };
    }
    exportRows(take: TakeRows, opts: ExportPixelsOptions = {}) {
      return this.inRows(this.exportPixels(opts), take);
    }
    captureRows16(take: TakeRows) {
      return this.inRows(this.captureCodes16(), take);
    }
    private inRows(frame: Pick<ExportPixels, "data" | "width" | "height"> | null, take: TakeRows) {
      if (!frame) return null;
      const { data, width, height } = frame;
      for (let top = 0; top < height; top++)
        take({ data: data.slice(top * width * 4, (top + 1) * width * 4), top, rows: 1, width, height });
      return { width, height, target: "float32" as const };
    }
    /** How many frames had been drawn at each releaseFrame call. */
    released: number[] = [];
    releaseFrame() {
      this.released.push(this.draws.length);
    }
    captureFloatFrame() {
      this.draws.push("captureFloatFrame");
      this.draw();
      return this.lost ? null : FakeRenderer.floatCapture;
    }
    captureCodes16() {
      this.draws.push("captureCodes16");
      this.draw();
      const frame = FakeRenderer.floatCapture;
      return this.lost || !frame ? null : { ...frame, data: Uint16Array.from(frame.data, quantise16) };
    }

    dispose() {
      this.disposed = true;
    }
  }
  return {
    FakeRenderer,
    events,
    /** The live stage-texture bag, as getStageTextures hands it out. */
    stageTextures: {} as Record<string, unknown>,
    /** needStageVariants: what a frame of a bag waits for, or null for nothing. */
    needVariants: (_bag: Record<string, unknown>): Promise<{ failure: string | null; release(): void }> | null => null,
    /** exportStageVariants: the names an export's frame of a bag draws instead. */
    exportVariants: (_bag: Readonly<Record<string, unknown>>): Record<string, string> => ({}),
    /** masksLeftOut: the extensions whose masks the mask raster of that name went without. */
    masksLeftOut: (_name: string): string[] => [],
    /** The 8-bit encode steps, in order: "canvasToBlob:<type>", "embedColorProfile". */
    encodes: [] as string[],
    /** The crop every photo's geometry reports, or null for the edit's own. */
    cropRegion: null as { x: number; y: number; width: number; height: number } | null,
    /** Whether embedColorProfile hands back its input untagged, as for a container it can't read. */
    embedFails: false,
    /** The ids of the decoded bitmaps a batch of several photos closed, in order. */
    closed: [] as string[],
    /** How long, in ms, decoding a photo id takes; none decodes at once. */
    decodeDelays: new Map<string, number>(),
    /** A decode of a photo id ends once its gate resolves. */
    decodeGates: new Map<string, Promise<void>>(),
    /** The long edge each decode was asked for, in order. */
    minEdges: [] as (number | undefined)[],
    /** Whether each decode was asked to come out as a cached one does, in order. */
    repeatables: [] as (boolean | undefined)[],
    /** Each source averaged down, and the long edge it was averaged to, in order. */
    averaged: [] as { data: unknown; maxEdge: number }[],
    /** What extensionsStarting answers. */
    starting: (_startedBy?: string): Promise<boolean> | null => null,
    /** What reading a photo's pending metadata finds, by id: its as-shot temperature. */
    pendingTemps: new Map<string, number>(),
    /** The as-shot temperature each saved edit was read with, in order. */
    editTemps: [] as (number | undefined)[],
    /** Whether each decode asked for the source's native centre sample, in order. */
    samplesAsked: [] as (boolean | undefined)[],
    /** The computed values Develop holds for the photo open there, by id. */
    openComputed: new Map<string, Record<string, unknown>>(),
    /** The open project's root folder, or null for none. */
    projectRoot: null as unknown,
    /** The open project's pass, aborted as the project closes. */
    projectPass: null as AbortController | null,
    /** Each refresh of the project's folder tree. */
    treeRefreshes: 0,
    /** What importing a written file gives, by name; none imports to null. */
    importable: new Map<string, CatalogPhoto>(),
    /** The photos added to the catalogue, in order. */
    added: [] as CatalogPhoto[],
    /** What getSettings returns: the persisted Preferences. */
    settings: {} as Record<string, unknown>,
    /** Each range read of a source file, as [start, end). */
    sliceReads: [] as { name: string; start: number; end: number }[],
    /** A file's bytes by its name; 64 zeros otherwise. */
    fileBytes: new Map<string, Uint8Array<ArrayBuffer>>(),
    /** Each CPU output-sharpening pass. */
    cpuSharpened: [] as Sharpen[],
    /** The desktop fs bridge, or null for the browser build. */
    nativeFs: null as { exists: (path: string) => Promise<boolean> } | null,
    /** The photos in the open catalogue. */
    catalog: [] as CatalogPhoto[],
    /** The saved edit a photo id loads, or undefined to make the read fail. */
    edits: new Map<string, DevelopParams>(),
    /** What loading a photo id decodes to; none decodes to null. */
    decoded: new Map<string, DecodedImage>(),
    /** The stage params a photo id's saved edit carries. */
    bags: new Map<string, Record<string, unknown>>(),
    /** Registered processing stages, by id, with the extension each came from. */
    stages: {} as Record<string, ProcessingStageContribution & { extensionId?: string }>,
    /** Registered export processors, by id. */
    processors: {} as Record<
      string,
      {
        id: string;
        order: number;
        extensionId?: string;
        settings?: unknown[];
        process?: (
          b: Blob,
          p: CatalogPhoto,
          s: Record<string, unknown>,
          context: ExportProcessorContext,
        ) => Promise<Blob>;
        processPixels?: (
          frame: ExportFrame,
          p: CatalogPhoto,
          s: Record<string, unknown>,
          context: ExportProcessorContext,
        ) => Promise<ExportFrame | void>;
      }
    >,
  };
});

vi.mock("@/rendering/webgl/renderer", () => ({ WebGLRenderer: h.FakeRenderer }));
vi.mock("@/rendering/render-bridge", () => ({
  getStageTextures: () => h.stageTextures,
  needStageVariants: (bag: Record<string, unknown>) => h.needVariants(bag),
  exportStageVariants: (bag: Readonly<Record<string, unknown>>) => h.exportVariants(bag),
  masksLeftOut: (name: string) => h.masksLeftOut(name),
}));
const blameLostContext = vi.hoisted(() => vi.fn((): string[] => []));
vi.mock("@/rendering/gpu-crash-guard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/rendering/gpu-crash-guard")>()),
  blameLostContext,
}));
vi.mock("@/catalog/load-image", () => ({
  loadPhotoImage: async (photo: CatalogPhoto, opts?: { minEdge?: number; sample?: boolean; repeatable?: boolean }) => {
    h.events.push(`decode:${photo.id}`);
    h.repeatables.push(opts?.repeatable);
    h.minEdges.push(opts?.minEdge);
    h.samplesAsked.push(opts?.sample);
    const delay = h.decodeDelays.get(photo.id);
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    await h.decodeGates.get(photo.id);
    return h.decoded.get(photo.id) ?? null;
  },
}));
vi.mock("@/catalog/edit-params", () => ({
  loadSavedEdit: async (id: string, asShot?: number) => {
    h.editTemps.push(asShot);
    const params = h.edits.get(id);
    if (!params) throw new Error(`no edit for ${id}`);
    return { params, paramBag: h.bags.get(id) ?? {} };
  },
}));
vi.mock("@/extensions/pipelines", () => ({
  effectivePipelineId: (displayTransform: string | null) => displayTransform ?? "default-pipeline",
  resolveDefaultPipeline: () => "default-pipeline",
  resolvePipelineFor: (displayTransform: string | null) => `pipeline:${displayTransform}`,
  setPhotoParams: () => {},
}));
// Only the "t.x" transform derives anything, so the other photos' bags stay as they are.
vi.mock("@/extensions/transform-derive", () => ({
  bagForRender: (pipeline: string, bag: Record<string, unknown>) =>
    pipeline === "pipeline:t.x" ? { ...bag, [`derived:${pipeline}`]: true } : bag,
}));
vi.mock("@/extensions/registry", () => ({
  useRegistry: {
    getState: () => ({
      processingStages: h.stages,
      exportProcessors: h.processors,
      filenameTemplates: {},
    }),
  },
}));
vi.mock("@/extensions/ext-settings", () => ({ getExtSetting: () => 100 }));
vi.mock("@/state/settings-store", () => ({ getSettings: () => h.settings }));
vi.mock("@/rendering/color-space", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/rendering/color-space")>();
  return {
    ...actual,
    embedColorProfile: async (blob: Blob, id: ColorSpaceId) => {
      h.encodes.push("embedColorProfile");
      return h.embedFails ? blob : actual.embedColorProfile(blob, id);
    },
  };
});
vi.mock("@/rendering/photo-geometry", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/rendering/photo-geometry")>();
  return {
    photoGeometry: (params: DevelopParams, aspect: number) => {
      const geometry = actual.photoGeometry(params, aspect);
      return h.cropRegion ? { ...geometry, region: h.cropRegion } : geometry;
    },
  };
});
vi.mock("@/project/native-fs", async () => {
  const { filePartsOf } = await import("@/raw/file-parts");
  const readFileSlice = async (handle: { name: string }, start: number, end: number) => {
    h.sliceReads.push({ name: handle.name, start, end });
    const bytes = h.fileBytes.get(handle.name);
    if (bytes) return { data: bytes.slice(start, end), size: bytes.length, lastModified: 0, type: "" };
    return { data: new Uint8Array(end - start), size: 50 << 20, lastModified: 0, type: "" };
  };
  return {
    readFileSlice,
    partsOf: (handle: { name: string }, head: { data: Uint8Array<ArrayBuffer>; size: number }) =>
      filePartsOf(head, async (start, end) => (await readFileSlice(handle, start, end)).data),
    nativeFs: () => h.nativeFs,
    nativePathOf: (handle: { path?: string } | null) => handle?.path ?? null,
  };
});
// Holds on a library source's kept originals, each with how far h.events had got.
const holds = vi.hoisted(() => ({ log: [] as { event: string; at: number }[] }));
vi.mock("@/project/library-sources", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/project/library-sources")>()),
  holdSourceOriginals: (handles: readonly unknown[]) => {
    const names = handles.flatMap((handle) => (handle ? [(handle as { name: string }).name] : []));
    for (const name of names) holds.log.push({ event: `hold:${name}`, at: h.events.length });
    return () => {
      for (const name of names) holds.log.push({ event: `release:${name}`, at: h.events.length });
    };
  },
}));
vi.mock("@/state/catalog-store", () => ({
  useCatalogStore: {
    getState: () => ({
      photos: h.catalog,
      addPhotos: async (photos: CatalogPhoto[]) => {
        h.added.push(...photos);
        h.catalog = [...h.catalog, ...photos];
      },
    }),
  },
}));
vi.mock("@/state/develop-store", () => ({
  openPhotoComputedValues: (id: string) => h.openComputed.get(id) ?? null,
}));
vi.mock("@/project/project-store", () => ({
  useProjectStore: {
    getState: () => ({
      root: h.projectRoot,
      refreshTree: async () => {
        h.treeRefreshes++;
      },
    }),
  },
  projectPassSignal: () => h.projectPass?.signal,
}));
vi.mock("@/raw/frame-bridge", () => ({
  averageFrameDown: async ({ data, width, height, maxEdge }: AverageJob): Promise<AveragedFrame> => {
    h.averaged.push({ data, maxEdge });
    const scale = maxEdge / Math.max(width, height);
    return { data: new Uint16Array(0), width: Math.round(width * scale), height: Math.round(height * scale) };
  },
}));
vi.mock("@/extensions/startup", async (original) => ({
  ...(await original<typeof import("@/extensions/startup")>()),
  extensionsStarting: (startedBy?: string) => h.starting(startedBy),
}));
vi.mock("@/modules/library/import-passes", () => ({
  settlePendingMetadata: async (ids: string[]) => {
    h.catalog = h.catalog.map((p) =>
      ids.includes(p.id) && p.metadataPending
        ? { ...p, metadataPending: undefined, exif: { ...p.exif, colorTemperature: h.pendingTemps.get(p.id) } }
        : p,
    );
  },
}));
vi.mock("@/modules/library/import-record", () => ({
  importPhoto: async (handle: { name: string }) => {
    h.events.push(`import:${handle.name}`);
    return h.importable.get(handle.name) ?? null;
  },
}));
vi.mock("./sharpen", () => ({
  applyOutputSharpening: (source: HTMLCanvasElement, amount: number, radius: number) => {
    h.cpuSharpened.push({ amount, radius });
    return source;
  },
}));

import {
  exportPhotos,
  exportStatus,
  getDefaultExportSettings,
  proPhotoAt8Bit,
  renderPhotosToBlobs,
  type ExportJob,
  type ExportProgress,
  type ExportResult,
  type ExportSettings,
  type RenderPhotosOptions,
} from "./export-image";
import { tEnglish } from "@/i18n";
import { useGraphics } from "@/state/graphics-store";
import { noteDrawEnded, stageKey } from "@/rendering/gpu-crash-guard";
import { forgetStageFailures, useStageFailures } from "@/rendering/render-bridge/stage-failures";
import { setExtensionName } from "@/extensions/param-registry";

const SETTINGS: ExportSettings = {
  format: "image/jpeg",
  quality: 0.9,
  longEdge: null,
  bundle: false,
  delivery: "files",
};

/** A folder's getFileHandle that finds no file it isn't asked to create. */
function emptyFolder<T>(get: (name: string, opts?: { create?: boolean }) => Promise<T>) {
  return async (name: string, opts?: { create?: boolean }): Promise<T> => {
    if (!opts?.create) throw new DOMException("none", "NotFoundError");
    return get(name, opts);
  };
}

// An edit with no version predates versions and reads as version 1, so say which.
const CURRENT = normalizeParams({ processVersion: CURRENT_PROCESS_VERSION });
const OLD_PICK = normalizeParams({
  processVersion: LEGACY_PROCESS_VERSION,
  displayTransform: "pick",
});

function photo(id: string): CatalogPhoto {
  return {
    id,
    filename: `${id}.RAF`,
    relPath: `${id}.RAF`,
    folder: "",
    directoryHandle: null,
    fileHandle: null,
    thumbnailBlob: null,
    thumbnailUrl: null,
    width: 6000,
    height: 4000,
    fileSize: 8,
    mimeType: "image/x-fuji-raf",
    rating: 0,
    colorLabel: "none",
    flag: "none",
    rotation: 0,
    keywords: [],
    dateCreated: 0,
    dateImported: 0,
    exif: {},
  };
}

beforeEach(() => {
  h.FakeRenderer.instances = [];
  h.FakeRenderer.createError = null;
  h.FakeRenderer.prepareError = null;
  h.FakeRenderer.stockError = null;
  h.FakeRenderer.texturesError = null;
  h.FakeRenderer.newestVersion = 3;
  h.FakeRenderer.exportTargets = [];
  h.FakeRenderer.textureEdge = 16384;
  h.FakeRenderer.canvasHolds = true;
  h.FakeRenderer.gpuSharpens = true;
  h.FakeRenderer.floatCapture = { data: new Float32Array(8).fill(0.5), width: 2, height: 1 };
  h.FakeRenderer.quarantineAtImage = null;
  h.FakeRenderer.loseContextAtImage = null;
  h.FakeRenderer.tellsLossLate = false;
  h.FakeRenderer.drawsOutOfMemory = false;
  h.FakeRenderer.drawnWithout = () => [];
  h.FakeRenderer.overflowed = () => [];
  h.FakeRenderer.overflowedForSize = () => [];
  forgetStageFailures();
  h.FakeRenderer.driverBuildMs = 0;
  h.stageTextures = {};
  h.needVariants = () => null;
  h.exportVariants = () => ({});
  h.masksLeftOut = () => [];
  blameLostContext.mockClear();
  h.cropRegion = null;
  h.embedFails = false;
  h.nativeFs = null;
  h.catalog = [];
  h.cpuSharpened.length = 0;
  h.sliceReads.length = 0;
  h.fileBytes.clear();
  h.events.length = 0;
  h.encodes.length = 0;
  h.closed.length = 0;
  h.decodeDelays.clear();
  h.decodeGates.clear();
  h.minEdges.length = 0;
  h.samplesAsked.length = 0;
  h.repeatables.length = 0;
  h.averaged.length = 0;
  h.starting = () => null;
  h.pendingTemps.clear();
  h.editTemps.length = 0;
  h.openComputed.clear();
  h.projectRoot = null;
  h.projectPass = null;
  h.treeRefreshes = 0;
  h.importable.clear();
  h.added.length = 0;
  h.settings = {};
  h.edits.clear();
  h.decoded.clear();
  h.bags.clear();
  for (const id of Object.keys(h.processors)) delete h.processors[id];
  for (const id of Object.keys(h.stages)) delete h.stages[id];
  vi.stubGlobal("document", { createElement: () => ({}) });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A driver that can't build the stock program can't build anything on it either. */
function driverFails(error: Error) {
  h.FakeRenderer.prepareError = error;
  h.FakeRenderer.stockError = error;
}

/** The builds on the window's thread, in order. */
const builds = () => h.events.filter((e) => /^(prepare|stock):/.test(e));

describe("a batch's develop program", () => {
  // Built on the window's thread, it held the window still for up to a second
  // when Export was clicked, and only then did the first photo start decoding.
  it("is built by the driver for the first photo's version and transform while that photo decodes", async () => {
    h.edits.set("a", OLD_PICK);
    h.edits.set("b", CURRENT);
    h.FakeRenderer.driverBuildMs = 20;
    await renderPhotosToBlobs([photo("a"), photo("b")], SETTINGS);

    const [renderer] = h.FakeRenderer.instances;
    expect(renderer.prepared).toEqual([
      { version: LEGACY_PROCESS_VERSION, pipeline: "pipeline:pick" },
    ]);
    const v = LEGACY_PROCESS_VERSION;
    expect(h.events).toEqual([`submit:${v}`, "decode:a", `built:${v}`, `prepare:${v}`, "decode:b"]);
    expect(renderer.disposed).toBe(true);
  });

  // Every installed stage at once can pass what the GPU's uniforms hold, and
  // the stages last in line were left out of every photo (#296: a border
  // missing from the export on a 1024-vector GPU).
  it("is built with only the stages each photo uses, the first photo's ahead of its decode", async () => {
    h.edits.set("a", CURRENT);
    h.bags.set("a", { "own.stage.x": 2 });
    await renderPhotosToBlobs([photo("a")], SETTINGS);

    const [renderer] = h.FakeRenderer.instances;
    expect(renderer.opts.skipDormantStages).toBe(true);
    expect(renderer.opts.wakeTogether).toBeFalsy();
    expect(renderer.bagAtSubmit).toMatchObject({ "own.stage.x": 2 });
  });

  it("doesn't wait on the stage draws that finished on this machine before", async () => {
    const film: ProcessingStageContribution = { id: "ext.film", name: "Film", phase: "effects", glsl: "c = c;", uniforms: [] };
    h.stages[film.id] = film;
    const key = stageKey(film);
    noteDrawEnded([key], "a11d3", true);
    h.edits.set("a", CURRENT);
    await renderPhotosToBlobs([photo("a")], SETTINGS);
    expect(h.FakeRenderer.instances[0].opts.confirmedDraws).toEqual([`${key}|a11d3`]);
  });

  it("fails a rendered batch up front, drawing nothing, when the stock program can't build", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    h.edits.set("a", CURRENT);
    h.edits.set("b", CURRENT);
    driverFails(new Error("Shader compile failed: boom"));
    const progress = vi.fn();
    const out = await renderPhotosToBlobs([photo("a"), photo("b")], SETTINGS, progress);

    expect(out.map((r) => r.blob)).toEqual([null, null]);
    expect(builds()).toEqual([
      `prepare:${CURRENT_PROCESS_VERSION}`,
      `stock:${CURRENT_PROCESS_VERSION}`,
    ]);
    expect(h.events).not.toContain("decode:b");
    expect(h.events).not.toContain("setImage");
    expect(progress).not.toHaveBeenCalled();
    expect(h.FakeRenderer.instances[0].disposed).toBe(true);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(logged.mock.calls[0].join(" ")).toContain("Shader compile failed: boom");
  });

  it("fails an exported batch up front, drawing nothing, when the stock program can't", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.edits.set("a", CURRENT);
    h.edits.set("b", CURRENT);
    driverFails(new Error("Shader compile failed: boom"));
    const progress = vi.fn();
    const result = await exportPhotos([photo("a"), photo("b")], SETTINGS, progress);

    expect(result).toEqual({
      exported: 0,
      failed: ["a.RAF", "b.RAF"],
      failures: [
        { filename: "a.RAF", reason: "Shader compile failed: boom" },
        { filename: "b.RAF", reason: "Shader compile failed: boom" },
      ],
      degradedTo8Bit: 0,
      reducedPrecision: 0,
    });
    expect(builds()).toEqual([
      `prepare:${CURRENT_PROCESS_VERSION}`,
      `stock:${CURRENT_PROCESS_VERSION}`,
    ]);
    expect(h.events).not.toContain("decode:b");
    expect(h.events).not.toContain("setImage");
    expect(progress).not.toHaveBeenCalled();
    expect(h.FakeRenderer.instances[0].disposed).toBe(true);
  });

  // The same words Develop and the main window's notice use, so the user hears one
  // explanation of why nothing renders.
  it("fails an exported batch with the engine explanation when WebGL2 can't start", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    useGraphics.setState({ webgl2: "unknown", reason: null });
    vi.stubGlobal("document", {
      createElement: () => {
        let onError: ((e: { statusMessage: string }) => void) | null = null;
        return {
          addEventListener: (_type: string, cb: (e: { statusMessage: string }) => void) => {
            onError = cb;
          },
          getContext: () => {
            onError?.({ statusMessage: "Could not create a WebGL2 context" });
            return null;
          },
        };
      },
    });
    h.FakeRenderer.createError = new Error("WebGL2 not supported");
    const result = await exportPhotos([photo("a"), photo("b")], SETTINGS);

    const reason = tEnglish("graphics.unavailable");
    expect(result.failures).toEqual([
      { filename: "a.RAF", reason },
      { filename: "b.RAF", reason },
    ]);
    expect(h.events).toEqual([]);
  });

  // Stages or a transform that can't be built are no reason to refuse the batch: the
  // stock program builds, the reason is logged once, and each photo fails (or not,
  // if its edit doesn't use them) at its own frame, as it always did.
  it("goes on photo by photo, logging once, when only the stages can't build", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    h.edits.set("a", CURRENT);
    h.edits.set("b", CURRENT);
    h.FakeRenderer.prepareError = new Error("Shader compile failed: stages");
    const progress = vi.fn();
    await renderPhotosToBlobs([photo("a"), photo("b")], SETTINGS, progress);

    expect(builds()).toEqual([
      `prepare:${CURRENT_PROCESS_VERSION}`,
      `stock:${CURRENT_PROCESS_VERSION}`,
    ]);
    expect(h.events.filter((e) => e.startsWith("decode:"))).toEqual(["decode:a", "decode:b"]);
    expect(progress).toHaveBeenCalledTimes(2);
    expect(h.FakeRenderer.instances[0].disposed).toBe(true);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(logged.mock.calls[0].join(" ")).toContain("Shader compile failed: stages");
  });

  it("is not built for an empty batch", async () => {
    expect(await renderPhotosToBlobs([], SETTINGS)).toEqual([]);
    expect(h.FakeRenderer.instances[0].prepared).toEqual([]);
    expect(h.FakeRenderer.instances[0].disposed).toBe(true);
  });

  // An unreadable edit fails its own photo when that photo is rendered; it is not
  // a reason to stop the rest of the batch.
  it("is skipped, and the batch goes on, when the first photo's edit is unreadable", async () => {
    h.edits.set("b", CURRENT);
    const progress = vi.fn();
    const out = await renderPhotosToBlobs([photo("a"), photo("b")], SETTINGS, progress);

    expect(h.FakeRenderer.instances[0].prepared).toEqual([]);
    expect(out.map((r) => r.blob)).toEqual([null, null]);
    expect(progress).toHaveBeenCalledTimes(2);
    expect(h.events).toEqual(["decode:b"]);
  });
});

describe("a photo whose original can't be read", () => {
  // Its stored preview already shows its edit: rendered again, the edit would apply twice.
  function editedPreviewOnly(id: string): ReturnType<typeof vi.fn> {
    const close = vi.fn();
    const bitmap = { width: 768, height: 512, close } as unknown as ImageBitmap;
    h.decoded.set(id, {
      kind: "bitmap",
      bitmap,
      fallback: { from: "stored-edited", offline: true, unsupported: false, timedOut: false },
    });
    return close;
  }

  it("fails its export, saying the original isn't available, with nothing rendered", async () => {
    h.edits.set("a", CURRENT);
    const close = editedPreviewOnly("a");

    const result = await exportPhotos([photo("a")], SETTINGS);

    expect(result).toMatchObject({
      exported: 0,
      failed: ["a.RAF"],
      failures: [{ filename: "a.RAF", reason: "The original isn't available." }],
    });
    expect(h.events).not.toContain("setImage");
    expect(close).toHaveBeenCalled();
  });

  it("fails an unedited photo's too, never writing its small stored preview", async () => {
    h.edits.set("a", CURRENT);
    const close = vi.fn();
    h.decoded.set("a", {
      kind: "bitmap",
      bitmap: { width: 768, height: 512, close } as unknown as ImageBitmap,
      fallback: { from: "stored", offline: true, unsupported: false, timedOut: false },
    });

    const result = await exportPhotos([photo("a")], SETTINGS);

    expect(result).toMatchObject({ exported: 0, failures: [{ filename: "a.RAF", reason: "The original isn't available." }] });
    expect(close).toHaveBeenCalled();
  });

  it("renders nothing for it in a batch rendered to blobs", async () => {
    h.edits.set("a", CURRENT);
    editedPreviewOnly("a");

    const out = await renderPhotosToBlobs([photo("a")], SETTINGS);

    expect(out.map((r) => r.blob)).toEqual([null]);
    expect(h.events).not.toContain("setImage");
  });
});

// What a headless render takes beyond the export settings, and what a batch
// leaves behind: a stage-param patch merged over each photo's own, no export
// processors for a render of the same photo that one of its processors started
// (they would run again, the caller included, without end) while other batches
// still run theirs, and no WebGL context once it ends.
describe("a rendered batch", () => {
  const lose = vi.fn();
  const written: string[] = [];
  const canvas = {
    width: 600,
    height: 400,
    toBlob: (done: BlobCallback) => done(new Blob(["jpeg"], { type: "image/jpeg" })),
    getContext: () => ({
      getExtension: (name: string) => (name === "WEBGL_lose_context" ? { loseContext: lose } : null),
    }),
  };
  const folder = {
    getFileHandle: emptyFolder(async (name: string, opts?: { create?: boolean }) => {
      if (opts?.create) written.push(name);
      return { createWritable: async () => ({ write: async () => undefined, close: async () => undefined }) };
    }),
  } as unknown as FileSystemDirectoryHandle;
  const FOLDER: ExportSettings = { ...SETTINGS, delivery: "folder" };

  beforeEach(() => {
    lose.mockClear();
    written.length = 0;
    vi.stubGlobal("document", { createElement: () => canvas });
    h.edits.set("a", CURRENT);
    h.decoded.set("a", {
      kind: "bitmap",
      bitmap: { width: 600, height: 400, close: () => void h.closed.push("a") } as unknown as ImageBitmap,
    });
    h.bags.set("a", { "own.stage.x": 1, "own.stage.mode": 0 });
  });

  /** A photo marked missing whose stored source would still decode, were it asked. */
  function missingPhoto(): CatalogPhoto {
    h.edits.set("gone", CURRENT);
    h.decoded.set("gone", {
      kind: "bitmap",
      bitmap: { width: 600, height: 400, close: () => undefined } as unknown as ImageBitmap,
    });
    return { ...photo("gone"), missing: true };
  }

  it("skips a photo whose original is missing, decoding nothing for it, and counts it", async () => {
    const gone = missingPhoto();
    const progress = vi.fn();
    const result = await exportPhotos([gone, photo("a")], FOLDER, progress, folder);
    expect(result).toMatchObject({ exported: 1, failed: [], missing: ["gone.RAF"] });
    expect(written).toEqual(["a.jpg"]);
    expect(h.events).not.toContain("decode:gone");
    expect(progress).toHaveBeenLastCalledWith(expect.objectContaining({ done: 1, total: 1 }));
  });

  it("makes no renderer when every photo's original is missing", async () => {
    const result = await exportPhotos([missingPhoto()], FOLDER, undefined, folder);
    expect(result).toMatchObject({ exported: 0, failed: [], missing: ["gone.RAF"] });
    expect(h.FakeRenderer.instances).toEqual([]);
  });

  it("renders nothing for a missing photo asked of renderPhotos", async () => {
    const out = await renderPhotosToBlobs([missingPhoto(), photo("a")], SETTINGS);
    expect(out.map((r) => [r.photo.id, r.blob !== null])).toEqual([
      ["gone", false],
      ["a", true],
    ]);
    expect(h.events).not.toContain("decode:gone");
  });

  it("names the stages each rendered photo was drawn without", async () => {
    h.FakeRenderer.drawnWithout = (image) => (image >= 2 ? ["ext.film"] : []);
    const out = await renderPhotosToBlobs([photo("a"), photo("a")], SETTINGS);
    expect(out.map((r) => r.blob !== null)).toEqual([true, true]);
    expect(out[0]).not.toHaveProperty("stagesDrawnWithout");
    expect(out[1].stagesDrawnWithout).toEqual(["ext.film"]);
  });

  it("merges a stage-param patch over each photo's own", async () => {
    const [out] = await renderPhotosToBlobs([photo("a")], SETTINGS, undefined, { paramBag: { "own.stage.mode": 1 } });
    expect(out.blob).not.toBeNull();
    expect(h.FakeRenderer.instances[0].contributed).toEqual([
      // Ahead of the program build, then the photo's frame.
      { "own.stage.x": 1, "own.stage.mode": 1, ...denoiseBag(CURRENT) },
      { "own.stage.x": 1, "own.stage.mode": 1, ...denoiseBag(CURRENT) },
    ]);
  });

  it("waits for the stage texture variants a photo's bag names, draws with them, then lets go", async () => {
    h.bags.set("a", { "own.stage.tex": "v1" });
    const events: string[] = [];
    h.needVariants = (bag) =>
      bag["own.stage.tex"] === "v1"
        ? new Promise((done) =>
            setTimeout(() => {
              h.stageTextures["own.stage.tex#v1"] = { width: 1 };
              done({
                failure: null,
                release: () => events.push(`released after ${h.FakeRenderer.instances[0].drawnTextures.length} draws`),
              });
            }),
          )
        : null;
    const result = await exportPhotos([photo("a")], FOLDER, undefined, folder);
    expect(result.failed).toEqual([]);
    const [renderer] = h.FakeRenderer.instances;
    expect(renderer.drawnTextures).toEqual([["own.stage.tex#v1"]]);
    expect(events).toEqual(["released after 1 draws"]);
  });

  // Composite #348: the live view's copy of another photo is screen-sized; an
  // export draws the full-size copy its provider makes exports.
  it("waits for and draws an export's own copy of a variant whose provider makes exports one", async () => {
    h.bags.set("a", { "own.stage.tex": "v1" });
    h.exportVariants = (bag): Record<string, string> => (bag["own.stage.tex"] === "v1" ? { "own.stage.tex": "v1--export" } : {});
    const asked: unknown[] = [];
    h.needVariants = (bag) => {
      asked.push(bag["own.stage.tex"]);
      h.stageTextures["own.stage.tex#v1--export"] = { width: 1 };
      return Promise.resolve({ failure: null, release: () => undefined });
    };
    await exportPhotos([photo("a")], FOLDER, undefined, folder);
    expect(asked).toEqual(["v1--export"]);
    expect(h.FakeRenderer.instances[0].drawnTextures).toEqual([["own.stage.tex#v1--export"]]);
  });

  // SafeLight #278: a texture of one photo's own (a fitted lookup, a warp
  // field) is drawn from that photo's variant, never the open photo's.
  it("waits for and draws the photo's own variant of a per-photo texture", async () => {
    h.stages["own.stage"] = {
      id: "own.stage",
      name: "Own",
      phase: "effects",
      glsl: "",
      uniforms: [],
      textures: [{ key: "tex", kind: "lut", perPhoto: true }],
    };
    h.bags.set("a", {});
    const asked: unknown[] = [];
    h.needVariants = (bag) => {
      asked.push(bag["own.stage.tex"]);
      h.stageTextures["own.stage.tex#a"] = { width: 1 };
      return Promise.resolve({ failure: null, release: () => undefined });
    };
    await exportPhotos([photo("a")], FOLDER, undefined, folder);
    expect(asked).toEqual(["a"]);
    expect(h.FakeRenderer.instances[0].drawnTextures).toEqual([["own.stage.tex#a"]]);
  });

  // The batch renderer is handed the bag by reference once; a variant let go of
  // since is only freed on the GPU when it is handed the bag again.
  it("hands the renderer the stage textures again for each photo that waited on variants", async () => {
    h.edits.set("b", CURRENT);
    h.decoded.set("b", { kind: "bitmap", bitmap: { width: 600, height: 400, close: () => undefined } as unknown as ImageBitmap });
    h.bags.set("a", { "own.stage.tex": "v1" });
    h.bags.set("b", { "own.stage.tex": "v2" });
    h.needVariants = (bag) => {
      const name = String(bag["own.stage.tex"]);
      delete h.stageTextures["own.stage.tex#v1"];
      h.stageTextures[`own.stage.tex#${name}`] = { width: 1 };
      return Promise.resolve({ failure: null, release: () => undefined });
    };
    await exportPhotos([photo("a"), photo("b")], FOLDER, undefined, folder);
    expect(h.FakeRenderer.instances[0].handedTextures.slice(-2)).toEqual([["own.stage.tex#v1"], ["own.stage.tex#v2"]]);
  });

  it("fails a photo whose stage texture variant can't be had, saying why, and draws nothing for it", async () => {
    h.bags.set("a", { "own.stage.tex": "v1" });
    const released = vi.fn();
    h.needVariants = async () => ({ failure: "Calibration couldn't make what this photo needs: the master is gone", release: released });
    const result = await exportPhotos([photo("a")], FOLDER, undefined, folder);
    expect(result.failures).toEqual([{ filename: "a.RAF", reason: "Calibration couldn't make what this photo needs: the master is gone" }]);
    expect(h.FakeRenderer.instances[0].drawnTextures).toEqual([]);
    expect(released).toHaveBeenCalledTimes(1);
  });

  it("renders a photo's own params without a patch", async () => {
    await renderPhotosToBlobs([photo("a")], SETTINGS);
    expect(h.FakeRenderer.instances[0].contributed).toEqual([
      // Ahead of the program build, then the photo's frame.
      { "own.stage.x": 1, "own.stage.mode": 0, ...denoiseBag(CURRENT) },
      { "own.stage.x": 1, "own.stage.mode": 0, ...denoiseBag(CURRENT) },
    ]);
  });

  it("adds the derived uniforms of the photo's transform to the bag it renders with", async () => {
    h.edits.set("a", { ...CURRENT, displayTransform: "t.x" });
    await renderPhotosToBlobs([photo("a")], SETTINGS, undefined, { paramBag: { "own.stage.mode": 1 } });
    expect(h.FakeRenderer.instances[0].contributed).toEqual([
      // Ahead of the program build, then the photo's frame.
      { "own.stage.x": 1, "own.stage.mode": 1, ...denoiseBag(CURRENT), "derived:pipeline:t.x": true },
      { "own.stage.x": 1, "own.stage.mode": 1, ...denoiseBag(CURRENT), "derived:pipeline:t.x": true },
    ]);
  });

  it("reads only the head of each RAW to harvest its metadata", async () => {
    const ids = ["a", "b", "c"];
    for (const id of ids.slice(1)) {
      h.edits.set(id, CURRENT);
      h.decoded.set(id, { kind: "bitmap", bitmap: { width: 600, height: 400, close: () => undefined } as unknown as ImageBitmap });
    }
    const withFile = (id: string): CatalogPhoto => ({
      ...photo(id),
      fileHandle: {
        name: `${id}.RAF`,
        getFile: async () => {
          throw new Error("the whole file was fetched");
        },
      } as unknown as FileSystemFileHandle,
    });
    await renderPhotosToBlobs(ids.map(withFile), { ...SETTINGS, includeMetadata: true });
    expect(h.sliceReads).toEqual(ids.map((id) => ({ name: `${id}.RAF`, start: 0, end: 1 << 20 })));
  });

  // The built-in denoiser takes its entries from the Detail panel's params, not
  // the stored bag, as Develop draws it. Without them it idles, and the core NR
  // block, which steps aside for it, leaves the photo unreduced.
  it("draws the built-in denoiser's entries from the photo's noise reduction", async () => {
    h.edits.set("a", { ...CURRENT, luminanceNR: 40, colorNR: 0 });
    await renderPhotosToBlobs([photo("a")], SETTINGS);
    const [bag] = h.FakeRenderer.instances[0].contributed;
    expect(bag).toMatchObject({ "own.stage.x": 1, "builtin.denoise.lumAmount": 40 });
    expect(bag).not.toHaveProperty("builtin.denoise.colAmount");
  });

  it("draws no denoiser entries for a photo without noise reduction", async () => {
    h.edits.set("a", { ...CURRENT, luminanceNR: 0, colorNR: 0 });
    await renderPhotosToBlobs([photo("a")], SETTINGS);
    // Ahead of the program build, then the photo's frame.
    expect(h.FakeRenderer.instances[0].contributed).toEqual([{ "own.stage.x": 1, "own.stage.mode": 0 }, { "own.stage.x": 1, "own.stage.mode": 0 }]);
  });

  it("runs no processors for a render a processor started", async () => {
    let calls = 0;
    h.processors.nest = {
      id: "nest",
      order: 0,
      extensionId: "acme.nest",
      process: async (blob, p) => {
        calls++;
        if (calls > 3) throw new Error("processors recursed");
        await renderPhotosToBlobs([p], SETTINGS, undefined, { paramBag: { "own.stage.mode": 1 }, startedBy: "acme.nest" });
        await exportPhotos([p], SETTINGS, undefined, undefined, { startedBy: "acme.nest" });
        return blob;
      },
    };
    const [out] = await renderPhotosToBlobs([photo("a")], SETTINGS);
    expect(calls).toBe(1);
    expect(out.blob).not.toBeNull();
  });

  it("runs the registered processors by default and none with processors: false", async () => {
    let calls = 0;
    h.processors.mark = {
      id: "mark",
      order: 0,
      process: async (blob) => {
        calls++;
        return blob;
      },
    };
    await renderPhotosToBlobs([photo("a")], SETTINGS);
    expect(calls).toBe(1);

    const [out] = await renderPhotosToBlobs([photo("a")], SETTINGS, undefined, { processors: false });
    expect(out.blob).not.toBeNull();
    expect(calls).toBe(1);

    await renderPhotosToBlobs([photo("a")], SETTINGS, undefined, { processors: true });
    expect(calls).toBe(2);
  });

  it("runs the pixel hooks by default and none with processors: false on a 16-bit render", async () => {
    let calls = 0;
    h.processors.mark = {
      id: "mark",
      order: 0,
      processPixels: async () => {
        calls++;
        return undefined;
      },
      process: async (blob) => {
        calls++;
        return blob;
      },
    };
    const settings: ExportSettings = { ...SETTINGS, format: "image/tiff", tiffBitDepth: 16 };
    await renderPhotosToBlobs([photo("a")], settings);
    expect(calls).toBe(2);

    await renderPhotosToBlobs([photo("a")], settings, undefined, { processors: false });
    expect(calls).toBe(2);
  });

  // A gallery publish beside a user export: one batch waits inside a processor
  // while another renders other photos, and that one's processors still run.
  it("runs its processors while another batch is inside its own", async () => {
    h.edits.set("b", CURRENT);
    h.decoded.set("b", { kind: "bitmap", bitmap: { width: 600, height: 400, close: () => undefined } as unknown as ImageBitmap });
    let entered!: () => void;
    const aIsInside = new Promise<void>((resolve) => (entered = resolve));
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    h.processors.mark = {
      id: "mark",
      order: 0,
      process: async (_blob, p) => {
        if (p.id === "a") {
          entered();
          await gate;
        }
        return new Blob([`done:${p.id}`]);
      },
    };

    const first = renderPhotosToBlobs([photo("a")], SETTINGS);
    await aIsInside;
    const [second] = await renderPhotosToBlobs([photo("b")], SETTINGS);
    release();
    const [firstOut] = await first;

    expect(await second.blob?.text()).toBe("done:b");
    expect(await firstOut.blob?.text()).toBe("done:a");
  });

  // Two export recipes, or a gallery publish beside an export, of one photo (#503).
  it("runs the processors of a photo another batch's processors are at work on", async () => {
    let entered!: () => void;
    const firstIsInside = new Promise<void>((resolve) => (entered = resolve));
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let calls = 0;
    h.processors.mark = {
      id: "mark",
      order: 0,
      process: async () => {
        const call = ++calls;
        if (call === 1) {
          entered();
          await gate;
        }
        return new Blob([`marked:${call}`]);
      },
    };
    const first = renderPhotosToBlobs([photo("a")], SETTINGS);
    await firstIsInside;
    const [second] = await renderPhotosToBlobs([photo("a")], SETTINGS);
    release();
    const [firstOut] = await first;
    expect(await second.blob?.text()).toBe("marked:2");
    expect(await firstOut.blob?.text()).toBe("marked:1");
  });

  it("runs a processor again for a photo after the processor threw", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let calls = 0;
    h.processors.flaky = {
      id: "flaky",
      order: 0,
      process: async (blob) => {
        calls++;
        if (calls === 1) throw new Error("boom");
        return blob;
      },
    };
    await renderPhotosToBlobs([photo("a")], SETTINGS);
    await renderPhotosToBlobs([photo("a")], SETTINGS);
    expect(calls).toBe(2);
  });

  it("fails a photo a processor throws on, writing no file for it, and goes on with the rest", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.processors.mark = {
      id: "mark",
      order: 0,
      extensionId: "acme.mark",
      process: async (blob, { id }) => {
        if (id === "a") throw new Error("the stamp is gone");
        return blob;
      },
    };
    h.edits.set("b", CURRENT);
    h.decoded.set("b", {
      kind: "bitmap",
      bitmap: { width: 600, height: 400, close: () => undefined } as unknown as ImageBitmap,
    });
    const opened: string[] = [];
    const dir = {
      getFileHandle: emptyFolder(async (name: string) => {
        opened.push(name);
        return { createWritable: async () => ({ write: async () => undefined, close: async () => undefined }) };
      }),
    } as unknown as FileSystemDirectoryHandle;
    const result = await exportPhotos([photo("a"), photo("b")], FOLDER, undefined, dir);
    expect(result).toMatchObject({
      exported: 1,
      failed: ["a.RAF"],
      failures: [{ filename: "a.RAF", reason: "acme.mark failed: the stamp is gone" }],
    });
    expect(opened).toEqual(["b.jpg"]);
  });

  it("says a processor that ran out of memory did", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.processors.big = {
      id: "big",
      order: 0,
      extensionId: "acme.big",
      process: async () => {
        throw new RangeError("Array buffer allocation failed");
      },
    };
    const [out] = await renderPhotosToBlobs([photo("a")], SETTINGS);
    expect(out.failure).toBe("acme.big failed: There isn't enough memory to export it at this size. Close other apps, or export it smaller.");
  });

  it("runs processors for a photo again after they failed to start", async () => {
    h.processors.broken = {
      id: "broken",
      order: 0,
      settings: {} as unknown as unknown[],
      process: async (blob) => blob,
    };
    const [failed] = await renderPhotosToBlobs([photo("a")], SETTINGS);
    expect(failed.blob).toBeNull();

    delete h.processors.broken;
    let calls = 0;
    h.processors.ok = {
      id: "ok",
      order: 0,
      process: async (blob) => {
        calls++;
        return blob;
      },
    };
    await renderPhotosToBlobs([photo("a")], SETTINGS);
    expect(calls).toBe(1);
  });

  it("renders with its own params when a JS caller passes null options", async () => {
    const [out] = await renderPhotosToBlobs(
      [photo("a")],
      SETTINGS,
      undefined,
      null as unknown as RenderPhotosOptions,
    );
    expect(out.blob).not.toBeNull();
    expect(h.FakeRenderer.instances[0].contributed).toEqual([
      // Ahead of the program build, then the photo's frame.
      { "own.stage.x": 1, "own.stage.mode": 0, ...denoiseBag(CURRENT) },
      { "own.stage.x": 1, "own.stage.mode": 0, ...denoiseBag(CURRENT) },
    ]);
  });

  it("frees its WebGL context when it ends", async () => {
    await renderPhotosToBlobs([photo("a")], SETTINGS);
    expect(lose).toHaveBeenCalledTimes(1);
    await exportPhotos([photo("a")], FOLDER, undefined, folder);
    expect(lose).toHaveBeenCalledTimes(2);
  });

  it("frees its WebGL context when no program can be built", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    driverFails(new Error("Shader compile failed: boom"));
    const [out] = await renderPhotosToBlobs([photo("a")], SETTINGS);
    expect(out.blob).toBeNull();
    expect(h.FakeRenderer.instances[0].disposed).toBe(true);
    expect(lose).toHaveBeenCalledTimes(1);
  });

  it("frees its WebGL context when the renderer can't take its stage textures", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.FakeRenderer.texturesError = new Error("texture upload failed");
    const [out] = await renderPhotosToBlobs([photo("a")], SETTINGS);
    expect(out.blob).toBeNull();
    expect(h.FakeRenderer.instances[0].disposed).toBe(true);
    expect(lose).toHaveBeenCalledTimes(1);
  });

  describe("when a photo fails", () => {
    const aborted = vi.fn();
    function folderWriting(write: () => Promise<void>, close: () => Promise<void> = async () => undefined) {
      return {
        getFileHandle: emptyFolder(async () => ({ createWritable: async () => ({ write, close, abort: aborted }) })),
        removeEntry: async () => undefined,
      } as unknown as FileSystemDirectoryHandle;
    }

    beforeEach(() => {
      aborted.mockReset();
      aborted.mockResolvedValue(undefined);
    });

    it("says why a write to the folder failed, and aborts the stream", async () => {
      const full = folderWriting(async () => {
        throw new Error("No space left on device");
      });
      const result = await exportPhotos([photo("a")], FOLDER, undefined, full);
      expect(result.failed).toEqual(["a.RAF"]);
      expect(result.failures).toEqual([{ filename: "a.RAF", reason: "No space left on device" }]);
      expect(aborted).toHaveBeenCalledTimes(1);
    });

    it("aborts the stream when closing it fails", async () => {
      const result = await exportPhotos(
        [photo("a")],
        FOLDER,
        undefined,
        folderWriting(async () => undefined, async () => {
          throw new Error("close failed");
        }),
      );
      expect(result.failures).toEqual([{ filename: "a.RAF", reason: "close failed" }]);
      expect(aborted).toHaveBeenCalledTimes(1);
    });

    describe("leaves no empty file behind", () => {
      const removed: string[] = [];
      function folderHolding(existing: string[], removeEntry: (n: string) => Promise<void>) {
        return {
          getFileHandle: async (name: string, opts?: { create?: boolean }) => {
            if (!existing.includes(name) && !opts?.create) throw new DOMException("none", "NotFoundError");
            return {
              createWritable: async () => ({
                write: async () => {
                  throw new Error("disk full");
                },
                close: async () => undefined,
                abort: aborted,
              }),
            };
          },
          removeEntry,
        } as unknown as FileSystemDirectoryHandle;
      }

      beforeEach(() => {
        removed.length = 0;
      });

      it("removes a file this export created", async () => {
        const dir = folderHolding([], async (n) => void removed.push(n));
        await exportPhotos([photo("a")], FOLDER, undefined, dir);
        expect(removed).toEqual(["a.jpg"]);
      });

      it("removes a file this export created when the stream can't be opened", async () => {
        const dir = {
          getFileHandle: async (_name: string, opts?: { create?: boolean }) => {
            if (!opts?.create) throw new DOMException("none", "NotFoundError");
            return {
              createWritable: async () => {
                throw new Error("quota exceeded");
              },
            };
          },
          removeEntry: async (n: string) => void removed.push(n),
        } as unknown as FileSystemDirectoryHandle;
        const result = await exportPhotos([photo("a")], FOLDER, undefined, dir);
        expect(removed).toEqual(["a.jpg"]);
        expect(result.failures).toEqual([{ filename: "a.RAF", reason: "quota exceeded" }]);
      });

      it("keeps a file that was already there", async () => {
        const dir = folderHolding(["a.jpg"], async (n) => void removed.push(n));
        await exportPhotos([photo("a")], { ...FOLDER, ifExists: "replace" }, undefined, dir);
        expect(removed).toEqual([]);
      });

      it("still reports the write error when the removal throws", async () => {
        const dir = folderHolding([], async () => {
          throw new Error("remove failed");
        });
        const result = await exportPhotos([photo("a")], FOLDER, undefined, dir);
        expect(result.failures).toEqual([{ filename: "a.RAF", reason: "disk full" }]);
      });
    });

    it("still reports the write error when the abort itself throws", async () => {
      aborted.mockRejectedValue(new Error("abort failed"));
      const result = await exportPhotos(
        [photo("a")],
        FOLDER,
        undefined,
        folderWriting(async () => {
          throw new Error("disk full");
        }),
      );
      expect(result.failures).toEqual([{ filename: "a.RAF", reason: "disk full" }]);
    });

    describe("with nothing thrown", () => {
      const reasons = async (settings: ExportSettings) => {
        const [rendered] = await renderPhotosToBlobs([photo("a")], settings);
        expect(rendered.blob).toBeNull();
        const { failures } = await exportPhotos([photo("a")], { ...settings, delivery: "folder" }, undefined, folder);
        return [rendered.failure, ...(failures ?? []).map((f) => f.reason)];
      };

      it("says there isn't enough memory when the browser can't encode the file", async () => {
        vi.stubGlobal("document", { createElement: () => ({ ...canvas, toBlob: (done: BlobCallback) => done(null) }) });
        const memory = "There isn't enough memory to export it at this size. Close other apps, or export it smaller.";
        expect(await reasons(SETTINGS)).toEqual([memory, memory]);
      });

      it("writes no frame the graphics card ran out of memory drawing", async () => {
        h.FakeRenderer.drawsOutOfMemory = true;
        const memory = "There isn't enough memory to export it at this size. Close other apps, or export it smaller.";
        expect(await reasons(SETTINGS)).toEqual([memory, memory]);
      });

      it("writes no 16-bit frame of a context the browser is only about to call lost", async () => {
        h.edits.set("a", normalizeParams({ processVersion: 3 }));
        h.FakeRenderer.loseContextAtImage = 1;
        h.FakeRenderer.tellsLossLate = true;
        expect(await reasons({ ...SETTINGS, format: "image/tiff", tiffBitDepth: 16 })).toEqual([
          "the graphics driver reset",
          "the graphics driver reset",
        ]);
      });

      it("says a WebP can't be that large", async () => {
        vi.stubGlobal("document", { createElement: () => ({ ...canvas, width: 16384, toBlob: (done: BlobCallback) => done(null) }) });
        const size = "A WebP can be at most 16383 pixels on a side. Export it smaller, or in another format.";
        expect(await reasons({ ...SETTINGS, format: "image/webp" })).toEqual([size, size]);
      });

      it("says the original can't be read when nothing decodes it", async () => {
        h.decoded.delete("a");
        const unread = "The original can't be read.";
        expect(await reasons(SETTINGS)).toEqual([unread, unread]);
      });
    });

    it("leaves word of a photo being rendered for an extension, for a window that loads again", async () => {
      const kept = new Map<string, string>();
      vi.stubGlobal("sessionStorage", {
        getItem: (key: string) => kept.get(key) ?? null,
        setItem: (key: string, value: string) => void kept.set(key, value),
        removeItem: (key: string) => void kept.delete(key),
      });
      const during: string[] = [];
      const note = () => void during.push(...kept.values());
      // The renderer's canvas is made ahead of the first decode, which can take the most memory.
      vi.stubGlobal("document", {
        createElement: () => (note(), { ...canvas, toBlob: (done: BlobCallback) => (note(), canvas.toBlob(done)) }),
      });
      const place = JSON.stringify({ filename: "a.RAF", at: 1, total: 1 });
      await renderPhotosToBlobs([photo("a")], SETTINGS);
      expect(during).toEqual([place, place]);
      expect(kept.size).toBe(0);

      await exportPhotos([photo("a")], FOLDER, undefined, folder);
      expect(during).toEqual([place, place, place, place]);
      expect(kept.size).toBe(0);
    });

    it("says why a render threw", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      h.FakeRenderer.texturesError = new Error("texture upload failed");
      const result = await exportPhotos([photo("a")], FOLDER, undefined, folder);
      expect(result.failed).toEqual(["a.RAF"]);
      expect(result.failures).toEqual([{ filename: "a.RAF", reason: "texture upload failed" }]);
    });

    it("words a bridge error for the user", async () => {
      const ipc = new Error(
        "Error invoking remote method 'fs:write': Error: ENOSPC: no space left on device, write",
      );
      const result = await exportPhotos(
        [photo("a")],
        FOLDER,
        undefined,
        folderWriting(async () => {
          throw ipc;
        }),
      );
      expect(result.failures).toEqual([{ filename: "a.RAF", reason: "the disk is full" }]);
    });

    it("strips the bridge's prefix from an error it has no words for", async () => {
      const result = await exportPhotos(
        [photo("a")],
        FOLDER,
        undefined,
        folderWriting(async () => {
          throw new Error("Error invoking remote method 'fs:write': Error: handle went stale");
        }),
      );
      expect(result.failures).toEqual([{ filename: "a.RAF", reason: "handle went stale" }]);
    });
  });

  // Exporting into the folder that holds the originals must never replace one,
  // and Windows and macOS match names regardless of case.
  describe("into a folder that already holds files", () => {
    const key = (name: string) => name.normalize("NFC").toLowerCase();

    /** A browser folder holding `existing`, found regardless of case. Its listing
     *  gives `listed`: by default all of them, fewer for files that came after it,
     *  or an error for a folder that can't be listed. */
    function folderListing(existing: string[], listed: string[] | Error = existing) {
      const dir = {
        getFileHandle: async (name: string, opts?: { create?: boolean }) => {
          if (opts?.create) written.push(name);
          else if (!existing.some((e) => key(e) === key(name))) throw new DOMException("none", "NotFoundError");
          return { createWritable: async () => ({ write: async () => undefined, close: async () => undefined }) };
        },
        async *keys() {
          if (listed instanceof Error) throw listed;
          yield* listed;
        },
        isSameEntry: async (other: unknown) => other === dir,
      };
      return dir as unknown as FileSystemDirectoryHandle;
    }

    /** A desktop folder at `path`: its getFileHandle finds every name, so only the
     *  bridge knows what is there. */
    function nativeFolder(path: string, existing: string[]) {
      const spelt = (p: string) => key(p.replace(/[/\\]+/g, "/"));
      h.nativeFs = { exists: async (p) => existing.some((e) => spelt(`${path}/${e}`) === spelt(p)) };
      return {
        path,
        getFileHandle: async (name: string) => ({
          createWritable: async () => {
            written.push(name);
            return { write: async () => undefined, close: async () => undefined };
          },
        }),
        async *keys() {},
      } as unknown as FileSystemDirectoryHandle;
    }

    const REPLACE: ExportSettings = { ...FOLDER, ifExists: "replace" };

    it("writes beside a file of the same name instead of over it", async () => {
      await exportPhotos([photo("a")], FOLDER, undefined, folderListing(["a.jpg", "a.RAF"]));
      expect(written).toEqual(["a (2).jpg"]);
    });

    it("treats a name that differs only in case as taken", async () => {
      await exportPhotos([photo("a")], FOLDER, undefined, folderListing(["A.JPG", "a (2).JPG"]));
      expect(written).toEqual(["a (3).jpg"]);
    });

    it("treats a name in the other Unicode form as taken", async () => {
      const cafe = { ...photo("a"), filename: "Caf\u00e9.RAF" };
      await exportPhotos([cafe], FOLDER, undefined, folderListing(["Cafe\u0301.jpg"]));
      expect(written).toEqual(["Caf\u00e9 (2).jpg"]);
    });

    it("keeps the plain name when the folder doesn't hold it", async () => {
      await exportPhotos([photo("a")], FOLDER, undefined, folderListing(["a.RAF", "b.jpg"]));
      expect(written).toEqual(["a.jpg"]);
    });

    it("checks each name again as it writes, for a file that came after the listing", async () => {
      await exportPhotos([photo("a")], FOLDER, undefined, folderListing(["a.jpg"], []));
      expect(written).toEqual(["a (2).jpg"]);
    });

    it("exports into a folder it can't list, checking each name as it writes", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const unlisted = new Error("Error invoking remote method 'fs:list': Error: EACCES: permission denied, scandir");
      const result = await exportPhotos([photo("a")], FOLDER, undefined, folderListing(["a.jpg"], unlisted));
      expect(result.exported).toBe(1);
      expect(written).toEqual(["a (2).jpg"]);
    });

    it("asks the desktop bridge whether a name is taken", async () => {
      await exportPhotos([photo("a")], FOLDER, undefined, nativeFolder("D:\\Shoot", ["A.JPG"]));
      expect(written).toEqual(["a (2).jpg"]);
    });

    describe("set to replace", () => {
      it("writes over a file of the same name", async () => {
        await exportPhotos([photo("a")], REPLACE, undefined, folderListing(["a.jpg"]));
        expect(written).toEqual(["a.jpg"]);
      });

      it("takes the Preference when the settings don't say", async () => {
        h.settings = { exportIfExists: "replace" };
        await exportPhotos([photo("a")], FOLDER, undefined, folderListing(["a.jpg"]));
        expect(written).toEqual(["a.jpg"]);
      });

      it("still numbers two photos of one name in the batch", async () => {
        h.edits.set("b", CURRENT);
        h.decoded.set("b", h.decoded.get("a")!);
        await exportPhotos([photo("a"), { ...photo("b"), filename: "a.NEF" }], REPLACE, undefined, folderListing([]));
        expect(written).toEqual(["a.jpg", "a (2).jpg"]);
      });

      it("never writes over the original of a photo in the catalogue", async () => {
        const dir = folderListing(["A.JPG"]);
        h.catalog = [{ ...photo("x"), filename: "A.JPG", directoryHandle: dir }];
        await exportPhotos([photo("a")], REPLACE, undefined, dir);
        expect(written).toEqual(["a (2).jpg"]);
      });

      it("writes over a file named like a photo in another folder", async () => {
        h.catalog = [{ ...photo("x"), filename: "a.jpg", directoryHandle: folderListing([]) }];
        await exportPhotos([photo("a")], REPLACE, undefined, folderListing(["a.jpg"]));
        expect(written).toEqual(["a.jpg"]);
      });

      it("never writes over an original on the desktop, however its path is spelt", async () => {
        h.catalog = [{ ...photo("x"), filename: "a.jpg", fileHandle: { path: "d:/shoot/a.jpg" } as unknown as FileSystemFileHandle }];
        await exportPhotos([photo("a")], REPLACE, undefined, nativeFolder("D:\\Shoot\\", ["a.jpg"]));
        expect(written).toEqual(["a (2).jpg"]);
      });
    });
  });

  describe("a batch of several photos", () => {
    const batch = () => ["a", "b", "c", "d"].map(photo);

    /** A folder whose writes numbered `nths` (from 1) throw `failure`, the others succeed. */
    function folderFailingAt(nths: number | number[], failure: Error) {
      const failing = new Set([nths].flat());
      let writes = 0;
      return {
        getFileHandle: emptyFolder(async () => ({
          createWritable: async () => ({
            write: async () => {
              if (failing.has(++writes)) throw failure;
            },
            close: async () => undefined,
            abort: async () => undefined,
          }),
        })),
        removeEntry: async () => undefined,
      } as unknown as FileSystemDirectoryHandle;
    }

    function registerFilmLook() {
      h.stages["ext.film"] = { id: "ext.film", name: "Film", phase: "effects", glsl: "c = c;", uniforms: [], extensionId: "acme.film" };
      setExtensionName("acme.film", "Film Look");
    }

    beforeEach(() => {
      for (const id of ["b", "c", "d"]) {
        h.edits.set(id, CURRENT);
        h.decoded.set(id, {
          kind: "bitmap",
          bitmap: { width: 600, height: 400, close: () => void h.closed.push(id) } as unknown as ImageBitmap,
        });
        h.bags.set(id, { "own.stage.x": 1, "own.stage.mode": 0 });
      }
    });

    it("counts the photos drawn without a stage their edits call for, and names its extension", async () => {
      registerFilmLook();
      h.FakeRenderer.drawnWithout = (image) => (image >= 2 ? ["ext.film"] : []);
      const result = await exportPhotos(batch(), FOLDER, undefined, folder);
      expect(result.exported).toBe(4);
      expect(result.withoutStages).toBe(3);
      expect(result.withoutEffects).toEqual(["Film Look"]);
    });

    // An export builds every installed stage; one that fails on this graphics
    // card is missed only by the photos whose edits use it.
    it("counts none when a stage fails to build but no photo calls for it", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      h.FakeRenderer.quarantineAtImage = 2;
      const result = await exportPhotos(batch(), FOLDER, undefined, folder);
      expect(result.withoutStages).toBeUndefined();
      expect(result.withoutEffects).toBeUndefined();
    });

    it("records a stage that fails to build, for the Extensions window and an issue report", async () => {
      h.FakeRenderer.quarantineAtImage = 2;
      await exportPhotos(batch(), FOLDER, undefined, folder);
      expect(useStageFailures.getState()["ext.film"]).toEqual({ stageId: "ext.film", signature: "abc", log: "syntax error" });
    });

    it("names a mask copy's extension once, by its stage", async () => {
      registerFilmLook();
      h.FakeRenderer.drawnWithout = () => ["ext.film", "ext.film@0"];
      const result = await exportPhotos(batch(), FOLDER, undefined, folder);
      expect(result.withoutStages).toBe(4);
      expect(result.withoutEffects).toEqual(["Film Look"]);
    });

    it("names Safelight's own noise reduction as the Develop controls do", async () => {
      h.stages["builtin.denoise"] = { id: "builtin.denoise", name: "Noise Reduction", phase: "noise-reduction", glsl: "c = c;", uniforms: [], extensionId: "core" };
      setExtensionName("core", "Safelight Core");
      h.FakeRenderer.drawnWithout = () => ["builtin.denoise"];
      const result = await exportPhotos(batch(), FOLDER, undefined, folder);
      expect(result.withoutEffects).toEqual(["Noise Reduction"]);
    });

    // A stage given no target or layer at a large export's size is the size's
    // doing; one that failed to build is the graphics card's.
    it("says which effects were missed for the export's size", async () => {
      registerFilmLook();
      h.stages["ext.glow"] = { id: "ext.glow", name: "Glow", phase: "effects", glsl: "c = c;", uniforms: [], extensionId: "acme.glow" };
      setExtensionName("acme.glow", "Glow");
      h.FakeRenderer.drawnWithout = (image) => (image === 1 ? ["ext.film", "ext.glow"] : ["ext.glow"]);
      h.FakeRenderer.overflowed = () => ["ext.glow"];
      h.FakeRenderer.overflowedForSize = () => ["ext.glow"];
      const result = await exportPhotos(batch(), FOLDER, undefined, folder);
      expect(result.withoutEffects).toEqual(["Film Look", "Glow"]);
      expect(result.withoutEffectsAtSize).toEqual(["Glow"]);
      expect(result.withoutEffectsTooMany).toBeUndefined();
    });

    // No texture unit left, or no room for a copy per mask, is the number of
    // effects' doing, whatever the size.
    it("says which effects were missed for too many at once, not for the size", async () => {
      registerFilmLook();
      h.stages["ext.glow"] = { id: "ext.glow", name: "Glow", phase: "effects", glsl: "c = c;", uniforms: [], extensionId: "acme.glow" };
      setExtensionName("acme.glow", "Glow");
      h.FakeRenderer.drawnWithout = () => ["ext.film", "ext.glow"];
      h.FakeRenderer.overflowed = () => ["ext.film", "ext.glow"];
      h.FakeRenderer.overflowedForSize = () => ["ext.film"];
      const result = await exportPhotos(batch(), FOLDER, undefined, folder);
      expect(result.withoutEffectsAtSize).toEqual(["Film Look"]);
      expect(result.withoutEffectsTooMany).toEqual(["Glow"]);
    });

    it("names the photos exported without an extension's mask, and the extension", async () => {
      registerFilmLook();
      h.bags.set("b", { "safelight.masks.coverage.uMaskRasters": "raster-b" });
      h.bags.set("c", { "safelight.masks.coverage.uMaskRasters": "raster-c" });
      h.masksLeftOut = (name) => (name === "raster-b" ? ["acme.film"] : []);
      const result = await exportPhotos(batch(), FOLDER, undefined, folder);
      expect(result.exported).toBe(4);
      expect(result.masksLeftOut).toEqual([{ filename: "b.RAF", effects: ["Film Look"] }]);
      h.masksLeftOut = () => [];
      expect((await exportPhotos(batch(), FOLDER, undefined, folder)).masksLeftOut).toBeUndefined();
    });

    it("counts none when every stage builds", async () => {
      const result = await exportPhotos(batch(), FOLDER, undefined, folder);
      expect(result.withoutStages).toBeUndefined();
    });

    // The export's own canvas never gets its context back: every later frame
    // would come out blank.
    describe("when the graphics driver stops while photo 2 of 3 is drawn", () => {
      const three = () => batch().slice(0, 3);
      const LOST = "the graphics driver reset";

      beforeEach(() => {
        h.FakeRenderer.loseContextAtImage = 2;
      });

      it("fails that photo, writes nothing for it and stops the batch", async () => {
        const result = await exportPhotos(three(), FOLDER, undefined, folder);
        expect(result.exported).toBe(1);
        expect(result.failures).toEqual([{ filename: "b.RAF", reason: LOST }]);
        expect(result.stopped).toBe(LOST);
        expect(written).toEqual(["a.jpg"]);
        expect(h.events.filter((e) => e === "setImage")).toHaveLength(2);
        expect(exportStatus(result)).toBe(`Stopped: ${LOST}, after exporting 1 photo.`);
      });

      it("leaves a file it would have replaced as it was", async () => {
        const created: string[] = [];
        const holding = {
          getFileHandle: async (name: string, opts?: { create?: boolean }) => {
            if (opts?.create) created.push(name);
            else if (name !== "b.jpg") throw new DOMException("none", "NotFoundError");
            return { createWritable: async () => ({ write: async () => undefined, close: async () => undefined }) };
          },
        } as unknown as FileSystemDirectoryHandle;
        const result = await exportPhotos(three(), { ...FOLDER, ifExists: "replace" }, undefined, holding);
        expect(result.stopped).toBe(LOST);
        expect(created).toEqual(["a.jpg"]);
      });

      it("renders no more photos of a headless render", async () => {
        const out = await renderPhotosToBlobs(three(), SETTINGS);
        expect(out.map((r) => r.blob === null)).toEqual([false, true, true]);
        expect(h.events.filter((e) => e === "setImage")).toHaveLength(2);
      });

      // So the stage whose draw or build was in hand is left out of the next attempt.
      it("pins the lost context on the stages in hand, once", async () => {
        await exportPhotos(three(), FOLDER, undefined, folder);
        expect(blameLostContext).toHaveBeenCalledTimes(1);
        blameLostContext.mockClear();
        await renderPhotosToBlobs(three(), SETTINGS);
        expect(blameLostContext).toHaveBeenCalledTimes(1);
      });
    });

    describe("stops on a failure that every later write would meet", () => {
      it.each([
        ["ENOSPC: no space left on device", "the disk is full"],
        ["EROFS: read-only file system", "the folder is read-only"],
      ])("%s", async (message, reason) => {
        const dir = folderFailingAt(3, new Error(`Error invoking remote method 'fs:write': Error: ${message}`));
        const progress = vi.fn();
        const result = await exportPhotos(batch(), FOLDER, progress, dir);

        expect(result.exported).toBe(2);
        expect(result.failed).toEqual(["c.RAF"]);
        expect(result.failures).toEqual([{ filename: "c.RAF", reason }]);
        expect(result.stopped).toBe(reason);
        expect(result.cancelled).toBeUndefined();
        expect(progress).toHaveBeenCalledTimes(3);
        expect(h.FakeRenderer.instances[0].disposed).toBe(true);
        // d was read ahead of c's write; the stop drops it undrawn.
        expect(h.events.filter((e) => e.startsWith("decode:"))).toEqual(["decode:a", "decode:b", "decode:c", "decode:d"]);
        expect(h.events.filter((e) => e === "setImage")).toHaveLength(3);
        await vi.waitFor(() => expect(h.closed).toEqual(["a", "b", "c", "d"]));
      });

      it("a full disk found by the browser's file API", async () => {
        const dir = folderFailingAt(1, new DOMException("full", "QuotaExceededError"));
        const result = await exportPhotos(batch(), FOLDER, undefined, dir);
        expect(result.stopped).toBe("the disk is full");
        expect(result.exported).toBe(0);
        expect(h.events.filter((e) => e.startsWith("decode:"))).toEqual(["decode:a", "decode:b"]);
        await vi.waitFor(() => expect(h.closed).toEqual(["a", "b"]));
      });
    });

    describe("on a refusal one locked file also gives", () => {
      const refusal = (code: string) =>
        new Error(`Error invoking remote method 'fs:write': Error: ${code}: operation not permitted`);

      it.each(["EPERM", "EACCES"])("goes on past a single %s", async (code) => {
        const result = await exportPhotos(batch(), FOLDER, undefined, folderFailingAt(2, refusal(code)));
        expect(result.exported).toBe(3);
        expect(result.failed).toEqual(["b.RAF"]);
        expect(result.stopped).toBeUndefined();
      });

      it("stops at the second in a row with the same reason", async () => {
        const dir = folderFailingAt([2, 3], refusal("EPERM"));
        const result = await exportPhotos(batch(), FOLDER, undefined, dir);
        expect(result.exported).toBe(1);
        expect(result.failed).toEqual(["b.RAF", "c.RAF"]);
        expect(result.stopped).toBe("the file is locked or not writable");
        expect(h.events.filter((e) => e === "setImage")).toHaveLength(3);
        await vi.waitFor(() => expect(h.closed).toEqual(["a", "b", "c", "d"]));
      });

      it("stops at the second missing folder in a row, as a drive that was pulled out, rendering no more", async () => {
        const gone = new Error(
          "Error invoking remote method 'fs:write': Error: ENOENT: no such file or directory, mkdir 'E:\\out'",
        );
        const dir = folderFailingAt([2, 3], gone);
        const result = await exportPhotos(batch(), FOLDER, undefined, dir);

        expect(result.exported).toBe(1);
        expect(result.failed).toEqual(["b.RAF", "c.RAF"]);
        expect(result.stopped).toBe("the folder is gone, or its drive or network share is disconnected");
        expect(h.events.filter((e) => e === "setImage")).toHaveLength(3);
        await vi.waitFor(() => expect(h.closed).toEqual(["a", "b", "c", "d"]));
      });

      it.each(["ENODEV", "EIO", "ENOTCONN"])("stops at the first %s", async (code) => {
        const dir = folderFailingAt(2, new Error(`Error invoking remote method 'fs:write': Error: ${code}: gone`));
        const result = await exportPhotos(batch(), FOLDER, undefined, dir);

        expect(result.exported).toBe(1);
        expect(result.stopped).toBe("the drive or network share is disconnected");
        expect(h.events.filter((e) => e === "setImage")).toHaveLength(2);
        await vi.waitFor(() => expect(h.closed).toEqual(["a", "b", "c"]));
      });

      it("counts a success in between as a fresh start", async () => {
        const dir = folderFailingAt([1, 3], refusal("EACCES"));
        const result = await exportPhotos(batch(), FOLDER, undefined, dir);
        expect(result.exported).toBe(2);
        expect(result.failed).toEqual(["a.RAF", "c.RAF"]);
        expect(result.stopped).toBeUndefined();
      });

      it("does not pair it with a failure for another reason", async () => {
        let writes = 0;
        const dir = {
          getFileHandle: emptyFolder(async () => ({
            createWritable: async () => ({
              write: async () => {
                if (++writes === 1) throw refusal("EPERM");
                if (writes === 2) throw new Error("close failed");
              },
              close: async () => undefined,
              abort: async () => undefined,
            }),
          })),
          removeEntry: async () => undefined,
        } as unknown as FileSystemDirectoryHandle;
        const result = await exportPhotos(batch(), FOLDER, undefined, dir);
        expect(result.exported).toBe(2);
        expect(result.stopped).toBeUndefined();
      });
    });

    it("goes on past a failure that belongs to one file", async () => {
      const dir = folderFailingAt(2, new Error("Error invoking remote method 'fs:write': Error: EBUSY: busy"));
      const result = await exportPhotos(batch(), FOLDER, undefined, dir);
      expect(result.exported).toBe(3);
      expect(result.failed).toEqual(["b.RAF"]);
      expect(result.stopped).toBeUndefined();
    });

    describe("with a signal", () => {
      it("exports nothing when it is aborted before the first photo", async () => {
        const controller = new AbortController();
        controller.abort();
        const result = await exportPhotos(batch(), FOLDER, undefined, folder, { signal: controller.signal });

        expect(result.exported).toBe(0);
        expect(result.failed).toEqual([]);
        expect(result.cancelled).toBe(true);
        expect(h.events.filter((e) => e.startsWith("decode:"))).toEqual([]);
        expect(written).toEqual([]);
        expect(h.FakeRenderer.instances[0].disposed).toBe(true);
      });

      it("stops before the next photo and reports what it exported", async () => {
        const controller = new AbortController();
        const progress = vi.fn(({ done }: { done: number }) => {
          if (done === 2) controller.abort();
        });
        const result = await exportPhotos(batch(), FOLDER, progress, folder, { signal: controller.signal });

        expect(result.exported).toBe(2);
        expect(result.cancelled).toBe(true);
        expect(result.stopped).toBeUndefined();
        expect(written).toEqual(["a.jpg", "b.jpg"]);
        expect(h.events.filter((e) => e === "setImage")).toHaveLength(2);
        expect(h.events).not.toContain("decode:d");
        // c was read ahead of b's write; the abort drops it undrawn.
        await vi.waitFor(() => expect(h.closed).toEqual(["a", "b", "c"]));
        expect(h.FakeRenderer.instances[0].disposed).toBe(true);
      });

      it("runs the whole batch when it never fires", async () => {
        const result = await exportPhotos(batch(), FOLDER, undefined, folder, {
          signal: new AbortController().signal,
        });
        expect(result.exported).toBe(4);
        expect(result.cancelled).toBeUndefined();
      });

      it("stops a headless render, returning the photos it reached", async () => {
        const controller = new AbortController();
        const progress = vi.fn(({ done }: { done: number }) => {
          if (done === 1) controller.abort();
        });
        const out = await renderPhotosToBlobs(batch(), SETTINGS, progress, { signal: controller.signal });

        expect(out.map((r) => r.photo.id)).toEqual(["a"]);
        expect(h.events).not.toContain("decode:c");
        await vi.waitFor(() => expect(h.closed).toEqual(["a", "b"]));
        expect(h.FakeRenderer.instances[0].disposed).toBe(true);
      });
    });

    describe("decoding ahead", () => {
      const decodes = () => h.events.filter((e) => e.startsWith("decode:"));
      /** A folder whose write of a file takes `ms`, logging each into the events. */
      const slowFolder = (ms: number) =>
        ({
          getFileHandle: emptyFolder(async (name: string) => ({
            createWritable: async () => ({
              write: async () => {
                if (ms > 0) await new Promise((resolve) => setTimeout(resolve, ms));
                h.events.push(`write:${name}`);
              },
              close: async () => undefined,
              abort: async () => undefined,
            }),
          })),
        }) as unknown as FileSystemDirectoryHandle;
      const sized = (id: string, edge: number): CatalogPhoto => ({ ...photo(id), width: edge, height: edge });

      /** Photos "p0"…, each with an edit and an image to decode. */
      function many(count: number, edge = 4500): CatalogPhoto[] {
        return Array.from({ length: count }, (_, i) => {
          const id = `p${i}`;
          h.edits.set(id, CURRENT);
          h.decoded.set(id, {
            kind: "bitmap",
            bitmap: { width: 600, height: 400, close: () => void h.closed.push(id) } as unknown as ImageBitmap,
          });
          return sized(id, edge);
        });
      }

      afterEach(() => {
        vi.useRealTimers();
      });

      it("reads the next photo before the one in hand is drawn or written", async () => {
        await exportPhotos(batch(), FOLDER, undefined, slowFolder(0));

        const at = (event: string) => h.events.indexOf(event);
        expect(at("decode:b")).toBeLessThan(at("setImage"));
        expect(at("decode:c")).toBeLessThan(at("write:b.jpg"));
        expect(at("decode:d")).toBeLessThan(at("write:c.jpg"));
        expect(h.events.filter((e) => e.startsWith("write:"))).toEqual([
          "write:a.jpg",
          "write:b.jpg",
          "write:c.jpg",
          "write:d.jpg",
        ]);
        expect(h.closed).toEqual(["a", "b", "c", "d"]);
      });

      it.each([
        ["full-size", 6000, ["decode:p0"]],
        ["mid-size", 4500, ["decode:p0", "decode:p1"]],
        ["small", 1000, ["decode:p0", "decode:p1", "decode:p2"]],
      ])("starts %s sources as far ahead as the byte budget allows", async (_, edge, started) => {
        const photos = many(4, edge);
        h.decodeDelays.set("p0", 50);
        vi.useFakeTimers();
        const done = exportPhotos(photos, FOLDER, undefined, slowFolder(0));
        await vi.advanceTimersByTimeAsync(0);
        expect(decodes()).toEqual(started);
        await vi.advanceTimersByTimeAsync(50);
        await done;
      });

      it("drops a read-ahead that was still decoding when the batch was cancelled", async () => {
        const [a, b] = many(2);
        h.decodeDelays.set("p0", 10);
        h.decodeDelays.set("p1", 100);
        vi.useFakeTimers();
        const controller = new AbortController();
        const done = exportPhotos([a, b], FOLDER, ({ done }) => done === 1 && controller.abort(), slowFolder(0), {
          signal: controller.signal,
        });
        await vi.advanceTimersByTimeAsync(10);
        const result = await done;
        expect(result).toMatchObject({ exported: 1, cancelled: true });
        expect(h.closed).toEqual(["p0"]);

        await vi.advanceTimersByTimeAsync(100);
        expect(h.closed).toEqual(["p0", "p1"]);
      });

      it("fails a photo whose read-ahead threw when its turn comes, and goes on", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        const photos = many(3);
        h.edits.delete("p1");
        const result = await exportPhotos(photos, FOLDER, undefined, slowFolder(0));

        expect(result.exported).toBe(2);
        expect(result.failures).toEqual([{ filename: "p1.RAF", reason: "no edit for p1" }]);
      });

      it("shortens a batch of ten photos, each decoded in 50 ms and written in 50 ms", async () => {
        const photos = many(10);
        for (const p of photos) h.decodeDelays.set(p.id, 50);
        vi.useFakeTimers();
        const started = Date.now();
        let elapsed = -1;
        void exportPhotos(photos, FOLDER, undefined, slowFolder(50)).then(() => {
          elapsed = Date.now() - started;
        });
        await vi.advanceTimersByTimeAsync(2000);

        console.info(`[decode-ahead] 10 photos, 50 ms decode + 50 ms write each: ${elapsed} ms`);
        // 10 × (50 + 50) = 1000 ms taken one after the other.
        expect(elapsed).toBe(550);
      });
    });
  });

  it("tells a processor the export's long-edge setting", async () => {
    const seen: unknown[] = [];
    h.processors.watch = {
      id: "watch",
      order: 0,
      process: async (blob, _photo, _settings, context) => {
        seen.push(context);
        return blob;
      },
    };
    await renderPhotosToBlobs([photo("a")], { ...SETTINGS, longEdge: 1500 });
    await renderPhotosToBlobs([photo("a")], { ...SETTINGS, longEdge: null });
    expect(seen).toMatchObject([{ longEdge: 1500 }, { longEdge: null }]);
  });

  it("hands a processor the export settings it was exported with, read-only", async () => {
    const seen: ExportProcessorContext["settings"][] = [];
    const record = async (context: ExportProcessorContext): Promise<void> => {
      seen.push(context.settings);
    };
    h.processors.watch = {
      id: "watch",
      order: 0,
      processPixels: (_frame, _photo, _settings, context) => record(context),
      process: async (blob, _photo, _settings, context) => {
        await record(context);
        return blob;
      },
    };
    const output = {
      format: "image/tiff",
      quality: 0.9,
      longEdge: null,
      tiffBitDepth: 16,
      colorSpace: "display-p3",
      sharpenAmount: 40,
      sharpenRadius: 1.5,
      includeMetadata: true,
      includeLocation: false,
    } as const;
    await renderPhotosToBlobs([photo("a")], { ...SETTINGS, ...output });
    expect(seen).toEqual([output, output]);
    expect(Object.isFrozen(seen[0])).toBe(true);
  });

  it("keeps the other processors' settings and the delivery from a processor", async () => {
    const seen: Record<string, unknown>[] = [];
    h.processors.watch = {
      id: "watch",
      order: 0,
      process: async (blob, _photo, _settings, context) => {
        seen.push({ ...context.settings });
        return blob;
      },
    };
    const processorSettings = { other: { secret: "token" } };
    await exportPhotos(
      [photo("a")],
      { ...FOLDER, processorSettings, filenameTemplateId: "t", filenameTemplate: "{filename}_x", ifExists: "replace" },
      undefined,
      folder,
    );
    expect(seen).toHaveLength(1);
    for (const hidden of ["processorSettings", "delivery", "bundle", "filenameTemplateId", "filenameTemplate", "ifExists"])
      expect(seen[0]).not.toHaveProperty(hidden);
  });

  // Every linear source is averaged down to the size it is drawn at, a cached
  // preview like a decode, so a photo exports the same whichever it comes from
  // (#511). A crop needs its source larger, to keep the asked-for pixels inside it.
  describe("cropped to a quarter of the frame at a 2048 px long edge", () => {
    const EDGE_2048: ExportSettings = { ...SETTINGS, longEdge: 2048 };
    const linear: [string, DecodedImage][] = [
      ["a float decode", { kind: "float", data: new Float32Array(0), width: 6000, height: 4000, baselineExposure: 0.4 }],
      // A non-RAW photo read through its input profile is full size.
      ["a display-referred float16", { kind: "float16", data: new Uint16Array(0), width: 6000, height: 4000, displayReferred: true }],
    ];

    it.each(linear)("draws %s averaged to the edge the crop needs", async (_, image) => {
      h.cropRegion = { x: 0, y: 0, width: 0.5, height: 0.5 };
      h.decoded.set("a", image);
      await renderPhotosToBlobs([photo("a")], EDGE_2048);
      expect(h.averaged.map((a) => a.maxEdge)).toEqual([4096]);
      const { data: _data, width: _w, height: _h, kind: _kind, ...carried } = image as Extract<DecodedImage, { kind: "float16" }>;
      expect(h.FakeRenderer.instances[0].uploads).toEqual([
        {
          image: { ...carried, kind: "float16", data: new Uint16Array(0), width: 4096, height: 2731, fullWidth: 6000, fullHeight: 4000 },
          sourceEdge: 4096,
          outputEdge: 2048,
        },
      ]);
    });

    it.each(linear)("draws %s uncropped averaged to the long edge", async (_, image) => {
      h.decoded.set("a", image);
      await renderPhotosToBlobs([photo("a")], EDGE_2048);
      expect(h.averaged.map((a) => a.maxEdge)).toEqual([2048]);
      expect(h.FakeRenderer.instances[0].uploads).toMatchObject([{ sourceEdge: 2048, outputEdge: 2048 }]);
    });

    const bitmap = { width: 6000, height: 4000, close: () => undefined } as unknown as ImageBitmap;
    const cached: DecodedImage = { kind: "float16", data: new Uint16Array(0), width: 4800, height: 3200, fullWidth: 6000, fullHeight: 4000 };
    it.each<[string, DecodedImage, unknown]>([
      ["a bitmap", { kind: "bitmap", bitmap }, bitmap],
      ["the cached float16", cached, cached],
    ])("leaves %s for the renderer to average to that edge", async (_, image, uploaded) => {
      h.cropRegion = { x: 0, y: 0, width: 0.5, height: 0.5 };
      h.decoded.set("a", image);
      await renderPhotosToBlobs([photo("a")], EDGE_2048);
      expect(h.averaged).toEqual([]);
      expect(h.FakeRenderer.instances[0].uploads).toEqual([{ image: uploaded, sourceEdge: 4096, outputEdge: 2048 }]);
    });

    it("draws a photo no larger than asked for as it is", async () => {
      const image: DecodedImage = { kind: "float", data: new Float32Array(0), width: 1800, height: 1200 };
      h.decoded.set("a", image);
      await renderPhotosToBlobs([photo("a")], EDGE_2048);
      expect(h.averaged).toEqual([]);
      expect(h.FakeRenderer.instances[0].uploads).toEqual([{ image, sourceEdge: 1800, outputEdge: 2048 }]);
    });

    // Rounding the photo's short side can leave a tall crop of it a pixel shy.
    it("raises the edge until a crop along the short side holds the long edge asked for", async () => {
      h.cropRegion = { x: 0, y: 0, width: 0.1, height: 0.9 };
      for (const longEdge of [1000, 1001, 1002, 1003, 1004]) {
        h.decoded.set("a", { kind: "float", data: new Float32Array(0), width: 6001, height: 3907 });
        await renderPhotosToBlobs([photo("a")], { ...SETTINGS, longEdge });
        const { sourceEdge, outputEdge } = h.FakeRenderer.instances.at(-1)!.uploads[0];
        expect(outputEdge).toBe(longEdge);
        expect(Math.round(Math.round((3907 * sourceEdge) / 6001) * 0.9)).toBeGreaterThanOrEqual(longEdge);
      }
    });
  });

  it("names a file by the type a processor turned it into", async () => {
    h.processors.avif = {
      id: "avif",
      order: 0,
      process: async () => new Blob(["avif"], { type: "image/avif" }),
    };
    await exportPhotos([photo("a")], FOLDER, undefined, folder);
    expect(written).toEqual(["a.avif"]);
  });

  it("names the files by a template handed in with the settings", async () => {
    const dated: CatalogPhoto = { ...photo("a"), exif: { dateTimeOriginal: "2026:03:04 10:00:00" } };
    await exportPhotos([dated], { ...FOLDER, filenameTemplate: "{year}-{filename}_web" }, undefined, folder);
    expect(written).toEqual(["2026-a_web.jpg"]);
  });

  it("names the files by their base name when the handed-in template is empty", async () => {
    await exportPhotos([photo("a")], { ...FOLDER, filenameTemplate: "" }, undefined, folder);
    expect(written).toEqual(["a.jpg"]);
  });
});

// A 16-bit TIFF's RGB samples, read from the pixel strip that ends the file.
async function tiffSamples(blob: Blob | null, width: number, height: number): Promise<number[]> {
  if (!blob) throw new Error("no TIFF was rendered");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const strip = new DataView(bytes.buffer, bytes.length - width * height * 6);
  return Array.from({ length: width * height * 3 }, (_, i) => strip.getUint16(i * 2, true));
}

// A PNG's chunk types in order, IHDR's bit depth, and the samples of a
// one-row image (its only row is unfiltered), inflated from the IDAT.
async function pngContents(blob: Blob | null): Promise<{ chunks: string[]; bitDepth: number; samples: number[] }> {
  if (!blob) throw new Error("no PNG was rendered");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(bytes.buffer);
  const chunks: string[] = [];
  let bitDepth = 0;
  let idat = new Uint8Array(0);
  for (let at = 8; at < bytes.length; at += 12 + view.getUint32(at)) {
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    const data = bytes.subarray(at + 8, at + 8 + view.getUint32(at));
    chunks.push(type);
    if (type === "IHDR") bitDepth = data[8];
    if (type === "IDAT") idat = data.slice();
  }
  const row = new Uint8Array(
    await new Response(new Blob([idat]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer(),
  );
  const rowView = new DataView(row.buffer, 1);
  const samples = Array.from({ length: (row.length - 1) / 2 }, (_, i) => rowView.getUint16(i * 2));
  return { chunks, bitDepth, samples };
}

/** The EXIF a PNG's eXIf chunk holds. */
async function pngExif(blob: Blob | null): Promise<ExifData> {
  if (!blob) throw new Error("no PNG was rendered");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const at = bytes.findIndex((_, i) => String.fromCharCode(...bytes.subarray(i, i + 4)) === "eXIf");
  return at < 0 ? {} : parseExif(new Blob([bytes.slice(at + 4)]));
}

// A version 3 photo exports through the renderer's own draws: its 16 bits from
// a true 16-bit target, sharpened there when asked, and an 8-bit export
// sharpened on the signed colour where the device can, on the canvas where it
// can't. Versions 1 and 2 take the path they always have, draw for draw. Which
// path a photo takes is the renderer's call, since its version cap can hold a
// version 3 edit to version 2.
describe("an export by process version", () => {
  const V2 = CURRENT;
  const V3 = normalizeParams({ processVersion: 3 });
  const JPEG: ExportSettings = { ...SETTINGS, delivery: "folder" };
  const TIFF16: ExportSettings = { ...JPEG, format: "image/tiff", tiffBitDepth: 16 };
  const SHARPENED = { sharpenAmount: 80, sharpenRadius: 2 };
  const canvas = {
    width: 2,
    height: 1,
    toBlob: (done: BlobCallback, type: string) => {
      h.encodes.push(`canvasToBlob:${type}`);
      done(new Blob(["8-bit"], { type }));
    },
    getContext: (kind: string) =>
      kind === "2d"
        ? {
            drawImage: () => undefined,
            getImageData: (_x: number, _y: number, w: number, rows: number) => ({
              data: new Uint8ClampedArray(w * rows * 4),
            }),
          }
        : null,
  };
  const folder = {
    getFileHandle: emptyFolder(async () => ({
      createWritable: async () => ({ write: async () => undefined, close: async () => undefined }),
    })),
  } as unknown as FileSystemDirectoryHandle;

  beforeEach(() => {
    vi.stubGlobal("document", { createElement: () => canvas });
  });

  function photos(...edits: [id: string, params: DevelopParams][]): CatalogPhoto[] {
    return edits.map(([id, params]) => {
      h.edits.set(id, params);
      h.decoded.set(id, {
        kind: "bitmap",
        bitmap: { width: 2, height: 1, close: () => undefined } as unknown as ImageBitmap,
      });
      return photo(id);
    });
  }

  // Each export makes its own renderer.
  async function exportOne(params: DevelopParams, settings: ExportSettings) {
    const [out] = await renderPhotosToBlobs(photos(["p", params]), settings);
    const renderer = h.FakeRenderer.instances[h.FakeRenderer.instances.length - 1];
    return { blob: out.blob, renderer };
  }

  it("draws a version 3 photo's 16-bit TIFF into a 16-bit target, sharpened there when asked", async () => {
    const plain = await exportOne(V3, TIFF16);
    expect(plain.renderer.draws).toEqual(["exportPixels"]);
    expect(plain.renderer.exportOptions).toEqual([{}]);
    expect(await tiffSamples(plain.blob, 2, 1)).toEqual([1, 2, 3, 40000, 50000, 65535]);

    const sharpened = await exportOne(V3, { ...TIFF16, ...SHARPENED });
    expect(sharpened.renderer.draws).toEqual(["exportPixels"]);
    expect(sharpened.renderer.exportOptions).toEqual([{ sharpen: { amount: 80, radius: 2 } }]);
    expect(h.cpuSharpened).toEqual([]);
  });

  it("sharpens a version 3 photo's 8-bit export on the GPU, and on the canvas where it can't", async () => {
    const gpu = await exportOne(V3, { ...JPEG, sharpenAmount: 50 });
    expect(gpu.blob).not.toBeNull();
    expect(gpu.renderer.draws).toEqual(["renderSharpened"]);
    expect(gpu.renderer.gpuSharpened).toEqual([{ amount: 50, radius: 1 }]);
    expect(h.cpuSharpened).toEqual([]);

    h.FakeRenderer.gpuSharpens = false;
    const cpu = await exportOne(V3, { ...JPEG, ...SHARPENED });
    expect(cpu.blob).not.toBeNull();
    expect(cpu.renderer.draws).toEqual(["renderSharpened", "render"]);
    expect(h.cpuSharpened).toEqual([{ amount: 80, radius: 2 }]);
  });

  it("renders a version 3 photo's unsharpened 8-bit export as before", async () => {
    const { blob, renderer } = await exportOne(V3, { ...JPEG, sharpenAmount: 0 });
    expect(blob).not.toBeNull();
    expect(renderer.draws).toEqual(["render"]);
    expect(h.cpuSharpened).toEqual([]);
  });

  // The 8-bit export after a refused 16-bit one still gets the GPU sharpening.
  it("sharpens a version 3 photo's 8-bit fallback on the GPU when its 16-bit frame is refused", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    h.FakeRenderer.exportTargets = [null];
    const { blob, renderer } = await exportOne(V3, { ...TIFF16, ...SHARPENED });
    expect(blob?.type).toBe("image/tiff");
    expect(renderer.draws).toEqual(["exportPixels", "renderSharpened"]);
    expect(h.cpuSharpened).toEqual([]);
  });

  it.each([
    ["version 3", V3],
    ["version 2", V2],
  ])("fails a %s 16-bit export whose context was lost, rather than falling back to 8-bit", async (_, params) => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    h.FakeRenderer.loseContextAtImage = 1;
    const result = await exportPhotos(photos(["p", params]), TIFF16, undefined, folder);
    expect(result).toMatchObject({
      exported: 0,
      degradedTo8Bit: 0,
      failures: [{ filename: "p.RAF", reason: "the graphics driver reset" }],
    });
    expect(warned).not.toHaveBeenCalled();
  });

  // Untagged, a wide-gamut file reads as sRGB in most apps, its colours dulled.
  it("warns once per export when a colour profile can't be embedded", async () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    h.embedFails = true;
    const result = await exportPhotos(photos(["p", V3], ["q", V3]), { ...JPEG, colorSpace: "adobe-rgb" }, undefined, folder);
    expect(result.exported).toBe(2);
    expect(warned).toHaveBeenCalledTimes(1);
    const message = warned.mock.calls[0].join(" ");
    expect(message).toContain('"p.RAF"');
    expect(message).toContain("adobe-rgb");
  });

  it("exports a version 2 photo as it always has", async () => {
    const tiff = await exportOne(V2, { ...TIFF16, ...SHARPENED });
    expect(tiff.renderer.draws).toEqual(["captureCodes16"]);
    expect(h.cpuSharpened).toEqual([]);

    const jpeg = await exportOne(V2, { ...JPEG, ...SHARPENED });
    expect(jpeg.renderer.draws).toEqual(["render"]);
    expect(h.cpuSharpened).toEqual([{ amount: 80, radius: 2 }]);
  });

  it("exports a version 3 edit the renderer holds to version 2 as version 2", async () => {
    h.FakeRenderer.newestVersion = 2;
    expect((await exportOne(V3, TIFF16)).renderer.draws).toEqual(["captureCodes16"]);
    expect((await exportOne(V3, { ...JPEG, ...SHARPENED })).renderer.draws).toEqual(["render"]);
    expect(h.cpuSharpened).toEqual([{ amount: 80, radius: 2 }]);
  });

  it("quantises a version 2 photo's 16-bit capture as it always has", async () => {
    // RGB per pixel, alpha opaque: the range's ends, past both, and code midpoints.
    const rgb = [0, 1, -0.25, 1.5, 0.5, 0.25, 0.5 / 65535, 1.5 / 65535, 0.75, 1 - 0.5 / 65535, -0, 2 ** -20];
    const width = rgb.length / 3;
    const data = new Float32Array(width * 4).fill(1);
    rgb.forEach((v, i) => {
      data[i + Math.floor(i / 3)] = v;
    });
    h.FakeRenderer.floatCapture = { data, width, height: 1 };
    const before = (v: number) => (v <= 0 ? 0 : v >= 1 ? 65535 : Math.round(v * 65535));

    const { blob } = await exportOne(V2, TIFF16);
    expect(await tiffSamples(blob, width, 1)).toEqual(rgb.map((_, i) => before(data[i + Math.floor(i / 3)])));
  });

  it("counts the photos that fell to 8-bit and those at reduced 16-bit precision", async () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    // norm16 is a true 16-bit target (ANGLE's D3D11 lands there), never reduced.
    h.FakeRenderer.exportTargets = ["float16", null, "norm16"];
    h.FakeRenderer.floatCapture = null;
    const batch = photos(["half", V3], ["none", V3], ["noFloat", V2], ["norm", V3], ["full", V3]);
    const result = await exportPhotos(batch, TIFF16, undefined, folder);

    expect(result).toMatchObject({ exported: 5, failed: [], degradedTo8Bit: 2, reducedPrecision: 1 });
    expect(h.FakeRenderer.instances[0].draws).toEqual([
      "exportPixels",
      "exportPixels",
      "render",
      "captureCodes16",
      "render",
      "exportPixels",
      "exportPixels",
    ]);
    expect(warned.mock.calls.map((call) => call.join(" "))).toEqual([
      expect.stringMatching(/16-bit TIFF export requested.*"none\.RAF" exported as 8-bit/),
      expect.stringMatching(/16-bit TIFF export requested.*"noFloat\.RAF" exported as 8-bit/),
    ]);
  });

  // A 16-bit PNG is asked for on its own: the TIFF's depth, a Preference that
  // defaults to 16, says nothing about it, so a PNG nobody asked to be 16-bit
  // (a headless render with the default settings included) stays 8-bit.
  describe("as a PNG", () => {
    const PNG: ExportSettings = { ...JPEG, format: "image/png" };
    const PNG16: ExportSettings = { ...PNG, pngBitDepth: 16 };
    const PATH_8_BIT = ["canvasToBlob:image/png", "embedColorProfile"];

    it("draws a version 3 photo's 16-bit PNG into a 16-bit target, not the canvas", async () => {
      const { blob, renderer } = await exportOne(V3, PNG16);
      expect(renderer.draws).toEqual(["exportPixels"]);
      expect(renderer.exportOptions).toEqual([{}]);
      expect(h.encodes).toEqual([]);
      expect(await pngContents(blob)).toEqual({
        chunks: ["IHDR", "IDAT", "IEND"],
        bitDepth: 16,
        samples: [1, 2, 3, 40000, 50000, 65535],
      });
    });

    it("quantises a version 2 photo's 16-bit PNG from its float capture, as its TIFF is", async () => {
      const { blob, renderer } = await exportOne(V2, { ...PNG16, ...SHARPENED });
      expect(renderer.draws).toEqual(["captureCodes16"]);
      expect(h.encodes).toEqual([]);
      expect(h.cpuSharpened).toEqual([]);
      const png = await pngContents(blob);
      expect(png.bitDepth).toBe(16);
      expect(png.samples).toEqual(Array(6).fill(32768));
    });

    it("keeps an 8-bit PNG on the canvas path it has always taken", async () => {
      for (const settings of [PNG, { ...PNG, pngBitDepth: 8 as const }]) {
        for (const params of [V2, V3]) {
          h.encodes.length = 0;
          const { blob, renderer } = await exportOne(params, settings);
          expect(renderer.draws).toEqual(["render"]);
          expect(h.encodes).toEqual(PATH_8_BIT);
          expect(blob?.type).toBe("image/png");
        }
      }
    });

    // What Preferences hold, as the store's defaults have them: TIFF at 16, PNG at 8.
    const PREFERENCES = {
      exportFormat: "image/tiff",
      exportQuality: 90,
      exportLongEdge: null,
      exportColorSpace: "srgb",
      exportTiffBitDepth: 16,
      exportPngBitDepth: 8,
      exportIncludeMetadata: false,
      exportIncludeLocation: false,
    };

    it("keeps a headless render's PNG at 8 bits with the default settings, whose TIFF depth is 16", async () => {
      h.settings = PREFERENCES;
      const settings: ExportSettings = { ...getDefaultExportSettings(), format: "image/png" };
      expect(settings.tiffBitDepth).toBe(16);
      expect(settings.pngBitDepth).toBe(8);

      const { blob, renderer } = await exportOne(V3, settings);
      expect(renderer.draws).toEqual(["render"]);
      expect(h.encodes).toEqual(PATH_8_BIT);
      expect(blob?.type).toBe("image/png");
    });

    it("carries the PNG Preference into the default settings", async () => {
      for (const depth of [8, 16] as const) {
        h.settings = { ...PREFERENCES, exportPngBitDepth: depth };
        expect(getDefaultExportSettings().pngBitDepth).toBe(depth);
      }
    });

    it("draws a 16-bit PNG from default settings only once the Preference says 16", async () => {
      h.settings = { ...PREFERENCES, exportPngBitDepth: 16 };
      const settings: ExportSettings = { ...getDefaultExportSettings(), format: "image/png" };

      const { blob, renderer } = await exportOne(V3, settings);
      expect(renderer.draws).toEqual(["exportPixels"]);
      expect((await pngContents(blob)).bitDepth).toBe(16);
    });

    it("tags a 16-bit PNG with its space's profile and its EXIF ahead of the pixels", async () => {
      const { blob } = await exportOne(V3, { ...PNG16, colorSpace: "prophoto-rgb", includeMetadata: true });
      expect(h.encodes).toEqual([]);
      expect((await pngContents(blob)).chunks).toEqual(["IHDR", "iCCP", "eXIf", "IDAT", "IEND"]);
    });

    // Its Exif item can lie past the head that holds every other format's EXIF.
    it("carries the camera of a HEIF that keeps its Exif item far into the file", async () => {
      const bytes = heifWithFarExif();
      h.fileBytes.set("a.HEIC", bytes);
      const heif: CatalogPhoto = {
        ...photos(["a", V3])[0],
        filename: "a.HEIC",
        fileHandle: { name: "a.HEIC" } as unknown as FileSystemFileHandle,
      };
      const [{ blob }] = await renderPhotosToBlobs([heif], { ...PNG16, includeMetadata: true });
      expect(await pngExif(blob)).toMatchObject({ cameraMake: "Apple", cameraModel: "iPhone 15 Pro", iso: 125 });
    });

    it("counts a 16-bit PNG that fell to 8-bit and one at reduced precision", async () => {
      const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
      h.FakeRenderer.exportTargets = [null, "float16"];
      h.FakeRenderer.floatCapture = null;
      const batch = photos(["none", V3], ["half", V3], ["noFloat", V2]);
      const result = await exportPhotos(batch, PNG16, undefined, folder);

      expect(result).toMatchObject({ exported: 3, failed: [], degradedTo8Bit: 2, reducedPrecision: 1 });
      expect(h.FakeRenderer.instances[0].draws).toEqual([
        "exportPixels",
        "render",
        "exportPixels",
        "captureCodes16",
        "render",
      ]);
      expect(h.encodes).toEqual([...PATH_8_BIT, ...PATH_8_BIT]);
      expect(warned.mock.calls.map((call) => call.join(" "))).toEqual([
        expect.stringMatching(/16-bit PNG export requested.*"none\.RAF" exported as 8-bit/),
        expect.stringMatching(/16-bit PNG export requested.*"noFloat\.RAF" exported as 8-bit/),
      ]);
    });
  });
});

// A TIFF's size, bit depth, embedded profile, Exif pixel dimensions and RGB
// samples, read from its directories.
async function readTiff(blob: Blob | null) {
  if (!blob) throw new Error("no TIFF was rendered");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(bytes.buffer);
  const directory = (at: number) => {
    const tags = new Map<number, { count: number; value: number }>();
    for (let i = 0; i < view.getUint16(at, true); i++) {
      const entry = at + 2 + i * 12;
      tags.set(view.getUint16(entry, true), {
        count: view.getUint32(entry + 4, true),
        value: view.getUint32(entry + 8, true),
      });
    }
    return tags;
  };
  const ifd0 = directory(view.getUint32(4, true));
  const value = (tag: number) => ifd0.get(tag)?.value ?? 0;
  const bitDepth = view.getUint16(value(258), true);
  const icc = ifd0.get(34675);
  const exif = directory(value(0x8769));
  const strip = bytes.subarray(value(273), value(273) + value(279));
  const samples =
    bitDepth === 8
      ? Array.from(strip)
      : Array.from({ length: strip.length / 2 }, (_, i) => view.getUint16(value(273) + i * 2, true));
  return {
    width: value(256),
    height: value(257),
    bitDepth,
    icc: icc ? bytes.slice(icc.value, icc.value + icc.count) : null,
    exifSize: [exif.get(0xa002)?.value, exif.get(0xa003)?.value],
    samples,
  };
}

// A processor's pixel hook gets the export's pixels after mapping and
// sharpening, before quantisation and encode, as 16-bit codes at either depth,
// and what it hands back is what the file holds. An 8-bit export reads its
// canvas back for the hook only when a processor declares one.
describe("an export's pixel hooks", () => {
  const V2 = CURRENT;
  const V3 = normalizeParams({ processVersion: 3 });
  const JPEG: ExportSettings = { ...SETTINGS, delivery: "folder" };
  const TIFF8: ExportSettings = {
    ...JPEG,
    format: "image/tiff",
    tiffBitDepth: 8,
    colorSpace: "adobe-rgb",
    includeMetadata: true,
  };
  const TIFF16: ExportSettings = { ...TIFF8, tiffBitDepth: 16 };
  const PNG16: ExportSettings = { ...JPEG, format: "image/png", pngBitDepth: 16 };
  /** The codes the renderer's version 3 16-bit draw makes: 2×1, RGBA. */
  const CODES = [1, 2, 3, 65535, 40000, 50000, 65535, 65535];

  /** What the renderer's canvas shows once it has drawn the photo. */
  let drawn: { width: number; height: number; pixels: number[] };
  /** Each 2D-context call, in order, across the canvases an export makes. */
  const calls: string[] = [];
  /** The canvases an export makes, the renderer's own first. */
  const canvases: FakeCanvas[] = [];

  // A canvas whose 2D context reads and writes its own pixels, and whose
  // toBlob writes its size and pixels, so a test reads what an encode took.
  // An export's first canvas is the renderer's, showing the photo; any other
  // starts blank, as a new canvas does, so it holds only what was put on it.
  class FakeCanvas {
    width = canvases.length === 0 ? drawn.width : 0;
    height = canvases.length === 0 ? drawn.height : 0;
    pixels = new Uint8ClampedArray(canvases.length === 0 ? drawn.pixels : []);
    getContext(kind: string) {
      if (kind !== "2d") return null;
      return {
        drawImage: (source: FakeCanvas) => {
          calls.push("drawImage");
          this.pixels = source.pixels.slice();
        },
        getImageData: (_x: number, _y: number, w: number, rows: number) => {
          calls.push("getImageData");
          return { data: this.pixels.slice(0, w * rows * 4) };
        },
        putImageData: (image: FakeImageData) => {
          calls.push("putImageData");
          this.pixels = image.data.slice();
        },
      };
    }
    toBlob(done: BlobCallback, type: string) {
      h.encodes.push(`canvasToBlob:${type}`);
      const { width, height } = this;
      done(new Blob([JSON.stringify({ width, height, pixels: Array.from(this.pixels) })], { type }));
    }
  }

  // The node project has no ImageData.
  class FakeImageData {
    data: Uint8ClampedArray;
    width: number;
    height: number;
    constructor(data: Uint8ClampedArray, width: number, height: number) {
      this.data = data;
      this.width = width;
      this.height = height;
    }
  }

  beforeEach(() => {
    drawn = { width: 2, height: 1, pixels: [10, 20, 30, 255, 200, 100, 0, 255] };
    vi.stubGlobal("ImageData", FakeImageData);
    vi.stubGlobal("document", {
      createElement: () => {
        const canvas = new FakeCanvas();
        canvases.push(canvas);
        return canvas;
      },
    });
  });

  // Each export makes its own renderer and canvases.
  async function renderOne(params: DevelopParams, settings: ExportSettings) {
    calls.length = 0;
    canvases.length = 0;
    h.encodes.length = 0;
    h.edits.set("p", params);
    h.decoded.set("p", {
      kind: "bitmap",
      bitmap: { width: 2, height: 1, close: () => undefined } as unknown as ImageBitmap,
    });
    const [out] = await renderPhotosToBlobs([photo("p")], settings);
    return out;
  }

  async function exportOne(params: DevelopParams, settings: ExportSettings) {
    return (await renderOne(params, settings)).blob;
  }

  async function jpegContents(blob: Blob | null): Promise<{ width: number; height: number; pixels: number[] }> {
    if (!blob) throw new Error("no JPEG was rendered");
    return JSON.parse(await blob.text());
  }

  // A 10-pixel white mat around the frame, as a print mat makes.
  function matted(frame: ExportFrame): ExportFrame {
    const width = frame.width + 20;
    const height = frame.height + 20;
    const data = new Uint16Array(width * height * 4).fill(65535);
    for (let y = 0; y < frame.height; y++) {
      const row = frame.data.subarray(y * frame.width * 4, (y + 1) * frame.width * 4);
      data.set(row, ((y + 10) * width + 10) * 4);
    }
    return { ...frame, data, width, height };
  }

  // The RGB at (x, y) of an RGB strip `width` wide.
  const rgbAt = (samples: number[], width: number, x: number, y: number) =>
    samples.slice((y * width + x) * 3, (y * width + x) * 3 + 3);

  it("hands each hook the export's pixels as 16-bit codes, with its space, profile and depth", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const seen: ExportFrame[] = [];
    h.processors.look = {
      id: "look",
      order: 0,
      processPixels: async (frame) => {
        seen.push({ ...frame, data: frame.data.slice() });
      },
    };
    await exportOne(V3, TIFF8);
    await exportOne(V3, TIFF16);
    await exportOne(V2, { ...TIFF16, colorSpace: "srgb" });
    await exportOne(V2, JPEG);
    // A 16-bit TIFF the device can't render is written at 8 bits.
    h.FakeRenderer.exportTargets = [null];
    await exportOne(V3, TIFF16);

    const icc = buildIccProfile("adobe-rgb");
    const frame = { width: 2, height: 1 };
    const drawnCodes = new Uint16Array(drawn.pixels.map((v) => v * 257));
    expect(seen).toEqual([
      { ...frame, data: drawnCodes, colorSpace: "adobe-rgb", icc, bitDepth: 8 },
      { ...frame, data: new Uint16Array(CODES), colorSpace: "adobe-rgb", icc, bitDepth: 16 },
      { ...frame, data: new Uint16Array(8).fill(32768), colorSpace: "srgb", icc: null, bitDepth: 16 },
      { ...frame, data: drawnCodes, colorSpace: "srgb", icc: null, bitDepth: 8 },
      { ...frame, data: drawnCodes, colorSpace: "adobe-rgb", icc, bitDepth: 8 },
    ]);
  });

  it("encodes a matted frame at its new size, with the export's profile and EXIF", async () => {
    const plain8 = await readTiff(await exportOne(V3, TIFF8));
    const plain16 = await readTiff(await exportOne(V3, TIFF16));
    h.processors.mat = { id: "mat", order: 0, processPixels: async (frame) => matted(frame) };

    const mat8 = await readTiff(await exportOne(V3, TIFF8));
    expect(mat8).toMatchObject({ width: 22, height: 21, bitDepth: 8, exifSize: [22, 21] });
    expect(mat8.icc).toEqual(buildIccProfile("adobe-rgb"));
    expect(mat8.icc).toEqual(plain8.icc);
    expect(rgbAt(mat8.samples, 22, 0, 0)).toEqual([255, 255, 255]);
    expect(rgbAt(mat8.samples, 22, 10, 10)).toEqual([10, 20, 30]);
    expect(rgbAt(mat8.samples, 22, 11, 10)).toEqual([200, 100, 0]);

    const mat16 = await readTiff(await exportOne(V3, TIFF16));
    expect(mat16).toMatchObject({ width: 22, height: 21, bitDepth: 16, exifSize: [22, 21] });
    expect(mat16.icc).toEqual(plain16.icc);
    expect(rgbAt(mat16.samples, 22, 0, 0)).toEqual([65535, 65535, 65535]);
    expect(rgbAt(mat16.samples, 22, 10, 10)).toEqual([1, 2, 3]);
    expect(rgbAt(mat16.samples, 22, 11, 10)).toEqual([40000, 50000, 65535]);

    const jpeg = await jpegContents(await exportOne(V3, JPEG));
    expect(jpeg).toMatchObject({ width: 22, height: 21 });
    expect(jpeg.pixels.slice(0, 4)).toEqual([255, 255, 255, 255]);
    expect(jpeg.pixels.slice((10 * 22 + 10) * 4, (10 * 22 + 12) * 4)).toEqual(drawn.pixels);
    expect(h.encodes).toEqual(["canvasToBlob:image/jpeg", "embedColorProfile"]);

    // A headless render reports the file's size, not the renderer canvas's.
    for (const settings of [TIFF8, TIFF16, JPEG]) {
      const { width, height } = await renderOne(V3, settings);
      expect([width, height], `${settings.format} at ${settings.tiffBitDepth ?? 8} bits`).toEqual([22, 21]);
    }
  });

  it("encodes the pixels a hook changed in place and returned nothing for", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    h.processors.invert = {
      id: "invert",
      order: 0,
      processPixels: async (frame) => {
        for (let i = 0; i < frame.data.length; i++) if (i % 4 !== 3) frame.data[i] = 65535 - frame.data[i];
      },
    };
    expect((await pngContents(await exportOne(V3, PNG16))).samples).toEqual([65534, 65533, 65532, 25535, 15535, 0]);
    expect((await readTiff(await exportOne(V3, TIFF8))).samples).toEqual([245, 235, 225, 55, 155, 255]);
    expect(logged).not.toHaveBeenCalled();
  });

  it("narrows a hook's codes to the nearest 8-bit value", async () => {
    h.processors.codes = {
      id: "codes",
      order: 0,
      processPixels: async (frame) => ({ ...frame, data: new Uint16Array([0, 128, 129, 65535, 25900, 32767, 32768, 65535]) }),
    };
    expect((await readTiff(await exportOne(V3, TIFF8))).samples).toEqual([0, 0, 1, 101, 127, 128]);
  });

  it("runs every pixel hook in processor order, with its settings, before any process(blob)", async () => {
    const ran: string[] = [];
    h.processors.last = {
      id: "last",
      order: 2,
      process: async (blob) => {
        ran.push("process:last");
        return blob;
      },
    };
    h.processors.second = {
      id: "second",
      order: 1,
      processPixels: async () => {
        ran.push("pixels:second");
      },
    };
    h.processors.first = {
      id: "first",
      order: 0,
      settings: [{ key: "border", label: "Border", type: "number", default: 10 }],
      processPixels: async (_frame, _photo, settings, context) => {
        ran.push(`pixels:first ${JSON.stringify(settings)} ${JSON.stringify({ longEdge: context.longEdge })}`);
      },
      process: async (blob) => {
        ran.push("process:first");
        return blob;
      },
    };
    for (const settings of [JPEG, TIFF8, TIFF16, PNG16]) {
      ran.length = 0;
      await exportOne(V3, { ...settings, longEdge: 1200, processorSettings: { first: { colour: "white" } } });
      expect(ran, settings.format).toEqual([
        'pixels:first {"border":10,"colour":"white"} {"longEdge":1200}',
        "pixels:second",
        "process:first",
        "process:last",
      ]);
    }
  });

  it("fails the photo when a hook throws, naming its extension and saying why, rather than leaving its work out", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const ran: string[] = [];
    h.processors.boom = {
      id: "boom",
      order: 0,
      extensionId: "acme.look",
      processPixels: async (frame) => {
        frame.data.fill(0);
        throw new Error("Error invoking remote method 'programs:run': Error: the program stopped");
      },
    };
    h.processors.after = { id: "after", order: 1, processPixels: async () => void ran.push("after") };

    for (const settings of [TIFF16, TIFF8]) {
      const out = await renderOne(V3, settings);
      expect(out).toMatchObject({ blob: null, width: 0, height: 0, failure: "acme.look failed: the program stopped" });
    }
    expect(ran).toEqual([]);
    expect(logged).toHaveBeenCalledWith(expect.stringMatching(/"boom" threw/), expect.any(Error));
  });

  // A plain-JS hook can hand back anything: an array of the right length but
  // the wrong type, a size no file can have, or no frame at all.
  it.each<[string, (frame: ExportFrame) => unknown]>([
    ["2×1 with a Uint16Array of 4 values", (frame) => ({ ...frame, data: frame.data.subarray(4) })],
    ["2×1 with a Uint8ClampedArray of 8 values", (frame) => ({ ...frame, data: new Uint8ClampedArray(8) })],
    ["2×1 with a Float32Array of 8 values", (frame) => ({ ...frame, data: new Float32Array(8) })],
    ["0×1 with a Uint16Array of 0 values", (frame) => ({ ...frame, data: new Uint16Array(0), width: 0, height: 1 })],
    ["2×0 with a Uint16Array of 0 values", (frame) => ({ ...frame, data: new Uint16Array(0), width: 2, height: 0 })],
    ["0.5×4 with a Uint16Array of 8 values", (frame) => ({ ...frame, width: 0.5, height: 4 })],
    ["4×0.5 with a Uint16Array of 8 values", (frame) => ({ ...frame, width: 4, height: 0.5 })],
    ["-2×-1 with a Uint16Array of 8 values", (frame) => ({ ...frame, width: -2, height: -1 })],
    ["undefined×undefined with data undefined", () => ({})],
    ["undefined×undefined with data undefined", () => 5],
    ["2×1 with data null", (frame) => ({ ...frame, data: null })],
    ["2×1 with a prototype-less object", (frame) => ({ ...frame, data: Object.create(null) })],
  ])("fails the photo when a hook returns a frame the encoders can't take: %s", async (described, make) => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    h.processors.bad = {
      id: "bad",
      order: 0,
      extensionId: "acme.mat",
      processPixels: async (frame) => make(frame) as ExportFrame,
    };
    const out = await renderOne(V3, TIFF16);
    expect(out.blob).toBeNull();
    expect(out.failure).toBe("acme.mat failed: the picture it gave back can't be saved");
    expect(logged.mock.calls[0].join(" ")).toContain(`frame the encoders can't take: ${described}`);
  });

  it("keeps the export's space, profile and depth whatever a hook does to the frame's", async () => {
    const after: Pick<ExportFrame, "colorSpace" | "bitDepth">[] = [];
    h.processors.scribble = {
      id: "scribble",
      order: 0,
      processPixels: async (frame) => {
        frame.icc?.fill(0);
        return { ...frame, icc: new Uint8Array(4), colorSpace: "srgb", bitDepth: 8 };
      },
    };
    h.processors.watch = {
      id: "watch",
      order: 1,
      processPixels: async ({ colorSpace, bitDepth }) => {
        after.push({ colorSpace, bitDepth });
      },
    };
    const first = await readTiff(await exportOne(V3, TIFF16));
    const second = await readTiff(await exportOne(V3, TIFF8));
    expect(first).toMatchObject({ bitDepth: 16, icc: buildIccProfile("adobe-rgb") });
    expect(second).toMatchObject({ bitDepth: 8, icc: buildIccProfile("adobe-rgb") });
    expect(after).toEqual([
      { colorSpace: "adobe-rgb", bitDepth: 16 },
      { colorSpace: "adobe-rgb", bitDepth: 8 },
    ]);
    // 'acsp', the signature every ICC profile carries: the cached profile is whole.
    expect(Array.from(buildIccProfile("adobe-rgb").subarray(36, 40))).toEqual([0x61, 0x63, 0x73, 0x70]);
  });

  it("reads an 8-bit export's canvas back only for a pixel hook", async () => {
    h.processors.fileOnly = { id: "fileOnly", order: 0, process: async (blob) => blob };
    await exportOne(V3, JPEG);
    expect(canvases).toHaveLength(1);
    expect(calls).toEqual([]);
    expect(h.encodes).toEqual(["canvasToBlob:image/jpeg", "embedColorProfile"]);

    // An 8-bit TIFF reads its canvas back once to encode it, as it always has.
    await exportOne(V3, TIFF8);
    expect(canvases).toHaveLength(2);
    expect(calls).toEqual(["drawImage", "getImageData"]);

    await exportOne(V2, TIFF16);
    expect(canvases).toHaveLength(1);
    expect(calls).toEqual([]);

    // With a hook: one readback, then a canvas to encode from, which a TIFF,
    // written from the bytes, doesn't need.
    h.processors.look = { id: "look", order: 1, processPixels: async () => undefined };
    await exportOne(V3, JPEG);
    expect(canvases).toHaveLength(3);
    expect(calls).toEqual(["drawImage", "getImageData", "putImageData"]);
    expect(h.encodes).toEqual(["canvasToBlob:image/jpeg", "embedColorProfile"]);

    await exportOne(V3, TIFF8);
    expect(canvases).toHaveLength(2);
    expect(calls).toEqual(["drawImage", "getImageData"]);
  });

  it("hands back an 8-bit frame a hook returns unchanged byte for byte", async () => {
    // Every byte value in each channel.
    const pixels = Array.from({ length: 256 }, (_, i) => [i, 255 - i, (i * 67) % 256, 255]).flat();
    drawn = { width: 256, height: 1, pixels };
    for (const settings of [JPEG, TIFF8]) {
      delete h.processors.same;
      const plain = new Uint8Array(await (await exportOne(V3, settings))!.arrayBuffer());
      let runs = 0;
      h.processors.same = {
        id: "same",
        order: 0,
        processPixels: async (frame) => {
          runs++;
          return { ...frame, data: frame.data.slice() };
        },
      };
      const hooked = new Uint8Array(await (await exportOne(V3, settings))!.arrayBuffer());
      expect(runs, settings.format).toBe(1);
      expect(hooked, settings.format).toEqual(plain);
    }
  });

  it("runs no processors for a render a pixel hook started, and the photo's own still run", async () => {
    const ran: string[] = [];
    h.processors.nest = {
      id: "nest",
      order: 0,
      extensionId: "acme.nest",
      processPixels: async (_frame, p) => {
        ran.push("pixels");
        if (ran.length > 3) throw new Error("processors recursed");
        await renderPhotosToBlobs([p], TIFF8, undefined, { startedBy: "acme.nest" });
        await renderPhotosToBlobs([p], TIFF8, undefined, { startedBy: "acme.nest" });
      },
      process: async (blob) => {
        ran.push("process");
        return blob;
      },
    };
    expect(await exportOne(V3, JPEG)).not.toBeNull();
    expect(ran).toEqual(["pixels", "process"]);
  });

  it("runs a processor with only a pixel hook", async () => {
    let runs = 0;
    h.processors.only = {
      id: "only",
      order: 0,
      processPixels: async () => {
        runs++;
      },
    };
    expect(await exportOne(V3, JPEG)).not.toBeNull();
    expect(runs).toBe(1);
  });
});

// ProPhoto's gamut spreads 8 bits thin enough to band a smooth gradient, so the
// Export panel warns when a ProPhoto export would be written at 8 bits.
describe("a ProPhoto export at 8 bits", () => {
  const JPEG = "image/jpeg";
  const PNG = "image/png";
  const TIFF = "image/tiff";

  it("is what JPEG, WebP, and PNG or TIFF at 8 bits write", () => {
    const at8Bit: Pick<ExportSettings, "format" | "tiffBitDepth" | "pngBitDepth">[] = [
      { format: JPEG },
      { format: JPEG, tiffBitDepth: 16, pngBitDepth: 16 },
      { format: "image/webp" },
      { format: PNG },
      { format: PNG, pngBitDepth: 8, tiffBitDepth: 16 },
      { format: TIFF },
      { format: TIFF, tiffBitDepth: 8, pngBitDepth: 16 },
    ];
    for (const settings of at8Bit) {
      expect(proPhotoAt8Bit({ ...settings, colorSpace: "prophoto-rgb" }), settings.format).toBe(true);
    }
  });

  it("is not a 16-bit TIFF or PNG, nor any export in another space", () => {
    expect(proPhotoAt8Bit({ format: TIFF, tiffBitDepth: 16, colorSpace: "prophoto-rgb" })).toBe(false);
    expect(proPhotoAt8Bit({ format: PNG, pngBitDepth: 16, colorSpace: "prophoto-rgb" })).toBe(false);
    for (const colorSpace of [undefined, "srgb", "display-p3", "adobe-rgb"] as const) {
      expect(proPhotoAt8Bit({ format: JPEG, colorSpace }), colorSpace).toBe(false);
      expect(proPhotoAt8Bit({ format: PNG, colorSpace }), colorSpace).toBe(false);
    }
  });
});

describe("the export status line", () => {
  const result = (counts: Partial<ExportResult>): ExportResult => ({
    exported: 3,
    failed: [],
    degradedTo8Bit: 0,
    reducedPrecision: 0,
    ...counts,
  });

  it("reads as it always has without reduced precision", () => {
    expect(exportStatus(result({}))).toBe("Exported 3 photos.");
    expect(exportStatus(result({ exported: 1 }))).toBe("Exported 1 photo.");
    expect(exportStatus(result({ exported: 2, failed: ["c.RAF"] }))).toBe("Exported 2; 1 could not be exported.");
    expect(exportStatus(result({ degradedTo8Bit: 2 }))).toBe(
      "Exported 3 photos. 2 exported as 8-bit (device can't render 16-bit).",
    );
    expect(exportStatus(result({ zipFellBack: true }))).toBe(
      "Exported 3 photos. ZIP exceeded 4 GiB; delivered as individual files.",
    );
  });

  it("says a cancelled batch was cancelled, with how many it exported", () => {
    expect(exportStatus(result({ exported: 2, cancelled: true }))).toBe("Cancelled after exporting 2 photos.");
    expect(exportStatus(result({ exported: 1, cancelled: true }))).toBe("Cancelled after exporting 1 photo.");
    expect(exportStatus(result({ exported: 0, cancelled: true }))).toBe("Cancelled before exporting any photos.");
  });

  it("says why a stopped batch stopped, with how many it exported", () => {
    expect(
      exportStatus(result({ exported: 2, failed: ["c.RAF"], stopped: "the disk is full" })),
    ).toBe("Stopped: the disk is full, after exporting 2 photos.");
    expect(exportStatus(result({ exported: 0, stopped: "the folder is read-only" }))).toBe(
      "Stopped: the folder is read-only, before exporting any photos.",
    );
  });

  it("says how many photos it skipped as their originals are missing", () => {
    expect(exportStatus(result({ exported: 2, missing: ["c.RAF"] }))).toBe(
      "Exported 2 photos. 1 skipped: its original is missing.",
    );
    expect(exportStatus(result({ exported: 0, missing: ["c.RAF", "d.RAF"] }))).toBe(
      "Exported 0 photos. 2 skipped: their originals are missing.",
    );
  });

  it("says how many photos are missing an extension's effect", () => {
    expect(exportStatus(result({ withoutStages: 2 }))).toBe(
      "Exported 3 photos. 2 exported without an extension's effect (it couldn't run on this graphics card).",
    );
  });

  it("names the extensions whose effect is missing", () => {
    expect(exportStatus(result({ withoutStages: 2, withoutEffects: ["Glow"] }))).toBe(
      "Exported 3 photos. 2 exported without Glow's effect (it couldn't run on this graphics card).",
    );
    expect(exportStatus(result({ withoutStages: 1, withoutEffects: ["Glow", "Lens Blur"] }))).toBe(
      "Exported 3 photos. 1 exported without the effects of Glow and Lens Blur (they couldn't run on this graphics card).",
    );
    expect(exportStatus(result({ withoutStages: 3, withoutEffects: ["Glow", "Lens Blur", "Relight"] }))).toBe(
      "Exported 3 photos. 3 exported without the effects of Glow, Lens Blur and Relight (they couldn't run on this graphics card).",
    );
  });

  it("says when the export's size kept the effects from running", () => {
    expect(exportStatus(result({ withoutStages: 2, withoutEffects: ["Glow"], withoutEffectsAtSize: ["Glow"] }))).toBe(
      "Exported 3 photos. 2 exported without Glow's effect (it couldn't run at this export size).",
    );
    expect(
      exportStatus(
        result({ withoutStages: 3, withoutEffects: ["Lens Correction", "Noise Reduction"], withoutEffectsAtSize: ["Lens Correction", "Noise Reduction"] }),
      ),
    ).toBe("Exported 3 photos. 3 exported without the effects of Lens Correction and Noise Reduction (they couldn't run at this export size).");
  });

  it("says when too many effects at once kept them from running", () => {
    expect(exportStatus(result({ withoutStages: 2, withoutEffects: ["Glow"], withoutEffectsTooMany: ["Glow"] }))).toBe(
      "Exported 3 photos. 2 exported without Glow's effect (it couldn't run with so many effects at once).",
    );
    expect(
      exportStatus(
        result({
          withoutStages: 2,
          withoutEffects: ["Film Look", "Glow", "Relight"],
          withoutEffectsAtSize: ["Relight"],
          withoutEffectsTooMany: ["Glow"],
        }),
      ),
    ).toBe(
      "Exported 3 photos. 2 exported without the effects of Film Look, Glow and Relight " +
        "(Film Look couldn't run on this graphics card; Glow couldn't run with so many effects at once; " +
        "Relight couldn't run at this export size).",
    );
  });

  it("gives each missed effect its own cause", () => {
    expect(
      exportStatus(result({ withoutStages: 2, withoutEffects: ["Film Look", "Glow", "Relight"], withoutEffectsAtSize: ["Glow", "Relight"] })),
    ).toBe(
      "Exported 3 photos. 2 exported without the effects of Film Look, Glow and Relight " +
        "(Film Look couldn't run on this graphics card; Glow and Relight couldn't run at this export size).",
    );
  });

  it("names the photos at reduced 16-bit precision beside those at 8-bit", () => {
    expect(exportStatus(result({ degradedTo8Bit: 1, reducedPrecision: 2, zipFellBack: true }))).toBe(
      "Exported 3 photos. 1 exported as 8-bit (device can't render 16-bit). " +
        "2 exported at reduced 16-bit precision (device can't render full precision). " +
        "ZIP exceeded 4 GiB; delivered as individual files.",
    );
  });
});

// One selection exported several ways (an archive TIFF, a web JPEG): each
// photo is decoded once and drawn once per job, instead of once per export.
describe("an export with several jobs", () => {
  const canvas = {
    width: 600,
    height: 400,
    toBlob: (done: BlobCallback, type: string) => done(new Blob(["img"], { type })),
    getContext: () => null,
  };
  /** A folder that records the names it writes; `failAt` writes (from 1) throw `failure`. */
  function folder(failAt: number[] = [], failure?: Error) {
    const written: string[] = [];
    let writes = 0;
    const dir = {
      written,
      getFileHandle: emptyFolder(async (name: string) => ({
        createWritable: async () => ({
          write: async () => {
            if (failAt.includes(++writes)) throw failure;
            written.push(name);
          },
          close: async () => undefined,
          abort: async () => undefined,
        }),
      })),
      removeEntry: async () => undefined,
    };
    return dir as unknown as FileSystemDirectoryHandle & { written: string[] };
  }
  const FOLDER: ExportSettings = { ...SETTINGS, delivery: "folder" };
  const decodes = () => h.events.filter((e) => e.startsWith("decode:"));
  const drawsAndCloses = () => h.events.filter((e) => e === "setImage" || e.startsWith("close:"));
  const ab = () => [photo("a"), photo("b")];

  beforeEach(() => {
    vi.stubGlobal("document", { createElement: () => canvas });
    for (const id of ["a", "b"]) {
      h.edits.set(id, CURRENT);
      h.decoded.set(id, {
        kind: "bitmap",
        bitmap: { width: 600, height: 400, close: () => void h.events.push(`close:${id}`) } as unknown as ImageBitmap,
      });
    }
  });

  it("decodes a photo again for each separate export", async () => {
    await exportPhotos([photo("a")], FOLDER, undefined, folder());
    await exportPhotos([photo("a")], FOLDER, undefined, folder());
    expect(decodes()).toEqual(["decode:a", "decode:a"]);
  });

  // The averaging takes the pixels it is given with it.
  it("averages a decode once for each size its jobs ask for, from pixels still there", async () => {
    const data = new Float32Array(8);
    const sizes = (...longEdges: (number | null)[]): ExportJob[] =>
      longEdges.map((longEdge) => ({ settings: { ...FOLDER, longEdge }, destDir: folder() }));
    h.decoded.set("a", { kind: "float", data, width: 600, height: 400 });

    await exportPhotos([photo("a")], sizes(300, 200, 300));
    expect(h.averaged.map((a) => a.maxEdge)).toEqual([300, 200]);
    expect(h.averaged.map((a) => a.data === data)).toEqual([false, true]);
    expect(h.FakeRenderer.instances[0].uploads.map((u) => u.sourceEdge)).toEqual([300, 200, 300]);

    h.averaged.length = 0;
    const again = new Float32Array(8);
    h.decoded.set("a", { kind: "float", data: again, width: 600, height: 400 });
    await exportPhotos([photo("a")], sizes(300, null));
    expect(h.averaged.map((a) => a.data === again)).toEqual([false]);
    expect((h.FakeRenderer.instances[1].uploads[1].image as { data: Float32Array }).data).toBe(again);
  });

  describe("a computer short of memory", () => {
    const bitmap = () => ({ width: 300, height: 200, close: () => undefined }) as unknown as ImageBitmap;
    const PREVIEW = { from: "stored", offline: false, unsupported: false, timedOut: false } as const;

    it("fails the photo and says why, rather than exporting its stored preview", async () => {
      h.decoded.set("a", { kind: "bitmap", bitmap: bitmap(), fallback: { ...PREVIEW, outOfMemory: true } });
      h.decoded.set("b", { kind: "bitmap", bitmap: bitmap(), fallback: PREVIEW });
      const result = await exportPhotos([photo("a"), photo("b")], FOLDER, undefined, folder());

      expect(result).toMatchObject({
        exported: 0,
        failures: [
          { filename: "a.RAF", reason: "There isn't enough memory to export it at this size. Close other apps, or export it smaller." },
          { filename: "b.RAF", reason: "The original can't be read." },
        ],
      });
    });

    it("fails a RAW rather than exporting the camera's preview, or a smaller copy of it", async () => {
      const short = { unsupported: false, timedOut: false, outOfMemory: true };
      h.decoded.set("a", { kind: "bitmap", bitmap: bitmap(), fallback: { from: "embedded", offline: false, ...short } });
      h.decoded.set("b", { kind: "float16", data: new Uint16Array(0), width: 300, height: 200, standIn: { by: "copy", ...short } });
      const out = await exportPhotos([photo("a"), photo("b")], FOLDER, undefined, folder());

      expect(out).toMatchObject({ exported: 0, failed: ["a.RAF", "b.RAF"] });
      expect(new Set(out.failures?.map((f) => f.reason))).toEqual(
        new Set(["There isn't enough memory to export it at this size. Close other apps, or export it smaller."]),
      );
      expect(h.events).not.toContain("setImage");
    });

    it.each([
      new RangeError("Array buffer allocation failed"),
      new Error("Source upload failed: out of GPU memory"),
    ])("says so where drawing it runs out, and writes no file: %s", async (error) => {
      const written = folder();
      const upload = vi.spyOn(h.FakeRenderer.prototype, "setExportImage").mockImplementation(() => {
        throw error;
      });
      const result = await exportPhotos([photo("a")], FOLDER, undefined, written).finally(() => upload.mockRestore());

      expect(result.failures).toEqual([{ filename: "a.RAF", reason: "There isn't enough memory to export it at this size. Close other apps, or export it smaller." }]);
      expect(written.written).toEqual([]);
    });
  });

  describe("a photo that can't be read in full", () => {
    const bitmap = () => ({ width: 300, height: 200, close: () => undefined }) as unknown as ImageBitmap;
    const NONE = { unsupported: false, timedOut: false };
    const float = (over = {}): DecodedImage => ({ kind: "float", data: new Float32Array(8), width: 600, height: 400, ...over });

    it("exports the camera's preview of a RAW Safelight can't open, and says so", async () => {
      h.decoded.set("a", { kind: "bitmap", bitmap: bitmap(), fallback: { from: "embedded", offline: false, ...NONE, unsupported: true } });
      const out = await exportPhotos([photo("a"), photo("b")], FOLDER, undefined, folder());

      expect(out).toMatchObject({ exported: 2, failed: [], standIns: [{ filename: "a.RAF", used: "preview" }] });
      const [rendered, whole] = await renderPhotosToBlobs([photo("a"), photo("b")], SETTINGS);
      expect(rendered).toMatchObject({ blob: expect.any(Blob), standIn: "preview" });
      expect(whole).not.toHaveProperty("standIn");
    });

    it("exports the still of a file that isn't a photo, and says so", async () => {
      registerFileType("ext.clips", { id: "clip", label: "Video", extensions: [".mov"], still: async () => null });
      try {
        const clip = { ...photo("b"), filename: "b.mov" };
        const out = await exportPhotos([clip], FOLDER, undefined, folder());
        expect(out).toMatchObject({ exported: 1, standIns: [{ filename: "b.mov", used: "still" }] });
        expect(exportStatus(out)).toContain("Exported as still pictures (these files aren't photos): b.mov.");
      } finally {
        dropFileTypes("ext.clips");
      }
    });

    it.each([
      ["took too long", { timedOut: true }, "It took too long to read. Close other apps and try again."],
      ["failed for now", {}, "The original can't be read."],
    ])("fails a RAW whose decode %s, whatever could stand in for it", async (_, why, reason) => {
      h.decoded.set("a", { kind: "bitmap", bitmap: bitmap(), fallback: { from: "embedded", offline: false, ...NONE, ...why } });
      h.decoded.set("b", { kind: "float16", data: new Uint16Array(0), width: 300, height: 200, standIn: { by: "copy", ...NONE, ...why } });
      const out = await exportPhotos([photo("a"), photo("b")], FOLDER, undefined, folder());

      expect(out.failures).toEqual([
        { filename: "a.RAF", reason },
        { filename: "b.RAF", reason },
      ]);
      expect((await renderPhotosToBlobs([photo("a")], SETTINGS))[0]).toMatchObject({ blob: null, failure: reason });
    });

    it("says when a RAW is cut short on disk, whether what is left of it decoded or not", async () => {
      const onDisk = (id: string): CatalogPhoto => ({
        ...photo(id),
        fileHandle: { name: `${id}.RAF` } as unknown as FileSystemFileHandle,
      });
      const file = (length: number) => {
        const bytes = new Uint8Array(3000);
        bytes.set([..."FUJIFILMCCD-RAW "].map((c) => c.charCodeAt(0)));
        const view = new DataView(bytes.buffer);
        [148, 852, 1000, 200, 1200, 1800].forEach((value, i) => view.setUint32(84 + i * 4, value));
        return bytes.subarray(0, length);
      };
      h.fileBytes.set("a.RAF", file(2999));
      h.fileBytes.set("b.RAF", file(2000));
      h.decoded.set("b", { kind: "bitmap", bitmap: bitmap(), fallback: { from: "embedded", offline: false, ...NONE, unsupported: true } });
      const run = (includeMetadata: boolean) =>
        exportPhotos(["a", "b"].map(onDisk), { ...FOLDER, includeMetadata }, undefined, folder());
      const standIns = [
        { filename: "a.RAF", used: "incomplete" },
        { filename: "b.RAF", used: "incomplete" },
      ];
      expect(await run(false)).toMatchObject({ exported: 2, failed: [], standIns });
      expect(await run(true)).toMatchObject({ exported: 2, failed: [], standIns });

      h.fileBytes.set("a.RAF", file(3000));
      expect(await run(false)).toMatchObject({ exported: 2, failed: [], standIns: standIns.slice(1) });
    });

    it("says when a backup decoder made the photo, but fails it for want of memory", async () => {
      h.decoded.set("a", float({ standIn: { by: "decoder", ...NONE, timedOut: true } }));
      h.decoded.set("b", float({ standIn: { by: "decoder", ...NONE, outOfMemory: true } }));

      expect(await exportPhotos([photo("a"), photo("b")], FOLDER, undefined, folder())).toMatchObject({
        exported: 1,
        failed: ["b.RAF"],
        standIns: [{ filename: "a.RAF", used: "decoder" }],
      });
    });

    it("says when a frame too large to read or draw makes the file smaller than asked", async () => {
      const smaller = async (longEdge: number | null) =>
        (await exportPhotos([photo("a")], { ...FOLDER, longEdge }, undefined, folder())).standIns;
      const said = [{ filename: "a.RAF", used: "smaller" }];

      h.decoded.set("a", float({ wholeFrame: { width: 1200, height: 800 } }));
      expect(await smaller(null)).toEqual(said);
      expect(await smaller(900)).toEqual(said);
      expect(await smaller(600)).toBeUndefined();

      h.decoded.set("a", float());
      expect(await smaller(900)).toBeUndefined();
      h.FakeRenderer.textureEdge = 500;
      expect(await smaller(null)).toEqual(said);
      expect(await smaller(500)).toBeUndefined();
    });

    it("draws a frame the canvas's own buffer can't hold off it, or fails", async () => {
      const encoded: string[] = [];
      vi.stubGlobal("ImageData", class {});
      vi.stubGlobal("document", {
        createElement: () => ({
          ...canvas,
          getContext: (kind: string) => (kind === "2d" ? { putImageData: () => encoded.push("drawn") } : null),
        }),
      });
      h.FakeRenderer.canvasHolds = false;
      h.edits.set("a", normalizeParams({ processVersion: 3 }));
      const out = await exportPhotos([photo("a")], FOLDER, undefined, folder());
      expect(out).toMatchObject({ exported: 1 });
      expect(h.FakeRenderer.instances[0].draws).toEqual(["exportPixels"]);
      expect(encoded).toEqual(["drawn"]);

      h.FakeRenderer.exportTargets = [null];
      expect((await exportPhotos([photo("a")], FOLDER, undefined, folder())).failures).toEqual([
        { filename: "a.RAF", reason: "This graphics card can't draw it at this size. Export it smaller." },
      ]);
    });
  });

  describe("a file's own frame", () => {
    it.each([
      ["a file's own halves", () => ({ kind: "float16", data: new Uint16Array(600 * 400 * 4), width: 600, height: 400, displayReferred: true }) as const],
      ["a RAW's decode", () => ({ kind: "float", data: new Float32Array(600 * 400 * 4), width: 600, height: 400 }) as const],
    ])("is let go of once the last job has uploaded it: %s", async (_name, decode) => {
      const decoded = decode();
      const { data } = decoded;
      h.decoded.set("a", decoded);
      const sizes: number[] = [];
      const upload = vi.spyOn(h.FakeRenderer.prototype, "setExportImage").mockImplementation(() => void sizes.push(data.length));
      try {
        await exportPhotos([photo("a")], [
          { settings: { ...FOLDER, format: "image/webp" }, destDir: folder() },
          { settings: FOLDER, destDir: folder() },
        ]);
      } finally {
        upload.mockRestore();
      }

      expect(sizes).toEqual([600 * 400 * 4, 600 * 400 * 4]);
      expect(data.length).toBe(0);
    });
  });

  it("frees each photo on the graphics card after its last draw, ahead of the next decode", async () => {
    await exportPhotos(ab(), [
      { settings: { ...FOLDER, format: "image/webp" }, destDir: folder() },
      { settings: FOLDER, destDir: folder() },
    ]);
    expect(h.FakeRenderer.instances[0].draws).toHaveLength(4);
    expect(h.FakeRenderer.instances[0].released).toEqual([2, 4]);
  });

  it("decodes each photo once, draws it once per job and closes it after its last draw", async () => {
    const archive = folder();
    const web = folder();
    const jobs: ExportJob[] = [
      { settings: { ...FOLDER, format: "image/webp" }, destDir: archive },
      { settings: { ...FOLDER, longEdge: 300, filenameTemplate: "{filename}_web" }, destDir: web },
    ];
    const results = await exportPhotos(ab(), jobs);

    expect(decodes()).toEqual(["decode:a", "decode:b"]);
    expect(drawsAndCloses()).toEqual(["setImage", "setImage", "close:a", "setImage", "setImage", "close:b"]);
    expect(h.FakeRenderer.instances).toHaveLength(1);
    expect(h.FakeRenderer.instances[0].uploads.map((u) => u.sourceEdge)).toEqual([600, 300, 600, 300]);
    expect(archive.written).toEqual(["a.webp", "b.webp"]);
    expect(web.written).toEqual(["a_web.jpg", "b_web.jpg"]);
    expect(results).toEqual([
      { exported: 2, failed: [], degradedTo8Bit: 0, reducedPrecision: 0, zipFellBack: false },
      { exported: 2, failed: [], degradedTo8Bit: 0, reducedPrecision: 0, zipFellBack: false },
    ]);
  });

  it("decodes at the largest size any job asks for", async () => {
    await exportPhotos([photo("a")], [
      { settings: { ...FOLDER, longEdge: 1024 }, destDir: folder() },
      { settings: { ...FOLDER, longEdge: 2048 }, destDir: folder() },
    ]);
    expect(h.minEdges).toEqual([2048]);

    h.minEdges.length = 0;
    await exportPhotos([photo("a")], [
      { settings: { ...FOLDER, longEdge: 1024 }, destDir: folder() },
      { settings: FOLDER, destDir: folder() },
    ]);
    expect(h.minEdges).toEqual([Infinity]);
  });

  it("draws each job in its own colour space", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    h.embedFails = true;
    await exportPhotos(ab(), [
      { settings: { ...FOLDER, colorSpace: "display-p3" }, destDir: folder() },
      { settings: FOLDER, destDir: folder() },
    ]);
    const spaces = h.FakeRenderer.instances[0].outputSpaces;
    expect(spaces.slice(-4)).toEqual(["display-p3", "srgb", "display-p3", "srgb"]);
  });

  it("reads a photo's metadata once when any job carries it", async () => {
    const withFile = (id: string): CatalogPhoto => ({
      ...photo(id),
      fileHandle: { name: `${id}.RAF` } as unknown as FileSystemFileHandle,
    });
    await exportPhotos(["a", "b"].map(withFile), [
      { settings: FOLDER, destDir: folder() },
      { settings: { ...FOLDER, includeMetadata: true }, destDir: folder() },
      { settings: { ...FOLDER, includeMetadata: true }, destDir: folder() },
    ]);
    expect(h.sliceReads.map((r) => r.name)).toEqual(["a.RAF", "b.RAF"]);
  });

  it("counts progress file by file across the jobs, naming the job", async () => {
    const seen: ExportProgress[] = [];
    await exportPhotos(ab(), [{ settings: FOLDER, destDir: folder() }, { settings: FOLDER, destDir: folder() }], (p) =>
      seen.push(p),
    );
    expect(seen).toEqual([
      { done: 1, total: 4, filename: "a.RAF", job: 0 },
      { done: 2, total: 4, filename: "a.RAF", job: 1 },
      { done: 3, total: 4, filename: "b.RAF", job: 0 },
      { done: 4, total: 4, filename: "b.RAF", job: 1 },
    ]);
  });

  it("names no job in a single export's progress", async () => {
    const seen: ExportProgress[] = [];
    await exportPhotos([photo("a")], FOLDER, (p) => seen.push(p), folder());
    expect(seen).toEqual([{ done: 1, total: 1, filename: "a.RAF" }]);
  });

  it("stops a job whose folder fills up and goes on with the others", async () => {
    const full = folder([1], new Error("Error invoking remote method 'fs:write': Error: ENOSPC: no space left on device"));
    const fine = folder();
    const results = await exportPhotos(ab(), [
      { settings: FOLDER, destDir: full },
      { settings: FOLDER, destDir: fine },
    ]);

    expect(results[0]).toMatchObject({ exported: 0, failed: ["a.RAF"], stopped: "the disk is full" });
    expect(results[1]).toMatchObject({ exported: 2, failed: [] });
    expect(results[1].stopped).toBeUndefined();
    expect(fine.written).toEqual(["a.jpg", "b.jpg"]);
    expect(drawsAndCloses()).toEqual(["setImage", "setImage", "close:a", "setImage", "close:b"]);
  });

  it("decodes no more once every job has stopped", async () => {
    const full = () => folder([1], new Error("Error invoking remote method 'fs:write': Error: EROFS: read-only file system"));
    const results = await exportPhotos([photo("a"), photo("b"), { ...photo("c") }], [
      { settings: FOLDER, destDir: full() },
      { settings: FOLDER, destDir: full() },
    ]);
    expect(results.map((r) => r.stopped)).toEqual(["the folder is read-only", "the folder is read-only"]);
    expect(h.events.filter((e) => e === "setImage")).toHaveLength(2);
    expect(decodes()).not.toContain("decode:c");
  });

  it("stops every job before its next file when cancelled", async () => {
    const run = new AbortController();
    const results = await exportPhotos(
      ab(),
      [{ settings: FOLDER, destDir: folder() }, { settings: FOLDER, destDir: folder() }],
      ({ done }) => done === 1 && run.abort(),
      { signal: run.signal },
    );
    expect(results).toEqual([
      { exported: 1, failed: [], degradedTo8Bit: 0, reducedPrecision: 0, zipFellBack: false, cancelled: true },
      { exported: 0, failed: [], degradedTo8Bit: 0, reducedPrecision: 0, zipFellBack: false, cancelled: true },
    ]);
    expect(h.events.filter((e) => e === "setImage")).toHaveLength(1);
    await vi.waitFor(() => expect(h.events.filter((e) => e.startsWith("close:"))).toEqual(["close:a", "close:b"]));
    expect(h.FakeRenderer.instances[0].disposed).toBe(true);
  });

  it("stops every job when the graphics driver resets", async () => {
    h.FakeRenderer.loseContextAtImage = 2;
    const first = folder();
    const results = await exportPhotos(ab(), [
      { settings: FOLDER, destDir: first },
      { settings: FOLDER, destDir: folder() },
    ]);
    const LOST = "the graphics driver reset";
    expect(results[0]).toMatchObject({ exported: 1, stopped: LOST });
    expect(results[1]).toMatchObject({ exported: 0, failed: ["a.RAF"], stopped: LOST });
    expect(first.written).toEqual(["a.jpg"]);
    expect(blameLostContext).toHaveBeenCalledTimes(1);
    expect(decodes()).toEqual(["decode:a", "decode:b"]);
    expect(h.events.filter((e) => e === "setImage")).toHaveLength(2);
  });

  it("fails every photo of every job when no renderer can be made", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.FakeRenderer.createError = new Error("no WebGL2");
    const results = await exportPhotos(ab(), [
      { settings: FOLDER, destDir: folder() },
      { settings: FOLDER, destDir: folder() },
    ]);
    expect(results.map((r) => r.failed)).toEqual([
      ["a.RAF", "b.RAF"],
      ["a.RAF", "b.RAF"],
    ]);
  });

  it("does nothing for no jobs", async () => {
    expect(await exportPhotos(ab(), [])).toEqual([]);
    expect(h.FakeRenderer.instances).toEqual([]);
    expect(decodes()).toEqual([]);
  });
});

// A library source's kept originals stay while the export needs them, one photo
// at a time: from its decode until its last job has drawn it, so the kept
// originals' limit still holds during a large export. Whichever way the export
// ends, nothing stays held.
describe("an export's hold on kept originals", () => {
  const canvas = {
    width: 600,
    height: 400,
    toBlob: (done: BlobCallback, type: string) => done(new Blob(["img"], { type })),
    getContext: () => null,
  };
  const folder = () =>
    ({
      getFileHandle: emptyFolder(async () => ({
        createWritable: async () => ({ write: async () => undefined, close: async () => undefined, abort: async () => undefined }),
      })),
      removeEntry: async () => undefined,
    }) as unknown as FileSystemDirectoryHandle;
  const FOLDER: ExportSettings = { ...SETTINGS, delivery: "folder" };
  const IDS = ["a", "b", "c", "d", "e"];
  const withFile = (id: string): CatalogPhoto => ({
    ...photo(id),
    fileHandle: { name: `${id}.RAF` } as unknown as FileSystemFileHandle,
  });
  const at = (event: string) => holds.log.find((e) => e.event === event)?.at ?? -1;
  const nth = (event: string, n: number) => h.events.reduce<number[]>((all, e, i) => (e === event ? [...all, i] : all), [])[n];
  /** The most originals held at once, and how many are held at the end. */
  function heldCounts() {
    let held = 0;
    let most = 0;
    for (const { event } of holds.log) {
      held += event.startsWith("hold:") ? 1 : -1;
      most = Math.max(most, held);
    }
    return { most, left: held };
  }

  beforeEach(() => {
    holds.log = [];
    vi.stubGlobal("document", { createElement: () => canvas });
    for (const id of IDS) {
      h.edits.set(id, CURRENT);
      h.decoded.set(id, {
        kind: "bitmap",
        bitmap: { width: 600, height: 400, close: () => void h.events.push(`close:${id}`) } as unknown as ImageBitmap,
      });
    }
  });

  it("holds each photo's from its decode until its last job has drawn it", async () => {
    await exportPhotos(["a", "b"].map(withFile), [
      { settings: FOLDER, destDir: folder() },
      { settings: { ...FOLDER, longEdge: 300 }, destDir: folder() },
    ]);
    expect(at("hold:a.RAF")).toBeGreaterThanOrEqual(0);
    expect(at("hold:b.RAF")).toBeGreaterThanOrEqual(0);
    expect(at("hold:a.RAF")).toBeLessThanOrEqual(h.events.indexOf("decode:a"));
    expect(at("hold:b.RAF")).toBeLessThanOrEqual(h.events.indexOf("decode:b"));
    expect(at("release:a.RAF")).toBeGreaterThan(h.events.indexOf("close:a"));
    expect(at("release:a.RAF")).toBeLessThanOrEqual(nth("setImage", 2));
    expect(at("release:b.RAF")).toBeGreaterThan(h.events.indexOf("close:b"));
    expect(heldCounts().left).toBe(0);
  });

  it("holds no more than the photo being drawn and those read ahead of it", async () => {
    await exportPhotos(IDS.map(withFile), FOLDER, undefined, folder());
    // Two decoded 24 MP photos fit the read-ahead budget, a third doesn't.
    expect(heldCounts()).toEqual({ most: 2, left: 0 });
  });

  it("lets go of every one when the export is cancelled", async () => {
    const stop = new AbortController();
    await exportPhotos(IDS.map(withFile), [{ settings: FOLDER, destDir: folder() }], () => stop.abort(), {
      signal: stop.signal,
    });
    expect(heldCounts().left).toBe(0);
    expect(at("hold:e.RAF")).toBe(-1);
  });

  it("lets go of every one when the export throws", async () => {
    const failing = exportPhotos(IDS.map(withFile), [{ settings: FOLDER, destDir: folder() }], () => {
      throw new Error("the progress listener broke");
    });
    await expect(failing).rejects.toThrow("the progress listener broke");
    expect(heldCounts().left).toBe(0);
    expect(at("hold:e.RAF")).toBe(-1);
  });
});

/** A canvas that encodes any frame as a small JPEG. */
const jpegCanvas = {
  width: 600,
  height: 400,
  toBlob: (done: BlobCallback) => done(new Blob(["jpeg"], { type: "image/jpeg" })),
  getContext: () => ({ getExtension: () => null }),
};

function decodesAsBitmap(id: string, width = 600, height = 400): void {
  h.decoded.set(id, {
    kind: "bitmap",
    bitmap: { width, height, close: () => void h.closed.push(id) } as unknown as ImageBitmap,
  });
}

// A stage's computed values (UniformDeclaration.computed) are worked out by its
// extension for the photo open in Develop, and stored on the photo only as it
// is left or the next edit is committed. An export of that photo draws the
// values Develop holds; one of any other photo asks the stages to work them out
// from its decode, as a photo never opened has none stored.
describe("computed values in an export", () => {
  const K1 = "acme.lens.k1";
  const MODE = "acme.lens.mode";
  const lens = (computeUniforms?: ProcessingStageContribution["computeUniforms"]): ProcessingStageContribution => ({
    id: "acme.lens",
    name: "Lens",
    phase: "scene-linear",
    glsl: "",
    uniforms: [
      { key: "k1", glslType: "float", default: 0, computed: true },
      { key: "mode", glslType: "float", default: 0 },
    ],
    computeUniforms,
  });
  const drawnBag = () => h.FakeRenderer.instances[0].contributed.at(-1);

  beforeEach(() => {
    vi.stubGlobal("document", { createElement: () => jpegCanvas });
    for (const id of ["a", "b"]) {
      h.edits.set(id, CURRENT);
      decodesAsBitmap(id);
      h.bags.set(id, { [MODE]: 1, [K1]: 0.1 });
    }
  });

  it("draws the open photo's computed values that its stored step doesn't hold yet", async () => {
    h.stages["acme.lens"] = lens();
    h.openComputed.set("a", { [K1]: 0.42 });
    const [out] = await renderPhotosToBlobs([photo("a")], SETTINGS);
    expect(out.blob).not.toBeNull();
    expect(h.FakeRenderer.instances[0].bagAtSubmit).toMatchObject({ [MODE]: 1, [K1]: 0.42 });
    expect(drawnBag()).toMatchObject({ [MODE]: 1, [K1]: 0.42 });
  });

  it("draws them in an exported batch too, and only for the open photo", async () => {
    h.stages["acme.lens"] = lens();
    h.openComputed.set("a", { [K1]: 0.42 });
    await exportPhotos([photo("a"), photo("b")], SETTINGS);
    const [, drawnA, drawnB] = h.FakeRenderer.instances[0].contributed;
    expect(drawnA).toMatchObject({ [K1]: 0.42 });
    expect(drawnB).toMatchObject({ [K1]: 0.1 });
  });

  it("asks a stage to work out another photo's computed values from its decode and stored bag", async () => {
    const asked: Record<string, unknown>[] = [];
    h.stages["acme.lens"] = lens((input) => {
      asked.push(input.paramBag);
      return { k1: input.sourceSize.width / 1000 };
    });
    await renderPhotosToBlobs([photo("b")], SETTINGS);
    expect(asked).toEqual([{ [MODE]: 1, [K1]: 0.1 }]);
    expect(drawnBag()).toMatchObject({ [MODE]: 1, [K1]: 0.6 });
    expect(h.samplesAsked).toEqual([true]);
  });

  it("doesn't ask about the photo open in Develop, which holds its own", async () => {
    const compute = vi.fn(() => ({ k1: 9 }));
    h.stages["acme.lens"] = lens(compute);
    h.openComputed.set("a", { [K1]: 0.42 });
    await renderPhotosToBlobs([photo("a")], SETTINGS);
    expect(compute).not.toHaveBeenCalled();
    expect(drawnBag()).toMatchObject({ [K1]: 0.42 });
    expect(h.samplesAsked).toEqual([undefined]);
  });

  // Two exports of a photo at once, or one beside a grid preview (#503).
  it("draws the values worked out in each of two exports of one photo at once", async () => {
    let answer!: () => void;
    const held = new Promise<void>((resolve) => (answer = resolve));
    let asked = 0;
    h.stages["acme.lens"] = lens(async () => {
      if (++asked === 1) await held;
      return { k1: 0.6 };
    });
    const first = renderPhotosToBlobs([photo("b")], SETTINGS);
    await vi.waitFor(() => expect(asked).toBe(1));
    await renderPhotosToBlobs([photo("b")], SETTINGS);
    answer();
    await first;
    expect(h.FakeRenderer.instances.map((r) => r.contributed.at(-1)?.[K1])).toEqual([0.6, 0.6]);
  });

  it("draws the bag as handed for a render the stage's own extension begins of the photo", async () => {
    let asked = 0;
    h.stages["acme.lens"] = {
      ...lens(async ({ photo: p }) => {
        if (++asked > 3) throw new Error("the stage recursed");
        await renderPhotosToBlobs([p], SETTINGS, undefined, { startedBy: "acme" });
        return { k1: 0.6 };
      }),
      extensionId: "acme",
    };
    await renderPhotosToBlobs([photo("b")], SETTINGS);
    expect(asked).toBe(1);
    expect(h.FakeRenderer.instances.map((r) => r.contributed.at(-1)?.[K1])).toEqual([0.6, 0.1]);
  });

  it("keeps the stored values of a stage that answers nothing", async () => {
    h.stages["acme.lens"] = lens(() => null);
    await renderPhotosToBlobs([photo("b")], SETTINGS);
    expect(drawnBag()).toMatchObject({ [K1]: 0.1 });
  });

  it("asks for no sample when no stage works values out", async () => {
    h.stages["acme.lens"] = lens();
    await renderPhotosToBlobs([photo("b")], SETTINGS);
    expect(h.samplesAsked).toEqual([undefined]);
  });

  it("draws a pasted photo the value worked out from a user value, and the open photo the same one from Develop", async () => {
    let asked = 0;
    h.stages["acme.tone.curve"] = derivedStage(() => void asked++);
    h.bags.set("a", { [AMOUNT]: 0.3 });
    h.bags.set("b", { [AMOUNT]: 0.3 });
    h.openComputed.set("a", { [TWICE]: 0.6 });
    await exportPhotos([photo("a"), photo("b")], SETTINGS);
    const [, drawnA, drawnB] = h.FakeRenderer.instances[0].contributed;
    expect(drawnB).toMatchObject({ [AMOUNT]: 0.3, [TWICE]: 0.6 });
    expect(drawnA).toMatchObject({ [AMOUNT]: 0.3, [TWICE]: 0.6 });
    expect(asked).toBe(1);
  });
});

// A folder export into a folder of the open project (a session's Output) adds
// the files it writes to the catalogue, as an import of them would, so they
// show without the project being opened again.
describe("a folder export into the open project", () => {
  const FOLDER: ExportSettings = { ...SETTINGS, delivery: "folder" };
  const onDisk = new Set<string>();

  function folderAt(path: string) {
    return {
      path,
      name: path.split("/").at(-1),
      keys: async function* () {},
      getFileHandle: async (name: string, opts?: { create?: boolean }) => {
        if (opts?.create) onDisk.add(`${path}/${name}`);
        else if (!onDisk.has(`${path}/${name}`)) throw new DOMException("none", "NotFoundError");
        return { name, createWritable: async () => ({ write: async () => undefined, close: async () => undefined }) };
      },
    } as unknown as FileSystemDirectoryHandle;
  }

  function imports(name: string): void {
    h.importable.set(name, { ...photo(`new-${name}`), filename: name, relPath: name, folder: "" });
  }

  beforeEach(() => {
    onDisk.clear();
    vi.stubGlobal("document", { createElement: () => jpegCanvas });
    h.nativeFs = { exists: async (p: string) => onDisk.has(p) };
    h.projectRoot = folderAt("D:/Shoot");
    h.projectPass = new AbortController();
    for (const id of ["a", "b"]) {
      h.edits.set(id, CURRENT);
      decodesAsBitmap(id);
      imports(`${id}.jpg`);
    }
  });

  it("adds each file it writes to the catalogue in its folder, then refreshes the folder tree once", async () => {
    const result = await exportPhotos([photo("a"), photo("b")], FOLDER, undefined, folderAt("D:/Shoot/Session 1/Output"));
    expect(result.exported).toBe(2);
    expect(h.added.map((p) => [p.id, p.relPath, p.folder])).toEqual([
      ["new-a.jpg", "Session 1/Output/a.jpg", "Session 1/Output"],
      ["new-b.jpg", "Session 1/Output/b.jpg", "Session 1/Output"],
    ]);
    expect(h.treeRefreshes).toBe(1);
  });

  it("adds a file written into the project's root folder", async () => {
    await exportPhotos([photo("a")], FOLDER, undefined, folderAt("D:/Shoot"));
    expect(h.added.map((p) => [p.relPath, p.folder])).toEqual([["a.jpg", ""]]);
  });

  it("adds nothing for a folder outside the project", async () => {
    await exportPhotos([photo("a")], FOLDER, undefined, folderAt("D:/Shooting/Output"));
    expect(h.added).toEqual([]);
    expect(h.events.filter((e) => e.startsWith("import:"))).toEqual([]);
    expect(h.treeRefreshes).toBe(0);
  });

  it("leaves a photo the catalogue already holds at that path as it is", async () => {
    h.catalog = [{ ...photo("old"), filename: "a.jpg", relPath: "Session 1/Output/a.jpg", folder: "Session 1/Output" }];
    await exportPhotos([photo("a"), photo("b")], FOLDER, undefined, folderAt("D:/Shoot/Session 1/Output"));
    expect(h.added.map((p) => p.relPath)).toEqual(["Session 1/Output/b.jpg"]);
  });

  it("with replace on, adds a file written over one the catalogue didn't hold", async () => {
    onDisk.add("D:/Shoot/Session 1/Output/a.jpg");
    await exportPhotos([photo("a")], { ...FOLDER, ifExists: "replace" }, undefined, folderAt("D:/Shoot/Session 1/Output"));
    expect(h.added.map((p) => p.relPath)).toEqual(["Session 1/Output/a.jpg"]);
  });

  it("adds what it wrote before it was cancelled", async () => {
    const stop = new AbortController();
    const result = await exportPhotos([photo("a"), photo("b")], FOLDER, () => stop.abort(), folderAt("D:/Shoot/Out"), {
      signal: stop.signal,
    });
    expect(result.cancelled).toBe(true);
    expect(h.added.map((p) => p.relPath)).toEqual(["Out/a.jpg"]);
  });

  it("adds nothing once the project has closed", async () => {
    await exportPhotos([photo("a")], FOLDER, () => h.projectPass?.abort(), folderAt("D:/Shoot/Out"));
    expect(h.added).toEqual([]);
    expect(h.treeRefreshes).toBe(0);
  });

  it("leaves out a file that can't be imported, which the next scan of the project takes", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    h.importable.delete("a.jpg");
    const result = await exportPhotos([photo("a"), photo("b")], FOLDER, undefined, folderAt("D:/Shoot/Out"));
    expect(result.exported).toBe(2);
    expect(h.added.map((p) => p.relPath)).toEqual(["Out/b.jpg"]);
    expect(warn).toHaveBeenCalled();
  });
});

// A headless render (api.export.renderPhotos) stops once its signal fires,
// partway through a photo too: it resolves with the photos finished before then,
// and the photo in flight is left unfinished, its decode let go and nothing more
// drawn or encoded for it.
describe("stopping a headless render", () => {
  beforeEach(() => {
    vi.stubGlobal("document", { createElement: () => jpegCanvas });
    for (const id of ["a", "b"]) {
      h.edits.set(id, CURRENT);
      decodesAsBitmap(id);
    }
  });

  /** A promise and the function that resolves it. */
  function gate(): { opened: Promise<void>; open: () => void } {
    let open = () => {};
    const opened = new Promise<void>((resolve) => (open = resolve));
    return { opened, open };
  }

  const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

  it("resolves as soon as the signal fires while a photo decodes, and draws nothing for it", async () => {
    const decode = gate();
    h.decodeGates.set("b", decode.opened);
    const stop = new AbortController();
    const progress = vi.fn((p: ExportProgress) => {
      if (p.done === 1) setTimeout(() => stop.abort());
    });
    const out = await renderPhotosToBlobs([photo("a"), photo("b")], SETTINGS, progress, { signal: stop.signal });
    expect(out.map((r) => r.photo.id)).toEqual(["a"]);
    expect(progress).toHaveBeenCalledTimes(1);

    decode.open();
    await settle();
    const [renderer] = h.FakeRenderer.instances;
    expect(renderer.uploads).toHaveLength(1);
    expect(h.closed).toEqual(["a", "b"]);
    expect(renderer.disposed).toBe(true);
  });

  it("resolves as soon as the signal fires while a photo waits for its stage textures", async () => {
    h.bags.set("a", { "own.stage.tex": "v1" });
    const variants = gate();
    const released = vi.fn();
    h.needVariants = () => variants.opened.then(() => ({ failure: null, release: released }));
    const stop = new AbortController();
    const rendering = renderPhotosToBlobs([photo("a")], SETTINGS, undefined, { signal: stop.signal });
    await settle();
    stop.abort();
    expect(await rendering).toEqual([]);

    variants.open();
    await settle();
    expect(h.FakeRenderer.instances[0].draws).toEqual([]);
    expect(released).toHaveBeenCalledTimes(1);
    expect(h.FakeRenderer.instances[0].disposed).toBe(true);
  });

  it("runs no further export processor once the signal fires", async () => {
    const stop = new AbortController();
    const later = vi.fn(async (blob: Blob) => blob);
    h.processors.first = {
      id: "first",
      order: 0,
      process: async (blob) => {
        stop.abort();
        await settle();
        return blob;
      },
    };
    h.processors.later = { id: "later", order: 1, process: later };
    const out = await renderPhotosToBlobs([photo("a"), photo("b")], SETTINGS, undefined, { signal: stop.signal });
    expect(out).toEqual([]);
    await settle();
    await settle();
    expect(later).not.toHaveBeenCalled();
    expect(h.FakeRenderer.instances[0].uploads).toHaveLength(1);
  });

  it("renders nothing when the signal has fired already", async () => {
    const stop = new AbortController();
    stop.abort();
    expect(await renderPhotosToBlobs([photo("a")], SETTINGS, undefined, { signal: stop.signal })).toEqual([]);
    expect(h.events.filter((e) => e.startsWith("decode:"))).toEqual([]);
  });
});

// The Export panel's Cancel stops the photo in flight too: the batch resolves
// with the photos written before then, and nothing is drawn, encoded, processed
// or written for that photo, nor left half-written in the folder.
describe("cancelling an export partway through a photo", () => {
  const FOLDER_JPEG: ExportSettings = { ...SETTINGS, delivery: "folder" };

  /** A folder that keeps the files it closes, with each step logged. */
  function recordingFolder(onWrite?: (name: string) => void) {
    const kept: string[] = [];
    const steps: string[] = [];
    const dir = {
      getFileHandle: emptyFolder(async (name: string) => ({
        createWritable: async () => ({
          write: async () => {
            steps.push(`write:${name}`);
            onWrite?.(name);
          },
          close: async () => {
            steps.push(`close:${name}`);
            kept.push(name);
          },
          abort: async () => void steps.push(`abort:${name}`),
        }),
      })),
      removeEntry: async (name: string) => void steps.push(`remove:${name}`),
    } as unknown as FileSystemDirectoryHandle;
    return { dir, kept, steps };
  }

  function gate(): { opened: Promise<void>; open: () => void } {
    let open = () => {};
    const opened = new Promise<void>((resolve) => (open = resolve));
    return { opened, open };
  }

  const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

  beforeEach(() => {
    vi.stubGlobal("document", { createElement: () => jpegCanvas });
    for (const id of ["a", "b"]) {
      h.edits.set(id, CURRENT);
      decodesAsBitmap(id);
    }
  });

  it("resolves as soon as the signal fires while a photo decodes, and writes nothing for it", async () => {
    const decode = gate();
    h.decodeGates.set("b", decode.opened);
    const stop = new AbortController();
    const progress = vi.fn((p: ExportProgress) => {
      if (p.done === 1) setTimeout(() => stop.abort());
    });
    const { dir, kept } = recordingFolder();
    const result = await exportPhotos([photo("a"), photo("b")], FOLDER_JPEG, progress, dir, { signal: stop.signal });
    expect(result).toMatchObject({ exported: 1, failed: [], cancelled: true });
    expect(kept).toEqual(["a.jpg"]);
    expect(progress).toHaveBeenCalledTimes(1);

    decode.open();
    await settle();
    const [renderer] = h.FakeRenderer.instances;
    expect(renderer.uploads).toHaveLength(1);
    expect(h.closed).toEqual(["a", "b"]);
    expect(renderer.disposed).toBe(true);
  });

  it("resolves as soon as the signal fires while a photo waits for its stage textures", async () => {
    h.bags.set("a", { "own.stage.tex": "v1" });
    const variants = gate();
    const released = vi.fn();
    h.needVariants = () => variants.opened.then(() => ({ failure: null, release: released }));
    const stop = new AbortController();
    const { dir, kept } = recordingFolder();
    const exporting = exportPhotos([photo("a")], FOLDER_JPEG, undefined, dir, { signal: stop.signal });
    await settle();
    stop.abort();
    expect(await exporting).toMatchObject({ exported: 0, failed: [], cancelled: true });

    variants.open();
    await settle();
    expect(h.FakeRenderer.instances[0].draws).toEqual([]);
    expect(released).toHaveBeenCalledTimes(1);
    expect(kept).toEqual([]);
    expect(h.closed).toEqual(["a"]);
    expect(h.FakeRenderer.instances[0].disposed).toBe(true);
  });

  it("runs no further export processor and writes nothing once the signal fires", async () => {
    const stop = new AbortController();
    const later = vi.fn(async (blob: Blob) => blob);
    h.processors.first = {
      id: "first",
      order: 0,
      process: async (blob) => {
        stop.abort();
        await settle();
        return blob;
      },
    };
    h.processors.later = { id: "later", order: 1, process: later };
    const { dir, steps } = recordingFolder();
    const result = await exportPhotos([photo("a"), photo("b")], FOLDER_JPEG, undefined, dir, { signal: stop.signal });
    expect(result).toMatchObject({ exported: 0, failed: [], cancelled: true });
    await settle();
    await settle();
    expect(later).not.toHaveBeenCalled();
    expect(steps).toEqual([]);
    expect(h.FakeRenderer.instances[0].uploads).toHaveLength(1);
  });

  it("lets go of a file it was writing, leaving nothing of it in the folder", async () => {
    const stop = new AbortController();
    const { dir, kept, steps } = recordingFolder(() => stop.abort());
    const result = await exportPhotos([photo("a"), photo("b")], FOLDER_JPEG, undefined, dir, { signal: stop.signal });
    expect(result).toMatchObject({ exported: 0, failed: [], cancelled: true });
    expect(result.failures).toBeUndefined();
    expect(kept).toEqual([]);
    expect(steps).toEqual(["write:a.jpg", "abort:a.jpg", "remove:a.jpg"]);
  });

  it("stops every job of the photo in flight", async () => {
    const stop = new AbortController();
    h.processors.first = {
      id: "first",
      order: 0,
      process: async (blob) => {
        stop.abort();
        return blob;
      },
    };
    const one = recordingFolder();
    const two = recordingFolder();
    const results = await exportPhotos(
      [photo("a")],
      [
        { settings: FOLDER_JPEG, destDir: one.dir },
        { settings: FOLDER_JPEG, destDir: two.dir },
      ],
      undefined,
      { signal: stop.signal },
    );
    expect(results.map((r) => [r.exported, r.cancelled])).toEqual([
      [0, true],
      [0, true],
    ]);
    expect([...one.steps, ...two.steps]).toEqual([]);
    expect(h.FakeRenderer.instances[0].uploads).toHaveLength(1);
  });
});

// The seconds after a project opens: extensions still starting, RAWs whose
// metadata and cache entry are still to come (#511).
describe("an export made while its project is still opening", () => {
  beforeEach(() => {
    h.edits.set("a", CURRENT);
    h.decoded.set("a", { kind: "float16", data: new Uint16Array(0), width: 3000, height: 2000 });
  });

  it("asks for each photo as any later export of it is decoded", async () => {
    await renderPhotosToBlobs([photo("a")], SETTINGS);
    expect(h.repeatables).toEqual([true]);
  });

  it("waits for the extensions to start, whose effects its photos may need", async () => {
    let start = (_yes: boolean): void => {};
    h.starting = () => new Promise((resolve) => (start = resolve));
    const rendering = renderPhotosToBlobs([photo("a")], SETTINGS);
    await new Promise((r) => setTimeout(r, 0));
    expect(h.FakeRenderer.instances).toEqual([]);
    start(true);
    await rendering;
    expect(h.FakeRenderer.instances[0].draws).toEqual(["render"]);
  });

  it("says so when they don't, and draws nothing without them", async () => {
    h.starting = async () => false;
    const result = await exportPhotos([photo("a")], { ...SETTINGS, delivery: "folder" });
    expect(result).toMatchObject({ exported: 0, failed: ["a.RAF"] });
    expect(result.failures?.[0].reason).toMatch(/extensions are still starting/i);
    expect((await renderPhotosToBlobs([photo("a")], SETTINGS))[0].blob).toBeNull();
    expect(h.FakeRenderer.instances).toEqual([]);
  });

  it("asks on behalf of the extension that began it", async () => {
    const asked: (string | undefined)[] = [];
    h.starting = (startedBy) => {
      asked.push(startedBy);
      return null;
    };
    await renderPhotosToBlobs([photo("a")], SETTINGS, undefined, { startedBy: "recipes" });
    expect(asked).toEqual(["recipes"]);
  });

  it("reads the white balance a RAW's import left for later before drawing its cached preview", async () => {
    const taken: CatalogPhoto = { ...photo("a"), metadataPending: true };
    h.catalog = [{ ...taken }];
    h.pendingTemps.set("a", 7150);
    await renderPhotosToBlobs([taken], SETTINGS);
    expect(h.FakeRenderer.instances[0].asShots).toEqual([7150]);
    expect(h.editTemps.at(-1)).toBe(7150);
  });
});
