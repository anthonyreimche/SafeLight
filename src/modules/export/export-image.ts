// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Export pipeline: render each photo through the same WebGL develop pipeline
// used by the Develop view, then encode the canvas to an image Blob and trigger
// a download. A canvas render strips every metadata segment, so exports ship
// clean by default — privacy-first. When the user opts in (Preferences ▸
// Export, issue #93) the source file's EXIF is harvested and re-embedded; GPS
// location tags need a second opt-in on top of that.

import type { CatalogPhoto, CropRect } from "@/catalog/types";
import { photoExportBase } from "@/catalog/copy-name";
import { hasRunningFileType } from "@/catalog/file-types";
import { loadPhotoImage, type DecodedImage, type Shortfall } from "@/catalog/load-image";
import { loadSavedEdit, type SavedEdit } from "@/catalog/edit-params";
import { catchUpOnLearned } from "@/catalog/decode-learned";
import { EXIF_HEAD_BYTES, readExifEntries } from "@/catalog/exif";
import { serializeExifTiff, type RawExifIfds } from "@/catalog/exif-block";
import type { Sharpen } from "@/rendering/webgl/export-draw";
import { frameCodes, frameRows, narrowCodes } from "@/rendering/webgl/frame-codes";
import { WebGLRenderer } from "@/rendering/webgl/renderer";
import { stageOfCopy } from "@/rendering/webgl/mask-stage-instances";
import { recordStageFailure } from "@/rendering/render-bridge/stage-failures";
import { embedColorProfile, buildIccProfile, type ColorSpaceId } from "@/rendering/color-space";
import { exportStageVariants, getStageTextures, masksLeftOut, needStageVariants } from "@/rendering/render-bridge";
import { frameStageBag, MASK_RASTERS_KEY, windowFrameBag } from "@/rendering/stage-bag";
import { windowDerived } from "@/rendering/window-derive";
import { resolveDefaultPipeline, resolvePipelineFor, setPhotoParams } from "@/extensions/pipelines";
import { useRegistry, type RegisteredExportProcessor } from "@/extensions/registry";
import { getExtensionName } from "@/extensions/param-registry";
import { extensionsStarting } from "@/extensions/startup";
import { isRawName } from "@/catalog/photo-names";
import { CUT_SHORT_HEAD_BYTES, isCutShort } from "@/raw/cut-short";
import { averageFrameDown } from "@/raw/frame-bridge";
import { freeBuffer } from "@/raw/free-buffer";
import { OutOfMemoryError, isOutOfMemory } from "@/raw/out-of-memory";
import type { Float16Source } from "@/rendering/source-sample";
import { settlePendingMetadata } from "@/modules/library/import-passes";
import { CORE_EXTENSION_ID } from "@/extensions/core-extension";
import type { StandInKind } from "@/extensions/api/export";
import type { ExportFrame, ExportProcessorContext, ExportProcessorContribution } from "@/extensions/types";
import { getSettings } from "@/state/settings-store";
import { probeGraphics } from "@/state/graphics-store";
import { buildExportIfds, embedExif, type ExportIfds } from "./exif-write";
import { encodePng16, nextTask } from "./png16";
import { applyOutputSharpening } from "./sharpen";
import { encodeTiff } from "./tiff";
import { photoGeometry } from "@/rendering/photo-geometry";
import { noteExport } from "./unfinished-export";
import { ZipWriter } from "./zip";
import { listed, sentences, t } from "@/i18n";
import { MessageError } from "@/i18n/message-error";
import { failsEveryWrite, fsErrorText, mayFailEveryWrite } from "@/project/fs-errors";
import { nativeFs, nativePathOf, partsOf, readFileSlice, type FileSlice } from "@/project/native-fs";
import { downloadBlob } from "@/extensions/api/files";
import { listNames } from "@/project/fs";
import { holdSourceOriginals } from "@/project/library-sources";
import { useCatalogStore } from "@/state/catalog-store";
import { openPhotoComputedValues } from "@/state/develop-store";
import { projectPassSignal, useProjectStore } from "@/project/project-store";
import { importPhoto } from "@/modules/library/import-record";
import { PhotoWork, type StartedBy } from "@/extensions/photo-work";
import { decodedSource } from "@/rendering/stage-computed-uniforms";
import { asksStages, renderValues } from "@/state/render-look";
import { blameLostContext, confirmedDrawsOf, noteStageBuild, withoutCrashed } from "@/rendering/gpu-crash-guard";

export type ExportFormat = "image/jpeg" | "image/png" | "image/webp" | "image/tiff";

export type DeliveryMode = "zip" | "files" | "folder";
/** What a folder export does with a file of the same name already there. */
export type ExistingFileMode = "number" | "replace";

/** Per-processor settings map passed to exportPhotos from the Export panel. */
export type ProcessorSettings = Record<string, Record<string, unknown>>;

export interface ExportSettings {
  format: ExportFormat;
  quality: number; // 0..1, used by JPEG/WebP (ignored for PNG)
  longEdge: number | null; // null = original (largest decodable) size
  /** @deprecated Use deliveryMode instead */
  bundle: boolean;
  delivery: DeliveryMode;
  /** Output color space (pixel convert + embedded ICC). Defaults to sRGB. */
  colorSpace?: ColorSpaceId;
  /** Current values for each registered export processor, keyed by processor
   *  id. Missing keys fall back to the processor's declared field defaults. */
  processorSettings?: ProcessorSettings;
  /** Active filename template id (from a FilenameTemplateContribution), or
   *  undefined to use the built-in base-name + extension behaviour. */
  filenameTemplateId?: string;
  /** A filename template string, with the variables a registered template
   *  takes, for a caller that names its files without registering one. A
   *  registered `filenameTemplateId` wins over it; empty names the files as
   *  without either. */
  filenameTemplate?: string;
  /** Output sharpening amount (0–150). 0 disables sharpening. */
  sharpenAmount?: number;
  /** Output sharpening radius in pixels (0.3–3.0). */
  sharpenRadius?: number;
  /** Bits per sample for TIFF export. 16-bit falls back to 8-bit where the
   *  device can't render a 16-bit frame. Ignored for non-TIFF formats. */
  tiffBitDepth?: 8 | 16;
  /** Bits per sample for PNG export, 8 unless asked. 16-bit falls back to
   *  8-bit where the device can't render a 16-bit frame. Ignored for non-PNG
   *  formats. */
  pngBitDepth?: 8 | 16;
  /** Carry the source photo's EXIF (camera, lens, exposure, capture date)
   *  into the exported file. Off unless enabled — exports ship clean of
   *  metadata by default. */
  includeMetadata?: boolean;
  /** Keep GPS location tags when metadata is included. Also off unless
   *  enabled. */
  includeLocation?: boolean;
  /** A folder export's answer to a file of the same name already there:
   *  "number" writes beside it as "name (2).ext", "replace" writes over it.
   *  The original of a photo in the catalogue is never replaced; it gets a
   *  number either way. Left out, the Preference decides. */
  ifExists?: ExistingFileMode;
}

const ARCHIVE_NAME = "safelight-export.zip";

export interface ExportProgress {
  done: number;
  total: number;
  filename: string;
  /** In an export of several jobs, the index of the job the file was for. */
  job?: number;
}

/** One way to export a batch, in an export of several: its settings, and the
 *  folder a "folder" delivery writes into. */
export interface ExportJob {
  settings: ExportSettings;
  destDir?: FileSystemDirectoryHandle;
}

export interface ExportResult {
  exported: number;
  failed: string[]; // filenames that could not be rendered
  /** Why some of them failed, worded for the user, where that is known. */
  failures?: { filename: string; reason: string }[];
  /** Count of photos whose 16-bit export fell back to 8-bit because the
   *  device can't render or read back a 16-bit frame. */
  degradedTo8Bit: number;
  /** Count of photos whose 16-bit export was drawn at reduced precision (half
   *  float) because the device can't render to a full-precision target.
   *  Version 3 only: versions 1 and 2 export through half float by design. */
  reducedPrecision: number;
  /** True when a requested ZIP overflowed the ZIP32 limits and the batch was
   *  delivered as individual files instead. */
  zipFellBack?: boolean;
  /** True when the caller's signal ended the batch before every photo was
   *  tried. `exported` counts what was done by then. */
  cancelled?: true;
  /** Why the batch ended early on a failure that every later photo would meet
   *  too (a full disk, a read-only folder, a graphics driver that stopped),
   *  worded for the user. */
  stopped?: string;
  /** Count of the exported photos drawn without an extension's effect their
   *  edit calls for, because it couldn't run on this graphics card: its shader
   *  failed to build during the batch, or it got no texture unit or layer. */
  withoutStages?: number;
  /** The names of the extensions whose effect those photos are missing; for
   *  Safelight's own noise reduction, its name. */
  withoutEffects?: string[];
  /** Those of withoutEffects that only ever missed out for the export's size,
   *  not because they failed to build or were too many at once: the graphics
   *  card refused a target or layer that large for their result. A smaller
   *  export may keep them. Needs Safelight 3.2.10. */
  withoutEffectsAtSize?: string[];
  /** Those of withoutEffects that only ever missed out because too many
   *  effects were on at once, not because they failed to build or for the
   *  export's size: the graphics card had no texture unit left for their
   *  result, or a program couldn't hold a copy for every mask. Fewer effects
   *  may keep them, at any size. Needs Safelight 3.2.10. */
  withoutEffectsTooMany?: string[];
  /** The exported photos drawn without an extension's mask, because the size it
   *  gave didn't match its data, each with the names of the extensions. Needs
   *  Safelight 3.3.1. */
  masksLeftOut?: { filename: string; effects: string[] }[];
  /** The exported photos that weren't made from their originals in full, and what
   *  each was made from instead. A photo with nothing fit to stand in for it
   *  fails (see failures). Needs Safelight 3.3.1. */
  standIns?: { filename: string; used: StandInKind }[];
  /** The file names of the photos skipped because their originals are missing
   *  (CatalogPhoto.missing). Needs Safelight 3.2.10. */
  missing?: string[];
}

/** Why an effect missed out: the graphics card can't run it, it had no room among
 *  so many effects, or none at the export's size. */
type MissedFor = "card" | "crowded" | "size";

function withoutEffectsText(
  count: number,
  names: readonly string[] | undefined,
  atSize: readonly string[] = [],
  tooMany: readonly string[] = [],
): string {
  if (!names || names.length === 0) return t("export.without.unnamed", { count });
  const why = (name: string): MissedFor =>
    tooMany.includes(name) ? "crowded" : atSize.includes(name) ? "size" : "card";
  if (names.length === 1) return t(`export.without.one.${why(names[0])}`, { count, effect: names[0] });
  const groups = (["card", "crowded", "size"] as const)
    .map((cause) => ({ cause, group: names.filter((name) => why(name) === cause) }))
    .filter(({ group }) => group.length > 0);
  const effects = listed(names);
  if (groups.length === 1) return t(`export.without.many.${groups[0].cause}`, { count, effects });
  return t("export.without.mixed", {
    count,
    effects,
    why: groups
      .map(({ cause, group }) => t(`export.without.why.${cause}`, { count: group.length, effects: listed(group) }))
      .join(t("export.without.whyGap")),
  });
}

const MAX_NAMED_PHOTOS = 5;

function namedPhotos(photos: readonly { filename: string }[]): string {
  const names = photos.map((p) => p.filename);
  const shown = names.length > MAX_NAMED_PHOTOS ? names.slice(0, MAX_NAMED_PHOTOS - 1) : names;
  const rest = names.length - shown.length;
  return listed(rest > 0 ? [...shown, t("export.photos.more", { count: rest })] : shown);
}

function standInLines(photos: NonNullable<ExportResult["standIns"]>): string[] {
  return (["preview", "smaller", "decoder", "incomplete", "still"] as const).flatMap((kind) => {
    const made = photos.filter((p) => p.used === kind);
    return made.length > 0 ? [t(`export.standIn.${kind}`, { photos: namedPhotos(made) })] : [];
  });
}

function masksLeftOutText(photos: NonNullable<ExportResult["masksLeftOut"]>): string {
  const effects = [...new Set(photos.flatMap((p) => p.effects))];
  const text = namedPhotos(photos);
  return effects.length === 1
    ? t("export.withoutMask.one", { effect: effects[0], photos: text })
    : t("export.withoutMask.many", { effects: listed(effects), photos: text });
}

/** The name of the extension a stage, or a mask copy of one, came from, or a
 *  stage of Safelight's own by its own name, as its controls name it. */
function stageOwnerName(stageId: string): string {
  const stages = useRegistry.getState().processingStages;
  const stage = stages[stageId] ?? stages[stageOfCopy(stageId)];
  if (!stage) return stageId;
  return stage.extensionId === CORE_EXTENSION_ID ? stage.name : getExtensionName(stage.extensionId);
}

function errorReason(e: unknown): string {
  return isOutOfMemory(e) ? t("export.reason.memory") : fsErrorText(e);
}

// A lost context draws and reads back blank frames, which must never be written.
function failIfContextLost(renderer: WebGLRenderer): void {
  if (renderer.contextLost) throw new MessageError("export.reason.graphicsReset");
}

/** failIfContextLost for a frame just drawn: the browser calls a context lost
 *  from a task of its own, which a draw and its read-back can finish ahead of. */
async function failIfDrawLost(renderer: WebGLRenderer): Promise<void> {
  await nextTask();
  failIfContextLost(renderer);
}

/** The Export panel's line on a finished batch: how many photos it exported,
 *  and any that fell short of what was asked. */
export function exportStatus(result: ExportResult): string {
  const { exported: count, failed, stopped, cancelled } = result;
  const lines: string[] = [];
  if (stopped)
    lines.push(
      count === 0
        ? t("export.stopped.none", { reason: stopped })
        : t("export.stopped.after", { reason: stopped, count }),
    );
  else if (cancelled) lines.push(count === 0 ? t("export.cancelled.none") : t("export.cancelled.after", { count }));
  else if (failed.length === 0) lines.push(t("export.done", { count }));
  else lines.push(t("export.someFailed", { exported: count, failed: failed.length }));
  if (result.degradedTo8Bit > 0) lines.push(t("export.as8Bit", { count: result.degradedTo8Bit }));
  if (result.reducedPrecision > 0) lines.push(t("export.reducedPrecision", { count: result.reducedPrecision }));
  if (result.withoutStages)
    lines.push(
      withoutEffectsText(
        result.withoutStages,
        result.withoutEffects,
        result.withoutEffectsAtSize,
        result.withoutEffectsTooMany,
      ),
    );
  if (result.standIns) lines.push(...standInLines(result.standIns));
  if (result.masksLeftOut?.length) lines.push(masksLeftOutText(result.masksLeftOut));
  if (result.missing?.length) lines.push(t("export.missing", { count: result.missing.length }));
  if (result.zipFellBack) lines.push(t("export.zipTooLarge"));
  return sentences(lines);
}

type BitDepthSettings = Pick<ExportSettings, "format" | "tiffBitDepth" | "pngBitDepth">;

// Only a TIFF or PNG whose own depth says so asks for 16 bits per sample.
function asks16Bit({ format, tiffBitDepth, pngBitDepth }: BitDepthSettings): boolean {
  return (format === "image/tiff" && tiffBitDepth === 16) || (format === "image/png" && pngBitDepth === 16);
}

/** True when an export writes ProPhoto at 8 bits, whose wide gamut spreads
 *  the codes thin enough to band a smooth gradient. */
export function proPhotoAt8Bit(settings: BitDepthSettings & Pick<ExportSettings, "colorSpace">): boolean {
  return settings.colorSpace === "prophoto-rgb" && !asks16Bit(settings);
}

/** What a headless render (api.export.renderPhotos) takes beyond the export
 *  settings. */
export interface RenderPhotosOptions {
  /** Merged over each photo's own extension-stage params for this render
   *  only, e.g. a stage's switch to render an auxiliary image (a gain map, a
   *  mask) at export size with the photo's exact geometry. */
  paramBag?: Record<string, unknown>;
  /** Stop once this fires, partway through a photo too: the render resolves
   *  with the photos finished by then, and the photo in flight is left
   *  unfinished and out of the result, with those not reached. */
  signal?: AbortSignal;
  /** Run the registered export processors (a watermark, say) on each render.
   *  Defaults to true. Pass false for a frame the caller uses as source pixels
   *  rather than as a delivered file. */
  processors?: boolean;
}

/** What a batch export takes beyond the photos and settings. */
export interface ExportPhotosOptions {
  /** Stop once this fires, partway through a photo too: the result says how
   *  many were exported and `cancelled`, and nothing of the photo in flight is
   *  written, not even part of a file. A ZIP in progress is delivered with what
   *  it holds. */
  signal?: AbortSignal;
}

const EXTENSION: Record<ExportFormat, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/tiff": "tif",
};

/** Image types an export processor may turn a file into, with the extension
 *  the delivered file takes. */
const PROCESSED_EXTENSION: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/tiff": "tif",
  "image/avif": "avif",
  "image/jxl": "jxl",
  "image/heic": "heic",
};

/** The delivered file's extension: the format's, unless a processor changed
 *  the image to another known type (e.g. an HDR processor writing AVIF). */
export function exportExtension(format: ExportFormat, blobType: string): string {
  // Own keys only: "constructor" is as valid a Blob type as any.
  const processed = Object.hasOwn(PROCESSED_EXTENSION, blobType)
    ? PROCESSED_EXTENSION[blobType]
    : undefined;
  return processed && blobType !== format ? processed : EXTENSION[format];
}

const WEBP_MAX_EDGE = 16383;

/** The canvas as a file. The browser answers with nothing, and no reason, for a
 *  size the format can't hold and for one there is no memory to encode. */
async function canvasToBlob(canvas: HTMLCanvasElement, format: ExportFormat, quality: number): Promise<Blob> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, format, quality));
  if (blob) return blob;
  if (format === "image/webp" && Math.max(canvas.width, canvas.height) > WEBP_MAX_EDGE)
    throw new MessageError("export.reason.webpTooLarge", { max: String(WEBP_MAX_EDGE) });
  throw new OutOfMemoryError();
}

/** A 2D context, which the browser refuses only for want of memory. It is read back
 *  once, so it stays off the graphics card, which would hold it a second time. */
function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new OutOfMemoryError();
  return ctx;
}

// ICC bytes for a file this module writes itself (TIFF, 16-bit PNG), or
// undefined for sRGB (the assumed default, and what the rest of the app treats
// as "no tag needed").
function exportIcc(colorSpace: ColorSpaceId): Uint8Array | undefined {
  return colorSpace === "srgb" ? undefined : buildIccProfile(colorSpace);
}

/** 8-bit codes, RGBA, top-down, encoded for the export space. */
interface Pixels8 {
  data: Uint8ClampedArray<ArrayBuffer>;
  width: number;
  height: number;
}

// The rendered canvas (already through optional sharpening) as bytes, read
// through a 2D context, since a WebGL canvas has no getImageData.
function readCanvas(source: HTMLCanvasElement): Pixels8 {
  const c = document.createElement("canvas");
  c.width = source.width;
  c.height = source.height;
  const ctx = context2d(c);
  ctx.drawImage(source, 0, 0);
  return { data: ctx.getImageData(0, 0, c.width, c.height).data, width: c.width, height: c.height };
}

// A TIFF written from the codes, as canvas.toBlob can't write one.
function tiffBlob(
  { data, width, height }: Pixels8 | Pixels16,
  bitDepth: 8 | 16,
  colorSpace: ColorSpaceId,
  meta: ExportIfds | null,
): Blob {
  const bytes = encodeTiff(data, width, height, {
    bitDepth,
    icc: exportIcc(colorSpace),
    meta: meta ?? undefined,
  });
  return new Blob([bytes as BlobPart], { type: "image/tiff" });
}

const narrowed = ({ data, width, height }: Pixels16): Pixels8 => ({ data: narrowCodes(data), width, height });

// Bytes on a 2D canvas for canvas.toBlob. The canvas and the ImageData are
// both sRGB by default, so putImageData converts nothing.
function canvasOf({ data, width, height }: Pixels8): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  context2d(c).putImageData(new ImageData(data, width, height), 0, 0);
  return c;
}

/** The frame on a 2D canvas, a band of rows at a time, for one the renderer's own
 *  canvas can't hold. Null when the graphics card can't draw it. */
function drawnBeside(renderer: WebGLRenderer, signedOutput: boolean, sharpen: Sharpen | undefined): HTMLCanvasElement | null {
  const c = document.createElement("canvas");
  let ctx: CanvasRenderingContext2D | null = null;
  const drawn = frameRows(renderer, signedOutput, sharpen, ({ data, top, rows, width, height }) => {
    if (!ctx) {
      c.width = width;
      c.height = height;
      ctx = context2d(c);
    }
    ctx.putImageData(new ImageData(narrowCodes(data), width, rows), 0, top);
  });
  return drawn && c;
}

/** 16-bit codes, RGBA, top-down, encoded for the export space. */
type Pixels16 = Pick<ExportFrame, "data" | "width" | "height">;

// 16-bit PNG: the encoder writes the iCCP itself, so the file skips
// embedColorProfile, whose pass would copy a file of ~100 MB at 24 MP once more.
async function encode16BitPng(
  frame: Pixels16,
  colorSpace: ColorSpaceId,
  meta: ExportIfds | null,
): Promise<Blob> {
  const png = await encodePng16(frame.data, frame.width, frame.height, { icc: exportIcc(colorSpace) });
  return meta ? embedExif(png, serializeExifTiff(meta)) : png;
}

// Characters Windows forbids in a file name. The folder handle rejects them
// on every platform, so one in an EXIF value would fail that photo's export.
const UNSAFE_NAME_CHARS = /[\\/:*?"<>|\u0000-\u001f]+/g;

/** A name any platform's file system accepts: forbidden characters become a
 *  dash (a run becomes one), trailing dots and spaces go (Windows drops them
 *  silently), and an empty result is "untitled". */
export function safeFileName(name: string): string {
  const safe = name.replace(UNSAFE_NAME_CHARS, "-").replace(/[. ]+$/, "");
  return safe === "" ? "untitled" : safe;
}

// Output filename: original base name + the chosen format's extension (or the
// one a processor's image type gave it).
export function exportFilename(
  photo: CatalogPhoto,
  format: ExportFormat,
  ext: string = EXTENSION[format],
): string {
  const base = safeFileName(photoExportBase(photo));
  return `${base}.${ext}`;
}

/** Resolve a filename template string, substituting built-in variables from
 *  the photo record. Unknown variables are left as-is. */
export function resolveFilenameTemplate(
  template: string,
  photo: CatalogPhoto,
  format: ExportFormat,
  ext: string = EXTENSION[format],
): string {
  const base = photoExportBase(photo);
  const exifDate = photo.exif.dateTimeOriginal ?? "";
  // EXIF dates are "YYYY:MM:DD HH:MM:SS" or ISO; grab the first 10 chars.
  const datePart = exifDate.replace(/:/g, "-").slice(0, 10);
  const [year = "", month = "", day = ""] = datePart.split("-");
  const vars: Record<string, string> = {
    filename: base,
    ext,
    year,
    month,
    day,
    rating: String(photo.rating),
    camera: photo.exif.cameraModel ?? "",
    lens: photo.exif.lens ?? "",
  };
  const result = template.replace(/{(\w+)}/g, (_, key: string) => vars[key] ?? `{${key}}`);
  // The name always ends with the format extension. Clean the base alone, so a
  // trailing dot or an empty base never sits next to the extension.
  const dotExt = `.${ext}`;
  const stem = result.endsWith(dotExt) ? result.slice(0, -dotExt.length) : result;
  return `${safeFileName(stem)}${dotExt}`;
}

// Processors run inside renderOne. One that renders its photo again through
// api.export.renderPhotos (an auxiliary image at export size) would otherwise
// run every processor again, itself included, without end, so that render skips
// them. Any other render of the photo at that moment (a gallery publish beside
// a user export) runs its own.
const processing = new PhotoWork();

/** What each of one photo's export processors is handed beside its input. */
interface ProcessorRun extends StartedBy {
  photo: CatalogPhoto;
  /** False for a render that runs no processors at all. */
  enabled: boolean;
  processorSettings: ProcessorSettings;
  context: ExportProcessorContext;
  /** Ends the chain before its next processor once it fires. */
  signal?: AbortSignal;
}

type ProcessorMethod = "process" | "processPixels";

/** A registered processor that declares `M`. */
type Declaring<M extends ProcessorMethod> = RegisteredExportProcessor &
  Required<Pick<ExportProcessorContribution, M>>;

// The registered processors that declare `method`, in registration order, or
// none for a render that runs none or that one of the photo's processors began.
function processorsWith<M extends ProcessorMethod>(method: M, { photo, enabled, startedBy }: ProcessorRun): Declaring<M>[] {
  if (!enabled || processing.includes(startedBy, photo.id)) return [];
  return Object.values(useRegistry.getState().exportProcessors)
    .filter((proc): proc is Declaring<M> => typeof proc[method] === "function")
    .sort((a, b) => a.order - b.order);
}

/** Run each processor on what the one before it returned, with its declared
 *  defaults under the user's values. One that throws fails the photo, in its
 *  extension's name: a file without its work would pass for a finished one. */
async function chainProcessors<P extends RegisteredExportProcessor, T>(
  processors: P[],
  run: ProcessorRun,
  input: T,
  step: (proc: P, current: T, settings: Record<string, unknown>) => Promise<T>,
): Promise<T> {
  const { photo, processorSettings } = run;
  let current = input;
  for (const proc of processors) {
    run.signal?.throwIfAborted();
    const defaults = Object.fromEntries(
      (proc.settings ?? []).map((f) => [f.key, f.default]),
    );
    const settings = { ...defaults, ...(processorSettings[proc.id] ?? {}) };
    const done = processing.begin(proc.extensionId, photo.id);
    try {
      current = await step(proc, current, settings);
    } catch (err) {
      run.signal?.throwIfAborted();
      console.error(`[safelight] export processor "${proc.id}" threw:`, err);
      throw new MessageError("export.reason.extension", {
        extension: getExtensionName(proc.extensionId),
        reason: errorReason(err),
      });
    } finally {
      done();
    }
  }
  return current;
}

/** Run each registered processor's `process` on the encoded file in
 *  registration order, chaining the output Blob of each step into the next. */
function runProcessors(blob: Blob, run: ProcessorRun): Promise<Blob> {
  return chainProcessors(processorsWith("process", run), run, blob, (proc, current, settings) =>
    proc.process(current, run.photo, settings, run.context),
  );
}

// Whether a hook's frame is one the encoders can take: 16-bit codes filling a
// whole, positive size. A plain-JS hook can hand back any array.
function encodable({ data, width, height }: ExportFrame): boolean {
  return (
    data instanceof Uint16Array &&
    Number.isInteger(width) &&
    Number.isInteger(height) &&
    width > 0 &&
    height > 0 &&
    data.length === width * height * 4
  );
}

// A frame the encoders can't take, described for the log. A plain-JS hook can
// hand back anything, so this reads nothing off `data` that may not be there.
function describeFrame({ data, width, height }: Record<"data" | "width" | "height", unknown>): string {
  if (typeof data !== "object" || data === null) return `${width}×${height} with data ${String(data)}`;
  const values = "length" in data ? ` of ${data.length} values` : "";
  return `${width}×${height} with a ${data.constructor?.name ?? "prototype-less object"}${values}`;
}

// Run the pixel hooks on an export's frame. A hook's frame replaces the pixels
// and the size; the space, profile and depth stay the export's, as the file is
// written in them. A frame the encoders can't take is logged and fails the
// photo, as a throw does.
async function runPixelProcessors(
  processors: Declaring<"processPixels">[],
  { data, width, height }: Pixels16,
  colorSpace: ColorSpaceId,
  bitDepth: 8 | 16,
  run: ProcessorRun,
): Promise<Pixels16> {
  if (processors.length === 0) return { data, width, height };
  // A copy: the profile is cached for every later export, and a hook may write to it.
  const icc = exportIcc(colorSpace)?.slice() ?? null;
  const frame: ExportFrame = { data, width, height, colorSpace, icc, bitDepth };
  return chainProcessors(processors, run, frame, async (proc, current, settings) => {
    const out = await proc.processPixels(current, run.photo, settings, run.context);
    if (!out) return current;
    if (!encodable(out)) {
      console.error(
        `[safelight] export processor "${proc.id}" returned a frame the encoders can't take: ${describeFrame(out)}, where a whole, positive size needs a Uint16Array of width × height × 4.`,
      );
      throw new MessageError("export.reason.extensionPicture");
    }
    return { ...current, data: out.data, width: out.width, height: out.height };
  });
}

// An 8-bit export's drawn canvas through the pixel hooks: read back once,
// widened to 16-bit codes (× 257, which narrows back exactly), and narrowed to
// the bytes the encode takes. Null without a hook: the drawn canvas then goes
// to the encode as it always has, with no readback.
async function hookDrawn(
  source: HTMLCanvasElement,
  processors: Declaring<"processPixels">[],
  colorSpace: ColorSpaceId,
  run: ProcessorRun,
): Promise<Pixels8 | null> {
  if (processors.length === 0) return null;
  const drawn = readCanvas(source);
  const codes = new Uint16Array(drawn.data.length);
  for (let i = 0; i < codes.length; i++) codes[i] = drawn.data[i] * 257;
  const pixels = { data: codes, width: drawn.width, height: drawn.height };
  return narrowed(await runPixelProcessors(processors, pixels, colorSpace, 8, run));
}

// A file name as the file systems an export writes to compare it. Windows and
// macOS treat names that differ only in case as one file, and APFS matches a
// name composed or decomposed (é as one code point or as e and an accent).
function nameKey(name: string): string {
  return name.normalize("NFC").toLowerCase();
}

// Ensure a filename is unique within a batch by appending " (2)", " (3)", …
// before the extension. Prevents collisions inside a ZIP and silent overwrites
// when several files are downloaded to the same folder. `used` holds nameKey
// forms and the returned name keeps its own spelling.
export function uniqueName(name: string, used: Set<string>): string {
  if (!used.has(nameKey(name))) {
    used.add(nameKey(name));
    return name;
  }
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  let n = 2;
  while (used.has(nameKey(`${base} (${n})${ext}`))) n++;
  const unique = `${base} (${n})${ext}`;
  used.add(nameKey(unique));
  return unique;
}

// A path as nameKey compares a name, with one kind of separator and none at the end.
function pathKey(path: string): string {
  return nameKey(path.replace(/[/\\]+/g, "/").replace(/\/$/, ""));
}

// A path with one kind of separator, none at the end, and its characters composed.
function plainPath(path: string): string {
  return path.normalize("NFC").replace(/[/\\]+/g, "/").replace(/\/$/, "");
}

/** Where `dir` is in the open project: its folder relative to the project's
 *  root, "" for the root itself, or null outside it or with no project open. */
async function projectFolderOf(dir: FileSystemDirectoryHandle): Promise<string | null> {
  const root = useProjectStore.getState().root;
  if (!root) return null;
  const rootPath = nativePathOf(root);
  const dirPath = nativePathOf(dir);
  if (rootPath !== null && dirPath !== null) {
    const base = plainPath(rootPath);
    const path = plainPath(dirPath);
    if (pathKey(path) === pathKey(base)) return "";
    return pathKey(path).startsWith(`${pathKey(base)}/`) ? path.slice(base.length + 1) : null;
  }
  const inside = await root.resolve(dir);
  return inside ? inside.join("/") : null;
}

// Whether `dir` holds an entry named `name` now. On the desktop the bridge is
// asked by path, without making a handle.
async function folderHolds(dir: FileSystemDirectoryHandle, name: string): Promise<boolean> {
  const fs = nativeFs();
  const path = nativePathOf(dir);
  if (fs && path !== null) return fs.exists(`${path.replace(/[/\\]+$/, "")}/${name}`);
  try {
    await dir.getFileHandle(name);
    return true;
  } catch (e) {
    if (e instanceof DOMException && e.name === "NotFoundError") return false;
    // A folder of that name.
    if (e instanceof DOMException && e.name === "TypeMismatchError") return true;
    throw e;
  }
}

// Whether `name` in `dir` is the original of a photo in the catalogue. Where that
// can't be told, it is taken to be one.
async function isCatalogOriginal(dir: FileSystemDirectoryHandle, name: string): Promise<boolean> {
  const dirPath = nativePathOf(dir);
  for (const photo of useCatalogStore.getState().photos) {
    if (nameKey(photo.filename) !== nameKey(name)) continue;
    if (dirPath !== null) {
      const own = nativePathOf(photo.fileHandle);
      const folder = own !== null ? own.replace(/[/\\][^/\\]*$/, "") : nativePathOf(photo.directoryHandle);
      if (folder === null || pathKey(folder) === pathKey(dirPath)) return true;
    } else if (!photo.directoryHandle || (await dir.isSameEntry(photo.directoryHandle))) {
      return true;
    }
  }
  return false;
}

// The name to write `name` (handed out for `rawName`) under in `dir`, checked
// right before the write: another batch or app may have written a file since
// the folder was listed. A name taken there moves on to the next numbered one,
// unless `replace` lets it be written over.
async function folderTarget(
  dir: FileSystemDirectoryHandle,
  name: string,
  rawName: string,
  used: Set<string>,
  replace: boolean,
): Promise<{ name: string; existed: boolean }> {
  for (;;) {
    if (!(await folderHolds(dir, name))) return { name, existed: false };
    if (replace && !(await isCatalogOriginal(dir, name))) return { name, existed: true };
    name = uniqueName(rawName, used);
  }
}

interface RenderOneResult {
  blob: Blob | null;
  /** The encoded image's size, which a pixel hook may have changed; 0 without a blob. */
  width: number;
  height: number;
  /** The 16-bit export fell back to 8-bit (device can't render or read back 16 bits). */
  degradedTo8Bit: boolean;
  /** The 16-bit export was drawn in half float (device can't render full precision). */
  reducedPrecision: boolean;
  /** Why no blob was rendered, worded for the user, where that is known. */
  failure?: string;
  /** The file was meant to carry a colour profile that couldn't be embedded. */
  unprofiled?: boolean;
  /** The extensions, by id, whose masks it was drawn without (masksLeftOut). */
  masksLeftOut?: string[];
  /** What it was made from, when that isn't the original in full. */
  standIn?: StandInKind;
}

// Untagged, a wide-gamut file reads as sRGB in most apps, its colours dulled.
function warnUnprofiled(photo: CatalogPhoto, colorSpace: ColorSpaceId): void {
  console.warn(
    `[safelight] the ${colorSpace} colour profile couldn't be embedded in the export of "${photo.filename}"; it was written untagged, so most apps will read it as sRGB. Later files in this export may be untagged too.`,
  );
}

// Source EXIF for re-embedding. A virtual copy shares its master's live file
// handle; a photo without one (or an unreadable file) harvests nothing, and
// the export carries catalogue-held edits alone. Only the head of the original
// is read, over the desktop bridge, and for the kinds that keep their EXIF
// elsewhere (catalog/exif readsPastHead) the parts that hold it.
async function harvestPhotoExif({ handle, head }: SourceHead): Promise<RawExifIfds | null> {
  try {
    return await readExifEntries(partsOf(handle, head));
  } catch {
    return null;
  }
}

/** The first bytes of a photo's original. */
interface SourceHead {
  handle: FileSystemFileHandle;
  head: FileSlice;
}

async function readHead(handle: FileSystemFileHandle, bytes: number): Promise<SourceHead | null> {
  try {
    return { handle, head: await readFileSlice(handle, 0, bytes) };
  } catch {
    return null;
  }
}

/** Whether a RAW lost its end on disk (cut-short.ts); false when that can't be told. */
const lostItsEnd = ({ handle, head }: SourceHead): Promise<boolean> =>
  isCutShort(head.data, head.size, async (start, end) => (await readFileSlice(handle, start, end)).data).catch(() => false);

/** What a photo needs from storage and the decoder before it can be drawn. It
 *  touches no renderer, so the next photo's can be made while this one renders. */
interface PreparedPhoto {
  saved: SavedEdit;
  /** Its size stands, but its pixels are gone once every job draws a source
   *  averaged from them. */
  image: DecodedImage;
  /** The source averaged down to what each long edge asked for needs, by that edge;
   *  none for one drawn from `image` itself. */
  averaged?: ReadonlyMap<number | null, Float16Source>;
  /** The source file's EXIF, when the export carries metadata. */
  sourceExif: RawExifIfds | null;
  /** The RAW is cut short on disk: the image is what could be read of it. */
  cutShort?: boolean;
}

const discarded = new WeakSet<DecodedImage>();

/** Lets go of an image nothing draws again, once. An entry of the RAW cache is left
 *  to the garbage collector, as the cache may still be writing it; it has its own
 *  copy of a decode from the start (workerWriteCachedPreview). */
function discardImage(image: DecodedImage | null): void {
  if (!image || discarded.has(image)) return;
  discarded.add(image);
  if (image.kind === "bitmap") image.bitmap.close();
  else if (image.kind === "float" || image.displayReferred) freeBuffer(image.data.buffer);
}

/** What decoding a batch's photos depends on: the size asked for, and whether
 *  the source metadata is wanted. */
type DecodeNeeds = Pick<ExportSettings, "longEdge" | "includeMetadata"> & {
  /** Every long edge the photos are drawn at. */
  longEdges: readonly (number | null)[];
};

/** One decode serves every job: the largest size any asks for, the metadata if
 *  any carries it. */
function decodeNeedsOf(jobs: ExportJob[]): DecodeNeeds {
  const edges = jobs.map((j) => j.settings.longEdge ?? null);
  const sized = edges.filter((e): e is number => e != null);
  return {
    longEdge: sized.length < edges.length ? null : Math.max(...sized),
    longEdges: [...new Set(edges)],
    includeMetadata: jobs.some((j) => j.settings.includeMetadata),
  };
}

const sizeOf = (image: DecodedImage): { w: number; h: number } =>
  image.kind === "bitmap" ? { w: image.bitmap.width, h: image.bitmap.height } : { w: image.width, h: image.height };

/** The long edge of `crop` of a `w` × `h` source held at `edge`. */
function edgeInCrop(w: number, h: number, crop: CropRect, edge: number): number {
  const native = Math.max(w, h);
  return Math.round(Math.max(Math.round((w * edge) / native) * crop.width, Math.round((h * edge) / native) * crop.height));
}

/** Whether `image`, drawn with its source held at `sourceEdge`, comes out smaller
 *  than its photo would at `longEdge`: the photo's frame was too large to decode
 *  whole, or is too large for the graphics card. */
function drawnSmaller(image: DecodedImage, crop: CropRect, longEdge: number | null, sourceEdge: number): boolean {
  const { w, h } = sizeOf(image);
  let whole = { width: w, height: h };
  if (image.kind === "float" && image.wholeFrame) whole = image.wholeFrame;
  else if (image.kind === "float16") whole = { width: image.fullWidth ?? w, height: image.fullHeight ?? h };
  const native = Math.max(whole.width, whole.height);
  if (longEdge === null) return sourceEdge < native;
  // A pixel of slack: a smaller copy's sides are rounded.
  return edgeInCrop(w, h, crop, sourceEdge) < Math.min(longEdge, edgeInCrop(whole.width, whole.height, crop, native)) - 1;
}

/** Why `image`, which stands in for its photo, isn't fit to export, worded for
 *  the user; null for one that is, or that is the photo itself. Only what trying
 *  again wouldn't better is exported in a photo's place. */
function unfitReason(image: DecodedImage): string | null {
  const fallback = image.kind === "bitmap" ? image.fallback : undefined;
  const why = fallback ?? image.standIn;
  if (!why) return null;
  if (why.outOfMemory) return t("export.reason.memory");
  if (fallback?.offline) return t("project.originalUnavailable");
  if (fallback ? fallback.from === "embedded" && fallback.unsupported : image.standIn?.by === "decoder") return null;
  return t(why.timedOut ? "export.reason.timedOut" : "project.originalUnreadable");
}

/** The error a photo nothing could be loaded for fails with. */
function unreadError(why: Shortfall | undefined): Error {
  if (why?.outOfMemory) return new OutOfMemoryError();
  return new MessageError(why?.timedOut ? "export.reason.timedOut" : "project.originalUnreadable");
}

/** The long edge a `w` × `h` source is held at to draw `crop` of it at `longEdge`
 *  (null: its own size). A crop needs the source larger than the export, to keep
 *  enough pixels inside it, bounded by the size it has. */
function sourceEdgeFor(w: number, h: number, crop: CropRect, longEdge: number | null): number {
  const native = Math.max(w, h);
  if (longEdge === null) return native;
  // Rounding each side to whole pixels can leave the crop short of the edge asked for.
  const cropFrac = Math.max(Math.max(w * crop.width, h * crop.height) / native, 0.01);
  let edge = Math.min(Math.ceil(longEdge / cropFrac), native);
  while (edge < native && edgeInCrop(w, h, crop, edge) < longEdge) edge++;
  return edge;
}

/** A full-size source (a decode, or a photo read through its input profile)
 *  averaged down for each of `longEdges` that needs less than all of it, off this
 *  thread. A cached preview is averaged on the graphics card (setExportImage),
 *  which one this large could be too much for. */
async function averagedFor(
  image: DecodedImage,
  crop: CropRect,
  longEdges: readonly (number | null)[],
): Promise<ReadonlyMap<number | null, Float16Source>> {
  const averaged = new Map<number | null, Float16Source>();
  const whole = image.kind === "float" ? !image.isFallbackPreview : image.kind === "float16" && image.displayReferred;
  if (image.kind === "bitmap" || !whole) return averaged;
  const { data, width, height } = image;
  const native = Math.max(width, height);
  const wanted = longEdges.map((longEdge) => ({ longEdge, maxEdge: sourceEdgeFor(width, height, crop, longEdge) }));
  const smaller = wanted.filter(({ maxEdge }) => maxEdge < native);
  const { fullWidth = width, fullHeight = height } = image.kind === "float16" ? image : {};
  for (const [i, { longEdge, maxEdge }] of smaller.entries()) {
    // The worker takes the pixels: the last to need them hands over the originals.
    const last = i === smaller.length - 1 && smaller.length === wanted.length;
    const frame = await averageFrameDown({ data: last ? data : data.slice(), width, height, maxEdge });
    averaged.set(longEdge, { ...image, kind: "float16", ...frame, fullWidth, fullHeight });
  }
  return averaged;
}

/** `saved` with `values` drawn over its bag, or `saved` itself without any. */
function withValues(saved: SavedEdit, values: Record<string, unknown> | null): SavedEdit {
  return values && Object.keys(values).length > 0 ? { ...saved, paramBag: { ...saved.paramBag, ...values } } : saved;
}

async function preparePhoto(
  photo: CatalogPhoto,
  settings: DecodeNeeds,
  signal: AbortSignal,
  startedBy: string | undefined,
): Promise<PreparedPhoto> {
  // The saved crop determines how many source pixels the requested long edge
  // needs: exporting a half-width crop at 2048 px must render from a 4096 px
  // source. Read the edit before decoding; when the as-shot temperature is
  // still unknown (never-decoded photo) the decode backfills it and the edit
  // is re-read below so default WB resolves correctly.
  const knownTemp = photo.exif.colorTemperature;
  let saved = await loadSavedEdit(photo.id, knownTemp);
  // The region the export draws: the geometry stage's crop (photo-geometry.ts),
  // the whole image without Crop & Straighten.
  const crop = photoGeometry(saved.params, 1).region;
  // Source aspect is unknown before decoding, so this estimate uses the
  // smaller crop fraction — it can over-ask (costing a decode where the cache
  // would have sufficed) but never under-asks. Exact math follows the decode.
  const cropFracLow = Math.max(Math.min(crop.width, crop.height), 0.01);
  const minEdge =
    settings.longEdge == null ? Infinity : Math.ceil(settings.longEdge / cropFracLow);

  // The computed values drawn over the stored bag (render-look.ts): Develop's
  // for the photo open there, else worked out from this decode, whose native
  // centre the stages may read.
  const computes = asksStages(photo.id);

  // Same decode as Develop: full-res RAW float when available (gets the
  // base tone curve), else the 8-bit bitmap — so exports match what's on screen.
  let unread: Shortfall | undefined;
  const image = await loadPhotoImage(photo, {
    minEdge,
    signal,
    repeatable: true,
    onUnread: (why) => (unread = why),
    ...(computes ? { sample: true } : {}),
  });
  if (!image) {
    signal.throwIfAborted();
    throw unreadError(unread);
  }
  try {
    // A decode learns it; a cached one doesn't, and the import may have left it.
    if (photo.exif.colorTemperature == null) {
      await settlePendingMetadata([photo.id]);
      catchUpOnLearned(photo);
    }
    if (knownTemp == null) saved = await loadSavedEdit(photo.id, photo.exif.colorTemperature);
    const computed = await renderValues(photo, saved.paramBag, decodedSource(image), startedBy);
    // Opt-in only: harvest the source file's EXIF once per photo — the canvas
    // render strips every metadata segment, so the export re-embeds it,
    // layered with catalogue-held edits (RAW caption/copyright/GPS edits never
    // reach the source bytes, so the harvest alone would drop them).
    const raw = isRawName(photo.filename);
    const headBytes = settings.includeMetadata ? EXIF_HEAD_BYTES : raw ? CUT_SHORT_HEAD_BYTES : 0;
    const source = photo.fileHandle && headBytes > 0 ? await readHead(photo.fileHandle, headBytes) : null;
    const sourceExif = source && settings.includeMetadata ? await harvestPhotoExif(source) : null;
    const cutShort = source !== null && raw && (await lostItsEnd(source));
    // Last: it takes the pixels the computed values may be read from.
    const averaged = await averagedFor(image, crop, settings.longEdges);
    return { saved: withValues(saved, computed), image, averaged, sourceExif, cutShort };
  } catch (err) {
    discardImage(image);
    throw err;
  }
}

// What a float decode holds, per source pixel: four 32-bit channels.
const DECODED_BYTES_PER_PIXEL = 16;
// A source whose size the catalogue doesn't know yet is counted as a 24 MP one.
const UNKNOWN_SOURCE_PIXELS = 24_000_000;
// Decoded sources held at once, the photo being drawn included, before another
// one is read ahead of it.
const DECODE_AHEAD_BUDGET_BYTES = 800 * 1024 * 1024;
const DECODE_AHEAD_MAX = 2;

function decodedBytes(photo: CatalogPhoto): number {
  const pixels = photo.width > 0 && photo.height > 0 ? photo.width * photo.height : UNKNOWN_SOURCE_PIXELS;
  return pixels * DECODED_BYTES_PER_PIXEL;
}

/** Prepares a batch's photos a step ahead of the one being drawn, so the decoder
 *  works while the renderer, encoder and disk do. A photo is read ahead only
 *  while the decoded sources together stay inside the byte budget. Drawing, encoding and writing stay with the caller, in order. */
class DecodeAhead {
  private readonly pending = new Map<number, Promise<PreparedPhoto>>();
  private readonly abort = new AbortController();

  private readonly photos: CatalogPhoto[];
  private readonly settings: DecodeNeeds;
  private readonly cancel: AbortSignal | undefined;
  private readonly startedBy: string | undefined;
  /** Each started photo's hold on its kept original (a library source's): from
   *  its preparation until its turn ends, when the next photo is taken, so the
   *  kept originals' limit holds during a large batch. */
  private readonly holds = new Map<number, () => void>();

  /** `cancel` is the batch's own signal: a batch cancelled already begins nothing. */
  constructor(photos: CatalogPhoto[], settings: DecodeNeeds, cancel?: AbortSignal, startedBy?: string) {
    this.photos = photos;
    this.settings = settings;
    this.cancel = cancel;
    this.startedBy = startedBy;
  }

  /** Photo `index`'s preparation, which the caller then owns: it throws what
   *  preparing did, and the caller discards the image it doesn't draw. Taking it
   *  ends the turns of the photos before it. */
  take(index: number): Promise<PreparedPhoto> {
    for (const [held, letGo] of this.holds)
      if (held < index) {
        letGo();
        this.holds.delete(held);
      }
    const taken = this.start(index);
    this.pending.delete(index);
    let bytes = decodedBytes(this.photos[index]);
    for (let ahead = 1; ahead <= DECODE_AHEAD_MAX && index + ahead < this.photos.length; ahead++) {
      bytes += decodedBytes(this.photos[index + ahead]);
      if (bytes > DECODE_AHEAD_BUDGET_BYTES) break;
      this.start(index + ahead);
    }
    return taken;
  }

  /** Drops what was read ahead and wasn't taken: the batch ended first. */
  release(): void {
    this.abort.abort();
    for (const prepared of this.pending.values()) prepared.then(({ image }) => discardImage(image), () => undefined);
    this.pending.clear();
    for (const letGo of this.holds.values()) letGo();
    this.holds.clear();
  }

  /** Starts preparing photo `index` before its turn, which take() then hands over. */
  begin(index: number): void {
    if (index < this.photos.length && !this.cancel?.aborted) this.start(index);
  }

  private start(index: number): Promise<PreparedPhoto> {
    let prepared = this.pending.get(index);
    if (!prepared) {
      if (!this.holds.has(index)) this.holds.set(index, holdSourceOriginals([this.photos[index].fileHandle]));
      prepared = preparePhoto(this.photos[index], this.settings, this.abort.signal, this.startedBy);
      // A failure belongs to the photo's own turn; until then it must not read as unhandled.
      prepared.catch(() => undefined);
      this.pending.set(index, prepared);
    }
    return prepared;
  }
}

// The export settings a processor is told: the output it asks for, not the
// delivery or the other processors' settings.
function processorView(settings: ExportSettings): ExportProcessorContext["settings"] {
  const { format, quality, longEdge, colorSpace, tiffBitDepth, pngBitDepth } = settings;
  const { sharpenAmount, sharpenRadius, includeMetadata, includeLocation } = settings;
  return Object.freeze({
    format,
    quality,
    longEdge,
    colorSpace,
    tiffBitDepth,
    pngBitDepth,
    sharpenAmount,
    sharpenRadius,
    includeMetadata,
    includeLocation,
  });
}

/** How one photo is drawn beyond its settings. */
interface DrawOptions extends StartedBy {
  /** Merged over the photo's own extension-stage params (RenderPhotosOptions.paramBag). */
  bagPatch?: Record<string, unknown>;
  /** False for a render that runs no export processors. */
  withProcessors?: boolean;
  /** No later draw needs the decoded image, so it is let go of once the graphics
   *  card has it: the frame, the canvas and the file are each about as large. */
  last?: boolean;
  /** Ends the draw at its next step once it fires, with its AbortError. */
  signal?: AbortSignal;
}

/** drawOne, once the stage texture variants made on demand that the photo's
 *  bag names are held (api.setStageTextureProvider): a photo one can't be had
 *  for fails with the reason rather than drawing without it. They stay held
 *  until it is drawn. */
async function renderOne(
  renderer: WebGLRenderer,
  canvas: HTMLCanvasElement,
  photo: CatalogPhoto,
  prepared: PreparedPhoto,
  settings: ExportSettings,
  processorSettings: ProcessorSettings,
  draw: DrawOptions = {},
): Promise<RenderOneResult> {
  const { signal } = draw;
  signal?.throwIfAborted();
  const { saved } = prepared;
  const asked = draw.bagPatch ? { ...saved.paramBag, ...draw.bagPatch } : saved.paramBag;
  // A provider that makes exports their own copy of a variant (one drawn
  // larger than the live view's) has it named here, for the frame and the draw.
  const copies = exportStageVariants(frameStageBag(saved.params, asked, photo.id));
  const bagPatch = Object.keys(copies).length > 0 ? { ...draw.bagPatch, ...copies } : draw.bagPatch;
  const bag = bagPatch ? { ...saved.paramBag, ...bagPatch } : saved.paramBag;
  // The batch renderer keeps the stages it was built with, so one turned off
  // since fails the photo rather than drawing without its texture.
  const named = frameStageBag(saved.params, bag, photo.id);
  const needed = needStageVariants(named, { fixedStages: true });
  const lease = needed && (await needed);
  try {
    signal?.throwIfAborted();
    if (lease?.failure)
      return { blob: null, width: 0, height: 0, degradedTo8Bit: false, reducedPrecision: false, failure: lease.failure };
    // Handed again so the GPU copies of variants let go of since are freed.
    if (lease) renderer.setStageTextures(getStageTextures());
    const masks = named[MASK_RASTERS_KEY];
    const leftOut = typeof masks === "string" ? masksLeftOut(masks, saved.params.masks) : [];
    const drawn = await drawOne(renderer, canvas, photo, prepared, settings, processorSettings, { ...draw, bagPatch });
    return leftOut.length > 0 ? { ...drawn, masksLeftOut: leftOut } : drawn;
  } finally {
    lease?.release();
  }
}

/** Draws and encodes a prepared photo with `settings`. The decoded image stays
 *  the caller's, to draw again for another job or to discard, unless this is the
 *  `last` draw of it. */
async function drawOne(
  renderer: WebGLRenderer,
  canvas: HTMLCanvasElement,
  photo: CatalogPhoto,
  prepared: PreparedPhoto,
  settings: ExportSettings,
  processorSettings: ProcessorSettings,
  { bagPatch, withProcessors = true, last = false, signal, startedBy }: DrawOptions,
): Promise<RenderOneResult> {
  // The request, not the delivered size: a crop makes the file smaller than
  // the long edge asked for, and a processor that renders the photo again
  // needs the request to land on the same pixel grid.
  const run: ProcessorRun = {
    photo,
    enabled: withProcessors,
    processorSettings,
    context: { longEdge: settings.longEdge ?? null, settings: processorView(settings) },
    signal,
    startedBy,
  };
  const { saved, image, sourceExif } = prepared;
  const failure = unfitReason(image);
  if (failure) return { blob: null, width: 0, height: 0, degradedTo8Bit: false, reducedPrecision: false, failure };
  const { w, h } = sizeOf(image);
  const requestEdge = settings.longEdge ?? Math.max(w, h);
  const source = prepared.averaged?.get(settings.longEdge ?? null) ?? image;
  // What isn't averaged yet is at upload, within the graphics card's texture limit.
  const { region } = photoGeometry(saved.params, 1);
  const sourceEdge = Math.min(sourceEdgeFor(w, h, region, settings.longEdge ?? null), renderer.maxTextureEdge);
  let standIn: StandInKind | undefined;
  if (hasRunningFileType(photo.filename)) standIn = "still";
  else if (prepared.cutShort || image.incomplete) standIn = "incomplete";
  else if (image.kind === "bitmap" && image.fallback) standIn = "preview";
  else if (image.standIn) standIn = "decoder";
  else if (drawnSmaller(image, region, settings.longEdge ?? null, sourceEdge)) standIn = "smaller";
  const isFallback =
    image.kind === "float" ? (image.isFallbackPreview ?? false) : false;
  renderer.setAsShotTemperature(photo.exif.colorTemperature ?? 6500);
  renderer.setExportImage(source.kind === "bitmap" ? source.bitmap : source, sourceEdge, requestEdge, isFallback);
  if (last) discardImage(image);
  const bag = bagPatch ? { ...saved.paramBag, ...bagPatch } : saved.paramBag;
  renderer.setContributedParams(windowFrameBag(saved.params, bag, photo.id));
  setPhotoParams(renderer, saved.params);
  const colorSpace = settings.colorSpace ?? "srgb";
  // The jobs of one batch can each ask for their own space.
  renderer.setOutputColorSpace(colorSpace);
  // Version 3 exports through the renderer's own draws. Whether a photo
  // renders as version 3 is the renderer's call, as its version cap can hold
  // an edit to an older version.
  const signedOutput = renderer.signedOutputFor(saved.params);
  const amount = settings.sharpenAmount ?? 0;
  const sharpen = amount > 0 ? { amount, radius: settings.sharpenRadius ?? 1 } : undefined;

  const exifFor = (exportW: number, exportH: number): ExportIfds | null =>
    settings.includeMetadata
      ? buildExportIfds(sourceExif, {
          width: exportW,
          height: exportH,
          srgb: colorSpace === "srgb",
          includeLocation: settings.includeLocation ?? false,
          catalog: photo.exif,
        })
      : null;

  // 16-bit TIFF or PNG: read the develop pipeline's output at 16 bits so the
  // extra precision survives. Falls through to the 8-bit path when the
  // device can't render a 16-bit frame.
  let degradedTo8Bit = false;
  if (asks16Bit(settings)) {
    const rendered = frameCodes(renderer, signedOutput, sharpen);
    if (rendered && last) renderer.releaseFrame();
    await failIfDrawLost(renderer);
    signal?.throwIfAborted();
    if (rendered) {
      const pixelProcessors = processorsWith("processPixels", run);
      const frame = await runPixelProcessors(pixelProcessors, rendered, colorSpace, 16, run);
      const meta = exifFor(frame.width, frame.height);
      const file =
        settings.format === "image/tiff"
          ? tiffBlob(frame, 16, colorSpace, meta)
          : await encode16BitPng(frame, colorSpace, meta);
      const blob = await runProcessors(file, run);
      return { blob, width: frame.width, height: frame.height, degradedTo8Bit: false, reducedPrecision: rendered.reduced, standIn };
    }
    degradedTo8Bit = true;
    console.warn(
      `[safelight] 16-bit ${settings.format.split("/")[1].toUpperCase()} export requested but this device can't render or read back the frame at 16 bits; "${photo.filename}" exported as 8-bit.`,
    );
  }

  // Version 3 sharpens the signed colour ahead of the output stage where the
  // device has a float target for it, so overshoot is mapped, not clipped;
  // otherwise the canvas is sharpened at 8 bits. renderSharpened draws
  // nothing when it can't, so the frame is drawn then. A frame larger than the
  // canvas's own buffer is drawn beside it, or the file would hold a corner of it.
  let sharpened = signedOutput;
  let frame = canvas;
  if (renderer.canvasHoldsFrame) {
    renderer.ranOutOfMemory();
    sharpened = signedOutput && sharpen !== undefined && renderer.renderSharpened(sharpen);
    if (!sharpened) renderer.render();
    if (renderer.ranOutOfMemory()) throw new OutOfMemoryError();
  } else {
    const beside = drawnBeside(renderer, signedOutput, sharpen);
    await failIfDrawLost(renderer);
    if (!beside) throw new MessageError("export.reason.tooLarge");
    frame = beside;
  }
  if (last) renderer.releaseFrame();
  await failIfDrawLost(renderer);
  signal?.throwIfAborted();
  const drawn = sharpen && !sharpened ? applyOutputSharpening(frame, sharpen.amount, sharpen.radius) : frame;
  const hooked = await hookDrawn(drawn, processorsWith("processPixels", run), colorSpace, run);
  failIfContextLost(renderer);
  const { width, height } = hooked ?? drawn;
  const exifIfds = exifFor(width, height);
  if (settings.format === "image/tiff") {
    const pixels = hooked ?? readCanvas(drawn);
    failIfContextLost(renderer);
    const blob = await runProcessors(tiffBlob(pixels, 8, colorSpace, exifIfds), run);
    return { blob, width, height, degradedTo8Bit, reducedPrecision: false, standIn };
  }
  const raw = await canvasToBlob(hooked ? canvasOf(hooked) : drawn, settings.format, settings.quality);
  failIfContextLost(renderer);
  const profiled = await embedColorProfile(raw, colorSpace);
  const unprofiled = colorSpace !== "srgb" && profiled === raw;
  const tagged = exifIfds ? await embedExif(profiled, serializeExifTiff(exifIfds)) : profiled;
  const blob = await runProcessors(tagged, run);
  return { blob, width, height, degradedTo8Bit, reducedPrecision: false, unprofiled, standIn };
}

/** Create the WebGL renderer shared across a batch export/render. It bakes in
 *  the same things the live preview uses — the registered processing stages, the
 *  pipeline, the live stage-texture bag (film LUTs, spectral tables, …)
 *  and the output colour space — so rendered pixels match the develop view.
 *  Returns null when a WebGL context can't be created.
 *
 *  - Stages + pipeline: extension GPU stages (denoise, Spektrafilm) bake in,
 *    and renderOne swaps in each photo's own display transform (the default
 *    pipeline alone would, for stages like Spektrafilm, double-apply the base
 *    curve).
 *  - Stage textures: without them, stages that sample uploaded textures fall
 *    back to the renderer's 1×1 black dummy and render pure black.
 *  - Output colour space: the renderer converts pixels and renderOne embeds the
 *    matching ICC; set once, persists across the batch's single context.
 *  - First photo's program: a renderer builds its develop program on the first
 *    frame, so it is built here, with that photo's process version and display
 *    transform, ahead of any frame. The driver builds it while `ahead` starts
 *    that photo's decode, rather than on this thread first. A stock program the
 *    driver can't build fails the whole batch up front, like a context that
 *    can't be created, instead of decoding every photo only to fail each at its
 *    frame. Stages or a transform that can't be built are logged, and the photos
 *    that use them fail one by one, as they always did. A photo whose edit can't
 *    be read is left to fail on its own when it is rendered. */
async function makeBatchRenderer(
  settings: ExportSettings,
  first: CatalogPhoto | undefined,
  ahead: DecodeAhead,
  bagPatch?: Record<string, unknown>,
): Promise<{ renderer: WebGLRenderer; canvas: HTMLCanvasElement } | { unavailable: string }> {
  const canvas = document.createElement("canvas");
  let renderer: WebGLRenderer | null = null;
  try {
    const stages = withoutCrashed(Object.values(useRegistry.getState().processingStages));
    renderer = new WebGLRenderer(canvas, {
      highBitDepth: getSettings().highBitDepth,
      stages,
      pipeline: resolveDefaultPipeline(),
      derive: windowDerived,
      // Only the stages the batch's photos use, as the live view: every
      // installed stage at once can pass what the GPU's uniforms hold, and
      // the stages last in line went missing from every photo (#296).
      skipDormantStages: true,
      drawsOnce: true,
      // Listed for the Extensions window and an issue report, as the live
      // view's are.
      onStageQuarantined: recordStageFailure,
      onStageBuild: noteStageBuild,
      confirmedDraws: confirmedDrawsOf(stages),
    });
    const saved = first
      ? await loadSavedEdit(first.id, first.exif.colorTemperature)
          .then((edit) => withValues(edit, openPhotoComputedValues(first.id)))
          .catch(() => null)
      : null;
    if (saved && first) {
      const { displayTransform, processVersion } = saved.params;
      renderer.setActivePipeline(resolvePipelineFor(displayTransform));
      // The first photo's own values pick the stages its program is built with.
      const bag = bagPatch ? { ...saved.paramBag, ...bagPatch } : saved.paramBag;
      renderer.setContributedParams(windowFrameBag(saved.params, bag, first.id));
      setPhotoParams(renderer, saved.params);
      const built = renderer.prepareProgramAsync(processVersion);
      ahead.begin(0);
      await built;
      try {
        renderer.prepareProgram(processVersion);
      } catch (err) {
        // Only a stock program that can't be built throws out of here.
        renderer.prepareStockProgram(processVersion);
        console.error(
          "[export] stages or display transform can't be built; photos that use them will fail:",
          err,
        );
      }
    }
    renderer.setStageTextures(getStageTextures());
    renderer.setOutputColorSpace(settings.colorSpace ?? "srgb");
  } catch (err) {
    console.error("[export] the renderer is unavailable:", err);
    renderer?.dispose();
    loseContext(canvas);
    // Only a renderer that couldn't be made at all can be the graphics' fault.
    const graphics = renderer ? null : probeGraphics();
    return {
      unavailable:
        graphics?.webgl2 === "no" ? t("graphics.unavailable") : errorReason(err),
    };
  }
  return { renderer, canvas };
}

/** Free a canvas's WebGL context now rather than at garbage collection:
 *  Chromium keeps only so many contexts (about 16) and drops the oldest,
 *  which could be a running export's when a processor renders more. */
function loseContext(canvas: HTMLCanvasElement): void {
  const gl = canvas.getContext?.("webgl2") as WebGL2RenderingContext | null | undefined;
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
}

/** Dispose a batch's renderer and free its canvas's WebGL context. */
function releaseBatch(made: { renderer: WebGLRenderer; canvas: HTMLCanvasElement }): void {
  made.renderer.dispose();
  loseContext(made.canvas);
  // A canvas keeps its buffer for as long as it is its size, its context lost or not.
  made.canvas.width = made.canvas.height = 0;
}

/** The persisted default export settings (Preferences ▸ Export) as a ready-to-
 *  use ExportSettings — quality normalised to 0..1. The Export panel seeds its
 *  per-session controls from the same values; this is the stable fallback for
 *  headless callers (e.g. a web-gallery extension via api.export). */
export function getDefaultExportSettings(): ExportSettings {
  const s = getSettings();
  return {
    format: s.exportFormat,
    quality: s.exportQuality / 100,
    longEdge: s.exportLongEdge,
    bundle: false,
    delivery: "files",
    ifExists: s.exportIfExists,
    colorSpace: s.exportColorSpace,
    tiffBitDepth: s.exportTiffBitDepth,
    pngBitDepth: s.exportPngBitDepth,
    includeMetadata: s.exportIncludeMetadata,
    includeLocation: s.exportIncludeLocation,
  };
}

export interface RenderedPhoto {
  photo: CatalogPhoto;
  /** The rendered image, or null if the photo couldn't be decoded/rendered. */
  blob: Blob | null;
  /** The encoded image's pixel size, a pixel hook's mat included (0 when blob
   *  is null). A `process(blob)` that resizes the file can't report it: read
   *  that size from the blob. */
  width: number;
  height: number;
  /** Why there is no image, worded for the user, where that is known. Needs
   *  Safelight 3.3.1. */
  failure?: string;
  /** What the image was made from, when that isn't the original in full. Needs
   *  Safelight 3.3.1. */
  standIn?: StandInKind;
  /** The processing stages, by id, its edit calls for that it was drawn
   *  without (WebGLRenderer.stagesDrawnWithout); absent when every one drew. */
  stagesDrawnWithout?: string[];
}

const noImage = (photo: CatalogPhoto, failure?: string): RenderedPhoto => ({
  photo,
  blob: null,
  width: 0,
  height: 0,
  ...(failure ? { failure } : {}),
});

/** Render photos through the develop pipeline to in-memory blobs, reusing one
 *  WebGL context for the whole batch (same path as exportPhotos, minus the
 *  download/zip delivery). For callers that need the pixels rather than a file —
 *  e.g. publishing a full-resolution web gallery. A photo that can't be decoded
 *  yields a null blob in its slot rather than failing the batch. */
export async function renderPhotosToBlobs(
  photos: CatalogPhoto[],
  settings: ExportSettings,
  onProgress?: (p: ExportProgress) => void,
  options?: RenderPhotosOptions & StartedBy,
): Promise<RenderedPhoto[]> {
  // A photo whose original is missing is never drawn from what stands in for it.
  if (photos.some((photo) => photo.missing)) {
    const present = photos.filter((photo) => !photo.missing);
    const rendered = present.length > 0 ? await renderPhotosToBlobs(present, settings, onProgress, options) : [];
    const byId = new Map(rendered.map((r) => [r.photo.id, r] as const));
    return photos.flatMap((photo): RenderedPhoto | readonly RenderedPhoto[] =>
      photo.missing ? [noImage(photo, t("project.originalUnavailable"))] : (byId.get(photo.id) ?? []),
    );
  }
  const starting = extensionsStarting(options?.startedBy);
  if (starting && !(await starting)) return photos.map((photo) => noImage(photo, t("export.starting")));
  const signal = options?.signal;
  const ahead = new DecodeAhead(photos, decodeNeedsOf([{ settings }]), signal, options?.startedBy);
  // A stop lets go of the decodes under way, the one of the photo in flight too.
  const stopDecodes = () => ahead.release();
  signal?.addEventListener("abort", stopDecodes, { once: true });
  const underWay = noteExport();
  const begin = (i: number) => underWay.at({ filename: photos[i].filename, at: i + 1, total: photos.length });
  if (photos.length > 0) begin(0);
  const made = await makeBatchRenderer(settings, photos[0], ahead, options?.paramBag);
  if ("unavailable" in made) {
    underWay.end({ failed: true });
    signal?.removeEventListener("abort", stopDecodes);
    ahead.release();
    return photos.map((photo) => noImage(photo, made.unavailable));
  }
  const { renderer, canvas } = made;
  const procSettings = settings.processorSettings ?? {};
  const out: RenderedPhoto[] = [];
  let warnedUnprofiled = false;
  // Never rejects: a photo that can't be rendered, or whose render was stopped,
  // gets a null blob.
  const renderAt = async (i: number): Promise<RenderedPhoto> => {
    const photo = photos[i];
    try {
      const prepared = await ahead.take(i);
      let r: RenderOneResult;
      try {
        r = await renderOne(renderer, canvas, photo, prepared, settings, procSettings, {
          bagPatch: options?.paramBag,
          withProcessors: options?.processors !== false,
          last: true,
          signal,
          startedBy: options?.startedBy,
        });
      } finally {
        discardImage(prepared.image);
      }
      if (r.unprofiled && !warnedUnprofiled) {
        warnedUnprofiled = true;
        warnUnprofiled(photo, settings.colorSpace ?? "srgb");
      }
      if (!r.blob) return noImage(photo, r.failure);
      const without = renderer.stagesDrawnWithout;
      return {
        photo,
        blob: r.blob,
        width: r.width,
        height: r.height,
        ...(without.length > 0 ? { stagesDrawnWithout: [...without] } : {}),
        ...(r.standIn ? { standIn: r.standIn } : {}),
      };
    } catch (e) {
      return noImage(photo, errorReason(e));
    }
  };
  let failed = false;
  // The photo being drawn when the signal fired: the batch's renderer is let go
  // of once it stops, at its next step.
  let unfinished: Promise<RenderedPhoto> | null = null;
  try {
    for (let i = 0; i < photos.length; i++) {
      if (signal?.aborted) break;
      begin(i);
      const rendering = renderAt(i);
      const rendered = await unlessStopped(rendering, signal);
      if (rendered === STOPPED) {
        unfinished = rendering;
        break;
      }
      out.push(rendered);
      failed ||= !rendered.blob;
      onProgress?.({ done: i + 1, total: photos.length, filename: rendered.photo.filename });
      if (renderer.contextLost) {
        blameLostContext();
        for (const rest of photos.slice(i + 1)) out.push(noImage(rest, t("export.reason.graphicsReset")));
        break;
      }
    }
  } finally {
    underWay.end({ failed });
    signal?.removeEventListener("abort", stopDecodes);
    const finish = () => {
      ahead.release();
      releaseBatch(made);
    };
    if (unfinished) void unfinished.then(finish);
    else finish();
  }
  return out;
}

const STOPPED = Symbol("stopped");

/** What `work` resolves to, or STOPPED as soon as `signal` fires first. */
function unlessStopped<T>(work: Promise<T>, signal: AbortSignal | undefined): Promise<T | typeof STOPPED> {
  if (!signal) return work;
  return new Promise((resolve, reject) => {
    const stop = () => resolve(STOPPED);
    if (signal.aborted) return stop();
    signal.addEventListener("abort", stop, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
  });
}

/** What a photo was drawn without: the stages its edit calls for; those of
 *  them that got no room for their result (WebGLRenderer.overflowedStages)
 *  rather than failing to build; and those of these the GPU refused memory of
 *  the export's size (overflowedForSize), the rest being too many at once; and
 *  the extensions, by id, whose masks were left out (masksLeftOut). And what it
 *  was made from, when that isn't its original in full. */
interface MissedEffects {
  drawnWithout: readonly string[];
  forRoom: readonly string[];
  forSize: readonly string[];
  masks: readonly string[];
  standIn?: StandInKind;
}

/** One job's part of a batch export: its settings, where its files go, and how
 *  they went. */
class JobRun {
  readonly settings: ExportSettings;
  private readonly destDir: FileSystemDirectoryHandle | undefined;
  private readonly delivery: DeliveryMode;
  private readonly replace: boolean;
  readonly procSettings: ProcessorSettings;
  private readonly template: string | undefined;
  // Dropped mid-batch when the archive overflows ZIP32 and the job falls back
  // to per-file delivery.
  private zip: ZipWriter | null;
  // The bytes already handed to the ZIP, kept so an overflow can re-deliver them
  // as individual downloads instead of shipping a corrupt partial archive. They
  // are the arrays the archive holds, so each output is in memory once.
  private readonly zipBuffered: { name: string; bytes: Uint8Array<ArrayBuffer>; type: string }[] = [];
  private zipFellBack = false;
  private readonly usedNames = new Set<string>();
  private readonly failed: string[] = [];
  private readonly failures: { filename: string; reason: string }[] = [];
  private exported = 0;
  cancelled = false;
  // The reason of the last write refused the way one locked file also is, until a
  // write succeeds: the same refusal twice in a row is the folder's, not a file's.
  private lastRefusal: string | undefined;
  stopped: string | undefined;
  degradedTo8Bit = 0;
  reducedPrecision = 0;
  private withoutStages = 0;
  private readonly withoutEffects = new Set<string>();
  // The names of withoutEffects missed on some photo for a failed build, not for room.
  private readonly failedToBuild = new Set<string>();
  // Those missed on some photo for too many effects at once, not for the size.
  private readonly crowdedOut = new Set<string>();
  private readonly masksLeftOut: { filename: string; effects: string[] }[] = [];
  private readonly standIns: { filename: string; used: StandInKind }[] = [];
  warnedUnprofiled = false;
  // Where a folder delivery's folder is in the open project (projectFolderOf),
  // and the names written there, for its catalogue.
  private projectFolder: string | null = null;
  private readonly writtenInProject: string[] = [];

  constructor({ settings, destDir }: ExportJob, photoCount: number) {
    this.settings = settings;
    this.destDir = destDir;
    this.delivery = settings.delivery ?? (settings.bundle ? "zip" : "files");
    this.zip = this.delivery === "zip" && photoCount > 1 ? new ZipWriter() : null;
    this.replace = (settings.ifExists ?? getSettings().exportIfExists) === "replace";
    this.procSettings = settings.processorSettings ?? {};
    const templateEntry = settings.filenameTemplateId
      ? useRegistry.getState().filenameTemplates[settings.filenameTemplateId]
      : undefined;
    this.template = templateEntry?.template ?? (settings.filenameTemplate || undefined);
  }

  /** Names already in the folder count as taken, so an export written beside
   *  its originals gets a " (2)" name. A folder that can't be listed is still
   *  written to: each name is checked again as it is written. Whether the
   *  folder is in the open project is learnt here too. */
  async readFolder(): Promise<void> {
    if (this.delivery !== "folder" || !this.destDir) return;
    this.projectFolder = await projectFolderOf(this.destDir).catch(() => null);
    if (this.replace) return;
    try {
      for await (const entry of listNames(this.destDir)) this.usedNames.add(nameKey(entry));
    } catch (e) {
      console.warn("[export] the folder can't be listed; checking each name as it is written:", e);
    }
  }

  get anyFailed(): boolean {
    return this.failed.length > 0;
  }

  fail(photo: CatalogPhoto, reason: string): void {
    this.failed.push(photo.filename);
    this.failures.push({ filename: photo.filename, reason });
  }

  /** Names and delivers one photo's file: into the ZIP, the folder or a download.
   *  False when `signal` fired before the file was kept: nothing of it is left. */
  async deliver(photo: CatalogPhoto, blob: Blob, missed: MissedEffects, signal?: AbortSignal): Promise<boolean> {
    if (signal?.aborted) return false;
    const { settings, usedNames } = this;
    const ext = exportExtension(settings.format, blob.type);
    const rawName = this.template
      ? resolveFilenameTemplate(this.template, photo, settings.format, ext)
      : exportFilename(photo, settings.format, ext);
    const name = uniqueName(rawName, usedNames);
    try {
      if (this.zip) {
        try {
          const bytes = new Uint8Array(await blob.arrayBuffer());
          this.zip.add(name, bytes);
          this.zipBuffered.push({ name, bytes, type: blob.type });
        } catch (e) {
          if (!(e instanceof RangeError)) throw e;
          // Archive would exceed ZIP32 limits: deliver everything buffered so
          // far — plus this file and the rest of the batch — as individual
          // downloads rather than a truncated, unreadable ZIP.
          this.zip = null;
          this.zipFellBack = true;
          for (const b of this.zipBuffered) downloadBlob(new Blob([b.bytes], { type: b.type }), b.name);
          this.zipBuffered.length = 0;
          downloadBlob(blob, name);
        }
      } else if (this.delivery === "folder" && this.destDir) {
        const destDir = this.destDir;
        const { name: fileName, existed } = await folderTarget(destDir, name, rawName, usedNames, this.replace);
        const fh = await destDir.getFileHandle(fileName, { create: true });
        let w: FileSystemWritableFileStream | undefined;
        try {
          w = await fh.createWritable();
          await w.write(blob);
          signal?.throwIfAborted();
          await w.close();
        } catch (e) {
          await w?.abort().catch(() => undefined);
          if (!existed) await destDir.removeEntry(fileName).catch(() => undefined);
          throw e;
        }
        if (this.projectFolder !== null) this.writtenInProject.push(fileName);
      } else {
        downloadBlob(blob, name);
      }
      this.exported++;
      if (missed.drawnWithout.length > 0) {
        this.withoutStages++;
        const forRoom = new Set(missed.forRoom);
        const forSize = new Set(missed.forSize);
        for (const id of missed.drawnWithout) {
          const effect = stageOwnerName(id);
          this.withoutEffects.add(effect);
          if (!forRoom.has(id)) this.failedToBuild.add(effect);
          else if (!forSize.has(id)) this.crowdedOut.add(effect);
        }
      }
      if (missed.masks.length > 0)
        this.masksLeftOut.push({ filename: photo.filename, effects: missed.masks.map((id) => getExtensionName(id)) });
      if (missed.standIn) this.standIns.push({ filename: photo.filename, used: missed.standIn });
      this.lastRefusal = undefined;
    } catch (e) {
      if (signal?.aborted) return false;
      const reason = errorReason(e);
      this.fail(photo, reason);
      if (failsEveryWrite(e)) this.stopped = reason;
      else if (mayFailEveryWrite(e)) {
        if (this.lastRefusal === reason) this.stopped = reason;
        this.lastRefusal = reason;
      } else this.lastRefusal = undefined;
    }
    return true;
  }

  /** Adds the files the job wrote into the open project to its catalogue, as an
   *  import of them would, in their folder there. A file at a path the catalogue
   *  holds already stays as it is, and one that can't be imported is left for
   *  the project's next scan. Stops once `pass` (the project's) ends. True when
   *  any was added. */
  async catalogueWritten(pass: AbortSignal): Promise<boolean> {
    const folder = this.projectFolder;
    const dir = this.destDir;
    if (folder === null || !dir) return false;
    let added = false;
    for (const name of this.writtenInProject) {
      if (pass.aborted) break;
      const relPath = folder ? `${folder}/${name}` : name;
      const catalogued = (p: CatalogPhoto) => !p.copyOf && nameKey(p.relPath) === nameKey(relPath);
      if (useCatalogStore.getState().photos.some(catalogued)) continue;
      try {
        const built = await importPhoto(await dir.getFileHandle(name), dir);
        if (!built) throw new Error("no decoder could read it");
        if (pass.aborted) break;
        await useCatalogStore.getState().addPhotos([{ ...built, relPath, folder }]);
        added = true;
      } catch (e) {
        console.warn(`[export] "${relPath}" was written but couldn't be added to the catalogue; the project's next scan adds it:`, e);
      }
    }
    return added;
  }

  private missedEffects(): Pick<
    ExportResult,
    "withoutStages" | "withoutEffects" | "withoutEffectsAtSize" | "withoutEffectsTooMany"
  > {
    const names = [...this.withoutEffects];
    const forRoom = names.filter((name) => !this.failedToBuild.has(name));
    const tooMany = forRoom.filter((name) => this.crowdedOut.has(name));
    const atSize = forRoom.filter((name) => !this.crowdedOut.has(name));
    return {
      withoutStages: this.withoutStages,
      withoutEffects: names,
      ...(atSize.length > 0 ? { withoutEffectsAtSize: atSize } : {}),
      ...(tooMany.length > 0 ? { withoutEffectsTooMany: tooMany } : {}),
    };
  }

  /** Hands over the job's ZIP, if it holds anything, and says how the job went. */
  finish(): ExportResult {
    if (this.zip && this.exported > 0) downloadBlob(this.zip.blob(), ARCHIVE_NAME);
    return {
      exported: this.exported,
      failed: this.failed,
      degradedTo8Bit: this.degradedTo8Bit,
      reducedPrecision: this.reducedPrecision,
      zipFellBack: this.zipFellBack,
      ...(this.cancelled ? { cancelled: true as const } : {}),
      ...(this.stopped ? { stopped: this.stopped } : {}),
      ...(this.failures.length > 0 ? { failures: this.failures } : {}),
      ...(this.withoutStages > 0 ? this.missedEffects() : {}),
      ...(this.masksLeftOut.length > 0 ? { masksLeftOut: this.masksLeftOut } : {}),
      ...(this.standIns.length > 0 ? { standIns: this.standIns } : {}),
    };
  }
}

/** exportJobs over the photos whose originals are there. A photo marked missing is
 *  skipped, decoding nothing (a stored preview or cached decode would stand in for
 *  an original the user can't see is gone), and named in each job's result. */
async function exportPresent(
  photos: CatalogPhoto[],
  jobs: ExportJob[],
  onProgress: ((p: ExportProgress) => void) | undefined,
  options: (ExportPhotosOptions & StartedBy) | undefined,
): Promise<ExportResult[]> {
  const present = photos.filter((photo) => !photo.missing);
  const missing = photos.flatMap((photo) => (photo.missing ? [photo.filename] : []));
  const results =
    present.length > 0
      ? await exportJobs(present, jobs, onProgress, options)
      : jobs.map((): ExportResult => ({ exported: 0, failed: [], degradedTo8Bit: 0, reducedPrecision: 0 }));
  return missing.length > 0 ? results.map((result) => ({ ...result, missing })) : results;
}

// Render each photo through the develop pipeline once per job, then deliver the
// results. A single WebGL context is reused across the batch so we don't exhaust
// the browser's context limit, and each photo is decoded once for all the jobs;
// rendering is sequential, photo by photo, job by job.
async function exportJobs(
  photos: CatalogPhoto[],
  jobs: ExportJob[],
  onProgress: ((p: ExportProgress) => void) | undefined,
  options: (ExportPhotosOptions & StartedBy) | undefined,
): Promise<ExportResult[]> {
  if (jobs.length === 0) return [];
  const signal = options?.signal;
  const startedBy = options?.startedBy;
  const failAll = (reason: string): ExportResult[] =>
    jobs.map(() => ({
      exported: 0,
      failed: photos.map((p) => p.filename),
      failures: photos.map((p) => ({ filename: p.filename, reason })),
      degradedTo8Bit: 0,
      reducedPrecision: 0,
    }));
  const pass = projectPassSignal();
  const starting = extensionsStarting(startedBy);
  if (starting && !(await starting)) return failAll(t("export.starting"));
  const ahead = new DecodeAhead(photos, decodeNeedsOf(jobs), signal, startedBy);
  const underWay = noteExport();
  const begin = (i: number) => underWay.at({ filename: photos[i].filename, at: i + 1, total: photos.length });
  begin(0);
  const made = await makeBatchRenderer(jobs[0].settings, photos[0], ahead);
  if ("unavailable" in made) {
    underWay.end({ failed: true });
    ahead.release();
    return failAll(made.unavailable);
  }
  const { renderer, canvas } = made;
  const runs = jobs.map((job) => new JobRun(job, photos.length));
  const live = () => runs.filter((run) => !run.stopped);
  const cancel = () => {
    for (const run of live()) run.cancelled = true;
  };
  const total = photos.length * jobs.length;
  let done = 0;
  // A stop lets go of the decodes under way, the one of the photo in flight too.
  const stopDecodes = () => ahead.release();
  signal?.addEventListener("abort", stopDecodes, { once: true });
  // The draw in flight when the signal fired: the batch's renderer is let go of
  // once it stops, at its next step.
  let unfinished: Promise<void> | null = null;

  try {
    for (const run of runs) await run.readFolder();
    photos: for (let i = 0; i < photos.length; i++) {
      if (live().length === 0) break;
      if (signal?.aborted) {
        cancel();
        break;
      }
      const photo = photos[i];
      begin(i);
      let prepared: PreparedPhoto | null = null;
      let unprepared: string | undefined;
      const taking = ahead.take(i);
      try {
        const taken = await unlessStopped(taking, signal);
        if (taken === STOPPED) {
          void taking.then(({ image }) => discardImage(image), () => undefined);
          cancel();
          break;
        }
        prepared = taken;
      } catch (e) {
        unprepared = errorReason(e);
      }
      // Released after its last draw, before that file is written.
      let image = prepared?.image ?? null;
      let lastDraw = -1;
      runs.forEach((run, k) => {
        if (!run.stopped) lastDraw = k;
      });
      try {
        for (const [k, run] of runs.entries()) {
          if (run.stopped) continue;
          if (signal?.aborted) {
            cancel();
            break photos;
          }
          let blob: Blob | null = null;
          let renderReason = unprepared;
          let missed: MissedEffects = { drawnWithout: [], forRoom: [], forSize: [], masks: [] };
          if (prepared) {
            const drawing = renderOne(renderer, canvas, photo, prepared, run.settings, run.procSettings, {
              last: k === lastDraw,
              signal,
              startedBy,
            });
            try {
              const r = await unlessStopped(drawing, signal);
              if (r === STOPPED) {
                // The draw still holds the image: it is let go of once the draw stops.
                const held = image;
                image = null;
                unfinished = drawing.then(
                  () => discardImage(held),
                  () => discardImage(held),
                );
                cancel();
                break photos;
              }
              missed = {
                drawnWithout: renderer.stagesDrawnWithout,
                forRoom: renderer.overflowedStages,
                forSize: renderer.overflowedForSize,
                masks: r.masksLeftOut ?? [],
                standIn: r.standIn,
              };
              blob = r.blob;
              if (r.degradedTo8Bit) run.degradedTo8Bit++;
              if (r.reducedPrecision) run.reducedPrecision++;
              if (r.unprofiled && !run.warnedUnprofiled) {
                run.warnedUnprofiled = true;
                warnUnprofiled(photo, run.settings.colorSpace ?? "srgb");
              }
              renderReason = r.failure;
            } catch (e) {
              if (signal?.aborted) {
                cancel();
                break photos;
              }
              blob = null;
              renderReason = errorReason(e);
              // The export's own canvas never gets its context back: every job's
              // later frames would come out blank.
              if (renderer.contextLost) {
                for (const other of live()) other.stopped = t("export.reason.graphicsReset");
                blameLostContext();
              }
            } finally {
              if (k === lastDraw) {
                discardImage(image);
                image = null;
              }
            }
          }
          if (blob && !(await run.deliver(photo, blob, missed, signal))) {
            cancel();
            break photos;
          }
          if (!blob) run.fail(photo, renderReason ?? t("export.reason.render"));
          onProgress?.({ done: ++done, total, filename: photo.filename, job: k });
        }
      } finally {
        discardImage(image);
      }
    }
  } finally {
    underWay.end({ failed: runs.some((run) => run.anyFailed) });
    signal?.removeEventListener("abort", stopDecodes);
    const finish = () => {
      ahead.release();
      releaseBatch(made);
    };
    if (unfinished) void unfinished.then(finish);
    else finish();
  }

  // Files written into the open project (a session's Output) join its catalogue
  // now, not at its next scan.
  if (pass && !pass.aborted) {
    let added = false;
    for (const run of runs) if (await run.catalogueWritten(pass)) added = true;
    if (added && !pass.aborted) {
      await useProjectStore
        .getState()
        .refreshTree()
        .catch((e: unknown) => console.warn("[export] the folder list couldn't be refreshed:", e));
    }
  }
  return runs.map((run) => run.finish());
}

/** Export photos through the develop pipeline: render, run the export
 *  processors, name and deliver the files. With one `settings`, as the Export
 *  panel does; with a list of jobs, each photo is decoded once and drawn once
 *  per job, into each job's own folder, with one result per job in order.
 *  Progress then counts every file of every job and names the job. */
export function exportPhotos(
  photos: CatalogPhoto[],
  settings: ExportSettings,
  onProgress?: (p: ExportProgress) => void,
  destDir?: FileSystemDirectoryHandle,
  options?: ExportPhotosOptions & StartedBy,
): Promise<ExportResult>;
export function exportPhotos(
  photos: CatalogPhoto[],
  jobs: ExportJob[],
  onProgress?: (p: ExportProgress) => void,
  options?: ExportPhotosOptions & StartedBy,
): Promise<ExportResult[]>;
export async function exportPhotos(
  photos: CatalogPhoto[],
  settingsOrJobs: ExportSettings | ExportJob[],
  onProgress?: (p: ExportProgress) => void,
  destDirOrOptions?: FileSystemDirectoryHandle | (ExportPhotosOptions & StartedBy),
  options?: ExportPhotosOptions & StartedBy,
): Promise<ExportResult | ExportResult[]> {
  if (Array.isArray(settingsOrJobs)) {
    // The overload above: the jobs form takes its options fourth.
    const jobOptions = destDirOrOptions as (ExportPhotosOptions & StartedBy) | undefined;
    return exportPresent(photos, settingsOrJobs, onProgress, jobOptions);
  }
  const destDir = destDirOrOptions as FileSystemDirectoryHandle | undefined;
  const single = onProgress && (({ done, total, filename }: ExportProgress) => onProgress({ done, total, filename }));
  const [result] = await exportPresent(photos, [{ settings: settingsOrJobs, destDir }], single, options);
  return result;
}
