// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The shapes of api.catalog, api.project and api.presets that aren't catalogue
// records themselves.

import type { MouseEvent, ReactNode } from "react";
import type { DevelopParams } from "@/catalog/types";

export type RenamePhotoResult =
  | { ok: true; filename: string }
  | { ok: false; reason: string };

/** The Library's photo right-click menu, for a surface that lists photos. */
export interface PhotoActions {
  /** Right-click handler for a photo cell. Right-clicking a photo that's part
   *  of the current selection targets the whole selection; right-clicking an
   *  unselected one targets just it, and selects it first outside Develop
   *  (in Develop, from Safelight 3.2.9, the open photo stays). */
  onContextMenu: (id: string, e: MouseEvent) => void;
  /** The menu and its dialogues. Render them inside the surface. */
  overlays: ReactNode;
}

export interface CullingShortcutOptions {
  /** Handle the thumbnail-size actions (- / =), which step the Library grid's
   *  cell size. Surfaces whose cells are sized by their container (a filmstrip
   *  follows its rail) pass false and leave the keys alone. Default true. */
  sizeSteps?: boolean;
  /** Handle ↑/↓, which step a grid row at the Library grid's column count.
   *  A surface with no rows (Develop's canvas) passes false and leaves the keys
   *  alone. Default true. Needs 3.2.8: older versions always step rows. */
  rowSteps?: boolean;
}

/** One line of a preset's summary. */
export interface PresetDiff {
  label: string;
  value: string;
}

/** One selectable adjustment in the Save Preset dialogue. `keys` are the
 *  DevelopParams keys copied when the field is checked; `changed` marks fields
 *  that differ from the defaults (pre-checked by default). */
export interface PresetField {
  id: string;
  label: string;
  keys: (keyof DevelopParams)[];
  changed: boolean;
  /** Short current value, shown beside scalar fields. */
  value?: string;
  /** Qualified paramBag keys copied when checked (extension-stage fields and
   *  the Display transform field; core fields copy `keys` instead). */
  bagKeys?: string[];
  /** The Display transform field's defaults for `bagKeys`, copied in place of
   *  a key the bag holds no value for. */
  bagDefaults?: Record<string, unknown>;
  /** "global" (default) is offered and pre-checked when changed; "per-image" is
   *  hidden under "Show all" and never pre-selected — spatial edits (crop,
   *  retouch, warp …) that don't transfer meaningfully to another photo. */
  scope?: "global" | "per-image";
  /** Set on extension-contributed stage fields (drives the "per-image" tag). */
  extension?: boolean;
}

export interface ImportedPreset {
  name: string;
  group?: string;
  params: Partial<DevelopParams>;
  paramBag?: Record<string, unknown>;
}

export type PresetImportOutcome =
  | { status: "imported"; preset: ImportedPreset }
  /** No installed importer claims this file type. */
  | { status: "no-importer"; extension: string }
  /** An importer claimed the file but found no develop settings in it. */
  | { status: "no-settings" }
  /** An importer claimed the file but threw or ran out of time reading it. */
  | { status: "failed"; reason: string }
  /** A .json file that isn't a Safelight preset this build can read. */
  | { status: "unreadable" };

/** A folder an extension keeps across launches (`api.project.pickKeptDirectory`),
 *  opened again by its token: the folder, or why it can't be written into now.
 *  "gone": no folder at that path, or its drive or share isn't connected.
 *  "unwritable": the folder is there but may not be written into; on Windows
 *  only a folder that can't even be looked at shows here, and one whose
 *  permissions refuse writes is reported by its first write instead. "unknown": the token
 *  names no folder kept for this extension (forgotten, the extension
 *  uninstalled since, or, in the browser build, picked before the page was
 *  loaded). */
export type KeptDirectory =
  | { folder: FileSystemDirectoryHandle }
  | { problem: "gone" | "unwritable" | "unknown" };

/** What core asks of an image decoder (api.library.registerDecoder). */
export interface ImageDecodeRequest {
  /** The file's name, its extension included. */
  name: string;
  /** The long edge the caller needs, such as a grid thumbnail's. A hint: a
   *  decoder may answer at any size from this up to the full size. */
  targetEdge?: number;
  /** For a RAW format: core keeps this decode as the photo's source at native
   *  resolution, so an answer smaller than the frame is refused. */
  fullSize: boolean;
  /** For a RAW format, the white balance the photo is known to have been shot
   *  at (green at 1). Balance by these when given, and by the camera's own
   *  otherwise. */
  asShotMultipliers?: readonly [number, number, number];
  /** Work for a background pass (thumbnails, the cache) rather than a photo the
   *  person is waiting on. Interactive requests run first. */
  background: boolean;
  /** The photo's EXIF orientation tag (1 to 8), when known. Core turns an image
   *  that answers `oriented: false` by it. Needs Safelight 3.4.0. */
  orientation?: number;
  /** Answer a TIFF's or NetPBM file's samples at 8 bits whatever it holds, without
   *  its `icc`: the photo was edited when Safelight read it so. Needs Safelight
   *  3.4.0. */
  eightBit?: boolean;
  /** An earlier version of your decoder to read the file as, one of your
   *  `readsAs`: the photo was edited on its output. Without it, read the file as
   *  your decoder does now. Needs Safelight 3.4.0. */
  readAs?: string;
  /** The file's bytes, yours to change or hand to a Worker: cheaper than
   *  `file.arrayBuffer()`, as Safelight may hold them already. Each call gives a
   *  buffer of its own. Needs Safelight 3.4.0. */
  read(): Promise<ArrayBuffer>;
  /** Let this decode run up to `ms` in all, counted from its start, when the
   *  file turns out to need longer than its size says: at most 10 minutes, and
   *  never less than it had. Needs Safelight 3.4.0. */
  extendTime(ms: number): void;
  /** Aborted when core no longer needs the answer or the decode ran out of
   *  time. Stop work when it fires. */
  signal: AbortSignal;
}

/** How integer samples become linear light: dcraw's gamma pair, a `power` curve
 *  with a straight toe of slope `toeSlope` (0.45 and 4.5 are Rec. 709's). Needs
 *  Safelight 3.4.0. */
export interface SampleCurve {
  power: number;
  toeSlope: number;
}

/** What any decoder's image may say of the file. Needs Safelight 3.4.0. */
export interface DecodedFileNotes {
  /** Part of the file is missing or damaged, so part of the image is blank or
   *  wrong: the photo is shown, no copy of it is kept, and an export names it. */
  incomplete?: boolean;
}

/** A decoder's image: RGBA rows from the top, `width` × `height`, four values
 *  per pixel with the fourth ignored (`samples` says how many it has). `oriented` says the pixels already stand
 *  as the photo's EXIF orientation shows it; with false, core turns them. A
 *  HEIF image must be upright (its own rotation applied). The array must be
 *  whole (not a view into a larger buffer, or core copies it) and becomes
 *  core's: don't touch it after answering. */
export type DecodedImageResult = DecodedFileNotes &
  (
  | {
      /** 8-bit sRGB, for a non-RAW format only. */
      kind: "rgba8";
      width: number;
      height: number;
      data: Uint8ClampedArray;
      oriented: boolean;
      /** The image's full size when this decode is reduced (to `targetEdge`). */
      sourceWidth?: number;
      sourceHeight?: number;
    }
  | {
      /** Linear light, Rec. 709 primaries at D65, nothing clipped: colour
       *  outside Rec. 709 as negative channels, highlights above 1 kept. For a
       *  non-RAW format the values are display-referred (1 is the file's
       *  white). For a RAW format this is the only kind accepted: the camera's
       *  black subtracted and its matrix applied, balanced at the as-shot
       *  multipliers, scaled so the least amplified channel saturates at 1,
       *  with no tone curve, gamma, auto-brightening or baseline exposure. */
      kind: "linear";
      width: number;
      height: number;
      data: Float32Array;
      oriented: boolean;
      /** RAW: the multipliers the image was balanced at, green at 1. */
      asShotMultipliers?: [number, number, number];
      /** RAW: the as-shot white balance in kelvin. */
      colorTemperature?: number;
      /** RAW: EV the sensor sat below the tagged ISO (Fujifilm DR modes),
       *  already made up for in `data`. */
      rawExposureBias?: number;
      /** The image's full size when this decode is reduced (to `targetEdge`). */
      sourceWidth?: number;
      sourceHeight?: number;
      /** RAW: a reduced decode is the most this decoder can make of the file (a
       *  larger one needs more memory than it can have), so it is taken where the
       *  full size was asked for. Needs Safelight 3.4.0. */
      sizeLimited?: boolean;
    }
  | {
      /** Integer samples for a RAW format, which core makes linear in a Worker
       *  of its own: a quarter of the memory of floats, and no loop over the
       *  pixels in the window. Each sample goes through `curve`, then `matrix`,
       *  then `gain`, and must then be what `linear` asks of a RAW. Needs
       *  Safelight 3.4.0. */
      kind: "samples";
      width: number;
      height: number;
      /** Rows from the top, `channels` samples to a pixel: 1 for grey, 3, or 4
       *  with the fourth ignored. */
      data: Uint8Array | Uint16Array;
      channels: 1 | 3 | 4;
      /** Without it, the samples are linear already. */
      curve?: SampleCurve;
      /** Row by row, from the samples' colour to linear Rec. 709 at D65. Without
       *  it they are that already. */
      matrix?: readonly number[];
      /** Multiplies the result. Default 1. */
      gain?: number;
      oriented: boolean;
      /** With `oriented` true: clockwise degrees (90, 180 or 270) core must turn
       *  the image by for it to stand so. */
      turn?: number;
      /** Refuse the image when it is blown out in one colour, the mark of a
       *  camera whose colour the decoder doesn't know. */
      checkColour?: boolean;
      /** Its size had to be guessed: core shows it but keeps no copy. */
      uncertain?: boolean;
      asShotMultipliers?: [number, number, number];
      colorTemperature?: number;
      rawExposureBias?: number;
      sourceWidth?: number;
      sourceHeight?: number;
      sizeLimited?: boolean;
    }
  | {
      /** A non-RAW file's samples as it holds them, for core to read through the
       *  file's own colour (or an input profile), off the window's thread. For
       *  HEIF, TIFF and NetPBM. Needs Safelight 3.4.0. */
      kind: "codes";
      width: number;
      height: number;
      /** Rows from the top, `channels` samples to a pixel: the colour first (one
       *  for grey, three, or a CMYK's four inks), then any others. Floating-point
       *  samples in a Float32Array, 1 as white. A Uint8ClampedArray of RGBA is
       *  shown as it is when it needs no `icc`. */
      data: Uint8Array | Uint8ClampedArray | Uint16Array | Float32Array;
      channels: number;
      /** How many bits of a sample are its code, 1 to 16 (10 puts white at 1023),
       *  or 32 for floating point. */
      bitDepth: number;
      /** What the samples are: "rgb" (the default, grey included), "cmyk", or
       *  CIELAB with a and b as signed numbers ("lab") or offset as ICC profiles
       *  have them ("icc-lab"). */
      colourModel?: "rgb" | "cmyk" | "lab" | "icc-lab";
      /** The ICC profile the file carries for these samples. A HEIF needs none:
       *  core reads its colour from the file. */
      icc?: Uint8Array;
      /** Which of a pixel's samples is its alpha, if it isn't multiplied into the
       *  colour: a pixel at 0 is then black. */
      alpha?: number;
      /** A HEIF image must be upright, its own rotation applied. */
      oriented: boolean;
      sourceWidth?: number;
      sourceHeight?: number;
    });

/** What ImageDecoderContribution.readInfo tells of a RAW. Needs Safelight 3.4.0. */
export interface RawImageInfo {
  /** The size of the full decode, standing upright by the file's own orientation. */
  width?: number;
  height?: number;
  /** The camera's white balance multipliers, green at 1. */
  asShotMultipliers?: [number, number, number];
  /** The as-shot white balance in kelvin; worked out from the multipliers without it. */
  colorTemperature?: number;
  /** As in a decode's answer. */
  rawExposureBias?: number;
}

/** The still picture of a file that isn't a photo (FileTypeContribution). */
export interface FileStill {
  /** The picture at its full size, as a PNG, JPEG, WebP or AVIF in sRGB, the
   *  right way up; null for a file you can't make one of, which is then in the
   *  Library without a picture. */
  image: Blob | null;
  /** The file's own type, such as "video/mp4", kept as the photo's `mimeType`. */
  mimeType: string;
  /** When it was made (ms since the epoch), for the photo's date. Default the
   *  file's modification time. */
  taken?: number;
  /** What else the Library shows of a photo, such as its camera. */
  exif?: Partial<import("@/catalog/types").ExifData>;
}

/** A kind of file that isn't a photo and stands in the Library as one, such as
 *  a video clip (see api.library.registerFileType). */
export interface FileTypeContribution {
  /** Globally unique, e.g. "my-ext.clip". */
  id: string;
  /** What such a file is called, such as "Video". */
  label: string;
  /** The file extensions it covers, such as [".mp4", ".mov"]. One Safelight
   *  opens itself, or another extension's type covers, is left out with a
   *  warning. */
  extensions: readonly string[];
  /** The still of the file behind `handle`, asked for when it is imported,
   *  opened in Develop, exported or previewed again, several files at a time.
   *  Read the file with `api.files.readRange`: it can be far larger than
   *  memory. Give the same picture each time, as the person's edit is made on
   *  it. Null for a file that isn't of your kind after all, which is then in the
   *  Library without a picture, as with a null `image`. */
  still(handle: FileSystemFileHandle, request: { signal: AbortSignal }): Promise<FileStill | null>;
}

/** A decoder an extension offers for formats Safelight already reads (see
 *  api.library.registerDecoder). */
export interface ImageDecoderContribution {
  /** Unique among your decoders. */
  id: string;
  /** Shown in Preferences ▸ File formats. */
  label: string;
  /** Change it when your decoder's output changes: decodes core keeps (the
   *  RAW cache) are filed under it, so a new version decodes afresh. Default
   *  "1". */
  version?: string;
  /** The earlier versions this one can still read files as, such as
   *  ["0.22.1+4"]: a photo edited on one of them is asked for as it
   *  (ImageDecodeRequest.readAs) and looks the same, until its person chooses
   *  Update processing. For Safelight's own decoders, whose version a photo keeps
   *  (CatalogPhoto.decodedAs). Needs Safelight 3.4.0. */
  readsAs?: readonly string[];
  /** The file extensions it reads, such as [".heic", ".heif"] or [".cr3"]:
   *  only extensions Safelight already imports. */
  extensions: readonly string[];
  /** The image in `file`, or null when this decoder can't read it (the next
   *  decoder in the person's order is tried, and the file is remembered as one
   *  this version can't read). For a failure that may pass (a Worker that
   *  didn't start, a download that failed), throw an error with `transient:
   *  true` (TransientDecodeError): the next decoder is tried and nothing is
   *  remembered. Running out of memory (a RangeError) counts as transient too.
   *  Any other throw counts as null, with its message as the reason. See
   *  DecodeError for what else an error can say (3.4.0). */
  decode(file: Blob, request: ImageDecodeRequest): Promise<DecodedImageResult | null>;
  /** Optional, and cheap: whether this decoder reads `file`, for a decoder
   *  that reads only some of a format's files (pixel-shift DNGs among plain
   *  ones, say). Read a header, not the image. Core asks it before queueing a
   *  decode, outside the one-at-a-time queue, and remembers the answer for
   *  the file (its name and size) and this `version`; for a RAW photo, also
   *  across launches. A file it declines is passed to the next decoder as if
   *  this one weren't in the person's order: it never waits behind your
   *  decodes, and its kept decodes and failure marks stay exactly as without
   *  your decoder. Base the answer on the file's content alone. A throw, an
   *  answer later than 5 s (`signal` is then aborted) or one that isn't a
   *  boolean counts as true and isn't remembered. Without it, every file of
   *  your formats is yours to decode. Needs Safelight 3.2.7. */
  accepts?(file: Blob, request: ImageAcceptRequest): boolean | Promise<boolean>;
  /** Optional, for RAW formats: what the file's headers tell, without decoding
   *  it. Core asks the first decoder in the person's order that has it as it
   *  imports a photo. Null when it can't tell. Waits its turn with your decodes.
   *  Needs Safelight 3.4.0. */
  readInfo?(file: Blob, request: ImageDecodeRequest): Promise<RawImageInfo | null>;
  /** How many decodes may run at once, 1 to 8. Default 1. With more than one,
   *  background work always leaves one free for the photo the person opens. Needs
   *  Safelight 3.4.0. */
  concurrency?: number;
  /** A decode can't be stopped once it runs: core keeps its place taken until it
   *  ends, and hands its answer to whoever asks for the same photo meanwhile.
   *  `signal` still fires when it runs out of time. Needs Safelight 3.4.0. */
  runsToEnd?: boolean;
  /** Get ready to decode (start Workers, compile wasm): called when Safelight is
   *  idle after a project opens. Needs Safelight 3.4.0. */
  warm?(): void | Promise<void>;
}

/** What core passes ImageDecoderContribution.accepts. */
export interface ImageAcceptRequest {
  /** The file's name, its extension included. */
  name: string;
  /** Aborted when the check has run past its 5 s. */
  signal: AbortSignal;
}

/** An error a decoder throws for a failure that may pass: core tries the next
 *  decoder now and the file again later, never remembering it as one the
 *  decoder can't read. Any error with `transient: true` counts the same, so an
 *  extension can make its own: `Object.assign(new Error(message), { transient:
 *  true })`. Needs Safelight 3.2.7. */
export interface TransientDecodeError extends Error {
  transient: true;
}

/** What an error a decoder throws can say besides its message. Set only what is
 *  true. Needs Safelight 3.4.0; before it, only `transient` is read. */
export interface DecodeError extends Error {
  /** It may pass (TransientDecodeError). */
  transient?: boolean;
  /** The computer had no memory left for it; counts as transient. An export then
   *  fails the photo rather than use a lesser copy. */
  outOfMemory?: boolean;
  /** The decoder gave no answer in the time it allows; counts as transient, and
   *  background work leaves the file alone for the session. */
  timedOut?: boolean;
  /** The image is larger than this decoder can ever decode. */
  tooLarge?: boolean;
}

/** A decoder as Preferences lists it: core's or an extension's. */
export interface ImageDecoderInfo {
  /** Core's: "browser", "tiff", "netpbm", "heif", "libraw"; an extension's:
   *  "<extension id>/<id>". */
  id: string;
  label: string;
  /** "core", or the id of the extension that registered it. */
  owner: string;
  /** Ids of the formats it reads (see Preferences ▸ File formats). */
  formats: readonly string[];
}
