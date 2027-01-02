// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { CropRect, DevelopParams, Mask } from "@/catalog/types";
import { CURRENT_PROCESS_VERSION, MAX_BRUSH_MASKS } from "@/catalog/types";
import type { HistogramData } from "../histogram";
import { geometryKeys, imageGeometry, regionOutputSize, type GeometryKeys } from "../geometry";
import { bindUniformByType, boundValue, imageSpaceValue } from "./uniform-values";
import { averageFrame } from "@/raw/area-average";
import {
  drawsWholeSource,
  shaderVariantFor,
  variantKey,
  V2_VARIANT,
  type ProcessVersion,
  type ProgramExit,
  type ShaderVariant,
} from "./shaders";
import { BUILTIN_DENOISE_ID } from "./builtin-denoise";
import { isBuiltInStage, writesRawNames } from "./builtin-stage";
import { isCrashed } from "../gpu-crash-guard";
import { TRANSFORM_PASS_VALID_UNIFORM, isTransformPrepass, prepassStageOf } from "./transform-prepass";
import { stagesForTransform } from "./transform-stages";
import {
  EXPORT_TARGETS,
  bandsOf,
  drawExport,
  wholeExport,
  type Band,
  type BandedFrame,
  type CodesInto,
  type ExportFramebuffer,
  type ExportPixels,
  type ExportPixelsOptions,
  type ExportTarget,
  type Sharpen,
  type TakeRows,
} from "./export-draw";
import { BandRows } from "./band-rows";
import { SCRATCH_UNIT, created, drainErrors, ranOutOfMemory, readCaps, setSampling, type Caps } from "./gl-resources";
import {
  FILL_EDGE,
  SourceCache,
  capDrawableToEdge,
  capFloatToEdge,
  capHalfToEdge,
  createSourceTexture,
  downsampleDrawable,
  uploadFloatMips,
  type SourceFill,
  type UploadedSource,
} from "./source-cache";
import { PatchedSource } from "./patched-source";
import { RedrawnSource, type Redrawn } from "./redrawn-source";
import { sourceCopyProgram, type SourceCopy, type SourceRead } from "./source-read";
import {
  PrepassRunner,
  WHOLE_RECT,
  drawCost,
  readOnePixel,
  settleQueuedDraws,
  type PrepassFrame,
  type StageDraws,
} from "./prepass-runner";
import {
  ATTR_POS,
  ATTR_UV,
  MAX_PROGRAMS,
  ProgramBuilding,
  ProgramCache,
  createProgram,
  isolateFailingStages,
  type FailingStage,
  type PipelineProgram,
  type ProgramBuilds,
  type StageBuildOutcome,
} from "./program-cache";
import {
  PROBE_PX,
  Readback,
  downscaledSize,
  emptyHistogram,
  probeMean,
  probePatch,
  topDown,
} from "./readback";
import { isMaskInstance, maskInstances, stageOfCopy, type MaskInstances } from "./mask-stage-instances";
import {
  RESULT_ARRAY_UNIFORM,
  VIEW_STAGES_UNIFORM,
  buildSourceStages,
  buildStageInjection,
  redrawsSource,
  dormantRule,
  resultRectUniform,
  hasInput,
  stageKey,
  stageSignature,
  type BuiltStageInjection,
  type ContributedBinding,
  type MaskSlotBinding,
  type PrepassStage,
  type Rebuilder,
  type StageSplit,
  type StageTextureBinding,
} from "./stage-injection";
import { SplitTokens } from "./split-signature";
import { CarryTargets } from "./carry-targets";
import {
  CARRY_LAYERS_UNIFORM,
  CARRY_ORIGIN_UNIFORM,
  CARRY_SAMPLER,
  carryLayers,
  isLimitFailure,
  maxCarryLayers,
  splitLink,
  type CarryLayout,
  type LinkSpec,
  type ShaderCost,
} from "./program-chain";
import { chainCuts, chainLayout, exitUnit, linkOfUnit, linkSpec, planChain, type ChainLayout } from "./program-links";
import { clippingBits, toneShoulderOn } from "./variant-decisions";
import {
  DEVELOP_SAMPLERS,
  PHOTO_TEX_UNITS,
  STAGE_TEX_UNIT_BASE,
  prepassUnits,
} from "./prepass-units";
import { isUniformValue } from "@/extensions/pipeline-validation";
import type {
  ProcessingStageContribution,
  StageSpace,
  StageTextureData,
} from "@/extensions/types";
import { coverageItemsFromBag, isDormant, paintLayersFromValue } from "./stage-coverage";
import { boundStageTextureKey } from "./stage-texture-variant";
import { brushTipsGeneration } from "./brush-tips";
import { PaintBaker } from "./paint-bake";
import { isLayersTexture, uploadLayers, type LayersTextureData } from "./stage-layers";
import {
  OUT_SPACE_CODE,
  outMatrixColumnMajor,
  type ColorSpaceId,
  type DisplaySpace,
} from "../color-space";
import { DISPLAY_CURVE_CODE, type MonitorTransform } from "../display-profile";
import { lmsUniforms, proofUniforms } from "../output-map";
import { decodePerceptual, isIdentitySpace } from "../stage-space";
import { DEFAULT_CAPTURE_SPACE, measureSize, type ReadPoint, type StageSource } from "../float-frame";
import type { ResolvedPipeline } from "@/rendering/webgl/resolved-pipeline";
import { BUILTIN_RESOLVED } from "./builtin-pipeline";
import {
  CoverageBaker,
  CoverageInputs,
  bakeCoverage,
  coverageSignature,
  strokesReachPast,
  type CoverageItem,
  type PixelBox,
} from "./mask-coverage";
import { sourcePixelsFromLinear } from "../source-pixels";
import {
  cutSourceSample,
  unpackSourceSample,
  type Float16Source,
  type SourceSample,
  type StoredSample,
} from "@/rendering/source-sample";
import { regionPatch, regionRgba8, type RegionPixels, type RegionRequest } from "../region-capture";
import { NATIVE_FRAME_MAX_PIXELS, type DetailGain, type FrameRect, type WindowCut } from "@/raw/native-frame";
import {
  DetailAsks,
  cutSize,
  detailView,
  gainCovers,
  gainScale,
  gainServes,
  rebuildsSource,
  type DetailRequest,
  type DetailView,
  type HeldGain,
  type ViewGeometry,
  type ViewWindow,
} from "./detail-gain";
import {
  WINDOW_LEVELS,
  showsPastEdge,
  windowLodShift,
  windowOutMax,
  windowReach,
  windowRunnable,
  windowServes,
  windowSignature,
  windowView,
  type HeldWindow,
  type WindowRequest,
  type WindowView,
} from "./window-view";

/** A live RAW decode, or a camera preview decoded as one (isFallbackPreview). */
interface LinearImage {
  kind: "float";
  data: Float32Array;
  width: number;
  height: number;
  isFallbackPreview?: boolean;
  baselineExposure?: number;
  baselineShadows?: number;
}

type SourceImage = ImageBitmap | LinearImage | Float16Source;

/** A cached preview averaged down for an export: its pixels are floats when the
 *  graphics card averaged them. */
type AveragedSource = Omit<Float16Source, "data"> & { data: Uint16Array | Float32Array };

type StageSet = ProcessingStageContribution[] | Record<string, ProcessingStageContribution>;
const NO_STAGES: StageSet = [];

/** A program build with extension stages in it, by stageKey, or the first draws
 *  with them at a cost (drawCost) this renderer hasn't drawn them at. A draw ends
 *  once a read of what it drew returns, and never on a context it lost;
 *  `drawn` is false for draws that stopped short without losing it. */
export type StageBuildEvent =
  | { phase: "start"; stages: string[] }
  | { phase: "end"; stages: string[]; outcome: StageBuildOutcome }
  | { phase: "drawStart"; stages: string[]; cost: string }
  | { phase: "drawEnd"; stages: string[]; cost: string; drawn: boolean };

// A stage injection and what it was built from: the ids of the registered
// stages in it (a mask copy's stage's id for the copy), and the stages left
// out of it while dormant.
interface ProgramStages {
  built: BuiltStageInjection;
  ids: ReadonlySet<string>;
  dormant: readonly string[];
  /** The stages `built` was built from, mask copies included, dormant ones out. */
  stages: readonly ProcessingStageContribution[];
  /** The same before the dormant stages were taken out, in registration order. */
  given: readonly ProcessingStageContribution[];
  /** The sampler budget `built` was built with (samplerBudgetFor). */
  samplerBudget: number;
}

/** A program to build: its injection and the ids of the stages in it. */
interface ProgramBuild {
  built: BuiltStageInjection;
  ids: ReadonlySet<string>;
}

/** The ids of the stages a link writes, mask copies by their stage's. */
const linkStageIds = (spec: LinkSpec): ReadonlySet<string> => new Set([...spec.emits].map(stageOfCopy));

/** A split program's layout, where its links started when last built, and
 *  each link's injection by its tag. */
interface ChainPlan {
  layout: ChainLayout;
  starts: number[] | null;
  links: Map<string, BuiltStageInjection>;
}

/** One program of a frame drawn as a chain (program-chain.ts), and the carries
 *  it reads at its entry and writes at its exit. */
interface DrawLink {
  entry: PipelineProgram;
  carryIn?: CarryLayout;
  carryOut?: CarryLayout;
  /** The split exits (StageSplit.index) its text writes. */
  splits: ReadonlySet<number>;
  /** The units its stage textures and stage results bind at, by qualified key
   *  and result uniform (linkUnits). */
  units: ReadonlyMap<string, number>;
}


/** What the stages derive from a frame of `params` (stage-derive.ts). */
export type StageDerive = (
  params: DevelopParams,
  stages: readonly ProcessingStageContribution[],
) => Record<string, unknown>;

// A stage result's bytes a texel (RGBA16F), and the most a shared result
// array may take (samplerBudgetFor).
const RESULT_LAYER_BYTES = 8;
const RESULT_ARRAY_BYTES = 1 << 30;

// A stage injection's signature as a stage set: without the mark of a set
// built to share a result array, which version 1 never is, so a photo on the
// other version (or at a size past RESULT_ARRAY_BYTES) changes no stage.
const stageSetOf = (sig: string): string => sig.replace(/\|layered$/, "");

// A source texture the driver refused, with the error it raised.
class SourceUploadError extends Error {
  readonly outOfMemory: boolean;
  constructor(glError: number, outOfMemory: boolean) {
    super(`Source upload failed: ${outOfMemory ? "out of GPU memory" : `GL error 0x${glError.toString(16)}`}`);
    this.outOfMemory = outOfMemory;
  }
}

// The prepass runner's unit pool while the frame is split: results are bound
// per link at units the link picks (linkUnits), so the runner hands out
// placeholders and no stage goes without for want of a unit.
const LINKED_RESULT_UNITS: readonly number[] = Array.from({ length: 512 }, (_, i) => 1_000 + i);

// The unit a layered program's result array binds at (bindResultArray: the
// prepass pool's first).
const PREPASS_ARRAY_UNIT = 8;

// Where a develop draw lands: a framebuffer (null for the canvas) and its size.
interface DrawTarget {
  fbo: WebGLFramebuffer | null;
  w: number;
  h: number;
  /** Where the draw's row 0 falls in the framebuffer: below it, for a band drawn
   *  into a framebuffer of its own rows (drawChain's carries, drawRows). */
  offsetY?: number;
  /** The rows of the draw the framebuffer holds, when that isn't all from row 0. */
  rows?: number;
  /** The rows a chain may carry at a time, where the draw is a band. */
  carryRows?: number;
}


/** Where probe() reads: the colour the output stage receives, or the
 *  scene-linear colour the mask components compare. */
export type ProbePoint = "output" | "mask";

/** What a frame that isn't the view's own is drawn to measure: the point it is
 *  read at, ahead of `stage` at "stage-input" and "stage-source", or a probe's
 *  colour. */
export interface FrameMeasure {
  measure?: ReadPoint;
  stage?: string;
  probe?: { point: ProbePoint };
}

// What a probe draws: its patch of the image, in setViewport's terms.
interface ProbeDraw {
  roi: { x: number; y: number; w: number; h: number };
  point: ProbePoint;
}

// A frame drawn away from the canvas: a probe's patch, a measurement, or,
// with neither, captureFloatFrame's frame as the screen would show it. A
// measurement (an export frame, a float capture) has neither the view's
// overlays nor the screen's space; "pre-output" draws `c` as the output stage
// receives it, which output sharpening and float captures read. `region` is
// readRegion's patch, in setViewport's terms, drawn as the screen shows it.
// `stage` names the stage a "stage-input" measurement stops ahead of.
interface Redirect extends DrawTarget {
  probe?: ProbeDraw;
  measure?: ReadPoint;
  stage?: string;
  region?: { x: number; y: number; w: number; h: number };
}

// Default cap on render resolution for interactive performance. Export passes
// a larger value (or the image's own long edge) to render at full size.
const MAX_EDGE = 2560;

// A detail gain on the GPU (setDetailGain): R16F, linear, clamped to its edge.
interface UploadedGain extends HeldGain {
  tex: WebGLTexture;
}

// A native window source on the GPU (setWindowSource): RGBA16F, its levels as cut.
interface UploadedWindow extends HeldWindow {
  tex: WebGLTexture;
  /** Names its pixels in the window runner's signatures. */
  generation: number;
}

// The unit uDevelopedSrc held in version 1, which version 2 and later give the
// detail gain, and the native window while the gain is off.
const DETAIL_UNIT = 4;

/** No layer: what a layers texture draws until its pixels are held. */
const CLEAR_LAYERS: LayersTextureData = { data: new Uint8Array(4), width: 1, height: 1, layers: 1, format: "rgba8", version: 0 };

const PERCEPTUAL: StageSpace = { encoding: "perceptual" };

/** Floats in [0, 1] as bytes, those outside it clipped. */
function bytesOf(raw: Float32Array | null): Uint8ClampedArray<ArrayBuffer> | null {
  if (!raw) return null;
  const bytes = new Uint8ClampedArray(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw[i] * 255;
  return bytes;
}

// The bindings of a transform that declares none: one list, so the split
// tokens, which compare the list by reference, see no change between frames.
const NO_TRANSFORM_BINDINGS: readonly ContributedBinding[] = [];

/** The unit each stage texture binds at: lut, dynamic, paint and layers textures from
 *  STAGE_TEX_UNIT_BASE, photo textures at PHOTO_TEX_UNITS and then right after
 *  the others. Coverage textures ride the brush atlas and take none. A texture
 *  left without one would read unit 0, the photo (SafeLight #278). */
function stageTextureUnits(bindings: readonly StageTextureBinding[]): Map<string, number> {
  const units = new Map<string, number>();
  let next = STAGE_TEX_UNIT_BASE;
  for (const b of bindings) {
    if (b.kind === "coverage" || b.kind === "photo" || b.kind === "atlas") continue;
    units.set(b.qualifiedKey, next++);
  }
  let photo = 0;
  for (const b of bindings) {
    if (b.kind !== "photo" && b.kind !== "atlas") continue;
    units.set(b.qualifiedKey, PHOTO_TEX_UNITS[photo++] ?? next++);
  }
  return units;
}

/** The units a link may bind stage textures and results at: every unit but
 *  the develop program's own (0 the source, 2 the brush atlas, 4 the detail
 *  gain and window, 7 the carry), PHOTO_TEX_UNITS (official stages' tables)
 *  and the first prepass unit, which a layered result array takes. */
function linkFreeUnits(combinedUnits: number): number[] {
  const taken = new Set([0, 2, 4, SCRATCH_UNIT, ...PHOTO_TEX_UNITS, PREPASS_ARRAY_UNIT]);
  return Array.from({ length: combinedUnits }, (_, unit) => unit).filter((unit) => !taken.has(unit));
}

/** A link's units for the stage textures and stage results its program
 *  samples: official stages' tables at PHOTO_TEX_UNITS as stageTextureUnits
 *  places them, the rest one each from linkFreeUnits. A link samples at most
 *  MAX_TEXTURE_IMAGE_UNITS, so its own share of the context's units always
 *  holds them, where the whole set's might not. */
function linkUnits(
  uniforms: Readonly<Record<string, WebGLUniformLocation | null>>,
  built: BuiltStageInjection,
  combinedUnits: number,
): Map<string, number> {
  const units = new Map<string, number>();
  const free = linkFreeUnits(combinedUnits);
  let next = 0;
  let photo = 0;
  for (const tb of built.textureBindings) {
    if (tb.kind === "coverage" || uniforms[tb.qualifiedKey] == null) continue;
    const official = tb.kind === "photo" || tb.kind === "atlas";
    const unit = official ? (PHOTO_TEX_UNITS[photo++] ?? free[next++]) : free[next++];
    if (unit !== undefined) units.set(tb.qualifiedKey, unit);
  }
  for (const ps of built.prepass) {
    if (uniforms[ps.resultUniform] == null) continue;
    const unit = free[next++];
    if (unit !== undefined) units.set(ps.resultUniform, unit);
  }
  return units;
}

/** A bag value as an atlas texture's items: up to four brush strokes. */
function atlasItems(value: unknown): CoverageItem[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((v): v is CoverageItem => typeof v?.id === "string" && Array.isArray(v?.dabs))
    .slice(0, MAX_BRUSH_MASKS);
}

/** A bag value as a photo texture's data, or undefined when it isn't one. */
function photoTextureData(value: unknown): StageTextureData | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const t = value as Partial<StageTextureData>;
  const sized = Number.isInteger(t.width) && Number.isInteger(t.height) && (t.width ?? 0) > 0 && (t.height ?? 0) > 0;
  const typed = t.data instanceof Uint8Array || t.data instanceof Float32Array;
  return sized && typed && typeof t.format === "string" && typeof t.version === "number"
    ? (t as StageTextureData)
    : undefined;
}

/** `box` of tightly packed RGBA8 `data`, `width` × `height`, into the bound
 *  2D texture: the whole texture, allocated afresh, when the box covers it,
 *  otherwise only the box into the texture as it is. */
function uploadRgba8(gl: WebGL2RenderingContext, data: Uint8Array, width: number, height: number, box: PixelBox): void {
  if (box.w >= width && box.h >= height) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    return;
  }
  const rows = new Uint8Array(box.w * box.h * 4);
  for (let y = 0; y < box.h; y++) {
    const from = ((box.y + y) * width + box.x) * 4;
    rows.set(data.subarray(from, from + box.w * 4), y * box.w * 4);
  }
  gl.texSubImage2D(gl.TEXTURE_2D, 0, box.x, box.y, box.w, box.h, gl.RGBA, gl.UNSIGNED_BYTE, rows);
}

export type RenderCanvas = HTMLCanvasElement | OffscreenCanvas;

/** An extension stage the develop program couldn't be built with, which the
 *  renderer now draws without until the stage is registered again changed. */
export interface QuarantinedStage {
  stageId: string;
  /** The stage's stageSignature when it failed. */
  signature: string;
  /** What the shortest build with it failed with: the shader or link log. */
  log: string;
}

const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export interface WebGLRendererOpts {
  /** Lets a version 1 photo's heal/clone copy be RGBA16 (EXT_texture_norm16). A version 2
   *  photo tries RGBA16F first whatever it says. Defaults to on, the Preferences default;
   *  window callers pass the Preferences value. */
  highBitDepth?: boolean;
  /** The processing stages, or a function read every frame for them, so a renderer
   *  that outlives a stage change follows it. A function returning the same object
   *  until the set changes (the registry's processingStages) keeps the stage
   *  injection built. Defaults to none; setStages replaces either. */
  stages?: ProcessingStageContribution[] | (() => StageSet);
  /** The display transform. Defaults to the built-in; setActivePipeline swaps it. */
  pipeline?: ResolvedPipeline;
  /** What setParams derives a frame's values with when it is handed none: the
   *  window's (window-derive.ts) for a renderer in the window. Without it every
   *  setParams must be handed them, as the render worker's is. */
  derive?: StageDerive;
  /** The newest process version this renderer renders with. A photo stored
   *  newer renders as it. Defaults to CURRENT_PROCESS_VERSION; tests pass a
   *  later version to build its programs before it ships. */
  processVersionCap?: ProcessVersion;
  /** How many mask copies' prepasses a frame drawn to the canvas may run; the
   *  rest run on the frames after it (prepassPending). Defaults to no limit,
   *  which exports and thumbnails need: they draw one frame. A redirected
   *  frame (a capture or a probe) is never limited. */
  maskCopyPrepassesPerFrame?: number;
  /** Whether kept passes (StagePass.keep) leave checkpoints, which a frame of
   *  the same photo resumes from. Only the live view draws a photo again;
   *  exports and thumbnails draw each once, so they leave this off (the
   *  default) and spend no memory on them. */
  keepPassCheckpoints?: boolean;
  /** Told of each extension stage the renderer quarantines: once per stage,
   *  signature and process version. */
  onStageQuarantined?: (stage: QuarantinedStage) => void;
  /** Told as each program with extension stages in it starts and stops building,
   *  for the window to pin a build that takes the graphics driver down on its
   *  stages (gpu-crash-guard.ts). */
  onStageBuild?: (event: StageBuildEvent) => void;
  /** Stage draws that finished on this machine before, as "key|cost"
   *  (confirmedDrawsOf): not waited on or said again, as if drawn here. */
  confirmedDraws?: readonly string[];
  /** Leave a stage out of version 2 and later programs while its dormantWhen
   *  holds and no frame has needed it yet; once one does, it stays in for the
   *  renderer's life (dormantStages). For the live view's renderer: one that
   *  draws many photos once each (thumbnails, exports) would build a program
   *  for each set of stages its photos need. Defaults to off. */
  skipDormantStages?: boolean;
  /** With skipDormantStages, for a renderer that draws many photos: a frame
   *  that needs a stage still left out puts every stage in at once, until the
   *  stages change. It then builds the program of the stages it was handed
   *  (wakeStages) and the full one, never one for each photo's set. */
  wakeTogether?: boolean;
  /** Every frame is asked for with its own params, and nothing reads what the
   *  last one left bound, so a measurement needs only the program it is drawn
   *  with, not the frame's as well. For the thumbnail renderer. Defaults to
   *  off. */
  framesStandAlone?: boolean;
  /** Whether the frames this renderer draws for the eye run view-only stages
   *  (ProcessingStageContribution.viewOnly). For the live view's renderer: an
   *  export or a thumbnail draws the photo without them. Its measuring frames
   *  (viewOverlays false), float captures, probes, histogram and Upright's
   *  downscale leave them out too. Defaults to off. */
  drawsViewStages?: boolean;
  /** Draw a frame larger than the canvas's own buffer (canvasHoldsFrame) at the
   *  size that buffer has, whole and smaller, wholeWidth keeping the frame's own.
   *  For the live view's renderer, whose frames are scaled to the screen: one
   *  that owes a frame at its size draws it beside the canvas (frameCodes).
   *  Defaults to off. */
  fitCanvas?: boolean;
  /** The limits a develop program is held to, where they are below the GPU's
   *  own: a stage set past them is drawn as a chain of programs. For tests,
   *  which draw a chain where the GPU would take the set whole. */
  programLimits?: ShaderCost;
  /** Every frame is drawn once, at the size of its photo (an export's renderer), so
   *  nothing of that size is kept that the draw itself doesn't read: the canvas has
   *  no multisampling or depth, and shrinks when it can't hold the frame, a frame owed
   *  as codes and a split program's carry are drawn in bands where that draws every
   *  pixel the same (band-rows.ts), and the passes' working targets go before the frame
   *  is drawn. Defaults to off. */
  drawsOnce?: boolean;
  /** The rows a frame owed as codes is drawn and read back in at a time. An even
   *  number; for tests, which draw small frames. By default all of them, or with
   *  drawsOnce as few as draw the same. */
  exportBandRows?: number;
  /** The most rows a split program's carry holds: a taller frame is drawn in
   *  bands. By default it holds as many as exportBandRows does, and a refused carry
   *  halves the band; for tests, which draw in bands where the GPU would give the
   *  whole carry. */
  maxCarryRows?: number;
  /** The most bytes the stages' shared result array may take before each
   *  result keeps a texture of its own (samplerBudgetFor). 1 GiB by default;
   *  for tests, which draw small frames. */
  resultArrayBytes?: number;
}

export class WebGLRenderer {
  private canvas: RenderCanvas;
  private gl: WebGL2RenderingContext;
  // The program syncPipeline() last selected, so null until the first frame.
  // Nothing is built when the renderer is: which process version's program it
  // needs depends on the photos it is handed. prepareProgram builds one ahead on
  // request, into the program cache; it doesn't select it.
  private program: WebGLProgram | null = null;
  private imageTexture: WebGLTexture;
  private maskTexture: WebGLTexture;
  private maskChannelOf: Record<string, number> = {};
  private maskInputs = new CoverageInputs();
  private readonly maskBaker = new CoverageBaker();
  // The patched copy of the source a retouched frame develops from (patched-source.ts).
  private readonly patchedSource: PatchedSource;
  // Downscaled 8-bit sRGB copy of the source, which the owner of a renderer that
  // keeps it forwards to the window for the searches extensions run there
  // (source-pixels.ts).
  private fill: SourceFill | null = null;
  // What this context renders and holds, read once at construction.
  private readonly caps: Caps;
  // The histogram, downscale, float-capture and export read-backs.
  private readonly readback: Readback;
  // When set, render()'s final composite pass draws into this target instead of
  // the (8-bit) canvas: the whole frame for a 16-bit export (captureFloatFrame,
  // exportPixels) or a float capture (readFloatFrame), or `c` for output
  // sharpening, at either depth; or for probe() just its patch, which replaces
  // the live window.
  private redirect: Redirect | null = null;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  // A frame too big for one program is drawn by these in turn, the frame's own
  // program (this.program) last; empty while the stage set builds as one
  // (program-chain.ts). Each draw binds its program and uniforms in turn.
  private links: DrawLink[] = [];
  private readonly chainPlans = new WeakMap<ProgramStages, Map<string, ChainPlan>>();
  // The program the last live frame went without while the driver builds it
  // (drawsWhileBuilding); null when it drew with the program it needs.
  private awaited: { p: ResolvedPipeline; variant: ShaderVariant; builds: ProgramBuild[] } | null = null;
  private readonly carryTargets: CarryTargets;
  // The units of the link in use while forEachLink runs (DrawLink.units).
  private linkUnitsNow: ReadonlyMap<string, number> | null = null;
  // The texture each stage texture and prepass result was last bound with, by
  // uniform name: links number their units alike, and a unit holds one
  // texture, so each link's are bound again ahead of its draw (bindLinkTextures).
  private readonly linkTextures = new Map<string, WebGLTexture>();
  // The limits the planner holds each link to, and whether they were given
  // (WebGLRendererOpts.programLimits) rather than read from the GPU.
  private readonly programLimits: ShaderCost;
  private readonly programLimitsGiven: boolean;
  // WebGLRendererOpts.maxCarryRows and resultArrayBytes.
  private readonly maxCarryRows: number | undefined;
  private readonly drawsOnce: boolean;
  private readonly exportBandRows: number | undefined;
  private readonly bands: BandRows;
  private readonly resultArrayBytes: number;
  // Whether this context can draw a chain: float targets for the carry, and
  // enough draw buffers for its layers.
  private readonly maxDrawBuffers: number;
  // Extension-contributed stage uniforms (namespaced) and their live values.
  // Bindings are rebuilt whenever the stage set changes; values arrive via
  // setContributedParams (the develop store's generic param bag).
  private contributedBindings: ContributedBinding[] = [];
  private contributedParams: Record<string, unknown> = {};
  // The live transform's bindings (ResolvedPipeline.bindings), taken from the
  // pipeline on every syncPipeline: a re-registration can change a default
  // without changing the program. A transform that fell back to the built-in
  // program has no locations for them, so render() skips them.
  private transformBindings: readonly ContributedBinding[] = [];
  // Mask copies of maskable stages (mask-stage-instances.ts) the frame's masks
  // call for, and the bag the stages read with the copies' values added. Both
  // are memoized on what they're made from: the split tokens compare bags by
  // reference.
  private copiesMemo: {
    source: unknown;
    masks: readonly Mask[];
    variant: ShaderVariant;
    copies: MaskInstances;
  } | null = null;
  private frameBagMemo: {
    params: Record<string, unknown>;
    derived: Record<string, unknown>;
    copies: Record<string, unknown>;
    bag: Record<string, unknown>;
  } | null = null;
  private maskSlotBindings: MaskSlotBinding[] = [];
  /** What the stages derive from the params (setParams). */
  private derivedValues: Record<string, unknown> = {};
  // The copies the program in use was built without: with them it failed.
  private droppedCopies: string[] = [];
  private readonly maskCopyPrepassesPerFrame: number;
  // The samplers MAX_TEXTURE_IMAGE_UNITS leaves the stages past the develop
  // shader's own; a version 2 set that would pass it shares one result array.
  private readonly samplerBudget: number;
  private warnedCoverageOverflow = new Set<string>();
  // What fell below float16 on this GPU, by path: the sentence naming what loses range.
  private reducedPrecisionNotes = new Map<"prepass" | "stage-results" | "developed-copy", string>();
  // Extension stage textures: namespaced sampler bindings (rebuilt with the stage
  // set), the latest pixel data per qualified key, and the GPU textures we've
  // uploaded (cached by version so an unchanged stock isn't re-uploaded).
  private stageTextureBindings: StageTextureBinding[] = [];
  private stageTextures: Record<string, StageTextureData> = {};
  private uploadedStageTex = new Map<string, { tex: WebGLTexture; version: number }>();
  /** The photo textures stages derive per frame (TextureRequirement "photo"),
   *  kept apart from the ones setStageTextures supplies. */
  private uploadedPhotoTex = new Map<string, { tex: WebGLTexture; version: number }>();
  /** The version of each stage texture last refused for exceeding the GPU's
   *  texture limit, so each version is reported once and not every frame. */
  private oversizedStageTex = new Map<string, number>();
  /** Each atlas texture's last bake (TextureRequirement "atlas"), redone when
   *  its items or the image's size change. */
  private atlases = new Map<string, { inputs: CoverageInputs; data: StageTextureData; sig: string }>();
  private atlasVersion = 0;
  /** Each paint texture's last bake (TextureRequirement "paint"), redone when
   *  its layers or the image's size change. Versions share atlasVersion. */
  private paints = new Map<string, { inputs: CoverageInputs; baker: PaintBaker; data: StageTextureData }>();
  /** Texture data that differs from version `from` of the same key only in
   *  `box`, so a texture holding `from` takes just that box. */
  private stageTexturePatches = new WeakMap<StageTextureData, { from: number; box: PixelBox }>();
  private dummyStageTex: WebGLTexture | null = null;
  /** Which of them are array textures, a layers texture's. */
  private readonly arrayTextures = new WeakSet<WebGLTexture>();
  // The multi-pass prepass framework (prepass-runner.ts) and the stage set's prepass stages.
  private readonly prepass: PrepassRunner;
  private prepassStages: PrepassStage[] = [];
  private sourceStagesMemo: { key: string; stages: readonly PrepassStage[] } | null = null;
  private readonly redrawnSource: RedrawnSource;
  // This frame's source as the stages that redraw it left it; null while none does.
  private redrawn: Redrawn | null = null;
  // What readSource draws with.
  private sourceCopy: SourceCopy | null = null;
  // Whether the core NR block steps aside (uSkipCoreNR) for a stage that
  // replaces it, and whether it runs in place of a denoiser that can't, both
  // decided with the program in syncPipeline.
  private skipCoreNR = false;
  private coreNRStandsIn = false;
  // The stages other than core's that write the colour ahead of the detail
  // gain, and whether a contributed geometry stage may move srcUv: both decided
  // with the program in syncPipeline, for the detail gain.
  private rebuilders: readonly Rebuilder[] = [];
  private geometryWarped = false;
  private fillers: readonly Rebuilder[] = [];
  // Whether the program reads the brush atlas past the photo's edges.
  private readsBrushesPast = false;
  // Tokens for the split part of a reads-current stage's prepass signature.
  private splitTokens = new SplitTokens();
  // The drawn source's epoch, which signs its prepass results (showSource),
  // and the last epoch handed out.
  private sourceEpoch = 0;
  private sourceEpochs = 0;
  private params: DevelopParams | null = null;
  private asShotTemperature = 6500;
  private showClipping = 0;
  // Display-space colour for out-of-image pixels (crop-mode margins). Defaults to
  // the legacy neutral dark; the develop view sets it to the canvas surround.
  private outsideColor: [number, number, number] = [0.04, 0.04, 0.04];
  // Coverage-visualization overlay: -1 = off, else the mask index to tint.
  private vizMask = -1;
  private vizColor: [number, number, number] = [0.9, 0.25, 0.25];
  private vizStrength = 0.5;
  // Sharpening preview mode (Alt/Ctrl-drag): 0 = off, 1 = masking, 2 = detail, 3 = luma.
  private sharpenViz = 0;
  private hasImage = false;
  private imageWidth = 0;
  private imageHeight = 0;
  // The decoded source's size before the upload cap: a RAW's frame as decoded,
  // a bitmap's own size, a cached preview's decoded frame size (its own size
  // for an entry stored without one). Passes read it as uSourceSize to scale a
  // radius given in source pixels to their texels.
  private sourceFullWidth = 0;
  private sourceFullHeight = 0;
  // The centre of a live float decode at native resolution, or the sample
  // stored with a cached preview (3.1.0 and later); null for a bitmap, the
  // camera preview, an older cache entry, and any source on a renderer that
  // keeps none (source-sample.ts).
  private sourceSample: StoredSample | null = null;
  /** Keep the native-resolution centre of each live float decode, and the sample
   *  a cached preview was stored with, for readSourceSample (source-sample.ts).
   *  Off by default: the thumb and export renderers never answer samples, and
   *  the cut of a live decode costs a 16 MB pass. */
  keepSourceSample = false;
  /** Keep the 8-bit search image of each source for sourcePixelsData. Off by
   *  default: only the live develop renderer's owner forwards it to the window,
   *  and the others would pay a downscale on every upload for nothing. */
  keepSourcePixels = false;
  /** Keep the open photo's native luminance (setNativeFrame) and cut detail gains
   *  from it for zoomed windows. Off by default: only the live view zooms in. */
  keepNativeFrame = false;
  // The native luminance of the bound source's photo, under its source key, and
  // the gain last cut from it, which only live windowed frames of the source it
  // was cut against draw with.
  private nativeFrame: { key: string; width: number; height: number } | null = null;
  private detailGain: UploadedGain | null = null;
  // The gain the frame being drawn uses: decided in render(), null for any frame
  // but a live windowed one.
  private frameDetail: UploadedGain | null = null;
  // Whether the last live frame wanted a gain the held one doesn't serve, and the
  // requests for gains, answered by setDetailGain.
  private wantsDetail = false;
  private readonly detailAsks = new DetailAsks();
  // The native window view (window-view.ts): the window source last cut, the
  // runner that runs the prepasses on it with the main runner's pass programs,
  // the requests for windows, and the window the frame being drawn uses (null
  // for any frame but a live windowed one whose window prepasses are done).
  private windowSource: UploadedWindow | null = null;
  private windowGenerations = 0;
  private readonly windowRunner: PrepassRunner;
  private readonly windowAsks = new DetailAsks();
  private frameWindow: UploadedWindow | null = null;
  // The window a split draw is drawn over, while the window runner runs.
  private splitWindow: UploadedWindow | null = null;
  // Whether frames may run window prepasses (the view settled), whether the
  // last live frame wanted a window it didn't draw, and whether it left window
  // prepasses for the next frame.
  private windowRuns = false;
  private wantsWindow = false;
  private windowPending = false;
  // Whether the last live frame showed a view a window could serve.
  private windowViewed = false;
  // The size a windowed frame would have had without its gain, while the canvas
  // is sized for one: a probe's patch is measured in it.
  private windowBase: { w: number; h: number } | null = null;
  private maxEdge = MAX_EDGE;
  // The size of the frame the canvas was last sized for: the canvas's own, unless
  // it is drawn smaller to fit (fitCanvas).
  private frameSize = { w: 0, h: 0 };
  // Output colour space. Live develop/thumbnails stay sRGB (a no-op in the
  // shader); export sets a wider space so the encode + ICC match.
  private outSpace: ColorSpaceId = "srgb";
  // The monitor's profile (Linux, Preferences ▸ Rendering), for the live view.
  private monitorTransform: MonitorTransform | null = null;
  // The screen's own space, for version 3 frames. A frame encodes for it only
  // when the canvas can be tagged to match; an untagged canvas is read as sRGB.
  private displaySpace: DisplaySpace = "srgb";
  // The export space a soft proof previews, or null with proofing off.
  private proofSpace: ColorSpaceId | null = null;
  private readonly canTagBuffer: boolean;
  private linear = false;
  private displayReferred = false;
  private isFallbackPreview = false;
  private applyBaseCurve = false;
  // The source's camera exposure as a gain (its camera match, else its
  // maker's offset), which version 2 and later apply after the refit baseline
  // (uBaselineGain), whatever the display transform; 1 for anything else.
  private baselineGain = 1;
  // The camera match's shadows lift (Shadows slider units) for Active
  // D-Lighting and its kin, which version 2 and later apply with the camera
  // baseline, before the photo's own Shadows (uBaselineShadows); 0 for
  // anything else.
  private baselineShadows = 0;
  // Active render pipeline + stage signatures + process version + exit: compared
  // on every render to detect when another program is needed (pipeline change,
  // stage enable/disable, a photo on another process version, or a probe).
  private pipelineSig = "";
  private stageSig = "";
  private readonly newestVersion: ProcessVersion;
  private variant: ShaderVariant = V2_VARIANT;
  private programExit: ProgramExit | undefined;
  private pipelineSkipBase = false;
  private pipelineSkipShoulder = false;
  // The develop programs built so far (program-cache.ts).
  private readonly programs: ProgramCache;
  private vao: WebGLVertexArrayObject | null = null;
  private quadBuf: WebGLBuffer | null = null;
  private stageSource: () => StageSet = () => NO_STAGES;
  // The stage set with the drawing transform's pre-pass (stageList), and each
  // list a transform's frames have drawn, by what it keeps, while the set the
  // renderer was handed stays.
  private stageLists: { handed: StageSet; byKept: Map<string, { stage: ProcessingStageContribution | null; list: StageSet }> } | null = null;
  private stageListMemo: {
    source: StageSet;
    pipeline: ResolvedPipeline;
    stage: ProcessingStageContribution | null;
    /** The transform whose stages the list keeps, "" when it leaves none out. */
    kept: string;
    list: StageSet;
  } | null = null;
  // The ids of the transform pre-passes this renderer has drawn with: their
  // programs stay cached while the photo switches transforms (currentStageIds).
  private readonly prepassIds = new Set<string>();
  // The stages that patch the source and the last text of each one's values (patchOf).
  private patchMemo: {
    source: StageSet;
    stages: readonly ProcessingStageContribution[];
    sigs: Map<string, { values: unknown[]; sig: string }>;
  } | null = null;
  private pipeline: ResolvedPipeline = BUILTIN_RESOLVED;
  private derive: StageDerive | null = null;
  // syncPipeline runs every frame. Rebuilding the injection re-namespaces every
  // stage's GLSL, so it happens only when the stage source changes: the registry
  // replaces its processingStages object on every change, and setStages drops
  // the memo, so an injected array edited in place is rebuilt too. Each process
  // version and set of mask copies keeps its own build, so photos alternating
  // between them reuse each, and so does each list a transform's frames draw
  // (stageList), so photos alternating between transforms do too.
  private injectionMemo: {
    handed: StageSet;
    source: StageSet;
    built: Map<StageSet, Map<string, ProgramStages>>;
  } | null = null;
  // skipDormantStages: the ids of the stages a frame has needed, which no later
  // frame leaves out, and those the program in use was built without.
  private readonly skipDormant: boolean;
  private readonly wakeTogether: boolean;
  private readonly framesStandAlone: boolean;
  private readonly fitCanvas: boolean;
  // The size of the last frame the canvas's buffer couldn't hold, and the size it
  // is drawn at instead (fitCanvas): kept, as finding it out takes the buffer anew.
  private fitted: { frame: { w: number; h: number }; to: { w: number; h: number } } | null = null;
  private readonly drawsViewStages: boolean;
  // Whether the frame being drawn draws them (VIEW_STAGES_UNIFORM), which a split leaves off.
  private viewStagesOn = false;
  private allAwake = false;
  // Process versions whose every-stage program passed the GPU's limits since
  // the stages last changed. Version 1 keeps the full set's frozen text only
  // while that builds; past it, its dormant stages are left out as on later
  // versions, rather than quarantining stages the photo may use.
  private readonly overflowedVersions = new Set<ShaderVariant["version"]>();
  private readonly awake = new Set<string>();
  // Stages a prewarm hint named together, by id: one waking wakes the rest, so
  // the program it needs is the one the hint built.
  private readonly wakeGroups = new Map<string, ReadonlySet<string>>();
  private dormantIds: readonly string[] = [];
  // Extension stages a process version's develop program couldn't be built with,
  // by id, as "signature|variant": left out of that version's programs for the
  // renderer's life. Registered again with anything changed, a stage signs anew
  // and is tried again.
  private readonly quarantined = new Map<string, Set<string>>();
  // The ids of the stage set the last stage was quarantined from.
  private quarantinedFrom: ReadonlySet<string> = new Set();
  private readonly onStageQuarantined: ((stage: QuarantinedStage) => void) | undefined;
  // onStageBuild, which draws are reported to as well as builds.
  private readonly reportStage: ((event: StageBuildEvent) => void) | undefined;
  // The keys of the extension stages, by id, for the stage source they were read from.
  private keysMemo: { source: StageSet; keys: ReadonlyMap<string, string> } | null = null;
  // The stage draws this renderer has seen finish, as "key|cost", and the costs
  // each develop program's own draw has finished at: a draw is waited on once.
  private readonly drawnStages = new Set<string>();
  private readonly drawnPrograms = new WeakMap<WebGLProgram, Set<string>>();
  // The ids of the stages the program in use was built from.
  private programStageIds: ReadonlySet<string> = new Set();
  // The same stages, copies by their own ids, in the order the program writes them.
  private programStageList: readonly string[] = [];

  // The GPU-resident source cache (source-cache.ts).
  private readonly sources: SourceCache;
  // True while this.imageTexture is owned by the renderer (legacy setImage path)
  // rather than the cache. A cache-owned texture must not be deleted on the next
  // load or on dispose — the cache owns its lifetime.
  private imageTextureOwned = false;
  // An empty texture imageTexture points at while there is no source, so a
  // draw that binds it binds a live texture. Made once, owned by neither.
  private readonly noSource: WebGLTexture;
  // Viewport window into the displayed image (null = whole frame). When set, the
  // output canvas is sized to roiOut and only the window is rendered at that
  // resolution (crisp zoom). See setViewport.
  private roi: { x: number; y: number; w: number; h: number } | null = null;
  private roiOut: { w: number; h: number } | null = null;

  constructor(canvas: RenderCanvas, opts?: WebGLRendererOpts) {
    const gl = canvas.getContext("webgl2", {
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
      // The frame is one quad: there are no edges to smooth, and no depth.
      ...(opts?.drawsOnce ? { antialias: false, depth: false } : {}),
    }) as WebGL2RenderingContext | null;
    if (!gl) {
      throw new Error("WebGL2 not supported");
    }
    this.canvas = canvas;
    this.gl = gl;
    this.canTagBuffer = "drawingBufferColorSpace" in gl;
    const stages = opts?.stages;
    if (stages) this.stageSource = typeof stages === "function" ? stages : () => stages;
    if (opts?.pipeline) this.pipeline = opts.pipeline;
    if (opts?.derive) this.derive = opts.derive;
    this.newestVersion = opts?.processVersionCap ?? CURRENT_PROCESS_VERSION;
    this.maskCopyPrepassesPerFrame = opts?.maskCopyPrepassesPerFrame ?? Infinity;
    this.onStageQuarantined = opts?.onStageQuarantined;
    this.skipDormant = opts?.skipDormantStages ?? false;
    this.wakeTogether = opts?.wakeTogether ?? false;
    this.framesStandAlone = opts?.framesStandAlone ?? false;
    this.drawsViewStages = opts?.drawsViewStages ?? false;
    this.fitCanvas = opts?.fitCanvas ?? false;

    const caps = readCaps(gl, { norm16: opts?.highBitDepth ?? true });
    this.caps = caps;
    this.patchedSource = new PatchedSource(gl, caps, (note) => {
      if (note) this.noteReducedPrecision("developed-copy", note);
      else this.reducedPrecisionNotes.delete("developed-copy");
    });
    this.samplerBudget = caps.textureUnits - DEVELOP_SAMPLERS;
    this.programLimits = opts?.programLimits ?? { samplers: caps.textureUnits, rows: caps.fragmentUniformVectors };
    this.programLimitsGiven = opts?.programLimits !== undefined;
    this.drawsOnce = opts?.drawsOnce ?? false;
    this.exportBandRows = opts?.exportBandRows;
    this.maxCarryRows = opts?.maxCarryRows;
    this.bands = new BandRows(gl, (vs, fs) => createProgram(gl, vs, fs, "a band trial"));
    this.resultArrayBytes = opts?.resultArrayBytes ?? RESULT_ARRAY_BYTES;
    this.maxDrawBuffers = gl.getParameter(gl.MAX_DRAW_BUFFERS);
    this.carryTargets = new CarryTargets(gl);
    this.sources = new SourceCache(gl);
    this.reportStage = opts?.onStageBuild;
    this.confirmDraws(opts?.confirmedDraws ?? []);
    const builds = opts?.onStageBuild ? this.stageBuilds(opts.onStageBuild) : undefined;
    this.programs = new ProgramCache(gl, MAX_PROGRAMS, builds);
    this.readback = new Readback(gl, caps.colorBufferFloat, (vs, fs) => createProgram(gl, vs, fs, "a readback program"));
    this.readback.drawFrame = (fbo, w, h) => this.redrawBound(fbo, w, h);
    this.prepass = new PrepassRunner(gl, caps.colorBufferFloat, {
      drawSplit: (index, srcTex, applyRetouch, target) => this.drawSplit(index, srcTex, applyRetouch, target),
      note: (path, note) => this.noteReducedPrecision(path, note),
      builds,
      draws: opts?.onStageBuild ? this.stageDraws(opts.onStageBuild) : undefined,
    }, { checkpoints: opts?.keepPassCheckpoints ?? false, dropsWorking: this.drawsOnce });
    this.windowRunner = new PrepassRunner(gl, caps.colorBufferFloat, {
      drawSplit: (index, srcTex, applyRetouch, target) => this.drawSplit(index, srcTex, applyRetouch, target),
      note: (path, note) => this.noteReducedPrecision(path, note),
      builds,
      draws: opts?.onStageBuild ? this.stageDraws(opts.onStageBuild) : undefined,
    }, { programs: this.prepass.programs });
    this.redrawnSource = new RedrawnSource(gl, caps, new PrepassRunner(gl, caps.colorBufferFloat, {
      drawSplit: () => {
        throw new Error("a stage that redraws the source reads nothing a split draws");
      },
      note: (path, note) => this.noteReducedPrecision(path, note),
      builds,
      draws: opts?.onStageBuild ? this.stageDraws(opts.onStageBuild) : undefined,
    }, { dropsWorking: true }));

    this.setupQuad();

    this.noSource = createSourceTexture(gl);
    this.imageTexture = this.noSource;
    this.maskTexture = created(gl.createTexture());
    this.initCoverageTexture(this.maskTexture);
  }

  // Whether float colour buffers are renderable (EXT_color_buffer_float). This one
  // flag governs the entire pipeline's working precision: when false, every
  // intermediate (ping-pong targets, histogram readback) is RGBA8, so even a
  // 16-bit source is crushed to 8 bits at the first pass and any tonal stretch
  // bands. Surfaced to the UI as a diagnostic.
  get colorBufferFloat(): boolean {
    return this.caps.colorBufferFloat;
  }

  /** The intermediates that fell below float16 on this GPU, each as a sentence naming
   *  what loses range. Empty while everything runs at full precision. */
  reducedPrecision(): string[] {
    return [...this.reducedPrecisionNotes.values()];
  }

  // Warns when a path first falls back, or falls back further; a path already at that note stays quiet.
  private noteReducedPrecision(
    path: "prepass" | "stage-results" | "developed-copy",
    note: string,
  ): void {
    if (this.reducedPrecisionNotes.get(path) === note) return;
    this.reducedPrecisionNotes.set(path, note);
    console.warn(`[render] ${note}`);
  }

  /** Cumulative split and pass draws since construction. */
  get renderDrawCounts(): { readonly split: number; readonly pass: number } {
    return this.prepass.drawCounts;
  }

  /** How many times the stages that redraw the source did so, since construction. */
  get sourceRedraws(): number {
    return this.redrawnSource.redraws;
  }

  /** The stages the last frame was drawn without: prepass stages that were
   *  active but had no texture unit left for their result (their inline glsl
   *  read another's), and mask copies a program couldn't be built with. */
  get overflowedStages(): readonly string[] {
    const overflowed = [...this.redrawnSource.drawnWithout, ...this.prepass.overflowedStages];
    return this.droppedCopies.length > 0 ? [...overflowed, ...this.droppedCopies] : overflowed;
  }

  /** Those of overflowedStages that went without for the frame's size: the
   *  GPU refused a target or result layer of that size for them. The rest ran
   *  out of texture units, or are mask copies a program couldn't hold: too
   *  many effects at once, whatever the size. */
  get overflowedForSize(): readonly string[] {
    return [...this.redrawnSource.drawnWithout, ...this.prepass.refusedStages];
  }

  /** The extension stages the last frame was drawn without that its params call
   *  for: those quarantined from its program, bar one whose dormantWhen holds on
   *  its params or a view-only one it doesn't draw, and overflowedStages. A
   *  stage without a dormantWhen rule is always called for. */
  get stagesDrawnWithout(): readonly string[] {
    const overflowed = this.overflowedStages;
    if (this.quarantined.size === 0) return overflowed;
    const vk = variantKey(this.variant);
    const bag = this.frameBag();
    const missed = this.currentStages().filter((s) => {
      if (!this.quarantined.get(s.id)?.has(`${stageSignature(s)}|${vk}`)) return false;
      if (isBuiltInStage(s) || isTransformPrepass(s)) return false;
      if (s.viewOnly === true && !this.drawsViewStages) return false;
      const rule = dormantRule(s);
      return rule === null || !isDormant(rule, bag);
    });
    return missed.length > 0 ? [...missed.map((s) => s.id), ...overflowed] : overflowed;
  }

  /** Whether the last frame put off a mask copy's prepass (maskCopyPrepassesPerFrame):
   *  another frame of the same params finishes it. */
  get prepassPending(): boolean {
    return this.prepass.copiesPutOff || this.windowPending;
  }

  /** How many programs the last frame was drawn with: 1, or the links of a
   *  stage set past the shader's limits (program-chain.ts). */
  get programLinks(): number {
    return Math.max(1, this.links.length);
  }

  /** The stages the program in use holds, in the order it writes them, each mask
   *  copy by its own id ("{stageId}@{n}"). */
  get programStages(): readonly string[] {
    return this.programStageList;
  }

  /** The stages, each mask copy after its stage, the program in use was built
   *  without because they were dormant (skipDormantStages). */
  get dormantStages(): readonly string[] {
    return this.dormantIds;
  }

  /** The stages this renderer's frames have needed, or it was handed
   *  (skipDormantStages): what another renderer drawing the same photo takes
   *  to build the same program. */
  get awakeStages(): readonly string[] {
    return [...this.awake];
  }

  /** Takes `stageIds` as needed from now on, as a frame needing them would. */
  wakeStages(stageIds: readonly string[]): void {
    for (const id of stageIds) this.awake.add(id);
  }

  /** Puts every stage in, until the stages change: for a frame that must be
   *  drawn by the full program whatever its values. */
  wakeAllStages(): void {
    this.allAwake = true;
  }

  private get imageAspect(): number {
    return this.imageHeight > 0 ? this.imageWidth / this.imageHeight : 1;
  }

  // 1x1 transparent default so a coverage sampler is always valid even with no
  // brush items present.
  private initCoverageTexture(tex: WebGLTexture) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    setSampling(gl, gl.TEXTURE_2D, gl.LINEAR);
    gl.texImage2D(
      gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
      new Uint8Array([0, 0, 0, 0]),
    );
  }

  // Rebake the coverage atlas, and upload the pixels the bake changed: the
  // texture holds the baker's last result, each of which is uploaded. Returns
  // the channel map.
  private updateCoverageTexture(tex: WebGLTexture, items: CoverageItem[], filled: boolean): Record<string, number> {
    const aspect = this.imageAspect;
    const baked = this.maskBaker.bake(items, aspect, filled ? strokesReachPast(items, aspect) : 0);
    const gl = this.gl;
    // With no channel mapped, the texture still holds the empty pixel it was
    // created or last cleared with.
    if (!baked && Object.keys(this.maskChannelOf).length === 0) return {};
    if (!baked) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(
        gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
        new Uint8Array([0, 0, 0, 0]),
      );
      return {};
    }
    if (baked.changed) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      uploadRgba8(gl, baked.data, baked.size, baked.size, baked.changed);
    }
    return baked.channelOf;
  }

  // Brush coverage comes from brush COMPONENTS across all masks plus the
  // coverage-kind textures extension stages paint into the bag; the atlas packs
  // up to four into RGBA, the photo's own brushes first. Keyed by component id
  // or qualified texture key. The bake is skipped unless a dab array or bag
  // value was replaced, so callers replace them rather than editing them.
  // A bake that throws is tried again by the next call, whatever changed.
  // Where a stage fills the frame past the photo's edges and the program reads
  // brushes there, the strokes that go on past them are in it too.
  private updateMaskTexture(masks: Mask[]) {
    const filled = this.readsBrushesPast && rebuildsSource(this.fillers, this.prepassStages, this.frameBag());
    const keys = this.coverageKeys();
    const brushes: CoverageItem[] = [];
    for (const m of masks) {
      for (const c of m.components) {
        if (c.kind === "brush" && c.brush) brushes.push({ id: c.id, dabs: c.brush.dabs });
      }
    }
    const inputs = [
      this.imageWidth,
      this.imageHeight,
      this.stageTextureBindings,
      brushTipsGeneration(),
      filled,
      ...brushes.flatMap((b) => [b.id, b.dabs]),
      ...keys.map((k) => this.contributedParams[k]),
    ];
    this.maskInputs.bakeIfChanged(inputs, () => {
      const items = [...brushes];
      const painted = coverageItemsFromBag(keys, this.contributedParams);
      items.push(...painted);
      const channelOf = this.updateCoverageTexture(this.maskTexture, items, filled);
      this.maskChannelOf = channelOf;
      for (const it of painted) {
        if (it.id in channelOf || this.warnedCoverageOverflow.has(it.id)) continue;
        this.warnedCoverageOverflow.add(it.id);
        console.warn(
          `[render] coverage texture '${it.id}' does not fit the ${MAX_BRUSH_MASKS}-channel ` +
            `brush atlas and will read as unpainted.`,
        );
      }
    });
  }

  /** The stages that patch the source (ProcessingStageContribution `patch`):
   *  whether one does this frame, any of its `active` counts above zero, and
   *  a signature of every value they bind, their atlases by their bakes. */
  private patchOf(bag: Record<string, unknown>): { active: boolean; sig: string } {
    const source = this.stageList();
    let memo = this.patchMemo;
    if (memo?.source !== source) {
      memo = { source, stages: this.currentStages().filter((s) => s.patch && writesRawNames(s)), sigs: new Map() };
      this.patchMemo = memo;
    }
    let active = false;
    const parts: string[] = [];
    for (const s of memo.stages) {
      for (const key of s.patch!.active) {
        const v = bag[`${s.id}.${key}`];
        if (typeof v === "number" && v > 0) active = true;
      }
      // A bag value is replaced, never edited, so the same value is the same text.
      const values = s.uniforms.map((u) => bag[`${s.id}.${u.key}`]);
      const held = memo.sigs.get(s.id);
      if (held && held.values.length === values.length && held.values.every((v, i) => Object.is(v, values[i]))) {
        parts.push(held.sig);
      } else {
        const sig = values.map((v) => JSON.stringify(v ?? null)).join("|");
        memo.sigs.set(s.id, { values, sig });
        parts.push(sig);
      }
      for (const t of s.textures ?? []) {
        if (t.kind === "atlas") parts.push(this.atlas(`${s.id}.${t.key}`, bag[`${s.id}.${t.key}`]).sig);
      }
    }
    return { active, sig: parts.join("|") };
  }

  /** The stages that redraw the source (redrawsSource), as this stage set and
   *  the quarantine leave them. */
  private sourceStages(): readonly PrepassStage[] {
    const stages = this.stagesFor(this.variant).filter(redrawsSource);
    const key = stages.map(stageKey).join("|");
    if (this.sourceStagesMemo?.key !== key) this.sourceStagesMemo = { key, stages: buildSourceStages(stages) };
    return this.sourceStagesMemo.stages;
  }

  /** Whether this frame develops from a copy of the source with something drawn
   *  into it, which the native frame under it lacks. */
  private repaintsSource(bag: Readonly<Record<string, unknown>>): boolean {
    if (this.patchOf(bag).active) return true;
    return this.redrawnSource.atWork(this.sourceStages(), { bag, viewStages: false }).length > 0;
  }

  /** Has the stages that redraw the source draw this frame's (redrawn). False
   *  when one failed to and is quarantined, so the frame starts again. */
  private redrawSource(p: DevelopParams): boolean {
    const stages = this.sourceStages();
    if (stages.length === 0) {
      this.redrawn = null;
      return true;
    }
    const size = { w: this.imageWidth, h: this.imageHeight };
    this.redrawn = this.redrawnSource.redraw(stages, {
      ...this.prepassFrame(this.imageTexture, size, `e${this.sourceEpoch}`, false, p, false),
      // Their passes read and write the texels as they are stored.
      linear: this.linear || this.isFallbackPreview,
      isFallbackPreview: false,
      baseCurve: 0,
    });
    return !this.quarantineFailedPasses(this.redrawnSource.failures);
  }

  /** What the frame develops from: the bound source, or its copy as the stages
   *  that redraw it left it. */
  private get developSource(): { tex: WebGLTexture; size: { w: number; h: number }; sig: string } {
    const r = this.redrawn;
    return r
      ? { tex: r.tex, size: { w: r.w, h: r.h }, sig: `e${this.sourceEpoch}|r${r.sig}` }
      : { tex: this.imageTexture, size: { w: this.imageWidth, h: this.imageHeight }, sig: `e${this.sourceEpoch}` };
  }

  /** The source this frame develops from, the part of it `rect` covers (source
   *  UV), as floats at most `maxEdge` on the long edge and never enlarged: the
   *  texels as they are stored, rows from the top. Null with no source or no
   *  float render targets. */
  readSource(rect: Readonly<FrameRect>, maxEdge: number): SourceRead | null {
    if (!this.hasImage || !this.params || !this.caps.colorBufferFloat) return null;
    const { tex, size } = this.developSource;
    const { width, height } = measureSize(rect.w * size.w, rect.h * size.h, maxEdge);
    const gl = this.gl;
    const copy = (this.sourceCopy ??= sourceCopyProgram(gl));
    const data = this.readback.floatPixels(width, height, gl.RGBA32F, (fbo) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, width, height);
      copy.draw(tex, rect);
    });
    this.bindFrameState();
    if (!data) return null;
    return { data, width, height, linear: this.linear || this.isFallbackPreview, finalSource: !this.isFallbackPreview };
  }

  /** The atlas texture `qk` baked from `value`'s items for this image: the
   *  last bake while neither changed. */
  private atlas(qk: string, value: unknown): { data: StageTextureData; sig: string } {
    let entry = this.atlases.get(qk);
    if (!entry) {
      entry = {
        inputs: new CoverageInputs(),
        data: this.emptyPaint(),
        sig: "",
      };
      this.atlases.set(qk, entry);
    }
    const held = entry;
    // derive hands over a new list each time; each stroke's dabs are the edit's own.
    const items = atlasItems(value);
    const inputs = [this.imageWidth, this.imageHeight, brushTipsGeneration(), ...items.flatMap((i) => [i.id, i.dabs])];
    held.inputs.bakeIfChanged(inputs, () => {
      const aspect = this.imageAspect;
      const sig = coverageSignature(items, aspect);
      if (sig === held.sig) return;
      const baked = bakeCoverage(items, aspect);
      held.sig = sig;
      held.data = baked
        ? { data: baked.data, width: baked.size, height: baked.size, format: "rgba8", version: ++this.atlasVersion }
        : this.emptyPaint();
    });
    return held;
  }

  /** The paint texture `qk` baked from `value`'s layers for this image: the
   *  last bake while neither changed. Where a stage fills the frame past the
   *  photo's edges (`filled`), the strokes that go on there are in it too. */
  private paint(qk: string, value: unknown, filled: boolean): StageTextureData {
    let entry = this.paints.get(qk);
    if (!entry) {
      entry = { inputs: new CoverageInputs(), baker: new PaintBaker(), data: this.emptyPaint() };
      this.paints.set(qk, entry);
    }
    const held = entry;
    held.inputs.bakeIfChanged([this.imageWidth, this.imageHeight, brushTipsGeneration(), value, filled], () => {
      const aspect = this.imageAspect;
      const layers = paintLayersFromValue(value);
      const baked = held.baker.bake(layers, aspect, filled ? strokesReachPast(layers, aspect) : 0);
      if (baked && !baked.changed) return;
      const from = held.data.version;
      held.data = baked
        ? { data: baked.data, width: baked.size, height: baked.size, format: "rgba8", version: ++this.atlasVersion }
        : this.emptyPaint();
      const box = baked?.changed;
      if (box && (box.w < baked.size || box.h < baked.size)) this.stageTexturePatches.set(held.data, { from, box });
    });
    return held.data;
  }

  private emptyPaint(): StageTextureData {
    return { data: new Uint8Array(4), width: 1, height: 1, format: "rgba8", version: ++this.atlasVersion };
  }

  private coverageKeys(): string[] {
    return this.stageTextureBindings
      .filter((b) => b.kind === "coverage")
      .map((b) => b.qualifiedKey);
  }

  private setupQuad() {
    const gl = this.gl;
    // pos.xy, uv.xy -- two triangles covering the viewport. Attribute
    // locations are pinned (bindAttribLocation), so this one VAO serves every
    // pipeline program — created once, never rebuilt.
    const data = new Float32Array([
      -1, -1, 0, 0, 1, -1, 1, 0, -1, 1, 0, 1, -1, 1, 0, 1, 1, -1, 1, 0, 1, 1, 1,
      1,
    ]);
    const vao = gl.createVertexArray();
    this.vao = vao;
    gl.bindVertexArray(vao);
    const buffer = gl.createBuffer();
    this.quadBuf = buffer;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(ATTR_POS);
    gl.vertexAttribPointer(ATTR_POS, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(ATTR_UV);
    gl.vertexAttribPointer(ATTR_UV, 2, gl.FLOAT, false, 16, 8);
  }

  /** Largest edge this GL context can hold in a single texture. Callers that
   *  size full-resolution uploads (export at "Original") must stay under it —
   *  an oversized texImage2D fails and the frame renders black. */
  get maxTextureEdge(): number {
    return this.caps.maxTextureSize;
  }

  /** Whether the canvas's own buffer is as large as the canvas, which is sized for
   *  the current frame. Chromium gives a large canvas a smaller buffer without a
   *  word (at most 5760² pixels, about 33 MP), and a frame drawn into it is cut
   *  off at its edges. Ask before drawing a frame that is owed at its size, and
   *  draw one it doesn't hold beside it (frameCodes). */
  get canvasHoldsFrame(): boolean {
    if (this.offCanvas) return false;
    return this.gl.drawingBufferWidth >= this.canvas.width && this.gl.drawingBufferHeight >= this.canvas.height;
  }

  /** Whether the GL context is lost: every frame drawn since reads back blank. */
  get contextLost(): boolean {
    return this.gl.isContextLost();
  }

  /** Whether the graphics card ran out of memory since this was last asked. What
   *  was drawn meanwhile is undefined: black, or missing a part. A target refused
   *  to a stage, which overflowedStages tells of, doesn't count. */
  ranOutOfMemory(): boolean {
    return ranOutOfMemory(this.gl);
  }

  setImage(
    image: SourceImage,
    maxEdge: number = MAX_EDGE,
    isFallbackPreview = false,
    // Opt-in (thumb renderer only): cap a cached float16 source to maxEdge. It
    // otherwise uploads at its stored size (already bounded by the cache's own
    // edge preference) so the main renderer keeps full-res zoom detail; for
    // thumbnails that wastes GPU memory.
    capFloat16 = false,
  ) {
    // A texture of the renderer's own is freed before the upload, so it and
    // the new one never sit on the GPU together.
    this.releaseSource();
    this.adoptSource(this.buildSource(image, maxEdge, isFallbackPreview, capFloat16));
  }

  /** setImage for an export. A cached preview is averaged down to `sourceEdge` by
   *  exact areas first, as a larger decode is before it gets here (area-average.ts),
   *  so the frame samples either one to one: minified through its mips, the export
   *  came out a third softer from the cache than from a decode. The frame's long
   *  edge is at most `outputEdge`, smaller than the source's where a crop is drawn. */
  setExportImage(image: SourceImage, sourceEdge: number, outputEdge: number, isFallbackPreview: boolean): void {
    this.releaseSource();
    const source = "kind" in image && image.kind === "float16" ? this.averagedSource(image, sourceEdge) : image;
    this.adoptSource({ ...this.buildSource(source, sourceEdge, isFallbackPreview, true), maxEdge: outputEdge });
  }

  /** Frees what the last frame was drawn from and with, of the size of its photo: the
   *  source, and its passes' results. The next photo needs the memory to be decoded,
   *  long before it replaces them. Draws nothing until the next source. */
  releaseFrame(): void {
    this.releaseSource();
    this.patchedSource.dispose();
    this.prepass.releaseResults();
    this.carryTargets.release();
  }

  private averagedSource(image: Float16Source, maxEdge: number): SourceImage | AveragedSource {
    const { data, width, height } = image;
    const scale = Math.min(maxEdge, this.maxTextureEdge) / Math.max(width, height);
    if (scale >= 1) return image;
    const size = { w: Math.max(1, Math.round(width * scale)), h: Math.max(1, Math.round(height * scale)) };
    const fits = Math.max(width, height) <= this.maxTextureEdge;
    const averaged = fits ? this.readback.averagedHalves(data, { w: width, h: height }, size) : null;
    if (this.program) this.gl.useProgram(this.program);
    return {
      ...image,
      ...(averaged ? { data: averaged, width: size.w, height: size.h } : averageFrame({ data, width, height, maxEdge: Math.max(size.w, size.h) })),
      fullWidth: image.fullWidth ?? width,
      fullHeight: image.fullHeight ?? height,
    };
  }

  // Uploads `image` into a texture of its own and returns it with the state it
  // is drawn with, under an epoch of its own. Nothing drawn changes: no source
  // epoch, canvas size or texture binding, so a neighbour decoded ahead leaves
  // the open photo and its prepass results as they were.
  private buildSource(
    image: SourceImage | AveragedSource,
    maxEdge: number,
    isFallbackPreview: boolean,
    capFloat16: boolean,
  ): UploadedSource {
    const gl = this.gl;
    const bound: WebGLTexture | null = gl.getParameter(gl.TEXTURE_BINDING_2D);
    let tex = createSourceTexture(gl);
    // An error left by earlier work isn't this upload's.
    drainErrors(gl);
    const upload = (): Omit<UploadedSource, "tex" | "epoch"> =>
      "kind" in image
        ? this.uploadLinear(image, maxEdge, isFallbackPreview, capFloat16)
        : this.uploadBitmap(image, maxEdge, isFallbackPreview);
    try {
      let source: Omit<UploadedSource, "tex" | "epoch">;
      try {
        source = upload();
      } catch (err) {
        // ANGLE on Direct3D 11 now and then refuses an upload with
        // INVALID_VALUE right after a long program build, and takes it made
        // again into a fresh texture. Out of memory stays a failure.
        if (!(err instanceof SourceUploadError) || err.outOfMemory) throw err;
        console.warn(`[renderer] ${err.message}; uploading it again`);
        gl.deleteTexture(tex);
        tex = createSourceTexture(gl);
        drainErrors(gl);
        source = upload();
      }
      return { tex, ...source, epoch: ++this.sourceEpochs };
    } catch (err) {
      gl.deleteTexture(tex);
      throw err;
    } finally {
      gl.bindTexture(gl.TEXTURE_2D, bound);
    }
  }

  // Linear float (RAW) path — upload as RGBA16F so the develop pipeline keeps
  // ~10-bit precision AND real HDR headroom. The previous code quantized to 8-bit
  // sRGB (mipmaps need a filterable+renderable format), which meant a +5 exposure
  // (×32) stretched ~50 code values across the bright sky into visible bands, and
  // because R/G/B quantize independently their ratios stepped → rainbow posterizing.
  // 16-bit float removes that. WebGL2 can't generateMipmap on RGBA16F without
  // float colour buffers, so the mip chain for the local-contrast taps is built
  // by hand.
  //
  // A cached develop preview (float16) holds the same scene-linear values as
  // half floats, so it rides this path too and renders like the fresh decode.
  // Its halves are uploaded and searched as they are unless the cap shrinks it.
  // A non-RAW photo read through its input profile comes as halves too, but
  // display-referred: already toned, and as large as its file, so it is capped
  // like a live decode and takes no base curve, baseline or sample.
  private uploadLinear(
    image: LinearImage | Float16Source | AveragedSource,
    maxEdge: number,
    isFallbackPreview: boolean,
    capFloat16: boolean,
  ): Omit<UploadedSource, "tex" | "epoch"> {
    const gl = this.gl;
    const displayReferred = image.kind === "float16" && image.displayReferred === true;
    const fromCache = image.kind === "float16" && !displayReferred;
    // Bound the working texture to the develop cap. The live RAW decode is
    // full sensor resolution; uploading it whole (plus the hand-built mip
    // chain and heal pass) is what exhausted memory on low-RAM machines. The
    // cached preview is already bounded by the cache's edge preference, so
    // only the GL texture limit applies unless capFloat16 asks for maxEdge.
    // Either way the texture limit bounds it: a VM driver's can sit below
    // the develop cap.
    const cap = fromCache && !capFloat16 ? this.maxTextureEdge : Math.min(maxEdge, this.maxTextureEdge);
    const fimg =
      image.data instanceof Uint16Array
        ? capHalfToEdge(image.data, image.width, image.height, cap)
        : capFloatToEdge(image.data, image.width, image.height, cap);
    const fallback = image.kind === "float16" ? false : (image.isFallbackPreview ?? isFallbackPreview);
    uploadFloatMips(gl, fimg.data, fimg.width, fimg.height);
    this.checkSourceUpload();
    return {
      width: fimg.width,
      height: fimg.height,
      // Texture holds true linear scene values, so the shader must NOT sRGB-decode.
      linear: true,
      displayReferred,
      // Real full-res RAW decode (not the pseudo-linear JPEG fallback) renders
      // scene-linear and flat; add the default tone curve to match other views.
      applyBaseCurve: !fallback && !displayReferred,
      baselineGain: displayReferred ? 1 : 2 ** (image.baselineExposure ?? 0),
      baselineShadows: displayReferred ? 0 : (image.baselineShadows ?? 0),
      isFallbackPreview: fallback,
      fullWidth: image.kind === "float16" ? image.fullWidth ?? image.width : image.width,
      fullHeight: image.kind === "float16" ? image.fullHeight ?? image.height : image.height,
      // The sample is the sensor's own pixels: cut here from a live decode, or
      // kept in the cache entry beside the preview (3.1.0 and later; an older
      // entry has none). The camera preview is a JPEG and has none either. Only
      // a renderer asked to keep it pays for it.
      sample:
        !this.keepSourceSample || fallback || displayReferred
          ? null
          : image.kind === "float16"
            ? image.sample ?? null
            : this.cutSampleOrSkip(image.data, image.width, image.height),
      // The search image stays 8-bit sRGB (its own pipeline).
      fill: this.keepSourcePixels ? sourcePixelsFromLinear(fimg.data, fimg.width, fimg.height, FILL_EDGE) : null,
      maxEdge,
    };
  }

  // 8-bit sRGB bitmap path. Cap the upload to the develop edge (and never
  // above the GL max texture size) so an oversized bitmap can't fail
  // texImage2D into a black frame — the float path caps the same way.
  private uploadBitmap(image: ImageBitmap, maxEdge: number, isFallbackPreview: boolean): Omit<UploadedSource, "tex" | "epoch"> {
    const gl = this.gl;
    const cap = Math.min(maxEdge, this.maxTextureEdge);
    const capped = capDrawableToEdge(image, image.width, image.height, cap);
    // Orientation is handled by the vertex shader (V flip). Do NOT use
    // UNPACK_FLIP_Y_WEBGL: it is unreliable for ImageBitmap sources.
    gl.texImage2D(
      gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, capped.source,
    );
    const fill = this.keepSourcePixels ? downsampleDrawable(image, image.width, image.height) : null;
    // Mip chain for the local-contrast blurs (Texture/Clarity/Dehaze); the
    // float path supplies its own by hand.
    gl.generateMipmap(gl.TEXTURE_2D);
    this.checkSourceUpload();
    return {
      width: capped.width,
      height: capped.height,
      linear: false,
      displayReferred: false,
      // Camera-rendered bitmaps already carry a tone curve.
      applyBaseCurve: false,
      baselineGain: 1,
      baselineShadows: 0,
      isFallbackPreview,
      fullWidth: image.width,
      fullHeight: image.height,
      sample: null,
      fill,
      maxEdge,
    };
  }

  // A refused upload (out of memory, say) leaves an incomplete texture that
  // samples black, so it fails the source instead.
  private checkSourceUpload(): void {
    const gl = this.gl;
    const error = gl.getError();
    if (error === gl.NO_ERROR) return;
    drainErrors(gl);
    throw new SourceUploadError(error, error === gl.OUT_OF_MEMORY);
  }

  // Draws nothing until the next source. A texture of the renderer's own is
  // freed; a cached one stays with the cache.
  private releaseSource(): void {
    if (this.imageTextureOwned) this.gl.deleteTexture(this.imageTexture);
    this.imageTexture = this.noSource;
    this.imageTextureOwned = false;
    this.sources.unbind();
    this.hasImage = false;
    this.dropDetailGain();
  }

  // Draws `source` from a texture the renderer owns, held under no key.
  private adoptSource(source: UploadedSource): void {
    if (this.imageTextureOwned) this.gl.deleteTexture(this.imageTexture);
    this.imageTexture = source.tex;
    this.imageTextureOwned = true;
    this.sources.unbind();
    this.showSource(source, source.maxEdge);
  }

  // Draws from now on with `source`'s texture and state, under `maxEdge`.
  private showSource(source: UploadedSource, maxEdge: number): void {
    // The same source shown again keeps its epoch, so its prepass results stay
    // cache hits. Coming back to it from another takes a fresh one: results
    // dropped in between (a shared-array layer, say) may still carry its old
    // signature.
    if (source.epoch !== this.sourceEpoch) source.epoch = ++this.sourceEpochs;
    this.sourceEpoch = source.epoch;
    this.imageWidth = source.width;
    this.imageHeight = source.height;
    this.maxEdge = maxEdge;
    this.linear = source.linear;
    this.displayReferred = source.displayReferred;
    this.applyBaseCurve = source.applyBaseCurve;
    this.baselineGain = source.baselineGain;
    this.baselineShadows = source.baselineShadows;
    this.isFallbackPreview = source.isFallbackPreview;
    this.sourceFullWidth = source.fullWidth;
    this.sourceFullHeight = source.fullHeight;
    this.sourceSample = source.sample;
    this.fill = source.fill;
    this.hasImage = true;
    // A gain was cut against the source it was drawn with, so any source shown,
    // the same one bound again included, needs a new cut. The native frame stays
    // while its key is bound and it still fits the source.
    this.dropDetailGain();
    const held = this.nativeFrame;
    if (held && (held.key !== this.sources.bound || !this.fitsNativeFrame(held))) this.nativeFrame = null;
    this.resize();
  }

  // ── Dynamic detail ─────────────────────────────────────────────────────

  /** Keep the size of the native frame of the photo whose source is bound under
   *  `key`, for the detail gains asked for zoomed windows (requestDetail); the
   *  frame itself is held and cut elsewhere. True when kept. Whatever was held
   *  goes first. Refused, with none kept, on a renderer that keeps none
   *  (keepNativeFrame), for a key other than the bound source's, a source that
   *  isn't a linear decode (a bitmap, the camera preview, a display-referred
   *  photo), and a frame over NATIVE_FRAME_MAX_PIXELS, no larger than the
   *  source on both axes, or one the source isn't the box-averaged copy of. */
  setNativeFrame(key: string, size: { width: number; height: number }): boolean {
    this.clearNativeFrame();
    if (!this.keepNativeFrame || key !== this.sources.bound || !this.fitsNativeFrame(size)) return false;
    this.nativeFrame = { key, width: size.width, height: size.height };
    return true;
  }

  /** Lets go of the native frame and any gain cut from it. */
  clearNativeFrame(): void {
    this.nativeFrame = null;
    this.dropDetailGain();
  }

  /** True while a native frame is kept for the bound source. */
  get hasNativeFrame(): boolean {
    return this.nativeFrame !== null;
  }

  /** Whether the last live frame wanted a detail gain the held one doesn't
   *  serve and none is asked for yet: a requestDetail now would ask. */
  get detailWanted(): boolean {
    return this.wantsDetail;
  }

  /** The cut the live view wants of the native frame, under a new request
   *  number, when the held gain doesn't serve it: null when it wants none, when
   *  the same cut is already asked for, or when one like it came to nothing. A
   *  newer request makes the answers to the ones before it go unheard. */
  requestDetail(): DetailRequest | null {
    const held = this.nativeFrame;
    const view = this.detailViewNow();
    if (!held || !view) return null;
    const base = { width: this.imageWidth, height: this.imageHeight };
    if (this.detailGain && gainCovers(this.detailGain, view, this.sourceEpoch, base, held)) return null;
    const request = this.detailAsks.ask(this.cutSignature(view), this.sourceEpoch);
    if (request === null) return null;
    this.wantsDetail = false;
    const { outW, outH } = cutSize(view, base, held, this.caps.maxTextureSize);
    return { request, key: held.key, rect: view.cut, outW, outH, baseW: base.width, baseH: base.height };
  }

  /** The answer to detail request `request`: taken only for the newest request,
   *  while the source it was asked against is still drawn. True when the gain
   *  was uploaded, which the next frame draws with. Null, or a gain that can't
   *  be uploaded, is a cut that came to nothing: it isn't asked for again. */
  setDetailGain(request: number, gain: DetailGain | null): boolean {
    if (!this.nativeFrame) return false;
    const signature = this.detailAsks.answer(request, this.sourceEpoch);
    if (signature === null) return false;
    if (!gain || !this.uploadDetailGain(gain)) {
      this.detailAsks.refuse(signature);
      return false;
    }
    return true;
  }

  private cutSignature(view: DetailView): string {
    const { cut, need } = view;
    return `${this.sourceEpoch}|${cut.x}|${cut.y}|${cut.w}|${cut.h}|${need}`;
  }

  // The source has to be what averaging the frame down by boxes gives: its size
  // within a pixel of the frame's scaled on either axis.
  private fitsNativeFrame(size: { width: number; height: number }): boolean {
    const { width, height } = size;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) return false;
    if (width * height > NATIVE_FRAME_MAX_PIXELS) return false;
    if (!this.hasImage || !this.linear || this.isFallbackPreview || this.displayReferred) return false;
    const baseW = this.imageWidth;
    const baseH = this.imageHeight;
    if (width <= baseW || height <= baseH) return false;
    return (
      Math.abs(Math.round((width * baseH) / height) - baseW) <= 1 &&
      Math.abs(Math.round((height * baseW) / width) - baseH) <= 1
    );
  }

  private dropDetailGain(): void {
    if (this.detailGain) this.gl.deleteTexture(this.detailGain.tex);
    this.detailGain = null;
    this.frameDetail = null;
    this.wantsDetail = false;
    this.detailAsks.reset();
    this.dropWindow();
  }

  /** What the live view's window wants of the native frame: null without a
   *  window, a native frame for the bound source, a version 2 or later photo,
   *  or while a retouch or a stage that rebuilds the colour ahead of the gain
   *  is on; and null when the window is drawn no denser than the source's own
   *  texels. */
  private detailViewNow(): DetailView | null {
    const held = this.nativeFrame;
    const roi = this.roi;
    const out = this.roiOut;
    const p = this.params;
    if (!held || !roi || !out || !p || held.key !== this.sources.bound || !this.hasImage) return null;
    if (!this.linear || this.isFallbackPreview || this.displayReferred) return null;
    if (shaderVariantFor(p.processVersion, this.newestVersion).version < 2) return null;
    const bag = this.frameBag();
    if (this.repaintsSource(bag) || rebuildsSource(this.rebuilders, this.prepassStages, bag)) return null;
    const geometry = imageGeometry(bag, geometryKeys(this.currentStages()), this.imageAspect);
    if (this.showsFill(roi, geometry, bag)) return null;
    return detailView({
      roi,
      out,
      geometry,
      warped: this.geometryWarped,
      base: { width: this.imageWidth, height: this.imageHeight },
      native: held,
    });
  }

  /** The gain a live frame draws with, or null; and whether it wants one cut. */
  private liveDetail(): UploadedGain | null {
    this.wantsDetail = false;
    const held = this.nativeFrame;
    const view = this.detailViewNow();
    if (!held || !view) return null;
    const gain = this.detailGain;
    const base = { width: this.imageWidth, height: this.imageHeight };
    if (!gain || !gainCovers(gain, view, this.sourceEpoch, base, held)) {
      this.wantsDetail = this.detailAsks.wants(this.cutSignature(view));
    }
    return gain && gainServes(gain, view, this.sourceEpoch, base) ? gain : null;
  }

  // Into a texture of its own, R16F (filterable in WebGL2), with any unpack
  // alignment the other uploads rely on put back: a map's rows are any width.
  private uploadDetailGain(gain: DetailGain): boolean {
    const gl = this.gl;
    const max = this.caps.maxTextureSize;
    if (gain.width > max || gain.height > max) return false;
    const bound: WebGLTexture | null = gl.getParameter(gl.TEXTURE_BINDING_2D);
    const alignment: number = gl.getParameter(gl.UNPACK_ALIGNMENT);
    const tex = this.detailGain?.tex ?? created(gl.createTexture());
    this.detailGain = null;
    drainErrors(gl);
    try {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      setSampling(gl, gl.TEXTURE_2D, gl.LINEAR);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, gain.width, gain.height, 0, gl.RED, gl.HALF_FLOAT, gain.data);
    } catch (err) {
      gl.deleteTexture(tex);
      throw err;
    } finally {
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, alignment);
      gl.bindTexture(gl.TEXTURE_2D, bound);
    }
    if (gl.getError() !== gl.NO_ERROR) {
      drainErrors(gl);
      gl.deleteTexture(tex);
      return false;
    }
    this.detailGain = { tex, epoch: this.sourceEpoch, rect: gain.rect, width: gain.width, height: gain.height };
    return true;
  }

  // The gain on the unit uDevelopedSrc had, or none. Every develop draw says
  // which, so no draw can inherit another's.
  private bindDetail(gain: UploadedGain | null): void {
    const gl = this.gl;
    const u = this.uniforms;
    gl.uniform1i(u.uDetailOn, gain ? 1 : 0);
    if (!gain) return;
    gl.activeTexture(gl.TEXTURE0 + DETAIL_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, gain.tex);
    gl.uniform1i(u.uDetail, DETAIL_UNIT);
    gl.uniform4f(u.uDetailRect, gain.rect.x, gain.rect.y, gain.rect.w, gain.rect.h);
  }

  // ── Native window view ─────────────────────────────────────────────────

  /** Whether the last live frame showed a view a native window serves without
   *  drawing it: a requestWindow now would ask for one, or start the held one. */
  get windowWanted(): boolean {
    return this.wantsWindow;
  }

  /** Whether the frames from now on run the held window's prepasses and draw
   *  it: the view settled on a window it serves. */
  get windowRunning(): boolean {
    return this.windowRuns;
  }

  /** Whether a window source is held that the last live frame's view had no
   *  use for (zoomed back to fit, say): releaseIdleWindow lets go of it. */
  get windowIdle(): boolean {
    return this.windowSource !== null && !this.windowViewed;
  }

  /** Lets go of an idle window's texture and the targets its prepasses ran in. */
  releaseIdleWindow(): void {
    if (this.windowIdle) this.dropWindow();
  }

  /** Cumulative split and pass draws of native window runs. */
  get windowDrawCounts(): { readonly split: number; readonly pass: number } {
    return this.windowRunner.drawCounts;
  }

  /** The window the live view wants cut from the native frame, under a new
   *  request number, when the held one doesn't serve it: null when it wants
   *  none, when the same crop is already asked for, or when one like it came
   *  to nothing. A held window that serves the view is started instead: the
   *  frames from now on run its prepasses (prepassPending) and then draw it. */
  requestWindow(): WindowRequest | null {
    this.windowRuns = false;
    const held = this.nativeFrame;
    const view = this.windowViewNow();
    if (!held || !view) return null;
    this.wantsWindow = false;
    if (this.windowSource && windowServes(this.windowSource, view, this.sourceEpoch, this.baseSize)) {
      this.windowRuns = true;
      return null;
    }
    const request = this.windowAsks.ask(windowSignature(this.sourceEpoch, view.crop), this.sourceEpoch);
    if (request === null) return null;
    return { request, key: held.key, rect: view.crop, outMaxPixels: windowOutMax(view.pixels, this.caps.maxTextureSize) };
  }

  /** The answer to window request `request`, taken only for the newest
   *  request while the source it was asked against is still drawn. "taken":
   *  the cut was uploaded, and the frames from now on run its prepasses and
   *  then draw it. "refused": null, or a cut that can't be uploaded, a window
   *  that came to nothing and isn't asked for again. "stale": an answer to
   *  another request or source, left unheard. */
  setWindowSource(
    request: number,
    cut: Pick<WindowCut, "levels" | "width" | "height" | "rect"> | null,
  ): "taken" | "refused" | "stale" {
    if (!this.nativeFrame) return "stale";
    const signature = this.windowAsks.answer(request, this.sourceEpoch);
    if (signature === null) return "stale";
    if (!cut || !this.uploadWindow(cut)) {
      this.windowAsks.refuse(signature);
      return "refused";
    }
    this.windowRuns = true;
    return "taken";
  }

  /** A render the view asked for: it draws the held window only when it has
   *  every prepass result for it, and the frames after it run none until the
   *  view settles again (requestWindow, setWindowSource). */
  yieldWindow(): void {
    this.windowRuns = false;
  }

  private get baseSize(): { width: number; height: number } {
    return { width: this.imageWidth, height: this.imageHeight };
  }

  private dropWindow(): void {
    if (this.windowSource) this.gl.deleteTexture(this.windowSource.tex);
    this.windowSource = null;
    this.frameWindow = null;
    this.wantsWindow = false;
    this.windowPending = false;
    this.windowRuns = false;
    this.windowAsks.reset();
    // Its targets are the size of a crop that is gone.
    this.windowRunner.stageSetChanged([]);
  }

  /** What the live view's window wants of a native window, and the prepass
   *  stages at work on it: null without a native frame for the bound source,
   *  on version 1, while a retouch patches the source, for a source that isn't
   *  a linear decode, on a layered program, while a stage at work isn't
   *  window-safe or doesn't know its reach, and when the window is drawn no
   *  denser than the source's own texels. */
  /** Whether the view shows places past the photo's edge that a stage fills
   *  from elsewhere in it: a window or a gain cut round the view wouldn't hold
   *  the copies, which would then show softer than the photo beside them. */
  private showsFill(roi: ViewWindow, geometry: ViewGeometry, bag: Readonly<Record<string, unknown>>): boolean {
    return rebuildsSource(this.fillers, this.prepassStages, bag) && showsPastEdge(roi, geometry, this.geometryWarped);
  }

  private windowViewNow(): WindowView | null {
    const stages = this.windowStagesNow();
    if (!stages) return null;
    const held = this.nativeFrame;
    const roi = this.roi;
    const out = this.roiOut;
    if (!held || !roi || !out) return null;
    const bag = this.frameBag();
    const geometry = imageGeometry(bag, geometryKeys(this.currentStages()), this.imageAspect);
    if (this.showsFill(roi, geometry, bag)) return null;
    return windowView({
      roi,
      out,
      geometry,
      warped: this.geometryWarped,
      base: this.baseSize,
      native: held,
      reach: stages.reach,
      maxEdge: this.caps.maxTextureSize,
    });
  }

  private windowStagesNow(): { stages: PrepassStage[]; reach: number } | null {
    const held = this.nativeFrame;
    const p = this.params;
    if (!held || !this.roi || !this.roiOut || !p || held.key !== this.sources.bound || !this.hasImage) return null;
    if (!this.linear || this.isFallbackPreview || this.displayReferred) return null;
    if (shaderVariantFor(p.processVersion, this.newestVersion).version < 2) return null;
    const bag = this.frameBag();
    if (this.repaintsSource(bag)) return null;
    const stages = this.prepassStages;
    const frame = { stages, bag, copySlots: this.maskCopies().slots, viewStages: this.drawsViewStages };
    const atWork = this.prepass.stagesAtWork(frame);
    if (!windowRunnable(stages, atWork)) return null;
    // A stage that failed on a window stays failed there, and the window would draw without it.
    const onWindow = this.windowRunner.stagesAtWork(frame);
    if (atWork.some((on, i) => on && !onWindow[i])) return null;
    const reach = windowReach(stages, atWork, bag, Math.max(held.width, held.height));
    if (reach === null) return null;
    return { stages: stages.filter((_, i) => atWork[i]), reach };
  }

  /** The window a live frame may draw with: the held one while it serves the
   *  view; and whether the view wants one. */
  private liveWindow(): UploadedWindow | null {
    this.wantsWindow = false;
    const view = this.windowViewNow();
    this.windowViewed = view !== null;
    if (!view) return null;
    const held = this.windowSource;
    if (held && windowServes(held, view, this.sourceEpoch, this.baseSize)) return held;
    this.wantsWindow = this.windowAsks.wants(windowSignature(this.sourceEpoch, view.crop));
    return null;
  }

  // What the window runner draws `win`'s prepasses from and at: the stages at
  // work, over its crop. Null when the view no longer runs on a window.
  private windowPrepassFrame(win: UploadedWindow, params: DevelopParams, viewStages: boolean): PrepassFrame | null {
    const now = this.windowStagesNow();
    if (!now) return null;
    const { rect } = win;
    return {
      ...this.prepassFrame(win.tex, { w: win.width, h: win.height }, `w${win.generation}`, false, params, viewStages),
      stages: now.stages,
      w: win.width,
      h: win.height,
      rect,
      copyBudget: Infinity,
      sourceWidth: this.sourceFullWidth * rect.w,
      sourceHeight: this.sourceFullHeight * rect.h,
    };
  }

  // Runs the window's prepasses for this frame, one stage that draws at a
  // time. True when every result is the window's.
  private runWindow(win: UploadedWindow, frame: PrepassFrame): boolean {
    const { stages } = frame;
    this.splitWindow = win;
    try {
      for (let n = 1; n <= stages.length; n++) {
        const before = this.windowRunner.drawCounts;
        this.windowRunner.run({ ...frame, stages: stages.slice(0, n) });
        if (this.windowRunner.failedPasses.length > 0 || this.windowRunner.overflowedStages.length > 0) return false;
        const after = this.windowRunner.drawCounts;
        const drew = after.pass + after.split > before.pass + before.split;
        if (drew && n < stages.length) {
          this.windowPending = true;
          return false;
        }
      }
      if (stages.length === 0) this.windowRunner.run(frame);
      return true;
    } finally {
      this.splitWindow = null;
    }
  }

  // Into a texture of its own, RGBA16F with its levels as cut, sampled
  // trilinearly across them; with any unpack alignment the other uploads rely
  // on put back. False when the cut isn't whole or the GPU refuses it.
  private uploadWindow(cut: Pick<WindowCut, "levels" | "width" | "height" | "rect">): boolean {
    const gl = this.gl;
    const { levels, width, height } = cut;
    const max = this.caps.maxTextureSize;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) return false;
    if (width > max || height > max || levels.length !== WINDOW_LEVELS) return false;
    const sizeAt = (i: number) => ({ w: Math.max(1, width >> i), h: Math.max(1, height >> i) });
    if (!levels.every((data, i) => data.length === sizeAt(i).w * sizeAt(i).h * 4)) return false;
    const bound: WebGLTexture | null = gl.getParameter(gl.TEXTURE_BINDING_2D);
    const alignment: number = gl.getParameter(gl.UNPACK_ALIGNMENT);
    if (this.windowSource) gl.deleteTexture(this.windowSource.tex);
    this.windowSource = null;
    this.frameWindow = null;
    const tex = created(gl.createTexture());
    drainErrors(gl);
    try {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_BASE_LEVEL, 0);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, WINDOW_LEVELS - 1);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      levels.forEach((data, i) => {
        const { w, h } = sizeAt(i);
        gl.texImage2D(gl.TEXTURE_2D, i, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, data);
      });
    } catch (err) {
      gl.deleteTexture(tex);
      throw err;
    } finally {
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, alignment);
      gl.bindTexture(gl.TEXTURE_2D, bound);
    }
    if (gl.getError() !== gl.NO_ERROR) {
      drainErrors(gl);
      gl.deleteTexture(tex);
      return false;
    }
    const rect: FrameRect = { ...cut.rect };
    this.windowSource = { tex, epoch: this.sourceEpoch, rect, width, height, generation: ++this.windowGenerations };
    return true;
  }

  // A draw away from the live frame (the histogram, Upright's downscale)
  // measures as without the window: off, with the held source's results bound
  // where a window frame left its own.
  private withoutWindow(): void {
    const gl = this.gl;
    gl.uniform1i(this.uniforms.uWinOn, 0);
    if (!this.frameWindow) return;
    this.bindPrepassResults();
    gl.activeTexture(gl.TEXTURE0);
  }

  // The window on the unit the detail gain has, or none. Every develop draw
  // says which, so no draw can inherit another's.
  private bindWindow(win: UploadedWindow | null): void {
    const gl = this.gl;
    const u = this.uniforms;
    gl.uniform1i(u.uWinOn, win ? 1 : 0);
    if (!win) return;
    gl.activeTexture(gl.TEXTURE0 + DETAIL_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, win.tex);
    gl.uniform1i(u.uWinTex, DETAIL_UNIT);
    gl.uniform4f(u.uWinRect, win.rect.x, win.rect.y, win.rect.w, win.rect.h);
    gl.uniform1f(u.uWinLodShift, windowLodShift(win, this.baseSize));
  }

  // ── GPU-resident source cache ──────────────────────────────────────────

  /** Set the LRU byte budget; evicts immediately if already over. */
  setCacheBudget(bytes: number) {
    this.sources.setBudget(bytes);
  }

  /** Is a decoded source for this key already resident? */
  hasSource(key: string): boolean {
    return this.sources.has(key);
  }

  // Decode-and-upload a source under `key`, so a later bindSource(key) is a
  // zero-decode swap, and draw it.
  uploadSource(
    key: string,
    image: SourceImage,
    maxEdge: number = MAX_EDGE,
    isFallbackPreview = false,
    // When false, the source only joins the cache and what is drawn stays as
    // it was: a neighbour decoded ahead.
    bind = true,
    // Cap a cached float16 source to maxEdge (thumb renderer only — see setImage).
    capFloat16 = false,
  ) {
    // A re-upload of the bound key replaces the source drawn, ahead or not.
    const draws = bind || key === this.sources.bound;
    // Drop any stale entry for this key (e.g. re-decode after an edit changed the
    // pixels) so we don't leak its texture. A bound entry's texture is the active
    // one: adopted, so it's cleaned up normally on the next load.
    if (this.sources.drop(key)) this.imageTextureOwned = true;
    if (draws) this.releaseSource();
    this.sources.add(key, this.buildSource(image, maxEdge, isFallbackPreview, capFloat16));
    if (draws) this.bindSource(key);
    this.sources.evict();
  }

  // Bind a resident source as the active image without re-decoding. Returns false
  // if the key isn't cached (caller should decode + uploadSource). `maxEdge`
  // overrides the output-size cap for this bind (a thumb render caps the output
  // smaller than the source it uploaded); omit it to restore the source's own cap.
  bindSource(key: string, maxEdge?: number): boolean {
    const e = this.sources.bind(key);
    if (!e) return false;
    // Release an orphan owned texture (a prior legacy setImage) before pointing
    // at the cached one; never free another cache entry's texture.
    if (this.imageTextureOwned) this.gl.deleteTexture(this.imageTexture);
    this.imageTexture = e.tex;
    this.imageTextureOwned = false;
    this.showSource(e, maxEdge ?? e.maxEdge);
    return true;
  }
  /** Hand a resident cached source the decoded size and the centre sample its
   *  completed RAW cache entry now holds (cache-events.ts). True when applied.
   *  Refused, with nothing changed, on a renderer that keeps no samples, for a
   *  key not resident, for a source that already has a sample or is not a
   *  linear decode, for a size that is not positive and finite, and for a size
   *  whose aspect disagrees with the source's: an entry written by an earlier
   *  build under the same key could hold the frame turned the other way. */
  setSourceSample(key: string, fullWidth: number, fullHeight: number, sample: StoredSample): boolean {
    if (!this.keepSourceSample || !this.sources.attachSample(key, fullWidth, fullHeight, sample)) return false;
    if (key === this.sources.bound) {
      this.sourceFullWidth = fullWidth;
      this.sourceFullHeight = fullHeight;
      this.sourceSample = sample;
    }
    this.sources.evict();
    return true;
  }

  // ── Viewport (zoom ROI) ────────────────────────────────────────────────

  // Render only `roi` (a window into the displayed image, normalized [0,1]) into
  // an output sized to outW×outH. Pass null to return to the whole-frame, crop-
  // capped sizing. Used by a zoomed Develop view to draw the visible region
  // at screen resolution from the resident full-res source.
  setViewport(
    roi: { x: number; y: number; w: number; h: number } | null,
    outW?: number,
    outH?: number,
  ) {
    this.roi = roi;
    this.roiOut = roi && outW && outH ? { w: Math.max(1, Math.round(outW)), h: Math.max(1, Math.round(outH)) } : null;
  }

  /** The window setViewport holds, which each frame is drawn for (null: the whole image). */
  get viewport(): { x: number; y: number; w: number; h: number } | null {
    return this.roi;
  }

  // Size the output canvas to the cropped region (capped at maxEdge). Driven by
  // both setImage and setParams, since the crop lives in the develop params.
  // `detail`: the gain a live windowed frame draws with, whose pixels it may hold.
  private resize(detail: Pick<HeldGain, "rect" | "width" | "height"> | null = null) {
    if (!this.imageWidth || !this.imageHeight) return;
    const crop = this.drawnCrop;
    const cw = this.imageWidth * crop.width;
    const ch = this.imageHeight * crop.height;
    this.windowBase = null;
    // Zoom ROI: render the window at the requested screen size, but never allocate
    // more output pixels than the source actually provides within the window
    // (beyond that we'd just be upscaling — wasted memory and no extra detail).
    // A detail gain provides as many as it holds over the window, which is never
    // more than the native frame does.
    if (this.roi && this.roiOut) {
      const maxW = Math.max(1, Math.round(cw * this.roi.w));
      const maxH = Math.max(1, Math.round(ch * this.roi.h));
      const scale = detail ? Math.max(1, gainScale(detail, { width: this.imageWidth, height: this.imageHeight })) : 1;
      const w = Math.min(this.roiOut.w, Math.max(1, Math.round(cw * this.roi.w * scale)));
      const h = Math.min(this.roiOut.h, Math.max(1, Math.round(ch * this.roi.h * scale)));
      if (detail) this.windowBase = { w: Math.min(this.roiOut.w, maxW), h: Math.min(this.roiOut.h, maxH) };
      this.sizeCanvas(w, h);
      return;
    }
    const { width, height } = this.wholeSize();
    this.sizeCanvas(width, height);
  }

  // The frame a drawsOnce renderer's canvas was too small for, and let go of.
  private offCanvas: { w: number; h: number } | null = null;

  // The size a frame read back as codes is drawn at.
  private codesSize(): { w: number; h: number } {
    return this.offCanvas ?? { w: this.canvas.width, h: this.canvas.height };
  }

  private sizeCanvas(w: number, h: number): void {
    this.frameSize = { w, h };
    if (this.offCanvas?.w === w && this.offCanvas.h === h) return;
    this.offCanvas = null;
    const known = this.fitted?.frame.w === w && this.fitted.frame.h === h ? this.fitted.to : null;
    this.setCanvasSize(known ?? { w, h });
    if (this.drawsOnce && !this.contextLost && !this.canvasHoldsFrame) {
      this.offCanvas = { w, h };
      this.setCanvasSize({ w: 1, h: 1 });
      return;
    }
    if (known || !this.fitCanvas || this.canvasHoldsFrame || this.contextLost) return;
    // Chromium scales the buffer to the canvas's shape.
    const to = { w: this.gl.drawingBufferWidth, h: this.gl.drawingBufferHeight };
    this.fitted = { frame: { w, h }, to };
    this.setCanvasSize(to);
  }

  private setCanvasSize({ w, h }: { w: number; h: number }): void {
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    this.gl.viewport(0, 0, w, h);
  }

  // The output size of the whole cropped image: the canvas size without a zoom window.
  private wholeSize(): { width: number; height: number } {
    if (!this.imageWidth || !this.imageHeight) return { width: 0, height: 0 };
    return regionOutputSize(this.imageWidth, this.imageHeight, this.drawnCrop, this.maxEdge);
  }

  // Output colour space for subsequent renders. Default sRGB matches the screen;
  // export uses this to convert pixels (and pairs it with an embedded ICC).
  get bufferWidth(): number { return this.canvas.width; }
  get bufferHeight(): number { return this.canvas.height; }
  /** The size the active source is held at, after the upload cap; 0 before any. */
  get sourceWidth(): number { return this.imageWidth; }
  get sourceHeight(): number { return this.imageHeight; }
  /** The decoded source's size before the upload cap (see sourceFullWidth). */
  get sourceFullSize(): { width: number; height: number } {
    return { width: this.sourceFullWidth, height: this.sourceFullHeight };
  }
  /** True while a native-resolution sample is kept for the bound source, on a
   *  renderer asked to keep one (keepSourceSample): a live float decode, or a
   *  cached preview stored with its sample (3.1.0 and later). False for a
   *  bitmap, the camera preview, a cache entry written before, and for any
   *  source on a renderer that keeps none; sourceFullSize is the decoded size
   *  either way. */
  get sourceNative(): boolean {
    return this.sourceSample !== null;
  }
  /** The sample is an optional extra: cutting it allocates about 24 MB beside
   *  the full decode, and failing to must not fail the source it came with. */
  private cutSampleOrSkip(data: Float32Array, width: number, height: number): StoredSample | null {
    try {
      return cutSourceSample(data, width, height);
    } catch (err) {
      console.warn("[renderer] source sample skipped:", err);
      return null;
    }
  }
  /** The native-resolution centre of the bound live decode, or the sample a
   *  cached preview was stored with, as floats, a fresh copy each call, or null
   *  (source-sample.ts). */
  readSourceSample(): SourceSample | null {
    return this.sourceSample ? unpackSourceSample(this.sourceSample) : null;
  }
  /** The size of a frame of the whole image, which a zoom window's frame is a part of. */
  get wholeWidth(): number { return this.wholeSize().width; }
  get wholeHeight(): number { return this.wholeSize().height; }
  /** The bag keys of the geometry stage's region and matrix (geometry.ts). */
  get geometryKeys(): GeometryKeys | null {
    return geometryKeys(this.currentStages());
  }

  /** The geometry stage's region and matrix bindings, when it has them. */
  private geometryBindings(): ContributedBinding[] {
    const keys = geometryKeys(this.currentStages());
    if (!keys) return [];
    return this.contributedBindings.filter((b) => b.qualifiedKey === keys.region || b.qualifiedKey === keys.inverse);
  }

  /** The region of the transformed image a frame is of: the geometry stage's
   *  region (geometry.ts), the whole image without one. */
  get drawnCrop(): CropRect {
    return imageGeometry(this.frameBag(), geometryKeys(this.currentStages()), 1).region;
  }

  setOutputColorSpace(space: ColorSpaceId) {
    this.outSpace = space;
  }

  /** Convert frames into the monitor's profile. Ignored while an export
   *  output space is set, and never applied to the histogram or Upright. */
  setMonitorTransform(transform: MonitorTransform | null) {
    this.monitorTransform = transform;
  }

  /** The space the screen shows, which version 3 frames encode for. An export
   *  output space and a monitor transform both win over it. */
  setDisplaySpace(space: DisplaySpace) {
    this.displaySpace = space;
  }

  /** Soft proof version 3 screen frames in `space`, the export's, or stop
   *  with null. Ignored while an export output space is set. */
  setProofSpace(space: ColorSpaceId | null) {
    this.proofSpace = space;
  }

  // Only frames headed for the screen carry the monitor conversion, the
  // display space or the proof; a measurement binds the plain output. Version
  // 1 and 2 frames stay sRGB on any screen, so an older photo renders as it
  // always has. Returns the tag the drawing buffer needs for this frame. `u`
  // is the develop program's, or sharpening's output pass's.
  private bindOutputSpace(display: boolean, u = this.uniforms): DisplaySpace {
    const gl = this.gl;
    const live = display && this.outSpace === "srgb";
    const t = live ? this.monitorTransform : null;
    const tag: DisplaySpace =
      live && !t && this.variant.signedOutput && this.canTagBuffer ? this.displaySpace : "srgb";
    const space = live ? tag : this.outSpace;
    gl.uniform1i(u.uOutSpace, t ? DISPLAY_CURVE_CODE[t.curve] : OUT_SPACE_CODE[space]);
    const matrix = t ? t.matrix : outMatrixColumnMajor(space);
    gl.uniformMatrix3fv(u.uOutMatrix, false, matrix);
    // Version 1 and 2 programs have none of these, and GL ignores a null location.
    const lms = lmsUniforms(matrix);
    gl.uniformMatrix3fv(u.uOutToLms, false, lms.toLms);
    gl.uniformMatrix3fv(u.uLmsToOut, false, lms.fromLms);
    // Like the display space, the proof reaches only version 3 screen frames,
    // but it is shown in whatever they target, a monitor profile included.
    const proof = live && this.variant.signedOutput ? this.proofSpace : null;
    gl.uniform1i(u.uProof, proof ? 1 : 0);
    if (proof) {
      const proofMatrix = outMatrixColumnMajor(proof);
      const p = proofUniforms(proofMatrix, matrix);
      gl.uniform1i(u.uProofFits, p.fits ? 1 : 0);
      gl.uniformMatrix3fv(u.uProofMatrix, false, proofMatrix);
      gl.uniformMatrix3fv(u.uProofToLms, false, p.toLms);
      gl.uniformMatrix3fv(u.uLmsToProof, false, p.fromLms);
      gl.uniformMatrix3fv(u.uProofToOut, false, p.toOut);
    }
    return tag;
  }

  setAsShotTemperature(kelvin: number) {
    this.asShotTemperature = kelvin >= 2000 && kelvin <= 50000 ? kelvin : 6500;
  }

  setShowClipping(mode: number) {
    this.showClipping = mode & 7;
  }

  // Colour (display-space, 0..1) painted into out-of-image margins, so crop mode
  // frames the photo in the canvas surround instead of a black border.
  setOutsideColor(rgb: [number, number, number]) {
    this.outsideColor = rgb;
  }

  // Drive the coverage overlay. index < 0 disables it; strength animates the fade.
  setMaskViz(index: number, color: [number, number, number], strength: number) {
    this.vizMask = index;
    this.vizColor = color;
    this.vizStrength = strength;
  }

  // Sharpening preview mode: 0 = off, 1 = masking, 2 = detail, 3 = luma.
  setSharpenViz(mode: number) {
    this.sharpenViz = mode;
  }

  /** The photo's params, with what the official and core stages derive from
   *  them (stage-derive.ts). The render worker is handed those from the window,
   *  where the stages' code runs; a renderer in the window derives them from
   *  its own stages, with the derive it was made with. */
  setParams(params: DevelopParams, derived: Record<string, unknown> = this.derivedFor(params)) {
    this.params = params;
    this.derivedValues = derived;
    // Uploaded with the params, as the program's own tables always were, rather
    // than inside the next draw.
    for (const [qk, value] of Object.entries(derived)) {
      const data = photoTextureData(value);
      if (data) this.ensureStageTexture(qk, data, this.uploadedPhotoTex);
    }
    // Atlases bake with the params too, as the masks' does.
    for (const s of this.currentStages()) {
      if (!writesRawNames(s)) continue;
      for (const t of s.textures ?? []) {
        if (t.kind === "atlas") this.atlas(`${s.id}.${t.key}`, derived[`${s.id}.${t.key}`]);
      }
    }
    // The masks' coverage bakes with the next frame instead (render()): params
    // can arrive faster than frames, and each would bake again.
    // NOTE: resize happens in render(), not here. Resizing the canvas clears
    // it, and setParams runs a frame before the coalesced render — doing it
    // here painted a black frame on every crop/straighten/transform change.
  }

  // The 8-bit sRGB downscaled source the window's searches read (Heal's source
  // pick). They run in the window, so the worker forwards this buffer up after
  // every source change; without it a search has no pixels and falls back to a
  // blind offset. Returns a copy so the caller can transfer/clone it.
  sourcePixelsData(): { data: Uint8ClampedArray; w: number; h: number } | null {
    const fill = this.fill;
    if (!fill || fill.w === 0 || fill.h === 0) return null;
    return { data: new Uint8ClampedArray(fill.data), w: fill.w, h: fill.h };
  }

  setStages(stages: ProcessingStageContribution[]) {
    // Builds asked for ahead of the set this replaces end here, told while
    // their stages still have their keys, a dormant stage's included.
    this.prepass.dropAheadPasses();
    this.programs.letGoWithout(new Set(stages.map((s) => s.id)));
    this.stageSource = () => stages;
    this.allAwake = false;
    this.overflowedVersions.clear();
    this.injectionMemo = null;
    this.patchMemo = null;
    this.keysMemo = null;
    // Copies taken from the set would miss an edit made to this array in place.
    this.copiesMemo = null;
  }

  /** Generic param bag driving extension-contributed stage uniforms, keyed by
   *  qualified key "{stageId}.{key}". Unknown keys are simply never looked up;
   *  a stage uniform with no entry falls back to its declared default. */
  setContributedParams(bag: Record<string, unknown>) {
    this.contributedParams = bag;
  }

  /** Latest pixel data for extension stage textures, keyed by qualified key.
   *  Uploaded lazily at draw time; an unchanged `version` is a no-op. The bag
   *  is whole, so a key it no longer holds was let go of (its extension was
   *  turned off) and its GPU copy is deleted. */
  setStageTextures(bag: Record<string, StageTextureData>) {
    this.stageTextures = bag;
    for (const [qk, uploaded] of this.uploadedStageTex) {
      if (qk === "" || Object.hasOwn(bag, qk)) continue;
      this.gl.deleteTexture(uploaded.tex);
      this.uploadedStageTex.delete(qk);
      // The histogram redraws what the last frame bound, without binding again.
      for (const [name, tex] of this.linkTextures) if (tex === uploaded.tex) this.linkTextures.delete(name);
    }
  }

  private targetOf(tex: WebGLTexture): number {
    return this.arrayTextures.has(tex) ? this.gl.TEXTURE_2D_ARRAY : this.gl.TEXTURE_2D;
  }

  /** The array texture of layers texture `qk`, or a clear one while the renderer
   *  holds no pixels for it. */
  private ensureLayersTexture(qk: string): WebGLTexture {
    const held = this.stageTextures[qk];
    const fits = held && isLayersTexture(held) && this.oversizedStageTex.get(qk) !== held.version;
    const [key, data] = fits ? [qk, held] : ["", CLEAR_LAYERS];
    const cached = this.uploadedStageTex.get(key);
    if (cached?.version === data.version) return cached.tex;
    if (cached) this.gl.deleteTexture(cached.tex);
    this.uploadedStageTex.delete(key);
    const tex = uploadLayers(this.gl, data);
    if (!tex) {
      if (key === "") throw new Error("the graphics card can't hold any more textures");
      this.oversizedStageTex.set(key, data.version);
      console.warn(`[renderer] the graphics card can't hold ${data.layers} layer(s) of ${data.width}×${data.height}; the photo draws without them`);
      return this.ensureLayersTexture("");
    }
    this.arrayTextures.add(tex);
    this.uploadedStageTex.set(key, { tex, version: data.version });
    return tex;
  }

  /** A 1×1 opaque-black texture bound to any stage sampler that has no data yet,
   *  so the sampler always points at a complete texture. */
  private ensureDummyStageTex(): WebGLTexture {
    const gl = this.gl;
    if (this.dummyStageTex) return this.dummyStageTex;
    const tex = created(gl.createTexture());
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
      new Uint8Array([0, 0, 0, 255]));
    setSampling(gl, gl.TEXTURE_2D, gl.LINEAR);
    this.dummyStageTex = tex;
    return tex;
  }

  /** Upload (or reuse) the GPU texture for a stage texture by qualified key:
   *  supplied through setStageTextures, or for a photo texture the frame bag's.
   *  Re-uploads only when the supplied `version` changes. */
  private ensureStageTexture(
    qk: string,
    data: StageTextureData | undefined = this.stageTextures[qk],
    uploaded = this.uploadedStageTex,
  ): WebGLTexture {
    const gl = this.gl;
    if (!data) return this.ensureDummyStageTex();
    const cached = uploaded.get(qk);
    if (cached && cached.version === data.version) return cached.tex;
    const patch = this.stageTexturePatches.get(data);
    if (cached && patch?.from === cached.version && data.format === "rgba8" && data.data instanceof Uint8Array) {
      gl.bindTexture(gl.TEXTURE_2D, cached.tex);
      uploadRgba8(gl, data.data, data.width, data.height, patch.box);
      uploaded.set(qk, { tex: cached.tex, version: data.version });
      return cached.tex;
    }
    const max = this.caps.maxTextureSize;
    if (data.width > max || data.height > max) {
      if (this.oversizedStageTex.get(qk) !== data.version) {
        this.oversizedStageTex.set(qk, data.version);
        console.warn(
          `[renderer] stage texture "${qk}" is ${data.width}×${data.height}, past this GPU's ${max} texel limit; the stage draws without it`,
        );
      }
      return this.ensureDummyStageTex();
    }
    const tex = cached?.tex ?? created(gl.createTexture());
    gl.bindTexture(gl.TEXTURE_2D, tex);
    // Format → (internalformat, format, type). Half-float (rgba16f/r16f) is fed
    // from Float32Array with type FLOAT (WebGL2 converts) and is linear-
    // filterable in core WebGL2 — used for LUTs and spectral tables that need
    // interpolation and >8-bit precision.
    let internal: number, fmt: number, type: number, align: number;
    switch (data.format) {
      case "r8":      internal = gl.R8;      fmt = gl.RED;  type = gl.UNSIGNED_BYTE; align = 1; break;
      case "rgba16f": internal = gl.RGBA16F; fmt = gl.RGBA; type = gl.FLOAT;         align = 4; break;
      case "r16f":    internal = gl.R16F;    fmt = gl.RED;  type = gl.FLOAT;         align = 4; break;
      default:        internal = gl.RGBA8;   fmt = gl.RGBA; type = gl.UNSIGNED_BYTE; align = 4; break;
    }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, align);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, data.width, data.height, 0, fmt, type, data.data);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    setSampling(gl, gl.TEXTURE_2D, gl.LINEAR);
    uploaded.set(qk, { tex, version: data.version });
    return tex;
  }

  setActivePipeline(pipeline: ResolvedPipeline) {
    this.pipeline = pipeline;
  }

  /** Build the develop program for a process version under the pipeline and stages
   *  the renderer holds now, so its first frame finds it built. Throws what a frame
   *  would throw for a program that can't be built. It writes only to the renderer's
   *  caches (programs, remembered failures, stage injections, quarantined stages,
   *  stages woken from dormancy), never to the stage set, pipeline or bindings it
   *  draws with. Whoever creates a renderer calls this to fail there, ahead of any
   *  frame, rather than out of render(). `measure`: the program a measurement is
   *  drawn with instead of the frame's. */
  prepareProgram(processVersion: number, measure: FrameMeasure = {}): void {
    const variant = shaderVariantFor(processVersion, this.newestVersion);
    const { exit, inputOf } = this.exitOf(measure, variant);
    this.developEntry(this.drawingPipeline(variant), variant, exit, inputOf);
  }

  /** Whether the frame of the params, bag, pipeline and stages held now, or a
   *  `measure` of it, would wait for the driver to build a program: the develop
   *  programs it is drawn with and its stages' passes. What it lacks starts
   *  building, so asked again each time buildsEnded moves, it comes to
   *  false, and the frame then finds everything built, or meets what failed.
   *  False where the driver can't say when a build is done
   *  (KHR_parallel_shader_compile): the frame builds as it draws. */
  frameBuilding(measure: FrameMeasure = {}): boolean {
    const { params } = this;
    if (!params || !this.programs.asksDriver || this.gl.isContextLost()) return false;
    this.settlePrograms();
    const variant = shaderVariantFor(params.processVersion, this.newestVersion);
    const p = this.drawingPipeline(variant);
    const { exit, inputOf } = this.exitOf(measure, variant);
    let building = false;
    let passStages = this.stageInjection(variant, true, undefined, inputOf).built.prepass;
    // Otherwise the renderer goes back to the frame's own program after a measurement.
    const own = exit === undefined || !this.framesStandAlone;
    const programs = [...(own ? [{}] : []), ...(exit === undefined ? [] : [{ exit, inputOf }])];
    for (const { exit, inputOf } of programs) {
      try {
        const chosen = this.programs.withoutWaiting(() => this.developEntry(p, variant, exit, inputOf));
        if (chosen) passStages = chosen.stages.built.prepass;
        else building = true;
      } catch {
        // Remembered under its key, and thrown to the draw.
      }
    }
    const size = { w: this.imageWidth, h: this.imageHeight };
    const frame = this.prepassFrame(this.imageTexture, size, "", false, params, this.drawsViewStages);
    const passes = this.prepass.buildsFor({ ...frame, stages: passStages, processVersion: variant.version });
    return building || passes;
  }

  /** Finishes the builds started ahead of a frame that the driver is done with. */
  settlePrograms(): void {
    this.programs.settle();
    this.prepass.settle();
  }

  /** How many builds started ahead of a frame have ended, finished or let go. */
  get buildsEnded(): number {
    return this.programs.submissionsEnded + this.prepass.submissionsEnded;
  }

  /** The program prepareProgram would build, built without holding the thread
   *  while the driver works, where it can say when a build is done
   *  (KHR_parallel_shader_compile). Resolves once it is built or has failed,
   *  never rejecting: the prepareProgram that follows finds it built, or meets
   *  the failure and quarantines what is to blame as it always has. Without the
   *  extension it builds nothing and leaves the build to prepareProgram. */
  prepareProgramAsync(processVersion: number): Promise<void> {
    const variant = shaderVariantFor(processVersion, this.newestVersion);
    const stages = this.stageInjection(variant);
    return this.programs.whenBuilt(this.drawingPipeline(variant), stages.built, variant, stages.ids);
  }

  /** The develop program with every stage in and no mask copies, which a frame
   *  drawing every stage needs (wakeAllStages, or a renderer that doesn't skip
   *  dormant stages), or past the shader's limits the links of its chain: built
   *  as prepareProgramAsync builds, and like it nothing without
   *  KHR_parallel_shader_compile. Neither the program the photo is drawn
   *  with nor its dormant stages change. Chromium keeps the program it links, so
   *  a frame drawing every stage in another context, this launch or a later one,
   *  finds it there instead of building it. */
  async prepareFullProgramAsync(processVersion: number): Promise<void> {
    const variant = shaderVariantFor(processVersion, this.newestVersion);
    const stages = this.stagesFor(variant);
    const budget = this.samplerBudgetFor(variant, stages);
    const built = buildStageInjection(stages, variant, budget);
    const p = this.drawingPipeline(variant);
    await this.programs.whenBuilt(p, built, variant, new Set(stages.map((s) => s.id)));
    // Past the shader's limits, the links a frame drawing every stage is split
    // into, one at a time.
    const failure = this.programs.failure(p, built, variant);
    if (failure === undefined || !this.chainable(variant) || !isLimitFailure(errorText(failure))) return;
    const layout = chainLayout(stages, variant, budget, undefined, undefined, this.maxDrawBuffers);
    const starts = planChain(layout, this.programLimits, this.maxDrawBuffers);
    for (let i = 0; i < starts.length && !this.gl.isContextLost(); i++) {
      const spec = linkSpec(layout, starts, i);
      const link = buildStageInjection(stages, variant, budget, undefined, undefined, spec);
      await this.programs.whenBuilt(p, link, variant, linkStageIds(spec));
    }
  }

  /** Build the stock develop program for a process version: the built-in transform
   *  with Safelight's own stages from the stage set the renderer holds (the core
   *  ones and the built-in denoiser) and nothing an extension contributes. It fails
   *  only where this machine can't run Safelight's own shader; stages or a transform
   *  from an extension can fail without it. It writes only to the same caches as
   *  prepareProgram. A caller whose prepareProgram threw uses it to tell the two
   *  cases apart. */
  prepareStockProgram(processVersion: number): void {
    const variant = shaderVariantFor(processVersion, this.newestVersion);
    const builtIn = this.currentStages().filter(isBuiltInStage);
    this.programs.entryFor(
      BUILTIN_RESOLVED,
      buildStageInjection(builtIn, variant, this.samplerBudget),
      variant,
      new Set(builtIn.map((s) => s.id)),
    );
  }

  /** The window's hint that the stages `stageIds` names are about to be needed
   *  (a panel opened or hovered, a control focused): start building, without
   *  waiting for it, the program the photo held now would need with those of
   *  them that are dormant awake. The frame that wakes them finishes that build
   *  rather than starting another; until then the frame is drawn as before.
   *  Stages hinted together wake together, so a frame needing any of them
   *  needs the program built here. Nothing for stages that aren't dormant, or on a renderer that doesn't skip
   *  dormant stages. The hinted stages' passes start building too, unless
   *  this renderer never draws them (a view-only stage's, without
   *  drawsViewStages). */
  prewarmStages(stageIds: readonly string[]): void {
    const variant = this.params ? shaderVariantFor(this.params.processVersion, this.newestVersion) : this.variant;
    const now = this.stageInjection(variant);
    const hinted = new Set(this.skipDormant ? stageIds.filter((id) => now.dormant.includes(id)) : []);
    let prepass = now.built.prepass;
    if (hinted.size > 0) {
      for (const id of hinted) this.wakeGroups.set(id, hinted);
      const woken = this.stageInjection(variant, true, hinted);
      this.programs.submit(this.drawingPipeline(variant), woken.built, variant, woken.ids);
      prepass = woken.built.prepass;
    }
    const passes = prepass.filter((s) => stageIds.includes(s.stageId) && (this.drawsViewStages || !s.viewOnly));
    // Before a photo, the version its passes will be built under is unknown.
    if (this.params) this.prepass.submitPasses(passes, variant.version);
  }

  private derivedFor(params: DevelopParams): Record<string, unknown> {
    if (!this.derive) throw new Error("setParams was handed no derived values, and this renderer has no derive");
    return this.derive(params, this.currentStages());
  }

  // Builds named by the keys of the extension stages in them; a build of
  // Safelight's own stages alone says nothing.
  private stageBuilds(report: (event: StageBuildEvent) => void): ProgramBuilds {
    return {
      started: (ids) => {
        const stages = this.keysOf(ids);
        if (stages.length > 0) report({ phase: "start", stages });
      },
      ended: (ids, outcome) => {
        const stages = this.keysOf(ids);
        if (stages.length > 0) report({ phase: "end", stages, outcome });
      },
    };
  }

  // A stage's first draws at each cost are waited on; Safelight's own stages
  // have no key and never are.
  private stageDraws(report: (event: StageBuildEvent) => void): StageDraws {
    return {
      started: (stageId, cost) => {
        const key = this.stageKeys().get(stageId);
        if (key === undefined || this.drawnStages.has(`${key}|${cost}`) || this.gl.isContextLost()) return false;
        settleQueuedDraws(this.gl);
        if (this.gl.isContextLost()) return false;
        report({ phase: "drawStart", stages: [key], cost });
        return true;
      },
      ended: (stageId, cost, drawn) => {
        const key = this.stageKeys().get(stageId);
        if (key === undefined) return;
        if (drawn) this.drawnStages.add(`${key}|${cost}`);
        report({ phase: "drawEnd", stages: [key], cost, drawn });
      },
    };
  }

  /** Takes stage draws, as "key|cost", as finished on this machine: they are
   *  not waited on or said again (WebGLRendererOpts.confirmedDraws). */
  confirmDraws(entries: readonly string[]): void {
    for (const entry of entries) this.drawnStages.add(entry);
  }

  /** The keys of the extension stages among `ids`. */
  private keysOf(ids: ReadonlySet<string>): string[] {
    const keys: string[] = [];
    for (const [id, key] of this.stageKeys()) if (ids.has(id)) keys.push(key);
    return keys;
  }

  private stageKeys(): ReadonlyMap<string, string> {
    const source = this.stageList();
    if (this.keysMemo?.source === source) return this.keysMemo.keys;
    const keys = new Map<string, string>();
    for (const s of this.currentStages()) if (!isBuiltInStage(s)) keys.set(s.id, stageKey(s));
    this.keysMemo = { source, keys };
    return keys;
  }

  // What the last frame's develop draw read: drawRows draws more of it.
  private lastOutput: { srcTex: WebGLTexture; applyRetouch: boolean } | null = null;

  // The frame's develop draw into its target. The first a program makes at each
  // size is waited on, with the extension stages in it said before and after,
  // so a draw that takes the graphics driver down is pinned on them.
  private drawOutput(srcTex: WebGLTexture, applyRetouch: boolean): void {
    this.lastOutput = { srcTex, applyRetouch };
    const target = this.outputTarget();
    const report = this.reportStage;
    const program = this.developProgram();
    const cost = drawCost(target.w, target.h);
    const drawn = this.drawnPrograms.get(program);
    const detail = this.frameDetail;
    const win = this.frameWindow;
    if (!report || drawn?.has(cost) || this.gl.isContextLost()) {
      this.drawDevelop(srcTex, applyRetouch, target, detail, win);
      return;
    }
    const stages = this.keysOf(this.programStageIds);
    // Stages that each finished a develop draw this size, in whatever program,
    // are not waited on again in a new one.
    if (stages.length > 0 && stages.every((key) => this.drawnStages.has(`${key}|${cost}`))) {
      this.drawnPrograms.set(program, (drawn ?? new Set<string>()).add(cost));
      this.drawDevelop(srcTex, applyRetouch, target, detail, win);
      return;
    }
    if (stages.length > 0) {
      settleQueuedDraws(this.gl);
      if (this.gl.isContextLost()) {
        this.drawDevelop(srcTex, applyRetouch, target, detail, win);
        return;
      }
      report({ phase: "drawStart", stages, cost });
    }
    let confirmed = false;
    try {
      this.drawDevelop(srcTex, applyRetouch, target, detail, win);
      // The canvas reads as 8-bit; a redirect's target says what it reads as. A
      // target it can't read confirms nothing, and is waited on again next time.
      confirmed = stages.length === 0 || readOnePixel(this.gl, target.fbo === null ? this.gl.UNSIGNED_BYTE : undefined);
    } finally {
      if (stages.length > 0 && !this.gl.isContextLost()) report({ phase: "drawEnd", stages, cost, drawn: confirmed });
    }
    if (!confirmed) return;
    this.drawnPrograms.set(program, (drawn ?? new Set<string>()).add(cost));
    for (const key of stages) this.drawnStages.add(`${key}|${cost}`);
  }

  /** The stages this renderer draws: the set it was handed, and the pre-pass
   *  of the transform it draws with (transform-prepass.ts). The same object
   *  until either changes, which the memos built from it key on. */
  private stageList(): StageSet {
    const source = this.stageSource();
    const pipeline = this.pipeline;
    const m = this.stageListMemo;
    if (m && m.source === source && m.pipeline === pipeline && (!m.stage || !isCrashed(m.stage))) return m.list;
    // A pre-pass the GPU crash guard blames stays out, as a blamed extension
    // stage does (withoutCrashed); the frame then draws with the built-in.
    const made = prepassStageOf(pipeline);
    const stage = made && !isCrashed(made) ? made : null;
    if (stage) this.prepassIds.add(stage.id);
    // Stages that belong to another transform stay out (transform-stages.ts).
    const own = stagesForTransform(source, pipeline.id);
    const kept = own === source ? "" : pipeline.id;
    // A pipeline resolved again under the same signature keeps the same stage,
    // and the set its identity, as does a transform drawn with before.
    if (this.stageLists?.handed !== source) this.stageLists = { handed: source, byKept: new Map() };
    const seen = this.stageLists.byKept.get(kept);
    const list =
      seen && seen.stage === stage
        ? seen.list
        : stage
          ? [...(Array.isArray(own) ? own : Object.values(own)), stage]
          : own;
    this.stageLists.byKept.set(kept, { stage, list });
    this.stageListMemo = { source, pipeline, stage, kept, list };
    return list;
  }

  private currentStages(): readonly ProcessingStageContribution[] {
    const source = this.stageList();
    return Array.isArray(source) ? source : Object.values(source);
  }

  /** The ids of the stages in the set, those that belong to another transform
   *  included, and of every transform pre-pass this renderer has drawn with: a
   *  photo switching transforms is not the set shrinking, and keeps the other
   *  transform's programs. */
  private currentStageIds(): ReadonlySet<string> {
    const held = this.stageSource();
    const handed = Array.isArray(held) ? held : Object.values(held);
    return new Set([...this.currentStages().map((s) => s.id), ...handed.map((s) => s.id), ...this.prepassIds]);
  }

  /** The pipeline frames of `variant` draw with: the photo's transform, or the
   *  built-in while its pre-pass is out of the stage set (quarantined, or
   *  blamed for a GPU crash), as its GLSL would read a result nothing made. */
  private drawingPipeline(variant: ShaderVariant = this.variant): ResolvedPipeline {
    const p = this.pipeline;
    const stage = prepassStageOf(p);
    if (!stage) return p;
    const quarantined = this.quarantined.get(stage.id)?.has(`${stageSignature(stage)}|${variantKey(variant)}`) ?? false;
    return quarantined || isCrashed(stage) ? BUILTIN_RESOLVED : p;
  }

  /** A set that lost a stage may now fit what the GPU's limits refused, so what
   *  was quarantined from the larger one is tried again: a stage that is broken
   *  alone is only found again. */
  private retryQuarantineIfShrunk(): void {
    if (this.quarantined.size === 0) return;
    // The stages the frame draws: one that belongs to another transform is out
    // of it, so a stage quarantined beside it is tried again.
    const ids = new Set(this.currentStages().map((s) => s.id));
    if ([...this.quarantinedFrom].every((id) => ids.has(id))) return;
    this.quarantined.clear();
    this.copiesMemo = null;
  }

  /** The stages `variant`'s program is built from: the current ones bar those
   *  quarantined for it. */
  private stagesFor(variant: ShaderVariant): readonly ProcessingStageContribution[] {
    const stages = this.currentStages();
    if (this.quarantined.size === 0) return stages;
    const vk = variantKey(variant);
    return stages.filter((s) => !this.quarantined.get(s.id)?.has(`${stageSignature(s)}|${vk}`));
  }

  /** Quarantine the extension stages `variant`'s program fails to build with,
   *  `failure` being how the whole set failed, and tell the owner of each. They
   *  are found by building it with fewer of them (isolateFailingStages), each
   *  build cached like any other. Only stages `frame` holds are suspects: one
   *  left out as dormant isn't in the program that failed. False when none is
   *  to blame: it fails without any of them, or the context was lost, which
   *  fails every build. */
  private quarantineFailing(
    p: ResolvedPipeline,
    variant: ShaderVariant,
    exit: ProgramExit | undefined,
    failure: unknown,
    inputOf: ProcessingStageContribution | undefined,
    frame: ProgramStages,
  ): boolean {
    const given = this.stagesFor(variant);
    const stages = given.filter((s) => frame.ids.has(s.id));
    const own = stages.filter(isBuiltInStage);
    const contributed = stages.filter((s) => !isBuiltInStage(s));
    const lost = () => this.gl.isContextLost();
    const failing = isolateFailingStages(
      contributed,
      errorText(failure),
      (subset) => {
        const set = [...own, ...subset];
        try {
          const built = buildStageInjection(set, variant, this.samplerBudgetFor(variant, stages), inputOf, given);
          this.programs.entryFor(p, built, variant, new Set(set.map((s) => s.id)), exit);
          return null;
        } catch (err) {
          if (err instanceof ProgramBuilding) throw err;
          return errorText(err);
        }
      },
      undefined,
      lost,
    );
    if (failing.length === 0 || lost()) return false;
    this.quarantine(failing, variant);
    return true;
  }

  /** Leave `failing` out of `variant`'s programs until each is registered
   *  changed, and tell the owner of each. */
  private quarantine(failing: readonly FailingStage<ProcessingStageContribution>[], variant: ShaderVariant): void {
    this.quarantinedFrom = new Set(this.currentStages().map((s) => s.id));
    const vk = variantKey(variant);
    for (const { stage, log } of failing) {
      const signature = stageSignature(stage);
      const signed = this.quarantined.get(stage.id) ?? new Set<string>();
      signed.add(`${signature}|${vk}`);
      this.quarantined.set(stage.id, signed);
      // A transform's pre-pass belongs to no extension stage: like a transform
      // that fails to build, the photo draws with the built-in (drawingPipeline).
      if (isTransformPrepass(stage)) {
        console.error(`[pipeline] "${stage.id}" pre-pass can't be built; using built-in until it changes:`, log);
        continue;
      }
      console.error(`[renderer] stage "${stage.id}" can't be built; drawing without it until it changes:`, log);
      this.onStageQuarantined?.({ stageId: stage.id, signature, log });
    }
    this.injectionMemo = null;
    this.copiesMemo = null;
  }

  /** An extension stage whose pass failed this frame has no result for its
   *  inline glsl, which would read the raw source in its place (a glow lifting
   *  the whole frame): it is quarantined as a stage whose own glsl doesn't
   *  build is. True when one was, and the frame must be drawn again without it.
   *  A lost context fails every pass, which says nothing of the stage. */
  private quarantineFailedPasses(failures: readonly { stageId: string; error: unknown }[] = this.prepass.failedPasses): boolean {
    if (failures.length === 0 || this.gl.isContextLost()) return false;
    const stages = this.stagesFor(this.variant);
    const failing: FailingStage<ProcessingStageContribution>[] = [];
    for (const { stageId, error } of failures) {
      const stage = stages.find((s) => s.id === stageId);
      if (!stage || isBuiltInStage(stage) || failing.some((f) => f.stage === stage)) continue;
      failing.push({ stage, log: errorText(error) });
    }
    if (failing.length === 0) return false;
    this.quarantine(failing, this.variant);
    return true;
  }

  /** The develop program for `variant` and the injection it was built from. With
   *  more mask copies than this GPU's shader limits hold, it is built without them,
   *  and `dropped` names them. When it can't be built at all, the extension stages
   *  it fails for are quarantined and it is built without them; it throws only when
   *  no stage is to blame. `inputOf`: the stage a "stage-input" exit stops
   *  ahead of. A set past the shader's limits is drawn by a chain of programs
   *  where this context can draw one (`links`, the entry the last of them). */
  private developEntry(
    p: ResolvedPipeline,
    variant: ShaderVariant,
    exit: ProgramExit | undefined,
    inputOf?: ProcessingStageContribution,
  ): { entry: PipelineProgram; stages: ProgramStages; dropped: string[]; links: DrawLink[] } {
    for (;;) {
      let stages = this.stageInjection(variant, true, undefined, inputOf);
      let failure: unknown;
      // With limits set below the GPU's, a set past them isn't tried whole.
      const forced = this.programLimitsGiven && this.chainable(variant) ? this.layoutFor(stages, variant, inputOf) : null;
      const pastLimits = forced !== null && planChain(forced, this.programLimits).length > 1;
      if (!pastLimits) {
        try {
          const entry = this.programs.entryFor(p, stages.built, variant, stages.ids, exit);
          return { entry, stages, dropped: [], links: [] };
        } catch (err) {
          if (err instanceof ProgramBuilding) throw err;
          failure = err;
        }
      }
      const pastGpu = pastLimits || isLimitFailure(errorText(failure));
      if (pastGpu && this.skipDormant && !this.leavesOutDormant(variant)) {
        this.overflowedVersions.add(variant.version);
        continue;
      }
      // Stages the frame doesn't need sleep again first: one program is cheaper
      // to draw than a chain.
      if (pastGpu && this.sleepUnneeded(variant)) continue;
      if (pastGpu && this.chainable(variant)) {
        const chain = this.chainEntry(p, variant, exit, inputOf, stages, forced ?? this.layoutFor(stages, variant, inputOf));
        if (chain === "quarantined") continue;
        if (chain) return { entry: chain[chain.length - 1].entry, stages, dropped: [], links: chain };
        failure ??= new Error("the develop program can't be split within this GPU's limits");
      }
      const copies = this.maskCopies(variant);
      if (copies.sig !== "") {
        stages = this.stageInjection(variant, false, undefined, inputOf);
        try {
          const entry = this.programs.entryFor(p, stages.built, variant, stages.ids, exit);
          return { entry, stages, dropped: [...copies.slots.keys()], links: [] };
        } catch (err) {
          if (err instanceof ProgramBuilding) throw err;
          failure = err;
        }
      }
      // Each pass lets stages sleep or quarantines at least one more, so this ends.
      if (this.sleepUnneeded(variant)) continue;
      if (!this.quarantineFailing(p, variant, exit, failure, inputOf, stages)) throw failure;
    }
  }

  // The live view doesn't wait for the program a stage set it hasn't drawn
  // needs (a stage woken from dormancy, most often): the driver builds it
  // while frames are drawn with the program in use, without the new stages,
  // and programPending says so until programBuilt() finds it done. A capture,
  // probe or measurement, a split program and a context that can't ask the
  // driver about a build wait as before.
  private drawsWhileBuilding(
    p: ResolvedPipeline,
    variant: ShaderVariant,
    exit: ProgramExit | undefined,
    stages: ProgramStages,
  ): boolean {
    if (!this.skipDormant || !this.drawsViewStages || this.redirect || !this.program) return false;
    if (!this.programs.asksDriver || exit !== undefined || this.programExit !== undefined) return false;
    if (p.sig !== this.pipelineSig || variant !== this.variant) return false;
    const builds = this.buildsFor(p, variant, stages);
    let waiting = false;
    for (const b of builds) {
      if (this.programs.building(p, b.built, variant)) waiting = true;
      else if (this.programs.hasRoom && this.programs.submit(p, b.built, variant, b.ids)) waiting = true;
      else if (!this.programs.hasRoom) waiting = true;
    }
    if (!waiting) return false;
    this.awaited = { p, variant, builds };
    return true;
  }

  // The programs a live frame of `stages` needs that the cache doesn't hold:
  // the one program, or, once that failed on the shader's limits, the links of
  // its chain. Empty when the cache holds them all.
  private buildsFor(p: ResolvedPipeline, variant: ShaderVariant, stages: ProgramStages): ProgramBuild[] {
    const chainable = this.chainable(variant);
    // Limits given below the GPU's are planned against, as developEntry does.
    const forced =
      chainable && this.programLimitsGiven && planChain(this.chainPlan(stages, variant).layout, this.programLimits).length > 1;
    if (!forced) {
      if (!this.programs.holds(p, stages.built, variant)) return [{ built: stages.built, ids: stages.ids }];
      const failure = this.programs.failure(p, stages.built, variant);
      if (!chainable || failure === undefined || !isLimitFailure(errorText(failure))) return [];
    }
    const plan = this.chainPlan(stages, variant);
    const starts = plan.starts ?? planChain(plan.layout, this.programLimits, this.maxDrawBuffers);
    const builds: ProgramBuild[] = [];
    for (let i = 0; i < starts.length; i++) {
      const spec = linkSpec(plan.layout, starts, i);
      const built = this.linkInjection(plan, spec, stages, variant);
      if (!this.programs.holds(p, built, variant)) builds.push({ built, ids: linkStageIds(spec) });
    }
    return builds;
  }

  // Link `spec`'s injection, made once per plan. `inputOf`: the stage the
  // link's stage-input exit stops ahead of, when it holds one.
  private linkInjection(
    plan: ChainPlan,
    spec: LinkSpec,
    stages: ProgramStages,
    variant: ShaderVariant,
    inputOf?: ProcessingStageContribution,
  ): BuiltStageInjection {
    const key = `${spec.tag}|${inputOf ? stageKey(inputOf) : ""}`;
    let built = plan.links.get(key);
    if (!built) {
      built = buildStageInjection(stages.stages, variant, stages.samplerBudget, inputOf, stages.given, spec);
      plan.links.set(key, built);
    }
    return built;
  }

  /** Whether the last frame was drawn without stages whose program the driver
   *  is still building (drawsWhileBuilding): a frame drawn once programBuilt()
   *  says so shows them. */
  get programPending(): boolean {
    return this.awaited !== null;
  }

  /** Whether the program the last frame went without is built (or failed) by
   *  now, without waiting for the driver. */
  programBuilt(): boolean {
    const a = this.awaited;
    if (!a) return true;
    this.programs.settle();
    return !a.builds.some((b) => this.programs.building(a.p, b.built, a.variant));
  }

  // The samplers the stages may take before their results share one array
  // (stage-injection.ts layersResults). That array is one texture of a layer
  // per result at the prepasses' size, which ANGLE refuses past about 1.25 GB
  // (five layers of a 6984×4660 export). Where the frame can be split into a
  // chain, an array that would pass RESULT_ARRAY_BYTES isn't made: each result
  // keeps a sampler and a texture of its own, and links take the samplers.
  private samplerBudgetFor(variant: ShaderVariant, stages: readonly ProcessingStageContribution[]): number {
    if (!this.chainable(variant)) return this.samplerBudget;
    const results = stages.filter((s) => (s.passes?.length ?? 0) > 0).length;
    const { w, h } = this.prepassDims();
    return results * w * h * RESULT_LAYER_BYTES > this.resultArrayBytes ? Infinity : this.samplerBudget;
  }

  // Whether a frame of `variant` can be drawn by a chain of programs: version 2
  // and later (version 1's text is frozen), with float targets for the carry.
  private chainable(variant: ShaderVariant): boolean {
    return variant.fullInfo && this.caps.colorBufferFloat;
  }

  private layoutFor(stages: ProgramStages, variant: ShaderVariant, inputOf?: ProcessingStageContribution): ChainLayout {
    return this.chainPlan(stages, variant, inputOf).layout;
  }

  // A split program's layout, the link starts last built and each link's
  // injection, for the stage injection they were made from: a frame that comes
  // back to a set makes none of them again.
  private chainPlan(stages: ProgramStages, variant: ShaderVariant, inputOf?: ProcessingStageContribution): ChainPlan {
    let byInput = this.chainPlans.get(stages);
    if (!byInput) this.chainPlans.set(stages, (byInput = new Map()));
    const key = inputOf ? stageKey(inputOf) : "";
    let plan = byInput.get(key);
    if (!plan) {
      const layout = chainLayout(stages.stages, variant, stages.samplerBudget, inputOf, stages.given, this.maxDrawBuffers);
      plan = { layout, starts: null, links: new Map() };
      byInput.set(key, plan);
    }
    return plan;
  }

  /** The links that draw `stages` within the shader's limits: planned from
   *  estimates, a link that still passes them split in two and built again.
   *  With an exit, the links up to the one it stops in, that one built with it.
   *  "quarantined" when a link failed for its own stages, which are then left
   *  out; null when no chain can hold the set (a unit past the limits alone,
   *  or a carry needing more draw buffers than the context has). */
  private chainEntry(
    p: ResolvedPipeline,
    variant: ShaderVariant,
    exit: ProgramExit | undefined,
    inputOf: ProcessingStageContribution | undefined,
    stages: ProgramStages,
    layout: ChainLayout,
  ): DrawLink[] | "quarantined" | null {
    const plan = this.chainPlan(stages, variant, inputOf);
    let starts = plan.starts ?? planChain(layout, this.programLimits, this.maxDrawBuffers);
    const exitAt = exit ? exitUnit(layout, exit, inputOf) : undefined;
    for (;;) {
      const owner = exitAt === undefined ? starts.length - 1 : linkOfUnit(starts, exitAt);
      const links: DrawLink[] = [];
      let failed: { index: number; err: unknown } | null = null;
      let building: ProgramBuilding | null = null;
      for (let i = 0; i <= owner; i++) {
        const spec = linkSpec(layout, starts, i);
        if (spec.exit && maxCarryLayers(spec.exit.carry) > this.maxDrawBuffers) return null;
        const built = this.linkInjection(plan, spec, stages, variant, i === owner ? inputOf : undefined);
        const ids = linkStageIds(spec);
        // A measurement of the whole source is drawn in its own texels by every
        // link; ahead of the last its exit lies past the link's own.
        const linkExit = i === owner || drawsWholeSource(exit) ? exit : undefined;
        try {
          const entry = this.programs.entryFor(p, built, variant, ids, linkExit);
          links.push({
            entry,
            ...(spec.entry ? { carryIn: spec.entry.carry } : {}),
            ...(spec.exit ? { carryOut: spec.exit.carry } : {}),
            splits: new Set(built.splitsWritten),
            units: linkUnits(entry.uniforms, built, this.caps.combinedTextureUnits),
          });
        } catch (err) {
          // The links after it can build beside it.
          if (err instanceof ProgramBuilding) {
            building = err;
            continue;
          }
          failed = { index: i, err };
          break;
        }
      }
      if (building) throw building;
      if (!failed) {
        plan.starts = starts;
        return links;
      }
      if (this.gl.isContextLost()) throw failed.err;
      if (isLimitFailure(errorText(failed.err))) {
        const next = splitLink(starts, failed.index, layout.costs, chainCuts(layout, this.maxDrawBuffers));
        if (!next) return null;
        starts = next;
        continue;
      }
      return this.quarantineInLink(p, variant, layout, starts, failed.index, failed.err, stages) ? "quarantined" : null;
    }
  }

  /** Quarantine the extension stages link `index` of the chain fails to build
   *  with, found by building it with fewer of its own (isolateFailingStages).
   *  False when none is to blame. */
  private quarantineInLink(
    p: ResolvedPipeline,
    variant: ShaderVariant,
    layout: ChainLayout,
    starts: readonly number[],
    index: number,
    failure: unknown,
    stages: ProgramStages,
  ): boolean {
    const spec = linkSpec(layout, starts, index);
    const to = starts[index + 1] ?? layout.units.units.length;
    const own = new Set(layout.units.units.slice(starts[index], to).flatMap((u) => u.stageIds.map(stageOfCopy)));
    const candidates = this.stagesFor(variant).filter((s) => own.has(s.id) && !isBuiltInStage(s));
    const candidateIds = new Set(candidates.map((s) => s.id));
    const failing = isolateFailingStages(
      candidates,
      errorText(failure),
      (subset) => {
        const kept = new Set(subset.map((s) => s.id));
        const emits = new Set(
          [...spec.emits].filter((id) => !candidateIds.has(stageOfCopy(id)) || kept.has(stageOfCopy(id))),
        );
        const built = buildStageInjection(stages.stages, variant, stages.samplerBudget, undefined, stages.given, {
          ...spec,
          emits,
        });
        try {
          this.programs.entryFor(p, built, variant, new Set([...emits].map(stageOfCopy)));
          return null;
        } catch (err) {
          if (err instanceof ProgramBuilding) throw err;
          return errorText(err);
        }
      },
      undefined,
      () => this.gl.isContextLost(),
    );
    if (failing.length === 0 || this.gl.isContextLost()) return false;
    this.quarantine(failing, variant);
    return true;
  }

  /** With skipDormantStages, a program that can't be built while it holds
   *  stages this frame doesn't need (woken by an earlier photo, or every stage
   *  at once): those sleep again, and the frame's own wake without waking the
   *  rest with them. More stages than the GPU's uniforms hold can then still
   *  draw a photo that needs only some of them, before any is quarantined.
   *  True when one did. */
  private sleepUnneeded(variant: ShaderVariant): boolean {
    if (!this.skipDormant || !this.leavesOutDormant(variant)) return false;
    const copies = this.maskCopies(variant);
    const bag = this.frameBag(copies);
    const needed = new Set<string>();
    const sleepers: string[] = [];
    for (const s of copies.stages) {
      const rule = dormantRule(s);
      if (rule && (isDormant(rule, bag) || (s.viewOnly === true && !this.drawsViewStages))) {
        if (this.allAwake || this.awake.has(s.id)) sleepers.push(s.id);
        continue;
      }
      needed.add(s.id);
      if (isMaskInstance(s)) needed.add(s.instanceOf);
    }
    const sleeping = sleepers.filter((id) => !needed.has(id));
    if (sleeping.length === 0) return false;
    this.allAwake = false;
    for (const id of sleeping) this.awake.delete(id);
    for (const id of needed) this.awake.add(id);
    return true;
  }

  // `hinted`: stages taken as awake without waking them (prewarmStages).
  // `inputOf`: the stage a "stage-input" exit stops ahead of.
  private stageInjection(
    variant: ShaderVariant,
    withCopies = true,
    hinted?: ReadonlySet<string>,
    inputOf?: ProcessingStageContribution,
  ): ProgramStages {
    const source = this.stageList();
    let memo = this.injectionMemo;
    if (memo?.source !== source) {
      this.retryQuarantineIfShrunk();
      const handed = this.stageSource();
      memo = { handed, source, built: memo?.handed === handed ? memo.built : new Map() };
      this.injectionMemo = memo;
    }
    let builds = memo.built.get(source);
    if (!builds) {
      builds = new Map();
      memo.built.set(source, builds);
    }
    const copies = this.maskCopies(variant);
    const given = withCopies ? copies.stages : this.stagesFor(variant);
    const { stages, dormant } = this.withoutDormant(given, variant, this.frameBag(copies), hinted);
    const input = inputOf ? `|${stageKey(inputOf)}` : "";
    const budget = this.samplerBudgetFor(variant, stages);
    const key = `${variantKey(variant)}|${withCopies ? copies.sig : ""}|${dormant.join(",")}${input}|${budget}`;
    let built = builds.get(key);
    if (!built) {
      built = {
        built: buildStageInjection(stages, variant, budget, inputOf, given),
        ids: new Set(stages.map((s) => (isMaskInstance(s) ? s.instanceOf : s.id))),
        dormant,
        stages,
        given,
        samplerBudget: budget,
      };
      builds.set(key, built);
    }
    return built;
  }

  /** Whether `variant`'s frames leave dormant stages out: version 2 and later,
   *  and version 1 once its every-stage program has passed the GPU's limits. */
  private leavesOutDormant(variant: ShaderVariant): boolean {
    return variant.fullInfo || this.overflowedVersions.has(variant.version);
  }

  /** `stages` bar the dormant ones (skipDormantStages): on a frame that leaves
   *  them out (leavesOutDormant), each stage whose dormantWhen holds on `bag`
   *  that no frame has needed yet. A stage this frame needs is awake from now
   *  on, and a mask copy wakes its stage with it: the copy's block reads the
   *  stage's helpers and textures. A renderer that doesn't draw view-only
   *  stages never needs one: their values in its bag are the live view's. */
  private withoutDormant(
    stages: readonly ProcessingStageContribution[],
    variant: ShaderVariant,
    bag: Record<string, unknown>,
    hinted?: ReadonlySet<string>,
  ): { stages: readonly ProcessingStageContribution[]; dormant: string[] } {
    if (!this.skipDormant || this.allAwake || !this.leavesOutDormant(variant)) return { stages, dormant: [] };
    const asleep = new Set<string>();
    for (const s of stages) {
      if (this.awake.has(s.id)) continue;
      const rule = dormantRule(s);
      if (!rule) continue;
      if (isDormant(rule, bag) || (s.viewOnly === true && !this.drawsViewStages)) {
        asleep.add(s.id);
        continue;
      }
      if (this.wakeTogether) {
        this.allAwake = true;
        return { stages, dormant: [] };
      }
      this.wake(s.id);
      if (isMaskInstance(s)) this.wake(s.instanceOf);
    }
    const dormant = [...asleep].filter((id) => !this.awake.has(id) && !hinted?.has(id));
    if (dormant.length === 0) return { stages, dormant };
    return { stages: stages.filter((s) => !dormant.includes(s.id)), dormant };
  }

  /** Whether a stage that asks for the plain source (plainSource) is at work
   *  on `bag`: the photo then renders without the baseline tone, the camera
   *  baseline and channel reconstruction. A stage whose dormantWhen doesn't
   *  resolve to a rule is never judged at work. */
  private plainSourceWanted(bag: Record<string, unknown>): boolean {
    return this.currentStages().some((s) => {
      if (s.plainSource !== true) return false;
      const rule = dormantRule(s);
      return rule !== null && !isDormant(rule, bag);
    });
  }

  private wake(stageId: string): void {
    this.awake.add(stageId);
    for (const id of this.wakeGroups.get(stageId) ?? []) this.awake.add(id);
  }

  /** The registered stages with the copies the frame's masks call for. The
   *  copies' ids stay out of currentStageIds(): a program is released when a
   *  stage leaves, not when a photo has fewer masks using it. */
  private maskCopies(variant: ShaderVariant = this.variant): MaskInstances {
    const source = this.stageList();
    const masks = this.params?.masks ?? [];
    const m = this.copiesMemo;
    if (m && m.source === source && m.masks === masks && m.variant === variant) return m.copies;
    const copies = maskInstances(this.stagesFor(variant), masks, variant);
    this.copiesMemo = { source, masks, variant, copies };
    return copies;
  }

  /** The bag the stage uniforms and prepasses read this frame: the photo's,
   *  with the masks' values under their copies' keys. */
  private frameBag(copies: MaskInstances = this.maskCopies()): Record<string, unknown> {
    const derived = this.derivedValues;
    if (copies.sig === "" && Object.keys(derived).length === 0) return this.contributedParams;
    const m = this.frameBagMemo;
    if (m && m.params === this.contributedParams && m.derived === derived && m.copies === copies.bag) return m.bag;
    const bag = { ...this.contributedParams, ...derived, ...copies.bag };
    this.frameBagMemo = { params: this.contributedParams, derived, copies: copies.bag, bag };
    return bag;
  }

  /** The stage a "stage-input" measurement of `variant` stops ahead of: one of
   *  the stages its programs are built from (stagesFor), dormant or not, that
   *  has an input (hasInput). */
  private inputStage(id: string | undefined, variant: ShaderVariant): ProcessingStageContribution | undefined {
    if (id === undefined) return undefined;
    const stage = this.stagesFor(variant).find((s) => s.id === id);
    return stage && hasInput(stage) ? stage : undefined;
  }

  // Where a measurement's program stops: a mask probe's frame where the mask
  // components read `lin`, a scene measurement where the display transform
  // takes it, a decode measurement where the decode and noise-reduction stages
  // leave it, a mask measurement where the mask components read it, over the
  // whole source, and a stage-input measurement right ahead of its stage.
  private exitOf(
    { measure, stage, probe }: FrameMeasure,
    variant: ShaderVariant,
  ): { exit?: ProgramExit; inputOf?: ProcessingStageContribution } {
    if (probe?.point === "mask") return { exit: "mask" };
    if (measure === "scene" || measure === "decode") return { exit: measure };
    if (measure === "mask") return { exit: "mask-source" };
    if (measure !== "stage-input" && measure !== "stage-source") return {};
    const inputOf = this.inputStage(stage, variant);
    return inputOf ? { exit: `${measure}:${stageKey(inputOf)}`, inputOf } : {};
  }

  // `live`: for a frame render() draws to the canvas, which may go without a
  // program the driver is still building (drawsWhileBuilding). Any other sync
  // (a capture's, a probe's) leaves that frame's wait to the next live frame.
  // `measure`: what is drawn, when it isn't the frame itself.
  private syncPipeline(live = false, measure: FrameMeasure = this.redirect ?? {}) {
    if (live) this.awaited = null;
    const variant = this.params
      ? shaderVariantFor(this.params.processVersion, this.newestVersion)
      : this.variant;
    const p = this.drawingPipeline(variant);
    const { exit, inputOf } = this.exitOf(measure, variant);
    const stages = this.stageInjection(variant, true, undefined, inputOf);
    let built = stages.built;
    const unchanged =
      p.sig === this.pipelineSig &&
      built.sig === this.stageSig &&
      variant === this.variant &&
      exit === this.programExit;
    // Taken ahead of the early return: a re-registered default changes the
    // bindings and no signature.
    this.transformBindings = p.bindings ?? NO_TRANSFORM_BINDINGS;
    // A dormant stage registering leaves the program, and so the signatures, as
    // they were.
    if (unchanged) this.dormantIds = stages.dormant;
    // The stock transform and an empty stage set both sign as "", and the variant
    // starts at version 2, so a fresh renderer can already match its first frame:
    // equal signatures only mean "built" once a program exists.
    if (this.program && unchanged) return;
    if (live && this.drawsWhileBuilding(p, variant, exit, stages)) return;
    // Bar the transform's bindings, which render() binds only where the program
    // it draws with has a location, the renderer changes only once the program is
    // in hand: a build that throws leaves it on the stage set it was drawing with,
    // so switching back to that set finds its own bindings, not the failed set's.
    const stageIds = this.currentStageIds();
    // Dropped mask copies are named by the overflow notice.
    const chosen = this.developEntry(p, variant, exit, inputOf);
    const e = chosen.entry;
    built = chosen.stages.built;
    this.droppedCopies = chosen.dropped;
    this.dormantIds = chosen.stages.dormant;
    this.programStageIds = chosen.stages.ids;
    this.programStageList = chosen.stages.built.steps.flatMap((step) => (step.kind === "stage" ? [step.stageId] : []));
    this.programs.setCurrent(e, chosen.links.map((l) => l.entry));
    if (this.links.length > 0 && chosen.links.length === 0) this.carryTargets.release();
    this.links = chosen.links;
    // A stage-set change invalidates the pass programs and prepass results of
    // the stages it changed (stageSetChanged), and every split. No process
    // version changes stageSig, so a photo on the other version keeps both
    // (each kept under its version).
    if (stageSetOf(built.sig) !== stageSetOf(this.stageSig)) {
      this.splitTokens.clear();
      // A stage that left the set (its extension was turned off) takes its
      // programs and prepass targets with it.
      this.programs.releaseWithout(stageIds);
      this.prepass.stageSetChanged(built.prepass);
      this.windowRunner.stageSetChanged(built.prepass);
    }
    this.contributedBindings = built.bindings;
    this.maskSlotBindings = built.maskSlots;
    this.stageTextureBindings = built.textureBindings;
    this.prepassStages = built.prepass;
    // The built-in denoiser is in the set only while no extension's noise
    // reduction supersedes it. Where it can't run, the core block, which reads
    // only the source's mips, takes its place.
    const denoiserInSet = built.prepass.some((s) => s.stageId === BUILTIN_DENOISE_ID);
    this.coreNRStandsIn = denoiserInSet && !this.prepass.denoiserRunnable();
    this.skipCoreNR = denoiserInSet ? !this.coreNRStandsIn : built.hasNoiseReduction;
    // The detail gain scales what the built-in kinds leave in `lin`, the built-in
    // denoiser's result included; a stage that rebuilds the colour ahead of it
    // hands it a picture it knows nothing of.
    this.rebuilders = built.rebuilders;
    this.fillers = built.fillers;
    this.readsBrushesPast = built.readsBrushesPast;
    this.geometryWarped = built.injection.srcUv.trim() !== "";
    this.program = e.program;
    this.uniforms = e.uniforms;
    this.pipelineSkipBase = e.skipBase;
    this.pipelineSkipShoulder = e.skipShoulder;
    this.pipelineSig = p.sig;
    this.stageSig = built.sig;
    this.variant = variant;
    this.programExit = exit;
  }

  // The program syncPipeline() last selected. Every draw path syncs first, so a
  // null here is a bug; drawing without a program only raises a GL error and
  // leaves the frame blank, which is why this throws instead.
  private developProgram(): WebGLProgram {
    if (!this.program) throw new Error("WebGLRenderer: drew before syncPipeline() built a program");
    return this.program;
  }

  // `viewOverlays: false` draws without the clipping warning, the mask tint
  // and the sharpening preview, which are for the eye: a frame an extension
  // measures (a gain map, which shadow clipping would paint blue) leaves them
  // out, as computeHistogram does. The view state itself is kept. `whole`: the
  // frame is handed over rather than shown, so it waits for a program still
  // building instead of going without its stages.
  render(options: { viewOverlays?: boolean; whole?: boolean } = {}): void {
    if (!this.hasImage || !this.params) return;
    const overlays = options.viewOverlays ?? true;
    this.programs.settle();
    this.prepass.settle();
    this.syncPipeline(!this.redirect && options.whole !== true);
    // Only a frame for the eye on the canvas draws the detail gain, an as-shown
    // capture included: a measurement or a probe reads the source's own texels.
    // A native window serving the view takes the gain's place; until its
    // prepasses are done the frame is drawn from the held source alone.
    // Before the view settles, only a window whose results are all held is
    // drawn; a frame without one is the held source's, gain and size included.
    const live = overlays && !this.redirect;
    const held = live ? this.liveWindow() : null;
    const windowPrepass = held && this.params ? this.windowPrepassFrame(held, this.params, overlays && this.drawsViewStages) : null;
    const windowed =
      held && windowPrepass && (this.windowRuns || this.windowRunner.holdsResults(windowPrepass)) ? held : null;
    if (held && !windowed) this.wantsWindow = true;
    this.frameWindow = null;
    this.windowPending = false;
    this.frameDetail = live && !windowed ? this.liveDetail() : null;
    // A redirect draws into a target of its own size: sizing the canvas for it
    // would only reallocate the live frame's (and drop its detail gain's size).
    if (!this.redirect) this.resize(this.frameDetail ?? windowed);
    const p = this.params;

    // The mask atlas depends on the source's aspect and the bag (coverage-kind
    // stage textures) as well as the params, and is baked once per frame here
    // however many params came since the last.
    this.updateMaskTexture(p.masks);

    // Uniform values are a program's own, so a chain's are bound to each of its
    // programs in turn (program-chain.ts). The links' textures are this frame's
    // alone: a result the frame doesn't draw may have gone with the last photo.
    this.linkTextures.clear();
    if (!this.redrawSource(p)) return this.render(options);
    const source = this.developSource;
    this.forEachLink(() => this.bindProgramState(overlays, p));
    const bag = this.frameBag();
    const viewStages = overlays && this.drawsViewStages;

    // The stages that patch the source (Heal's): whether any patches this frame,
    // and what the patched copy depends on, which keys the prepass cache (e.g.
    // denoise, which the default Colour NR keeps on): without it the patched
    // result stays stale until an app restart clears the prepass result targets.
    const patch = this.patchOf(bag);
    const hasRetouch = patch.active;
    const { w: devW, h: devH } = this.prepassDims();
    const patched =
      hasRetouch &&
      this.imageWidth > 0 &&
      this.imageHeight > 0 &&
      this.patchedSource.bake(devW, devH, this.variant, () => this.drawPatchPass());
    const developed = this.patchedSource.texture;
    if (patched && developed) {
      // Prepasses (e.g. denoise) read the PATCHED source so heal happens before
      // detail; results are bound onto the main program for pass 2. The patched
      // source varies with retouch/heal geometry, so fold those into the cache key,
      // and with the process version and the copy's format, which decide what it
      // clips: a photo on the other version must not reuse this one's result.
      this.prepass.run(
        this.prepassFrame(
          developed,
          { w: devW, h: devH },
          `${source.sig}|p${patch.sig}` +
            `|${variantKey(this.variant)}:${this.patchedSource.format}`,
          false,
          p,
          viewStages,
        ),
      );
      if (this.quarantineFailedPasses()) return this.render(options);
      // Pass 2 -> develop from the patched copy (now the spot is already gone,
      // so texture/clarity/sharpening can't invert it). Retouch off this pass.
      this.drawOutput(developed, false);
    } else {
      // No retouch (or no offscreen target): single pass. The in-shader retouch
      // is the fallback when the framebuffer can't be created.
      this.prepass.run(this.prepassFrame(source.tex, source.size, source.sig, hasRetouch, p, viewStages));
      if (this.quarantineFailedPasses()) return this.render(options);
      if (windowed && windowPrepass && this.runWindow(windowed, windowPrepass)) this.frameWindow = windowed;
      else if (windowed) this.wantsWindow = true;
      this.drawOutput(source.tex, hasRetouch);
    }
  }

  // Everything render() binds on the program in use, bar the draw's own
  // (drawDevelop): the frame's settings, the stage uniforms and textures.
  private bindProgramState(overlays: boolean, p: DevelopParams): void {
    const gl = this.gl;
    const u = this.uniforms;
    gl.useProgram(this.developProgram());

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.developSource.tex);
    gl.uniform1i(u.uImage, 0);

    // The tag tells the compositor how to read the canvas. An export frame
    // keeps sRGB whatever it encodes: export reads the canvas back through
    // toBlob and drawImage, which convert out of the tag. Retagging
    // reallocates and clears the buffer, so it happens only on a change, and
    // never for a frame redirected away from the canvas.
    const tag = this.bindOutputSpace(!this.redirect?.measure);
    if (!this.redirect && this.canTagBuffer && gl.drawingBufferColorSpace !== tag) {
      gl.drawingBufferColorSpace = tag;
    }

    gl.uniform1i(u.uLinear, this.linear ? 1 : 0);
    gl.uniform1i(u.uIsFallbackPreview, this.isFallbackPreview ? 1 : 0);
    // A replacement pipeline that brings its own look (AgX, ACES, …) can drop
    // the default RAW base curve and, separately, the core tone shoulder.
    // The camera exposure isn't part of that look, so it stays with every RAW.
    const plain = this.plainSourceWanted(this.frameBag());
    const baseCurve = this.applyBaseCurve && !this.pipelineSkipBase && !plain;
    gl.uniform1i(u.uApplyBaseCurve, baseCurve ? 1 : 0);
    gl.uniform1f(u.uBaselineGain, this.applyBaseCurve && !plain ? this.baselineGain : 1);
    gl.uniform1f(u.uBaselineShadows, this.baselineShadows / 100);
    gl.uniform1i(u.uApplyToneShoulder, toneShoulderOn(this.variant, this.pipelineSkipShoulder) ? 1 : 0);
    // A mask's coverage shown (a mask being painted or picked) stands the
    // clipping warning down: the program draws one or the other, and the
    // warning hid the mask altogether.
    const maskShown = this.vizMask >= 0 && this.vizStrength > 0;
    gl.uniform1i(u.uShowClipping, overlays && !maskShown ? this.showClipping & clippingBits(this.variant) : 0);
    gl.uniform3f(u.uOutsideColor, this.outsideColor[0], this.outsideColor[1], this.outsideColor[2]);
    gl.uniform1i(u.uVizMask, overlays ? this.vizMask : -1);
    gl.uniform3f(u.uVizColor, this.vizColor[0], this.vizColor[1], this.vizColor[2]);
    gl.uniform1f(u.uVizStrength, this.vizStrength);
    gl.uniform1i(u.uSharpenViz, overlays ? this.sharpenViz : 0);
    const viewStages = overlays && this.drawsViewStages;
    this.viewStagesOn = viewStages;
    gl.uniform1i(u[VIEW_STAGES_UNIFORM], viewStages ? 1 : 0);
    // An output probe and a pre-output measurement (output sharpening, a
    // float capture) read `c` as the output stage receives it, unencoded.
    const raw = this.redirect?.probe?.point === "output" || this.redirect?.measure === "pre-output";
    gl.uniform1i(u.uRawHistogram, raw ? 1 : 0);
    // GLSL zero-initializes uniforms, and 0 is a valid split index: every
    // draw but a split's must run with -1.
    gl.uniform1i(u.uSplitAt, -1);
    // The core block's luminance branch measures detail against the source's
    // mips, which never carry the baseline tone, so behind it the branch shrinks
    // the tone's lift instead of noise and shifts the shadows. Standing in for
    // the denoiser there, the block reduces colour noise only.
    const luminanceNR = this.coreNRStandsIn && baseCurve ? 0 : p.luminanceNR;
    gl.uniform1f(u.uLuminanceNR, luminanceNR);
    // Luminance NR smooths what the gain would bring back, so the gain gives way to it.
    gl.uniform1f(u.uDetailAmount, 1 - Math.min(100, Math.max(0, luminanceNR)) / 100);
    gl.uniform1i(u.uSkipCoreNR, this.skipCoreNR ? 1 : 0);
    gl.uniform1f(u.uLumNRDetail, p.luminanceNRDetail);
    gl.uniform1f(u.uLumNRContrast, p.luminanceNRContrast);
    gl.uniform1f(u.uLumNRShadows, p.luminanceNRShadows);
    gl.uniform1f(u.uLumNRHighlights, p.luminanceNRHighlights);
    gl.uniform1f(u.uColorNR, p.colorNR);
    gl.uniform1f(u.uColorNRDetail, p.colorNRDetail);
    gl.uniform1f(u.uColorNRSmooth, p.colorNRSmoothness);
    gl.uniform1f(u.uAsShotTemperature, this.asShotTemperature);
    // A display-referred source's highlights were rendered, not clipped by a
    // sensor: nothing to reconstruct. A stage asking for the plain source reads
    // the sensor's values as they are, clipped channels included.
    gl.uniform1f(u.uClipThreshold, this.linear && !this.displayReferred && !plain ? 0.98 : 0.0);

    const vp = this.redirect?.probe?.roi ?? this.redirect?.region ?? this.roi;
    gl.uniform4f(u.uViewport, vp ? vp.x : 0, vp ? vp.y : 0, vp ? vp.w : 1, vp ? vp.h : 1);

    // Extension-contributed stage uniforms, driven by the generic param bag.
    // Uniforms persist on the program, so binding here once (before the draw
    // passes below) covers both the single-pass and retouch two-pass paths.
    const bag = this.frameBag();
    const aspect = this.imageAspect;
    this.bindContributed(this.contributedBindings, bag);
    for (const b of this.transformBindings) {
      const loc = u[b.qualifiedKey];
      if (loc == null) continue;
      const held = bag[b.qualifiedKey];
      const value = isUniformValue(held, b.glslType) ? held : b.default;
      // Nine numbers either way: isUniformValue took the value for mat3, and
      // registration refuses a mat3 default it wouldn't take.
      if (b.glslType === "mat3") gl.uniformMatrix3fv(loc, false, value as number[]);
      else bindUniformByType(gl, loc, b.glslType, value);
    }

    // Extension stage textures (baked LUT atlases). Bound to units 12.. (above
    // the fixed 0-7 and prepass 8-11 ranges; prepass results only take the ones
    // left over), so they stay resident through the mask/retouch binds below and
    // the draw passes. Like the scalar uniforms, the sampler binding persists on
    // the program across both draw paths.
    // Official stages' per-photo tables take the units the program bound them
    // at itself (PHOTO_TEX_UNITS), then the units after the stage textures.
    {
      const units = this.linkUnitsNow ?? stageTextureUnits(this.stageTextureBindings);
      for (const tb of this.stageTextureBindings) {
        const unit = units.get(tb.qualifiedKey);
        const loc = u[tb.qualifiedKey];
        if (unit === undefined || loc == null) continue;
        // Unreachable while the program compiles (it declares fewer samplers
        // than the context has units); a table drawn from another unit is wrong.
        if (unit >= this.caps.combinedTextureUnits)
          throw new Error(`stage texture "${tb.qualifiedKey}" needs unit ${unit}; this GPU has ${this.caps.combinedTextureUnits} units`);
        gl.activeTexture(gl.TEXTURE0 + unit);
        const tex =
          tb.kind === "photo"
            ? this.ensureStageTexture(tb.qualifiedKey, photoTextureData(bag[tb.qualifiedKey]), this.uploadedPhotoTex)
            : tb.kind === "atlas"
              ? this.ensureStageTexture(tb.qualifiedKey, this.atlas(tb.qualifiedKey, bag[tb.qualifiedKey]).data, this.uploadedPhotoTex)
              : tb.kind === "paint"
                ? this.ensureStageTexture(tb.qualifiedKey, this.paint(tb.qualifiedKey, bag[tb.qualifiedKey], rebuildsSource(this.fillers, this.prepassStages, bag)), this.uploadedPhotoTex)
                : tb.kind === "layers"
                  ? this.ensureLayersTexture(boundStageTextureKey(tb.qualifiedKey, bag))
                  : this.ensureStageTexture(boundStageTextureKey(tb.qualifiedKey, bag));
        gl.bindTexture(this.targetOf(tex), tex);
        gl.uniform1i(loc, unit);
        this.linkTextures.set(tb.qualifiedKey, tex);
      }
    }

    // Masks + retouch
    gl.uniform1f(u.uImageAspect, aspect);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.maskTexture);
    gl.uniform1i(u.uMaskTex, 2);
    for (const tb of this.stageTextureBindings) {
      if (tb.kind !== "coverage") continue;
      const loc = u[tb.qualifiedKey];
      if (loc != null) gl.uniform1i(loc, this.maskChannelOf[tb.qualifiedKey] ?? -1);
    }

    gl.uniform1i(u.uHaveDeveloped, 0);

    // Keep unit 4 (uDevelopedSrc, and uDetail from version 2) pointed at a valid
    // texture; a draw with the detail gain binds the gain there itself.
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.developSource.tex);
    gl.uniform1i(u.uDevelopedSrc, 4);
    gl.uniform1i(u.uDetail, DETAIL_UNIT);
    gl.uniform1i(u.uWinTex, DETAIL_UNIT);
  }

  private outputTarget(): DrawTarget {
    return this.redirect ?? { fbo: null, w: this.canvas.width, h: this.canvas.height };
  }

  // One develop draw of the main program over `srcTex` into `target`, with
  // the prepass results produced so far this frame. The main draws and the
  // split draws all go through here, so a per-draw uniform added later can't
  // reach one and miss another. `detail`: the gain a live windowed frame draws
  // with; every other draw, a split's included, draws without. A chain draws
  // its links up to `upTo` in turn, each but that one into the carry.
  private drawDevelop(
    srcTex: WebGLTexture,
    applyRetouch: boolean,
    target: DrawTarget,
    detail: UploadedGain | null = null,
    win: UploadedWindow | null = null,
    upTo = this.links.length - 1,
  ): void {
    if (this.links.length === 0) {
      this.drawProgram(srcTex, applyRetouch, target, detail, win);
      return;
    }
    this.drawChain(upTo, target, (into) => this.drawProgram(srcTex, applyRetouch, into, detail, win));
  }

  // Draws the links up to `upTo` with `draw`, which draws the program in use
  // into the target it is handed: each link but the last into the carry
  // targets, which the next reads back at the same pixel.
  //
  // A carry of the whole target may be more than the GPU gives (a full-size
  // export of a long chain): the frame is then drawn in bands of rows, each
  // carried through the links on its own. The links draw a band into the
  // carry by placing the whole target's viewport `offsetY` rows down, so every
  // pixel computes what it would in one pass; the last draws into the
  // target, held to the band.
  private drawChain(upTo: number, target: DrawTarget, draw: (into: DrawTarget) => void): void {
    const gl = this.gl;
    const masks = this.params?.masks.length ?? 0;
    const most = Math.max(...this.links.map((l) => (l.carryOut ? maxCarryLayers(l.carryOut) : 1)));
    const first = -(target.offsetY ?? 0);
    const held = Math.min(target.rows ?? target.h, target.h - first);
    const carried = this.maxCarryRows ?? target.carryRows ?? this.rowsAtATime(target, 1);
    const band = this.carryBand(target.w, Math.min(held, carried), most, upTo >= 2 ? 2 : 1);
    try {
      for (let y0 = first; y0 < first + held; y0 += band) {
        const rows = Math.min(band, first + held - y0);
        const banded = rows < held;
        this.forEachLink((link, i) => {
          if (!link || i > upTo) return;
          let into = target;
          if (i < upTo && link.carryOut) {
            const layers = carryLayers(link.carryOut, masks);
            const carry = this.carryTargets.target((i % 2) as 0 | 1, target.w, band, layers, most);
            if (!carry) throw new Error(`the develop program's carry can't be allocated at ${target.w}×${band}`);
            into = { fbo: carry.fbo, w: target.w, h: target.h, offsetY: -y0 };
          }
          gl.activeTexture(gl.TEXTURE0 + SCRATCH_UNIT);
          const read = i > 0 ? this.carryTargets.texture(((i - 1) % 2) as 0 | 1, target.w, band) : null;
          gl.bindTexture(gl.TEXTURE_2D_ARRAY, read);
          if (link.carryIn) {
            gl.uniform1i(this.uniforms[CARRY_SAMPLER], SCRATCH_UNIT);
            gl.uniform1i(this.uniforms[CARRY_LAYERS_UNIFORM], carryLayers(link.carryIn, masks));
            gl.uniform2i(this.uniforms[CARRY_ORIGIN_UNIFORM], 0, into === target ? y0 - first : 0);
          }
          if (banded && into === target) {
            gl.enable(gl.SCISSOR_TEST);
            gl.scissor(0, y0 - first, target.w, rows);
          }
          this.bindLinkTextures(link);
          draw(into);
          gl.disable(gl.SCISSOR_TEST);
        });
      }
    } finally {
      gl.disable(gl.SCISSOR_TEST);
      gl.activeTexture(gl.TEXTURE0 + SCRATCH_UNIT);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
      gl.activeTexture(gl.TEXTURE0);
    }
  }

  // Binds `link`'s stage textures and prepass results at its own units, which
  // the links after it bound theirs at since. `only`: the names to bind.
  private bindLinkTextures(link: DrawLink, only?: (name: string) => boolean): void {
    const gl = this.gl;
    for (const [name, unit] of link.units) {
      const tex = this.linkTextures.get(name);
      if (!tex || (only && !only(name))) continue;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(this.targetOf(tex), tex);
    }
    gl.activeTexture(gl.TEXTURE0);
  }

  // The rows a chain's carry holds at width `w`: `rows` when the GPU gives the
  // carry arrays at that size, else half as many, and so on down to one row.
  private carryBand(w: number, rows: number, layers: number, slots: 1 | 2): number {
    let band = rows;
    while (!this.carryTargets.reserve(w, band, layers, slots)) {
      if (band <= 1) throw new Error(`the develop program's carry can't be allocated at ${w}×${band}`);
      band = Math.ceil(band / 2);
    }
    return band;
  }

  // The histogram's and Upright's draw of what the last render() bound, into
  // `fbo` at w×h: a chain's links in turn.
  private redrawBound(fbo: WebGLFramebuffer, w: number, h: number): void {
    const gl = this.gl;
    if (this.links.length === 0) {
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      return;
    }
    this.drawChain(this.links.length - 1, { fbo, w, h }, (into) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, into.fbo);
      gl.viewport(0, into.offsetY ?? 0, into.w, into.h);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    });
  }

  // Calls `fn` with each program a frame draws with, in use while it runs: a
  // chain's links in order, or the one program. The frame's program is in use
  // after.
  private forEachLink(fn: (link: DrawLink | null, index: number) => void): void {
    if (this.links.length === 0) {
      this.gl.useProgram(this.developProgram());
      fn(null, 0);
      return;
    }
    const program = this.program;
    const uniforms = this.uniforms;
    try {
      this.links.forEach((link, i) => {
        this.program = link.entry.program;
        this.uniforms = link.entry.uniforms;
        this.linkUnitsNow = link.units;
        this.gl.useProgram(this.program);
        fn(link, i);
      });
    } finally {
      this.program = program;
      this.uniforms = uniforms;
      this.linkUnitsNow = null;
      this.gl.useProgram(program);
    }
  }

  // One draw of the program in use over `srcTex` into `target`.
  private drawProgram(
    srcTex: WebGLTexture,
    applyRetouch: boolean,
    target: DrawTarget,
    detail: UploadedGain | null,
    win: UploadedWindow | null,
  ): void {
    const gl = this.gl;
    const u = this.uniforms;
    gl.useProgram(this.developProgram());
    this.bindPrepassResults(win !== null);
    this.bindMaskSlots();
    this.bindDetail(detail);
    this.bindWindow(win);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.viewport(0, target.offsetY ?? 0, target.w, target.h);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.uniform1i(u.uImage, 0);
    gl.uniform1i(u.uPatchPass, 0);
    gl.uniform1i(u.uApplyRetouch, applyRetouch ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  // Render the current frame into an RGBA16F framebuffer and read back the
  // float pixels — top-down, RGBA, display-encoded in [0,1]: the output encode
  // clamps, so no value exceeds 1 or falls below 0, however much headroom the
  // frame had. Drives the same render() path as the canvas, so all
  // develop/extension stages are baked in. Returns null when float render
  // targets aren't available, so the caller falls back to the 8-bit path.
  captureFloatFrame(): { data: Float32Array; width: number; height: number } | null {
    if (!this.hasImage || !this.params || !this.caps.colorBufferFloat) return null;
    // Size the canvas/viewport exactly as a normal render would (crop-capped).
    this.syncPipeline();
    this.resize();
    const w = this.canvas.width;
    const h = this.canvas.height;
    const raw = this.drawFloat(w, h);
    if (!raw) return null;
    return { data: topDown(raw, w, h), width: w, height: h };
  }

  /** captureFloatFrame's frame as 16-bit codes (quantise16), with no float copy of the
   *  whole frame. Null in the same cases. */
  captureCodes16(): { data: Uint16Array; width: number; height: number } | null {
    const frame = this.codesFrame();
    const whole = frame && wholeExport(frame, (codes) => this.drawCodes(frame, codes));
    return whole && { data: whole.data, width: whole.width, height: whole.height };
  }

  /** captureCodes16's frame handed to `take` in bands, so nothing holds all of it. */
  captureRows16(take: TakeRows): { width: number; height: number } | null {
    const frame = this.codesFrame();
    return frame && this.drawCodes(frame, take) && { width: frame.w, height: frame.h };
  }

  private codesFrame(): BandedFrame | null {
    if (!this.hasImage || !this.params || !this.caps.colorBufferFloat) return null;
    // Size the canvas exactly as a normal render would (crop-capped).
    this.syncPipeline();
    this.resize();
    return this.bandedFrame(this.codesSize(), 1);
  }

  private drawCodes(frame: BandedFrame, codes: CodesInto): ExportTarget | null {
    return drawExport(
      this.gl,
      frame,
      ["float16"],
      (fbo, _kind, drawn) => {
        for (const band of bandsOf(frame.h, frame.bandRows)) {
          this.drawRows(fbo, band, band.y0 === 0, frame);
          if (!drawn(band)) return false;
        }
        return true;
      },
      codes,
    );
  }

  /** The current frame as floats at the frame's own size, RGBA, top-down, in
   *  `space`: converted from perceptual Rec.709 texel by texel, then averaged
   *  down where `captureEdge` (measureSize) caps its long edge. At
   *  "pre-output" it is the signed `c` the output stage receives, at "output"
   *  what the output stage makes of it: sRGB as long as no export output space
   *  is set, which holds for the worker's live and thumb renderers. At "scene"
   *  it is the scene-linear `lin` the display transform receives, at
   *  "decode" the linear `lin` the decode and noise-reduction stages leave, and
   *  at "mask" the scene-linear `lin` the mask components compare, over the
   *  whole uncropped source at the prepasses' size, without the geometry
   *  stages, its rows the source's (row 0 at source v 0). At "stage-input" it
   *  is the colour the stage `stage` receives, drawn as "scene" is: null for
   *  a stage that isn't in the set or that no measured frame runs
   *  (inputStage). A
   *  measurement, like an export frame: without the view's overlays, the
   *  screen's space, the monitor profile or the proof. Null with no source,
   *  without float render targets, or when a target can't be allocated or
   *  completed. */
  readFloatFrame(
    point: ReadPoint,
    captureEdge = Infinity,
    space: StageSpace = DEFAULT_CAPTURE_SPACE,
    stage?: string,
  ): { data: Float32Array; width: number; height: number } | null {
    if (!this.hasImage || !this.params || !this.caps.colorBufferFloat) return null;
    this.syncPipeline(false, this.framesStandAlone ? { measure: point, stage } : {});
    if (point === "stage-input" && !this.inputStage(stage, this.variant)) return null;
    this.resize();
    const gl = this.gl;
    // A mask measurement is the whole source, at the prepasses' size, whose
    // rows are the source's: row 0 is source v 0, as read back.
    const wholeSource = point === "mask";
    const full = wholeSource ? this.prepassDims() : this.frameSize;
    const { width: w, height: h } = measureSize(full.w, full.h, captureEdge);
    let raw: Float32Array | null;
    try {
      // As for an export: a driver may refuse a target, or report the memory
      // only at the first draw into it, leaving that draw undefined. The queue
      // is emptied first, so only this frame's errors are read, and none is
      // left for the next reader.
      ranOutOfMemory(gl);
      if (w === full.w && h === full.h && isIdentitySpace(space, "display")) {
        raw = this.drawFloat(w, h, { measure: point, stage }, gl.RGBA32F);
        if (ranOutOfMemory(gl)) raw = null;
      } else {
        // Converted and averaged down on the GPU from the full view's frame:
        // the worker does no work per pixel, the read-back shrinks with the
        // frame, and the detail tools still act at the view's scale, as a
        // smaller view of it shows them.
        raw = this.readback.downsampled(full, { w, h }, space, (fbo) =>
          this.drawRedirected({ fbo, ...full, measure: point, stage }),
        );
      }
    } finally {
      // A scene capture's program isn't the frame's.
      if (!this.framesStandAlone) this.syncPipeline();
      this.bindFrameState();
    }
    return raw && { data: wholeSource ? raw : topDown(raw, w, h), width: w, height: h };
  }

  /** The colour stage `stage` receives over the whole uncropped source, without
   *  the geometry stages: 8-bit sRGB, RGBA, its rows from the top, its long edge at
   *  most `maxEdge`. What a layer is made from (api.layers.input). Null where
   *  readFloatFrame gives none. */
  readStageSource(stage: string, maxEdge: number): StageSource | null {
    if (!this.hasImage || !this.params || !this.caps.colorBufferFloat) return null;
    const measure = { measure: "stage-source", stage } as const;
    this.syncPipeline(false, this.framesStandAlone ? measure : {});
    if (!this.inputStage(stage, this.variant)) return null;
    this.resize();
    const full = this.prepassDims();
    const { width, height } = measureSize(full.w, full.h, maxEdge);
    const draw = (fbo: WebGLFramebuffer): void => this.drawRedirected({ fbo, ...full, ...measure });
    try {
      ranOutOfMemory(this.gl);
      const data =
        width === full.w && height === full.h
          ? this.readback.bytePixels(width, height, draw)
          : bytesOf(this.readback.downsampled(full, { w: width, h: height }, PERCEPTUAL, draw));
      return data && { data, width, height };
    } finally {
      if (!this.framesStandAlone) this.syncPipeline();
      this.bindFrameState();
    }
  }

  /** Whether a photo with `params` renders through version 3's signed output
   *  stage here: the renderer's cap can hold it to an older version. */
  signedOutputFor(params: DevelopParams): boolean {
    return shaderVariantFor(params.processVersion, this.newestVersion).signedOutput;
  }

  /** The current frame as a version 3 16-bit export: drawn at captureFloatFrame's
   *  size into the first of `targets` this context can render, sharpened when
   *  asked, and read back as codes, RGBA, top-down. Null for a photo without
   *  the signed output stage, which exports through captureFloatFrame as it
   *  always has, with no source, when no target can be allocated, or when the
   *  frame is too large to read back. */
  exportPixels(opts: ExportPixelsOptions = {}): ExportPixels | null {
    const frame = this.signedFrame(opts.sharpen);
    return frame && wholeExport(frame, (codes) => this.drawSigned(frame, codes, opts));
  }

  /** exportPixels' frame handed to `take` in bands, so nothing holds all of it, and
   *  the target it was drawn into. */
  exportRows(take: TakeRows, opts: ExportPixelsOptions = {}): { width: number; height: number; target: ExportTarget } | null {
    const frame = this.signedFrame(opts.sharpen);
    const target = frame && this.drawSigned(frame, take, opts);
    return target && { width: frame.w, height: frame.h, target };
  }

  private signedFrame(sharpen: Sharpen | undefined): BandedFrame | null {
    if (!this.hasImage || !this.params || !this.signedOutputFor(this.params)) return null;
    this.syncPipeline();
    this.resize();
    return this.bandedFrame(this.codesSize(), sharpen ? 3 : 1);
  }

  private drawSigned(frame: BandedFrame, codes: CodesInto, { targets, sharpen }: ExportPixelsOptions): ExportTarget | null {
    return drawExport(
      this.gl,
      frame,
      targets ?? EXPORT_TARGETS,
      (fbo, kind, drawn) => {
        if (sharpen) return this.sharpenInto(sharpen, frame, { fbo, kind }, drawn);
        for (const band of bandsOf(frame.h, frame.bandRows)) {
          this.drawRows(fbo, band, band.y0 === 0, frame, "output");
          if (!drawn(band)) return false;
        }
        return true;
      },
      codes,
    );
  }

  /** The current frame for an 8-bit export, sharpened on the signed colour and
   *  then mapped by the output stage, drawn into the canvas. False, with no
   *  frame drawn, for a photo without the signed output stage, with no source,
   *  or when no float texture can hold the frame: the caller then sharpens on
   *  the CPU, as for older photos. By that last refusal the canvas has been
   *  sized for the frame, which clears it if its size changed. */
  renderSharpened(sharpen: Sharpen): boolean {
    if (!this.hasImage || !this.params || !this.signedOutputFor(this.params) || !this.caps.colorBufferFloat) {
      return false;
    }
    this.syncPipeline();
    this.resize();
    return this.sharpenInto(sharpen, this.bandedFrame(this.codesSize(), 3), null);
  }

  // The frame sharpened into an export target, or into the canvas for null
  // (drawSharpened).
  private sharpenInto(
    sharpen: Sharpen,
    frame: BandedFrame,
    target: ExportFramebuffer | null,
    drawn?: (band: Band) => boolean,
  ): boolean {
    const gl = this.gl;
    let first = true;
    try {
      return this.readback.sharpened(
        { ...frame, sharpen, target },
        (fbo, band) => {
          this.drawRows(fbo, band, first, frame, "pre-output");
          first = false;
        },
        (uniforms) => {
          // An export reads the canvas back through toBlob and drawImage, which
          // convert out of its tag, so a frame encoded for sRGB must say so.
          // A live view's next frame tags it for the screen again.
          if (!target && this.canTagBuffer && gl.drawingBufferColorSpace !== "srgb") {
            gl.drawingBufferColorSpace = "srgb";
          }
          this.bindOutputSpace(false, uniforms);
        },
        drawn,
      );
    } finally {
      this.bindFrameState();
    }
  }

  /** The linear colour around (u, v) of the live frame, x right and y down in
   *  [0, 1] across its buffer, averaged over 5×5 of its pixels, moved inside
   *  the image at its edge. It is drawn
   *  from the params, bag and pipeline held now, without the view's overlays.
   *  "output" is the colour the output stage receives; "mask" the scene-linear
   *  colour the mask components compare. Null with no source or no float
   *  render targets. */
  probe(u: number, v: number, point: ProbePoint): [number, number, number] | null {
    if (!this.hasImage || !this.params || !this.caps.colorBufferFloat) return null;
    const live = this.roi ?? { x: 0, y: 0, w: 1, h: 1 };
    // Measured in the frame's pixels as they are without a detail gain, which the
    // probe's own draw is without.
    const size = this.windowBase ?? { w: this.canvas.width, h: this.canvas.height };
    const roi = probePatch(live, u, v, size.w, size.h);
    try {
      const raw = this.drawFloat(PROBE_PX, PROBE_PX, { probe: { roi, point } });
      if (!raw) return null;
      // The mask point is linear already. Version 3 hands its output stage
      // signed perceptual values; versions 1 and 2 encode `c` clipped to
      // [0, 1], with the sRGB curve over that range.
      return probeMean(raw, (c) =>
        point === "mask"
          ? c
          : decodePerceptual(this.variant.signedOutput ? c : Math.min(Math.max(c, 0), 1)),
      );
    } finally {
      // A mask probe's program isn't the frame's.
      this.syncPipeline();
      this.bindFrameState();
    }
  }

  /** A patch of the frame at the frame's own pixels (the whole view's frame at
   *  fit, at most maxEdge on its long edge, over the region the view shows: the
   *  pixels Develop's zoom counts), whatever window the view is zoomed to: what a
   *  magnifier shows at true pixel scale. Drawn as the canvas shows it, with
   *  the view's overlays and in the screen's space, from the params, bag and
   *  pipeline held now, away from the canvas, so the live frame is untouched.
   *  Null with no source, no float render targets, or a patch outside the
   *  frame. */
  readRegion(request: RegionRequest): RegionPixels | null {
    if (!this.hasImage || !this.params || !this.caps.colorBufferFloat) return null;
    const { width: frameWidth, height: frameHeight } = this.wholeSize();
    const rect = regionPatch(request, frameWidth, frameHeight);
    if (!rect) return null;
    const region = {
      x: rect.x / frameWidth,
      y: rect.y / frameHeight,
      w: rect.width / frameWidth,
      h: rect.height / frameHeight,
    };
    try {
      const raw = this.drawFloat(rect.width, rect.height, { region });
      if (!raw) return null;
      const colorSpace: PredefinedColorSpace = this.canTagBuffer ? this.gl.drawingBufferColorSpace : "srgb";
      return { data: regionRgba8(raw, rect.width, rect.height), rect, frameWidth, frameHeight, colorSpace };
    } finally {
      this.bindFrameState();
    }
  }

  // computeHistogram and Upright redraw with what is bound, so every draw away
  // from the live frame puts back what it left: the frame's program, encoding
  // its output over the live window, at the canvas's size, without the detail
  // gain, which only render() turns on.
  private bindFrameState(): void {
    const gl = this.gl;
    const vp = this.roi;
    this.forEachLink(() => {
      gl.uniform1i(this.uniforms.uRawHistogram, 0);
      gl.uniform1i(this.uniforms.uDetailOn, 0);
      this.withoutWindow();
      gl.uniform4f(this.uniforms.uViewport, vp ? vp.x : 0, vp ? vp.y : 0, vp ? vp.w : 1, vp ? vp.h : 1);
    });
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  // Draws a frame through render() into a w×h float target, RGBA16F unless
  // `format` is RGBA32F, and reads it back, bottom-up: the whole frame, a
  // probe's patch or a measurement, each as Redirect describes it. Null when
  // the target can't be completed.
  private drawFloat(
    w: number,
    h: number,
    draw: Pick<Redirect, "probe" | "measure" | "region" | "stage"> = {},
    format: number = this.gl.RGBA16F,
  ): Float32Array | null {
    return this.readback.floatPixels(w, h, format, (fbo) => this.drawRedirected({ ...draw, fbo, w, h }));
  }

  // Draws a frame through render() into the redirect's target instead of the
  // canvas. A probe's patch and a measurement leave out the view's overlays.
  // `band` of a w×h redirected frame into a framebuffer of its own rows. The `first`
  // drawn draws the frame: its passes run, and its state is bound. Those after it,
  // with no other frame between, are the one draw again. Every pixel computes what
  // it would in a whole frame, as in a banded chain.
  private drawRows(
    fbo: WebGLFramebuffer,
    band: Band,
    first: boolean,
    { w, h, bandRows }: BandedFrame,
    measure?: ReadPoint,
  ): void {
    const redirect: Redirect = { w, h, measure, fbo, offsetY: -band.y0, rows: band.rows, carryRows: bandRows };
    if (first || !this.lastOutput) return this.drawRedirected(redirect);
    try {
      this.redirect = redirect;
      this.drawDevelop(this.lastOutput.srcTex, this.lastOutput.applyRetouch, redirect);
    } finally {
      this.redirect = null;
      this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  // The frame a draw as codes makes, in bands. `drawn` is how many bands each draw
  // takes in: three for sharpening, which reads past a band's edges.
  private bandedFrame(size: { w: number; h: number }, drawn: number): BandedFrame {
    return { ...size, bandRows: this.rowsAtATime(size, drawn) };
  }

  // The rows a w×h frame may be drawn in at a time with every pixel the same: all of
  // them when a stage in the develop program goes by its pixel's place in the
  // framebuffer.
  private rowsAtATime({ w, h }: { w: number; h: number }, drawn: number): number {
    if (!this.drawsOnce && this.exportBandRows === undefined) return h;
    if (this.currentStages().some((s) => `${s.glsl}${s.helpers ?? ""}`.includes("gl_FragCoord"))) return h;
    if (this.exportBandRows !== undefined) return this.exportBandRows;
    const rows = this.bands.rowsFor(w, h, drawn);
    if (this.program) this.gl.useProgram(this.program);
    return rows;
  }

  private drawRedirected(redirect: Redirect): void {
    try {
      this.redirect = redirect;
      this.render({ viewOverlays: !redirect.probe && !redirect.measure });
    } finally {
      this.redirect = null;
      this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  computeHistogram(extended = false): HistogramData {
    const gl = this.gl;
    // It redraws what the last render() left bound, so before one there is no
    // frame to measure: the draw would raise a GL error and read back black.
    if (!this.program) return emptyHistogram();

    // Re-render the display output at a small size and read it back. We share
    // GL state with the clipping/viz uniforms reset to off so the sampled frame
    // is the plain developed image, in sRGB: Auto Tone and Auto WB read it, so
    // a display profile must not reach it.
    this.forEachLink(() => {
      gl.uniform1i(this.uniforms.uShowClipping, 0);
      gl.uniform1i(this.uniforms.uVizMask, -1);
      gl.uniform1i(this.uniforms.uSharpenViz, 0);
      gl.uniform1i(this.uniforms[VIEW_STAGES_UNIFORM], 0);
      this.bindOutputSpace(false);
      // A zoomed render leaves only the visible window bound; Auto Tone and Auto
      // WB read this histogram, so it measures the whole picture, which the
      // window's detail gain doesn't cover.
      gl.uniform4f(this.uniforms.uViewport, 0, 0, 1, 1);
      gl.uniform1i(this.uniforms.uDetailOn, 0);
      this.withoutWindow();
    });

    const result = this.readback.histogram(extended, this.uniforms.uRawHistogram);

    this.bindFrameState();
    return result;
  }

  readDownscaledPixels(size: number): { data: Uint8Array; w: number; h: number } | null {
    // Like computeHistogram, it draws with what the last render() left bound.
    if (!this.program || !this.imageWidth || !this.imageHeight) return null;
    const gl = this.gl;
    const { w, h } = downscaledSize(this.imageWidth / this.imageHeight, size);

    // Temporarily override the geometry and viewport to the whole image,
    // unchanged, so we detect lines across the whole raw frame, not a corrected
    // or zoom-windowed view.
    const geometry = this.geometryBindings();
    this.forEachLink(() => {
      const u = this.uniforms;
      for (const b of geometry) {
        const loc = u[b.qualifiedKey];
        if (loc == null) continue;
        if (b.glslType === "mat3") gl.uniformMatrix3fv(loc, false, [1, 0, 0, 0, 1, 0, 0, 0, 1]);
        else gl.uniform4f(loc, 0, 0, 1, 1);
      }
      gl.uniform4f(u.uViewport, 0, 0, 1, 1);
      gl.uniform1i(u.uDetailOn, 0);
      this.withoutWindow();
      gl.uniform1i(u.uShowClipping, 0);
      gl.uniform1i(u.uVizMask, -1);
      gl.uniform1i(u.uSharpenViz, 0);
      gl.uniform1i(u[VIEW_STAGES_UNIFORM], 0);
      this.bindOutputSpace(false);
    });

    // Re-bind the source image on unit 0 so the shader samples it correctly
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.developSource.tex);
    // Top-down, as the Hough line detector expects.
    const data = this.readback.downscaled(w, h);

    // Restore the real transform and crop, then the rest of the frame's state.
    const bag = this.frameBag();
    this.forEachLink(() => this.bindContributed(geometry, bag));
    this.bindFrameState();
    return { data, w, h };
  }

  private bindContributed(bindings: readonly ContributedBinding[], bag: Record<string, unknown>): void {
    const aspect = this.imageAspect;
    for (const b of bindings) {
      const loc = this.uniforms[b.qualifiedKey];
      if (loc == null) continue;
      const value = b.space === "image" ? imageSpaceValue(bag, b, aspect) : boundValue(bag, b);
      bindUniformByType(this.gl, loc, b.glslType, value, b.length);
    }
  }

  // ── Multi-pass prepass framework ────────────────────────────────────────

  // What this frame's prepasses are drawn from and at. A redirected frame (a
  // capture or a probe) is never limited in the mask copies it runs.
  private prepassFrame(
    srcTex: WebGLTexture,
    srcSize: { w: number; h: number },
    srcSig: string,
    applyRetouch: boolean,
    params: DevelopParams,
    viewStages: boolean,
  ): PrepassFrame {
    const { w, h } = this.prepassDims();
    const bag = this.frameBag();
    // Texture versions are read every frame, on the first split: the export
    // renderer shares the main thread's stage-texture record, which is updated in place.
    let textureVersions: Record<string, number> | null = null;
    const splitToken = (stageId: string, split: StageSplit): number => {
      if (!textureVersions) {
        textureVersions = {};
        for (const [qk, data] of Object.entries(this.stageTextures)) textureVersions[qk] = data.version;
      }
      return this.splitTokens.token(stageId, split, {
        params,
        bag,
        textureVersions,
        transformBindings: this.transformBindings,
        context: [this.pipelineSig, variantKey(this.variant), this.asShotTemperature, this.skipCoreNR].join("|"),
      });
    };
    return {
      stages: this.prepassStages,
      srcTex,
      srcSig,
      applyRetouch,
      splitToken,
      w,
      h,
      baseCurve: this.applyBaseCurve && !this.pipelineSkipBase && !this.plainSourceWanted(bag) ? 1 : 0,
      bag,
      copySlots: this.maskCopies().slots,
      units: this.links.length > 0 ? LINKED_RESULT_UNITS : this.prepassUnitPool(),
      copyBudget: this.redirect ? Infinity : this.maskCopyPrepassesPerFrame,
      epoch: this.sourceEpoch,
      processVersion: this.variant.version,
      // A display-referred source is camera-rendered: passes see uSrcLinear off,
      // as for a bitmap, and the fallback flag has toLin take its linear values as
      // they are, so no pass text has to change.
      linear: this.linear && !this.displayReferred,
      isFallbackPreview: this.isFallbackPreview || this.displayReferred,
      sourceWidth: this.sourceFullWidth,
      sourceHeight: this.sourceFullHeight,
      srcW: srcSize.w,
      srcH: srcSize.h,
      viewStages,
      stageTextureSig: (qk) => {
        const key = boundStageTextureKey(qk, bag);
        return `${key}@${this.stageTextures[key]?.version ?? "-"}`;
      },
      stageTexture: (qk) => this.ensureStageTexture(boundStageTextureKey(qk, bag)),
    };
  }

  // Source-capped dimensions the prepasses render at (matches the develop target
  // sizing, so a prepass result sampled at srcUv aligns 1:1 with uImage[srcUv]).
  private prepassDims(): { w: number; h: number } {
    const longEdge = Math.max(this.imageWidth, this.imageHeight);
    const scale = longEdge > 0 ? Math.min(1, this.maxEdge / longEdge) : 1;
    return {
      w: Math.max(1, Math.round(this.imageWidth * scale)),
      h: Math.max(1, Math.round(this.imageHeight * scale)),
    };
  }

  // The units prepass results may take under the current stage set: every unit
  // the develop program and its stage textures leave free.
  private prepassUnitPool(): number[] {
    const units = [...stageTextureUnits(this.stageTextureBindings).values()];
    return prepassUnits(this.caps.combinedTextureUnits, units.filter((u) => u >= STAGE_TEX_UNIT_BASE).length);
  }

  // Bind each prepass result onto the (already active) main program, with the
  // rect it covers. `windowed`: a stage the window runner ran reads the
  // window's result, on the unit the main runner gave the stage.
  private bindPrepassResults(windowed = false) {
    const gl = this.gl;
    this.bindResultArray();
    const ran = windowed ? this.windowRunner : null;
    const own = new Map<string, { tex: WebGLTexture; rect: Readonly<FrameRect> }>();
    for (const r of ran?.frameResults ?? []) if (r.kind === "unit") own.set(r.resultUniform, r);
    // A result left without a binding still reads through a whole rect, never
    // the zeros a uniform starts at.
    for (const s of this.prepassStages) {
      const rectLoc = s.layerUniform === undefined ? this.uniforms[resultRectUniform(s.resultUniform)] : null;
      if (rectLoc != null) gl.uniform4f(rectLoc, WHOLE_RECT.x, WHOLE_RECT.y, WHOLE_RECT.w, WHOLE_RECT.h);
    }
    for (const r of this.prepass.frameResults) {
      if (r.kind === "layer") {
        const loc = this.uniforms[r.layerUniform];
        if (loc != null) gl.uniform1i(loc, r.layer);
        continue;
      }
      const loc = this.uniforms[r.resultUniform];
      if (loc == null) continue;
      const result = own.get(r.resultUniform) ?? r;
      const unit = this.linkUnitsNow?.get(r.resultUniform) ?? r.unit;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, result.tex);
      gl.uniform1i(loc, unit);
      this.linkTextures.set(r.resultUniform, result.tex);
      const rectLoc = this.uniforms[resultRectUniform(r.resultUniform)];
      const { rect } = result;
      if (rectLoc != null) gl.uniform4f(rectLoc, rect.x, rect.y, rect.w, rect.h);
    }
    // Tell the main shader whether the built-in denoise result is real this frame
    // (set during the prepass run) so its inline only swaps `lin` when it's valid.
    const okLoc = this.uniforms.uDenoiseReady;
    if (okLoc != null) gl.uniform1i(okLoc, (ran ?? this.prepass).denoised ? 1 : 0);
    // And whether slTransformPass holds the display transform's pre-pass result.
    const passLoc = this.uniforms[TRANSFORM_PASS_VALID_UNIFORM];
    if (passLoc != null) gl.uniform1i(passLoc, (ran ?? this.prepass).transformPassValid ? 1 : 0);
  }

  // Each mask copy's coverage slot: its mask's index, or -1 while the mask
  // applies nothing or the copy's prepass hasn't run yet. A copy the program
  // has but the frame's masks don't call for (a program kept from another
  // photo after a failed build) gets -1 too.
  private bindMaskSlots(): void {
    const slots = this.maskCopies().slots;
    for (const ms of this.maskSlotBindings) {
      const loc = this.uniforms[ms.glslName];
      if (loc == null) continue;
      const slot = this.prepass.unshownCopy(ms.stageId) ? -1 : (slots.get(ms.stageId) ?? -1);
      this.gl.uniform1i(loc, slot);
    }
  }

  // Points a layered program's result array at the first prepass unit.
  private bindResultArray(): void {
    const gl = this.gl;
    const arrayLoc = this.uniforms[RESULT_ARRAY_UNIFORM];
    if (arrayLoc == null) return;
    const unit = this.prepassUnitPool()[0];
    // Fetched first: making the stand-in moves the active unit.
    const tex = this.prepass.layersTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.uniform1i(arrayLoc, unit);
  }

  // Draw the develop program up to one stage's input into the runner's first
  // ping-pong target, in source texels at prepass size, for that stage's first
  // pass to read. Only results already produced this frame are bound, and the
  // target is never bound as a sampler: unit 0 holds the source when the draw
  // runs. uSplitAt is set on the main program around this one draw, so no
  // other draw sees it.
  private drawSplit(index: number, srcTex: WebGLTexture, applyRetouch: boolean, target: DrawTarget): void {
    const gl = this.gl;
    // A chain draws up to the link that writes this split's exit.
    const writer = this.links.findIndex((l) => l.splits.has(index));
    const upTo = writer < 0 ? this.links.length - 1 : writer;
    // On a window run the split covers the window's crop, which it reads
    // through uWinTex; uImage stays the held source, whose UV is the photo's.
    const win = this.splitWindow;
    const rect = win?.rect ?? WHOLE_RECT;
    this.forEachLink(() => {
      gl.uniform1i(this.uniforms.uSplitAt, index);
      // A pass input never holds a view aid: its result is kept and reused by
      // frames that leave the aid out.
      gl.uniform1i(this.uniforms[VIEW_STAGES_UNIFORM], 0);
      gl.uniform4f(this.uniforms.uPassRect, rect.x, rect.y, rect.w, rect.h);
    });
    this.drawDevelop(win ? this.imageTexture : srcTex, applyRetouch, target, null, win, upTo);
    this.forEachLink(() => {
      gl.uniform1i(this.uniforms[VIEW_STAGES_UNIFORM], this.viewStagesOn ? 1 : 0);
      gl.uniform1i(this.uniforms.uSplitAt, -1);
    });
  }

  // The patch pass of a retouched frame, into the framebuffer PatchedSource binds.
  private drawPatchPass(): void {
    // A chain's first link holds the retouch the patch pass applies.
    this.forEachLink((link, i) => {
      if (i === 0) this.drawPatchPassOf(link);
    });
  }

  private drawPatchPassOf(link: DrawLink | null): void {
    const gl = this.gl;
    const u = this.uniforms;
    // Break a feedback loop: bindPrepassResults (end of the previous frame) may
    // leave the patched copy bound to a prepass-result sampler unit. Rendering INTO
    // the copy here while it's still bound as a sampler input on the active
    // program is a GL feedback loop (undefined — drivers can drop the write,
    // leaving the patched source stale, so heal edits never appear when a stage
    // with an active prepass result is registered). Detach those units first.
    for (const pu of this.links.length > 0 ? linkFreeUnits(this.caps.combinedTextureUnits) : this.prepassUnitPool()) {
      gl.activeTexture(gl.TEXTURE0 + pu);
      gl.bindTexture(gl.TEXTURE_2D, this.developSource.tex);
    }
    // The first link's stage textures (Heal's among them), which later links
    // may have bound others over.
    if (link) this.bindLinkTextures(link, (name) => this.stageTextureBindings.some((tb) => tb.qualifiedKey === name));
    // This draw comes before the frame's bindPrepassResults, and a freshly linked
    // program has every sampler on unit 0: the result array left there beside
    // uImage is two sampler types on one unit, which fails the draw.
    this.bindResultArray();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.developSource.tex); // read the source as it was before the retouch
    gl.uniform1i(u.uImage, 0);
    gl.uniform1i(u.uPatchPass, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  dispose() {
    const gl = this.gl;
    // Free every resident source, plus the active image texture if the renderer
    // still owns it (a cache-owned active texture is freed with the cache).
    this.sources.dispose();
    if (this.imageTextureOwned) gl.deleteTexture(this.imageTexture);
    gl.deleteTexture(this.noSource);
    this.clearNativeFrame();
    this.patchedSource.dispose();
    this.redrawnSource.dispose();
    this.sourceCopy?.dispose();
    this.carryTargets.release();
    gl.deleteTexture(this.maskTexture);
    // Histogram targets and the sharpening and box-filter programs.
    this.readback.dispose();
    this.bands.dispose();
    if (this.vao) gl.deleteVertexArray(this.vao);
    if (this.quadBuf) gl.deleteBuffer(this.quadBuf);
    // Prepass framework: ping-pong targets, per-stage results, pass programs.
    this.windowRunner.dispose();
    this.prepass.dispose();
    // Extension stage textures (LUT atlases) + the shared dummy.
    for (const e of this.uploadedStageTex.values()) gl.deleteTexture(e.tex);
    this.uploadedStageTex.clear();
    for (const e of this.uploadedPhotoTex.values()) gl.deleteTexture(e.tex);
    this.uploadedPhotoTex.clear();
    if (this.dummyStageTex) gl.deleteTexture(this.dummyStageTex);
    // The active program is always one of the cache's entries, so the cache covers it.
    this.programs.dispose();
  }
}
