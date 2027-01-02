// Safelight extension API types, generated from Safelight's
// src/extensions/api/*.ts by scripts/build-extension-types.mjs. Don't edit
// this file: regenerate it, or copy a newer one.
//
// Import its types with `import type`. It declares a few of the host's
// functions for their types only; reach those through `api`.
// Safelight 3.3.0. GPL-3.0-only.

import type { ButtonHTMLAttributes, CSSProperties, ComponentType, DOMAttributes, DragEvent, InputHTMLAttributes, JSX, KeyboardEvent, MemoExoticComponent, MouseEvent, MouseEventHandler, ReactNode, Ref, RefObject, TextareaHTMLAttributes } from "react";
import type { StoreApi, UseBoundStore } from "zustand";

// src/extensions/api/library.ts

export type RenamePhotoResult = {
    ok: true;
    filename: string;
} | {
    ok: false;
    reason: string;
};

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

export type PresetImportOutcome = {
    status: "imported";
    preset: ImportedPreset;
}
/** No installed importer claims this file type. */
 | {
    status: "no-importer";
    extension: string;
}
/** An importer claimed the file but found no develop settings in it. */
 | {
    status: "no-settings";
}
/** An importer claimed the file but threw or ran out of time reading it. */
 | {
    status: "failed";
    reason: string;
}
/** A .json file that isn't a Safelight preset this build can read. */
 | {
    status: "unreadable";
};

/** A folder an extension keeps across launches (`api.project.pickKeptDirectory`),
 *  opened again by its token: the folder, or why it can't be written into now.
 *  "gone": no folder at that path, or its drive or share isn't connected.
 *  "unwritable": the folder is there but may not be written into; on Windows
 *  only a folder that can't even be looked at shows here, and one whose
 *  permissions refuse writes is reported by its first write instead. "unknown": the token
 *  names no folder kept for this extension (forgotten, the extension
 *  uninstalled since, or, in the browser build, picked before the page was
 *  loaded). */
export type KeptDirectory = {
    folder: FileSystemDirectoryHandle;
} | {
    problem: "gone" | "unwritable" | "unknown";
};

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
export type DecodedImageResult = DecodedFileNotes & ({
    /** 8-bit sRGB, for a non-RAW format only. */
    kind: "rgba8";
    width: number;
    height: number;
    data: Uint8ClampedArray;
    oriented: boolean;
    /** The image's full size when this decode is reduced (to `targetEdge`). */
    sourceWidth?: number;
    sourceHeight?: number;
} | {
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
} | {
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
} | {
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
    exif?: Partial<ExifData>;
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
    still(handle: FileSystemFileHandle, request: {
        signal: AbortSignal;
    }): Promise<FileStill | null>;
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

// src/catalog/photo.ts

export interface CatalogPhoto {
    id: string;
    filename: string;
    /** Path relative to the project root, e.g. "2024/trip/IMG_001.NEF". */
    relPath: string;
    /** Containing folder: dirname of relPath ("" = project root). */
    folder: string;
    directoryHandle: FileSystemDirectoryHandle | null;
    fileHandle: FileSystemFileHandle | null;
    thumbnailBlob: Blob | null;
    thumbnailUrl: string | null;
    width: number;
    height: number;
    fileSize: number;
    mimeType: string;
    rating: number;
    colorLabel: ColorLabel;
    flag: FlagStatus;
    rotation: number;
    keywords: string[];
    dateCreated: number;
    dateImported: number;
    exif: ExifData;
    /** Set when the last decode attempt failed (no thumbnail). Human-readable
     *  reason for the grid's warning tooltip; cleared once a preview is built. */
    decodeError?: string;
    /** Set on a RAW imported from its camera preview alone: libraw has yet to read
     *  its frame size, as-shot white balance and exposure bias from the whole file
     *  (readPendingMetadata, in the background once the import is done). Until
     *  then width/height are the preview's. */
    metadataPending?: true;
    /** Set on a RAW whose file gives no capture time: the version of the EXIF
     *  reader that found none (EXIF_READER), so only a later one reads it again. */
    undatedBy?: number;
    /** The editFingerprint of the edit the stored preview was rendered with.
     *  Undefined when the preview was built from the file, without any edit. The
     *  edit can change without a new preview (Paste Settings, Update processing,
     *  an extension), so Develop draws the preview first only while this matches
     *  the edit it opens with. */
    previewEdit?: string;
    /** The rotation the stored preview was made at; undefined means `rotation`. They
     *  can differ: a turn is stored before its preview, whose write can fail or be cut
     *  short by a quit. A preview made at another rotation is never shown: one is
     *  built from the file instead. */
    previewRotation?: number;
    /** Set on a *virtual copy* — a second catalogue record that shares another
     *  photo's source file but keeps its own id, edits and metadata. Holds the id
     *  of the master record (the one that owns the file on disk). A virtual copy
     *  has no disk file of its own, so the project scan re-attaches the master's
     *  live handles to it on open instead of dropping it (see project-storage).
     *  Copies of copies still point at the root master. Undefined on a master. */
    copyOf?: string;
    /** A virtual copy's user-facing distinguisher (e.g. "copy", "copy 2", or a
     *  name the user typed). `filename` still mirrors the master's real file; the
     *  displayed/exported name folds them together as `base_<copyName>.ext` (see
     *  catalog/copy-name.ts). Undefined on a master. */
    copyName?: string;
    /** The stack this photo belongs to: photos sharing a stackId are one stack (a
     *  burst, a bracket), shown as the cover alone until it is expanded. A stack
     *  with fewer than two members shown is no stack (see catalog/stacks). */
    stackId?: string;
    /** Marks this photo as its stack's cover. Two windows can mark different
     *  members, so the cover is resolved, not read: the lowest id of the marked
     *  members, else the first member in order (stackCoverId). */
    stackCover?: true;
    /** The input profile extension's token for how this non-RAW photo is read
     *  (api.catalog.setInputProfile). Opaque to core, which only keys the
     *  photo's converted source by it. */
    inputProfile?: string;
    /** How a TIFF's or PNG's codes are read (file-reading.ts): 1 at 8 bits a
     *  channel with a TIFF's profile unread, on a photo edited that way; 2 at the
     *  file's bit depth and through its profile. On a RAW, 2 once its record fits how
     *  3.4.0 reads it. Undefined on a photo from before that isn't settled, and on every
     *  other format. Needs Safelight 3.3.1. */
    fileReading?: number;
    /** Which version of Safelight's own decoder the photo's edits were made on
     *  (decoded-as.ts), as "<decoder>@<version>": "libraw@0.22.1+4". The photo is
     *  read as that version, where the one that runs can (ImageDecoderContribution.
     *  readsAs), until Update processing moves it on. Undefined on a photo without
     *  edits, which is read by the version that runs. Needs Safelight 3.4.0. */
    decodedAs?: string;
    /** Names the contents of the photo's file, and moves when the file is read
     *  again (Re-import, api.library.importInPlace, or an open that finds it saved
     *  since) with others in it, or opens at another size (file-revision.ts):
     *  decoded pixels are out of date then. Undefined until the first of these. For
     *  what is costly to make again, keep api.catalog.contentsRevision(photo)
     *  instead. Needs Safelight 3.3.1. */
    fileRevision?: string;
    /** When the photo's file was last written, as of its last read (ms since the
     *  epoch): an open that finds it at another time looks whether it changed.
     *  Undefined on a photo from before 3.3.1, one whose file an open found at
     *  another size and nothing has read yet, and a library source's. */
    fileModified?: number;
    /** A hash of what the file held at that read, when it was read whole
     *  (hashContents), so a file with a new time alone isn't taken for changed. */
    fileHash?: string;
    /** Set on a library source's photo: the key the source names it by, which
     *  follows it through renamed albums and names (see library-sources.ts). */
    sourceKey?: string;
    /** Set on a photo whose original the last open of its folder didn't find: it
     *  was moved, renamed or deleted while the app was closed, or left its library
     *  source. The record keeps its edits and stored preview, without file handles,
     *  and is whole again once an open finds the file at its path. Like the
     *  handles, it belongs to the window and is never stored. Export and
     *  api.export.renderPhotos skip such a photo. Needs Safelight 3.2.10. */
    missing?: true;
}

/** A photo record as catalog.json stores it. The live file handles, the preview
 *  blob and its object URL belong to the window holding the record. */
export type StoredPhoto = Omit<CatalogPhoto, "directoryHandle" | "fileHandle" | "thumbnailBlob" | "thumbnailUrl" | "missing">;

/** The fields of a record a restore from the project's history puts back. A
 *  key present with undefined clears that field. */
export interface RestorableFields {
    rating?: number;
    flag?: FlagStatus;
    colorLabel?: ColorLabel;
    keywords?: string[];
    stackId?: string;
    stackCover?: true;
    copyName?: string;
    inputProfile?: string;
}

export type ColorLabel = "none" | "red" | "yellow" | "green" | "blue" | "purple";

export type FlagStatus = "none" | "pick" | "reject";

export interface ExifData {
    cameraMake?: string;
    cameraModel?: string;
    bodySerial?: string;
    lens?: string;
    lensMake?: string;
    lensSerial?: string;
    focalLength?: number;
    focalLength35mm?: number;
    aperture?: number;
    maxAperture?: number;
    shutterSpeed?: string;
    iso?: number;
    exposureCompensation?: number;
    exposureProgram?: string;
    exposureMode?: string;
    meteringMode?: string;
    whiteBalance?: string;
    flash?: string;
    subjectDistance?: number;
    sceneCaptureType?: string;
    colorSpace?: string;
    artist?: string;
    copyright?: string;
    software?: string;
    imageDescription?: string;
    dateTimeOriginal?: string;
    subSecTimeOriginal?: string;
    orientation?: number;
    colorTemperature?: number;
    /** The camera's as-shot white balance multipliers (red, green, blue), green
     *  at 1: libraw's cam_mul, or 1 / AsShotNeutral for a DNG. The decode bakes
     *  them into the pixels; a white balance tool can measure against them.
     *  Photos imported before 3.2.5 learn them at their next Develop open. */
    asShotMultipliers?: [number, number, number];
    rawExposureBias?: number;
    baselineExposure?: number | null;
    baselineShadows?: number | null;
    cameraMatchVersion?: number;
    cameraMatchDecoders?: string;
    gpsLatitude?: number;
    gpsLongitude?: number;
    gpsAltitude?: number;
}

export interface EditState {
    photoId: string;
    stack: EditSnapshot[];
    currentIndex: number;
}

export interface EditSnapshot {
    timestamp: number;
    label: string;
    params: DevelopParams;
    /** Generic extension-contributed processing-stage params (e.g. denoise),
     *  keyed by qualified key "{stageId}.{key}". Optional so pre-existing stacks
     *  load unchanged; validated on load via normalizeParamBag. */
    paramBag?: Record<string, unknown>;
    /** The extension that made the step, by id: the one whose
     *  `api.stores.useDevelopStore` committed it. None on core's own steps
     *  (Original, Reset, the processing update) and on steps saved before 3.2.8. */
    source?: string;
    /** Set on a local undo, redo or jump of `source`'s own history: the step
     *  shows `source`'s values as they stood after its step at index `to` of
     *  the history, or before its first step when `to` is null. */
    local?: {
        to: number | null;
    };
    /** Set on a step that turned panel `panelId`'s own switch
     *  (PanelContribution.switch) on or off: it reads as its label alone, whatever
     *  else the switch set with it. Needs Safelight 3.2.10. */
    panelSwitch?: {
        panelId: string;
        on: boolean;
    };
    /** What the step did, in one line, as its commit gave it
     *  (CommitOptions.detail): History shows it in place of the values it
     *  works out. Needs Safelight 3.2.10. */
    detail?: string;
}

/** A commit's options. Needs Safelight 3.2.10. */
export interface CommitOptions {
    /** What the step did, as the control that made it shows it, for a step
     *  that sets several values at once or an array: "Near 20% · Far 60%".
     *  History shows it beside the step's label. A blank detail is left out. */
    detail?: string;
}

/** dateEdited: when the photo's edit last changed (catalog/edit-times), the
 *  never-edited counting as oldest. */
export type SortField = 'dateImported' | 'dateCreated' | 'dateEdited' | 'filename' | 'rating';

export type SortDirection = 'asc' | 'desc';

export type ViewMode = 'grid' | 'list';

/** A top-level module id: "library", "develop", or one an extension registered
 *  through api.registerModule. */
export type ModuleId = 'library' | 'develop' | (string & {});

export type AppModule = ModuleId;

// src/extensions/api/contributions.ts

/** Stack a panel renders in by default ("none" = only via the View menu).
 *  Stacks are composite panels (e.g. "Edit") that host many small panels. */
export type PanelSlot = "develop-right" | "develop-left" | "none";

/** Default placement in a module's dock layout (used when the user has no
 *  saved layout for that module yet, and where View-menu/shortcut toggles
 *  reopen the panel). */
export interface PanelDockDefault {
    module: ModuleId;
    /** "left"/"right" are vertical columns beside the main view (sized by
     *  `width`); "bottom" is a full-width horizontal strip under it (sized by
     *  `height`). */
    direction: "left" | "right" | "bottom";
    /** Stacking order within the direction (lower = closer to main). */
    order?: number;
    /** Side-rail column width. */
    width?: number;
    /** Bottom-rail strip height. */
    height?: number;
}

/** Where `dock.togglePanel` opens a panel that has no `defaultDock` in the
 *  current module: the side's first rail, else a new rail of this width (side)
 *  or height (bottom). Needs Safelight 3.2.5. */
export interface DockPanelPlacement {
    direction: "left" | "right" | "bottom";
    width?: number;
    height?: number;
}

export interface PanelContribution {
    /** Globally unique, e.g. "core.histogram" or "my-ext.fancy-curves". */
    id: string;
    title: string;
    /** Rendered inside a dock panel. */
    component: ComponentType;
    /** @deprecated Ignored: panels live in the dock. Kept so older extensions still type-check. */
    slot?: PanelSlot;
    /** Sort position (lower = higher up). Default 100. */
    order?: number;
    defaultDock?: PanelDockDefault;
    /** The modules this panel may be docked in, e.g. ["develop"] for a tool that
     *  edits the open photo. The View menu offers it only while one of them is
     *  showing, togglePanel opens it nowhere else, and a layout that names it in
     *  another module leaves it out. Omit it to allow every module. Needs
     *  Safelight 3.2.8; older builds ignore it. */
    modules?: readonly ModuleId[];
    /** A web page (http or https) that explains this panel. F1 over the panel
     *  opens it; without one, F1 opens the README of the repository the
     *  extension was installed from. Needs Safelight 3.2.10; older builds
     *  ignore it. */
    help?: string;
    /** Old panel ids this panel takes the place of in saved layouts, e.g. a panel
     *  that moved here from another extension. Wherever a layout names one of
     *  them, and no registered panel uses that id any more, the dock shows this
     *  panel in its spot. */
    replaces?: readonly string[];
    /** Stretch to the remaining rail height instead of rendering at natural
     *  height; the panel body must size to 100% and manage its own scrolling.
     *  Every expanded fill panel in a side rail stretches, sharing the height
     *  with the others (the rail stops scrolling while one is expanded);
     *  bottom-rail panels always fill. */
    fill?: boolean;
    /** Opt in to bottom rails — the full-width horizontal strip under the main
     *  view. Panels are vertical columns unless they say otherwise, so the dock
     *  offers a bottom drop target only for panels that lay out horizontally;
     *  everything else can only be docked left, right or floated. Implied by a
     *  `defaultDock.direction` of "bottom". */
    allowBottomDock?: boolean;
    /** Reset this panel's values to their defaults. When set, right-clicking the
     *  panel's dock header offers "Reset to defaults". Should be a single
     *  undoable action. */
    onReset?: () => void;
    /** The develop params this panel's effect is made of. While the panel's
     *  preview-off eye is held, Develop draws the photo with them at their
     *  defaults; the stored edit is untouched. List every key whose change the
     *  user would expect the eye to hide, including another tool's that is
     *  meaningless without yours (Transform lists the crop, which is authored in
     *  the transformed frame). The extension's stage params stay as they are;
     *  a panel without `owns` or `ownsBag` previews off by dropping them all,
     *  and draws with the built-in display transform while the photo uses one
     *  its extension registers (Needs Safelight 3.2.9).
     *  Keys that aren't develop params are dropped at registration, with a
     *  warning. Older builds ignore it. */
    owns?: readonly (keyof DevelopParams)[];
    /** The param-bag keys this panel's effect lives in: an exact qualified key
     *  ("my-ext.f.abc"), or a prefix ending in "." ("my-ext.f.abc.") for every
     *  key under it. While the panel's preview-off eye is held, Develop draws
     *  without those keys, in the photo's bag and in your view values alike, and
     *  leaves your extension's other stage params as they are; with `owns` too,
     *  both are previewed off. For an extension whose stages serve several
     *  panels. An empty list says the panel has no effect of its own (a store or
     *  a list beside your stages): it gets no eye, and holding nothing off. Entries
     *  that aren't strings are dropped at registration, with a warning. Needs
     *  Safelight 3.2.6. */
    ownsBag?: readonly string[];
    /** A control rendered in the dock header to the left of the title (e.g. the
     *  per-panel bypass eye). Must handle its own clicks; the header swallows
     *  pointerdowns on buttons so it won't start a drag. */
    headerAccessory?: ComponentType;
    /** When present, this panel can be instantiated per mask: it appears in the
     *  Masking panel's "+ Adjust" menu and each mask that adds it renders its own
     *  instance of `mask.component`. */
    mask?: MaskPanelContribution;
    /** The effect's one on/off switch. Core draws it in the panel's dock header
     *  and in the header of the panel's card in a mask (scoped to that mask),
     *  writes `param` as one undo step named "<title> on" or "<title> off",
     *  and while it is off tucks the panel's body away or greys it out, as
     *  Preferences ▸ Interface ▸ Switched-off effects says; the header stays.
     *  Leave your own Enabled toggle out of the panel. Header accessories are
     *  told the panel has it (PanelHeaderContext.hasSwitch). Entries that aren't
     *  the right kind are dropped at registration, with a warning. Needs
     *  Safelight 3.2.10; older builds ignore it. */
    switch?: PanelSwitchContribution;
}

/** PanelContribution.switch: the param that turns a panel's effect on. */
export interface PanelSwitchContribution {
    /** The qualified param ("<stageId>.<key>") that turns the effect on: a
     *  boolean, or a number read as on from 0.5 up and written as 1 or 0. A
     *  scope that stores none reads the param's registered default. */
    param: string;
    /** The key the switch flips inside a mask, where the mask's copy of the
     *  effect is turned on by another param than the photo's. Defaults to
     *  `param`. Needs Safelight 3.2.10. */
    maskParam?: string;
    /** The other values that go with the switch, written in the same step,
     *  e.g. values worked out from the edit that only exist while it is on.
     *  `params` is the scope's stored values (the photo's bag, or the mask's)
     *  with the switch already flipped; an undefined value clears its key. */
    patch?: (on: boolean, params: Readonly<Record<string, unknown>>) => Record<string, unknown>;
    /** React hook, called as the switch draws (it may use other hooks): a
     *  reason the effect can't apply here, e.g. "Works on RAW photos only",
     *  holds the switch off with the reason as its tooltip and treats the
     *  effect as off; undefined leaves it free. */
    useDisabled?: () => string | undefined;
    /** What the panel shows in place of its body while the switch is off,
     *  whatever Switched-off effects says: controls that stay usable then,
     *  such as one that turns the effect on by setting it up. It draws in the
     *  same scope as the body (a mask's on its card). Needs Safelight 3.2.10. */
    offBody?: ComponentType;
    /** Called after each flip of the switch, once its step is in History,
     *  with the scope it flipped in (the photo's, or the mask's on its card;
     *  `maskId` says which), whose commits are made in your extension's name:
     *  for what a flip should also do outside the edit, such as putting an
     *  on-image line up. Needs Safelight 3.2.10. */
    onFlip?: (on: boolean, scope: ParamScope) => void;
}

/** Per-mask instance of a panel: a compact variant rendered inside the Masking
 *  panel's Adjust tab. The component reads and writes the mask it belongs to
 *  through the mask scope (useMaskScope in core panels, api.develop.useMaskScope
 *  or api.develop.useParamScope for extensions) — never the global develop
 *  params. Core adjustments (scope.adj / hsl / toneCurve) go to the GPU's
 *  local-adjustment path; extension params (scope.setParams) to the mask's bag,
 *  where each maskable stage they belong to runs once more inside the mask
 *  (ProcessingStageContribution.mask). A stage that isn't maskable keeps its
 *  values there unused. */
export interface MaskPanelContribution {
    component: ComponentType;
    /** Sort position among a mask's sub-panels (lower = higher up). Default 100. */
    order?: number;
    /** The mask values this sub-panel edits: MaskAdjustments keys ("exposure"),
     *  the structured blocks ("hsl", "toneCurve"), or qualified extension param
     *  keys ("my-ext.stage.amount"). Seeded with defaults when the sub-panel is
     *  added to a mask, cleared when it's removed, and restored to defaults by
     *  the mask's Reset action. List every key the component writes: a mask runs
     *  a stage's copy while its bag holds any of the stage's keys, so one left
     *  out would keep the copy running after the sub-panel is removed. */
    owns: readonly string[];
}

/** One dock rail in a layout preset. Panels listed top→bottom (side rails)
 *  or left→right (bottom rails). */
export interface LayoutRail {
    side: "left" | "right" | "bottom";
    /** Side rails: column width. */
    width?: number;
    /** Bottom rails: strip height. */
    height?: number;
    /** Panel ids, e.g. "core.histogram". Unknown ids render a placeholder. */
    panels: string[];
}

/** Where a dock panel is currently hosted (see dock.usePanelPlacement). */
export interface PanelPlacement {
    side: "left" | "right" | "bottom" | "float";
}

export interface ModuleLayoutDef {
    rails: LayoutRail[];
    /** Panels that start as floating windows. Without a `height` a window takes
     *  its panel's natural height. */
    floating?: Record<string, {
        x: number;
        y: number;
        width: number;
        height?: number;
    }>;
    /** Panels that start collapsed to their header. */
    collapsed?: string[];
}

/** A named dock arrangement selectable from the Layout menu. Modules omitted
 *  from `modules` fall back to their defaults: a registered module's
 *  `defaultLayout`, else the registry's defaultDock placements, so a layout
 *  with no `modules` at all means "the built-in defaults". */
export interface LayoutContribution {
    id: string;
    name: string;
    /** Shown as a tooltip in the Layout menu. */
    description?: string;
    /** Keyed by module id ("library", "develop", or a registered module). */
    modules?: Partial<Record<string, ModuleLayoutDef>>;
}

/** One of the person's saved layouts (Preferences ▸ Interface ▸ Panel layout),
 *  as api.layouts.saved lists it. */
export interface SavedLayout {
    /** "user.…" */
    id: string;
    name: string;
    /** Keyed by module id. A module left out shows its defaults. */
    modules: Partial<Record<string, ModuleLayoutDef>>;
    /** Whether picking it switches extensions on and off to its ticks. */
    switchesExtensions?: boolean;
    /** Its ticks: on or off by extension id. */
    extensions?: Record<string, boolean>;
    /** The extension versions it keeps. Missing reads as mode "off". Needs
     *  Safelight 3.2.10. */
    lock?: WorkspaceLock;
}

/** How a workspace treats its extensions' versions. "off": nothing is kept.
 *  "record": the versions running are noted on Update, never applied. "lock":
 *  noted on Update and brought back while the workspace is open. */
export type WorkspaceLockMode = "off" | "record" | "lock";

/** One extension version a workspace keeps. */
export interface LockedExtension {
    version: string;
    /** "owner/repo", lower-case, as Safelight recorded it when it installed the
     *  extension. Null when it doesn't know (a dev-folder copy, an install from
     *  before 3.2.10): such a version can't be brought back. */
    repo: string | null;
    /** Hex SHA-256 of the release zip it was installed from; null when unknown. */
    sha256: string | null;
    /** Where its files came from. "source": the release's source archive, which
     *  isn't byte for byte the same each time. */
    from: "release" | "source" | "branch" | "dev";
    /** Shown while it isn't installed here. */
    name: string;
    minAppVersion?: string;
    /** What it was seen doing when recorded: "unknown" when it was never seen
     *  registering anything that changes photos nor seen running long enough. */
    kind: "pixels" | "interface" | "unknown";
}

export interface WorkspaceLock {
    mode: WorkspaceLockMode;
    /** By extension id: every installed extension running when last recorded. */
    extensions: Record<string, LockedExtension>;
    /** The Safelight version that recorded it. */
    recorded?: {
        app: string;
    };
    /** Set by Safelight once the person has said "Use these" to this lock.
     *  A lock from a file or from history never carries it. */
    accepted?: boolean;
}

/** A kept version's release zip, as a layouts file carries it. Needs
 *  Safelight 3.2.10. */
export interface ExtensionFile {
    id: string;
    version: string;
    /** Hex SHA-256 of the zip, as the workspace's lock recorded it. */
    sha256: string;
    /** The zip, base64. */
    zip: string;
}

/** What api.layouts.saved.save writes. A saved layout's extension ticks are
 *  never among it: those stay the person's to set in Preferences. */
export interface SavedLayoutInput {
    /** Leave out to create a saved layout. */
    id?: string;
    name: string;
    /** Replaces all its arrangements. Entries that aren't layouts are left out. */
    modules: Partial<Record<string, ModuleLayoutDef>>;
    /** Taken only when creating one, as from a layouts file: it is kept as
     *  something to ask about before any version is used. Needs Safelight
     *  3.2.10. */
    lock?: Omit<WorkspaceLock, "accepted">;
}

/** A top-level module beside Library and Develop. Registering one adds its tab
 *  to the strip, lets it pop out into its own window, gives it its own dock
 *  layout, and makes its id valid for `navigation.goTo`. */
export interface ModuleContribution {
    /** The tab key, the `?detached=` key, the dock-layout key and the value
     *  `navigation.goTo` accepts, e.g. "map". Lower-case letters, digits, ".",
     *  "_" and "-", starting with a letter or digit; any other id is refused.
     *  "library" and "develop" are kept for the official Library and Develop
     *  extensions. */
    id: string;
    /** Tab label, e.g. "Map"; also names its pop-out window. */
    label: string;
    /** The main view. Core renders it inside the app shell (top bar, dock rails,
     *  optional status bar) in the main dock area; it must fill its container.
     *  Mounted only while the module is active in that window, so every tab
     *  switch unmounts it. A render error in it (or in `statusBar`) is shown in
     *  its place; the rest of the window keeps working. */
    component: ComponentType;
    /** Tab position after Library and Develop, which always lead (lower =
     *  further left). Default 100. */
    order?: number;
    /** Rails and floating panels to seed the first time the user opens the
     *  module, and what a layout preset without an entry for it resolves to. May
     *  name core panels ("core.folders", "core.filters", "core.info"); panels
     *  not registered at the time (a core panel the user disabled) are left
     *  out. Without it, panels whose `defaultDock.module` is this id are seeded,
     *  as for the built-ins. */
    defaultLayout?: ModuleLayoutDef;
    /** Content for the shell's footer status bar. */
    statusBar?: ComponentType;
}

export interface ThemeContribution {
    id: string;
    name: string;
    colorScheme?: "light" | "dark";
    /** CSS custom properties applied to :root, e.g. { "--color-surface-0": "#fff" }. */
    vars: Record<string, string>;
    /** Ask the window for a system-drawn backdrop (Windows 11 22H2+ and macOS;
     *  elsewhere, and in software rendering, the window stays opaque). The
     *  theme's surface colours should then be translucent (rgba) to show it.
     *  Ignored while Reduce transparency is on. The Develop canvas surround
     *  stays opaque either way. */
    window?: {
        material: "acrylic" | "mica";
    };
}

/** A render pipeline (scene-linear → display transform). Users pick one per
 *  photo from the display transform menu in Develop's bottom bar; Preferences
 *  ▸ Rendering sets the default for photos without a pick. The GLSL must define
 *    vec3 pipelineToDisplay(vec3 lin)
 *  mapping scene-linear RGB (sRGB primaries, HDR — values may exceed 1.0) to
 *  display-encoded output. A channel of `lin` can also be negative: colours
 *  outside the sRGB primaries reach it that way from RAW sources, and colour
 *  noise reduction can leave small excursions below zero on any source, so
 *  guard a channel before taking its log, pow or sqrt. Helpers available:
 *  luma(), srgbToLinear(), linearToSrgb(), linearToSrgbU(). linearToSrgb()
 *  clips to 0..1; linearToSrgbU() keeps values above 1.0 (clamps below 0);
 *  slEncodePerceptual() (v2 photos) also keeps negatives, by sign. */
export interface PipelineContribution {
    id: string;
    name: string;
    /** Shown under the picker when active. */
    description?: string;
    /** Body defining pipelineToDisplay; omit to reuse the built-in transform.
     *  Return the display-encoded (sRGB) value: downstream display-space edits
     *  operate on it, and the core converts it once at the end for the selected
     *  output space (Display-P3 / Adobe RGB / ProPhoto) — transforms must NOT
     *  bake in their own output-space handling. */
    glsl?: string;
    /** The transform brings its own look (AgX, ACES, …): Safelight drops its
     *  default baseline tone (the camera-style lift applied to RAW sources in
     *  linear light), so the transform is the profile. It drops the baseline
     *  only: the core filmic shoulder still runs unless `skipToneShoulder` is
     *  set. On process version 2 photos that includes the camera baseline's
     *  refit and the camera match's Shadows lift. The RAW's camera exposure
     *  (its camera match, else its maker's offset) is not part of the look and
     *  stays, so the transform receives the photo at its camera's exposure. */
    skipBaseCurve?: boolean;
    /** The transform brings its own highlight roll-off: the core filmic
     *  shoulder (which compresses luminance above 0.85 at Highlights 0) is
     *  bypassed, so the transform receives exposure-scaled scene-linear values
     *  with their headroom. Highlights still works, globally and in masks: a
     *  negative value blends in the core recovery in proportion to the slider;
     *  a positive value lifts values up to white and leaves values above white
     *  untouched. Independent of `skipBaseCurve`; set both for true scene-linear
     *  input. Photos at process version 1 ignore it and keep the shoulder.
     *  Safelight builds from before this flag ignore it and keep the
     *  shoulder, so set the manifest's `minAppVersion` if the transform relies
     *  on it. */
    skipToneShoulder?: boolean;
    /** Per-photo settings, stored in the photo's paramBag as "{id}.{key}", so
     *  presets, Copy/Paste and undo carry them like stage params. Without
     *  `derive` each is also a GLSL uniform named `key` in `glsl` and `helpers`,
     *  bound from the bag every frame (its `default` while the bag holds no
     *  value of its type). With `derive` they are values only. float, int and
     *  bool only. The bag is shared with processing stages, so a transform's id
     *  must not also be a stage's id. Without `derive`, keys are rewritten
     *  wherever they appear as identifiers in `glsl` and `helpers`: don't reuse
     *  one as a local name. `params`, `helpers` and `derive` need Safelight
     *  3.1.0: older builds don't know them, so the transform fails to compile
     *  there and renders with the built-in. Set the manifest's `minAppVersion`
     *  to "3.1.0". */
    params?: UniformDeclaration[];
    /** GLSL functions `glsl` calls, namespaced like a stage's helpers. Needs
     *  Safelight 3.1.0, like `params`. */
    helpers?: string;
    /** Computes the GLSL uniforms `glsl` and `helpers` read from `params`, on
     *  the main thread, wherever a photo's bag is handed to a renderer. The
     *  results are never stored. With `derive` the rewritten identifiers are
     *  its uniforms' keys, and the params are values only. Needs Safelight
     *  3.1.0, like `params`. */
    derive?: TransformDerive;
    /** GPU passes over the image as it enters the transform, for a transform
     *  that needs a pixel's neighbourhood (a local-contrast or detail term).
     *  Needs `glsl`, and Safelight 3.2.6: older builds don't declare the
     *  result, so the transform fails to compile there and renders with the
     *  built-in. Set the manifest's `minAppVersion` to "3.2.6". */
    prepass?: TransformPrepass;
}

/** A display transform's pre-pass (PipelineContribution.prepass). The passes
 *  run as a stage's do (StagePass), only while the photo renders with this
 *  transform. Their first draw reads the image as the transform's `lin` holds
 *  it: linear Rec.709, after every edit and stage ahead of the transform, but
 *  before the core shoulder's path to white on a transform that doesn't set
 *  `skipToneShoulder`. Their last draw's rgb reaches `glsl` and `helpers` as
 *  the global `vec3 slTransformPass`, sampled at the pixel pipelineToDisplay
 *  is drawing. Read it only where the global `bool slTransformPassValid` is
 *  true (since 3.2.8): on a frame where the passes drew their own result, or
 *  kept it from an earlier frame of the same image, from the image as the
 *  transform receives it, on float render targets. It's false while
 *  dormantWhen holds, and wherever slTransformPass holds anything else:
 *  without float render targets (the passes then run at 8 bits on the
 *  unedited source), when the GPU refuses a target they draw into, when they
 *  get no texture unit or result layer, and when a pass throws. Draw the
 *  transform's own path from `lin` there. A pass uniform binds the
 *  bag's "{transformId}.{key}", so a pass declaring a param's key reads that
 *  param's value. A pass uniform whose key is a `derive.uniforms` key, of the
 *  same type, binds the derived value instead (since 3.2.8); the passes draw
 *  again when it changes. A key that is both a param and a derived uniform
 *  can't be named by a pass uniform. A transform with a
 *  pre-pass must not declare a param or derived key named `stageResult` or
 *  `stageResultLayer`, which the result's sampler is named with. A pass that
 *  fails to build, or that the GPU crash guard blames for a driver reset,
 *  takes the photo to the built-in transform, as a transform whose own `glsl`
 *  fails does. */
export interface TransformPrepass {
    passes: StagePass[];
    /** When the passes change nothing, as ProcessingStageContribution.dormantWhen:
     *  pass uniform key → value. While every listed uniform holds its value, no
     *  pass draws, and the live view leaves them out of a process version 2 or
     *  later photo's program. slTransformPassValid is false meanwhile. */
    dormantWhen?: Readonly<Record<string, UniformValue>>;
}

export interface TransformDerive {
    /** The uniforms `glsl` and `helpers` read: any GlslType but mat4 and
     *  sampler2D. Their keys, not the params', are rewritten wherever they
     *  appear as identifiers in `glsl` and `helpers`: don't reuse one as a
     *  local name. Never stored in the bag. */
    uniforms: UniformDeclaration[];
    /** Pure and synchronous. `values` holds every param by key: the bag's
     *  value when it fits the param's type, else its default. Returns a value
     *  for each declared uniform (matrices as 9 numbers, column-major); one
     *  that is missing or doesn't fit binds the uniform's default. A throw
     *  binds every default and logs one warning. */
    fn(values: Readonly<Record<string, UniformValue>>): Record<string, UniformValue>;
}

export interface SliderIconContribution {
    /** Referenced by Slider's `icon` prop, e.g. "core.exposure". */
    id: string;
    /** Inline SVG markup, rendered at 12×12 beside the slider label. */
    svg: string;
}

/** One field in an extension's settings dialogue. */
export type SettingsField = {
    key: string;
    label: string;
    hint?: string;
    type: "boolean";
    default: boolean;
} | {
    key: string;
    label: string;
    hint?: string;
    type: "number";
    default: number;
    min?: number;
    max?: number;
    step?: number;
} | {
    key: string;
    label: string;
    hint?: string;
    type: "string";
    default: string;
    placeholder?: string;
} | {
    key: string;
    label: string;
    hint?: string;
    type: "select";
    default: string;
    options: {
        value: string;
        label: string;
    }[];
};

/** Declarative settings, shown as the extension's section in Preferences ▸
 *  Extensions. Values are persisted per-extension and read back with
 *  api.settings.get(). The declarative `fields` are auto-rendered by the host
 *  (themed, searchable); supply `component` only for genuinely custom UI. */
export interface SettingsContribution {
    /** Section title; defaults to the extension's name. */
    title?: string;
    fields: SettingsField[];
    /** Sort position within the Extensions group (lower = higher up). Default 100. */
    order?: number;
    /** Escape hatch: render this instead of the declarative `fields`. Receives no
     *  props — read/write values via api.settings inside the component. */
    component?: ComponentType;
    /** Extra synonyms that match this section in the Preferences search (e.g. a
     *  custom-component section whose controls aren't declarative `fields`). */
    keywords?: string[];
}

/** One settings field used by an export processor's in-panel UI.
 *  Mirrors SettingsField but scoped to a single processor. */
export type ExportProcessorField = {
    key: string;
    label: string;
    hint?: string;
    type: "boolean";
    default: boolean;
} | {
    key: string;
    label: string;
    hint?: string;
    type: "number";
    default: number;
    min?: number;
    max?: number;
    step?: number;
} | {
    key: string;
    label: string;
    hint?: string;
    type: "string";
    default: string;
    placeholder?: string;
} | {
    key: string;
    label: string;
    hint?: string;
    type: "select";
    default: string;
    options: {
        value: string;
        label: string;
    }[];
};

/** What an export processor is told about the export it runs in. */
export interface ExportProcessorContext {
    /** The export's long-edge setting in pixels, `null` for original size. It
     *  caps the source before the crop, so a cropped photo is delivered smaller
     *  than this. A processor that renders the photo again through
     *  `api.export.renderPhotos` with the same `longEdge` gets the delivered
     *  file's pixel grid, to within a pixel when the second render is served
     *  from a different decode of the source (a cache entry written in
     *  between). */
    longEdge: number | null;
    /** The output this export asks for: format, quality, long edge, bit depth,
     *  colour space, output sharpening, metadata and location, as the export
     *  reads them. Delivery and the other processors' settings are not part of
     *  it. An optional field left out takes its default (sRGB, no sharpening,
     *  8-bit, no metadata). Frozen: changing it changes nothing. Needs Safelight
     *  3.2.0. */
    settings: Readonly<ExportOutput>;
}

/** An export's pixels before encoding: RGBA, top-down, encoded for the
 *  export's colour space, 0..65535 (an 8-bit export's value is this divided by
 *  257). */
export interface ExportFrame {
    data: Uint16Array;
    width: number;
    height: number;
    colorSpace: ColorSpaceId;
    /** The ICC profile the file will embed, or null (sRGB). */
    icc: Uint8Array | null;
    /** What the frame will be quantized to. */
    bitDepth: 8 | 16;
}

/** A step called for each exported image: on its pixels before encoding
 *  (`processPixels`), on the encoded Blob (`process`), or both; a processor
 *  declares at least one. Processors run in registration order, every
 *  `processPixels` before any `process`, each receiving what the previous step
 *  returned. One that throws, or returns a frame that can't be saved, fails the
 *  photo: no file is written, and the reason names the extension and gives the
 *  error's message. Return what you were given to export without your work.
 *  Before Safelight 3.4.0 the photo was exported without it, unsaid. */
export interface ExportProcessorContribution {
    /** Globally unique, e.g. "my-ext.watermark". */
    id: string;
    /** Shown as a collapsible section header in the Export panel. */
    label: string;
    /** Optional settings that appear in the Export panel UI. */
    settings?: ExportProcessorField[];
    /**
     * Called once per exported image, after it is encoded.
     * @param blob    The encoded image Blob from the previous pipeline stage.
     * @param photo   The CatalogPhoto record (filename, exif, rating, …).
     * @param settings  Current values of the declared settings fields.
     * @param context   The export's own settings that a processor may need.
     * @returns       A new Blob, or the original if no modification was needed.
     */
    process?(blob: Blob, photo: CatalogPhoto, settings: Record<string, unknown>, context: ExportProcessorContext): Promise<Blob>;
    /**
     * Called once per exported image with its pixels, after mapping and
     * sharpening, before quantization and encode. Change `frame.data` in place
     * and return nothing, or return a frame, which may change size (a mat). Only
     * the returned `data`, `width` and `height` are read. Needs Safelight 3.1.0:
     * older builds ignore it and require `process`.
     */
    processPixels?(frame: ExportFrame, photo: CatalogPhoto, settings: Record<string, unknown>, context: ExportProcessorContext): Promise<ExportFrame | void>;
}

/** A filename template variable set contributed by an extension. Safelight
 *  resolves the built-in variables ({filename}, {ext}, {year}, {month},
 *  {day}, {rating}, {camera}, {lens}) from CatalogPhoto; extensions may
 *  register additional templates. */
export interface FilenameTemplateContribution {
    /** Globally unique, e.g. "my-ext.date-template". */
    id: string;
    /** Human-readable name shown in the filename template picker (future UI). */
    label: string;
    /**
     * Template string using {variable} placeholders. Built-in variables:
     * {filename} base name without extension, {ext} the delivered file's
     * extension (a processor's output type when it changed it),
     * {year} {month} {day} from EXIF date, {rating} star count (0-5),
     * {camera} camera model, {lens} lens name.
     */
    template: string;
}

export type GlslType = "float" | "int" | "bool" | "vec2" | "vec3" | "vec4" | "ivec2" | "ivec3" | "ivec4" | "mat3" | "mat4" | "sampler2D";

export interface UniformDeclaration {
    /** Parameter bag key, e.g. "exposure". Qualified at registration time as
     *  "{stageId}.{key}", e.g. "core.exposure.exposure". */
    key: string;
    glslType: GlslType;
    /** Makes the uniform an array of this many (1 to 64) scalars or vectors,
     *  e.g. `float uBandGain[8]`; its value and default are all their numbers,
     *  flattened. Not for matrices or samplers. */
    length?: number;
    default: number | number[] | boolean;
    range?: {
        min: number;
        max: number;
        step?: number;
    };
    label?: string;
    /** For Safelight's own stages: the name of the constant (ProcessingStageContribution
     *  `defines`) the array is declared with, e.g. `uSpotA[MAX_SPOTS]`. `length`
     *  is still its size. */
    size?: string;
    /** For a `mat3` of Safelight's own stages: the value `derive` returns is an
     *  ImageSpaceMatrix, which core finishes for the image's aspect wherever the
     *  image is drawn. */
    space?: "image";
    /** The extension works this value out for each photo (from its lens, its
     *  metadata, its pixels) rather than the user setting it. It still rides the
     *  photo's bag, so every render of the photo draws it, but it never counts as
     *  an edit: setting it adds no history step and leaves the photo unedited, and
     *  Copy Settings, Paste and presets leave it out. */
    computed?: boolean;
    /** The stage's `deriveUniforms` works this value out from the stage's other
     *  values on every frame, such as a draw count from a radius. It is never
     *  stored: the photo's bag and a mask's bag don't supply it, and a value
     *  stored under its key is ignored, so it isn't one of the photo's params
     *  either. A pass's draw count (`{ key, max }`) and `dormantWhen` may name
     *  it. Not on a sampler, and not with `computed`. Needs Safelight 3.2.9;
     *  older builds read it from the bag like any other uniform. */
    derived?: boolean;
    /** How the value reads to the person when your slider shows it in other
     *  units than the stage stores, so History, shortcut readouts and other
     *  tools that list it show what your slider shows. Needs Safelight 3.2.10;
     *  older builds ignore it. */
    display?: ParamDisplay;
}

/** A dataKeys entry that holds one number or switch, described as a uniform
 *  is: it rides the photo's bag and is one of the stage's params (api.params,
 *  presets, Copy Settings, History, `slu`), but core never hands it to the
 *  shader; the stage reads it in deriveUniforms or its own code. An entry
 *  without a usable glslType and default is a plain data key. Needs Safelight
 *  3.2.10; older builds ignore an entry that isn't a string. */
export interface DataKeyDeclaration {
    /** Relative to the stage, or qualified `{stageId}.{key}`. */
    key: string;
    glslType: "float" | "int" | "bool";
    default: number | boolean;
    range?: {
        min: number;
        max: number;
        step?: number;
    };
    label?: string;
    display?: ParamDisplay;
}

/** A stored value as its slider shows it: shown = stored × scale + offset.
 *  A stored 0.25 with `{ scale: 100, offset: 100 }` shows as 125. Plain data,
 *  so it survives a descriptor's trip to `slu`. Needs Safelight 3.2.10. */
export interface ParamDisplay {
    /** Shown units per stored unit. Default 1; never 0. */
    scale?: number;
    /** The shown value of a stored 0. Default 0. */
    offset?: number;
    /** After the number: "%" and "°" join it ("50%"), any other unit follows a
     *  space ("12 px"). Default none, as core's Slider shows no unit. */
    unit?: string;
    /** The most decimals shown; trailing zeros are dropped. Default: those of
     *  the range's step as shown, else 2. */
    decimals?: number;
    /** Names for a value that picks one of a few choices: `options[n]` names a
     *  stored n, counting from 0, so `["Off", "Colour", "B&W"]` shows a stored 1
     *  as "Colour". For stored values that don't run 0, 1, 2…, such as a -1 for
     *  none or versions 5 to 9, give each its own: `[{ value: -1, label: "None" },
     *  { value: 5, label: "V5" }]` (3.2.10). A value no option names shows as a
     *  number, and so does a change (`ParamFormatOptions.change`): show the value
     *  after it instead. */
    options?: string[] | ParamOption[];
}

/** A whole stored value and the name it shows as (ParamDisplay.options). Each
 *  value once. Needs Safelight 3.2.10. */
export interface ParamOption {
    value: number;
    label: string;
}

/** api.params.format's options. Needs Safelight 3.2.10. */
export interface ParamFormatOptions {
    /** The value is a change (after − before): it maps without the offset and
     *  always carries its sign. */
    change?: boolean;
}

/** A matrix a geometry stage derives, row-major: `normalized` acts on image
 *  coordinates (0 to 1), then `square` in the image's square space (centred,
 *  x scaled by the aspect), where a rotation keeps its proportions. Core binds
 *  Ainv · square · A · normalized, A being the square basis. */
export interface ImageSpaceMatrix {
    square: number[];
    normalized: number[];
}

/** A value a uniform binds: a number for float and int, a boolean for bool,
 *  and an array for the vector and matrix types (matrices column-major). */
export type UniformValue = number | number[] | boolean;

/** A per-pixel value one stage hands to stages after it in the same draw (see
 *  ProcessingStageContribution.produces / `consumes`). */
export interface InterStageVariable {
    /** Emitted as the global `isv_{name}` in every program whose stage set holds
     *  its producer. Letters, digits and underscores, starting with a letter,
     *  and no `__` (GLSL reserves it). Names are global across extensions:
     *  prefix them with your own. */
    name: string;
    glslType: "float" | "vec2" | "vec3" | "vec4";
    /** GLSL expression assigned to `isv_{name}` right after the producing
     *  stage's glsl, inside its block, so it may name the stage's locals,
     *  uniforms, helpers and stageResult. Omit to assign `isv_{name}` in the
     *  glsl itself; an empty or blank string is refused. */
    producer?: string;
}

/** A pass draw count read from the param bag each frame (StagePass.iterations). */
export interface PassDrawCount {
    /** An int or float uniform the stage declares, inline or in this pass. Its
     *  bag value `{stageId}.{key}`, or its default while the bag holds no finite
     *  number, is rounded and clamped to [0, max]. A `derived` uniform gives a
     *  count worked out from the stage's other values, which nothing stores
     *  (since 3.2.9). */
    key: string;
    /** The most draws a frame may take: an integer from 1 to 1024. */
    max: number;
}

export interface TextureRequirement {
    /** Parameter bag key for the texture data. */
    key: string;
    /** "lut" / "dynamic": pixel data supplied through api.setStageTexture (one
     *  global bag, not per photo), sampled under its `key` by the inline glsl
     *  and helpers, and by any of the stage's passes that names the key in its
     *  glsl, helpers or region (since 3.2.7). "coverage": the photo's paramBag value at
     *  "{stageId}.{key}" is a BrushDab[] (the shape core masks use, source-UV,
     *  radius in image-height units); the renderer bakes it into brush coverage
     *  per render, so it persists, undoes and exports like any edit, and the
     *  stage's inline glsl / helpers read it as `float key(vec2 uv)` (0..1 at
     *  source-UV; not available inside passes). Coverage shares the brush
     *  atlas's four channels with the photo's own brush masks. "photo": filled
     *  per frame by the stage's `derive`, which returns its StageTextureData
     *  under the texture's key (a curve's lookup table); for Safelight's own
     *  stages only. "atlas": brush coverage of the stage's own, for Safelight's
     *  own stages: `derive` returns up to four `{ id, dabs }` items (BrushDab[],
     *  as a coverage texture's) under the texture's key, and the renderer bakes
     *  them into the four channels of this texture, in order, so the first item
     *  is channel 0. Needs Safelight 3.2.0. "paint": coloured brush strokes on
     *  up to MAX_PAINT_LAYERS layers. The photo's paramBag value at
     *  "{stageId}.{key}" is a PaintLayer[]; the renderer bakes each layer into a
     *  tile of one texture per render, and the stage's inline glsl / helpers read
     *  it as `vec4 key(int layer, vec2 uv)`: the layer's straight colour (rgb,
     *  display-encoded) and coverage (a) at source-UV, vec4(0) for a layer that
     *  isn't painted. Not available inside passes. One per stage; it takes a
     *  stage texture unit, as "lut" and "dynamic" do. "layers": the photo's pixel
     *  layers (api.layers), which core keeps, loads and places. The stage's inline
     *  glsl / helpers read them bottom to top: `{key}Count` is how many show,
     *  `vec4 {key}(int layer, vec2 uv)` the layer's straight colour (rgb,
     *  display-encoded) and how much it covers at source-UV with its opacity and
     *  mask (a), vec4(0) past its picture, and `int {key}Blend(int layer)` its
     *  blend mode, for slBlend. Opacity, order, blending and masks change no pixels,
     *  so the texture isn't made again for them. For a stage of a display phase that
     *  isn't maskable; not available inside passes; one per stage, on one texture
     *  unit. `dormantWhen: { [key]: 0 }` leaves the stage out while no layer shows.
     *  While several registered stages have one, the
     *  first draws the layers and the others read none. Needs Safelight 3.4.0. */
    kind: "lut" | "coverage" | "dynamic" | "photo" | "atlas" | "paint" | "layers";
    /** For a "lut" or "dynamic" texture that holds one photo's own data (a
     *  fitted lookup, a warp field): every frame of a photo, in the live view,
     *  thumbnails, exports and headless renders, draws the variant filed under
     *  the photo's id (api.setStageTexture's `variant`, or a provider's), unless
     *  the photo's bag names another. A photo whose variant has no data draws
     *  the texture with none, never another photo's. Ids that aren't variant
     *  names name none. A frame that leaves the stage dormant (dormantWhen),
     *  masks included, names none and waits for no provider (3.2.10). Needs
     *  Safelight 3.2.7. */
    perPhoto?: boolean;
    width?: number;
    height?: number;
    /** "r16f" (one float per texel) needs Safelight 3.2.8. */
    format?: "rgba8" | "rgba16f" | "r16f" | "r8";
}

/** Runtime pixel data for a processing stage's declared texture (e.g. a baked
 *  3D-LUT atlas), supplied via api.setStageTexture. The renderer uploads it once
 *  per version change and binds it to the stage's sampler each frame — so the
 *  data can be swapped (a different film stock) without recompiling the shader. */
export interface StageTextureData {
    /** Tightly-packed pixels, row-major. rgba8/r8 → Uint8Array (4 / 1 bytes per
     *  texel); rgba16f/r16f → Float32Array (4 / 1 floats per texel), uploaded to a
     *  half-float texture (linear-filterable in WebGL2) for interpolatable data
     *  like LUTs and spectral tables. */
    data: Uint8Array | Float32Array;
    width: number;
    height: number;
    format: "rgba8" | "r8" | "rgba16f" | "r16f";
    /** Bump when `data` changes under the same key to force a GPU re-upload. */
    version: number;
}

/** Which frame a stage texture provider is making a variant for
 *  (api.setStageTextureProvider). Needs Safelight 3.2.10. */
export interface StageVariantUse {
    /** An export's frame, asked for apart from every other frame's when the
     *  provider was set with `exportCopies`; false otherwise. */
    export: boolean;
}

/** How a stage texture provider is asked (api.setStageTextureProvider). */
export interface StageTextureProviderOptions {
    /** Make exports their own copy of each variant: an export's frame asks for
     *  it with `use.export` true, and it is held apart from the copy the live
     *  view, thumbnails and headless renders draw, which is asked for with it
     *  false. For a variant that is costly at an export's size and enough at
     *  the screen's, such as another photo drawn whole. Dropping a variant drops
     *  both. An export's copy is let go once no export draws with it (3.2.11).
     *  Needs Safelight 3.2.10. */
    exportCopies?: boolean;
}

/** Fixed processing phases. The order is set in stage-order.ts, and
 *  stage-injection.ts decides where each phase's GLSL goes.
 *  "geometry" runs first and is special: its GLSL operates on the mutable
 *  source-UV `vec2 srcUv` (after crop/transform/lens, before the image is
 *  sampled), so a stage can warp/displace the coordinate and have the entire
 *  downstream pipeline — source sampling, white balance, exposure, NR, masks —
 *  follow. Every other phase operates on a colour (`lin` or `c`).
 *
 *  "decode" runs on the linear colour after the baseline tone (applied to RAW
 *  sources unless the display transform skips it), at the same injection
 *  point as "noise-reduction": before core NR. Stage prepasses read the source
 *  through the same linearization and baseline (`toLin`). To work on the
 *  decode itself, a pass reads it with `readDecoded` (see StagePass), and
 *  inline glsl takes `lin` back to it with `slUntone(lin)` where
 *  `uApplyBaseCurve` is true, then returns with `baselineTone` (see
 *  ProcessingStageContribution.glsl). Needs Safelight 3.2.9.
 *
 *  "scene-linear" and "tone-map" run on `lin` after the core linear edits.
 *  Under a display transform that sets `skipToneShoulder` they also receive
 *  the headroom above 1.0 that the core shoulder otherwise compresses.
 *  Elsewhere their inline glsl puts it back with `lin * slShoulderGain` (see
 *  ProcessingStageContribution.glsl).
 *
 *  "display-adjust", "effects" and "output-encode" run on the display-encoded
 *  `c`, in that order: after Sharpening and the masks' display adjustments,
 *  before the core's own output encoding and its final clip to [0, 1].
 *
 *  Scene-linear `lin` can hold negative components: colours outside the sRGB
 *  primaries arrive that way from RAW sources, and colour noise reduction can
 *  leave small excursions below zero on any source. A stage that takes the
 *  log, pow or sqrt of a channel must guard it. */
export type ProcessingPhase = "geometry" | "decode" | "noise-reduction" | "scene-linear" | "tone-map" | "display-adjust" | "effects" | "output-encode";

/** Ordered phase list: the order stage-order.ts sorts stages by. */
declare const PROCESSING_PHASE_ORDER: ProcessingPhase[];

/** The phases a stage can be masked in (ProcessingStageContribution.mask):
 *  those that run after mask coverage is known. Geometry, decode and noise
 *  reduction run before it. */
declare const MASKABLE_PHASES: readonly ProcessingPhase[];

/** One full-screen GPU pass run BEFORE the main develop draw. Passes ping-pong
 *  through framebuffers in source-UV space at source resolution, so iterative
 *  and neighbourhood algorithms (à trous wavelets, non-local means, separable
 *  blurs) that a single inline fragment can't express become possible.
 *
 *  Contract: the body mutates `vec3 c`, initialized to the pixel's own texel —
 *  fetched exactly from the previous draw's output, or on the first draw
 *  `readPrev(vUv)` of the stage's input: the decoded
 *  source linearized for `reads: "source"`, the image as edited up to the stage
 *  for `reads: "current"`, in the stage's declared `space` either way. With no
 *  `space`, the source reads as linear Rec.709 and the current image as the
 *  values the stage's inline `glsl` receives. Sample neighbours with
 *  `readPrev(uv)`. The final pass's output is exposed to the owning stage's
 *  inline `glsl` as `vec3 stageResult` (sampled at the current pixel), and
 *  in full as `vec4 stageResult4` (see ProcessingStageContribution.passes).
 *  Engine-provided uniforms/helpers in every pass:
 *    uniform vec2 uTexel;      // 1.0 / passResolution
 *    uniform int  uPassIndex;  // current iteration, 0 .. uPassCount-1
 *    uniform int  uPassCount;  // this pass's resolved draw count (see `iterations`)
 *    uniform vec2 uSourceSize; // the decoded source's size in pixels before Safelight
 *                              // capped it to the Develop render resolution: a RAW's
 *                              // frame as decoded, a bitmap's own size; for a cached
 *                              // preview standing in for the photo, the preview's size.
 *                              // A radius in source pixels scales to pass texels by
 *                              // max(1.0 / uTexel.x, 1.0 / uTexel.y) / max(uSourceSize.x, uSourceSize.y).
 *    uniform bool uSrcLinear;  // true while the source is a scene-linear float decode
 *                              // (a RAW); false for camera-rendered bitmaps, photos read
 *                              // through an input profile (registerInputProfiles) and
 *                              // the camera preview shown before the RAW decodes
 *    uniform bool uIsFallbackPreview; // true while a stored camera preview stands in for
 *                              // the photo, and for a display-referred bitmap; the
 *                              // first read then leaves the source as it is
 *    uniform bool uApplyBaseCurve; // true while the first read lays baselineTone over
 *                              // the source: a RAW, under a display transform that keeps
 *                              // the baseline
 *    vec3 readPrev(vec2 uv);   // previous pass at uv; first pass: the stage's input
 *    vec3 readSource(vec2 uv); // the decoded source at uv, as a `reads: "source"` stage's
 *                              // first read gets it, on any draw and whatever the stage
 *                              // reads (since 3.2.0)
 *    vec3 fetchInput(ivec2 texel); // the stage's input texel, linearized and in the stage's
 *                              // space, on any draw; texels outside the frame clamp to its
 *                              // edge. A source at another size than the passes is resampled
 *                              // once and stored at the pass format (since 3.2.3)
 *    vec3 readDecoded(vec2 uv); // the decoded source at uv short of the baseline tone:
 *                              // readSource with baselineTone left off, in the stage's
 *                              // space, on any draw and whatever the stage reads. It
 *                              // is readSource where uApplyBaseCurve is false. Needs
 *                              // Safelight 3.2.9
 *    vec3 baselineTone(vec3);  // the baseline tone the first read lays over a RAW
 *    vec3 slUntone(vec3);      // baselineTone undone, its headroom above 1 and its line
 *                              // below 0 included. Needs Safelight 3.2.9
 *    vec3 slBlend(int mode, vec3 cb, vec3 cs); // a blend mode, as the inline glsl
 *                              // has it. Needs Safelight 3.2.10
 *    uniform vec4 uPassRect;   // the part of the photo the pass covers, in source UV:
 *                              // x, y, width, height; (0, 0, 1, 1) but in a zoomed view's
 *                              // native window (windowSafe). Needs Safelight 3.2.9
 *    vec2 sourceUv(vec2 uv);   // the photo's own UV of pass UV `uv`:
 *                              // uPassRect.xy + uv * uPassRect.zw. Needs Safelight 3.2.9
 *    float luma(vec3); vec3 srgbToLinear(vec3);
 *    vec3 linearToSrgb(vec3);  // display encode: clips to 0..1
 *    vec3 linearToSrgbU(vec3); // same curve, clamps below 0 only; keeps values above 1.0
 *    #define SL_PROCESS_VERSION // the photo's process version (see ProcessingStageContribution.glsl)
 *  Pass `uniforms` share the owning stage's qualified-key namespace, so the same
 *  param (e.g. "{id}.lumaAmount") can drive both the pass and the inline glsl.
 *  A pass samples the stage's "lut" and "dynamic" textures by their keys, as
 *  `sampler2D`s, laid out like the source in source-UV space: the variant the
 *  frame's bag names, and when that data changes the passes from the first
 *  that names the texture draw again (since 3.2.7).
 *  A pass that fails to compile takes its stage out of the frame, inline glsl
 *  included, and is reported as the stage's failure. */
export interface StagePass {
    glsl: string;
    helpers?: string;
    /** Ping-pong iterations; uPassIndex runs 0..count-1 and uPassCount is the
     *  count. A number is a fixed count (default 1), taken as a whole number from
     *  1 to 1024; anything else is clamped, with a registration warning.
     *  `{ key, max }` reads it from the bag each frame; 0 skips the pass, and a
     *  stage whose passes all draw 0 times runs nothing that frame (no split
     *  either) and reads as idle. A stage runs its passes when the bag holds a
     *  non-zero value under its id, or when a `{ key, max }` pass resolves above
     *  0 from the bag or the uniform's default: a non-zero default draw count
     *  makes the stage run on every photo until a bag value turns it off (since
     *  3.1.0; earlier builds only used the bag test). */
    iterations?: number | PassDrawCount;
    /** Bound from the bag's "{stageId}.{key}", as the stage's own are, and
     *  described by api.params like them (Needs Safelight 3.2.9). A key the
     *  stage or an earlier pass also declares is described by that first
     *  declaration. */
    uniforms?: UniformDeclaration[];
    /** 3 (default): `glsl` mutates `vec3 c` and the draw stores alpha 1. 4: it
     *  mutates `vec4 c`, which starts as the previous draw's texel fetched
     *  exactly and is stored whole, so alpha carries a fourth value to the next
     *  draw (1 on the stage's input). `vec4 fetchPrev4(ivec2 texel)` fetches any
     *  texel of the previous draw exactly, `vec4 readPrev4(vec2 uv)` samples it
     *  filtered. Without float render targets alpha is clipped to [0, 1] at 8
     *  bits, like the rgb. The inline's `stageResult` is the last draw's rgb
     *  either way. */
    channels?: 3 | 4;
    /** GLSL body of `ivec4 passRegion()`, run before each draw: it returns
     *  `ivec4(x0, y0, x1, y1)`, and the draw writes only the texels with
     *  x0 <= x < x1 and y0 <= y < y1 (`ivec2(gl_FragCoord.xy)`), clipped to
     *  the frame; an empty one writes none. It may read the pass's uniforms,
     *  helpers and the core's (uPassIndex, uPassCount, uTexel …), but it runs in
     *  a vertex program, so its helpers can't name gl_FragCoord or discard.
     *  Each texel outside keeps what that ping-pong target held two draws back,
     *  so a region must hold every texel this draw or the one before it changes;
     *  the one before may be the previous pass's. Data a draw writes into one
     *  target that no later region of that target covers stays readable by
     *  every later draw that reads that target, as long as the pass has no
     *  `keep`. The stage's first two draws
     *  and its last are drawn whole whatever it returns. For a pass whose draws
     *  each change a small part of the frame, this saves reading the rest
     *  (since 3.2.2). */
    region?: string;
    /** Keeps the state after this pass, so a later frame of the live view can
     *  start from it. The stage resumes from the last kept pass whose inputs are
     *  unchanged: the source, the size, the process version, the image upstream
     *  for `reads: "current"`, the programs, uniform values and draw counts of
     *  that pass and every pass before it, and whether any later pass draws. As
     *  long as each pass's region follows its rule, a resumed frame gives
     *  exactly the result a full run gives. Each kept pass, in each mask copy,
     *  holds a full-size target while the photo is open; a pass that nothing
     *  draws after keeps nothing. Exports and thumbnails keep none (since 3.2.3). */
    keep?: boolean;
    /** For a `windowSafe` stage: how far, in native source pixels, this pass can
     *  move information on every side. A number is the reach of one draw, a
     *  whole number from 0 to 4096, which counts once for each draw the pass
     *  takes. `{ key }` names a uniform the stage declares (usually a `derived`
     *  one) whose value this frame is the pass's whole reach, all its draws
     *  together: for a pass whose draws reach very differently. A value that
     *  isn't a finite number of 0 or more keeps the view on the held size for
     *  that frame. The stage's reach is the sum over its passes, and the zoomed
     *  view cuts that many more native pixels around what it shows. Default 0.
     *  Needs Safelight 3.2.9; older builds ignore it. */
    reach?: number | PassReachKey;
}

/** A pass's reach (StagePass.reach) held by a uniform. */
export interface PassReachKey {
    /** The uniform whose value this frame is the pass's whole reach. */
    key: string;
    /** What the value counts in. "pixels" (the default): native pixels.
     *  "longEdge": shares of the photo's native long edge, for a reach that
     *  grows with the photo, as a blur measured against its size does; 0.01 is
     *  1% of the edge. Core measures it against each photo it draws, rounds it
     *  up to whole pixels and adds a pixel for each draw the pass takes, for the
     *  filtered reads between texels. `deriveUniforms` then needs no photo size,
     *  which it is never handed. Needs Safelight 3.2.10; older builds read the
     *  value as pixels. */
    unit?: "pixels" | "longEdge";
}

/** The values a processing stage receives and hands back (see
 *  ProcessingStageContribution.space). */
export interface StageSpace {
    /** "linear": proportional to light. "perceptual": the same values through
     *  the sRGB curve extended both ways — sign kept, no ceiling — so math
     *  written for display-encoded [0, 1] behaves the same there and still sees
     *  what lies beyond it. The core converts in before the stage and back out
     *  after it. */
    encoding: "linear" | "perceptual";
    /** Primaries of the values handed to the stage. Default "rec709", the core's
     *  working primaries; "rec2020" is a lossless matrix view of the same data. */
    primaries?: "rec709" | "rec2020";
}

/** A point in the develop program's main() where one of the Essentials'
 *  processing tools runs, in program order: the geometry (Crop & Straighten,
 *  declarations only), White Balance, Exposure/Highlights/Shadows,
 *  Whites/Blacks/Contrast, Tone Curve, HSL, Dehaze/Clarity/Texture, Highlight
 *  and Shadow Detail, Vibrance/Saturation, Colour Grading, Sharpening. */
export type StageAnchor = "geometry" | "retouch" | "white-balance" | "tone" | "masks" | "display-basic" | "tone-curve" | "hsl" | "presence" | "band-detail" | "vibrance" | "color-grading" | "sharpen";

/** What a stage's `derive` reads besides the photo's params. The view's own
 *  state (the as-shot temperature, the sharpening preview, clipping) stays in
 *  the develop program's uniforms (uAsShotTemperature, uSharpenViz …), which a
 *  block may read by name. */
export interface StageDeriveContext {
    /** The owning extension's stored settings, as `api.settings.get` reads them. */
    settings<T>(key: string, fallback: T): T;
}

/** A uniform's value: a number or boolean, the numbers of a vector, matrix
 *  (column-major) or array uniform, or an image-space matrix (UniformDeclaration
 *  `space`). */
export type StageValue = number | boolean | number[] | ImageSpaceMatrix;

/** The longest edge, in pixels, of a brush tip's alpha image. */
declare const MAX_BRUSH_TIP_EDGE = 128;

/** A brush tip (api.develop.registerBrushTip): the shape a brush stamps in
 *  place of its round, feathered disc. A dab names one with `tip` on the dab
 *  that starts its stroke, and the stroke keeps it. `alpha` is the shape's
 *  coverage, 0 to 255, row by row from the top, `width * height` bytes with
 *  no edge over MAX_BRUSH_TIP_EDGE. The longest edge is stamped across the
 *  dab's diameter, turned by the dab's `angle`. */
export interface BrushTipContribution {
    /** Unique across extensions; a dab stores it, so keep it stable. */
    id: string;
    label: string;
    alpha: {
        width: number;
        height: number;
        data: Uint8Array;
    };
    /** Heading a picker files the tip under ("Clouds", an imported pack's name). */
    group?: string;
    /** The brush settings the tip was made for, which a painter loads when the
     *  tip is picked. Core keeps them, clamped into range, and stamps nothing by
     *  them: the painter lays the dabs, with api.develop.brush.tipDabs from
     *  Safelight 3.2.10. Needs Safelight 3.2.5. */
    brush?: BrushTipSettings;
}

/** A tip's own brush settings, as a raster editor's brush preset holds them.
 *  Each is optional; a painter uses its own default for one left out. */
export interface BrushTipSettings {
    /** Distance between dabs, as a fraction of the diameter: 0.01 to 10. */
    spacing?: number;
    /** How far a dab may land off the stroke, across it, as a fraction of the
     *  diameter: 0 to 10. */
    scatter?: number;
    /** Dabs laid at each spacing step: a whole number from 1 to 16. */
    count?: number;
    /** How much smaller a dab may come out, at random: 0 (never) to 1 (down to nothing). */
    sizeJitter?: number;
    /** How far a dab may turn at random: 0 (never) to 1 (a full turn either way). */
    angleJitter?: number;
    /** How much less a dab may deposit, at random: 0 to 1. */
    flowJitter?: number;
    /** The tip's turn, in radians. */
    angle?: number;
    /** Turn each dab along the stroke's direction, on top of `angle`. */
    followStroke?: boolean;
}

/** The most layers a paint texture (TextureRequirement "paint") bakes. */
declare const MAX_PAINT_LAYERS = 4;

/** A brush dab that lays colour: `color` is display-encoded sRGB, 0 to 1. A
 *  change of colour starts a new stroke, as `strokeStart` does. */
export interface PaintDab extends BrushDab {
    color: [number, number, number];
}

/** One layer of a paint texture, in the order the layers bake: the first is
 *  layer 0. Other fields an extension keeps on it (a name) are left alone. */
export interface PaintLayer {
    id: string;
    dabs: PaintDab[];
}

/** One brush stroke an atlas texture (TextureRequirement "atlas") bakes into
 *  a channel of its own. */
export interface StageAtlasItem {
    id: string;
    dabs: BrushDab[];
}

/** What the result of a stage's passes is, which says how it carries on past
 *  the photo's edge (ProcessingStageContribution.edgeResult):
 *  - `colour`: a colour in linear light that takes the place of `lin`, a
 *    blur's. It goes on from the one at the edge and turns into the copy's own
 *    over `fade`, a share of the photo's long edge or the key of a float uniform
 *    of the stage that holds one (the blur's reach). The copy's own gets the
 *    light the filling stage gave the copy.
 *  - `offset`: a value the inline adds, a lift. The copy's is moved by as much
 *    as the edge's differs from what lies beside the place copied from.
 *  - `factor`: a value the inline multiplies by, a gain. The copy's is scaled
 *    the same way. */
export type EdgeResult = {
    as: "colour";
    fade: number | string;
} | {
    as: "offset" | "factor";
};

export interface ProcessingStageContribution {
    /** Globally unique, e.g. "film-sim.halation". Ids under "core." and
     *  "builtin.denoise" are Safelight's own: registering one from an extension is
     *  refused. */
    id: string;
    name: string;
    phase: ProcessingPhase;
    /** Order within the phase. Lower = runs first. Default 100. */
    priority?: number;
    /** For Safelight's own stages: run at this point among the processing
     *  tools, ahead of the core block it is named for, instead of in the phase's
     *  group. The block is written as it reads (no braces, no space conversion)
     *  and sees the core's working values: `lin` at the two scene anchors, `c`
     *  at the display ones. Ignored, with a warning, on any other extension's
     *  stage, bar `"tone"`: any extension's scene-linear stage may run there,
     *  on `lin` (linear Rec.709) after White Balance and ahead of the tone block
     *  (Basic's exposure, curves and the default shoulder), so an exposure tool
     *  works before the tone mapping. Such a stage is written as its own
     *  namespaced block, runs with Safelight's stages at the anchor by
     *  priority, and can't declare passes, a space, a mask, reads or produces
     *  (registration refuses it). Needs Safelight 3.2.5; older builds ignore
     *  the anchor and run the stage in its phase. */
    anchor?: StageAnchor;
    /** For Safelight's own stages: this stage patches the source before the
     *  frame develops (Heal's): while any of the `active` uniforms' derived
     *  values is above zero, the renderer first draws the program's patch pass
     *  into a copy of the source and develops from that copy, so every tap of the
     *  frame reads the patched pixels. Needs Safelight 3.2.0. */
    patch?: {
        active: readonly string[];
    };
    /** For Safelight's own stages: constants defined ahead of the stage's
     *  uniforms, `#define NAME value`, which its uniforms may be sized by. */
    defines?: Record<string, number>;
    /** For Safelight's own stages: this stage is the photo's geometry. `region`
     *  names a `vec4` uniform whose derived value is the part of the transformed
     *  image a frame shows (x, y, width, height, 0 to 1), and `inverse` a `mat3`
     *  with `space: "image"` taking the transformed image to the source. Core
     *  sizes frames from the region and maps canvas points through both. One
     *  geometry stage at a time: the first registered. */
    geometry?: {
        region: string;
        inverse: string;
    };
    /** GLSL code fragment operating, by phase, on `vec2 srcUv`, `vec3 lin` or
     *  `vec3 c` (read/write; see ProcessingPhase). Here, in `helpers` and in the
     *  passes, `SL_PROCESS_VERSION` is defined as the photo's process version (1,
     *  2 or 3), so `#if SL_PROCESS_VERSION >= 2` keeps a change off older photos.
     *  Needs Safelight 3.2.0; earlier builds don't define it.
     *
     *  Core's values the glsl, `helpers` and producers may read:
     *    uniform bool uApplyBaseCurve;    // true while the frame lays baselineTone over a
     *                                     // RAW's decode, ahead of the "decode" and
     *                                     // "noise-reduction" phases: under a display
     *                                     // transform that keeps the baseline
     *    uniform bool uIsFallbackPreview; // true while a stored camera preview stands in
     *                                     // for the RAW: 8-bit values with no headroom
     *    vec3 baselineTone(vec3);         // that baseline, the same on every process version
     *    vec3 slUntone(vec3);             // baselineTone undone, its headroom above 1 and
     *                                     // its line below 0 included. Needs
     *                                     // Safelight 3.2.9
     *    vec3 slBlend(int mode, vec3 cb, vec3 cs); // blend mode `mode` (its number in
     *                                     // api.develop.blendModes) of `cs` over `cb`,
     *                                     // both display-encoded in [0, 1]: B(Cb, Cs) of
     *                                     // the W3C modes, to mix in by your opacity.
     *                                     // Passes may call it too. Needs Safelight 3.2.10
     *  The inline glsl of a "scene-linear" or "tone-map" stage may also read:
     *    float slShoulderGain;            // the pixel's luminance before the core shoulder
     *                                     // over its luminance after it: 1.0 where no
     *                                     // shoulder runs. `lin * slShoulderGain` is the
     *                                     // colour with the headroom back, as slSceneLuma
     *                                     // has it. Version 2 photos on: read it inside
     *                                     // `#if SL_PROCESS_VERSION >= 2`. Needs
     *                                     // Safelight 3.2.10
     *  A "decode" stage that works on the decode itself takes
     *  `uApplyBaseCurve ? slUntone(lin) : lin` and hands its change back through
     *  baselineTone the same way. */
    glsl: string;
    /** Helper functions available to this stage's glsl (namespaced by compiler). */
    helpers?: string;
    uniforms: UniformDeclaration[];
    /** Optional pre-passes (see StagePass). Their final result is bound for this
     *  stage's inline `glsl` as `vec3 stageResult`, the texel's rgb at the
     *  current pixel. The inline and its producers may also read:
     *    vec4 stageResult4;  // the whole texel, for a four-channel pass's alpha
     *                        // (StagePass.channels); read once with stageResult
     *    stageResultSampler  // the stage's own result as a sampler2D, for reads
     *                        // at other points (textureLod, texelFetch,
     *                        // textureSize); `helpers` may name it too
     *  Both hold in every program core builds for the stage, a mask's copy of it
     *  included, which reads its own result. A stage that names
     *  stageResultSampler keeps a sampler of its own rather than a layer of the
     *  array core shares among many stages' results, as naming the sampler's
     *  hashed name always did. Don't declare a uniform, helper or local of either
     *  name. Needs Safelight 3.2.9. */
    passes?: StagePass[];
    /** Values this stage hands to the stages after it in the same draw. The core
     *  declares each as `isv_{name}`, and the registry refuses a name another
     *  registered stage already produces. Inline code only: passes can't see
     *  them, and a pass that mentions one is refused. */
    produces?: InterStageVariable[];
    /** Names of the InterStageVariables this stage reads as `isv_{name}`. Every
     *  `isv_` name the stage's glsl, helpers or producers read must be listed
     *  here or in `produces`, or the stage is refused. A consumer ordered ahead
     *  of the producer reads zero (with a warning); one whose variable no stage
     *  in the set produces is left out of the program (with a warning) rather
     *  than failing to compile. */
    consumes?: string[];
    textures?: TextureRequirement[];
    /** Lets the stage run again inside local adjustment masks. A mask whose
     *  `bag` holds one of the stage's keys (written by a panel's
     *  `PanelContribution.mask` component) gets its own copy of the stage, right
     *  after it in the pipeline: same glsl and passes, the mask's values, blended
     *  in by the mask's coverage. Copies chain in mask order, each reading the
     *  image as the one before left it, and a copy's passes run on their own.
     *  Only stages in MASKABLE_PHASES can be masked (registration warns for the
     *  others), and only on photos at process version 2 or later. A copy hands
     *  on none of the stage's `produces`. */
    mask?: {
        maskable: true;
    };
    /** When the stage changes nothing: uniform key → value. While every listed
     *  uniform's value, as the uniform binds it (the bag's under "{id}.{key}",
     *  or the default where the bag has none), equals the one given, vectors
     *  element by element, the stage is dormant. The live Develop view leaves
     *  it out of a process version 2 or later photo's program, and its passes
     *  don't run in any view. The first photo that needs it brings it in, and it stays in
     *  until Safelight restarts, so a slider moved back to its rest value
     *  compiles nothing. A mask copy is judged by the mask's values. Each key
     *  must name a uniform the stage or one of its passes declares, and each
     *  value must fit its type, or the stage is refused. An array uniform takes
     *  all of its numbers, flattened, and is compared element by element (since
     *  3.2.9; older builds refuse the stage). A `derived` uniform is judged by
     *  the value derived for the frame, so a rule that a few fixed values can't
     *  state can be a derived flag: `{ active: 0 }`.
     *
     *  The stage must render exactly as without it while dormant. The rule is
     *  ignored, with a warning, where leaving the stage out changes the frame
     *  anyway: geometry stages, noise-reduction stages (one keeps the built-in
     *  denoiser out), display stages without `space` (version 2 clips their
     *  input), stages that `produce` values others consume, and stages that
     *  `patch` the source. Basic's tone block (the default shoulder and the
     *  camera-match lift) must never declare it either. Needs Safelight 3.2.1;
     *  older builds ignore it. */
    dormantWhen?: Readonly<Record<string, UniformValue>>;
    /** A view aid, such as a focus or exposure overlay: the stage runs only in
     *  the frames the live Develop view shows. Exports, thumbnails, headless
     *  renders, captures (unless `asShown`), probes and the histogram draw the
     *  photo without it, whatever the bag holds. Drive it with
     *  `api.develop.setViewValues`, so nothing of it reaches the edit. Refused
     *  on geometry stages, on stages that `produce` values and with `mask`.
     *  Needs Safelight 3.2.4; older builds draw the stage everywhere. */
    viewOnly?: boolean;
    /** The display transform (a PipelineContribution id) this stage belongs to:
     *  it runs only in frames of photos that render with that transform, in the
     *  live view, thumbnails, exports and headless renders alike, and every
     *  other photo draws without it whatever its bag holds. For a stage that
     *  carries a transform's look, so registering it never reaches photos that
     *  render with another. Refused on geometry stages and on stages that
     *  `produce` values. Needs Safelight 3.2.7; older builds draw the stage
     *  everywhere. */
    transform?: string;
    /** For a stage in the decode or noise-reduction phase: its result keeps the
     *  photo's own fine detail in place, as a chromatic-aberration or flat-field
     *  correction does. With Dynamic render resolution, Develop then goes on
     *  adding the full-size photo's detail to the zoomed-in view while the stage
     *  is at work. Without it the detail is left off for that photo, because it
     *  would put back what a denoiser or a moiré filter removed. Leave it out
     *  for any stage that smooths or removes detail. Needs Safelight 3.2.4;
     *  older builds ignore it. */
    keepsDetail?: boolean;
    /** The stage's passes and inline glsl are correct when run on a crop of the
     *  photo: they take photo positions from `sourceUv()` and read `uSourceSize`
     *  only as a density, never as the photo's size (that is
     *  `uSourceSize / uPassRect.zw`), and the inline reads its result only as
     *  `stageResult` or `stageResult4`. Zoomed in past the photo's held size on a
     *  RAW, Develop then runs the stage on a window of the photo's own pixels
     *  once the view settles, as an export renders it; give each pass its
     *  `reach`. A stage at work without it keeps the view on the held size.
     *  Needs Safelight 3.2.9; older builds ignore it. */
    windowSafe?: boolean;
    /** For a geometry stage: it draws the places past the photo's edge, such as
     *  the corners a straighten leaves blank, from inside the photo. It runs
     *  after every other geometry stage. While it is on it sets
     *  `slFilled = true` in every pixel, and moves `srcUv` back inside the photo
     *  where that lies past an edge; a pixel it leaves outside stays blank. The
     *  copy develops with its own place in the photo, passes included, but
     *  masks measure it from where the pixel is, which any stage reads as
     *  `slPlaceUv`. Zoomed in, a view that shows past an edge keeps the size
     *  Develop holds while the stage is at work, so copy and photo are as sharp.
     *  Needs Safelight 3.3.1; older builds leave those places blank. */
    fillsFrame?: boolean;
    /** The stage's passes redraw the photo's source, ahead of Heal and everything
     *  after it: what their last draw leaves stands in for the decoded photo, for
     *  the develop frame, every other stage's passes, the masks, thumbnails and
     *  exports alike. For a tool that takes something out of the photo, so no
     *  blur, sharpening or mask still sees it. Such a stage has no inline glsl
     *  (`glsl: ""`), and its passes differ from others':
     *  - `c`, `readPrev` and `readSource` give the source's values as they are
     *    stored, and `c` is stored back the same way. `uSrcLinear` is true when they
     *    are proportional to light, as a RAW's are, with whites above 1 and
     *    colours below 0 kept; false when they are display-encoded, as a JPEG's are.
     *    A pixel the pass leaves as it was stays exactly the photo's.
     *  - They draw at the size the source is held at: Develop's render resolution,
     *    a thumbnail's, or the full size in an export. Work in shares of the photo,
     *    or measure with `1.0 / uTexel`.
     *  - `vUv` and `readPrev`'s places run from the photo's top left, uncropped.
     *  The phase must be "decode". Stages that set this run in their usual order,
     *  each on what the one before it left. While one is at work, a zoomed-in
     *  view stays at the size Develop holds, as it does under Heal. Give
     *  `dormantWhen`, or the copy is made for every photo. Needs passes; refused
     *  with `mask`, `space`, `produces`, `consumes`, `viewOnly`, `anchor`, `reads:
     *  "current"` and with passes that `keep`, name a `region` or call `fetchInput`
     *  or `readDecoded`. `api.develop.readSource` reads what they leave. Needs
     *  Safelight 3.4.1; older builds run the passes and throw the result away. */
    redrawsSource?: boolean;
    /** For a stage with passes that read a pixel's neighbourhood (a blur, a local
     *  contrast): how its result carries on past the photo's edge, where a
     *  `fillsFrame` stage draws a copy. The passes run on the photo alone, so the
     *  copy's result is that of the place it was copied from, which need not meet
     *  the photo's at the edge: a line shows. With this, the inline's
     *  `stageResult` in the copy meets the photo's. See EdgeResult. Changes
     *  nothing in a frame no stage fills. Needs Safelight 3.3.1; older builds
     *  ignore it. */
    edgeResult?: EdgeResult;
    /** The stage needs the decode as the sensor recorded it, as a film negative
     *  inversion does to read the film's densities. While the stage is at work
     *  on a photo (its `dormantWhen` doesn't hold), the photo renders without
     *  the baseline tone, the camera baseline after it (the refit, the camera
     *  exposure and the camera match's Shadows lift) and channel
     *  reconstruction: in Develop, thumbnails, exports and captures alike, and
     *  in every stage's passes. At rest, nothing changes. Needs `dormantWhen`
     *  (registration refuses the stage without it). Only RAW photos carry a
     *  baseline; other photos render as before. Needs Safelight 3.2.6; older
     *  builds ignore it. */
    plainSource?: boolean;
    /** How this stage's params behave in presets. "global" (the default) is a
     *  look that applies to any photo — e.g. a film sim or a curve — so it is
     *  offered when saving a preset and pre-selected when changed. "per-image" is
     *  tied to one photo's content — spatial tools like warp, heal or red-eye —
     *  so it is excluded from presets by default and only surfaced under the Save
     *  dialogue's "Show all". Omit for ordinary global adjustments. */
    presetScope?: "global" | "per-image";
    /** Bag keys of this stage that aren't uniforms but belong to its edit (a
     *  table the stage's variants are made from): relative to the stage, or
     *  qualified `{stageId}.{key}` as a uniform's is. A preset carries them with
     *  the stage's params, and the stage's row in Save Preset and the
     *  extension-side Copy Settings lists counts one present in the bag as a
     *  change. Paste and the whole-bag paths already keep unknown keys. Needs
     *  Safelight 3.2.8. A key that is also one of the stage's uniforms, inline
     *  or in a pass, is that param: listed once, and a change only off its
     *  default (Needs Safelight 3.2.9). A key given as a DataKeyDeclaration is
     *  described as a uniform is, so History, readouts and `slu` name it and
     *  show it in its control's units (3.2.10). */
    dataKeys?: (string | DataKeyDeclaration)[];
    /** Opt into full-information values. Omitted, a stage before the display
     *  transform gets `lin` as linear Rec.709 (signed, unclamped; from the
     *  scene-linear phase on, the core shoulder has compressed its highlights
     *  wherever that runs, see `skipToneShoulder`) and one after
     *  it gets `c` display-encoded and clamped to [0, 1], bar the offset
     *  Sharpening adds after a version 1 photo's last clamp (a mask covering a
     *  pixel in part mixes it through). Set, the stage gets its variable in this
     *  encoding and these primaries. After the display transform that is `c` as
     *  the core's display tools leave it: on a version 2 photo unclamped until a
     *  tool in use that needs [0, 1] or an earlier stage without `space` clips it
     *  (Effects' Vignette and Grain don't clip from line 2); on a version 1 photo with the
     *  old core's clamps. Ignored on geometry stages, which run before the image
     *  is sampled (registration warns). Details in docs/dev/api/contributions.md:
     *  "Values a stage sees: space" and "Process versions". */
    space?: StageSpace;
    /** What the stage's passes read first. "source" (the default) is the decoded
     *  image. "current" is the image as edited up to this stage, drawn into a
     *  float texture before the passes run; effects and output-encode stages
     *  read it as of the end of display-adjust. Ignored without `passes` and on
     *  geometry stages. */
    reads?: "source" | "current";
    /** With `reads: "current"`, the first process version whose photos this
     *  stage reads the current image on: a whole number, 1 (every version) by
     *  default. On older versions it reads the source, as a "source" reader
     *  does, with no extra draw, and its passes don't rerun for upstream edits.
     *  For a stage that changed what it reads and keeps older photos' look.
     *  Since 3.2.0. */
    readsCurrentFrom?: number;
    /** Ids of the stages this one runs after, even against priority: a soft
     *  dependency inside the phase. An id that isn't registered, or sits in another
     *  phase (a phase boundary always wins), is ignored. Stages that name each other
     *  in a cycle lose the entries between them and nothing else, with a warning.
     *  A value that isn't a list of ids is ignored, with a warning at registration.
     *  Older builds ignore it. */
    after?: string[];
    /** For Safelight's own stages: the stage's uniform values (and photo
     *  textures) for a set of params, keyed by uniform or texture `key`. Runs in
     *  the window whenever the params or the extension's settings change; the
     *  values travel with the params to whichever renderer draws them, the live
     *  view's, a probe's, a thumbnail's or an export's, so each draws its own
     *  params' values. Keys that aren't the stage's are dropped. Never sent to the
     *  render worker. Ignored, with a warning, on any other extension's stage. */
    derive?(params: DevelopParams, ctx: StageDeriveContext): Record<string, StageValue | StageTextureData | StageAtlasItem[]>;
    /** Works out the stage's `derived` uniforms (UniformDeclaration.derived)
     *  from its other values, for any extension's stage. `values` holds every
     *  other uniform the stage and its passes declare, by key, as the uniform
     *  binds it: the bag's value when it fits the uniform's type (an array
     *  uniform's numbers flattened), else its default. Return a value of its
     *  type for each derived uniform, by key; one missing or that doesn't fit
     *  takes the uniform's default, with a warning.
     *
     *  It runs in the window wherever a frame's bag is made: the live view,
     *  captures and probes, thumbnails, exports and headless renders, and once
     *  for each mask copy with the mask's values. Keep it a quick, pure function
     *  of `values`: it runs again only when they change, and its results are
     *  shared by every photo with the same values, so it is handed no photo
     *  size (a pass reach that grows with the photo counts in PassReachKey
     *  `unit: "longEdge"`). A throw gives every
     *  derived uniform its default for that frame, and after a few the
     *  extension's row says it is off. Needs Safelight 3.2.9. */
    deriveUniforms?(values: Readonly<Record<string, UniformValue>>): Record<string, UniformValue>;
    /** Works out the stage's `computed` uniforms (UniformDeclaration.computed)
     *  for a photo rendered outside Develop. It runs for every such render:
     *  grid thumbnails, the Library histogram, exports, batch exports and
     *  `api.export.renderPhotos`, `api.develop.renderPhotoFrame` and
     *  `renderPhotoFloatFrame` frames, and `slu` frames. Such a photo holds only
     *  what was stored when it was last open, so one never opened has none, and
     *  one pasted onto or given a preset holds its old ones. Return the values by
     *  uniform key, inline or in a pass, as you would write them for the open
     *  photo; return null to draw what the photo has stored. Keys that aren't the
     *  stage's computed uniforms, and values that don't fit their type, are
     *  dropped with a warning, as is everything after a throw or a rejection,
     *  or an answer later than 30 s.
     *
     *  It runs once per photo per render, before the photo is drawn. Every stage
     *  of a render is handed the same `input` for a photo, so stages that share a
     *  result (one lens profile behind several stages) can keep it, keyed by the
     *  input. A render of the same photo that it begins through your `api` draws
     *  the bag it is handed without asking again. Nothing it returns is stored, and the photo open in
     *  Develop draws the values its extension works out there instead, except in
     *  an `slu` frame. Needs Safelight 3.2.10; older builds ignore it. */
    computeUniforms?(input: ComputeUniformsInput): Record<string, UniformValue> | null | undefined | Promise<Record<string, UniformValue> | null | undefined>;
}

/** What a stage's computeUniforms is handed for one photo. Needs Safelight 3.2.10. */
export interface ComputeUniformsInput {
    photo: CatalogPhoto;
    /** The bag the render draws: the photo's stored bag at its history cursor,
     *  or the one handed to `renderPhotoFrame`, your own keys (a mode, a picked
     *  profile) among it. */
    paramBag: Readonly<Record<string, unknown>>;
    /** The decoded photo's size in pixels, as Develop's `sourceSize.fullWidth`
     *  and `fullHeight` give it for the open photo; the photo's size as the
     *  catalogue holds it for a render drawn from a source it already holds. */
    sourceSize: {
        width: number;
        height: number;
    };
    /** The native-resolution centre of the decode, as `api.develop.readSourceSample`
     *  answers for the open photo, or null where the render has none (a non-RAW
     *  photo, a camera preview drawn in the RAW's place). Read once per photo,
     *  however many stages ask; a render that holds no decode reads one only
     *  when this is called. */
    readSourceSample(): Promise<SourceSample | null>;
}

/** Subscribe to catalogue lifecycle events. Lets an extension own a side concern
 *  (e.g. XMP sidecars) without core knowing about it. All handlers are async and
 *  awaited; a throwing handler is logged and skipped so one extension can't break
 *  a save or an import. */
export interface CatalogHooksContribution {
    /** Globally unique, e.g. "my-ext.xmp". */
    id: string;
    /** Called for each newly discovered photo during a project scan. Return a
     *  partial CatalogPhoto to merge onto the record (e.g. rating/label/keywords
     *  read from a sidecar). Later handlers' fields win, matching the old
     *  single-XMP precedence over the SafeLight sidecar. */
    onPhotoImport?(ctx: {
        photo: CatalogPhoto;
        dir: FileSystemDirectoryHandle;
        fileName: string;
    }): Promise<Partial<CatalogPhoto> | void>;
    /** Called after one or more photos' metadata (rating/label/flag/keywords)
     *  is committed. `getEditState` lazily fetches a photo's edit stack. */
    onMetadataChange?(ctx: {
        photos: CatalogPhoto[];
        getEditState(id: string): Promise<EditState | null>;
    }): Promise<void>;
    /** Called after a develop edit is committed to history. */
    onEditCommit?(ctx: {
        photo: CatalogPhoto;
        editState: EditState;
    }): Promise<void>;
    /** Called when a photo is removed from the catalogue. When several photos are
     *  removed at once, up to eight may be handled concurrently. */
    onPhotoRemove?(ctx: {
        photo: CatalogPhoto;
        dir: FileSystemDirectoryHandle;
        fileName: string;
    }): Promise<void>;
}

/** Teach the Presets panel to import preset files from other apps. The panel's
 *  Import picker offers each registered importer's file extensions; a matching
 *  file is routed to `parse`. */
export interface PresetImporterContribution {
    /** Globally unique, e.g. "my-ext.lightroom". */
    id: string;
    /** Shown in the import picker, e.g. "Lightroom preset (.xmp)". */
    label: string;
    /** File extensions handled, lowercase with leading dot, e.g. [".xmp"]. */
    extensions: string[];
    /** Parse a chosen file into a named set of develop params, or null if the
     *  file isn't a recognizable preset of this kind. Null or empty params make
     *  the panel report that no develop settings were found; a throw, or not
     *  finishing within 15 seconds, reports a failed import with the reason. */
    parse(file: File): Promise<{
        name: string;
        params: Partial<DevelopParams>;
    } | null>;
}

/** A keyboard shortcut contributed by an extension. The action appears in
 *  Preferences ▸ Shortcuts and can be rebound by the user like any built-in. */
export interface KeyActionContribution {
    /** Unique action id, e.g. "my-ext.invert-colors". */
    id: string;
    label: string;
    category?: "General" | "Develop" | "Library";
    /** Default key combo in SafeLight combo format, e.g. "Ctrl+Shift+I". */
    defaultCombo: string;
    /** How the keys are taken. `"press"`, the default, calls `handler` on every
     *  keydown, key repeat included. `"hold"` calls it once a press, for
     *  something shown while the key is down, such as the original photo:
     *  `onRelease` ends it. `"wheel"` is a roll of the mouse wheel, with
     *  modifiers ("Alt+Wheel"), which Preferences ▸ Shortcuts records as a roll;
     *  core never calls its `handler`, so read your own wheel events with
     *  `api.keybindings.matches`. Needs Safelight 3.2.9. */
    kind?: "press" | "hold" | "wheel";
    /** Called when the combo fires (or the user's rebind of it fires). */
    handler(): void;
    /** Called once when the key that called `handler` comes up, also after a
     *  run of key repeats, or when the key-up can't come: the window loses
     *  focus or is hidden, or you unregister the action. Every press is
     *  matched by one call, so a held state can't stick. Needs Safelight
     *  3.2.9. */
    onRelease?(): void;
    /** Whether the action can run now, asked each time the command palette
     *  opens: false greys it out there. A press of the keys calls `handler`
     *  either way. Every `"press"` action is in the palette, one with no keys
     *  (`defaultCombo: ""`) too. Needs Safelight 3.4.0. */
    enabled?(): boolean;
}

/** An action in `api.keybindings.list()`. Earlier versions list only the
 *  built-ins, without `kind`. Needs Safelight 3.2.9. */
export interface KeybindingInfo {
    id: string;
    label: string;
    category: "General" | "Develop" | "Library";
    /** The live combo, the person's rebind applied; "" when unbound. */
    combo: string;
    kind: "press" | "hold" | "wheel";
    /** The extension that registered the action; unset for Safelight's own. */
    extensionId?: string;
}

/** A predicate applied as an extra AND step in the Library grid's
 *  visible-photos derivation. Core stays blind to *why* a photo is hidden — the
 *  extension owns the matching logic and re-registers (same id, fresh `test`)
 *  whenever its query changes. */
export interface GridFilterContribution {
    /** Globally unique, e.g. "my-ext.search". */
    id: string;
    /** Return false to hide the photo from the grid (and from culling nav). */
    test(photo: CatalogPhoto): boolean;
    /** The photo fields `test` reads, by their top-level name ("keywords",
     *  "exif"). Declared, the grid is filtered and sorted again only when one of
     *  them changes on some photo, or the filter is registered again; `[]` for a
     *  test that reads none, such as one that passes every photo while its filter
     *  is off. Left out, every change to any photo runs the filter again. */
    reads?: readonly (keyof CatalogPhoto)[];
    /** Set when `test` calls api.catalog.editedAt: edit times are no photo field,
     *  so `reads` can't name them, and the grid is filtered again each time an
     *  edit is stored only while this is set. Needs Safelight 3.2.6. */
    readsEdits?: boolean;
    /** Invoked by the Library "Clear filters" action so search clears too.
     *  While `test` hides any photo, api.library.isFilterActive is true, so
     *  "Clear filters" is offered for this filter alone (Needs Safelight
     *  3.2.9). */
    onClear?(): void;
}

/** An extra sort order offered in the Library sort dropdown. The comparator is
 *  ascending; the toolbar's direction toggle flips it. */
export interface LibrarySortContribution {
    /** Globally unique, also the persisted sort id, e.g. "my-ext.camera". */
    id: string;
    /** Shown in the sort dropdown. */
    label: string;
    /** Ascending comparator over two photos (return <0, 0, >0). */
    compare(a: CatalogPhoto, b: CatalogPhoto): number;
    /** The photo fields `compare` reads, by their top-level name ("exif",
     *  "rating"). Declared, the grid is sorted again only when one of them changes
     *  on some photo; left out, every change to any photo sorts it again. */
    reads?: readonly (keyof CatalogPhoto)[];
    /** Set when `compare` calls api.catalog.editedAt, as for a grid filter's
     *  `readsEdits`. Needs Safelight 3.2.6. */
    readsEdits?: boolean;
}

/** The group a photo belongs to. */
export interface LibraryPhotoGroup {
    /** The same for every photo of the group. Groups come in the order of their
     *  ids, with the numbers in them read as numbers, so give a date's as
     *  "2026-12-30". */
    id: string;
    /** The heading over the group's photos. */
    label: string;
}

/** A way to gather the Library's photos into groups, in force while
 *  useUIStore's `groupBy` is its id. Photos keep the sort's order inside their
 *  group, and an expanded stack stays whole in its cover's group. Needs
 *  Safelight 3.3.1. */
export interface LibraryGroupingContribution {
    /** Globally unique, also the persisted choice, e.g. "my-ext.month". */
    id: string;
    /** Names the grouping where it is picked, e.g. "Month". */
    label: string;
    /** The photo's group, or null when the photo doesn't have the information:
     *  those come last, under Unknown. `stacked` (3.4.0) says whether the photo
     *  shows as part of a stack, collapsed or expanded; its `stackId` alone
     *  doesn't, since a filter can leave a stack one photo. A stack is asked for
     *  once, by its cover. Core keeps the answers until the photo's record changes,
     *  so read nothing but the photo and `stacked`; register again when something
     *  else you use changes, such as the language of the labels. */
    groupOf(photo: CatalogPhoto, stacked: boolean): LibraryPhotoGroup | null;
    /** Keep the groups ascending whichever way the photos are sorted, as names
     *  read A to Z. Left out, the toolbar's direction turns the groups too. */
    alwaysAscending?: boolean;
    /** Keep the groups in the order of their first photos, so that the sort orders
     *  them too, in place of the order of their ids. Needs Safelight 3.4.0. */
    inPhotoOrder?: boolean;
    /** The heading over the photos groupOf gives null for, in place of Unknown,
     *  e.g. "Not stacked". Needs Safelight 3.4.0. */
    ungroupedLabel?: string;
}

/** An item appended to the Library grid's right-click context menu. Core groups
 *  extension items below its built-in actions (Open, Rename, …) behind a
 *  separator. `ids` are the targeted photos: the right-clicked photo, or the
 *  whole current selection when the right-clicked photo is part of it (the same
 *  targeting the built-in items use). */
export interface GridMenuItemContribution {
    /** Globally unique, e.g. "my-ext.virtual-copy". */
    id: string;
    /** Menu label. A function receives the targeted ids so the label can vary
     *  (e.g. add a "(3)" count for a multi-selection). */
    label: string | ((ids: string[]) => string);
    /** Sort position among extension items (lower = earlier). Default 100. */
    order?: number;
    /** Render in the red "danger" colour (e.g. a destructive action). */
    danger?: boolean;
    /** Return false to show the item greyed-out for the current target. */
    enabled?: (ids: string[]) => boolean;
    /** Invoked with the targeted photo ids when the item is chosen. */
    onClick: (ids: string[]) => void;
}

/** Named regions of core UI an extension may render into. "library-subbar" is a
 *  full-width bar directly below the Library toolbar (only rendered when an
 *  extension contributes to it). "develop-toolbar" sits in the Develop status
 *  bar (left of the zoom controls); "develop-canvas-overlay" is a click-through
 *  layer covering the Develop canvas, aligned via `api.develop`.
 *  "develop-canvas-beside" sits beside the Develop canvas while a photo is
 *  open, such as a reference photo to edit against: the canvas shrinks to the
 *  room the contribution leaves. They share a row, the contribution on the
 *  left; a contribution whose root element has `data-canvas-beside="above"`
 *  stacks them in a column instead, the contribution on top. Size the root
 *  with a flex basis, such as `flex: "0 0 50%"`. Needs Safelight 3.2.8. */
export type SlotName = "welcome-background" | "welcome-toolbar" | "library-toolbar" | "library-subbar" | "develop-toolbar" | "develop-canvas-overlay" | "develop-canvas-beside" | "develop-detail" | "develop-photo-metadata";

export interface SlotContribution {
    /** Globally unique, e.g. "my-ext.search-bar". */
    id: string;
    slot: SlotName;
    component: ComponentType;
    /** Sort position within the slot (lower = earlier). Default 100. */
    order?: number;
}

export interface ThumbnailBadgeProps {
    /** The photo the cell shows. */
    photo: CatalogPhoto;
}

/** A badge in the top-right corner of every Library grid and Filmstrip
 *  thumbnail, beside the flag, such as a duplicate, collection or location
 *  marker. `component` draws it for one photo, or returns null for a photo it
 *  doesn't mark; draw it with `api.components.ThumbnailBadge` so it looks like
 *  core's own. It renders once per visible cell, so keep it cheap, and read
 *  your own state through a hook to redraw when that changes. Re-registering
 *  the same id replaces it; disabling the extension removes it. Needs
 *  Safelight 3.2.6. */
export interface ThumbnailBadgeContribution {
    /** Globally unique, e.g. "my-ext.duplicate". */
    id: string;
    component: ComponentType<ThumbnailBadgeProps>;
    /** Place in the row, lower = further from the corner. Default 100; core's
     *  file type and flag sit nearest the corner. */
    order?: number;
}

/** A photo's picture as its thumbnail shows it: RGBA, top-down, sRGB, 8 bits a
 *  channel. */
export interface ThumbnailPicture {
    data: Uint8ClampedArray;
    width: number;
    height: number;
}

/** The edit a thumbnail shows. */
export interface ThumbnailEdit {
    params: DevelopParams;
    paramBag: Readonly<Record<string, unknown>>;
}

export interface ThumbnailFinisherContext {
    photo: CatalogPhoto;
    edit: ThumbnailEdit;
    /** Aborts when the result is no longer wanted: the photo's edit changed, the
     *  person is working in Develop (core asks again later), or the time is up.
     *  Stop the work then. */
    signal: AbortSignal;
}

/** Finishes the thumbnail of a photo whose look your extension makes outside
 *  the render stages, as an export processor does for an export, such as a
 *  filter run by a program. Core draws the thumbnail, hands it over once the
 *  edit has settled, and stores what comes back. Finishers run in registration
 *  order, each on what the one before returned, one photo at a time in the
 *  background. Re-registering the same id replaces it, and photos it failed on
 *  are tried again. Needs Safelight 3.4.0. */
export interface ThumbnailFinisherContribution {
    /** Globally unique, e.g. "my-ext.look". */
    id: string;
    /** What you would do to the thumbnail of a photo with `edit`, as any text, or
     *  null for a photo you leave alone, which then costs nothing. Two edits or
     *  two settings of yours with the same text get the same picture: put in it
     *  all your result depends on. A thumbnail finished under another text is
     *  drawn again when its photo is next edited or opened in Develop. Called
     *  often, so answer at once. */
    describe(edit: ThumbnailEdit): string | null;
    /** Change `picture.data` in place and return nothing, or return a picture,
     *  which may have another size (a frame): it is shown whole, scaled down to
     *  the thumbnail size when larger. Transparent pixels show as black. A throw,
     *  or not finishing within a minute, leaves the thumbnail without your part
     *  until the edit changes. */
    finish(picture: ThumbnailPicture, context: ThumbnailFinisherContext): Promise<ThumbnailPicture | void>;
}

/** An icon button in the main window's top bar, beside the built-in icons, e.g.
 *  to open an extension's own store. Re-registering the same id replaces it;
 *  disabling the extension removes it. Needs Safelight 3.2.6. */
export interface TopBarButtonContribution {
    /** Globally unique, e.g. "my-ext.store". */
    id: string;
    /** Tooltip and accessible name. */
    label: string;
    /** Inline `<svg…>` markup, drawn as a mask in the top bar's icon colour: its
     *  shapes give the icon, their own colours are ignored. Anything else (a URL)
     *  is refused at registration, with a warning. */
    svg: string;
    /** Called when the button is clicked. A throw is logged and the bar carries on. */
    onClick(): void;
    /** Sort position among extension buttons (lower = further left). Default 100. */
    order?: number;
}

/** A section in the top bar's Layout menu, below the layouts, such as a layout
 *  manager's own list. Needs Safelight 3.2.6. */
export interface LayoutMenuContribution {
    /** Globally unique, e.g. "my-ext.layouts". */
    id: string;
    /** The section's content. Call `close` once an item is chosen, to close the
     *  menu as the built-in items do. */
    component: ComponentType<{
        close: () => void;
    }>;
    /** Leave out the menu's own list of saved layouts and its "Manage layouts…"
     *  item, for a section that lists and manages them itself. Custom and the
     *  registered layouts stay. They come back when the extension stops. */
    replacesSavedLayouts?: boolean;
    /** Sort position among the sections (lower = higher up). Default 100. */
    order?: number;
}

/** A window-style pop-up an extension opens over the app, drawn like the
 *  Extensions window: a dimmed backdrop, a titlebar to drag it by, and a close
 *  button; Esc and a click outside close it. Needs Safelight 3.2.6. */
export interface WindowContribution {
    /** Globally unique, e.g. "gmic.store". */
    id: string;
    /** The titlebar's text. */
    title: string;
    /** The window's content. It fills the window below the titlebar and manages its own scrolling. */
    component: ComponentType;
    /** Offer Maximize/Restore beside the close button, as the Extensions window does. */
    maximizable?: boolean;
}

/** Identity of the panel a global header accessory is decorating. */
export interface PanelHeaderContext {
    panelId: string;
    /** As the header shows it, in the interface's language. */
    title: string;
    /** As its extension registered it, in English: for text that is saved, such
     *  as an Undo step's name. Needs Safelight 3.2.11. */
    registeredTitle: string;
    /** Dock module the panel defaults into, if known. */
    module?: ModuleId;
    /** The extension that registered the panel ("host"/"core.*" for built-ins). */
    extensionId: string;
    /** True when the develop renderer can preview this panel's effect off — i.e.
     *  it governs core adjustments, declares `ownsBag`, or its extension owns a
     *  GPU stage. False for
     *  panels with no image effect (Histogram, Edit, Presets), so a preview eye can
     *  hide itself there. */
    previewable: boolean;
    /** True when core draws the panel's own on/off switch in its header
     *  (PanelContribution.switch), so an accessory offering an on/off of its own
     *  can leave that panel out. Needs Safelight 3.2.10. */
    hasSwitch: boolean;
    /** In 3.2.11 only, the tone mapper a photo drew with while a tone-mapper
     *  panel was previewed off. Null from 3.2.12. From 3.3.0 such a panel
     *  previews off as the photo without its tone mapper, drawn with the default
     *  display transform from Preferences.
     *  @deprecated Always null. */
    offTransform: string | null;
}

/** A control rendered in EVERY panel's dock header (to the left of the title),
 *  in addition to that panel's own headerAccessory. One component decorates all
 *  panels — it receives each panel's identity via props and returns null to
 *  render nothing for a given panel. Lets an extension add a uniform per-panel
 *  affordance (e.g. a preview-off eye) without core knowing about it. Must
 *  handle its own pointer events; the header ignores pointerdowns on buttons so
 *  it won't start a panel drag. */
export interface PanelHeaderAccessoryContribution {
    /** Globally unique, e.g. "my-ext.eye". */
    id: string;
    component: ComponentType<PanelHeaderContext>;
    /** Sort position among header accessories (lower = earlier). Default 100. */
    order?: number;
}

/** A named cursor an extension contributes. Supply either `css` (a native CSS
 *  cursor value, e.g. "crosshair") OR `image` (inline `<svg…>` markup or an
 *  image/data URL) with an optional hotspot. Reference it by `id` from
 *  `api.develop.setCanvasCursor`. Note: image cursors cap at ~128×128 px and an
 *  image URL is subject to the app CSP (inline SVG is encoded to a data URL and
 *  always allowed). The `fallback` keyword is shown if the image can't load. */
export interface CursorContribution {
    /** Globally unique, e.g. "my-ext.measure". */
    id: string;
    css?: string;
    image?: string;
    hotspotX?: number;
    hotspotY?: number;
    fallback?: string;
}

/** A stylesheet applied to every app window after the core styles, e.g. to
 *  restyle the input controls through the documented `sl-*` styling hooks.
 *  Extension rules are unlayered, so they win over Tailwind utility classes at
 *  equal or lower specificity without `!important`; inline styles still win.
 *  `@import` is refused (the sheet is left empty). Re-registering the same id
 *  replaces the CSS; disabling the extension removes the sheet. */
export interface StylesheetContribution {
    /** Globally unique, e.g. "my-ext.controls". */
    id: string;
    /** Plain CSS. */
    css: string;
}

// src/extensions/api/scoped-api.ts

export interface SafelightAPI {
    version: 1;
    extensionId: string;
    /** The URL of one of your own files, `path` from your folder (the one
     *  safelight.json is in, e.g. "dist/runtime.wasm"), cache-busted by your
     *  version: for a worker, a WebAssembly binary or a model your bundle loads.
     *  import.meta.url is undefined in an extension's module, and the same URL
     *  serves a Developer Tools dev-folder copy. Needs Safelight 3.2.8. */
    assetUrl(path: string): string;
    /** The app's React instance — plugins must use this, not their own copy. */
    react: typeof import("react");
    registerPanel(c: PanelContribution): void;
    /** Remove a panel this extension registered (by id), e.g. one per installed
     *  filter when that filter is uninstalled. It goes the way a disabled
     *  extension's panel does: saved layouts keep its place, so registering it
     *  again puts it back there, and a held preview-off eye on it lets go.
     *  Another extension's id is refused with a warning. Needs Safelight 3.2.6. */
    unregisterPanel(id: string): void;
    registerTheme(c: ThemeContribution): void;
    registerLayout(c: LayoutContribution): void;
    /** Register a top-level module (a tab beside Library and Develop). */
    registerModule(c: ModuleContribution): void;
    registerSliderIcon(c: SliderIconContribution): void;
    /** Register a render pipeline (display transform / tone mapper). */
    registerPipeline(c: PipelineContribution): void;
    /** Register a GPU processing stage. The stage's GLSL fragment is compiled
     *  into the single-pass develop shader at registration time. Re-registering
     *  the same id replaces it (and its params); disabling the extension removes
     *  it. The shader recompiles on any such change. */
    registerProcessingStage(c: ProcessingStageContribution): void;
    /** Remove a single processing stage this extension registered (by id), e.g.
     *  to turn a feature off without disabling the whole extension. */
    unregisterProcessingStage(id: string): void;
    /** Supply (or clear, with null) the pixel data for a processing stage's
     *  declared texture — e.g. a baked LUT atlas. Bound to the stage's sampler
     *  (named by the texture's `key`) on every frame; re-call with a bumped
     *  `version` to swap the data without recompiling the shader. Disabling,
     *  updating or reloading the extension drops its stages' textures and frees
     *  their GPU copies, so supply them from `activate`, not only from module
     *  top-level code (a re-enabled extension's module is not re-run).
     *  `variant` (1 to 64 letters, digits, `-` or `_`) files the data as one of
     *  the texture's variants instead: a photo whose param bag holds that name
     *  under "{stageId}.{key}" draws with it, in the live view, thumbnails and
     *  exports alike, and one naming a variant with no data draws with opaque
     *  black. Clear each variant by name. Needs Safelight 3.2.4. */
    setStageTexture(stageId: string, key: string, tex: StageTextureData | null, variant?: string): void;
    /** Make the variants of a stage texture on demand instead of supplying each:
     *  `provide(variant)` resolves with the data of the variant a frame's param
     *  bag names (as setStageTexture takes it), or null when there is none, and
     *  the frame then draws without it. Safelight asks when a frame first needs a
     *  variant it doesn't hold, once however many frames need it. Exports and
     *  headless renders wait for it, and one that fails (or takes over 30 s)
     *  fails that photo with your error's message; the live view never waits
     *  and draws again once it lands. What you provide counts against your
     *  stage textures' 256 MB, and the least recently drawn is let go to make
     *  room (never one the open photo or a frame in flight draws with), to be
     *  asked for again when needed. `signal` aborts once nothing needs the
     *  variant any more (one a drag passed by): skip work not started yet. Pass
     *  null to stop. Dropped with the
     *  extension. Needs Safelight 3.2.4.
     *
     *  `bag` is the full param bag of the frame that first asked for the variant
     *  (read-only), so a variant can be made from values that live in the bag. A
     *  variant is still made once per name: name it by content when you read the
     *  bag. A provider taking only (variant, signal) works as before. The bag
     *  argument needs Safelight 3.2.8.
     *
     *  With `options.exportCopies`, an export's frame asks for its own copy of
     *  each variant, `use.export` true, held apart from the one every other
     *  frame draws (`use.export` false): make the live view's quickly at the
     *  screen's size and the export's at full size. `use` and `options` need
     *  Safelight 3.2.10. */
    setStageTextureProvider(stageId: string, key: string, provide: ((variant: string, signal: AbortSignal, bag: Readonly<Record<string, unknown>>, use: StageVariantUse) => Promise<StageTextureData | null>) | null, options?: StageTextureProviderOptions): void;
    /** Let go of a variant made by setStageTextureProvider (every variant of the
     *  key when `variant` is left out), so it is asked for again when next
     *  needed: what it was made from changed or is gone. Needs Safelight 3.2.4. */
    dropStageTextureVariants(stageId: string, key: string, variant?: string): void;
    /** Have a variant made by setStageTextureProvider held before you put its
     *  name in the open photo's bag, so the live view never draws a frame
     *  without it (a slider drag that changes the variant, say). Resolves once
     *  it is held; rejects with the reason it couldn't be had. Needs Safelight
     *  3.2.4. */
    prepareStageTextureVariant(stageId: string, key: string, variant: string): Promise<void>;
    /** Register a keyboard shortcut; appears in Preferences ▸ Shortcuts. A
     *  default that is one of Safelight's own shortcuts gets no keys: Safelight
     *  keeps them until the person binds yours. Two extensions' defaults on the
     *  same keys go to an official or verified extension first, then to the one
     *  whose extension id sorts first, whichever loaded first, and the person is
     *  told once they have loaded. A combo the person bound comes before
     *  everything. Needs Safelight 3.2.10 for these rules; earlier, the first to
     *  register had the keys. */
    registerKeybinding(c: KeyActionContribution): void;
    /** Remove a shortcut this extension registered (by id), such as one for an
     *  item the person deleted. Their rebind of it is kept, so registering it
     *  again brings it back. Another extension's id is refused with a warning.
     *  Needs Safelight 3.2.6. */
    unregisterKeybinding(id: string): void;
    /** Add a section to the top bar's Layout menu, below the layouts.
     *  Re-registering the same id replaces it. Needs Safelight 3.2.6. */
    registerLayoutMenu(c: LayoutMenuContribution): void;
    /** Remove a Layout menu section this extension registered (by id). Another
     *  extension's id is refused with a warning. Needs Safelight 3.2.6. */
    unregisterLayoutMenu(id: string): void;
    /** Declare a settings dialogue (⚙ in the Extensions panel). */
    registerSettings(c: SettingsContribution): void;
    /** Register a post-export image processor. Processors run in registration
     *  order, each receiving the Blob from the previous step. Settings declared
     *  in `c.settings` appear as a collapsible section in the Export panel. */
    registerExportProcessor(c: ExportProcessorContribution): void;
    /** Contribute a filename template. Built-in variables are resolved by core;
     *  the template appears in the Export panel's filename template picker. */
    registerFilenameTemplate(c: FilenameTemplateContribution): void;
    /** Subscribe to catalogue lifecycle events (photo import / metadata change /
     *  edit commit / photo remove). Lets an extension own a side concern such as
     *  XMP sidecars without core depending on it. */
    registerCatalogHooks(c: CatalogHooksContribution): void;
    /** Teach the Presets panel to import preset files from other applications. */
    registerPresetImporter(c: PresetImporterContribution): void;
    /** Contribute a predicate that further narrows the Library grid (e.g. text or
     *  EXIF search). Re-register with the same id to update the predicate; the
     *  grid and culling navigation re-derive against it. */
    registerGridFilter(c: GridFilterContribution): void;
    /** Render a component into a named core UI slot (e.g. the Library toolbar). */
    registerSlot(c: SlotContribution): void;
    /** Remove a slot contribution this extension registered (by id). Lets a slot
     *  come and go with feature state — e.g. dropping develop-detail controls when
     *  a denoise method is "off" so the panel falls back to its built-in sliders. */
    unregisterSlot(id: string): void;
    /** Render a control in EVERY panel's dock header (e.g. a per-panel toggle).
     *  The component receives each panel's identity; return null to skip a panel. */
    registerPanelHeaderAccessory(c: PanelHeaderAccessoryContribution): void;
    /** Register a named cursor (a shared semantic token or a custom image) usable
     *  via api.develop.setCanvasCursor. Re-registering an id of your own replaces
     *  it. An id core already provides (such as "crop-rotate") or another
     *  extension holds is refused with a console warning: use the built-in token
     *  as it is, and leave restyling it to a cursor theme. */
    registerCursor(c: CursorContribution): void;
    /** Add a sort order to the Library toolbar's sort dropdown. */
    registerLibrarySort(c: LibrarySortContribution): void;
    /** Add a way to group the Library's photos, such as by month. It takes effect
     *  while `useUIStore`'s `groupBy` is its id, which a control of yours sets.
     *  Needs Safelight 3.3.1. */
    registerLibraryGrouping(c: LibraryGroupingContribution): void;
    /** Draw a badge in the corner of every Library grid and Filmstrip thumbnail
     *  (see ThumbnailBadgeContribution). Re-registering the same id replaces it. */
    registerThumbnailBadge(c: ThumbnailBadgeContribution): void;
    /** Remove a thumbnail badge this extension registered (by id). */
    unregisterThumbnailBadge(id: string): void;
    /** Finish the thumbnails of photos whose look you make outside the render
     *  stages (see ThumbnailFinisherContribution). Re-registering the same id
     *  replaces it. Needs Safelight 3.4.0. */
    registerThumbnailFinisher(c: ThumbnailFinisherContribution): void;
    /** Remove a thumbnail finisher this extension registered (by id). Thumbnails
     *  it finished stay until their photos are edited or opened in Develop. */
    unregisterThumbnailFinisher(id: string): void;
    /** Keep project data of yours that isn't in the catalogue (your collections,
     *  a keyword tree) in the open project's history: `read` gives its value for
     *  the open project as JSON, or null for none, when a commit is made, and
     *  `write` takes one back on a checkout of a whole commit or a merge (null:
     *  the commit had none). Kept as sections/<your id>/<id>.json. Returns the
     *  call that removes it. Needs Safelight 3.2.10. */
    registerHistorySection(section: HistorySection): () => void;
    /** Append an action to the Library grid's right-click context menu. Core
     *  passes the targeted photo ids (the right-clicked photo, or the whole
     *  selection if it's part of one). Re-registering the same id replaces it. */
    registerGridMenuItem(c: GridMenuItemContribution): void;
    /** Remove a menu item this extension registered (by id), such as one for an
     *  item the person deleted. Needs Safelight 3.3.1. */
    unregisterGridMenuItem(id: string): void;
    /** Apply a stylesheet in every app window, after the core styles — the way
     *  to restyle core controls (see the styling hooks in docs/dev/api/components.md).
     *  Re-registering the same id replaces its CSS. */
    registerStylesheet(c: StylesheetContribution): void;
    /** Remove a stylesheet this extension registered (by id). */
    unregisterStylesheet(id: string): void;
    /** Add an icon button to the main window's top bar, beside the built-in
     *  icons. Re-registering the same id replaces it. Needs Safelight 3.2.6. */
    registerTopBarButton(c: TopBarButtonContribution): void;
    /** Remove a top-bar button this extension registered (by id). Another
     *  extension's id is refused with a warning. Needs Safelight 3.2.6. */
    unregisterTopBarButton(id: string): void;
    /** Register a window-style pop-up, opened with `windows.open`. Re-registering
     *  the same id replaces it. Needs Safelight 3.2.6. */
    registerWindow(c: WindowContribution): void;
    /** Remove a window this extension registered (by id), closing it if open.
     *  Another extension's id is refused with a warning. Needs Safelight 3.2.6. */
    unregisterWindow(id: string): void;
    /** Open and close this extension's windows (registerWindow). One extension
     *  window is open at a time: opening one closes any other. Each window
     *  remembers Maximize for the session. Needs Safelight 3.2.6. */
    windows: {
        /** Open a window this extension registered. Another extension's id, or one
         *  nobody registered, is refused with a warning. */
        open(id: string): void;
        close(id: string): void;
        toggle(id: string): void;
        /** Whether window `id` is open now. Non-reactive. */
        isOpen(id: string): boolean;
        /** React hook: whether window `id` is open, re-rendering when that changes. */
        useOpen(id: string): boolean;
    };
    /** Persisted per-extension key/value settings. */
    settings: {
        get<T>(key: string, fallback: T): T;
        set(key: string, value: unknown): void;
        /** Fires when any of this extension's settings change (any window). */
        onChange(cb: (key: string, value: unknown) => void): () => void;
    };
    /** Your own translations. Declare `languages` in safelight.json and ship
     *  locales/<code>.json files of flat keys: text with {name} placeholders, or
     *  plural forms picked by a `count` value ({ "one": "{count} photo",
     *  "other": "{count} photos" }, with "=0"-style exact forms). They are read
     *  before activate runs, in the app's language, then your `fallback`, then
     *  English; a key none has is taken as English text, so messages can be
     *  keyed by their English. Text you register (panel
     *  titles, settings labels, shortcut names and the like) stays in English:
     *  Safelight looks it up in the same files under that English text and
     *  switches it with the language. Needs Safelight 3.2.11. */
    i18n: {
        /** `key` in the app's language, its placeholders filled from `values`. */
        t(key: string, values?: Readonly<Record<string, string | number>>): string;
        /** React hook: `t`, re-rendering the component when the language changes. */
        useT(): (key: string, values?: Readonly<Record<string, string | number>>) => string;
        /** The app's language as a BCP 47 code, e.g. "fr" or "zh-Hant". */
        language(): string;
        /** React hook: the app's language, re-rendering when it changes. */
        useLanguage(): string;
        /** Calls `listener` with the new language once your files for it are
         *  read, e.g. to redraw text drawn outside React, such as on a canvas.
         *  Returns the unsubscribe. */
        onChange(listener: (language: string) => void): () => void;
    };
    /** Reusable UI building blocks, typed with each core component's actual
     *  props, not as an opaque component bag. */
    components: {
        Panel: (props: PanelProps) => JSX.Element;
        Slider: (props: SliderProps) => JSX.Element;
        /** Markers on a graph strip, in the curve editors' look: black, grey and
         *  white points on a histogram, a focal range over the photo's depths. A
         *  press moves the nearest marker to the pointer; a `span` between two
         *  drags both. See MarkerStripProps. Needs Safelight 3.2.10. */
        MarkerStrip: (props: MarkerStripProps) => JSX.Element;
        Histogram: (props: HistogramProps) => JSX.Element;
        CurveEditor: (props: CurveEditorProps) => JSX.Element;
        /** A curve through nodes for a panel of your own, such as a hue curve or
         *  a noise profile, in the Tone Curve editor's look and with one set of
         *  gestures every node curve shares: drag a point to move it, drag
         *  elsewhere to add one, Ctrl+click to add one on the curve, right-click
         *  to remove one, Ctrl+right-click to put it back on the line (`baseline`,
         *  or the diagonal), double-click to call `onReset`. With Keyboard canvas
         *  editing on, the arrows nudge the selected point and Page Up and Page
         *  Down, Enter and Delete select, add and remove. `onChange` is live
         *  through a gesture and `onCommit` names the edit once it ends; a node's
         *  fields of your own come through, and `createNode` makes the ones a
         *  gesture adds. `evaluate` draws your stage's own curve, `periodic` wraps
         *  the ends of a hue axis, `paintBackground` and `paintOverlay` draw under
         *  and over it, and `axisGradient` is a strip that names the x axis.
         *  Needs Safelight 3.2.9. */
        NodeCurveEditor: typeof NodeCurveEditor;
        /** Curves over fixed bands for a panel of your own, such as a noise
         *  profile per wavelet scale or a gain per exposure octave, in the node
         *  curve editor's look. A drag pulls the active curve toward the pointer
         *  as far as `radius` reaches (a ring shows it; with `onRadiusChange` the
         *  wheel sets it), by a Gaussian of each band's distance, a `weight` of
         *  your own, or a `step` model of your own. The other curves are drawn
         *  faintly; `onActiveChange` lets hovering and T pick among the
         *  `pickable` ones. `onPositionsChange` adds a strip to move the inner
         *  bands, `readout` a row with the band's value to read and type,
         *  `labels` words on the plot's edges, `paintBackground` a backdrop such
         *  as a histogram. Double-click calls `onReset`. With Keyboard canvas
         *  editing on, Up and Down nudge the selected band. `onChange` is live
         *  through a gesture and `onCommit` names the edit once it ends. See
         *  BandCurveEditorProps. Needs Safelight 3.2.10. */
        BandCurveEditor: typeof BandCurveEditor;
        /** A hue and saturation wheel with a puck, its hue and saturation fields,
         *  and an optional `level` slider under it, such as a colour grade's
         *  brightness. Drag or click to set the colour (Shift for fine control),
         *  double-click to put the puck back at `defaultValue` (the centre), and
         *  the arrows step hue and saturation. A click waits a double-click's time
         *  before its `onCommit`, so a double-click's reset is one undo step. The
         *  disc is drawn through your `toRgb` at `lightness`, as ColourField draws,
         *  and the puck wears a gradient slider's marker, so the theme and input
         *  styling reach it. Needs Safelight 3.2.10. */
        ColourWheel: typeof ColourWheel;
        /** A square board of colour cells with points to drag, such as a
         *  split-tone's shadow and highlight tints on an a/b board: hover picks
         *  the point under the pointer and a drag moves it (Shift for fine
         *  control), double-click calls `onReset` with the picked point (or null),
         *  the arrows nudge it and Page Up and Page Down pick another. Points wear
         *  the colour wheel's puck; `tone` keeps one light or dark. Needs
         *  Safelight 3.2.10. */
        ColourPlane: typeof ColourPlane;
        Rating: typeof Rating;
        Thumbnail: MemoExoticComponent<(props: ThumbnailProps) => JSX.Element>;
        /** The Library's list-view row (thumbnail, name, flags, rating, dimensions,
         *  camera). Pass `compact` in a narrow container to drop the last two. */
        PhotoListRow: MemoExoticComponent<(props: PhotoListRowProps) => JSX.Element>;
        /** The right-click menu core surfaces use, placed at client `x`/`y` and
         *  kept in the viewport. Closes on an outside click, Escape, scroll, or
         *  choosing an item. */
        ContextMenu: (props: ContextMenuProps) => JSX.Element;
        /** The interface-scale control: − and + around the value, in 10% steps
         *  between 80% and 200%. */
        ScaleStepper: (props: ScaleStepperProps) => JSX.Element;
        /** The long-edge picker of the Export panel and Preferences ▸ Export:
         *  presets plus a custom pixel size, `null` for the original size. */
        ResolutionControl: typeof ResolutionControl;
        /** Mounts every component registered into a named core slot
         *  (registerSlot), in registration order; nothing when there are none. */
        Slot: MemoExoticComponent<(props: SlotProps) => JSX.Element>;
        /** Binds its children to mask `maskId`: a mask sub-panel's component
         *  (PanelContribution.mask) drawn inside reads and writes that mask through
         *  useMaskScope / useParamScope. Needs Safelight 3.2.0. */
        MaskScope: (props: MaskScopeProps) => JSX.Element | null;
        /** A panel's own on/off switch (PanelContribution.switch) as core draws
         *  it in the panel's dock header: put it in the `right` of a mask
         *  sub-panel's card Section, with `api.develop.usePanelSwitch(panelId)`,
         *  so it looks the same on the card. Draws nothing for null. Needs
         *  Safelight 3.2.10. */
        PanelSwitchButton: (props: PanelSwitchButtonProps) => JSX.Element | null;
        /** The body a panel's own switch governs, as the dock governs it: left
         *  out, or greyed out and out of reach, while the switch is off or held,
         *  as Preferences ▸ Interface ▸ Switched-off effects says. With null it
         *  shows its children as they are. Needs Safelight 3.2.10. */
        PanelSwitchBody: (props: PanelSwitchBodyProps) => JSX.Element | null;
        /** The virtualized grid the Library draws its cells with: fixed-size
         *  cells, only the visible rows mounted, `scrollToIndex` kept in view.
         *  `direction: "horizontal"` makes it a strip that scrolls across, such as
         *  a filmstrip in a bottom rail, and a cell size may be worked out from
         *  the grid's size, so thumbnails follow the rail (3.2.9). */
        VirtualGrid: typeof VirtualGrid;
        /** Develop's canvas area: the surround (theme shade, or the ISO grey under
         *  colour assessment), the active photo's canvas with every core overlay
         *  (the held canvas tool, extension overlays) and the photo's
         *  edit loaded as it opens. `empty` shows while no photo is open. Fills
         *  its container. */
        DevelopCanvas: (props: DevelopCanvasProps) => JSX.Element;
        /** The zoom readout and fit / 100% / step buttons for a DevelopCanvas
         *  sharing the same `zoom`. */
        ZoomControls: typeof ZoomControls;
        /** The canvas-surround shade picker. */
        SurroundControl: () => JSX.Element | null;
        /** The per-photo display transform (tone mapper) picker. */
        DisplayTransformControl: () => JSX.Element | null;
        /** The open photo's flag, rating, colour label and keyword count, each set
         *  with a click, then the "develop-photo-metadata" slot; nothing with no
         *  photo open. Sized for the Develop status bar. Needs Safelight 3.2.8. */
        PhotoMetadataControl: () => JSX.Element | null;
        /** "Update processing" for a photo stored with an older process version;
         *  nothing otherwise. */
        ProcessingUpdateControl: () => JSX.Element | null;
        /** The soft-proof toggle; nothing on a photo without the version 3 output. */
        ProofToggle: () => JSX.Element | null;
        /** The ISO 12646 colour-assessment toggle. */
        AssessmentToggle: () => JSX.Element;
        /** The eyedropper icon core's pickers show. */
        PickerIcon: typeof PickerIcon;
        /** The small "Auto" button of the develop panels (Auto Tone, Auto White
         *  Balance). */
        AutoButton: typeof AutoButton;
        /** The small marker core draws on thumbnails (edited, the file type), for a badge
         *  registered with registerThumbnailBadge. `title` is its tooltip. */
        ThumbnailBadge: typeof ThumbnailBadge;
        /** The shortcut of one action, as Preferences ▸ Shortcuts shows it: click,
         *  then press the new keys; Esc or a click elsewhere cancels, ↺ puts back
         *  the default. For an action you registered with registerKeybinding (or a
         *  built-in one). Needs Safelight 3.2.6. */
        ShortcutField: typeof ShortcutField;
        /** The extensions a saved layout switches, as Preferences ▸ Interface
         *  shows them under its Extensions button: whether picking the layout
         *  switches extensions, and a tick for each. The person sets them here;
         *  api.layouts.saved.save never does. Needs Safelight 3.2.6. */
        LayoutExtensionsEditor: typeof LayoutExtensionsEditor;
        /** Whether a saved layout keeps its extensions' versions (Off, Record,
         *  Lock) and the versions it recorded, as Preferences ▸ Interface shows
         *  them under its Versions button. The person sets the mode here; no
         *  extension can. Needs Safelight 3.2.10. */
        WorkspaceLockEditor: typeof WorkspaceLockEditor;
        /** Core's dialogue card, centred over the window it is rendered in, docked
         *  panel, floating panel or popped-out window alike, behind a dimmed
         *  backdrop: Esc and a press outside the card call `onClose` (the press
         *  only while `dismissOnBackdrop` is true, the default), Enter runs
         *  `onSubmit` unless a button, an open dropdown or a multi-line field has
         *  it (a closed dropdown leaves it, as a desktop dialogue does), Tab stays in
         *  the card and the app's shortcuts stand down while it is up. Render it
         *  while it should show. `title` names it and sets core's heading; `footer`
         *  holds the buttons. Needs Safelight 3.2.9. */
        Dialog: typeof Dialog;
        /** A small card of controls opened from a button, such as a toggle's
         *  options in the Develop status bar, on the surface core's menus wear.
         *  Render it with `open`; it opens against `anchor` (by default the
         *  element it is rendered in) on the side `placement` names, flips when
         *  that side lacks the room and keeps inside the window, and a panel's
         *  clipping can't trap it. Esc and a press outside the card and its
         *  anchor call `onClose`; a press in a menu opened from inside it, such
         *  as a Select's list, doesn't. Focus moves into it as it opens and back
         *  to the trigger when Esc closes it. Needs Safelight 3.2.9. */
        Popover: typeof Popover;
        /** A sentence or two about the open photo over the Develop canvas, in the
         *  card core's own canvas notices wear: centred at the top of the canvas,
         *  over a held canvas tool, and stacked under core's and other extensions'
         *  notices rather than over them, wherever under the canvas it is rendered.
         *  Render it from a "develop-canvas-overlay" component while it should
         *  show. `actions` are buttons after the message; `onDismiss` puts a ×
         *  at the end, after which stop rendering it. `role: "alert"` is for
         *  something that stops the edit being kept. Needs Safelight 3.2.9. */
        CanvasNotice: typeof CanvasNotice;
        /** A row of the top-bar Layout menu, for a section you add to it
         *  (registerLayoutMenu): a tick column, the label cut with an ellipsis and
         *  an optional `hint` at the end, such as the item's shortcut. With
         *  `checked` it is a checkbox item, announced as checked or not; without,
         *  an action. The menu's arrow keys and type-to-jump reach it, and it
         *  grows with Larger text, as core's own items do. Needs Safelight 3.2.9. */
        MenuItem: typeof MenuItem;
        /** The small heading over a group of Layout menu items; give it an `id`
         *  for the group's `aria-labelledby`. Needs Safelight 3.2.9. */
        MenuLabel: typeof MenuLabel;
        /** The divider between groups of Layout menu items. Needs Safelight 3.2.9. */
        MenuSeparator: typeof MenuSeparator;
        /** A name field in place of a Layout menu item, such as "Save workspace
         *  as…": it takes focus, Enter calls `onSubmit` with the name trimmed
         *  (never an empty one), and Escape or focus leaving it calls `onCancel`.
         *  The menu's keys and the app's Escape stand down while it is typed in,
         *  so a letter never jumps to an item and Escape leaves the menu open,
         *  with focus on the item that takes the field's place. Needs Safelight
         *  3.2.9. */
        MenuNameField: typeof MenuNameField;
    };
    /** Shared, theme-styled UI primitives handed to extensions — Button, Select,
     *  NumberInput, TextInput, TextArea, Toggle, SegmentedControl, Field, Section,
     *  Card, Badge, ProgressBar, LoadingDots, Skeleton, Row, Stack and the
     *  useDelayedFlag hook — plus `tokens` (canonical CSS-var
     *  strings). Authored in core (where Tailwind is scanned) and rendered inside
     *  the extension's own subtree, so they match the app. Prefer these over
     *  hand-rolled inline-styled controls. `confirmDialog` asks in the app's own
     *  dialogue card and resolves true on confirm; use it instead of
     *  `window.confirm`, which freezes the window's key handling in Electron. */
    ui: UIKit & {
        confirmDialog: typeof confirmDialog;
        /** Ask the person to pick one of several answers in the app's dialogue
         *  card, such as "Forget faces" / "Forget faces and their keywords" /
         *  Cancel, rather than two confirmations in a row. `choices` are the
         *  buttons after Cancel, in order, the last the default; resolves with the
         *  `value` of the one picked, or null on Cancel, Esc or a click outside.
         *  Needs Safelight 3.2.10. */
        choiceDialog: typeof choiceDialog;
        /** Tell the person something in the app's dialogue card; resolves when they
         *  close it. Use it instead of `window.alert`. */
        alertDialog: typeof alertDialog;
        /** Mount `component` over the window this is called from, for a dialogue
         *  with nowhere of its own to render, such as from a grid menu item. It
         *  renders an `api.components.Dialog` and is handed `close`, which takes
         *  it down. Returns the same close. A newer dialogue stacks over an older
         *  one, and core takes yours down when your extension stops. Needs
         *  Safelight 3.2.9. */
        openDialog(component: import("react").ComponentType<DialogContentProps>): () => void;
        /** Take the Escape key while something of yours is open that Escape should
         *  close (an edit mode whose handles sit over the photo, a popover): the
         *  newest taker gets the key, ahead of an on-image tool, and a slider's
         *  value field keeps it for its own revert. Returns the function that
         *  gives the key back: call it as soon as there is nothing left to close,
         *  from a React effect's cleanup. Needs Safelight 3.2.4. */
        onEscape(handler: () => void): () => void;
        /** Tell the person something without stopping them: a bar in the app's
         *  bottom stack, under your extension's name, with a × to dismiss.
         *  `info` and `success` go by themselves after a few seconds; `warning`
         *  and `error` stay; a notice with `progress` (0..1) stays while the run
         *  is under way. `update` changes it in place, `close` takes it down, and
         *  core takes it down when your extension stops. Needs Safelight 3.2.8.
         *  `action` puts a button beside the message, which keeps the notice up
         *  until it is used or dismissed; using it takes the notice down. Needs
         *  Safelight 3.2.9. `project: true` marks a notice about the open project
         *  (a merge, a branch switch): it is taken down when the project is
         *  closed or another opened. Needs Safelight 3.2.10. */
        notify(notice: string | NoticeOptions): NoticeHandle;
        /** A colour control: a swatch as wide as the row that opens a picker under
         *  it (a hue-by-saturation area, or a hue bar for a field without
         *  saturation; a lightness bar for a field with lightness; a hex field),
         *  and an eyedropper that takes the colour of the photo where it is
         *  clicked. `toRgb` and `fromRgb` carry your own colour model (default HSL);
         *  `pick: { paramBag }` samples a capture with that bag, to leave your own
         *  effect out of the sample. Needs Safelight 3.2.8. */
        ColourField(props: ColourFieldProps): import("react").JSX.Element;
        /** Colour tracks for a Slider's `trackBackground` or NodeCurveEditor's
         *  `axisGradient`, drawn as core's own colour bars draw them: `hue()`,
         *  `saturation(hue)`, `lightness(hue)`, each through your own colour model
         *  if you pass `toRgb` (as ColourField takes it), and `sample`, `stops`
         *  and `bands` for a track no single model draws. Needs Safelight 3.2.10. */
        gradients: TrackGradients;
    };
    /** React DOM's `createPortal`, from the app's copy, for a tooltip or popover
     *  that must escape its panel's clipping. Extension bundles can't import
     *  react-dom themselves. */
    reactDom: {
        createPortal: typeof import("react-dom").createPortal;
    };
    /** The app's Zustand store hooks and the zustand `create` factory, shared so
     *  plugins read/write the app's stores rather than their own copies. Typed
     *  with each store's actual state shape. */
    stores: {
        useDevelopStore: AppStore<DevelopState>;
        useCatalogStore: AppStore<CatalogState>;
        useUIStore: AppStore<UIState>;
        useSettings: AppStore<AppSettings>;
        usePresetsStore: typeof usePresetsStore;
        useKeybindings: typeof useKeybindings;
        useThemeStore: AppStore<ActiveIdState>;
        useLayoutStore: AppStore<LayoutState>;
        usePipelineStore: AppStore<ActiveIdState>;
        /** The open project: its name, folder tree and the project picker. */
        useProjectStore: AppStore<ProjectState>;
        create: typeof import("zustand").create;
    };
    /** The contribution registry (panels, themes, export processors, filename
     *  templates, stages, transforms …), read-only. React hook: select one slice
     *  (a record such as `s.exportProcessors`) and derive arrays from it with
     *  useMemo, since a selector that builds a new array each call re-renders
     *  forever. */
    registry: {
        use<T>(selector: (s: RegistryState) => T): T;
    };
    /** Write the app's Preferences (`useSettings` reads them). The change is
     *  saved and its side effects run (UI scale, reduced motion …), which a raw
     *  `useSettings.setState` does not do. The update settings
     *  (`checkExtensionUpdates`, `autoUpdateExtensions`, `checkForUpdates`,
     *  `updateChannel`) only change in Preferences: they are ignored here. */
    appSettings: {
        update(patch: Partial<AppSettings>): void;
    };
    /** Read-only metadata for the stage uniforms other installed extensions
     *  contribute — qualified key ("<stageId>.<uniform>"), label, value range and
     *  GLSL type. For tools that drive or inspect ANOTHER extension's sliders; the
     *  values themselves live in the develop store's paramBag (read
     *  `paramBag[qualifiedKey] ?? default`, write via `setDynParam`). Non-reactive:
     *  the list only changes as extensions load/unload — read it when you need it.
     *  From 3.2.9 each descriptor says whether its value is `computed`: worked out
     *  for each photo by its extension, never an edit to copy or blend. */
    params: {
        list(): ParamDescriptor[];
        get(qualifiedKey: string): ParamDescriptor | undefined;
        /** A stored value as its slider shows it, through the uniform's `display`
         *  mapping, decimals and unit: Local Contrast's Detail stored as 1.75
         *  reads "275". With `change`, `value` is a difference (after − before)
         *  and reads signed, "+100". An unknown key shows `value` itself. Needs
         *  Safelight 3.2.10. */
        format(qualifiedKey: string, value: number, options?: ParamFormatOptions): string;
    };
    dock: {
        /** Open or close a panel. `at` places a panel that has no `defaultDock` in
         *  the current module in a rail instead of floating it (see
         *  DockPanelPlacement); a hidden side is shown. Needs Safelight 3.2.5 for
         *  `at`. */
        togglePanel(id: string, at?: DockPanelPlacement): void;
        /** Where the calling panel component is docked right now ("float" when
         *  floating or rendered outside the dock). React hook — call it from the
         *  panel's component to adapt its layout to its rail. */
        usePanelPlacement(): PanelPlacement;
        /** Whether a panel is open in the current dock layout, on a rail or
         *  floating, as the View menu checks it. Non-reactive. */
        isPanelOpen(id: string): boolean;
        /** Collapse an open panel to its header (`true`) or expand it (`false`),
         *  as a click on the header would: an expanded panel is scrolled into
         *  view, and with "Expand one panel at a time" on it collapses the others
         *  in its column. A view change: the photo's edit and its undo steps stay
         *  as they are. Does nothing for a panel already that way or not open.
         *  Needs Safelight 3.3.0. */
        setPanelCollapsed(id: string, collapsed: boolean): void;
    };
    themes: {
        apply(id: string): void;
    };
    /** The dock's layouts. `apply` picks a registered layout, a saved one
     *  ("user.…") or "custom", switching a saved layout's extensions when it
     *  does. The rest needs Safelight 3.2.6 and acts on the calling window's own
     *  module: a popped-out module keeps its own arrangement. */
    layouts: {
        apply(id: string): void;
        /** A module's arrangement, as a layout holds it: the current module's
         *  (the default) as the dock shows it, another's as this window would load
         *  it. Null before the dock has a module, and for a module that isn't
         *  registered. */
        capture(module?: ModuleId): ModuleLayoutDef | null;
        /** Whether the current module shows `def`, as loading it would show it
         *  (replaced panels swapped), to a pixel either way. */
        shows(def: ModuleLayoutDef): boolean;
        /** Show `def` in the current module. Under a saved layout it becomes that
         *  layout's arrangement for the module and the layout stays picked; under
         *  Custom or a registered layout it is shown as Custom's, as a dock edit
         *  would be. */
        show(def: ModuleLayoutDef): void;
        /** The person's saved layouts, which the Layout menu lists. */
        saved: {
            list(): SavedLayout[];
            /** React hook: list(), drawing again when they change (in any window). */
            use(): SavedLayout[];
            /** Create one (no `id`), or replace the name and arrangements of one,
             *  keeping its extension ticks. Returns its id; throws for an id that
             *  isn't a saved layout's. One that is showing shows the change. */
            save(input: SavedLayoutInput): string;
            /** Delete one. When it is showing, Custom is picked. */
            remove(id: string): void;
            /** Copy one beside it, with its arrangements, its extension ticks and
             *  whether it switches them, and its extension versions. The copy isn't
             *  picked. Returns its id; throws for an id that isn't a saved
             *  layout's. Needs Safelight 3.2.10. */
            duplicate(id: string, name?: string): string;
            /** Note the extension versions this window runs in a saved layout that
             *  keeps them (its Versions are Record or Lock), as its Update does in
             *  Preferences. Call it from your own Update. Does nothing while Off.
             *  Needs Safelight 3.2.10. */
            recordVersions(id: string): Promise<void>;
            /** The release zip of the version saved layout `id` keeps of
             *  `extensionId`, for a layouts file to carry, from Safelight's copy or
             *  the release. Rejects when it can't be had. One zip a call (at most
             *  64 MB). Needs Safelight 3.2.10. */
            extensionFile(id: string, extensionId: string): Promise<ExtensionFile>;
            /** Keep a zip a layouts file carried, so the first switch to its
             *  workspace can use it without its release. Rejected unless its bytes
             *  hash to `sha256`. Nothing runs until that switch, and then only after
             *  the person agrees: a zip from a file is never taken as reviewed.
             *  Resolves whether it was new here. Needs Safelight 3.2.10. */
            storeExtensionFile(file: Pick<ExtensionFile, "sha256" | "zip">): Promise<{
                added: boolean;
            }>;
            /** Calls `listener` whenever they change, in this window or another;
             *  returns the unsubscribe. Dropped when the extension stops. */
            onChange(listener: () => void): () => void;
        };
    };
    /** Display transforms. `apply` sets the Preferences default, which photos
     *  without their own pick follow; `effectiveId` is the transform a photo's
     *  `displayTransform` renders with (its pick while installed, else the
     *  default, else the built-in). */
    pipelines: {
        apply(id: string): void;
        effectiveId(displayTransform: string | null): string;
        /** The bag keys of a registered transform's params, "{id}.{key}": empty
         *  for a transform without params or an id that isn't registered. */
        paramKeys(id: string): string[];
    };
    /** Open / close the Preferences dialogue. `open` may take a section id (a core
     *  section's id or an extension id) to deep-link straight to that section. */
    preferences: {
        open(sectionId?: string): void;
        close(): void;
        toggle(): void;
        /** The field primitives core sections are built from, for a settings
         *  `component`: each hides itself while the Preferences search doesn't
         *  match its label or hint (`useFieldVisible` gives that answer for a
         *  control of your own). */
        fields: {
            Field: typeof Field;
            ToggleField: typeof ToggleField;
            OptionRow: typeof OptionRow;
            useFieldVisible: typeof useFieldVisible;
        };
    };
    /** Navigate between app modules: a built-in or a registered module id. The
     *  main window switches to it, or focuses its window if it is popped out,
     *  and ignores an unknown id. A popped-out window leaves its own module
     *  where it is and has the main window go to any other. */
    navigation: {
        goTo(module: ModuleId): void;
        /** The module this window shows: a popped-out window's own module, else
         *  the main window's tab. Ask it before acting on a Develop shortcut,
         *  `current() === "develop"`, rather than reading the URL. Needs
         *  Safelight 3.2.8. */
        current(): ModuleId;
        /** `current` as a React hook. Needs Safelight 3.2.8. */
        useCurrent(): ModuleId;
        /** The module this window was popped out for, or null in the main
         *  window. Needs Safelight 3.2.8. */
        ownModule(): ModuleId | null;
    };
    /** Read the current binding for any action id (built-in or extension), or
     *  `list()` every key action with its current combo (override applied) +
     *  label + category — so a tool can check a remap against the LIVE
     *  shortcuts instead of a hard-coded list. `combo` is "" when unbound. */
    keybindings: {
        getBinding(actionId: string): string;
        /** The built-in actions, then every extension's, yours and others',
         *  each with its `kind` and the `extensionId` that registered it, so a
         *  clash with another extension's keys shows too. Earlier versions list
         *  only the built-ins, without `kind`. Needs Safelight 3.2.9. */
        list(): KeybindingInfo[];
        /** Whether `e`, heard by a listener of your own, is action `actionId`'s
         *  live shortcut, read the way core reads its own: the person's rebind,
         *  the key's place on layouts that type something else there, Windows
         *  AltGr, and a key typing into a text field left to it. A keyup matches
         *  as a keydown with the modifiers still down would (a modifier let go
         *  first no longer counts; `onRelease` hears the key either way); a
         *  WheelEvent matches a `"wheel"` action. False for an unbound action,
         *  while a dialogue holds the keyboard or a shortcut is being recorded,
         *  and inside an open native `<dialog>`. Needs Safelight 3.2.9. */
        matches(e: KeyboardEvent | WheelEvent, actionId: string): boolean;
    };
    /** Cursor vocabulary. `labels`: canonical human-facing names for the built-in
     *  cursor tokens, keyed by token id (e.g. "pick", "zoom-in", "crop-move") — the
     *  single source of truth for this wording, so a cursor-restyling extension
     *  labels its controls to match the app. `resolve`: turn a token id (built-in or
     *  one a cursor theme has overridden) into a concrete CSS `cursor` value — use it
     *  to give an interactive overlay the SAME cursor the app uses (e.g.
     *  `resolve("pick")` for an on-image colour picker) instead of hardcoding
     *  "crosshair". An unknown token is returned as-is, so a raw CSS value passes
     *  through. Non-reactive: read it at render. */
    cursors: {
        labels: Readonly<Record<string, string>>;
        resolve(token: string): string;
    };
    /** Develop-canvas integration for overlays (e.g. before/after comparison).
     *  `useDevelopOverlay` returns where the image sits on the canvas, the
     *  mappings between image and screen points, and a change nonce (call from a
     *  "develop-canvas-overlay" component); `captureFrame` renders an off-screen
     *  frame with arbitrary params, aligned to the live view. */
    develop: {
        useDevelopOverlay(): DevelopOverlayState;
        /** The mask a sub-panel instance belongs to (valid only inside a
         *  PanelContribution.mask component). Core local adjustments go through
         *  adj/setAdj; extension params through getParam/setParam/setParams, kept in
         *  the mask's bag, where they run a copy of each maskable stage they belong
         *  to inside the mask (ProcessingStageContribution.mask). `commit` ends a
         *  gesture as one undo step. */
        useMaskScope(): MaskParamScope;
        /** The params a panel component edits: the mask's inside a
         *  PanelContribution.mask component, the photo's paramBag anywhere else, with
         *  `maskId` null. Lets one component serve as both a panel's `component` and
         *  its `mask.component`. */
        useParamScope(): ParamScope;
        /** `edit` with these panels switched off for good, as it would be saved:
         *  each panel's settings at their defaults (white balance at the open
         *  photo's as shot) and its extension values dropped, by the rules the
         *  preview-off eye draws with, while values an extension works out for the
         *  photo stay. `taken` is what that changed, as it stood, to merge back over
         *  the edit when the panels are switched on. Nothing is committed: hand the
         *  edit to useDevelopStore's restoreEdit for one undo step. Needs Safelight
         *  3.2.9. */
        switchPanelsOff(edit: PanelEdit, panelIds: readonly string[]): PanelsSwitchedOff;
        /** An extension's local history on the open photo: the steps it made
         *  (every commit through its own `api.stores.useDevelopStore` is made in
         *  its name) and the one its settings show now; null for a null `source`.
         *  Move it with useDevelopStore's localUndo, localRedo and
         *  goToLocalHistory. Safelight 3.2.8 and later. */
        useLocalHistory(source: string | null): LocalHistoryView | null;
        /** The extensions with steps on the open photo, the latest edited first. */
        useHistorySources(): HistorySource[];
        /** The extension whose local history the History and Edit panels show:
         *  the one behind the photo's latest step, or the one chooseHistorySource
         *  picked, until another extension makes a step or another photo opens.
         *  Null before any extension has made a step. */
        useChosenHistorySource(): string | null;
        /** Pick the extension useChosenHistorySource gives on the open photo;
         *  null follows the latest edited again. */
        chooseHistorySource(source: string | null): void;
        /** The frame covers the region the view shows, whatever crop `params`
         *  carry: in crop mode the whole photo and its margin, as the canvas shows
         *  it. The frame is for measuring: sRGB, and without the clipping warning, the
         *  mask overlay and the sharpening preview the view may be showing. Pass
         *  `{ asShown: true }` for a frame drawn over the canvas: it keeps those
         *  overlays, and on Linux with a display profile set it is converted to
         *  the monitor like the canvas is (elsewhere the two match). `paramBag` is
         *  merged over the photo's extension-stage params for this capture only,
         *  e.g. a stage's switch to render an auxiliary image (a gain map, a mask)
         *  aligned to the live view. Neither the params nor the bag reach the live
         *  view or the core's measurements of it (the histogram, Auto Tone, Auto
         *  WB, Upright). */
        captureFrame(params: DevelopParams, options?: {
            asShown?: boolean;
            paramBag?: Record<string, unknown>;
        }): Promise<ImageBitmap>;
        /** captureFrame's frame as floats, for values an 8-bit sRGB bitmap can't
         *  hold: RGBA, top-down, alpha 1. `point` "pre-output" (the
         *  default) is the signed colour every stage has finished with, as the
         *  output stage receives it: above 1 and below 0 where the photo goes
         *  there (version 1 photos clamp it to [0, 1] after the display
         *  transform, and hand over that). "output" is what the output stage
         *  makes of it in sRGB, in [0, 1]. "scene" is the scene-linear colour the
         *  display transform receives: after the core's linear edits, the masks
         *  and every scene-linear and tone-map stage, signed, before any display
         *  tool, for measuring a scene's range (a tone mapper's auto levels). The
         *  core shoulder has already compressed its highlights wherever it runs:
         *  always on version 1, and on version 2 and later unless the photo's
         *  display transform sets `skipToneShoulder`; elsewhere it is unclamped.
         *  Needs a Safelight build with the scene point; older builds don't know
         *  it. "decode" is the linear colour the decode and noise-reduction
         *  stages leave, ahead of the built-in noise reduction, white balance and
         *  every later tool: what a film negative inversion reads (Safelight
         *  3.2.6). The frame is converted into `space`, default `{ encoding:
         *  "linear", primaries: "rec709" }`, on the GPU, pixel by pixel before
         *  any averaging. It is always a measurement: sRGB, unproofed, without
         *  the view's overlays. As with captureFrame, neither the params nor
         *  `paramBag` reach the live view or the core's measurements of it. The
         *  floats are read straight from the render target, never through an
         *  image encoder, so this supersedes renderPhotoFrame's `lossless` for
         *  frames that carry data. Null without float render targets, with no
         *  photo open, or when the GPU can't hold the frame, so feature-detect
         *  with it. `maxEdge` is the frame's long edge in pixels: 1280 by default
         *  (about 17 MB of floats for a 3:2 frame), never upscaled. A smaller
         *  frame is the full view's frame averaged down, each pixel the mean, in
         *  `space`, of the area it covers: tone, colour and detail (sharpening,
         *  noise reduction, texture) as the view shows them, at the smaller size.
         *  In a linear `space` that is the mean of linear values, where a smaller
         *  view averages encoded ones.
         *  `Infinity` asks for the full view, 16 bytes a pixel: at fit at most the
         *  Develop render resolution in Preferences (4096 px on the long edge by
         *  default, about 180 MB, up to 8192 px), zoomed in the visible window at
         *  the screen's device pixels. Its cost is reading that back, and in any
         *  `space` but perceptual Rec.709 the GPU holds a second frame of that
         *  size during the capture (about 360 MB together at 4096 px, 1.4 GB at
         *  8192 px), so ask for it only when you need detail finer than a smaller
         *  frame holds.
         *  While Develop still shows the camera preview, before the RAW decodes,
         *  the frame is drawn from that preview, as captureFrame's is. Needs
         *  Safelight 3.1.0; on older builds it is undefined.
         *  `point: "mask"` reads the colour the mask components compare over the
         *  whole uncropped source, in source UV (row 0 at source v 0, as a brush
         *  dab's y), without the crop or geometry, at most 2048 px on its long
         *  edge; the frame carries `inputKey` (maskInputKey) and `finalSource`,
         *  false while it was drawn from the camera preview. Needs Safelight
         *  3.2.8.
         *  `point: "stage-input"` with `stage` set to a stage's id reads the colour
         *  that stage receives, right ahead of its own block and its mask copies,
         *  in the view's frame as `"scene"` is: what a scene-linear stage sees of a
         *  colour chart, say. It is taken where the stage runs even while the
         *  stage is dormant, and the frame carries `stage`. Null for an id that
         *  isn't registered, a geometry or view-only stage, a stage of another
         *  display transform and a stage the GPU refused. Needs Safelight 3.2.9:
         *  check `capturePoints` first, since 3.2.8 draws a point it doesn't know
         *  as "output" and labels the frame with the point asked for. */
        captureFloatFrame(params: DevelopParams, options?: LiveFloatCaptureOptions): Promise<FloatFrame | null>;
        /** The capture points this build's captureFloatFrame and
         *  renderPhotoFloatFrame take, for feature detection:
         *  `api.develop.capturePoints?.includes("stage-input")`. Needs Safelight
         *  3.2.9; on older builds it is undefined. */
        readonly capturePoints: readonly CapturePoint[];
        /** The blend modes, as a panel lists them: Normal, Multiply, Screen and the
         *  rest of the sixteen W3C Compositing and Blending modes, each with its
         *  `id` and its `label` in the interface. A mode's number is its index here,
         *  the number a stage's glsl hands `vec3 slBlend(int mode, vec3 cb, vec3
         *  cs)` (ProcessingStageContribution.glsl) and the number to store in an
         *  edit: the order never changes. Needs Safelight 3.2.10. */
        readonly blendModes: readonly BlendModeInfo[];
        /** A patch of the live frame at the frame's own pixels: the view's whole
         *  frame at fit (at most the Develop render resolution, the pixels Develop's
         *  zoom counts), over the region the view shows, whatever the view is zoomed
         *  to. What a magnifier shows at true pixel
         *  scale: drawn at useDevelopOverlay `zoomScale` device pixels a frame pixel,
         *  it is at Develop's 100 %. `x` and `y` are the patch's centre, 0 to 1 across the
         *  frame (useDevelopOverlay `imageRect`), and `width` × `height` its size in
         *  the frame's pixels, rounded and held to 1 to 1024. The patch is drawn as
         *  the canvas shows it: the photo's params and bag as they are now, with the
         *  view's overlays (clipping warning, mask tint) and in the screen's space.
         *  Only the patch is drawn, away from the canvas, so the live view is left
         *  as it was and a small patch is cheap: ask again as the pointer moves,
         *  one at a time. `rect` says where the bitmap sits in the frame: near an
         *  edge only the part inside the frame is drawn. `colorSpace` is the
         *  canvas's: open your 2D context with it, or wide colour clips. Null with no photo open,
         *  between photos, without float render targets, or for a patch wholly
         *  outside the frame. Needs Safelight 3.2.7; on older builds it is
         *  undefined. */
        captureRegion(request: RegionRequest): Promise<RegionCapture | null>;
        /** Render an arbitrary catalogue photo by id through the full develop pipeline
         *  with `params` (and optionally that photo's extension-stage `paramBag`) to
         *  an off-screen ImageBitmap, or null if it can't render. Unlike captureFrame
         *  this is NOT tied to the live Develop source, so it measures the requested
         *  photo even when another (or none) is open — e.g. batch Auto Tone / Auto WB
         *  across a Library selection. Rendered small (for histogram measurement).
         *  A `paramBag` is drawn as the live view draws one: under the entries the
         *  built-in stages take from `params`, such as the Detail panel's noise
         *  reduction. Without one the photo is drawn with its params alone (since
         *  3.2.7; earlier builds drew whatever stage values the renderer held,
         *  another photo's). The frame is a JPEG at quality 0.9, which suits a picture. `lossless: true`
         *  returns it from a PNG instead, so every 8-bit channel value the pipeline
         *  wrote reaches the bitmap exactly: use it for a frame that carries data,
         *  such as a stage's measurement encoding, which a JPEG would smear across
         *  neighbouring values. A PNG costs more to encode than a JPEG, so leave it
         *  off for a frame you only look at. Needs Safelight 3.0.1; earlier builds
         *  ignore the option and return the JPEG. A lossless frame is null where only
         *  the grid's camera preview could stand in for the photo: that is another
         *  source, so no frame is better than a wrong one.
         *  `maxEdge` draws the frame at that long edge in pixels instead of the
         *  small measuring size, up to the photo's own size (pass Infinity for all
         *  of it) and the GPU's largest texture, never upscaled: another photo
         *  drawn into an export at the export's size, say. The source is held at
         *  that size, apart from the measuring one, so a large frame costs a decode
         *  at that size the first time and the memory of holding it. Anything but
         *  a positive number draws the small frame. Needs Safelight 3.2.10; older
         *  builds ignore it and draw the small frame. The frame is always the whole
         *  photo: one the graphics card can't draw whole is null, with the reason
         *  in the console. Before 3.3.1 a frame of more than 5760 × 5760 pixels in
         *  all (about 33 megapixels) came back at most that large, holding only the
         *  lower left part of the photo. */
        renderPhotoFrame(photoId: string, params: DevelopParams, paramBag?: Record<string, unknown>, options?: {
            lossless?: boolean;
            maxEdge?: number;
        }): Promise<ImageBitmap | null>;
        /** renderPhotoFrame's frame as floats: captureFloatFrame's FloatFrame, with
         *  the same `point` and `space`, converted on the GPU as captureFloatFrame's
         *  is, for any catalogue photo. Rendered small, at
         *  most 640 px on the long edge (about 4 MB of floats, where a default
         *  captureFloatFrame frame is about 17 MB), so it suits measuring a
         *  selection; `options.maxEdge` asks for up to 2048 px (at every point from
         *  3.3.1, at "mask" alone before). `options.paramBag` is drawn as renderPhotoFrame draws its
         *  `paramBag`. When Safelight can't decode the original (an unsupported
         *  RAW, or an offline original) the frame is drawn from the photo's stored
         *  or embedded preview, as renderPhotoFrame's lossless frame is, so its
         *  values stay within [0, 1]. Null if the photo can't render from a source
         *  of its own: the grid's camera preview never stands in, as for a lossless
         *  frame, since that is another source. Null without float render targets
         *  too. Needs Safelight 3.1.0; on older builds it is undefined.
         *  At `point: "mask"` it is captureFloatFrame's mask frame for the photo,
         *  read at `options.maxEdge` up to 2048 px (default 640), with `inputKey`
         *  and `finalSource`. Needs Safelight 3.2.8. At `point: "stage-input"` it
         *  is the input of the stage `options.stage` names, as captureFloatFrame
         *  reads it. Needs Safelight 3.2.9. */
        renderPhotoFloatFrame(photoId: string, params: DevelopParams, options?: FloatCaptureOptions): Promise<FloatFrame | null>;
        /** The centre of the open photo's decoded source at native resolution.
         *  Safelight keeps it from the live RAW decode before capping the GPU
         *  texture to the Develop render resolution, and in the RAW cache beside
         *  each preview written from 3.1.0 on, so a photo opened from the cache has
         *  it too: up to 1024 px on each side, taken from the centre (a side
         *  shorter than that is kept whole), as RGBA floats, rows top-down, linear
         *  Rec.709 with white balance applied and before the baseline tone and
         *  every edit; `x` and `y` place it in the decoded frame of `sourceWidth`
         *  × `sourceHeight`. Null while no photo is open, between photos, for a
         *  bitmap (JPEG, TIFF, HEIF) and for one read through its input profile
         *  (registerInputProfiles), for the camera preview shown before the RAW
         *  decodes, for a stored preview standing in for the photo, and for a cache
         *  entry written before 3.1.0 until its rewrite lands, a few seconds after
         *  the open: wait for `useDevelopStore().sourceSize.native` before asking.
         *  Each call hands over a fresh copy, about 16 MB. Needs Safelight 3.1.0;
         *  on older builds it is undefined. */
        readSourceSample(): Promise<SourceSample | null>;
        /** A part of the source the open photo develops from, ahead of Heal and
         *  every edit, as floats at the size Develop holds it or smaller: what a
         *  stage that sets `redrawsSource` is handed, with what such stages drew into
         *  it. Its place doesn't change with the crop, the angle or a lens
         *  correction. Null while no photo is open, between photos, without float
         *  render targets and for an empty part. Each call hands over a copy. Needs
         *  Safelight 3.4.1. */
        readSource(options?: SourceReadOptions): Promise<SourceRead | null>;
        /** Drive the Develop-canvas cursor while a tool is active. Pass a registered
         *  cursor id (built-in token or one from registerCursor), an inline spec, or
         *  a raw CSS value; pass null to clear. Higher `priority` wins when several
         *  tools request at once (default 10). Returns a release fn — call it (or
         *  pass null) on tool deactivate; the request is also swept if the extension
         *  unloads. The built-in zoom/pan/pick cursors take over during an active
         *  drag or pick, so a passive tool cursor never fights a live gesture. */
        setCanvasCursor(cursor: string | CursorContribution | null, opts?: {
            priority?: number;
        }): () => void;
        /** Persist (or, with null, delete) an opaque binary blob for the currently
         *  loaded Develop photo. The key is namespaced per extension. Stored as a
         *  sidecar outside catalog.json so large payloads (e.g. a warp displacement
         *  field) don't bloat the whole-file JSON rewrite. Core treats the bytes as
         *  opaque — the extension owns the format and load/save timing. With
         *  `photoId` (a photo the catalogue holds), it writes that photo's blob
         *  instead, and a getPhotoData of it sees the new data at once, before the
         *  write lands. Naming a photo needs Safelight 3.2.8. */
        putPhotoData(key: string, data: Uint8Array | null, photoId?: string): void;
        /** putPhotoData for data that must stay on this computer, such as faces:
         *  the project's history never holds it, so neither does a remote it is
         *  pushed to or a branch shared in Studio Collab. It is kept in the
         *  project's working folder, so it goes along when the person copies that
         *  folder. The first call for a key, this one or either below, keeps the
         *  key's data out of this project's history from then on, and moves
         *  what putPhotoData stored under it over. Needs Safelight 3.4.0. */
        putLocalPhotoData(key: string, data: Uint8Array | null, photoId?: string): void;
        /** Take a key's data out of the versions the project's history saved before
         *  the key was first used with putLocalPhotoData or getLocalPhotoData.
         *  Safelight asks the person first, and says that copies already pushed or
         *  shared keep it; call it only when they ask for it. `versions` is how many
         *  held the data, `removed` whether it is out of them now: false when none
         *  did, or the person said no. Rejects with a GitErrorLike. Needs Safelight
         *  3.4.0. */
        removeLocalPhotoDataFromHistory(key: string): Promise<{
            versions: number;
            removed: boolean;
        }>;
        /** Hold the canvas's pick-drag tool (an eyedropper or on-image target
         *  tool), or with null let go of it. While it's held, a press on the image
         *  calls `tool.onPress` with the point in the canvas's pixels at once;
         *  with `onDown`, it is also handed the colour the view shows there (sRGB,
         *  0-1) once the probe answers, then the drag to `onMove` and its end to
         *  `onUp`. Each call also gets the point as `uv`, 0 to 1 across the frame
         *  captureFrame renders (FrameUv; from Safelight 3.2.9), so measuring a
         *  capture there needs no capture to learn its size. A held Ctrl, Cmd or
         *  Space pans instead, and Escape lets go.
         *  One extension holds it at a time: the last to set it. Setting it lets
         *  a held canvas tool go (from Safelight 3.2.8). It is let go when the
         *  extension stops, and from Safelight 3.2.10 at a press in another
         *  extension's panel or on a control another extension adds to a panel's
         *  header (a mask sub-panel counts as its own extension's). */
        setPickDrag(tool: PickDragTool | null): void;
        /** React hook: whether this extension holds the pick-drag tool. */
        usePickDragHeld(): boolean;
        /** Hold the develop canvas with an on-image tool (canvas-tool.ts), or with
         *  null let go of it. While it's held, its `overlay` is drawn over the
         *  image inside the view, core's own canvas gestures stand aside (zoom
         *  too, unless `zoomable`), and the live view draws `viewParams` of the
         *  edit if given. Escape calls `onEscape` and lets it go. One extension
         *  holds it at a time: the last to set it. Setting it lets an armed
         *  pick-drag tool go (from Safelight 3.2.8). It is let go when the
         *  extension stops. Needs Safelight 3.2.0. */
        setCanvasTool(tool: CanvasTool | null): void;
        /** React hook: whether this extension holds the canvas tool. */
        useCanvasToolHeld(): boolean;
        /** Take Develop's tool shortcuts for your selection without holding the
         *  canvas, or with null stop: the brush keys and Delete's "mask.delete",
         *  which core never acts on itself. In Develop, a press of one goes to the
         *  held canvas tool first, then to each extension's claim in the order of
         *  their ids: `onAction(action)` is called while `wants(action)` is true.
         *  While a claim wants Delete, the Library's photo removal on the same key
         *  stands aside, as it does for a canvas tool. In the Library it takes
         *  nothing. Set it once and answer `wants` from your selection; it is
         *  dropped when the extension stops. Needs Safelight 3.2.10. */
        setActionClaim(claim: ActionClaim | null): void;
        /** Wait for an area of the photo, such as a spot to meter or a patch of
         *  film base, or with null drop yours without calling either handler.
         *  The person drags a rectangle on the image, drawn in core's box, or
         *  clicks, and `pick.onPick` gets it 0 to 1 across the frame captureFrame
         *  and captureFloatFrame render: a FrameUvRect with its corners in order,
         *  held to the frame, or the FrameUv of a press that moved less than 4 px.
         *  The image shows the pick cursor, a held Ctrl, Cmd or Space pans and
         *  zooms instead, and the canvas is let go once it has picked. It holds
         *  the canvas tool meanwhile (useCanvasToolHeld), so it lets a held canvas
         *  or pick-drag tool go, and Escape, or another tool or area pick taking
         *  the canvas, calls `pick.onCancel`. It is dropped when the extension
         *  stops. Needs Safelight 3.2.9. */
        setAreaPick(pick: AreaPick | null): void;
        /** The open photo's developed frame of the whole image, untransformed and
         *  uncropped, as RGBA8 rows from the top with its long edge at `edge` px:
         *  what Upright detects lines in. Null without a frame. Needs Safelight
         *  3.2.0. */
        readDevelopedPixels(edge: number): Promise<DevelopedPixels | null>;
        /** A small 8-bit sRGB copy of the open photo's source (RGBA8 rows from the
         *  top, about 1024 px on its long edge), for searches of the image itself:
         *  what Heal picks a source from. Null before the photo's first frame.
         *  Needs Safelight 3.2.0. */
        sourcePixels(): SourcePixels | null;
        /** Calls `listener` with each new sourcePixels image (another photo, a
         *  new decode); returns the unsubscribe. Needs Safelight 3.2.0. */
        onSourcePixels(listener: (pixels: SourcePixels) => void): () => void;
        /** The colour the develop canvas shows at `point` (in its pixels, as the
         *  pick-drag tool gives them), sRGB 0-1, read from the live frame; null
         *  with no canvas or no frame yet. Before Safelight 3.2.10 it gave the
         *  linear colour instead. */
        probe(point: CanvasPoint): Promise<readonly [number, number, number] | null>;
        /** What ColourField's eyedropper reads: the average of the 5×5 pixels
         *  around `point` (in the canvas's pixels, as the pick-drag tool gives
         *  them) of a capture of the view, sRGB 0-1, with `paramBag` merged over
         *  the photo's and over each mask's copy of a stage it names, to leave
         *  your own effect out of the sample. Null off the frame, without a
         *  renderer, or when another photo opened before the capture landed.
         *  Needs Safelight 3.2.8. */
        sampleView(point: CanvasPoint, paramBag?: Record<string, unknown>): Promise<readonly [number, number, number] | null>;
        /** The colour a mask's colour range compares at (u, v), 0 to 1 across the
         *  live frame buffer (useDevelopOverlay `rect`): scene-linear, before the
         *  display transform. Null with no frame. Needs Safelight 3.2.0. */
        probeMaskColour(u: number, v: number): Promise<readonly [number, number, number] | null>;
        /** Tint mask `maskId`'s coverage over the image (fading in and out), or with
         *  null none: the mask a mask panel is pointing at. Needs Safelight 3.2.0. */
        showMaskCoverage(maskId: string | null): void;
        /** Values the live view draws over the photo's own for this extension's
         *  stages, by qualified key ("{stageId}.{key}"), replacing the last set;
         *  null clears them. View-only feedback such as a hovered layer's
         *  highlight: never saved, undone or exported, and not in thumbnails.
         *  Keys of other extensions' stages are ignored, and holding the panel's
         *  preview off drops them with its stages' values. Cleared when the
         *  extension stops. Needs Safelight 3.2.1.
         *
         *  With `maskId` (a mask panel's useParamScope().maskId), they are drawn
         *  over that mask's values instead, so they reach only the mask's copy of
         *  a maskable stage. Each call replaces your last set for that mask
         *  only, and null clears only that mask's. Older builds ignore `maskId`
         *  and draw them over the photo's, so check the version first. Needs
         *  Safelight 3.2.9. */
        setViewValues(values: Record<string, unknown> | null, options?: {
            maskId?: string | null;
        }): void;
        /** A hint that this extension's stages are about to be needed (a view aid
         *  the user may turn on at any moment): the live view starts building, in
         *  the background, the programs their first frame would build (their
         *  passes', and while they are dormant the program with them in), so that
         *  frame waits for none. Already built, it costs nothing. Needs Safelight
         *  3.2.4. */
        prewarmStages(): void;
        /** Offer a brush tip: a shape (an alpha image, at most 128 px an edge) a
         *  brush can stamp in place of its round disc. Name it by `id` in the `tip`
         *  of the dab that starts a stroke; an `angle` on any dab turns it (a dab
         *  without one takes its stroke's, since 3.2.5); an id nothing
         *  holds bakes as the disc, so strokes saved with a tip keep drawing when
         *  its extension is off. Feather doesn't apply to a tip. Registering an id
         *  you hold replaces it; another extension's id is refused. Dropped when
         *  the extension stops. Needs Safelight 3.2.1. */
        registerBrushTip(tip: BrushTipContribution): void;
        /** Take back a tip you registered, as when the person removes it from your
         *  library. Strokes that name it stamp the round disc from then on. Another
         *  extension's id is refused with a warning. Needs Safelight 3.2.5. */
        unregisterBrushTip(id: string): void;
        /** Every registered brush tip, whichever extension registered it, in the
         *  order they came, with its group and brush settings: what a brush offers
         *  in its tip picker. The same array until the set changes. Needs
         *  Safelight 3.2.5. */
        brushTips(): readonly BrushTipContribution[];
        /** React hook: brushTips(), re-rendering as tips come and go. Needs
         *  Safelight 3.2.5. */
        useBrushTips(): readonly BrushTipContribution[];
        /** Offer a kind of mask component: a coverage raster your extension
         *  computes over the whole photo (a fuzzy select, say), which Masking lists
         *  beside its own kinds and combines like any other component. The kind is
         *  held as `{your id}.{name}` (`name`: lower-case letters, digits and
         *  dashes); `create` makes a new component's values (plain JSON, under
         *  16 KB), `onPoint` turns a click on the photo into new values, `markers`
         *  draws where those clicks were, `Controls` is its panel, and
         *  `coverage` resolves a one-byte-per-pixel bitmap of the whole uncropped
         *  source (or null for none yet). At most 4 such components in a photo
         *  render; see maskRasterChannels. Registering a name you hold replaces it.
         *  A callback that throws answers a safe value and is logged. Dropped when
         *  the extension stops. Needs Safelight 3.2.8. Leave `onPoint` out for a
         *  kind with nothing to place (a subject found by a model, say): Masking
         *  3.1.6 makes its component straight from its menus, and earlier
         *  Masking versions make it from `create()` at the next click. */
        registerMaskComponentKind(kind: MaskComponentKindContribution): void;
        /** Take back a kind you registered, by its `name`. Components that use it
         *  stay in their masks, covering nothing, until it is back. Needs
         *  Safelight 3.2.8. */
        unregisterMaskComponentKind(name: string): void;
        /** Every registered mask component kind, whichever extension registered
         *  it, in the order they came. The same array until the set changes. Needs
         *  Safelight 3.2.8. */
        maskComponentKinds(): readonly RegisteredMaskComponentKind[];
        /** React hook: maskComponentKinds(), re-rendering as kinds come and go.
         *  Needs Safelight 3.2.8. */
        useMaskComponentKinds(): readonly RegisteredMaskComponentKind[];
        /** Say the coverage of your kind `name` has changed for the values its
         *  components already hold (a model finished loading, say): coverage is
         *  asked for again. Only your own kinds. Needs Safelight 3.2.8. */
        refreshMaskCoverage(name: string): void;
        /** The raster channel (0 to 3) each extension component of `masks` is
         *  packed into, by component id: its place among extension components
         *  across the masks in order. The fifth and later get -1 and cover
         *  nothing. Needs Safelight 3.2.8. */
        maskRasterChannels(masks: readonly Mask[]): Record<string, number>;
        /** The key of the colour the open photo's mask components compare: what a
         *  "mask" float frame (captureFloatFrame or renderPhotoFloatFrame) carries
         *  as its `inputKey`. It changes when an edit, a stage ahead of the masks
         *  or the source changes that colour (exposure, white balance, a denoiser),
         *  and holds through masks, the crop, geometry and every tool after the
         *  masks, so a region filled from such a frame needs filling again only
         *  when it changes. The same edit gives the same key in every session.
         *  Null with no photo open. Needs Safelight 3.2.8. */
        maskInputKey(): Promise<string | null>;
        /** The official brush every painting tool shares: Masking's. A tool holds
         *  its own settings and starts them from `defaults` (size is a radius as a
         *  share of the photo's height, as a BrushDab's; feather, opacity and flow
         *  run 0 to 1). `actions` are the rebindable brush shortcuts' keybinding
         *  ids ([ and ] size, Shift+[ and Shift+] feather, comma and period
         *  opacity, Shift+comma and Shift+period flow), which core hands only to the
         *  held canvas tool: answer CanvasTool.onAction and wants with `step`,
         *  passing the settings the tool has. It returns the setting a shortcut
         *  changes and its new value, held to its range, or null for one the tool
         *  doesn't have, which core then leaves alone. Pass `range` for limits of
         *  the tool's own (`{ size: { min: 0.002, max: 0.1 } }`); a step never
         *  moves a setting the wrong way. Needs Safelight 3.2.8.
         *
         *  `shouldStamp` and `lineDabs` lay a stroke's dabs as Masking does (needs
         *  Safelight 3.2.9): a dab once the pointer is a quarter of the radius from
         *  the last, measured on screen (x scaled by the photo's aspect, so the
         *  spacing is round), and a Shift+click line in equal steps past its start,
         *  as a stroke of its own. Pass `spacing`, a share of the radius, for a tip
         *  with its own.
         *
         *  `tipSpacing` and `tipDabs` lay a brush tip's stroke by its
         *  BrushTipSettings (needs Safelight 3.2.10): its spacing for the two
         *  above, and each dab's scatter, count, size, angle and flow jitter and
         *  turn along the stroke. */
        brush: {
            defaults: Readonly<BrushSettings>;
            actions: readonly string[];
            step: typeof stepBrush;
            /** Whether a stroke lays a dab at `cur`: always for its first (`last`
             *  null), then once the pointer is `spacing` (0.25 by default) of the
             *  radius `size` from the last dab. Points are source UV; `aspect` is
             *  the photo's width over its height (useDevelopOverlay's imageAspect).
             *  Needs Safelight 3.2.9. */
            shouldStamp: typeof shouldStamp;
            /** A Shift+click line from `from` to `to`: `dab` (all of a BrushDab but
             *  x, y and strokeStart, with any fields of your own, such as a colour)
             *  laid at equal steps of at most `spacing` of its radius, past `from`
             *  and ending on `to`. The first dab carries `strokeStart` and the
             *  `tip`, if `dab` names one, which the stroke's other dabs inherit.
             *  Needs Safelight 3.2.9. */
            lineDabs: typeof lineDabs;
            /** A tip's spacing for shouldStamp and lineDabs: its `spacing`, a share
             *  of the diameter, as a share of the radius; undefined for the round
             *  brush (`tip` undefined) or a tip without one, which keep the official
             *  spacing. Needs Safelight 3.2.10. */
            tipSpacing: typeof tipSpacing;
            /** The dabs `tip` lays for one dab of its stroke: `count` of them, each
             *  scattered across the stroke, shrunk, turned and thinned at random as
             *  its settings say, turned by its `angle` and, when it `followStroke`s,
             *  along `heading` (the stroke's movement into the dab, source UV; zero
             *  on its first). The first keeps the dab's `strokeStart` and `tip`. A
             *  setting left out does nothing. `random` gives numbers in [0, 1), four
             *  a dab in a fixed order: pass a seeded source and the same stroke lays
             *  the same dabs. With `tip` undefined, the round brush, the dab comes
             *  back as it is. For a Shift+click line, pass each of lineDabs' dabs
             *  with the line's heading. Needs Safelight 3.2.10. */
            tipDabs: typeof tipDabs;
            /** The brush as a pen is pressed in the pointer event `e`: `settings`
             *  with its opacity, flow and size a share of themselves, each where
             *  Preferences ▸ Interface lets pressure change it (opacity does unless
             *  told otherwise). Pass the settings the tool has, by their official
             *  names, on a stroke's press and on every move. A mouse, a finger and a
             *  pen with pressure turned off get `settings` back. Leave it off a
             *  Shift+click line, whose press is only a tap. Needs Safelight 3.4.0. */
            withPressure: typeof withPressure;
            /** The dabs a stroke lays as the pointer moves, in place of shouldStamp
             *  and a dab of your own: from `last`, the dab it laid before, to `dab`,
             *  where the pointer is now with its settings as pressed. Lay them in
             *  order and keep the last one as the next move's `last`; an empty list
             *  lays none. A mouse or a finger lays `dab` once it is `spacing` of the
             *  radius away, as shouldStamp says. A pen lays one every `spacing` on the
             *  way, easing from one press to the next, so a light, thin stroke has no
             *  holes however fast it is, and `dab` when it presses harder without
             *  moving. For a tip, pass each of them to tipDabs. Needs Safelight
             *  3.4.0. */
            strokeDabs: typeof strokeDabs;
            /** The Edge aware switch's start: off, at a middling Sensitivity, as
             *  BrushControls' `edge` takes it. Needs Safelight 3.2.12. */
            edgeDefaults: Readonly<BrushEdge>;
            /** An edge-aware dab's stencil, for its `edge`: the part of its disc
             *  whose colour and brightness match the colour under its centre,
             *  within the tolerance `sensitivity` (0 to 1, higher stopping at
             *  slighter changes) sets. `frame` is captureFloatFrame's "mask" frame
             *  in its default space, captured when the stroke starts; undefined
             *  when the whole disc matches, so the dab needs none. The test runs as
             *  the dab is painted and the edit keeps its answer, so the bake, the
             *  tint and every export draw the same coverage however the photo is
             *  edited later. Needs Safelight 3.2.12. */
            edgeStencil: typeof edgeStencil;
        };
        /** The official brush ring, for a canvas tool's overlay: the brush's edge
         *  and its feathered core at `at` (overlay layout px, from framePoint; or
         *  "centre", the reference a size slider shows while dragged), sized as a
         *  dab paints in the photo through any crop, zoom or Perspective; red and
         *  dashed for an erasing brush. It draws around the crosshair cursor, as
         *  Masking's brush does. Needs Safelight 3.2.8. */
        BrushCursor: typeof BrushCursor;
        /** A brush tool's painted area over the photo, for its overlay: `dabs`
         *  tinted in the red core shows a mask's coverage in, at core's strength
         *  unless `opacity` says otherwise, with each dab's feather, opacity, flow
         *  and erase as the stage bakes them, and its `edge` stencil from Safelight
         *  3.2.12. It follows a stroke as it grows, drawing only the dabs added.
         *  From 3.4.0 it is as strong as the coverage is, holding each stroke to
         *  its opacity however its dabs overlap, and shows a registered tip's
         *  shape. Needs Safelight 3.2.9. */
        BrushMaskTint: typeof BrushMaskTint;
        /** The brush's settings in a painting tool's panel, as Masking lays them
         *  out: Size, Feather, Opacity and Flow as whole percentages on the
         *  shortcuts' ranges, each naming its shortcuts in its tooltip and reset
         *  by a double-click to `brush.defaults`, then an Erase switch (when you
         *  pass `erase` and `onEraseChange`), an Edge aware switch (when you pass
         *  `edge` and `onEdgeChange`; Needs Safelight 3.2.12) and your `extras` in
         *  a row beneath, with the edge's Sensitivity under them while it is on.
         *  `onPreview` is called with true as a slider moves and false as it lets
         *  go, for BrushCursor's "centre" ring. Needs Safelight 3.2.9. */
        BrushControls: typeof BrushControls;
        /** The brush tips a painter offers: the round brush, then each of `tips`
         *  as its thumbnail, those with a group under its heading, the picked one
         *  in the selected-row tint. `onChange` gets the tip picked, so you can
         *  load its `brush` settings, or null for the round brush. Needs
         *  Safelight 3.2.9. */
        BrushTipPicker: typeof BrushTipPicker;
        /** A tip's shape as a PNG data URL at most `edge` px a side (48 by
         *  default), white with the tip's alpha and its densest pixel at full, so
         *  a faint tip still reads: use it as a CSS mask over a theme colour, as
         *  BrushTipPicker does, so it follows the theme. Drawn once per shape and
         *  size; empty for a shape with no pixels or where the window can't draw.
         *  Needs Safelight 3.2.9. */
        brushTipThumbnail: typeof brushTipThumbnail;
        /** A point to drag on the photo, such as a control point or a line's end,
         *  drawn inside your overlay's `<svg>` at `at` (useDevelopOverlay
         *  coordinates): a dot in the theme's text colour on a halo of its base
         *  surface (from 3.2.10; a white dot on a dark halo before), dimmed until
         *  it is `hot` or `selected`, the look every on-image tool shares. To draw
         *  a mark of your own that matches, fill it with `api.ui.tokens.textPrimary`
         *  over `api.ui.tokens.surface0`. With `onPointerDown`
         *  it takes a press within a 10 px grab, under `cursor` (a cursor token,
         *  "crop-move" by default) and `title`; the grab gets the drag's other
         *  pointer events and any data attributes you pass. It lights itself
         *  under the pointer; pass `hot` while it's dragged to keep it lit.
         *  Without `onPointerDown` it's a mark the pointer passes through. While a
         *  pick-drag tool is held the grab gives way, so a press there picks.
         *  Needs Safelight 3.2.9. */
        HandleDot: typeof HandleDot;
        /** A line to drag on the photo, such as a graduated filter's, from `from`
         *  to `to`, drawn as HandleDot is, in the theme's colours: thicker while
         *  `hot` and at full strength while selected, with a grab 10 px either side.
         *  Needs Safelight 3.2.9. */
        HandleLine: typeof HandleLine;
        /** A ring of `radius` px around `at` to drag, such as how far a control
         *  point reaches, drawn as HandleLine is. Only the ring takes a press,
         *  6 px either side of it, so a dot inside a small ring keeps its own;
         *  its cursor is "crop-resize-ew" by default. Needs Safelight 3.2.9.
         *  From 3.2.10 a line or ring can be `dashed`, a line's grab can reach
         *  `grab` px either side, a dot can show a `swatch` colour or a `glyph`
         *  ("remove", "split"), and any handle given a `label` takes the keyboard
         *  focus and `onKeyDown`, read out as a button or, with `role="slider"`,
         *  a slider saying `valueText`. */
        HandleRing: typeof HandleRing;
        /** An outline through `points` on the photo, drawn as HandleLine is:
         *  `closed` for a box or a triangle, `filled` for a small marker (filled
         *  with the mark, dimmed as a dot is until lit), `dashed` for a guide.
         *  With `onPointerDown` it takes a press along its outline, or anywhere on
         *  it when filled. Needs Safelight 3.2.10. */
        HandleShape: typeof HandleShape;
        /** A few words on the photo at `at`, in the handles' colours (the theme's
         *  text colour haloed in its base surface), centred unless `anchor` says;
         *  a mark only, the pointer passes through. Needs Safelight 3.2.10. */
        HandleLabel: typeof HandleLabel;
        /** Whole steps from wheel events, for a value that moves a step a notch:
         *  `push` each wheel event and move by what it returns, positive for a
         *  scroll up. A mouse notch is a step whatever the display scale makes of
         *  it, a touchpad's small deltas add up to one, a change of direction
         *  drops what they held, and a horizontal wheel (Shift on some systems)
         *  counts too. `reset` forgets what they held, such as when the pointer
         *  leaves. Keep one per control. Needs Safelight 3.2.9. */
        createWheelSteps(): WheelSteps;
        /** The pointer in `el`'s layout px: the space an overlay's `rect`, the
         *  mapping helpers and CSS left/top use. Interface scale zooms the page,
         *  so clientX minus the element's left is off by the zoom. Needs Safelight
         *  3.2.8. */
        framePoint(el: Element, clientX: number, clientY: number): {
            x: number;
            y: number;
        };
        /** Turn non-RAW photos (JPEG, PNG, WebP, AVIF, TIFF, NetPBM) into linear
         *  Rec.709 yourself. Each load of such a photo asks `resolver` for a
         *  transform and hands it the original's bytes; core reads the file's
         *  codes without colour management (8-bit, or since 3.3.1 a TIFF's or
         *  PNG's own 16 bits) and applies the transform with nothing clipped, so colour outside sRGB arrives as negative channels.
         *  A null answer, a throw, an answer later than 3 s or an invalid
         *  transform leaves the photo to core's own reading: a TIFF or 16-bit PNG
         *  through its profile, any other file as sRGB. Develop,
         *  exports, headless renders and edited thumbnails use it; the Library's
         *  plain previews don't. One extension holds it: another's is refused
         *  with a warning, and registering again replaces your own. Dropped when
         *  the extension stops. Needs Safelight 3.2.3. */
        registerInputProfiles(resolver: InputProfileResolver): void;
        /** Your resolver's answers changed with no photo's token changing (a
         *  setting, a profile added or removed): photos converted before load
         *  again. Only the resolver's owner may call it. Needs Safelight 3.2.3. */
        invalidateInputProfiles(): void;
        /** React hook: the panels that can be added to a mask, in their order.
         *  Needs Safelight 3.2.0. */
        useMaskPanels(): MaskPanelEntry[];
        /** React hook: panel `panelId`'s own on/off switch
         *  (PanelContribution.switch) in the scope it is drawn in, a mask's inside
         *  a MaskScope, or null for a panel without one. Hand it to
         *  components.PanelSwitchButton and components.PanelSwitchBody, as the
         *  Masking panel does on each sub-panel's card. Needs Safelight 3.2.10. */
        usePanelSwitch(panelId: string): PanelSwitchProps | null;
        /** React hook: whether the open photo is stored with an older process
         *  version than the current one ("Update processing" applies), where an
         *  extension's values in a mask don't run. Needs Safelight 3.2.0. */
        useOlderProcessing(): boolean;
        /** Core's auto adjustments, each run to convergence and committed as one
         *  undo step: `whiteBalance` (grey-world, "Auto White Balance"),
         *  `whiteBalanceAt(point)` (the eyedropper: makes the canvas point neutral,
         *  probing it again after each step; "White Balance") and `tone` ("Auto
         *  Tone"). Each needs a rendered frame's histogram and does nothing
         *  without one; one runs at a time, and a second call while one runs does
         *  nothing. */
        autoAdjust: AutoAdjust;
        /** Read the opaque blob previously stored for the current Develop photo,
         *  or for photo `photoId` (since 3.2.7: a per-photo stage texture made for
         *  another photo's thumbnail or export), under `key`, or null if none
         *  exists (or no photo/project is open). */
        getPhotoData(key: string, photoId?: string): Promise<Uint8Array | null>;
        /** Read what putLocalPhotoData stored, or what putPhotoData stored under
         *  the same key before. Needs Safelight 3.4.0. */
        getLocalPhotoData(key: string, photoId?: string): Promise<Uint8Array | null>;
        /** Core develop scalars that live INSIDE a structured param object (e.g.
         *  "vignette.amount", "grain.size") — the ones a top-level setParam can't
         *  reach without merging the owning object. `list()` gives each one's range
         *  + current default + section `group`; `get`/`set` route to the right
         *  setParam path so a tool can drive them generically (e.g. key+wheel
         *  scrubbing). `set` is live (no history entry) — batch your own commitEdit. */
        adjustments: {
            list(): {
                key: string;
                label: string;
                group: string;
                min: number;
                max: number;
                step: number;
                default: number;
            }[];
            get(key: string): number;
            set(key: string, value: number): void;
        };
        /** Complete partial develop params with the defaults and clamp each value
         *  into its range, as Develop does with a loaded edit or an applied
         *  preset. Params without a `processVersion` come back at version 1, the
         *  frozen look of edits saved before versions: `normalizeParams({})` is a
         *  version 1 edit, not an unedited photo: `api.catalog.getLook` gives the
         *  look a photo with no edit opens on. */
        normalizeParams: typeof normalizeParams;
        /** Core's white-balance model: the blackbody curve and the gains the White
         *  Balance stage and the Auto buttons use, frozen, so a Temp you solve for
         *  or read means what the render does with it. Needs Safelight 3.2.9. */
        whiteBalance: WhiteBalanceModel;
        /** Core's develop values as their panels show them: key, label, range,
         *  step, decimals, unit and default. `list` gives them all, `get` one by
         *  its stored key, or undefined for a key core doesn't hold. Each call
         *  hands out fresh copies. Needs Safelight 3.2.9. */
        controls: {
            list(): DevelopControlInfo[];
            get(key: string): DevelopControlInfo | undefined;
        };
        /** The photo's geometry for `params` on an image of `imageAspect` (width
         *  to height): what the geometry stage (Crop & Straighten's) derives from
         *  Straighten, Transform and the crop, as Develop draws it, so a stopped
         *  Transform's values are left out as they are on the canvas. Without a
         *  geometry stage it is the whole image, unchanged. Pass every param,
         *  such as the store's with yours changed: the stage may read any of
         *  them. A fresh copy each call. Needs Safelight 3.2.9. */
        geometry(params: DevelopParams, imageAspect: number): PhotoGeometry;
        /** The largest crop centred on the transformed image that leaves no empty
         *  corner through `inverse` (geometry's), in the crop's normalized
         *  coordinates. A positive `cropAspect` (width to height, in pixels)
         *  keeps that ratio; 0 shrinks the whole frame evenly. Needs Safelight
         *  3.2.9. */
        maxCropForTransform: typeof maxCropForTransform;
        /** History labels core writes, for an extension that reads or matches
         *  them: `updateProcessing` is the step Update processing adds. Needs
         *  Safelight 3.2.9. */
        labels: {
            readonly updateProcessing: string;
        };
        /** Core's tone-curve maths, frozen, so a curve you build a table from
         *  renders as core's editors draw it. `makeEvaluator` is the monotone
         *  curve through points (Fritsch–Carlson, flat past the ends, held to
         *  0..1); `buildLUT` composes ToneCurves' master curve with each
         *  channel's into 256 RGBA bytes, written into `out` at `offset` when
         *  given; `buildLUTFloat` is the same table unrounded with alpha 1, which
         *  keeps a gentle curve's steps under 1/255; `isIdentity` is whether every
         *  channel is the straight line from (0, 0) to (1, 1). Needs Safelight
         *  3.2.9. */
        curves: {
            makeEvaluator: typeof makeCurveEvaluator;
            buildLUT: typeof buildMaskCurveLUT;
            buildLUTFloat: typeof buildMaskCurveLUTFloat;
            isIdentity: typeof isDefaultToneCurves;
        };
        /** Passes several stages share, frozen, built from core's one copy of
         *  their GLSL rather than yours: each returns a StagePass for your
         *  stage's `passes`. `atrousCascade` blurs to a Gaussian of `sigma` (a
         *  fraction of the long edge) with a cascade of 5×5 B3-spline draws,
         *  each at twice the last one's spacing, from what `light` takes from
         *  each pixel on the first draw; `atrousDrawCount` is the fewest draws
         *  that keep its finest step within a texel. `bilateralGrid` smooths a
         *  value from 0 to 100 (`value`, such as L*) without crossing edges,
         *  through a bilateral grid in one four-channel pass, and hands its
         *  slope at each pixel to your `slice`; `bilateralGridDraws` is the
         *  draws it needs at your sigmas. The same values draw the same pixels
         *  in every release. Needs Safelight 3.2.9. */
        passes: {
            atrousCascade: typeof atrousCascade;
            atrousDrawCount: typeof atrousDrawCount;
            bilateralGrid: typeof bilateralGrid;
            bilateralGridDraws: typeof bilateralGridDraws;
        };
    };
    /** The photos' pixel layers: pictures laid over the development, each with its
     *  opacity, blend mode and mask (LayersAPI). Needs Safelight 3.4.0; on older
     *  builds it is undefined. */
    layers: LayersAPI;
    /** Headless export: render catalogue photos through the full develop pipeline to
     *  in-memory blobs, honouring the user's export settings. Unlike
     *  develop.captureFrame (current photo, view-sized), this renders ANY photos at
     *  export resolution — so an extension (e.g. a web-gallery publisher) can ship
     *  full-resolution images instead of the low-res catalogue preview. */
    export: {
        /** The persisted default export settings (Preferences ▸ Export): format,
         *  quality (0..1), longEdge (null = original), colorSpace, tiffBitDepth, pngBitDepth. */
        getDefaultSettings(): ExportSettings;
        /** Render each photo to a Blob, reusing one WebGL context for the batch.
         *  `settings` is merged OVER the defaults, so pass only what you want to
         *  override (e.g. { format: "image/jpeg", longEdge: 2048, quality: 0.85 }).
         *  One exception: a PNG renders at 8 bits whatever the user's PNG bit-depth
         *  Preference says, unless you pass `pngBitDepth: 16`, since a frame an
         *  extension renders for its own processing never asked for the slow,
         *  twice-as-large 16-bit path.
         *  `options.paramBag` is merged over each photo's own extension-stage
         *  params for this render only. The render runs the registered export
         *  processors unless `options.processors` is false; a render of the same
         *  photo that your own export processor starts while it works on it runs
         *  none either way.
         *  A `signal` in `options` stops the render once it fires, partway through
         *  a photo too (from Safelight 3.2.10), with the photos finished by then.
         *  Returns one entry per input, in
         *  order; `blob` is null for a photo that couldn't be decoded, and for one
         *  whose original is missing (`photo.missing`, Needs Safelight 3.2.10). */
        renderPhotos(photos: CatalogPhoto[], settings?: Partial<ExportSettings>, onProgress?: (p: ExportProgress) => void, options?: RenderPhotosOptions): Promise<RenderedPhoto[]>;
        /** The Export panel's run: render, run the export processors, name and
         *  deliver the files (downloads, a ZIP, or into `destDir`, a folder from
         *  `api.project.pickDirectory`). `settings` is the whole of them, not
         *  merged over the defaults. A `signal` in `options` stops the batch once it
         *  fires, writing nothing of the photo in flight (from Safelight 3.2.10;
         *  before, at its next photo); a failure every later write would meet (a full
         *  disk) stops it too, with `stopped` set on the result. */
        exportPhotos(photos: CatalogPhoto[], settings: ExportSettings, onProgress?: (p: ExportProgress) => void, destDir?: FileSystemDirectoryHandle, options?: ExportPhotosOptions): Promise<ExportResult>;
        /** The same run for several jobs at once (an archive TIFF and a web JPEG,
         *  say), each with its own settings and folder: every photo is decoded
         *  once and drawn once per job. Resolves with one result per job, in
         *  order. Progress counts every file of every job and names the job. A
         *  job that stops (its disk is full) leaves the others running; a signal
         *  stops them all, the photo in flight included (from 3.2.10; before, at
         *  their next file). Needs Safelight 3.2.4. */
        exportPhotos(photos: CatalogPhoto[], jobs: ExportJob[], onProgress?: (p: ExportProgress) => void, options?: ExportPhotosOptions): Promise<ExportResult[]>;
        /** Called after each `exportPhotos` run in this window ends, yours or
         *  another extension's (the Export panel's, Export Recipes'), for a tool
         *  that keeps what the person does: the photos, each job's settings and
         *  folder, and how it went. A run that rejects isn't told. Returns the
         *  unsubscribe function. Needs Safelight 3.3.1. */
        onExport(cb: (run: FinishedExport) => void): () => void;
        /** True when these settings write ProPhoto RGB at 8 bits a channel, where
         *  smooth gradients band: the export asks for 16 bits only for a TIFF or
         *  PNG set to 16. */
        proPhotoAt8Bit(settings: BitDepthSettings): boolean;
        /** The Export panel's line on a finished run: how many photos it exported
         *  and any that fell short of what was asked (8-bit, reduced precision,
         *  without an extension's effect, a ZIP delivered as files). Needs
         *  Safelight 3.2.8. */
        describeResult(result: ExportResult): string;
    };
    /** Lower-level catalogue persistence, for extensions that add records the core
     *  scan didn't produce (e.g. virtual copies). `addPhotos` durably writes new
     *  records and inserts them into the live grid (optionally right after a given
     *  photo). `getEditState` / `putEditState` read and write a photo's saved
     *  develop recipe (the undo stack) by id — so an extension can, for instance,
     *  clone one photo's edits onto another. Writing the photo open in Develop
     *  reloads it there from the catalogue, which also clears the active tool and the
     *  mask and spot selection. After `putEditState` the photo's grid preview is drawn
     *  again from the stored edit in the background (from Safelight 3.2.8). */
    catalog: {
        addPhotos(photos: CatalogPhoto[], opts?: {
            afterId?: string;
        }): Promise<void>;
        getEditState(photoId: string): Promise<EditState | null>;
        putEditState(editState: EditState): Promise<void>;
        /** Commit `patch`, bag keys by qualified key ("{stageId}.{key}"), over a
         *  photo's param bag as one history step labelled `label`, for a photo that
         *  needn't be open (a Library batch). Computed values in the patch are
         *  kept. The step is stamped as made by your extension (its local history),
         *  stored with every extension's onEditCommit hook run, and the photo's grid
         *  preview drawn from the new look; the photo open in Develop reloads
         *  from it. Resolves true when it changed the photo, false (writing nothing)
         *  when the photo already held every value; rejects for a photo the
         *  catalogue doesn't hold or a patch that isn't an object. Needs
         *  Safelight 3.2.8. */
        applyBagPatch(photoId: string, patch: Record<string, unknown>, label: string): Promise<boolean>;
        /** A catalogue photo's look under its stored cursor, `{ params, paramBag }`,
         *  for a photo that needn't be open: the as-shot defaults for one never
         *  edited. Changes the open photo hasn't committed yet aren't in it. Rejects
         *  for a photo the catalogue doesn't hold. Needs Safelight 3.2.8. */
        getLook(photoId: string): Promise<{
            params: DevelopParams;
            paramBag: Record<string, unknown>;
        }>;
        /** Commit each `{ photoId, params }` patch over that photo's stored settings
         *  (top-level DevelopParams keys, such as exposure, temperature and tint) as
         *  one history step labelled `label`, every photo in one catalogue write: a
         *  Library batch that gives each photo its own values. Steps are stamped as
         *  made by your extension, every onEditCommit hook runs, grid previews are
         *  drawn from the new looks and the photo open in Develop reloads. Two
         *  patches for one photo merge in order; a photo already holding every
         *  value is left out. Every patch is checked first: an unknown setting,
         *  `processVersion`, a value of the wrong kind or a photo the catalogue
         *  doesn't hold rejects the call with nothing written. Resolves to how many
         *  photos changed. Needs Safelight 3.2.8. From 3.2.9 a patch may carry
         *  `paramBag` too, bag keys ("{stageId}.{key}") merged over the photo's bag
         *  in the same step and write, and may leave out `params`; a bag that isn't
         *  an object rejects the call like a bad setting. */
        applyParamPatches(patches: {
            photoId: string;
            params?: Partial<DevelopParams>;
            paramBag?: Record<string, unknown>;
        }[], label: string): Promise<number>;
        /** Rename one photo's file on disk, in place (same folder), preserving its
         *  extension. This is core's own rename path: an atomic native rename (no
         *  full-file copy), carrying the `<file>.safelight.json` sidecar and any
         *  virtual copies along, then updating and persisting the catalogue record —
         *  so ratings, edits and cached previews (keyed by photo id) survive. Pass
         *  the new name WITHOUT extension (core cleans it and re-appends the
         *  original). Returns `{ ok: true, filename }` or `{ ok: false, reason }`;
         *  it never throws for the ordinary failures (collision, missing photo,
         *  virtual copy, disk error). Batch renames that shuffle a numbering range
         *  should rename via a temporary pass first to dodge the collision guard. */
        renamePhoto(photoId: string, newBaseName: string): Promise<RenamePhotoResult>;
        /** The photos the Library grid is currently showing, in display order —
         *  active folder, filters, sort direction, extension grid filters and
         *  extension sorts all applied. React hook; the same list core's ←/→
         *  photo navigation walks, so a strip built on it always agrees with the
         *  grid. Photos of a group closed in the Library stay in it: only the
         *  Library folds them away. `without` names grid-filter contribution ids to leave out, for a
         *  surface that registers a filter and must not narrow itself by it. */
        useVisiblePhotos(options?: {
            without?: readonly string[];
        }): CatalogPhoto[];
        /** Queue a photo's grid preview through core's on-demand loader — the
         *  call a grid cell makes as it scrolls into view. The blob lands on the
         *  record's `thumbnailUrl`. For surfaces that draw thumbnails themselves
         *  (a canvas, a map pin) and so have no <Thumbnail> cell to trigger it. */
        requestThumbnail(photoId: string): void;
        /** Read a photo's grid preview (a JPEG of about 768 px) straight from the
         *  project, for a scan that walks the whole catalogue. It is not made resident:
         *  the photo's `thumbnailBlob` and `thumbnailUrl` are untouched and nothing is
         *  cached, so the caller owns the blob and a scan of a large project does not
         *  fill memory. Resolves to null when the photo has none. Core releases the
         *  `thumbnailBlob` / `thumbnailUrl` of photos far from view once many previews
         *  are loaded, so read them with this rather than from the record. */
        readPreview(photoId: string): Promise<Blob | null>;
        /** The camera's own JPEG inside a RAW photo: the largest embedded one that
         *  decodes, with its Exif stripped (the rendering the camera made, not
         *  Safelight's). It is read from the original on each call, so it costs a
         *  read of the file, and the caller owns the blob. Resolves to null for a
         *  file that isn't RAW, for a format whose embedded preview can't be
         *  trusted, for a photo or file handle that is missing, when access to the
         *  original isn't already granted (it never asks), and when nothing in the
         *  file decodes. Decode it with `createImageBitmap(blob, {
         *  colorSpaceConversion: "none", imageOrientation: "none" })` to read it as
         *  the camera wrote it (since 3.2.8). */
        embeddedPreview(photoId: string): Promise<Blob | null>;
        /** Whether a photo's file still holds what a result was made from. Keep what
         *  this returns, undefined included, with anything costly you make from a
         *  photo's pixels (a model's mask, an analysis); once it returns something
         *  else for the photo, another program has saved other contents over the file
         *  and the result is out of date. It stays the same for a file only read
         *  again, moved or, as far as Safelight can tell, given a new date, so little
         *  is made twice from the same pixels. A virtual copy gives its original's. A turn or an edit doesn't
         *  move it. Undefined for a file that never changed since its import. Needs
         *  Safelight 3.3.1. */
        contentsRevision(photo: Pick<CatalogPhoto, "fileRevision">): string | undefined;
        /** The Library's photo right-click menu, for a surface that lists photos.
         *  Wire `onContextMenu` to each cell and render `overlays` inside the
         *  surface; the menu carries the built-in actions (open, rename, copy/paste
         *  settings, rotate, re-import, export data, remove, delete from disk) and
         *  every registerGridMenuItem contribution, with the grid's dialogues. React
         *  hook. */
        usePhotoActions(): PhotoActions;
        /** A click on photo `id` in a surface that lists photos, taken as the
         *  Library grid takes it: Shift extends the selection to it over
         *  `orderedIds` (the order your surface shows them in), Ctrl or Cmd adds or
         *  removes it, and a plain click selects it alone. `e` is the click, React's
         *  or the DOM's. Needs Safelight 3.2.9. */
        selectByClick(id: string, e: Pick<MouseEvent, "shiftKey" | "ctrlKey" | "metaKey">, orderedIds: readonly string[]): void;
        /** Mount the Library's culling shortcuts (ratings, flags, colour labels,
         *  rotate, remove/delete, rename, reveal, select-all, prev/next) for as
         *  long as the calling component is mounted — so a photo surface docked in
         *  Develop culls exactly like the grid. Combos stay rebindable in
         *  Preferences ▸ Shortcuts, and Develop's own bindings keep priority where
         *  they overlap (Delete belongs to a selected mask component). React hook. */
        useCullingShortcuts(options?: CullingShortcutOptions): void;
        /** Remove photos from the catalogue as core's Remove does: after its
         *  confirmation, in its words, when Preferences asks for one (a photo whose
         *  original is missing isn't said to stay on disk). The files are never
         *  touched. Needs Safelight 3.2.10. */
        removeFromCatalog(ids: string[]): Promise<void>;
        /** Read the full metadata of the photo the person is looking at when
         *  import left it pending (`metadataPending`); null stops. Reads queue, and
         *  only the last photo asked for is read, so arrowing through the grid reads
         *  the photo it stops on. */
        settleSelectedPhoto(id: string | null): Promise<void>;
        /** The histogram of a photo's saved edit (fresh defaults when it has none),
         *  rendered from its grid thumbnail, so it is quick to recompute on every
         *  selection. Null without WebGL or when the photo can't be read. */
        renderHistogram(photo: CatalogPhoto): Promise<HistogramData | null>;
        /** The photo open in Develop (the active photo), or undefined. React hook;
         *  a write to any other photo leaves it alone. */
        useActivePhoto(): CatalogPhoto | undefined;
        /** The ids a command on "these photos" acts on: the selection, else the
         *  active photo, else none. Core's rating, rotate and delete shortcuts use
         *  the same rule. Needs Safelight 3.2.8. */
        targetIds(): string[];
        /** The target photos (as targetIds) in the catalogue's order. React hook.
         *  Needs Safelight 3.2.8. */
        useTargetPhotos(): CatalogPhoto[];
        /** Put the photos in one new stack (a burst, a bracket), `opts.cover` (one
         *  of them) as its cover; a photo in another stack leaves it. The grid shows
         *  a collapsed stack as its cover alone, and ←/→ culling, select all and
         *  `useVisiblePhotos` follow what is shown. Written like a rating: no undo
         *  entry. Does nothing for fewer than two photos in the catalogue. */
        setStack(ids: string[], opts?: {
            cover?: string;
        }): Promise<void>;
        /** Take the photos out of their stacks. A stack left with one photo is no
         *  stack. */
        clearStack(ids: string[]): Promise<void>;
        /** Store `token` as the photos' `inputProfile`, or with null clear it:
         *  what your InputProfileResolver is handed for them. Opaque to core;
         *  synced between windows and written like a rating (no undo entry). The
         *  photos load again in Develop, and edited thumbnails are drawn again.
         *  Only the extension holding the input profile resolver may call it;
         *  any other call is rejected. Needs Safelight 3.2.3. */
        setInputProfile(ids: string[], token: string | null): Promise<void>;
        /** Run `run` and make the rating, flag, colour label, keyword and turn
         *  changes it writes through useCatalogStore one undo step, so Ctrl+Z takes
         *  back a command that writes in several calls (a keyword rename that adds
         *  the new name, then takes the old one off) with one press. `label` follows
         *  "Undid" or "Redid" in the notice the undo shows, lower case, such as
         *  "rename of keyword “beach”". `hooks.onUndo` and `hooks.onRedo` are called
         *  once the step's undo or redo is written, to put your own state (a keyword
         *  tree) back in step with the photos. A call inside another joins it; one
         *  that changes nothing makes no step; one whose `run` throws keeps what it
         *  wrote as one step and rethrows. While `run` runs, every metadata change
         *  in the window joins the step, so keep it to one command's writes. Resolves
         *  to what `run` returns. Needs Safelight 3.2.10. */
        groupUndo<T>(label: string, run: () => T | Promise<T>, hooks?: {
            onUndo?(): void;
            onRedo?(): void;
        }): Promise<T>;
        /** Say a change to many photos is about to start (a Sync across a
         *  selection): with the open project's history on and the person's
         *  Preferences asking for it, Safelight takes a snapshot first, so the
         *  batch can be taken back. Resolves once it is taken, or at once; it
         *  never rejects. Needs Safelight 3.2.10. */
        beforeBatch(label: string, ids: string[]): Promise<void>;
        /** The stack photo `id` belongs to among all the catalogue's photos: its
         *  id, its members in catalogue order and its cover (the marked member with
         *  the lowest id, else the first member). Null for a photo in no stack. */
        stackOf(id: string): {
            stackId: string;
            ids: string[];
            cover: string;
        } | null;
        /** When photo `id`'s edit last changed (ms since the epoch): the time of the
         *  step its history stands on. Undefined for a photo never edited, or with
         *  every step undone. Read from the history, so it follows undo and other
         *  windows' edits. A grid filter or sort that calls it sets `readsEdits`.
         *  Needs Safelight 3.2.6. */
        editedAt(id: string): number | undefined;
        /** editedAt as a React hook, for a thumbnail badge or a panel: draws again
         *  when this photo's edit time changes. Needs Safelight 3.2.6. */
        useEditedAt(id: string): number | undefined;
        /** The name a photo is shown by: its filename, with a virtual copy's
         *  name added ("IMG_0001_copy.NEF"). */
        photoDisplayName: typeof photoDisplayName;
        /** Write `.safelight.json` sidecars (ratings, labels, edits) next to the
         *  photos' files; resolves with how many were written. */
        exportPhotoData(ids: string[]): Promise<number>;
        /** The Library's thumbnail sizes in pixels: what `useUIStore`'s
         *  `setGridSize` accepts, in the steps its zoom shortcuts take. */
        gridSize: {
            readonly min: number;
            readonly max: number;
            readonly step: number;
        };
    };
    /** Messages between the app's windows: catalogue changes, edit updates and
     *  the like, from other windows and this one. Returns an unsubscribe fn. */
    events: {
        onBroadcast: typeof onBroadcast;
        /** The window event the Focus keyword input shortcut (K by default)
         *  dispatches in Library. The panel holding the keyword field listens for
         *  it with `window.addEventListener` and focuses the field. */
        FOCUS_KEYWORD_INPUT: "sl-focus-keyword-input";
    };
    /** The project folder's tree, as the Folders panel edits it. Paths are
     *  relative to the project root ("" is the root). Each operation moves the
     *  files on disk and updates the catalogue and the tree. */
    project: {
        createFolder(parentRel: string, name: string): Promise<string | null>;
        renameFolder(rel: string, newName: string): Promise<void>;
        moveFolder(srcRel: string, destParentRel: string): Promise<void>;
        movePhotos(ids: string[], destRel: string): Promise<void>;
        deleteFolder(rel: string): Promise<void>;
        /** Ask the person for a folder to write into; null when they cancel. On
         *  the desktop the handle carries its absolute path (`pathOf`). From
         *  Safelight 3.2.9 a desktop folder handle's `getFileHandle` and
         *  `getDirectoryHandle` reject a name that isn't there with a
         *  NotFoundError unless `create` is set, as the browser's do; before, they
         *  opened any name, so use `holds` to ask whether one is there. */
        pickDirectory(id: string): Promise<FileSystemDirectoryHandle | null>;
        /** Ask the person for a folder to write into and keep it across launches:
         *  resolves with the folder and a token to store (in `api.settings`, say),
         *  or null when they cancel. Only a folder picked here is ever kept; the
         *  record of it stays with Safelight, and the token opens it for your
         *  extension alone. Pass the token of the folder it replaces to open the
         *  dialogue there; that one stays kept until you forget it. In the browser
         *  build a token lasts until the page is loaded again. Needs Safelight
         *  3.2.4. */
        pickKeptDirectory(id: string, replacing?: string | null): Promise<{
            token: string;
            folder: FileSystemDirectoryHandle;
        } | null>;
        /** The folder a token names, or why it can't be written into now. Asks the
         *  disk each call, so call it when the folder is about to be used or shown,
         *  not on every render. It writes nothing to find out, so on Windows a
         *  folder whose permissions refuse writes still opens: the first file
         *  written there fails (an export stops with the reason), and that is when
         *  to offer another folder. Rejects when Safelight can't read its record
         *  of kept folders just now (another program holds the file); try again
         *  later. Uninstalling the extension forgets its kept folders.
         *  With `toRead` you are only going to read it (a folder you watch), so one
         *  that can't be written into opens as well, and the only problems are
         *  "gone" and "unknown". Needs Safelight 3.3.1. */
        openKeptDirectory(token: string, options?: {
            toRead?: boolean;
        }): Promise<KeptDirectory>;
        /** Let a kept folder go once nothing of yours uses its token. */
        forgetKeptDirectory(token: string): Promise<void>;
        /** The absolute path behind a desktop folder handle, else null. */
        pathOf(handle: unknown): string | null;
        /** Whether folder `dir` has a file or folder called `name` now, such as
         *  before writing a file you mustn't write over. Without
         *  `caseInsensitive` the name is looked up as the disk looks it up: another
         *  case matches on Windows and macOS and not on Linux. With it, the
         *  folder's listing is read, and a name differing only in case or in how
         *  its accents are encoded counts on every system. Rejects a name that
         *  isn't one plain entry name. Needs Safelight 3.2.9. */
        holds: typeof folderHolds;
        /** The size and modification time of folder `dir`'s file `name` now, or null
         *  when it isn't there: ask again to learn that another program saved it. On
         *  the desktop none of the file is read, however large. Rejects a name that
         *  isn't one plain entry name, and while another program keeps the file to
         *  itself, as some do on Windows until they have written it. Needs Safelight
         *  3.3.1. */
        fileInfo: typeof fileInfo;
        /** Show a path in the OS file manager; false outside the desktop app. */
        reveal(path: string): Promise<boolean>;
        /** Move the photos' files to the OS trash (Recycle Bin) and take them out
         *  of the catalogue, as the grid's Delete from disk does: the same
         *  confirmation first, and the same report of anything that couldn't go.
         *  Virtual copies are skipped; a file that can't be trashed stays in the
         *  catalogue. Resolves with what was done, or null when the person
         *  cancelled, the build can't trash files, or a confirmation is already
         *  open. Needs Safelight 3.2.9. */
        trashPhotos(ids: string[]): Promise<{
            deleted: number;
            skippedCopies: number;
            failed: {
                filename: string;
                message: string;
            }[];
        } | null>;
        /** Whether trashPhotos can run here: false in the browser build. Needs
         *  Safelight 3.2.9. */
        canTrashPhotos(): boolean;
        /** Keep the open project's catalogue, project history and previews in this
         *  computer's own data instead of the folder's `.safelight`, for a folder
         *  several computers open at once (a shared drive, a folder a sync tool
         *  keeps), so each computer writes only its own and only the photos are
         *  shared. The catalogue open now is saved, copied with its history into
         *  this computer's data, and the project opened again on the copy; the
         *  folder's `.safelight` is only read, never changed, and this computer
         *  writes nothing there again. Resolves true once it is kept (already, or
         *  now); false with no project open, or in the browser build. Rejects when
         *  the copy fails, with the project open again as it was. A call made while
         *  a project opens waits for it; calls made while one runs share it.
         *  moveCatalogueToFolder takes it back. A library source's catalogue is
         *  always kept here. Needs Safelight 3.2.10. */
        keepOnThisComputer(): Promise<boolean>;
        /** Move the open project's catalogue, kept on this computer, back into its
         *  folder with the ratings and edits made here. Safelight shows the person what
         *  changed here and in the folder, asks whose change stays where both changed
         *  the same thing, keeps both catalogues as they were, and opens the project on
         *  the folder's. The project's offline copies go. Resolves true once it is
         *  moved; false when the catalogue isn't kept here, they said no, or it couldn't
         *  be moved, which Safelight tells them. Needs Safelight 3.3.1. */
        moveCatalogueToFolder(): Promise<boolean>;
        /** Whether the open project's catalogue is kept on this computer. Needs
         *  Safelight 3.2.10. */
        isKeptOnThisComputer(): boolean;
        /** isKeptOnThisComputer as a React hook. Needs Safelight 3.2.10. */
        useKeptOnThisComputer(): boolean;
        /** Whether the open project's folder isn't there (its drive is unplugged)
         *  and the project is open on the catalogue kept on this computer. Every
         *  photo is marked `missing`, ratings and edits are saved as ever, and
         *  nothing on disk can be changed; the project opens again by itself once
         *  the folder is back. A project whose catalogue isn't kept here doesn't
         *  open without its folder. Needs Safelight 3.3.1. */
        isFolderAway(): boolean;
        /** isFolderAway as a React hook. Needs Safelight 3.3.1. */
        useFolderAway(): boolean;
    };
    /** Bring files into the open project from outside it (a tether, a watch
     *  folder, a download), and open photos kept elsewhere as a project of their
     *  own (library sources). Also the Library's own rules: the photos a drag
     *  carries and how its filter reads. */
    library: {
        /** Write each file into `folder` of the open project (relative to its root,
         *  "/" between names; created if missing; the root when omitted) and import
         *  it as a photo, as the project scan imports a new file: previews, EXIF,
         *  then the grid and the Folders panel. `keywords` are added to the ones the
         *  file carries. One result per file, in order: `{ name, id }`, or
         *  `{ name, error }` when it was not taken. A name that is not one plain
         *  entry name (separators, `..`, a drive letter), a folder that leaves the
         *  project, a name already in use, an unsupported type, a file over 512 MiB
         *  and a read-only folder are all refused with a message; nothing is
         *  overwritten. With `unique`, a name in use is numbered instead
         *  ("a-2.jpg"), the files of the call that share a base name with one
         *  number, and each file taken says the name written as `savedAs` (3.2.8).
         *  Calls run one at a time. */
        importFiles: typeof importFiles;
        /** Bring the Library up to date with files that are already in the open
         *  project, by their paths relative to its root ("2024/trip/a.tif"): one
         *  another program put there is imported as a photo, and one the catalogue
         *  holds is read again as Re-import does (`updated`), its rating, keywords
         *  and edits kept. The files themselves are never written or removed. One
         *  result per path, in order. Calls run one at a time, with importFiles'.
         *  Needs Safelight 3.3.1. */
        importInPlace: typeof importInPlace;
        /** Offer photos kept somewhere other than a folder on disk (a photo server)
         *  as a project the person opens like a folder: the source's folders are
         *  the Folders tree, its photos the grid, rated, edited and exported as any
         *  others. The catalogue, previews and edits stay in Safelight's own data;
         *  the source is only read, never written. Registering an id you hold
         *  replaces it; another extension's is refused. A project stays bound to
         *  the extension and the `library` it opened with: registering another
         *  library closes it, and while no registration matches (the extension
         *  stopped) it reads as offline. Needs Safelight 3.2.4. */
        registerSource(source: LibrarySourceContribution): void;
        /** Remove a source you registered. A project open on it closes. */
        unregisterSource(id: string): void;
        /** React hook: every registered source, in registration order. */
        useSources(): LibrarySourceEntry[];
        /** Open source `id` as the project, as Open Folder opens a folder. */
        openSource(id: string): Promise<void>;
        /** React hook: the source the open project is, or null for a folder (or no
         *  project). */
        useOpenSource(): {
            id: string;
            name: string;
        } | null;
        /** The originals kept for source `id`'s library (one of yours): how many,
         *  and the bytes they take on this computer. Needs Safelight 3.2.4. */
        keptOriginals(id: string): Promise<{
            count: number;
            bytes: number;
        }>;
        /** Remove the originals kept for source `id`'s library (one of yours), but
         *  for those in use (the photo open in Develop, photos being exported). Each
         *  is read from the source again when it is next needed. Needs Safelight
         *  3.2.4. */
        clearKeptOriginals(id: string): Promise<{
            removed: number;
            kept: number;
        }>;
        /** Small linear copies of RAWs kept on this computer, which Develop draws
         *  from while the project's folder is away (api.project.isFolderAway). A
         *  copy is the photo's entry in the develop-preview cache, at the size set
         *  in Preferences ▸ Previews (3072 px on the long edge by default), so an
         *  edit looks the same on it as with the RAW there; unlike a cached entry
         *  it stays until it is removed, whatever the cache's limit, and Clear
         *  cache leaves it. Copies are never photos of the project and never
         *  exported: an export skips a photo whose original is missing and says so.
         *  Needs Safelight 3.3.1. */
        offlineCopies: {
            /** Make copies of the photos `ids` (RAWs only; virtual copies share their
             *  original's). One already cached is kept as it is; the rest are decoded,
             *  a few at a time, about 2 s and 40 MB each. `onProgress` counts those
             *  decoded; `signal` stops after the ones under way, and the copies made
             *  stay. Resolves with the ids by outcome: `made`, `failed` (the file
             *  couldn't be read or decoded), `notRaw`, and `full` when it stopped
             *  because the disk took no more. Rejects in the browser build, with no
             *  project open, while its folder is away, and for a project whose
             *  catalogue isn't kept on this computer (api.project.keepOnThisComputer),
             *  as that wouldn't open without its folder. */
            make: typeof makeOfflineCopies;
            /** The open project's copies: the photos that have one, how many files and
             *  bytes they are, and what other projects' copies take (`elsewhere`). */
            list: typeof offlineCopies;
            /** Remove the copies of the photos `ids`, or all of the open project's. */
            remove: typeof removeOfflineCopies;
            /** Remove every project's copies. */
            removeEverywhere: typeof removeEveryOfflineCopy;
        };
        /** Offer a decoder for formats Safelight already imports: HEIC, a RAW
         *  format, JPEG and so on (a file extension Safelight doesn't import is
         *  left out, with a warning). It joins the end of each format's list in
         *  Preferences ▸ File formats, after Safelight's own decoder, and is tried
         *  in the order the person sets there: a decoder that answers null, throws,
         *  answers an image core can't use or runs past its time limit (60 s and
         *  2 s a megabyte) passes the file to the next. Decodes run one at a time
         *  per decoder (one past its time limit is abandoned, its signal aborted),
         *  so decode in a Worker of your own to keep the window responsive. A
         *  decoder for only some of a format's files gives `accepts` (3.2.7): a
         *  file it declines skips its queue and keeps the keys and marks it would
         *  have without it. Throw an error with `transient: true` for a failure
         *  that may pass (3.2.7). Develop, exports, headless renders and grid previews use
         *  the order; a RAW's camera preview and its metadata stay Safelight's.
         *  See ImageDecoderContribution and DecodedImageResult for what an answer
         *  must hold. Registering an id you hold replaces it. Dropped when the
         *  extension stops. Needs Safelight 3.2.6. */
        registerDecoder(decoder: ImageDecoderContribution): void;
        /** Take back a decoder you registered. Needs Safelight 3.2.6. */
        unregisterDecoder(id: string): void;
        /** React hook: every decoder, Safelight's then extensions', with the
         *  formats each reads. Needs Safelight 3.2.6. */
        useDecoders(): readonly ImageDecoderInfo[];
        /** Show a kind of file Safelight doesn't open in the Library, such as video
         *  clips. Each file is a photo record as any other: the project scan imports
         *  it, it is rated, sorted, stacked, moved and renamed, and its
         *  `fileHandle` is the file itself. Its picture is the still you give:
         *  the grid shows it, Develop opens and edits it, and an export writes it,
         *  saying so. `mimeType` tells such a photo from the others. Registering an
         *  id you hold replaces it. A project open already is read again to find the
         *  files. While your extension is off they show as missing originals, with
         *  their ratings and edits kept. See FileTypeContribution. Needs Safelight
         *  3.4.0. */
        registerFileType(type: FileTypeContribution): void;
        /** Take back a file type you registered. Needs Safelight 3.4.0. */
        unregisterFileType(id: string): void;
        /** The EXIF and XMP Safelight reads when it imports a file, read before it
         *  is imported (to name it, sort it or file it by date): `exif`, the
         *  capture time as `dateCreated` (else the file's modification time), the
         *  XMP `rating` and `keywords`, and the file's `size`. A desktop file handle reads only the file's
         *  first MiB; in a HEIF, X3F or CRW file, also the parts that hold them. Null for a type Safelight doesn't
         *  import, or a file that can't be read. Needs Safelight 3.2.8. */
        readMetadata: typeof readMetadata;
        /** Whether Safelight imports a file of this name (the project scan's
         *  rule). Needs Safelight 3.2.8. */
        isSupportedName(name: string): boolean;
        /** Whether a file of this name is one of the RAW formats Safelight opens,
         *  by its extension: a photo whose name it takes is developed from the
         *  sensor data, and shows its camera preview until that decode lands.
         *  Needs Safelight 3.2.9. */
        isRawName(name: string): boolean;
        /** The format of a file of this name, by its extension: one for JPG and JPEG,
         *  one for each kind of RAW. Null for a file Safelight doesn't open itself,
         *  such as one an extension's registerFileType covers. Needs Safelight 3.4.0. */
        fileFormat(name: string): FileFormat | null;
        /** When a photo was taken, from its EXIF: the camera's clock reading with its
         *  sub-seconds, in milliseconds on one fixed clock (read as UTC, so only
         *  differences mean anything and a daylight-saving change can't reorder a
         *  time-lapse). Null without a usable time. Needs Safelight 3.2.9. */
        captureTimeMs(exif: Pick<ExifData, "dateTimeOriginal" | "subSecTimeOriginal">): number | null;
        /** A photo's shutter speed in seconds, read from its EXIF text ("1/250",
         *  "2.5s"); null without a usable speed. Needs Safelight 3.2.9. */
        shutterSeconds(exif: Pick<ExifData, "shutterSpeed">): number | null;
        /** React hook: the memory cards in the computer now, each a mounted volume
         *  holding a DCIM folder: `{ id, name, path, folder }`. `id` is new for
         *  each card put in, even in the same slot; `folder` is the card's root,
         *  read-only (it lists and reads, and can't write, make or remove
         *  anything). Checked every few seconds and when the window comes to the
         *  front, while a component uses the hook; the list keeps its identity
         *  while nothing changes. Empty in the browser build. Needs Safelight
         *  3.2.8. */
        useMemoryCards(): MemoryCard[];
        /** `useMemoryCards` outside React: calls `listener` with the cards once
         *  the first check answers (those already in, maybe none), then each time
         *  they change (one put in or taken out), checking while subscribed.
         *  Returns the unsubscribe; core drops it when your extension stops.
         *  Needs Safelight 3.2.8. */
        onMemoryCards: typeof onMemoryCards;
        /** The photos a drag carries, from the Library grid or any surface of
         *  yours, to a folder, a collection, a keyword or a drop target of yours:
         *  `set` puts the ids on a `dragstart`, for the target to copy or move;
         *  `has` tells a `dragover` whether to take it, from the type alone, which
         *  is all a drag shows before the drop; `read` gives the ids a `drop`
         *  carries, or null for none. Each takes React's drag event or the DOM's.
         *  The type is the one extensions have written by hand, so a drop target
         *  built on it takes their drags too. Needs Safelight 3.2.9. */
        photoDrag: {
            readonly type: "application/x-safelight-photos";
            set(e: {
                readonly dataTransfer: DataTransfer | null;
            }, ids: readonly string[]): void;
            read(e: {
                readonly dataTransfer: DataTransfer | null;
            }): string[] | null;
            has(e: {
                readonly dataTransfer: DataTransfer | null;
            }): boolean;
        };
        /** Whether the Library filter narrows the grid at all: a rating other
         *  than "≥ 0", a flag, a colour label, a keyword or the Edited filter, or
         *  a grid filter with `onClear` (which "Clear filters" resets) hiding any
         *  photo. It reads the catalogue and the grid filters as they are now, so
         *  subscribe to both where you call it while rendering. Needs Safelight
         *  3.2.9. */
        isFilterActive(filter: LibraryFilter): boolean;
        /** The sign each rating comparison is shown by, as in "≥ 3★". Needs
         *  Safelight 3.2.9. */
        ratingOpSymbols: Readonly<Record<RatingOp, string>>;
    };
    /** File names from metadata: a template of {tokens} and text, filled from a
     *  file's name and EXIF, as Advanced EXIF Tools renames and Card Ingest
     *  names. A subject is `{ filename, exif, dateCreated?, folderName? }`, so a
     *  file not yet imported can be named (`api.library.readMetadata`), and a
     *  catalogued photo is one given its folder's name. Options: `index` (the
     *  subject's place in its batch: {seq}, {letter}), `seqStart`, `seqStep`,
     *  `seqPad` (1, 1, 3) and `caseMode`. Needs Safelight 3.2.8. */
    naming: {
        /** Every token, grouped, with a label and a sample, for a palette. Group
         *  names and labels are in the app's language as it is when read. */
        tokens: typeof NAME_TOKENS;
        /** A filename-safe base name (no extension); unknown tokens drop out. */
        render: typeof renderName;
        /** A folder path, "/" between folders, each rendered as `render` does and
         *  the empty ones left out. */
        renderFolder: typeof renderFolder;
        /** Free text (a caption) with its tokens filled: values as they are, and a
         *  {word} that is no token kept. */
        expand: typeof expandName;
        /** The {tokens} of a template that aren't tokens, as written. */
        unknownTokens: typeof unknownTokens;
    };
    /** Reach a server whose address the person typed in (the manifest declares
     *  `permissions.userOrigins`; Safelight 3.2.4), reach the origins the
     *  manifest declares in `permissions.network` without CORS, sign in
     *  through the browser (Safelight 3.2.5), and download a large file such as
     *  a model once and keep it (`cachedFile`, Safelight 3.2.10): see
     *  NetworkAPI. */
    network: NetworkAPI;
    /** Run a model that finds something in a photo (a subject, the sky) on the
     *  person's computer, once per photo for every extension that names the
     *  same file, and draw its mask with Edge and Feather: see ImageModelsAPI.
     *  Needs Safelight 3.2.10; absent on older builds. */
    imageModels: ImageModelsAPI;
    /** Keep a sign-in token or a key encrypted by the OS keychain: see
     *  SecretsAPI. Needs Safelight 3.2.5. */
    secrets: SecretsAPI;
    /** Open live connections (WebSockets) to a server whose address the person
     *  typed in and allowed (the manifest declares `permissions.userSockets`):
     *  see SocketsAPI. Needs Safelight 3.2.5; absent on older builds. */
    sockets: SocketsAPI;
    /** Run a native program the person chose, such as the `gmic` command-line
     *  program (the manifest declares `permissions.programs`): see ProgramsAPI.
     *  Needs Safelight 3.2.6; absent on older builds. */
    programs: ProgramsAPI;
    /** Save a file where the person chooses, such as an export of your settings
     *  or a look table: on the desktop the OS save dialogue opens in Downloads at
     *  `name`, cleaned to one file name every system takes, and the file is
     *  written where the person points it; in the browser it is a download.
     *  Resolves false when the person cancels the dialogue, and true once the
     *  file is written or the download is handed to the browser, which can't
     *  report a cancel; rejects when the write fails. Needs Safelight 3.2.9.
     *  `readRange` reads part of a file instead of all of it (3.3.1). */
    files: {
        /** Save `text` as UTF-8. `mime` types the browser's download
         *  (default `text/plain;charset=utf-8`). */
        saveText(name: string, text: string, mime?: string): Promise<boolean>;
        /** Save `data`'s bytes. `mime` types the browser's download (default a
         *  Blob's own type, else `application/octet-stream`). */
        saveBytes(name: string, data: Blob | Uint8Array, mime?: string): Promise<boolean>;
        /** Bytes [start, end) of the file behind `handle`, such as one from
         *  `api.project.pickDirectory`, clipped to the file's end, with the whole
         *  file's `size` and `lastModified`. On the desktop a handle's `getFile()`
         *  reads the whole file into memory and can't read one over 2 GB, so walk a
         *  large one in ranges. Never writes. Rejects when the file can't be read.
         *  Needs Safelight 3.3.1. */
        readRange(handle: FileSystemFileHandle, start: number, end: number): Promise<FileSlice>;
    };
    /** Presets: the file formats and the descriptions the Presets panel and
     *  Copy Settings share. */
    presets: {
        /** The registered preset importers. React hook. */
        useImporters(): RegisteredPresetImporter[];
        /** The labels of the extension stages a preset's paramBag carries. */
        describeBag(bag: Record<string, unknown> | undefined): string[];
        /** What a preset changes, for its tooltip. */
        summarize(params: Partial<DevelopParams>): PresetDiff[];
        /** The adjustments a preset can be saved with from these params and bag:
         *  core fields, the display transform's params, then every extension
         *  stage's, as the save dialogue lists them. */
        fields(params: DevelopParams, paramBag: Record<string, unknown>): PresetField[];
        /** Download a preset as a Safelight JSON preset file. */
        exportFile(name: string, params: Partial<DevelopParams>, group?: string, paramBag?: Record<string, unknown>): void;
        /** Read a Safelight JSON preset, or another app's through the importers. */
        importFile(file: File, importers: readonly PresetImporterContribution[]): Promise<PresetImportOutcome>;
        /** Open the file picker for one file; null when cancelled. */
        pickFile(accept: string): Promise<File | null>;
        /** The picker's `accept` string for these importers. */
        pickerAccept(importers: readonly PresetImporterContribution[]): string;
    };
    /** The Extensions window. `openStore` opens it, on a store category's list
     *  when given one (a category key such as "preset"). */
    extensions: {
        openStore(category?: string): void;
        /** React hook: whether the installed extensions have finished starting at
         *  launch. Until then, data another extension owns may still be waiting
         *  for it, so hold back on calling it missing. Needs Safelight 3.2.8. */
        useSettled(): boolean;
    };
    /** Accessibility overlays (high contrast, colour-vision filters, larger text
     *  and controls, reduced motion and transparency, OS sync, keyboard canvas
     *  editing), read from the app settings. `activate` applies them and follows
     *  the settings, theme and OS; `deactivate` removes every trace. Both are
     *  idempotent. Which one ran last is kept for the next launch: overlays that
     *  were on come back before the theme is shown, and go once the installed
     *  extensions have loaded unless an extension called `activate`. */
    accessibility: {
        activate(): void;
        deactivate(): void;
        /** React hook: whether keyboard canvas editing is on (the overlays active
         *  and the setting on): an on-image tool then shows number fields for what
         *  it otherwise drags. Needs Safelight 3.2.0. */
        useKeyboardCanvasEditing(): boolean;
    };
    /** The native window controls drawn over the title bar (Windows, Linux). */
    titleBar: {
        /** Recolour them to the CSS colour variable behind the calling bar while
         *  it is mounted, following theme changes. React hook. */
        useOverlay(bgVar: string): void;
    };
    /** The welcome screen, for a component in its `welcome-background` or
     *  `welcome-toolbar` slot: the cards' places and what the pointer does, in the
     *  background layer's layout pixels. Needs Safelight 3.4.0. */
    welcome: {
        /** React hook: the stage, one object for as long as the screen shows; null
         *  in any other component. */
        useStage(): WelcomeStage | null;
    };
    /** The open project's history, a real git repository: commits, diffs per
     *  photo and setting, checkouts and merges written back as ordinary edits,
     *  branches, tags, https remotes and packs. Only an extension whose manifest
     *  declares `permissions.git` gets it; for every other it is undefined, as
     *  it is in the browser build. See GitAPI. Needs Safelight 3.2.10. */
    git?: GitAPI;
    /** Developer Tools' reach into core: the dev-folder loader (which holds the
     *  privileged filesystem), the reads behind its Pipeline and Variables tabs,
     *  and the window's Chrome DevTools. Only the Developer Tools extension
     *  (`safelight.devtools`) gets it; for every other extension, and for
     *  `window.safelight`, it is undefined. */
    devtools?: {
        devFolder: {
            /** Load the extensions in the configured dev folder and follow changes
             *  to it. Idempotent. */
            init(): void;
            /** Unload them and stop following. */
            teardown(): void;
            /** Pick, rescan or clear the folder, with each extension's status. */
            Controls: (props: DevFolderControlsProps) => JSX.Element;
        };
        pipeline: {
            /** The process versions the program can be shown for. */
            versions: readonly ProcessVersion[];
            useOpenVersion(): {
                photoId: string | null;
                version: ProcessVersion;
            };
            useRows(version: ProcessVersion): PipelineRow[];
            useScreen(): ScreenTarget;
        };
        /** Every shared variable in this window, with its history and
         *  subscribers. Write through your own `api.variables`. */
        variables: VariablesInspector;
        /** The GPU's vendor, renderer, GLSL version and texture limit, probed once. */
        webglInfo(): WebGLInfo | null;
        /** The running app's version. */
        appVersion(): Promise<string>;
        /** Open, close and reload this window's Chrome DevTools; undefined
         *  outside the desktop app. */
        electron: NonNullable<Window["safelightNative"]>["devtools"];
        /** The desktop app's platform and Electron / Chromium versions, Chromium's
         *  GPU feature status and per-process CPU and memory; undefined outside the
         *  desktop app. `gpuInfo` and `metrics` are undefined in older desktop
         *  builds. */
        native?: {
            platform: NonNullable<Window["safelightNative"]>["platform"];
            versions: NonNullable<Window["safelightNative"]>["versions"];
            gpuInfo?: NonNullable<NonNullable<Window["safelightNative"]>["diagnostics"]>["gpuInfo"];
            metrics?: NonNullable<NonNullable<Window["safelightNative"]>["diagnostics"]>["metrics"];
        };
        /** Every extension this window knows of: running, turned off, failed to
         *  start, or sitting in the dev folder. Absent before Safelight 3.2.6. */
        extensions?: DevtoolsExtensions;
        /** What the live Develop view last drew, the stages the GPU refused and the
         *  values a stage was drawn with. Absent before Safelight 3.2.6. */
        render?: DevtoolsRender;
    };
    /** Shared variables: named JSON values any extension can register, read,
     *  subscribe to and write, synced across windows. A set() from an extension
     *  that hasn't seen the current value is refused and reported; use update()
     *  for read-modify-write. See docs/dev/api/stores.md. */
    variables: SharedVariablesAPI;
    /** Console commands: register a verb the Terminal and the `safelight` CLI
     *  run, and run other extensions' verbs (with `permissions.commands`). See
     *  CommandsAPI. Needs Safelight 3.2.6; absent on older builds. */
    commands: CommandsAPI;
}

export interface ExtensionModule {
    activate(api: SafelightAPI): void;
    deactivate?(): void;
}

// src/extensions/api/store-types.ts

/** A repo found by the official-extension search (GitHub topic). */
export interface ExtensionSearchResult {
    /** "owner/repo" — also the install spec. */
    fullName: string;
    /** The extension's manifest name, from the registry index. Absent on live
     *  search results, where the store shows the repo name instead. */
    name?: string;
    description: string | null;
    stars: number;
    /** Repo creation time (ISO). Drives the store's "New" shelf. Present from the
     *  prebuilt registry index; null on the live-search fallback for repos GitHub's
     *  search payload didn't carry it for. */
    createdAt?: string | null;
    updatedAt: string;
    /** Where this result came from: the prebuilt registry index ("registry") or a
     *  live GitHub search ("live"). The browse grid skips per-card thumbnail
     *  re-resolution for "registry" results — their thumbnail is already baked by
     *  the index build, so a runtime icon/og round-trip would add nothing. */
    source?: "registry" | "live";
    /** GitHub repo topics — the store's category source when `categories` is absent. */
    topics?: string[];
    /** Store category slugs the registry build resolved. Absent on live-search
     *  results and older indexes, where the store reads the topics instead;
     *  [] means the registry found none (shown under Other). */
    categories?: string[];
    /** Slugs of the groups inside the categories (Noise, Sharpness) the registry
     *  put it in. Absent on live-search results and older indexes. */
    groups?: string[];
    /** How often its releases were downloaded. Absent on live-search results. */
    downloads?: number;
    /** Type badge slug from the registry build (module, pipeline, panel), or
     *  null when it found none. */
    type?: string | null;
    /** Search keywords from the extension's manifest. */
    keywords?: string[];
    /** Screenshot URLs (https) from the extension's manifest. */
    screenshots?: string[];
    /** The first moving picture in the extension's description (https), from the
     *  registry build. */
    clip?: string;
    /** The first still picture in the extension's description (https), from the
     *  registry build. Badges don't count. */
    shot?: string;
    /** "owner/repo" extensions it pairs well with, linked both ways by the
     *  registry build. */
    worksWith?: string[];
    /** Where the extension's manifest says its AI model runs. */
    ai?: AiUse;
    /** Present when the registry lists the extension as discontinued. The store
     *  keeps it off Browse, lists it last in searches, and offers its replacement
     *  where it is installed. */
    deprecated?: ExtensionDeprecation;
    /** Owner avatar on the direct avatars CDN — the instant fallback thumbnail and
     *  the card's first paint (no github.com/owner.png redirect). */
    avatarUrl?: string | null;
    /** Best store thumbnail resolved in the main process (manifest icon → custom
     *  social preview → avatar). `custom` is false only for the avatar fallback, so
     *  the card can letterbox it instead of filling the frame. Present when served
     *  from a warm cache; the grid refreshes it via github.thumbnails on open. */
    thumbnail?: ExtensionThumbnail | null;
    /** The versions the registry build read for it. Absent on live-search
     *  results and older indexes; null when the registry row has none. */
    versions?: RegistryVersions | null;
}

/** One version the registry build read: a release, or the default branch's
 *  safelight.json when the extension publishes no releases. */
export interface RegistryVersion {
    version: string;
    from: "release" | "branch";
    tag?: string;
    minAppVersion?: string;
}

/** An extension's latest version (and a newer pre-release), or why the
 *  registry build couldn't read its releases. */
export type RegistryVersions = {
    latest: RegistryVersion;
    prerelease?: RegistryVersion;
} | {
    releaseError: string;
};

/** A resolved browse-card thumbnail. `custom` distinguishes a purpose-made
 *  icon/social-preview (fills the card) from the avatar fallback (letterboxed). */
export interface ExtensionThumbnail {
    url: string;
    custom: boolean;
}

/** One Extensions-store category, as registry.json publishes it. */
export interface StoreCategory {
    slug: string;
    label: string;
    description: string;
}

/** A job inside a category, such as Noise in Detail and repair: small enough
 *  to read all of. */
export interface StoreGroup {
    slug: string;
    label: string;
    /** The category its page is under. */
    category: string;
}

/** A type badge: what an extension adds (Module, Processing, Panel). */
export interface StoreType {
    slug: string;
    label: string;
}

/** The store's categories and their groups in display order, and type badges in
 *  precedence order. */
export interface StoreVocabulary {
    categories: StoreCategory[];
    types: StoreType[];
    /** Absent in an index from before groups. */
    groups?: StoreGroup[];
}

/** Curation lists from the trust registry repo, fetched + normalized (lowercased)
 *  in the Electron main process. `verified` is the human-reviewed allowlist;
 *  `repos`/`owners` are the banned kill-switch; `reason` maps a banned
 *  "owner/repo" or "owner" to a short explanation shown to the user. */
export interface TrustList {
    verified: string[];
    /** For pinned verified entries, the reviewed point per "owner/repo": the
     *  version (and/or commit) a maintainer actually reviewed. Absent for legacy
     *  bare-string entries (verification not pinned to a version). A repo whose
     *  current version is newer than the reviewed version is "stale-verified" — the
     *  code in play is past the review, so the badge/install treat it as unreviewed. */
    reviewed: Record<string, {
        version?: string;
        commit?: string;
    }>;
    repos: string[];
    owners: string[];
    reason: Record<string, string>;
}

/** Normalized GitHub repo metadata for the Extensions store detail view.
 *  A subset of the GitHub repos API, shaped in the Electron main process. */
export interface ExtensionRepoMeta {
    fullName: string;
    description: string | null;
    stars: number;
    openIssues: number;
    updatedAt: string;
    license: string | null;
    topics: string[];
    homepage: string | null;
    htmlUrl: string;
    /** Branch to fetch the README and resolve relative asset links against. */
    defaultBranch: string;
    ownerLogin: string;
    ownerAvatarUrl: string | null;
    hasIssues: boolean;
    hasDiscussions: boolean;
    /** GitHub's social-preview card — a usable thumbnail with no manifest icon. */
    ogImageUrl: string;
}

/** safelight.json at the root of an extension repo. All fields beyond the core
 *  five (id/name/version/main) are optional and additive — older manifests load
 *  unchanged; the store simply shows richer detail when they're present. */
export interface ExtensionManifest {
    /** A letter or digit, then letters, digits, `.`, `_` and `-`. `core` and anything
     *  under `core.`, in any case, belong to Safelight's built-ins and are refused. */
    id: string;
    name: string;
    version: string;
    description?: string;
    author?: string;
    /** Entry ESM bundle, relative to the extension folder, e.g. "dist/index.js". */
    main: string;
    /** Icon URL (absolute, or relative to the repo's default branch). */
    icon?: string;
    /** Store categories, e.g. ["Panels", "Colour"]. Preferred over repo topics. */
    categories?: string[];
    /** Free-form search keywords. */
    keywords?: string[];
    /** Project homepage / docs URL. */
    homepage?: string;
    /** Source repo as "owner/repo" — lets a custom-imported extension self-declare
     *  its repo so the detail view can show its README without a remembered source. */
    repository?: string;
    /** Screenshot URLs (absolute, or relative to the repo's default branch). */
    screenshots?: string[];
    /** "owner/repo" extensions this one pairs well with. The store lists them on
     *  this extension's page, and this one on theirs when it is verified. */
    worksWith?: string[];
    /** SPDX license id, e.g. "MIT". */
    license?: string;
    /** Minimum SafeLight version required, e.g. "1.2.0". Below it the extension
     *  is neither installed nor started. */
    minAppVersion?: string;
    /** Capabilities the extension requests (shown to the user in the store). Only
     *  `network` is *enforced* — declared HTTPS origins are added to the app's
     *  content-security policy, and anything not declared by an installed or
     *  dev-folder extension is blocked. Extensions otherwise run in-app with
     *  ambient access (your catalogue, files); that is NOT confined by this field,
     *  so install only extensions you trust. See EXTENSIONS.md. */
    permissions?: ExtensionPermissions;
    /** The console commands the extension registers (api.commands) that the
     *  `safelight` CLI offers: it reads them here, without starting the
     *  extension, for its help, completion and verbs. One the extension doesn't
     *  register when it runs fails with a message. Needs Safelight 3.2.6. */
    commands?: ManifestCommand[];
    /** Ids of the extensions this one replaces. While it is installed and on,
     *  Safelight turns each of them off once, if installed and on, and says so;
     *  they stay installed, and one the person turns back on stays on. At most
     *  16. Ids under `core` or `safelight` are ignored unless this is an official
     *  extension. Needs Safelight 3.2.6. */
    supersedes?: string[];
    /** The languages the extension's own text comes in: one flat JSON file per
     *  language at locales/<code>.json (BCP 47 codes such as "en", "fr",
     *  "zh-Hant"), read through api.i18n. When the app's language isn't among
     *  them, `fallback` is used, then English. Needs Safelight 3.2.11. */
    languages?: ExtensionLanguages;
    /** Set when the extension runs an AI model on photos: "local" when the model
     *  runs on the person's computer, "server" when photos are sent to one. The
     *  store shows it as the author's own statement; Safelight doesn't check it.
     *  Any other value is ignored. Needs Safelight 3.3.1; older versions ignore
     *  the field. */
    ai?: AiUse;
    /** The file extensions its decoders read, such as [".cr3", ".heic"]: how
     *  Safelight knows, while it is turned off, that it could read a photo nothing
     *  else can. Needs Safelight 3.4.0; older versions ignore it. */
    decodes?: string[];
    /** Where Safelight installed it from, as Safelight wrote it beside the files
     *  (never read from the manifest itself). Missing for a dev-folder copy and
     *  for installs made before Safelight 3.2.10. */
    installedFrom?: InstallOrigin;
}

/** safelight.json's `ai`: where the extension's AI model runs. */
export type AiUse = "local" | "server";

/** safelight.json's `languages`: the codes of the files in locales/, and the
 *  one to use when the app's language isn't among them. */
export interface ExtensionLanguages {
    /** One of `available`. Without it, a language the extension lacks falls
     *  back to English. */
    fallback?: string;
    available: string[];
}

/** Where Safelight installed an extension from. */
export interface InstallOrigin {
    /** "owner/repo", lower-case. */
    repo: string;
    /** The release's tag; null for a branch install. */
    tag: string | null;
    /** The release zip's file name; null when the files came from the release's
     *  source archive or a branch. */
    asset: string | null;
    /** Hex SHA-256 of that zip; null when there was none. */
    sha256: string | null;
    /** The branch it was installed from; null for a release. */
    ref: string | null;
}

/** An extension the registry lists as discontinued: its manifest's
 *  `deprecated` field, as the registry build last read it. */
export interface ExtensionDeprecation {
    /** "owner/repo" of the extension that replaces it, or null when it names none. */
    replacedBy: string | null;
    /** The author's word to the person, at most 140 characters, or null. */
    message: string | null;
}

/** A console command as a manifest declares it (see CommandContribution). */
export interface ManifestCommand {
    name: string;
    summary: string;
    usage: string[];
    examples?: string[];
    subcommands?: {
        name: string;
        summary: string;
    }[];
}

/** The update-relevant fields of the safelight.json a repo currently publishes. */
export interface RemoteManifest {
    version: string;
    minAppVersion?: string;
    /** Present when `version` needs a newer Safelight than the one asking: the
     *  newest version that runs on it, or null when none does. */
    compatible?: string | null;
}

/** One GitHub release of an extension. Lists are newest version first. */
export interface ExtensionRelease {
    version: string;
    tag: string;
    prerelease: boolean;
    /** ISO date, or "" when GitHub gave none. */
    publishedAt: string;
    /** Release notes as Markdown, capped at 20 KB. */
    notes: string;
    htmlUrl: string;
}

/** Declared extension capabilities. See ExtensionManifest.permissions. */
export interface ExtensionPermissions {
    /** HTTPS origins the extension needs to reach, e.g. ["https://api.example.com"]
     *  (a single leading-label wildcard like "https://*.example.com" is allowed).
     *  Only declared origins pass the content-security policy; undeclared hosts are
     *  blocked. A new declaration takes effect after the next app launch. */
    network?: string[];
    /** The extension connects to a server address the person types in (api.network),
     *  which no manifest can name ahead of time. Each address is allowed by the
     *  person in a dialogue naming the extension before any request reaches it.
     *  Needs Safelight 3.2.4. */
    userOrigins?: boolean;
    /** The extension opens live connections (WebSockets, api.sockets) to a
     *  `wss://` address the person types in. Each address is allowed by the
     *  person in a dialogue naming the extension, and joins the network policy at
     *  the next launch. Needs Safelight 3.2.5. */
    userSockets?: boolean;
    /** The extension runs one native program the person picks (api.programs),
     *  such as the `gmic` command-line program. The person allows each program
     *  in a dialogue that names the extension and the full path, and can forget
     *  it on the extension's page. Needs Safelight 3.2.6. */
    programs?: boolean;
    /** The extension runs other extensions' console commands (api.commands.run),
     *  as the Terminal does. Needs Safelight 3.2.6. */
    commands?: boolean;
    /** The extension reads and writes the open project's history (api.git).
     *  Each remote it uses is allowed by the person in a dialogue naming the
     *  extension and the host. Needs Safelight 3.2.10. */
    git?: boolean;
    /** Optional human-readable rationale shown to the user beside the request. */
    reason?: string;
}

// src/extensions/api/stores.ts

/** A store hook: call it with a selector in a component, or use its
 *  getState / setState / subscribe anywhere. */
export type AppStore<T> = UseBoundStore<StoreApi<T>>;

/** Clipping overlay bits: 1 shadows, 2 highlights, 4 the gamut warning, which
 *  only version 3 photos show. */
export type ClippingMask = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface DevelopState {
    photoId: string | null;
    params: DevelopParams;
    /** Transient render-only override: when set, the renderer draws these params
     *  instead of `params` without touching history (used for preset hover
     *  preview). Cleared on mouse-out, on apply, and when switching photos. */
    previewParams: DevelopParams | null;
    /** Render-only override for the extension param bag, paired with
     *  `previewParams` for the preset hover preview: the preset's contributed
     *  params merged over the live bag. Null when no preview is active. */
    previewParamBag: Record<string, unknown> | null;
    /** Extension params keyed by qualified names ("{stageId}.{key}"). */
    paramBag: Record<string, unknown>;
    history: EditSnapshot[];
    historyIndex: number;
    /** Counts jumps to a known look: an undo, redo or history step, a preset applied,
     *  a reset, the processing update. Bumped in the same update as that look, so a
     *  view can ease into it where a live write (a drag, a mask stroke) cuts. */
    discreteEdits: number;
    histogram: HistogramData | null;
    asShotTemperature: number;
    /** Size of the source the last frame was drawn from, as the renderer holds it
     *  (already upright, after the upload cap). Derive an image aspect from this,
     *  not photo.width/height. `fullWidth`/`fullHeight` are the decoded frame's
     *  size before the cap, and `native` is true while a native-resolution sample
     *  is held for the source (the one api.develop.readSourceSample answers).
     *  {0,0} and false until a frame of the photo is drawn. */
    sourceSize: {
        width: number;
        height: number;
        fullWidth: number;
        fullHeight: number;
        native: boolean;
    };
    /** Why the open photo's stored edit couldn't be read, or null. While set, the
     *  photo is open with no history, and its changes, undo and redo are not saved.
     *  Cleared by opening the photo again, or another one, successfully. */
    editError: string | null;
    setHistogram: (histogram: HistogramData | null) => void;
    setSourceSize: (width: number, height: number, full?: {
        width: number;
        height: number;
        native: boolean;
    }) => void;
    /** Open a photo's stored edit. A change still uncommitted on the photo being
     *  left is committed to that photo first. */
    loadEdit: (photoId: string, asShotTemperature?: number) => Promise<void>;
    /** Take on the open photo's edit as the catalogue now holds it, after another
     *  window changed it. */
    reloadEdit: () => Promise<void>;
    setParam: <K extends keyof DevelopParams>(key: K, value: DevelopParams[K]) => void;
    /** Set a dynamic parameter by qualified key (e.g. "core.exposure.exposure"). */
    setDynParam: (key: string, value: unknown) => void;
    /** Set multiple dynamic parameters at once. */
    setDynParams: (patch: Record<string, unknown>) => void;
    setToneCurve: (channel: ToneCurveChannel, points: CurvePoint[]) => void;
    /** Replace the live params wholesale (merge a partial preset over the current
     *  params first) and merge the preset's bag over the live one, committed as
     *  one undoable edit. The photo keeps its own process version. */
    applyPreset: (params: DevelopParams, paramBag?: Record<string, unknown>) => Promise<void>;
    /** Set (or clear with null) the render-only preview params, optionally with a
     *  preset's bag. No history write, no broadcast. With `{ exact: true }` the bag
     *  replaces the live one instead of layering over it and the params keep their
     *  own process version, so a past edit shows as stepping to it would (3.2.10). */
    setPreviewParams: (params: Partial<DevelopParams> | null, paramBag?: Record<string, unknown> | null, options?: {
        exact?: boolean;
    }) => void;
    /** Commit the live params as a history step named `label`. Give
     *  `options.detail` when the step sets several values at once or an array,
     *  so History can say what it did ("Near 20% · Far 60%"); 3.2.10. */
    commitEdit: (label: string, options?: CommitOptions) => Promise<void>;
    /** Reset just the given top-level param keys to their defaults (temperature
     *  falls back to the photo's as-shot WB), as one undoable edit. */
    resetParams: (keys: (keyof DevelopParams)[], label: string) => Promise<void>;
    undo: () => void;
    redo: () => void;
    /** Show the open photo's history at step `index` as one move, the way undo
     *  and redo show the step before or after: stored, and announced to other
     *  windows and extensions once. Does nothing for the step shown, an index
     *  outside `history` or not a whole number, or while `editError` is set.
     *  Safelight 3.2.5 and later. */
    goToHistory: (index: number) => void;
    /** Move `source`'s own settings to how they stood after its local step
     *  `position` (`api.develop.useLocalHistory(source).steps`), or before its
     *  first at -1, as one undoable step in its name that keeps every other
     *  tool's edits. Only what `source`'s steps changed moves: its settings,
     *  extension values and masks (a mask as a whole). Does nothing for the
     *  step it stands on, a position outside its steps, with no photo open or
     *  while `editError` is set. Safelight 3.2.8 and later. */
    goToLocalHistory: (source: string, position: number) => Promise<void>;
    /** goToLocalHistory one of `source`'s steps back ("Undo Exposure"). */
    localUndo: (source: string) => Promise<void>;
    /** goToLocalHistory one of `source`'s steps forward ("Redo Exposure"). */
    localRedo: (source: string) => Promise<void>;
    /** Put the open photo's edit back to `edit` exactly, as one undoable step
     *  named `label`: its settings, the process version it was made at and only
     *  the extension values it holds. Settings an older edit lacks take their
     *  defaults. Does nothing with no photo open, while `editError` is set, or
     *  when the photo already shows `edit`. Safelight 3.2.6 and later. */
    restoreEdit: (edit: Pick<EditSnapshot, "params" | "paramBag">, label: string) => Promise<void>;
    reset: () => Promise<void>;
    /** Move the open photo from the older processing to the current one, as one
     *  undoable step that keeps every other setting. Since 3.3.1 a photo edited
     *  while its TIFF, PNG or netpbm file was read at 8 bits a channel is read in full as well,
     *  as an undo step of its own. */
    updateProcessing: () => Promise<void>;
    canUndo: () => boolean;
    canRedo: () => boolean;
    /** Panels whose preview-off eye is held now, by panel id: the live view
     *  leaves a held panel's contribution out without touching the edit. Read it
     *  to leave a held-off effect out of a preview you render yourself; change it
     *  only through setPanelBypass. Never persisted. */
    readonly bypassedPanels: Readonly<Record<string, boolean>>;
    setPanelBypass: (panelId: string, on: boolean) => void;
    togglePanelBypass: (panelId: string) => void;
    showClipping: ClippingMask;
    setShowClipping: (mode: ClippingMask) => void;
    toggleClipping: () => void;
    /** Soft proof of the export colour space, on photos that have one (version 3). */
    proof: boolean;
    toggleProof: () => void;
    /** ISO 12646 colour assessment: the image framed in white on a middle-grey
     *  surround. */
    colorAssessment: boolean;
    toggleColorAssessment: () => void;
    /** Sharpening preview while Alt/Ctrl-dragging a sharpening slider: 0 off,
     *  1 masking, 2 detail, 3 luminance. */
    sharpenViz: number;
    setSharpenViz: (mode: number) => void;
    /** Mask value edits. They write params but don't commit: commitEdit ends a
     *  gesture for undo. */
    updateMask: (id: string, patch: Partial<Mask>) => void;
    updateMaskAdj: (id: string, patch: Partial<MaskAdjustments>) => void;
    /** Merge into the mask's extension-param bag; undefined values delete keys. */
    updateMaskBag: (id: string, patch: Record<string, unknown>) => void;
    /** Apply a mask sub-panel's `owns` list: seed writes each owned value's
     *  default, clear zeroes the adjustments and strips blocks and bag keys. */
    seedMaskPanelValues: (maskId: string, owns: readonly string[]) => void;
    clearMaskPanelValues: (maskId: string, owns: readonly string[]) => void;
}

/** A grid preview as a loader returns it, with the edit it shows. */
export type LoadedPreview = Blob & {
    readonly previewEdit?: string;
};

/** What a background rebuild of a photo changed (see mergeRebuiltPhoto). */
export type RebuiltChange = Partial<Pick<CatalogPhoto, "thumbnailBlob" | "thumbnailUrl" | "previewEdit" | "width" | "height" | "rotation" | "exif" | "decodeError" | "fileSize" | "mimeType" | "dateCreated" | "metadataPending" | "undatedBy" | "fileReading" | "decodedAs" | "fileRevision" | "fileModified" | "fileHash">>;

export interface CatalogState {
    photos: CatalogPhoto[];
    selectedIds: Set<string>;
    activePhotoId: string | null;
    loading: boolean;
    /** Bumped after re-granting file permission, to reload bitmaps. */
    fileAccessNonce: number;
    /** The last project needs a permission re-grant. */
    needsReconnect: boolean;
    /** A permission re-grant is in progress. */
    reconnecting: boolean;
    loadCatalog: () => Promise<void>;
    reconnectFiles: () => Promise<void>;
    /** Swap in a freshly opened project's photos. */
    replaceCatalog: (photos: CatalogPhoto[]) => void;
    /** Append photos during a progressive open. */
    appendPhotos: (photos: CatalogPhoto[]) => void;
    /** Add new photo records and durably persist them, optionally each right
     *  after a given photo (api.catalog.addPhotos). */
    addPhotos: (photos: CatalogPhoto[], opts?: {
        afterId?: string;
    }) => Promise<void>;
    /** Finalize a progressive open with the authoritative list. */
    finalizeCatalog: (photos: CatalogPhoto[]) => void;
    /** Attach freshly read grid previews; returns the ids that took one. */
    mergeThumbnails: (updates: {
        id: string;
        blob: LoadedPreview;
    }[]) => string[];
    /** Replace one photo record in place (same id). Persistence is the caller's job. */
    updatePhoto: (photo: CatalogPhoto) => void;
    /** Take only the fields in `change` onto the photo as the store holds it now. */
    mergeRebuiltPhoto: (id: string, change: RebuiltChange) => void;
    /** Replace one photo's preview blob in place. */
    replaceThumbnail: (id: string, blob: LoadedPreview) => void;
    /** Let go of previews the loader read; returns the ids let go. */
    dropThumbnails: (entries: {
        id: string;
        blob: LoadedPreview;
    }[]) => string[];
    /** Take on what another window wrote to the catalogue. */
    mergeRemoteRecords: (photos: StoredPhoto[], deletedIds: string[]) => void;
    /** Replace the skeleton catalogue with the post-scan list. */
    reconcileCatalog: (photos: CatalogPhoto[]) => void;
    removePhoto: (id: string) => Promise<void>;
    removePhotos: (ids: string[]) => Promise<void>;
    /** Persist already-built photo records and show them (photos moved or
     *  renamed on disk, or metadata an extension changed). Build each from the
     *  photo as the store holds it right before the call. */
    relocatePhotos: (updated: CatalogPhoto[]) => Promise<void>;
    /** Set a virtual copy's display name. Display-only. */
    setCopyName: (id: string, copyName: string) => Promise<void>;
    /** Put the photos in one new stack, `opts.cover` as its cover. */
    setStack: (ids: string[], opts?: {
        cover?: string;
    }) => Promise<void>;
    /** Take the photos out of their stacks. */
    clearStack: (ids: string[]) => Promise<void>;
    /** Store an input profile token on the photos, or with null clear it. Call
     *  api.catalog.setInputProfile instead: it checks that you hold the
     *  resolver, and draws edited thumbnails again. Needs Safelight 3.2.3. */
    setInputProfile: (ids: string[], token: string | null) => Promise<void>;
    /** Read the photos' TIFFs, PNGs and netpbm files at their own bit depth and through their
     *  profiles from now on, as one undo step. Update processing does this and
     *  draws the photos again. Needs Safelight 3.3.1. */
    readInFull: (ids: string[]) => Promise<void>;
    /** Read the photos by the version of Safelight's decoder that runs, rather than
     *  the one their edits were made on, as one undo step. Update processing does
     *  this and draws the photos again. Needs Safelight 3.4.0. */
    readByCurrentDecoder: (ids: string[]) => Promise<void>;
    /** Core's own: note the decoder version the photos' edits were made on, by photo
     *  id. Needs Safelight 3.4.0. */
    noteDecodedAs: (notes: ReadonlyMap<string, string>) => Promise<void>;
    /** Core's own: show such notes the storage made already. Needs Safelight 3.4.0. */
    showDecodedAs: (notes: ReadonlyMap<string, string>) => void;
    setRating: (id: string, rating: number) => Promise<void>;
    setColorLabel: (id: string, label: ColorLabel) => Promise<void>;
    setFlag: (id: string, flag: FlagStatus) => Promise<void>;
    applyRating: (ids: string[], rating: number) => Promise<void>;
    /** Set each photo's listed fields to the values given for it, a different
     *  value per photo if need be: one catalogue write, and one undo step for the
     *  ratings, flags, colour labels and keywords among them. A field given as
     *  undefined is cleared. Restores from the project's history use it. Needs
     *  Safelight 3.2.10. */
    restorePhotoFields: (fields: ReadonlyMap<string, RestorableFields>) => Promise<void>;
    applyColorLabel: (ids: string[], label: ColorLabel) => Promise<void>;
    applyFlag: (ids: string[], flag: FlagStatus) => Promise<void>;
    rotatePhotos: (ids: string[], deg: number) => Promise<void>;
    /** Degrees each tile is shown turned while its turned preview is still being made. */
    pendingRotation: Record<string, number>;
    addKeyword: (id: string, keyword: string) => Promise<void>;
    removeKeyword: (id: string, keyword: string) => Promise<void>;
    addKeywords: (ids: string[], keywords: string[]) => Promise<void>;
    removeKeywords: (ids: string[], keywords: string[]) => Promise<void>;
    /** Take back this window's last rating, flag, colour label, keyword or turn
     *  change, as Ctrl+Z does in the Library. Resolves false when there is none.
     *  Needs Safelight 3.2.10. */
    undoMetadata: () => Promise<boolean>;
    /** Make the last metadata change undone again. Resolves false when there is
     *  none. Needs Safelight 3.2.10. */
    redoMetadata: () => Promise<boolean>;
    select: (id: string) => void;
    selectRange: (id: string, orderedIds?: string[]) => void;
    toggleSelect: (id: string) => void;
    /** Select the given ids, or every photo in the catalogue when none are given. */
    selectAll: (ids?: string[]) => void;
    deselectAll: () => void;
    setActivePhoto: (id: string | null, options?: {
        broadcast?: boolean;
    }) => void;
}

export type FlagFilter = "any" | "pick" | "reject";

export type LabelFilter = "any" | ColorLabel;

export type RatingOp = "lt" | "lte" | "gt" | "gte" | "eq" | "neq";

export type EditedFilter = "any" | "edited" | "unedited";

export interface LibraryFilter {
    /** Stars threshold, compared via ratingOp. */
    rating: number;
    ratingOp: RatingOp;
    flag: FlagFilter;
    label: LabelFilter;
    /** A photo must carry all of these. */
    keywords: string[];
    /** Only photos with an edit, or only those without (never edited, or every
     *  step undone). */
    edited: EditedFilter;
    /** Only photos whose original the folder's last open didn't find
     *  (CatalogPhoto.missing). Needs Safelight 3.2.10. */
    missing: boolean;
    /** The photos edited lately in every folder, newest edit first, in place of
     *  the folder scope and the sort. A photo of a folder that isn't open is a
     *  stand-in, which opens its folder when it's opened in Develop. Choosing a
     *  folder (setActiveFolder) leaves it. Needs Safelight 3.2.12. */
    recent: boolean;
}

export interface UIState {
    activeModule: AppModule;
    setActiveModule: (module: AppModule) => void;
    viewMode: ViewMode;
    setViewMode: (mode: ViewMode) => void;
    /** A built-in SortField or an extension-contributed sort id. */
    sortField: string;
    sortDirection: SortDirection;
    setSort: (field: string, direction: SortDirection) => void;
    /** The id of the registerLibraryGrouping grouping the Library's photos are
     *  gathered by, null for none. Kept between sessions, and while the extension
     *  that registered it is off. Needs Safelight 3.3.1. */
    groupBy: string | null;
    setGroupBy: (id: string | null) => void;
    /** The groups closed in the Library, by a key core makes; per session, a
     *  group starts open. Needs Safelight 3.3.1. */
    closedGroups: ReadonlySet<string>;
    toggleGroup: (key: string) => void;
    filter: LibraryFilter;
    setFilter: (patch: Partial<LibraryFilter>) => void;
    clearFilters: () => void;
    /** Project folder filter: relative path ("" = whole project), null = all. */
    activeFolder: string | null;
    /** Show the folder `path`. Since 3.2.12 it also leaves the Recent scope,
     *  unless `keepRecent`: the folder Recent comes back to. */
    setActiveFolder: (path: string | null, options?: {
        keepRecent?: boolean;
    }) => void;
    /** The stacks shown expanded, by stackId; per session, a stack opens collapsed. */
    expandedStacks: ReadonlySet<string>;
    toggleStack: (stackId: string) => void;
    gridSize: number;
    setGridSize: (size: number) => void;
    stepGridSize: (direction: 1 | -1) => void;
    /** Live column count of the Library grid; 1 in list view. */
    gridColumns: number;
    setGridColumns: (n: number) => void;
    /** Modules popped out into their own windows (main-window view). */
    detached: Set<AppModule>;
    markDetached: (module: AppModule) => void;
    markAttached: (module: AppModule) => void;
}

export type ExportFormatPref = "image/jpeg" | "image/png" | "image/webp" | "image/tiff";

/** How grid previews are built for RAW files on import: the embedded camera
 *  JPEG when it is big enough ("auto"), always the embedded JPEG, or always a
 *  render of the sensor. */
export type PreviewSource = "auto" | "embedded" | "rendered";

/** Per-theme custom UI colour overrides: theme id → (CSS custom property → hex). */
export type ColorOverrides = Record<string, Record<string, string>>;

/** A pop-up window's size in layout px; a side never resized is absent. */
export interface WindowSize {
    width?: number;
    height?: number;
}

/** Colour-vision simulation over the whole window. "none" = off. */
export type ColorVisionFilter = "none" | "protanopia" | "deuteranopia" | "tritanopia";

/** Which releases the update check notifies of: full releases only, or
 *  pre-releases too. */
export type UpdateChannel = "stable" | "all";

export interface ExportPreset {
    name: string;
    format: ExportFormatPref;
    quality: number;
    longEdge: number | null;
    colorSpace: ColorSpaceId;
    sharpenAmount: number;
    sharpenRadius: number;
    /** Bits per sample for TIFF export (8 or 16); absent on older presets. */
    tiffBitDepth?: 8 | 16;
    /** Bits per sample for PNG export (8 or 16); absent on older presets. */
    pngBitDepth?: 8 | 16;
}

/** The app's Preferences. Read them with useSettings, write them with
 *  api.appSettings.update. */
export interface AppSettings {
    /** The interface's language, as the person set it: "system", or the BCP 47
     *  code of a language Safelight comes with or that they added from a file
     *  (3.4.0), such as "fr" or "pt-BR". Read the language in use with
     *  api.i18n.useLanguage() rather than here. Needs Safelight 3.2.11. */
    language: string;
    /** Whole-UI zoom (0.8–2.0). */
    uiScale: number;
    reduceMotion: boolean;
    /** UI font as a CSS font-family; "" = the built-in stack. */
    uiFont: string;
    /** How every chip (api.ui.Badge with a `tone` or `onRemove`) looks: "chip",
     *  the default keyword chip, or "pill", the compact grey pill. Preferences ▸
     *  Interface ▸ Chip style. Needs Safelight 3.2.9. */
    chipStyle: "chip" | "pill";
    /** The tint behind every selected list row (api.ui.ListRow and core's own):
     *  "accent", the accent at 20% and the default, or "neutral", surface 3.
     *  Preferences ▸ Interface ▸ Selected row. Read it through
     *  `tokens.rowSelected` rather than here. Needs Safelight 3.2.9. */
    selectedRowStyle: "accent" | "neutral";
    /** Use the fixed `canvasSurround` shade behind the image in Develop, not the
     *  theme's surface. */
    canvasSurroundOverride: boolean;
    canvasSurround: string;
    /** Width of the colour-assessment mat, as a percentage of the smaller
     *  viewport dimension. */
    assessBorderPct: number;
    /** How much the app behind a window-style pop-up is dimmed, 0–0.8. */
    windowDim: number;
    /** Clicking a slider jumps its value to the cursor. */
    sliderJumpToCursor: boolean;
    /** Decorative colour in controls is drawn: a Slider's colour track, a
     *  NodeCurveEditor's axis strip, a MarkerStrip's band. Off (the default)
     *  draws them plain. Colour pickers always show colour. Read it before
     *  painting decorative colour of your own, such as a hue field behind a
     *  curve. Needs Safelight 3.2.10. */
    colourInControls: boolean;
    /** The plain wheel over a closed dropdown picks the previous or next option;
     *  off, only Shift+wheel does. */
    dropdownWheelSelect: boolean;
    /** A pen's pressure changes the official brush's opacity, its flow, its
     *  size. `api.develop.brush.withPressure` follows them. Need Safelight
     *  3.4.0. */
    penPressureOpacity: boolean;
    penPressureFlow: boolean;
    penPressureSize: boolean;
    /** A field's suggestion list starts with its first entry highlighted, so
     *  Enter takes it; off, Enter keeps what was typed until an arrow key picks
     *  one. Preferences ▸ Interface ▸ Highlight the top suggestion; `TextInput`'s
     *  `suggestions` and `KeywordInput` follow it. Needs Safelight 3.2.9. */
    highlightTopSuggestion: boolean;
    /** Collapsing a dock panel writes into the picked saved layout. */
    autoSaveCollapsedPanels: boolean;
    /** Expanding a dock panel collapses the others in its column. */
    soloPanels: boolean;
    /** Ids of the dock panels pinned to the top of their side column as it
     *  scrolls. Needs Safelight 3.2.8. */
    pinnedPanels: string[];
    /** Floating dock panels can be given a height by their bottom edge and
     *  corner. Needs Safelight 3.2.8. */
    floatPanelHeight: boolean;
    /** How far the other dock panels and the bars fade around the expanded panel
     *  in use, 0 (none) – 0.8. Needs Safelight 3.3.1. */
    panelDim: number;
    /** A dot marks a dock panel whose effect changes the open photo, or a
     *  selected one in the Library. Needs Safelight 3.2.11. */
    panelEffectDots: boolean;
    /** What `Section` does with its body while its `enabled` is false:
     *  "hide", the default, or "dim", greyed out and out of reach. Preferences ▸
     *  Interface ▸ Switched-off effects. Needs Safelight 3.2.10. */
    offEffectControls: "hide" | "dim";
    /** How a panel header's power switch shows a panel switched off:
     *  "crossed", the default, or "dim" beside a bright switch that's on.
     *  Preferences ▸ Interface ▸ Panel switches. Needs Safelight 3.2.12. */
    panelSwitchLook: "crossed" | "dim";
    highContrast: boolean;
    strongFocus: boolean;
    colorVisionFilter: ColorVisionFilter;
    largerText: boolean;
    largerControls: boolean;
    lowercaseHeadings: boolean;
    reduceTransparency: boolean;
    /** Write the name of a photo's colour label on its thumbnail and in its list
     *  row. Needs Safelight 3.3.1. */
    showLabelNames: boolean;
    /** Also follow the OS's own accessibility preferences. */
    syncOSAccessibility: boolean;
    /** On-canvas keyboard editing for direct-manipulation tools. */
    keyboardCanvasEditing: boolean;
    colorOverrides: ColorOverrides;
    /** Draw the selection and focus rings in the canvas editors. */
    editingHighlights: boolean;
    restoreLastProject: boolean;
    /** Pixels, 120–360. */
    defaultGridSize: number;
    defaultSortField: SortField;
    defaultSortDirection: SortDirection;
    confirmRemovePhotos: boolean;
    showSubfolderPhotos: boolean;
    /** Show each photo's file type (NEF, JPG) on its grid and Filmstrip thumbnail. */
    thumbnailFileType: boolean;
    /** Mark the grid and Filmstrip thumbnails of photos with an edit. */
    thumbnailEdited: boolean;
    /** How a cropped photo's thumbnail reads: "result", the crop alone, or
     *  "frame", the whole frame with the crop marked. Needs Safelight 3.2.8. */
    thumbnailCrop: "result" | "frame";
    /** How many recently edited photos, from every folder, the Library's Recent
     *  scope keeps. Needs Safelight 3.2.12. */
    recentEditsLimit: number;
    previewSource: PreviewSource;
    thumbMaxEdge: 320 | 640 | 960;
    persistPreviews: boolean;
    /** Each format's decoders in the order they're tried, by format id ("jpeg",
     *  "heif", a RAW format's extension such as "nef"): Preferences ▸ File
     *  formats. A format left out tries Safelight's own decoder first. Since
     *  3.2.6. */
    decoderOrder: Record<string, string[]>;
    /** Where a project's .safelight working folder lives: beside the photos, or
     *  under externalCatalogDir. */
    catalogLocation: "in-folder" | "external";
    /** "" = the app's own data directory. */
    externalCatalogDir: string;
    /** The name a project's history records as each commit's author. Studio
     *  Collab sets it from its profile name. */
    personName: string;
    /** The e-mail address commits record beside the name; may be empty. */
    personEmail: string;
    /** Snapshot a project's history when the project is closed or left. */
    historyCommitOnClose: boolean;
    /** Snapshot before Paste Settings or Sync changes several photos. */
    historyCommitBeforeBatch: boolean;
    /** Per-photo data files larger than this (MB) stay out of the history. */
    historyDataFileLimitMB: number;
    rawCacheEnabled: boolean;
    rawCachePrefetch: boolean;
    rawCacheMaxEdge: 2048 | 3072 | 4096;
    developMaxEdge: 2560 | 3072 | 4096 | 6144 | 8192;
    /** Sharpen the visible area from the original when zoomed past the render buffer. */
    developDynamicDetail: boolean;
    /** GPU memory budget (bytes) for resident decoded RAW sources. */
    gpuSourceCacheBytes: number;
    developPrefetchNeighbors: boolean;
    highBitDepth: boolean;
    liveHistogram: boolean;
    developOpenZoom: "fit" | "100";
    /** How far in Develop's view zooms, as a scale (8 = 800%). Since 3.2.8. */
    developMaxZoom: 2 | 4 | 8 | 16;
    /** The zoom buttons Develop's status bar shows after Fit, as scales, in
     *  order; ones past developMaxZoom are hidden. Since 3.2.8. */
    developZoomStops: number[];
    /** The monitor's ICC profile the Develop view converts to (Linux); "" = none. */
    displayProfilePath: string;
    exportFormat: ExportFormatPref;
    /** 1–100. */
    exportQuality: number;
    /** null = original size. */
    exportLongEdge: number | null;
    exportBundle: boolean;
    exportColorSpace: ColorSpaceId;
    exportTiffBitDepth: 8 | 16;
    exportPngBitDepth: 8 | 16;
    exportIncludeMetadata: boolean;
    exportIncludeLocation: boolean;
    exportIfExists: "number" | "replace";
    exportPresets: ExportPreset[];
    singleKeyShortcuts: boolean;
    extensionTopic: string;
    checkExtensionUpdates: boolean;
    autoUpdateExtensions: boolean;
    onlyVerifiedExtensions: boolean;
    /** Switching to a workspace that keeps other extension versions: "ask",
     *  "always" use them, or "never". Only Preferences changes it. Needs
     *  Safelight 3.2.10. */
    workspaceLockSwap: "ask" | "always" | "never";
    /** Which extensions a workspace's lock brings back: "pixels", those that
     *  change photos (and any not yet seen running), or "all". Only Preferences
     *  changes it. Needs Safelight 3.2.10. */
    workspaceLockScope: "pixels" | "all";
    extensionsMaximized: boolean;
    preferencesMaximized: boolean;
    /** The size each pop-up window was last resized to, by window. */
    windowSizes: Record<string, WindowSize>;
    checkForUpdates: boolean;
    updateChannel: UpdateChannel;
}

/** A folder the OS asked Safelight to open (a file manager's "Open with", a
 *  folder dropped on the app), and the photo in it to select. */
export interface NativeOpenTarget {
    /** Absolute path of the folder to open as the project. */
    folder: string;
    /** File name of the photo to select in it; null when a folder was given. */
    file: string | null;
}

export interface RecentProject {
    /** Stable key: absolute path (desktop) or folder name (browser). */
    id: string;
    name: string;
    /** Absolute path on the desktop, null in the browser. */
    path: string | null;
    /** Directory handle in the browser, null on the desktop. */
    handle: FileSystemDirectoryHandle | null;
    openedAt: number;
    /** The welcome card's cover. */
    cover: Blob | null;
}

/** The project a recently edited photo is in. Needs Safelight 3.2.12. */
export interface RecentEditProject {
    /** Its absolute path (desktop), folder name (browser) or library source. */
    key: string;
    name: string;
    /** Its absolute path; null in the browser and for a library source. */
    path: string | null;
}

/** A photo edited lately, in any folder: what the Library's Recent scope shows.
 *  Needs Safelight 3.2.12. */
export interface RecentEdit {
    /** The project's key and the photo's id, a line apart. */
    key: string;
    project: RecentEditProject;
    /** The photo's record as it stood at its last edit. */
    photo: StoredPhoto;
    /** Its grid preview, the one drawn after that edit once it is. */
    preview: Blob | null;
    editedAt: number;
}

export interface ProjectState {
    root: FileSystemDirectoryHandle | null;
    name: string;
    tree: FolderNode | null;
    opening: boolean;
    /** The folder being opened, while `opening`. */
    openingName: string;
    /** New-file import progress; importTotal is 0 when not importing. */
    importDone: number;
    importTotal: number;
    /** Blocking message shown when opening a folder failed; null = no error. */
    openError: string | null;
    /** Whether openError is about a folder Safelight can't write to. */
    openErrorReadOnly: boolean;
    /** The recent project whose folder openError says is unavailable; null otherwise. */
    openErrorRecentId: string | null;
    /** Bumped when the recent projects list changes, so a view can re-read it. */
    recentsRevision: number;
    /** Removes openErrorRecentId from the recent projects and dismisses openError. */
    removeFailedRecent: () => Promise<void>;
    /** Notice that a read-only folder's catalogue was redirected elsewhere. */
    storageNotice: string | null;
    /** Why the last catalogue save failed, while saves keep failing; null = saved. */
    saveError: string | null;
    /** Whether the open project's catalogue is kept on this computer. Needs
     *  Safelight 3.2.10. */
    keptOnThisComputer: boolean;
    /** `api.project.keepOnThisComputer`. Needs Safelight 3.2.10. */
    keepOnThisComputer: () => Promise<boolean>;
    /** `api.project.moveCatalogueToFolder`. Needs Safelight 3.3.1. */
    moveCatalogueToFolder: () => Promise<boolean>;
    /** Whether the open project's folder isn't there (its drive is unplugged) and the
     *  project is open on the catalogue this computer keeps for it: every photo is
     *  marked `missing`, edits are saved as ever, and nothing on disk can be changed.
     *  The project opens again by itself once the folder is back. Needs Safelight
     *  3.3.1. */
    folderAway: boolean;
    dismissOpenError: () => void;
    dismissStorageNotice: () => void;
    /** Folder picker → open as project. Must run within a user gesture. */
    openProjectPicker: () => Promise<void>;
    openProject: (handle: FileSystemDirectoryHandle) => Promise<void>;
    openRecent: (entry: RecentProject) => Promise<void>;
    openLast: () => Promise<void>;
    openFromOs: (target: NativeOpenTarget) => Promise<void>;
    /** Open the project a recently edited photo is in, unless it is open, and
     *  select the photo there. Needs Safelight 3.2.12. */
    openRecentEdit: (entry: RecentEdit) => Promise<void>;
    reconnectLast: () => Promise<boolean>;
    /** Cancel an in-progress import; imported photos are kept. */
    stopImport: () => void;
    /** Close the project and return to the welcome screen. */
    closeProject: () => void;
    /** Re-walk the open folder's directories and refresh the tree. */
    refreshTree: () => Promise<void>;
}

/** The id of the active theme, layout or display transform. */
export interface ActiveIdState {
    activeId: string;
}

/** The active layout. */
export interface LayoutState extends ActiveIdState {
    /** While Custom is picked because the dock was edited under another layout,
     *  that layout's id ("RAW" edited reads as Custom, edited from "RAW");
     *  otherwise undefined. Needs Safelight 3.2.6. */
    editedFrom?: string;
}

// src/extensions/api/native-bridge.ts

/** One "separate" catalogue folder, as listed by the Preferences manager. */
export interface ExternalCatalogEntry {
    /** The per-source folder on disk — the reveal / delete target. */
    path: string;
    /** Folder leaf, e.g. "DCIM-1a2b3c4d" (source-name slug + path hash). */
    name: string;
    /** The source folder this catalogue was created for, or null if unrecorded
     *  (catalogues created before source.json was written). */
    sourcePath: string | null;
    /** Creation time (ms since epoch), or null if unrecorded. */
    createdAt: number | null;
    /** Total size on disk in bytes (catalogue + previews + RAW cache). */
    bytes: number;
    /** Last-modified time of the folder (ms since epoch), 0 if unknown. */
    mtimeMs: number;
    /** What the source held when the catalogue was last opened, to tell apart the
     *  catalogues of cards mounted at one path: how many photos, when, and the
     *  names of a few. Null / empty when unrecorded. */
    photoCount?: number | null;
    lastOpenedAt?: number | null;
    sampleNames?: string[];
}

/** Raw filesystem access by absolute path. Privileged: handed to core exactly
 *  once at boot via claimPrivileged() and never left on the page global, because
 *  extension code shares the renderer realm and could otherwise read/write/delete
 *  any file. Backs the path-based handle adapters (src/project/native-fs.ts). */
export interface NativeFsBridge {
    /** Read a file. With `range`, only bytes [start, end) are read, clipped to the
     *  file's end; `size` is always the whole file's. */
    read(path: string, range?: {
        start: number;
        end: number;
    }): Promise<{
        data: Uint8Array;
        mtimeMs: number;
        size: number;
    }>;
    write(path: string, data: Uint8Array): Promise<void>;
    /** A folder's entries. A link is listed as what it points to, and a broken one
     *  as a folder whose own listing fails; a folder link back above `path`, or into
     *  the project folder `root` when given, is left out. With `withSizes`, `size` is
     *  a file's size in bytes and `mtimeMs` when it was last written, when they could
     *  be read; without it the files aren't stat'ed, which saves a round trip each on
     *  a network share. */
    list(path: string, root?: string, withSizes?: boolean): Promise<{
        name: string;
        kind: "file" | "directory";
        size?: number;
        mtimeMs?: number;
    }[]>;
    mkdir(path: string): Promise<void>;
    /** Resolve a separate .safelight working directory for a project folder, under
     *  `baseOverride` or the app's data dir, keyed by the source path so each folder
     *  keeps its own catalogue. With `create` (default true) the directory is created
     *  and its path returned; with `create === false` it's an existence probe that
     *  returns the path only if a catalogue already lives there, else null. `variant`
     *  (default 1) picks the source's further catalogues, for another card mounted at
     *  the same path. Absent on older Electron builds — callers must feature-detect. */
    externalCatalogDir?(rootPath: string, baseOverride?: string | null, create?: boolean, variant?: number): Promise<string | null>;
    /** The `variant`s of a project folder's separate catalogues under `baseOverride`
     *  (or the app data dir) that hold a catalogue, ascending. Absent on older
     *  Electron builds — feature-detect. */
    externalCatalogVariants?(rootPath: string, baseOverride?: string | null): Promise<number[]>;
    /** The catalogues this computer keeps for a project folder, under `baseOverride`
     *  (or the app data dir). With `movedBack`, those moved back into their folder
     *  instead, `markedAt` being when. Needs Safelight 3.3.1. */
    keptCatalogs?(baseOverride?: string | null, movedBack?: boolean): Promise<KeptCatalogEntry[]>;
    /** Which folder is at `path` now, whatever its drive is called; null when there
     *  is none. Needs Safelight 3.3.1. */
    folderIdentity?(path: string): Promise<FolderIdentity | null>;
    /** Where the folder `identity` names is mounted now, or null when no drive in
     *  the computer holds it. Needs Safelight 3.3.1. */
    findFolder?(identity: FolderIdentity): Promise<string | null>;
    /** The .safelight working directory of a library source's catalogue under the
     *  app's data dir, made if missing: one per `key` (the source and the library
     *  it shows), its folder named after `name`. Absent on older Electron builds —
     *  feature-detect. */
    sourceCatalogDir?(key: string, name: string): Promise<string>;
    /** List the "separate" catalogues stored under `baseOverride` (or the app data
     *  dir) for the Preferences manager. Each entry's `path` is the per-source
     *  folder to reveal or delete. Absent on older Electron builds — feature-detect. */
    listExternalCatalogs?(baseOverride?: string | null): Promise<ExternalCatalogEntry[]>;
    /** Spillover pointer: record / look up / clear which separate catalogue a
     *  read-only source spilled into. Stored under the app-data default (not the
     *  configured base), so a later writeable open can fold the spillover back no
     *  matter which "Separate catalogue location" is set then. Absent on older
     *  Electron builds — feature-detect. */
    setSpilloverPointer?(rootPath: string, spilloverDir: string): Promise<void>;
    getSpilloverPointer?(rootPath: string): Promise<string | null>;
    clearSpilloverPointer?(rootPath: string): Promise<void>;
    remove(path: string): Promise<void>;
    /** Move a path to the OS trash (Recycle Bin) instead of deleting it outright.
     *  Absent on older Electron builds — callers must feature-detect. */
    trash?(path: string): Promise<void>;
    move(src: string, dest: string): Promise<void>;
    exists(path: string): Promise<boolean>;
    pickDirectory(): Promise<string | null>;
    /** Ask for a folder in the OS dialogue (at the one `replacing` names, when
     *  it is extension `id`'s) and keep it for that extension across launches
     *  (electron/kept-folders.cjs); null when cancelled. Absent on older
     *  Electron builds — feature-detect, as for the two below. */
    pickKeptFolder?(id: string, replacing: string | null): Promise<{
        token: string;
        path: string;
    } | null>;
    /** The folder `token` names for extension `id`, or why it can't be used.
     *  "unwritable" is not found for a Windows folder whose permissions refuse
     *  writes (nothing is written to check), and never with `toRead`. Rejects when
     *  the record of kept folders can't be read just now. */
    keptFolder?(id: string, token: string, toRead: boolean): Promise<{
        path: string;
    } | {
        error: "unknown" | "gone" | "unwritable";
    }>;
    forgetKeptFolder?(id: string, token: string): Promise<void>;
    /** Pick one file with the OS dialogue; null when cancelled. Absent on older
     *  Electron builds — feature-detect. */
    pickFile?(filters?: {
        name: string;
        extensions: string[];
    }[]): Promise<string | null>;
    /** Write `data` where the person points the OS save dialogue, which opens in
     *  Downloads at `name` cleaned to one file name (electron/save-file.cjs);
     *  false when cancelled. Absent on older Electron builds — feature-detect. */
    saveFile?(name: string, data: Uint8Array): Promise<boolean>;
    /** Reveal a path in the OS file manager — open a directory, or select a file
     *  inside its parent folder. Resolves true on success. */
    reveal(path: string): Promise<boolean>;
    /** The mounted volumes holding a DCIM folder (electron/memory-cards.cjs):
     *  `id` is new for each card put in, `path` the volume's root. Absent on older
     *  Electron builds — feature-detect. */
    listCards?(): Promise<{
        id: string;
        name: string;
        path: string;
    }[]>;
    /** Take the writer lock on a project's working directory, so the app and `slu`
     *  never write one catalogue at once. Resolves with a token, or with who holds
     *  it. A lock whose holder stopped refreshing it is taken over. Absent on older
     *  Electron builds — feature-detect. */
    lockProject?(workingDir: string, owner: LockOwner): Promise<ProjectLockResult>;
    /** Keep a lock this token holds from going stale; false when it no longer does. */
    refreshProjectLock?(workingDir: string, token: string): Promise<boolean>;
    /** Give the lock back. Only the holder's token releases it. */
    releaseProjectLock?(workingDir: string, token: string): Promise<void>;
}

/** A folder told by the drive it is on and its file id there, so it is known under
 *  another drive letter or mount name, and from a copy of it on another drive. */
export interface FolderIdentity {
    /** The volume's own id; null when it gives none, which leaves the folder unsure. */
    volume: string | null;
    file: string;
    /** Its place on the volume, "/"-separated; "" for the root. */
    path: string;
}

/** A catalogue this computer keeps for a project folder. */
export interface KeptCatalogEntry {
    /** Its .safelight working directory. */
    dir: string;
    /** Where the folder was last opened. */
    path: string;
    /** What the catalogue recorded of the folder, as read from disk. */
    folder: unknown;
    /** When it was marked as kept, in ms. */
    markedAt: number;
}

/** The answer to NativeFsBridge.lockProject. `holder` says where the one holding
 *  it runs. */
export type ProjectLockResult = {
    ok: true;
    token: string;
    tookOverStale?: LockInfo;
} | {
    ok: false;
    heldBy: LockInfo;
    holder: LockHolderPlace;
};

/** In-app updater. Privileged: install() fetches and runs a release installer
 *  (arbitrary code execution), so it's claimed at boot rather than exposed. */
export interface NativeUpdatesBridge {
    /** Download and install the asset for `tag` from Safelight's own repo (any
     *  other `repo` is refused), quitting once an installer or disk image has
     *  opened, or restarting once an AppImage has been replaced. */
    install(repo: string, tag: string): Promise<void>;
    /** What this copy can offer for a release with these asset names: install
     *  it, replace itself and restart (an AppImage), the store that updates it
     *  (a snap, or a copy from the Microsoft Store), or its release page (no
     *  asset for this platform and processor, or a copy that can't install
     *  itself: Flatpak, Nix, Arch, an AppImage in a folder it can't write, a
     *  non-package Linux install). Optional: absent in older Electron builds. */
    support?(assetNames: string[]): Promise<UpdateSupport>;
    /** The version of the installed Linux package that started this copy from
     *  the temp folder, when it is older than this one: the copy an update is
     *  for. Null otherwise. Optional: absent in older Electron builds. */
    outdatedPackage?(): Promise<string | null>;
}

export type UpdateSupport = "install" | "restart" | "store" | "microsoft-store" | "release-page";

/** Window capture for the Report an issue dialogue. Privileged so extensions
 *  can't take silent captures of the whole window. */
export interface NativeCaptureBridge {
    /** The sender window as PNG bytes, long edge at most 1920 px; null when the
     *  window can't be captured (minimized, some Wayland setups). */
    page(): Promise<Uint8Array<ArrayBuffer> | null>;
}

/** A child or renderer process the main process saw die this launch. */
export interface NativeCrashRecord {
    time: number;
    /** Electron's process type ("GPU", "Utility", …) or "renderer". */
    process: string;
    reason: string;
    exitCode: number;
    /** Utility process service name, when Electron gives one. */
    name?: string;
}

/** How Safelight draws. The graphics backend is picked before the window
 *  exists, so a change applies at the next start. */
export interface NativeGpuBackendState {
    /** This launch draws in software (SwiftShader) instead of on the graphics card. */
    software: boolean;
    /** The next launch will draw in software. */
    nextSoftware: boolean;
    /** Why the next launch draws in software: the user picked it ("chosen"),
     *  or the graphics card failed. Null when it uses the graphics card. */
    reason: "chosen" | "webgl2-unavailable" | "gpu-crashes" | "renderer-failed" | null;
    /** The ANGLE backend this launch draws with ("gl", "d3d11", "swiftshader", …). */
    backend: string;
    /** The backend the next launch starts on. */
    next: string;
    /** The backend the user picked, or null for Automatic. */
    choice: string | null;
    /** This platform's backends, in the order Automatic tries them. */
    backends: string[];
    /** The selection that last worked ("auto" for Automatic), which the next
     *  launch goes back to if the pick fails or isn't kept. Null once the user
     *  has kept the pick, or when nothing was changed. */
    revertTo: string | null;
    /** The change this launch went back from ("auto" for Automatic), and why:
     *  it "failed", or it was "unkept" in time. Null when nothing went back, or
     *  once the setting is changed again. */
    reverted: {
        from: string;
        because: "failed" | "unkept";
    } | null;
    /** When the change this launch is trying goes back unless kept (epoch ms).
     *  Null when this launch isn't trying one, or it was kept. */
    keepBy: number | null;
}

/** Preferences ▸ Rendering ▸ Graphics backend. Privileged so extensions
 *  can't change how every later launch draws. */
export interface NativeGpuBridge {
    /** Null when the main process reports no backend (a build without the GPU ladder). */
    backend(): Promise<NativeGpuBackendState | null>;
    setSoftware(on: boolean): Promise<NativeGpuBackendState | null>;
    /** Pins one of `backends` for later launches; null goes back to Automatic. */
    setBackend(choice: string | null): Promise<NativeGpuBackendState | null>;
    /** The develop renderer couldn't start on this launch's graphics backend
     *  however often it tried: the next launch draws in software. */
    rendererFailed(detail: string): Promise<NativeGpuBackendState | null>;
    /** An image model asked for the graphics card and found one or not; `restart`
     *  when the next launch starts it for the model (Vulkan on Linux). */
    graphicsCardFound(found: boolean): Promise<{
        restart: boolean;
    }>;
    /** Keeps the change this launch is trying. */
    keepChange(): Promise<NativeGpuBackendState | null>;
    /** Goes back from the change this launch is trying, restarting Safelight. */
    revertChange(): Promise<NativeGpuBackendState | null>;
    /** Restarts Safelight, so a graphics change waiting on the next start applies. */
    restart(): Promise<void>;
}

/** The window's system-drawn backdrop. Privileged so extensions can't change
 *  how the window paints; a theme asks for it through the core. */
export interface NativeWindowBridge {
    /** Resolves true when the window now draws the material; null clears it.
     *  False on a system or backend that can't draw it. */
    setMaterial(material: "acrylic" | "mica" | null): Promise<boolean>;
    /** Tells the main process the language setting, for its own prompts and errors. */
    setLanguage(setting: string): Promise<void>;
    /** The language files the person added, as text (src/i18n/language-file.ts).
     *  Absent, with the two below, on older Electron builds. */
    languageFiles?(): Promise<string[]>;
    /** Keeps a language file for `code`, in place of an earlier one. */
    keepLanguage?(code: string, text: string): Promise<void>;
    forgetLanguage?(code: string): Promise<void>;
    /** Opens the pop-out, or brings it forward when it is open already. The main
     *  process opens it: a page that opened it itself would hold its object. */
    openApp(kind: "module", module: string): Promise<void>;
    openApp(kind: "devtools"): Promise<void>;
    closeApp(kind: "module", module: string): Promise<void>;
    closeApp(kind: "devtools"): Promise<void>;
    /** Brings the main window forward, from a pop-out. */
    focusMain(): Promise<void>;
    /** Calls `listener`, in the main window, after a module's pop-out window
     *  has closed, however it closed; returns the unsubscribe. */
    onAppClosed(listener: (kind: "module", module: string) => void): () => void;
}

/** The Developer Tools dev folder. Privileged because the folder's manifests
 *  widen the next launch's network policy. */
export interface NativeDevtoolsBridge {
    /** Record the folder (an absolute path, or null for none) with the main
     *  process, which reads its manifests' `permissions.network` at the next
     *  launch the way it reads installed extensions'. Resolves with the declared
     *  origins the current launch's policy does not allow yet. */
    syncDevFolder(folder: string | null): Promise<{
        pending: string[];
    }>;
}

/** Opening what the OS hands the app. Privileged so extensions can't point the
 *  project at a folder of their choosing. */
export interface NativeOsOpenBridge {
    /** The target waiting to be opened, which it then no longer is; null when none. */
    take(): Promise<NativeOpenTarget | null>;
    /** Called when the OS asks for a target while the app runs; `take()` fetches
     *  it. Returns the unsubscribe. */
    onRequest(listener: () => void): () => void;
}

/** Putting extension code on disk and taking it off again. Privileged so one
 *  extension can't install, replace or remove another. */
export interface NativePluginsBridge {
    /** Accepts "owner/repo", "owner/repo#ref", or a github.com URL. With a
     *  `version`, installs that GitHub release instead of the latest. */
    install(spec: string, version?: string): Promise<ExtensionManifest>;
    uninstall(id: string): Promise<void>;
    /** Finish an install/update: "keep" drops the previous version that
     *  install() kept aside; "rollback" puts it back and returns its manifest
     *  (null when there was none — the install is then removed). */
    settleUpdate(id: string, outcome: "keep" | "rollback"): Promise<ExtensionManifest | null>;
    /** The ids of the extensions turned off, from the file `slu` shares; null when
     *  no list has been written yet. Optional: absent in older Electron builds. */
    readDisabled?(): Promise<string[] | null>;
    writeDisabled?(ids: string[]): Promise<void>;
    /** Versions a workspace keeps, under plugins-locked/. Absent before 3.2.10. */
    locked?: NativeLockedBridge;
}

/** Where Safelight got a kept version: downloaded from `repo` ("release"), or
 *  a zip a layouts file carried ("archive", never official or verified;
 *  `claimed` is the repo the file named). */
export interface LockedOrigin {
    id: string;
    version: string;
    repo: string | null;
    claimed?: string;
    sha256: string;
    /** Hash of the files as written, checked each time the folder is listed. */
    files: string;
    source: "release" | "archive";
    /** The person agreed to run it; only such a folder starts when another
     *  window follows or at launch. */
    accepted?: boolean;
}

/** A kept version on disk: its folder name (`id@version`), its manifest as
 *  written, and the origin record main wrote beside it. */
export interface LockedCopy {
    folder: string;
    manifest: ExtensionManifest;
    origin: LockedOrigin;
}

/** What main needs to fetch a recorded version again. */
export interface LockedRequest {
    id: string;
    version: string;
    repo: string | null;
    sha256: string | null;
}

export interface NativeLockedBridge {
    install(entry: LockedRequest): Promise<LockedCopy>;
    list(): Promise<LockedCopy[]>;
    /** Remove every kept version not named in `keep` (folder names), and the
     *  zips neither they nor `keepZips` (hashes) name. */
    prune(keep: string[], keepZips?: string[]): Promise<string[]>;
    /** Record that the person agreed to run the kept version in `folder`. */
    accept(folder: string): Promise<void>;
    /** Remove a kept version the person said no to. */
    discard(folder: string): Promise<void>;
    /** Which kept folder serves each swapped id's bare /__plugins__/<id>/ URLs,
     *  and, unless `key` is a history checkout's, what the next launch's
     *  network policy takes. */
    setLive(map: Record<string, string>, key?: string): Promise<void>;
    zip(entry: LockedRequest): Promise<Uint8Array>;
    /** Resolves whether the zip was new here. */
    storeZip(sha256: string, data: Uint8Array): Promise<{
        added: boolean;
    }>;
}

/** Copies of the app's state written to userData for the command-line tool.
 *  Privileged so an extension can't forge what `slu` reads. */
export interface NativeMirrorBridge {
    writeSharedSettings?(doc: SharedSettings): Promise<void>;
    writeDescriptors?(doc: ExtensionDescriptors): Promise<void>;
}

/** What a request through NativeNetBridge.fetch came back with. */
export type NativeNetResult = {
    status: number;
    statusText: string;
    headers: [string, string][];
    body: Uint8Array<ArrayBuffer>;
} | {
    error: {
        kind: "refused" | "timeout" | "aborted" | "too-large" | "network";
        message: string;
    };
};

/** How a download through NativeNetBridge.fileDownload ended. */
export type NativeFileResult = {
    ok: true;
} | {
    error: {
        kind: "refused" | "timeout" | "aborted" | "network" | "status" | "mismatch" | "too-large" | "disk";
        message: string;
    };
};

/** How far a download through NativeNetBridge.fileDownload has got; `total` is
 *  0 while the size isn't known. */
export interface NativeFileProgress {
    downloadId: string;
    received: number;
    total: number;
}

/** Server addresses the person allowed an extension to reach (api.network).
 *  Privileged so core, not the page, names the asking extension. */
export interface NativeNetBridge {
    /** Ask the person, unless already allowed, whether extension `id` may reach
     *  the address of `url`; resolves with whether it may. */
    requestOrigin(id: string, url: string): Promise<boolean>;
    hasOrigin(id: string, url: string): Promise<boolean>;
    revokeOrigin(id: string, url: string): Promise<void>;
    fetch(id: string, requestId: string, url: string, init: {
        method?: string;
        headers?: Record<string, string>;
        body?: string | Uint8Array;
        timeoutMs?: number;
    }): Promise<NativeNetResult>;
    abort(requestId: string): Promise<void>;
    /** Listen once on 127.0.0.1 for the browser's redirect back from a sign-in
     *  page. Optional: absent in older Electron builds. */
    authorizeListen?(id: string, timeoutMs?: number): Promise<{
        session: string;
        redirectUri: string;
    }>;
    /** Open the https sign-in page in the system browser and resolve with the
     *  query the browser came back with. */
    authorizeOpen?(id: string, session: string, url: string): Promise<{
        params: [string, string][];
    } | {
        error: {
            kind: "refused" | "timeout" | "aborted" | "network";
            message: string;
        };
    }>;
    authorizeCancel?(id: string, session: string): Promise<void>;
    /** Files extensions download once and keep under the app's data folder,
     *  named by their SHA-256 and shared by every extension that uses them
     *  (api.network.cachedFile). `abort(downloadId)` stops a download. `url` (from
     *  3.2.10) lets an extension whose manifest declares its origin use a copy
     *  another extension downloaded. Optional: absent before Safelight 3.2.10. */
    fileStatus?(id: string, sha256: string, bytes?: number, url?: string): Promise<"missing" | "ready">;
    fileDownload?(id: string, downloadId: string, spec: {
        url: string;
        sha256: string;
        bytes?: number;
    }): Promise<NativeFileResult>;
    /** The kept bytes once they check out again, or why there are none. */
    fileLoad?(id: string, sha256: string, url?: string): Promise<Uint8Array | {
        error: {
            kind: "missing" | "damaged";
            message: string;
        };
    }>;
    fileRemove?(id: string, sha256: string): Promise<void>;
    /** Hear every download's progress; returns the unsubscribe. */
    onFileProgress?(cb: (progress: NativeFileProgress) => void): () => void;
}

/** Values an extension keeps encrypted by the OS keychain (api.secrets).
 *  Privileged so core, not the page, names the asking extension. */
export interface NativeSecretsBridge {
    available(): Promise<boolean>;
    get(id: string, key: string): Promise<string | null>;
    set(id: string, key: string, value: string): Promise<void>;
    delete(id: string, key: string): Promise<void>;
}

/** Live connections the person allowed an extension to open (api.sockets).
 *  Privileged so core, not the page, names the asking extension. The answers
 *  are read as untrusted (src/extensions/sockets.ts checks them). */
export interface NativeSocketsBridge {
    request(id: string, url: string): Promise<string>;
    status(id: string, url: string): Promise<string>;
    list(id: string): Promise<unknown[]>;
    revoke(id: string, url: string): Promise<void>;
}

/** Native programs the person allowed an extension to run (api.programs).
 *  Privileged so core, not the page, names the asking extension, and so only
 *  core hears what a program prints. The answers are read as untrusted
 *  (src/extensions/programs.ts checks them). */
export interface NativeProgramsBridge {
    pick(id: string, options: {
        title?: string;
        replacing: string | null;
        toOpen?: boolean;
    }): Promise<unknown>;
    locate(id: string, name: string): Promise<unknown>;
    list(id: string): Promise<unknown[]>;
    forget(id: string, token: string): Promise<void>;
    /** Resolves once the program has stopped. `stream` asks for its output as
     *  `onOutput` events tagged with `runId`. */
    run(id: string, runId: string, token: string, args: string[], options: {
        files?: Record<string, Uint8Array>;
        outputs?: string[];
        timeoutMs?: number;
        stream: boolean;
    }): Promise<unknown>;
    /** Resolves once the program has started. */
    open(id: string, token: string, files: string[]): Promise<void>;
    cancel(runId: string): Promise<void>;
    onOutput(cb: (event: {
        runId: unknown;
        stream: unknown;
        text: unknown;
    }) => void): () => void;
}

/** What a git channel answers (electron/ipc/git.cjs): its result, or why it
 *  failed. Read as untrusted by src/git/git-bridge.ts. */
export type NativeGitAnswer = {
    ok: unknown;
} | {
    error: {
        code: unknown;
        message: unknown;
        detail: unknown;
    };
};

/** A project's history in the main process (electron/ipc/git.cjs). Every call
 *  names the project's working dir first. */
export type NativeGitBridge = {
    [K in "open" | "close" | "info" | "tree" | "putTexts" | "putFiles" | "commit" | "read" | "readBytes" | "log" | "mergeBase" | "resolve" | "isAncestor" | "branches" | "branchNameProblem" | "createBranch" | "switchBranch" | "moveBranch" | "renameBranch" | "deleteBranch" | "tags" | "createTag" | "deleteTag" | "remotes" | "addRemote" | "removeRemote" | "fetch" | "push" | "cancel" | "pack" | "unpack" | "countData" | "dropData"]: (...args: unknown[]) => Promise<NativeGitAnswer>;
} & {
    onChanged(cb: (event: {
        gitdir: unknown;
    }) => void): () => void;
    onProgress(cb: (event: {
        requestId: unknown;
        phase: unknown;
        loaded: unknown;
        total: unknown;
    }) => void): () => void;
};

/** The one-shot privileged bundle returned by claimPrivileged(). */
export interface PrivilegedBridge {
    fs: NativeFsBridge;
    updates: NativeUpdatesBridge;
    /** Optional: absent in older Electron builds. */
    plugins?: NativePluginsBridge;
    /** Optional: absent in older Electron builds. */
    capture?: NativeCaptureBridge;
    /** Optional: absent in older Electron builds. */
    gpu?: NativeGpuBridge;
    /** Optional: absent in older Electron builds. */
    osOpen?: NativeOsOpenBridge;
    /** Optional: absent in older Electron builds. */
    window?: NativeWindowBridge;
    /** Optional: absent in older Electron builds. */
    devtools?: NativeDevtoolsBridge;
    /** Optional: absent in older Electron builds. */
    net?: NativeNetBridge;
    /** Optional: absent in older Electron builds. */
    mirror?: NativeMirrorBridge;
    /** Optional: absent in older Electron builds. */
    secrets?: NativeSecretsBridge;
    /** Optional: absent in older Electron builds. */
    sockets?: NativeSocketsBridge;
    /** Optional: absent in older Electron builds. */
    programs?: NativeProgramsBridge;
    /** Optional: absent before Safelight 3.2.10. */
    git?: NativeGitBridge;
}

declare global {
    interface Window {
        /** Extension API (also handy in the devtools console). */
        safelight?: SafelightAPI;
        /** Electron bridge; absent in the plain-browser dev build. */
        safelightNative?: {
            platform: string;
            versions: {
                electron: string;
                chrome: string;
            };
            /** CPU architecture and OS version (`process.getSystemVersion()`).
             *  Optional: absent in older Electron builds. */
            system?: {
                arch: string;
                osVersion: string;
            };
            /** Returns the live version string from package.json (bypasses the Vite build-time constant). */
            appVersion(): Promise<string>;
            /** GitHub Releases API proxy — runs in the main process to bypass the renderer CSP. */
            releases: {
                /** Fetch releases for `owner/repo`. Returns the raw GitHub API array,
                 *  from a list up to six hours old unless `fresh` asks GitHub again. */
                fetch(repo: string, fresh?: boolean): Promise<{
                    tag_name: string;
                    html_url: string;
                    body: string | null;
                    draft: boolean;
                }[]>;
            };
            /** GitHub repo metadata + README proxy for the Extensions store detail view.
             *  Optional: absent in the plain-browser build and older Electron builds. */
            github?: {
                /** Normalized repo metadata for "owner/repo". */
                repoMeta(repo: string): Promise<ExtensionRepoMeta>;
                /** Raw README text for "owner/repo" at `ref`, or null if none exists. */
                readme(repo: string, ref?: string): Promise<string | null>;
                /** Batch-resolve the best thumbnail for each browse card (manifest icon →
                 *  custom social preview → avatar), in parallel in the main process.
                 *  Returns a { "owner/repo": { url, custom } } map; never rejects. */
                thumbnails(items: {
                    repo: string;
                    avatar: string | null;
                }[], 
                /** Bypass the icon/og caches (the store's ↻) so a just-changed icon or
                 *  social preview is re-resolved instead of served stale. */
                force?: boolean): Promise<Record<string, ExtensionThumbnail>>;
                /** Subscribe to per-repo thumbnails pushed as each resolves (so the grid
                 *  upgrades cards progressively rather than all at once). Returns an
                 *  unsubscribe fn. */
                onThumbnail(cb: (payload: {
                    repo: string;
                    thumb: ExtensionThumbnail;
                }) => void): () => void;
            };
            plugins: {
                list(): Promise<ExtensionManifest[]>;
                /** Browse official extensions. For the default topic this serves the
                 *  prebuilt registry index (one CDN fetch, whole catalogue, baked
                 *  thumbnails); a custom topic — or an unreachable index — falls back to a
                 *  live GitHub Search. Cached; pass `force` to bypass the cache. */
                search(query: string, topic: string, force?: boolean): Promise<ExtensionSearchResult[]>;
                /** The newest version a repo publishes, with its minAppVersion, or
                 *  null: its newest GitHub release (a newer pre-release with
                 *  `prerelease`), or its default branch's safelight.json when it has no
                 *  releases. Read from the registry index when that lists the repo.
                 *  Optional: absent in older Electron builds. */
                remoteManifest?(repo: string, opts?: {
                    prerelease?: boolean;
                }): Promise<RemoteManifest | null>;
                /** The repo's releases, newest first; [] for a repo that publishes from
                 *  its branch. Rejects when GitHub can't be read. Optional: absent in
                 *  older Electron builds. */
                releases?(repo: string, force?: boolean): Promise<ExtensionRelease[]>;
                /** safelight.json at one release's tag, or null. Optional: absent in
                 *  older Electron builds. */
                manifestAt?(repo: string, version: string): Promise<RemoteManifest | null>;
                /** Verified-allowlist + banned-kill-switch lists from the trust
                 *  registry, cached in the main process. Optional: absent in older
                 *  Electron builds (callers then treat everything as unverified). */
                trustList?(force?: boolean): Promise<TrustList>;
                /** The welcome setup's starter kits (kits.json in the trust registry),
                 *  cached in the main process; null when it was never fetched. Typed
                 *  unknown because it is remote data: parseKits validates it before
                 *  anything reads it. Optional: absent in older Electron builds. */
                kits?(force?: boolean): Promise<unknown>;
                /** The store's category vocabulary from the registry index, or null
                 *  when the index or its vocabulary is unavailable. Optional: absent in
                 *  older Electron builds. */
                vocabulary?(): Promise<StoreVocabulary | null>;
            };
            /** Renderer-side control of the window's Chrome DevTools. Backs the
             *  Developer Tools extension's Native tab. */
            devtools?: {
                open(mode?: "right" | "bottom" | "undocked" | "detach"): Promise<void>;
                close(): Promise<void>;
                toggle(): Promise<void>;
                isOpen(): Promise<boolean>;
                /** Reload the renderer. `hard` ignores the HTTP cache. */
                reload(hard?: boolean): Promise<void>;
            };
            /** Main-process diagnostics for the Developer Tools System / Native tabs. */
            diagnostics?: {
                /** chromium GPU feature status (app.getGPUFeatureStatus()). */
                gpuInfo(): Promise<Record<string, string>>;
                /** Per-process CPU / memory metrics (app.getAppMetrics()). */
                metrics(): Promise<{
                    type: string;
                    pid: number;
                    cpuPercent: number;
                    memoryMB: number;
                }[]>;
                /** Processes that died this launch, oldest first. Optional: absent
                 *  in older Electron builds. */
                crashes?(): Promise<NativeCrashRecord[]>;
            };
            /** Opens a prefilled Safelight new-issue page in the system browser.
             *  Links too long for the OS hand-off travel through a one-shot local
             *  redirect. Rejects for any other URL. Optional: absent in older
             *  Electron builds. */
            report?: {
                openIssue(url: string): Promise<void>;
            };
            /** Recolor the native window-controls overlay (Windows/Linux) to follow
             *  the active theme and size to the Interface scale; on macOS it only
             *  re-centres the traffic lights. */
            titlebar?: {
                setOverlay(color: string, symbolColor: string, uiScale?: number): Promise<void>;
            };
            /** One-shot handover of the privileged fs + update-installer surface.
             *  Returns the bundle on the first call (core, at boot) and null after, so
             *  extension code — which shares the renderer realm — can never acquire it.
             *  Optional: absent in the plain-browser build and older Electron builds. */
            claimPrivileged?(): PrivilegedBridge | null;
        };
    }
}

// src/extensions/api/variables.ts

/** Who made a write or a registration. */
export interface VariableWriter {
    /** Extension id; Developer Tools' Edit value writes as its own. */
    extension: string;
    /** The window it happened in. */
    window: string;
}

/** Orders writes across windows: the higher `n` wins, and an equal `n` is
 *  broken by window id, so every window picks the same winner. */
export interface VariableRevision {
    n: number;
    window: string;
}

export interface VariableSnapshot<T> {
    name: string;
    /** Deep-frozen: change it with set() or update(), never in place. */
    value: T;
    revision: VariableRevision;
    writer: VariableWriter;
    registeredBy: VariableWriter;
    description?: string;
}

export type VariableWriteResult<T> = {
    ok: true;
    revision: VariableRevision;
} | {
    ok: false;
    reason: "stale";
    current: VariableSnapshot<T>;
} | {
    ok: false;
    reason: "unregistered";
} | {
    ok: false;
    reason: "invalid";
    message: string;
};

/** Named JSON values every extension can share, in every window. Values are
 *  plain JSON data (objects, arrays, strings, finite numbers, booleans, null)
 *  and last for the session. Writes use optimistic locking: an extension's
 *  set() is refused when another writer changed the variable after the latest
 *  revision this extension saw (through register, get, a subscriber delivery,
 *  or its own write). Refusals and lost cross-window races are logged as
 *  `[variables]` warnings, which Developer Tools' Issues tab shows. */
export interface SharedVariablesAPI {
    /** Make `name` exist. Idempotent: the first registration's `initial` and
     *  `description` win; a later call (any extension, any window) joins and
     *  gets the current snapshot. Throws on an invalid or reserved name, or an
     *  `initial` that isn't JSON data, or a `description` that isn't a string. */
    register<T>(name: string, init: {
        initial: T;
        description?: string;
    }): VariableSnapshot<T>;
    /** The current snapshot, or undefined when nobody has registered `name`. */
    get<T>(name: string): VariableSnapshot<T> | undefined;
    /** Called with the current snapshot if `name` exists (right away, or right
     *  after a delivery in progress), else on registration; then on every
     *  accepted write, local or from another window, in revision order. Returns
     *  the unsubscribe function. A listener that throws is logged; the others
     *  still run. */
    subscribe<T>(name: string, listener: (snapshot: VariableSnapshot<T>) => void): () => void;
    /** Write `value`. Refused as "stale" when another writer changed the
     *  variable after the latest revision this extension saw in this window. */
    set<T>(name: string, value: T): VariableWriteResult<T>;
    /** Read-modify-write: `fn` runs synchronously on the latest value and its
     *  result is written, so it is never "stale" within a window. A throwing
     *  `fn`, or one that returns a Promise, writes nothing ("invalid"). */
    update<T>(name: string, fn: (current: T) => T): VariableWriteResult<T>;
}

// src/extensions/api/network.ts

export interface NetworkRequestInit {
    method?: "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE";
    /** Cookie, Host, Origin and Referer are never sent. */
    headers?: Record<string, string>;
    body?: string | Uint8Array;
    /** How long the whole request may take, in ms: 30 s by default, between 1 s
     *  and 30 minutes. A request past it rejects with a "TimeoutError". */
    timeoutMs?: number;
    signal?: AbortSignal;
}

/** What `authorizeInBrowser` takes beyond the page's address. */
export interface AuthorizeOptions {
    /** How long to wait for the browser to come back, in ms: 5 minutes by
     *  default, between 1 second and 15 minutes. Past it the call rejects with a
     *  "TimeoutError". */
    timeoutMs?: number;
    /** Stop waiting (a Cancel button): the call rejects with an "AbortError". */
    signal?: AbortSignal;
}

/** A large file your extension needs, such as a model, pinned by its SHA-256. */
export interface CachedFileSpec {
    /** Where to download it: an https address whose origin your manifest declares
     *  in `permissions.network`. A redirect may go to another declared origin. */
    url: string;
    /** The file's SHA-256, 64 hex digits. The file is kept and found by it. */
    sha256: string;
    /** The file's size in bytes, when known: a download of another size stops
     *  as soon as that shows, and `status` counts a kept copy of another size
     *  as missing. */
    bytes?: number;
    /** What to call the file in a reason shown to the person, such as "Sky
     *  model". */
    name: string;
}

/** A file downloaded once and kept for your extension: see
 *  NetworkAPI.cachedFile. */
export interface CachedFile {
    /** Whether a copy is kept for you, without reading it: one you downloaded,
     *  or (3.2.10) one another extension downloaded from this same `url`, since
     *  your manifest declares its origin, unless you removed it since. */
    status(): Promise<"missing" | "ready">;
    /** Download the file and keep it once its SHA-256 matches, unless a good copy
     *  is kept already. `onProgress` hears the bytes received and the whole size
     *  (0 while it isn't known). Rejects with a reason worded for the person, a
     *  "TimeoutError" past 30 minutes, an "AbortError" when `signal` aborts, and
     *  a "NotSupportedError" in the browser build. Calls for the same file while
     *  one is under way join it; it stops once every caller has aborted. */
    download(opts?: {
        onProgress?(received: number, total: number): void;
        signal?: AbortSignal;
    }): Promise<void>;
    /** The kept file, checked against its SHA-256 again. Rejects with a reason
     *  worded for the person when none is kept, or when the copy was damaged: it
     *  is removed then, so the next `download` fetches it anew. */
    load(): Promise<ArrayBuffer>;
    /** Let go of the kept copy: it is removed once no other extension uses it
     *  (3.2.10), and isn't yours again until you `download` it. */
    remove(): Promise<void>;
}

/** A server whose address the person types in (a photo server on their
 *  network, plain http or https), which no manifest can name ahead of time. The
 *  extension declares `"permissions": { "userOrigins": true }`; each address is
 *  then allowed by the person, once, in a dialogue that names the extension,
 *  and stays allowed until revoked or the extension is uninstalled (an update
 *  keeps it). Requests are made by Safelight itself, not
 *  the page: no cookies go with them, and a redirect to another address is
 *  refused. Needs Safelight 3.2.4.
 *
 *  The https origins the manifest declares in `permissions.network` count as
 *  allowed without asking, and requests to them are made the same way, so a
 *  service that sends no CORS headers (a photo service's content host) can
 *  answer; a redirect may go to another declared origin, without the
 *  Authorization header. A wildcard entry ("https://*.example.com") covers
 *  every subdomain, not example.com itself nor an IP address.
 *  Needs Safelight 3.2.5. */
export interface NetworkAPI {
    /** Ask the person to allow the address (origin) of `url`, unless it already
     *  is; resolves with whether it is allowed now. Ask from a click: the dialogue
     *  should answer something the person just did. */
    requestAccess(url: string): Promise<boolean>;
    /** Whether the address of `url` is allowed, without asking. */
    hasAccess(url: string): Promise<boolean>;
    /** Stop allowing the address of `url`. */
    revokeAccess(url: string): Promise<void>;
    /** Send a request to an allowed address. Resolves with the answer as a
     *  Response, whatever its status; rejects with a TypeError when the address
     *  isn't allowed or the server can't be reached, a "TimeoutError" past
     *  `timeoutMs`, and an "AbortError" when `signal` aborts. Answers are capped
     *  at 1 GiB. */
    fetch(url: string, init?: NetworkRequestInit): Promise<Response>;
    /** Sign in to a web service the way desktop apps do (OAuth 2.0 for
     *  installed apps): Safelight listens once on the loopback interface, hands
     *  `buildUrl` the redirect address to put in the sign-in page's address
     *  (`http://127.0.0.1:<port>`, answered at "/"), opens the page, which must
     *  be https, in the person's own browser, and resolves with the query the
     *  browser is sent back with (`code` and `state`, or `error`). The browser
     *  tab then says it can be closed. The page's address must carry a
     *  `state`, and only an answer with the same `state` ends the wait. Check
     *  it yourself too, and use PKCE: any program on the computer can reach the
     *  listener. A new call ends this
     *  extension's earlier one. Rejects with a "TimeoutError" or "AbortError"
     *  (see AuthorizeOptions), a TypeError when the page can't be opened, and a
     *  "NotSupportedError" outside the desktop app. Needs Safelight 3.2.5. */
    authorizeInBrowser(buildUrl: (redirectUri: string) => string, options?: AuthorizeOptions): Promise<URLSearchParams>;
    /** A large file your extension downloads once and keeps across launches and
     *  updates, such as a model: fetched from an origin your manifest declares in
     *  `permissions.network`, kept only when its SHA-256 matches, and checked
     *  again on every `load`. Files are kept in Safelight's own data folder, and
     *  the `slu` engine reads the same copies. From 3.2.10 a file is kept once,
     *  by its SHA-256, for every extension that names it, and a version a
     *  workspace keeps has its own claims on it. Uninstalling your extension
     *  removes the files no other extension uses. Throws a TypeError for a spec
     *  that isn't https, has no 64-digit SHA-256 or no name. Needs Safelight
     *  3.2.10. */
    cachedFile(spec: CachedFileSpec): CachedFile;
}

// src/extensions/api/sockets.ts

/** Whether the extension may open a WebSocket to an address: "allowed" now,
 *  allowed but only from the next launch ("after-restart"), or not. */
export type SocketAccess = "allowed" | "after-restart" | "not-allowed";

/** Live connections (WebSockets) to a server whose address the person types
 *  in, such as a studio's own sync relay, which no manifest can name ahead of
 *  time. The extension declares `"permissions": { "userSockets": true }`; each
 *  address is a secure WebSocket origin (`wss://`) that the person allows,
 *  once, in a dialogue that names the extension. The page opens the socket
 *  itself (`new WebSocket(url)`), so an allowed address joins the app's
 *  network policy, and like every change to it, that happens the next time
 *  Safelight starts. An allowed address stays allowed until revoked (here or
 *  on the extension's page in the Extensions window) or the extension is
 *  uninstalled; an update keeps it. Needs Safelight 3.2.5. */
export interface SocketsAPI {
    /** Ask the person to allow live connections to the address (origin) of
     *  `url`, a `wss://` URL, unless it already is. Ask from a click: the
     *  dialogue should answer something the person just did. */
    requestAccess(url: string): Promise<SocketAccess>;
    /** Whether the address of `url` is allowed, and from when, without asking. */
    status(url: string): Promise<SocketAccess>;
    /** The addresses allowed for this extension. */
    list(): Promise<string[]>;
    /** Stop allowing the address of `url`, from the next launch. */
    revokeAccess(url: string): Promise<void>;
}

// src/extensions/api/programs.ts

/** A program the person allowed this extension to run. `token` is what
 *  `run` and `forget` take; the extension never holds anything it could run
 *  without it. */
export interface KeptProgram {
    token: string;
    /** The program's full path, for showing. */
    path: string;
    /** The file's own name, such as `gmic.exe`. */
    name: string;
}

export interface ProgramRunOptions {
    /** Files written into the run's empty folder before the program starts. The
     *  program runs with that folder as its working directory. Names are plain:
     *  letters, digits, `.`, `_` and `-`, up to 128, no names Windows reserves
     *  (`con`, `nul`, `com1`…) and none that differ only by case. */
    files?: Record<string, Uint8Array>;
    /** Files to read back from that folder once the program ends, by name. A
     *  name ending in `*` takes every file that starts with the rest
     *  (`"out_*"`), in the folder only. Missing files are left out. At most 16
     *  files and 1 GB come back; more rejects the run. */
    outputs?: string[];
    /** Stops the program. The run then resolves with `killed: "cancelled"`. */
    signal?: AbortSignal;
    /** Stops the program after this long: 10 minutes when left out, 2 hours at
     *  most. */
    timeoutMs?: number;
    /** What the program prints, as it arrives, in pieces that never cut a
     *  character in half. Delivered a few times a second, not once per line. */
    onOutput?(stream: "stdout" | "stderr", text: string): void;
}

export interface ProgramRunResult {
    /** The program's exit code, or null when it was stopped. */
    exitCode: number | null;
    killed: "timeout" | "cancelled" | null;
    /** The last 4 MB of what the program printed on each stream. */
    stdout: string;
    stderr: string;
    /** The files asked for in `outputs`. Empty when the program was stopped. */
    files: Record<string, Uint8Array>;
}

/** Runs one native program the person chose, such as the `gmic` command-line
 *  program. The extension declares `"permissions": { "programs": true }`. The
 *  person picks the program in the system's file dialogue (or has Safelight
 *  look for it on `PATH`) and confirms in a second dialogue that names the
 *  extension and the full path; the extension then holds a token for it, never
 *  the right to name another program. The grant lasts across launches, until
 *  the person forgets it on the extension's page in the Extensions window or
 *  the extension is uninstalled; an update keeps it.
 *
 *  A run starts the program directly, with no shell, in a fresh empty folder
 *  that is removed afterwards. It is an ordinary program with the person's own
 *  rights: it can read, change and delete their files. Other extensions that
 *  run this extension's commands (Terminal, say) reach it through them. On
 *  Windows the program must be an `.exe` or `.com`. Needs Safelight 3.2.6. */
export interface ProgramsAPI {
    /** The system's file dialogue, then the consent dialogue. Kept for this
     *  extension across launches. Null when the person cancels or refuses.
     *  Ask from a click. `replacing` is a token this pick takes the place of:
     *  the dialogue opens beside it, and it is forgotten once the new one is
     *  kept. `toOpen` is for a program you only `open` files with, such as an
     *  image editor: an application on macOS (`.app`) and one installed from the
     *  Microsoft Store (its `.exe` alias) can then be picked too. Needs
     *  Safelight 3.3.1. */
    pick(options?: {
        title?: string;
        replacing?: string | null;
        toOpen?: boolean;
    }): Promise<KeptProgram | null>;
    /** Looks for `name` (such as `"gmic"`) on `PATH`, and on macOS and Linux in
     *  `/opt/homebrew/bin`, `/usr/local/bin` and `/usr/bin`, and asks for
     *  consent exactly as `pick` does. Null when it isn't found or the person
     *  refuses. */
    locate(name: string): Promise<KeptProgram | null>;
    /** The programs kept for this extension. */
    list(): Promise<KeptProgram[]>;
    /** Stops allowing the program. */
    forget(token: string): Promise<void>;
    /** Runs a kept program with `args`, each its own argument. Rejects when the
     *  token isn't this extension's, the file is gone, the program can't start,
     *  or the files, names or arguments are refused (at most 4096 arguments,
     *  each up to 32 KB). A program that runs and fails is not a rejection: look
     *  at `exitCode`. Rejects with "NotSupportedError" outside the desktop
     *  app. */
    run(token: string, args: string[], options?: ProgramRunOptions): Promise<ProgramRunResult>;
    /** Opens `files`, by their full paths (`api.project.pathOf`), in a kept
     *  program with windows of its own, such as an image editor. It runs apart
     *  from Safelight: no time limit, nothing read back, and it stays open when
     *  Safelight quits. Resolves once it has started; a program already running
     *  may take the files over from the one just started. Rejects as `run` does,
     *  and when `files` is empty or holds something else than a full path. Needs
     *  Safelight 3.3.1. */
    open(token: string, files: string[]): Promise<void>;
}

// src/extensions/api/secrets.ts

/** Text an extension keeps secret, such as a sign-in's refresh token: each
 *  value is encrypted by the operating system's keychain (Windows' DPAPI, the
 *  macOS Keychain, the Secret Service or KWallet on Linux) and kept on this
 *  computer for this extension alone, across launches and updates. Uninstalling
 *  the extension forgets them. Where there is no keychain (Linux without one,
 *  the browser build) nothing is kept: `available` says so, `get` answers
 *  null and `set` rejects, so keep the value in memory for the session
 *  instead. Values stay out of plain-text files; like everything else an
 *  extension holds, they are not hidden from other code in the app. Needs
 *  Safelight 3.2.5. */
export interface SecretsAPI {
    /** Whether values can be kept here. */
    available(): Promise<boolean>;
    /** The value kept under `key`, or null: none kept, no keychain, or one the
     *  keychain can no longer read (the computer's account was reset). */
    get(key: string): Promise<string | null>;
    /** Keep `value` under `key` (1 to 64 letters, digits, dots, dashes or
     *  underscores), replacing what was there. At most 64 KiB of text. Rejects
     *  where there is no keychain ("NotSupportedError" in the browser build). */
    set(key: string, value: string): Promise<void>;
    delete(key: string): Promise<void>;
}

// src/extensions/api/sources.ts

/** One photo of a source. `key` names it to the source and must stay the same
 *  from one listing to the next: the catalogue knows the photo, its ratings,
 *  edits and kept original by it, so they follow the photo to another folder
 *  or name. A key listed in two folders (a photo in two albums) is two photos
 *  in the catalogue, sharing one kept original. `name` is its file name,
 *  extension included, which decides how it is read: a name Safelight can't
 *  import is left out, as in a folder. */
export interface LibrarySourceItem {
    key: string;
    name: string;
    /** The original's size in bytes; leave it out when the source doesn't know.
     *  An original that arrives at another size is not kept. */
    size?: number;
    /** When the original last changed, ms since the epoch. */
    modified?: number;
    /** When the photo was taken, ms since the epoch: its capture date in the
     *  catalogue when `exif.dateTimeOriginal` gives none. */
    taken?: number;
    /** The upright frame's size in pixels, as the grid and the Info panel show it
     *  before the photo is opened. Without it the photo takes its preview's size
     *  when the grid first reads it, then its original's once that is decoded. */
    width?: number;
    height?: number;
    mimeType?: string;
    /** What the Info panel and the filters show before the original is read. Give
     *  `orientation` (the EXIF tag, 1 to 8) when the original carries one: the
     *  photo is turned upright by it. Fields of another type than ExifData's are
     *  left out, and so are the ones the RAW decode learns (colorTemperature,
     *  asShotMultipliers, rawExposureBias, baselineExposure, baselineShadows,
     *  cameraMatchVersion, cameraMatchDecoders). */
    exif?: ExifData;
    /** 0 to 5 stars, as the photo arrives in the catalogue. */
    rating?: number;
    keywords?: string[];
}

export interface LibrarySourceListing {
    folders?: LibrarySourceFolder[];
    items?: LibrarySourceItem[];
}

/** A folder of the source (an album). Its name is made into a plain folder
 *  name: separators become "-". Of folders sharing a name, the one with the
 *  lowest `key` keeps it and the others add part of their key, so each keeps
 *  its name whatever order the source lists them in; without keys they get
 *  " (2)", " (3)" in listing order. */
export interface LibrarySourceFolder extends LibrarySourceListing {
    name: string;
    /** Names the folder to the source, the same from one listing to the next. */
    key?: string;
}

export interface LibrarySourceContribution {
    /** Unique among every extension's sources. */
    id: string;
    /** The project's name, as the Folders tree's root row and the welcome
     *  screen show it. */
    name: string;
    /** Which library the source shows now (a server and an account, say). Each
     *  value has its own catalogue; registering again with another value closes
     *  the project if it is open on the old one. */
    library?: string;
    /** Everything the source holds, folders within folders. Called each time the
     *  project opens. When it fails (offline), the listing kept from the last
     *  open is shown instead and the person is told; with none, the open fails.
     *  Bounded at 2 minutes, and stopped through `signal` when the person opens
     *  something else first. */
    list(options: {
        signal: AbortSignal;
    }): Promise<LibrarySourceListing>;
    /** A small upright preview of the photo, about `maxEdge` px on its long edge
     *  (a JPEG or WebP): what the grid shows. Read when the photo first comes into
     *  view in the grid, a few at a time, and kept; a read whose photo leaves view
     *  first is stopped through `signal`. */
    readPreview(item: LibrarySourceItem, options: {
        maxEdge: number;
        signal: AbortSignal;
    }): Promise<Blob>;
    /** The photo's original file, byte for byte: read when the photo is opened
     *  in Develop or exported, then kept in the catalogue's own folder (within
     *  `keptOriginalsLimit`), so it is read only once. Bound it with a time limit that suits its size. Nothing
     *  else ever reads it (no background decode, no prefetch). */
    readOriginal(item: LibrarySourceItem, options: {
        signal: AbortSignal;
    }): Promise<Blob>;
    /** The most bytes of originals the catalogue keeps (3.2.4). Past it the ones
     *  used longest ago are removed, never one in use (the photo open in Develop,
     *  photos being exported), and one removed is read again when it is next
     *  needed. Left out: 10 GB. `null`: no limit. */
    keptOriginalsLimit?: number | null;
}

/** A registered source, as api.library.useSources lists it. */
export interface LibrarySourceEntry {
    id: string;
    name: string;
    extensionId: string;
    /** Whether it is the project open now. */
    open: boolean;
}

// src/extensions/api/commands.ts

/** A line of progress a command shows while it works. */
export interface CommandProgress {
    /** Replace the line; `fraction` (0 to 1) shows how far along it is. */
    update(text: string, fraction?: number): void;
    /** Take the line away, leaving `text` as a note when given. */
    done(text?: string): void;
}

/** Where a command's output goes. */
export interface CommandOutput {
    /** Plain output: the lines a person, or a script reading the CLI's output,
     *  asked for. */
    print(text: string): void;
    /** A dim note about what the command is doing. */
    info(text: string): void;
    warn(text: string): void;
    progress(text: string): CommandProgress;
}

/** What a command gets when it runs. */
export interface CommandRunContext extends CommandOutput {
    /** The words after the verb, as typed: nothing is read as an option, so
     *  "-blur" stays a word. */
    words: string[];
    /** The photos it acts on: the Terminal's targets (the Develop photo or the
     *  Library selection), or the photos the CLI chose. May be empty. */
    photos: CatalogPhoto[];
    /** "app" when it runs in Safelight (the command palette, the Terminal, or
     *  another extension through `run`), "cli" when the `safelight` command runs
     *  it. */
    caller: "app" | "cli";
    /** The extension id that ran it, "safelight" for the command palette, or
     *  "cli". */
    from: string;
    /** Aborts when the person stops the command (Ctrl+C, the Terminal's stop).
     *  Stop at the next point you can. */
    signal: AbortSignal;
    /** Null when a result can be saved beside `photo`, else why not (the
     *  photo's folder is read-only, the project is a library source). Ask
     *  before long work whose result would have nowhere to go. */
    canSaveBeside(photo: CatalogPhoto): Promise<string | null>;
    /** Save `data` as a new photo in `photo`'s folder, named
     *  "<name>-<suffix>.<ext>" after the photo (a virtual copy's name included),
     *  or "<name>-<suffix>-2.<ext>" and on while a name is taken; nothing is
     *  overwritten. `suffix` is 1 to 32 lower-case letters, digits or "-", and
     *  `ext` a photo type Safelight opens ("png", "tif", "jpg"). Resolves with
     *  the new file's name once it is a photo of the catalogue: in the app it
     *  is imported at once; under the CLI it is written now and imported when
     *  the command ends. Rejects with the reason it couldn't be saved. */
    saveBeside(photo: CatalogPhoto, data: Blob, suffix: string, ext: string): Promise<string>;
    /** A structured result, printed by `safelight … --json` and handed back by
     *  `run`. The last call wins; plain JSON data only. */
    result(value: unknown): void;
}

/** A console verb. */
export interface CommandContribution {
    /** The verb: a lower-case letter, then 1 to 31 lower-case letters, digits
     *  or "-". A `safelight` verb, one of the prompt's own words (cd, next,
     *  prev, close, home, clear, cls, exit, quit, open) or a verb another
     *  extension holds is refused with a warning. */
    name: string;
    /** One line about what it does. */
    summary: string;
    /** One line per form, without "safelight": "gmic <pipeline…>". */
    usage: string[];
    /** Whole lines that run it: "gmic blur 3". */
    examples?: string[];
    /** The words that may come first, for help and completion. */
    subcommands?: {
        name: string;
        summary: string;
    }[];
    /** Runs the command. A throw ends it with the error's message. */
    run(ctx: CommandRunContext): Promise<void>;
}

/** A command as `list` gives it. */
export interface RegisteredCommand {
    name: string;
    summary: string;
    usage: string[];
    examples: string[];
    subcommands: {
        name: string;
        summary: string;
    }[];
    /** The extension that registered it. */
    extensionId: string;
}

/** A command that ran to its end (api.commands.onRun). Needs Safelight 3.3.1. */
export interface FinishedCommand {
    name: string;
    /** The words after the verb, as typed. */
    words: string[];
    photoIds: string[];
    /** The extension that ran it through `run`, such as the Terminal, or
     *  "safelight" for the command palette. */
    extensionId: string;
}

/** Verbs an extension adds to Safelight's consoles. A command registered here
 *  runs in the app through `run` (the Terminal extension's console) and, from
 *  Safelight 3.4.0, from the command palette (Ctrl+Shift+P), and one
 *  the manifest also declares under `commands` runs from the `safelight` CLI
 *  too, as `safelight <name> <words…> [-- photos…]`. Dropped when the
 *  extension stops. Needs Safelight 3.2.6. */
export interface CommandsAPI {
    /** Add a command, or replace one of your own by name. */
    register(c: CommandContribution): void;
    /** Remove a command you registered. */
    unregister(name: string): void;
    /** Every extension's commands, by name. */
    list(): RegisteredCommand[];
    /** Called when the list changes. Returns the unsubscribe function. */
    subscribe(cb: () => void): () => void;
    /** Run a registered command with `words` on `photos`, its output going to
     *  the functions given. Resolves with its `result` (undefined when it gave
     *  none) and the names it saved; rejects with the command's own error, or
     *  for a name nobody registered. Needs `"permissions": { "commands": true }`
     *  in your manifest; without it the call rejects with a NotAllowedError. */
    run(name: string, options: CommandOutput & {
        words: string[];
        photos: CatalogPhoto[];
        signal?: AbortSignal;
    }): Promise<{
        result: unknown;
        saved: string[];
    }>;
    /** Called after each command run in this window, by an extension through
     *  `run` or from the command palette, ends well, for a tool that keeps what the person does, such as a recorder;
     *  a command that throws isn't told. Returns the unsubscribe function. Needs
     *  the same permission as `run`: without it the call throws a
     *  NotAllowedError. Needs Safelight 3.3.1. */
    onRun(cb: (run: FinishedCommand) => void): () => void;
    /** Null when a result can be saved beside `photo`, else why not: the run
     *  context's canSaveBeside, for a panel of your own. No permission needed. */
    canSaveBeside(photo: CatalogPhoto): Promise<string | null>;
    /** Save `data` as a new photo beside `photo` and import it, exactly as the
     *  run context's saveBeside does in the app; resolves with the new file's
     *  name. No permission needed: it only writes into the open project, beside
     *  a photo of it. */
    saveBeside(photo: CatalogPhoto, data: Blob, suffix: string, ext: string): Promise<string>;
}

// src/extensions/api/git.ts

/** A branch, tag, remote branch ("refs/remotes/<remote>/<branch>") or commit
 *  id, whole or short. */
export type GitRef = string;

export interface GitPerson {
    name: string;
    email: string;
}

export interface GitStatus {
    /** False in the browser build and while no project is open. */
    available: boolean;
    /** The project has a history. */
    initialized: boolean;
    /** Why writes are refused: a read-only folder or open, or a pop-out window
     *  (only the main window writes a history). */
    readOnly: false | "read-only-folder" | "read-only-open" | "main-window-only";
    /** Null while HEAD is detached. */
    branch: string | null;
    /** Null before the first commit. */
    head: string | null;
    /** Photos whose record or edit differs from HEAD, added and removed ones
     *  included. A change made and taken back counts until the next commit,
     *  since the time it was made is part of what is kept. */
    changedPhotos: number;
    /** Other parts that differ: "blobs" (extensions' per-photo data), or a
     *  section's path ("sections/<extension id>/<id>.json"). The workspace
     *  never counts: it is the profile's, not the project's. */
    changedOther: string[];
    /** Extension data files larger than Preferences ▸ Previews ▸ Largest
     *  extension data file kept, by history path: never committed, and never
     *  touched by a checkout, switch or merge. */
    leftOut: string[];
    busy: boolean;
    /** Who commits are made as (Preferences ▸ Previews ▸ Your name), or null. */
    author: GitPerson | null;
}

/** Why Safelight made a commit by itself, as its `Safelight-Auto:` trailer
 *  says: the project closed, changes found at an open, before a batch change,
 *  or before a restore, branch switch or merge wrote over the catalogue. */
export type GitAutoReason = "closed" | "caught-up" | "before-batch" | "before-restore" | "before-switch" | "before-merge";

export interface GitCommitInfo {
    oid: string;
    /** The message, without the `Safelight-Auto:` trailer. */
    message: string;
    /** Set on a commit Safelight made by itself: why. */
    auto?: GitAutoReason;
    author: GitPerson & {
        timestamp: number;
        timezoneOffset: number;
    };
    parents: string[];
}

export interface GitSettingChange {
    /** "rating", "flag", "colorLabel", "keywords", "rotation", "stack",
     *  "copyName", "inputProfile", "edit" (one side has no edit), "params.<key>"
     *  or "paramBag.<qualified key>". */
    setting: string;
    before: unknown;
    after: unknown;
    /** For a setting holding an object (a curve, the masks): its changes by
     *  path, as history-pack writes them ([path, value], [path], or
     *  [path, at, removed, items] for an array). */
    detail?: ([(string | number)[]] | [(string | number)[], unknown] | [(string | number)[], number, number, unknown[]])[];
}

export interface GitPhotoDiff {
    photoId: string;
    kind: "added" | "removed" | "changed";
    changes: GitSettingChange[];
}

/** A photo as a commit holds it. `edit` is ready for Image Comparison's
 *  compare.reference: the params with every setting filled in, and the
 *  extension values as stored. */
export interface GitPhotoAt {
    photoId: string;
    rating: number;
    flag: FlagStatus;
    colorLabel: ColorLabel;
    keywords: string[];
    rotation: number;
    stack: {
        id: string;
        cover: boolean;
    } | null;
    copyOf: string | null;
    copyName: string | null;
    edit: {
        params: DevelopParams;
        paramBag: Record<string, unknown>;
    } | null;
}

export interface GitWorkspace {
    /** The layout id showing when the commit was made. */
    active: string;
    /** That saved layout as Safelight stored it, its extension lock included
     *  but never marked accepted; null for Custom or a built-in layout. */
    layout: Record<string, unknown> | null;
}

export interface GitWriteResult {
    /** The commit made first to keep changes not yet committed, if any. */
    savedFirst: string | null;
    /** Photos written back. */
    restored: string[];
    /** In the commit but not in the catalogue: left as they are. */
    notInCatalogue: string[];
    /** In the catalogue but not in the commit: left as they are. */
    notInCommit: string[];
    /** Extension data files left as they are: too large to keep in the history,
     *  or changed since the last commit and not in the one written back. */
    leftOut: string[];
}

export interface GitConflict {
    /** Empty for a whole file (an extension data file or section). */
    photoId: string;
    /** A photo's setting, or "file:<history path>" for a whole file, whose
     *  values are left out. */
    setting: string;
    base: unknown;
    ours: unknown;
    theirs: unknown;
    /** The side whose part changed last; ours on a tie or with no times. */
    picked: "ours" | "theirs";
    oursChangedAt: number | null;
    theirsChangedAt: number | null;
}

export interface GitMergeResult extends GitWriteResult {
    kind: "up-to-date" | "fast-forward" | "merged";
    commit: string | null;
    conflicts: GitConflict[];
}

export interface GitConflictPick {
    photoId: string;
    setting: string;
    take: "ours" | "theirs" | "base";
}

export interface GitProgress {
    phase: string;
    loaded: number;
    total: number | null;
}

export interface GitRemoteOptions {
    signal?: AbortSignal;
    onProgress?(progress: GitProgress): void;
}

/** A write-back of the history's state into the catalogue:
 *  - "switch": a branch switch; `ref` is the branch.
 *  - "checkout": api.git.checkout; `ref` is the commit's id, and `photoIds`
 *    are given when the checkout names photos.
 *  - "fast-forward", "merge": api.git.merge or pull; `ref` as given.
 *  - "restore": api.git.resolve; `photoIds` are the photos it writes. */
export interface GitWriteBackEvent {
    kind: "switch" | "checkout" | "merge" | "fast-forward" | "restore";
    ref?: string;
    photoIds?: string[];
}

export interface GitPack {
    bytes: Uint8Array;
    /** The commit the pack ends at. */
    head: string;
    ref: string;
}

/** Why an api.git call failed:
 *  - "unavailable": the browser build, or the `slu` engine.
 *  - "no-project", "not-initialized": no project open, or it has no history.
 *  - "not-open": the history isn't open in this window.
 *  - "read-only-folder", "read-only-open", "main-window-only": it can be read
 *    here but not written.
 *  - "author-needed": Preferences has no name for commits yet.
 *  - "not-found", "name-taken", "bad-name", "bad-path": a ref, a name or a path.
 *  - "moved": the history moved on while the call ran; try again.
 *  - "too-new", "too-large", "damaged": what was read can't be used.
 *  - "auth-required", "remote-refused", "remote-rejected", "remote-unsupported",
 *    "network", "cancelled": a remote.
 *  - "not-yet": not in this build. */
export type GitErrorCode = "unavailable" | "no-project" | "not-initialized" | "not-open" | "read-only-folder" | "read-only-open" | "main-window-only" | "author-needed" | "not-found" | "name-taken" | "bad-name" | "bad-path" | "moved" | "too-new" | "too-large" | "damaged" | "auth-required" | "remote-refused" | "remote-rejected" | "remote-unsupported" | "network" | "cancelled" | "not-yet";

/** Why a name can't start a branch: the code branches.create would reject
 *  with, and core's reason in words ("A name can't hold spaces...", "There is a
 *  branch called Warm already."). */
export interface GitNameProblem {
    code: "bad-name" | "name-taken";
    message: string;
}

/** What every api.git call rejects with: an Error whose `code` says why, and
 *  `detail` names what it failed on (a remote's address, a ref). */
export type GitErrorLike = Error & {
    code: GitErrorCode;
    detail: string | null;
};

export interface GitAPI {
    /** The whole status, `branch` included. It compares the catalogue with
     *  HEAD, which takes a while the first time on a big catalogue: for HEAD
     *  alone, use head(). */
    status(): Promise<GitStatus>;
    /** Whether the project has a history, and the branch and commit HEAD is
     *  on, without comparing the catalogue: one quick call, fit for start-up
     *  (Studio Collab checks the branch before starting its sync). `branch` is
     *  null while HEAD is detached. Needs Safelight 3.2.10. */
    head(): Promise<{
        initialized: boolean;
        branch: string | null;
        head: string | null;
    }>;
    /** React hook: the status, worked out again a second or so after the
     *  catalogue or the history changes, while a component uses it. */
    useStatus(): GitStatus;
    /** Start the project's history with a commit of everything. Rejects with
     *  `author-needed` until Preferences has a name. */
    init(): Promise<GitCommitInfo>;
    /** Commit the catalogue as it is now; null when nothing changed. */
    commit(message?: string): Promise<GitCommitInfo | null>;
    log(options?: {
        ref?: GitRef;
        photoId?: string;
        limit?: number;
    }): Promise<GitCommitInfo[]>;
    /** Per photo and setting, from `from` to `to` (left out: the catalogue now). */
    diff(options: {
        from: GitRef;
        to?: GitRef;
        photoIds?: string[];
    }): Promise<GitPhotoDiff[]>;
    /** Ids of the photos that differ between `ref` and the catalogue now. */
    changedSince(ref: GitRef): Promise<string[]>;
    readPhoto(ref: GitRef, photoId: string): Promise<GitPhotoAt | null>;
    readWorkspace(ref: GitRef): Promise<GitWorkspace | null>;
    /** Write `ref`'s state back as ordinary edits, for every photo or
     *  `photoIds`, committing changes not yet committed first. HEAD stays. A
     *  whole checkout also asks the workspace lock for the extension versions
     *  that commit's workspace recorded. */
    checkout(options: {
        ref: GitRef;
        photoIds?: string[];
    }): Promise<GitWriteResult>;
    branches: {
        list(): Promise<{
            name: string;
            head: string;
            current: boolean;
        }[]>;
        create(name: string, from?: GitRef): Promise<void>;
        /** Why create would refuse `name`, or null when it would take it: git's
         *  and the file system's rules, and a branch already named so, case
         *  aside. Asks before anything is made, so an extension can refuse a name
         *  before it commits or switches. Needs Safelight 3.2.10. */
        nameProblem(name: string): Promise<GitNameProblem | null>;
        /** Commit first if needed, move HEAD, write the branch's state back. */
        switch(name: string): Promise<GitWriteResult>;
        rename(from: string, to: string): Promise<void>;
        remove(name: string): Promise<void>;
    };
    /** Merge `ref` into the current branch, setting by setting. */
    merge(ref: GitRef, options?: {
        message?: string;
    }): Promise<GitMergeResult>;
    /** Take other sides of the last merge's conflicts, and commit them. */
    resolve(picks: GitConflictPick[], options?: {
        message?: string;
    }): Promise<GitWriteResult>;
    tags: {
        list(): Promise<{
            name: string;
            target: string;
            message: string | null;
        }[]>;
        create(name: string, options?: {
            ref?: GitRef;
            message?: string;
        }): Promise<void>;
        remove(name: string): Promise<void>;
    };
    /** https remotes. Safelight asks the person, naming your extension and the
     *  host, before your extension first uses each remote of each project, and
     *  asks for a user name and password or token itself when the host wants
     *  one: your extension never sees them. */
    remotes: {
        list(): Promise<{
            name: string;
            url: string;
            usable: boolean;
        }[]>;
        add(name: string, url: string): Promise<void>;
        remove(name: string): Promise<void>;
        fetch(name: string, options?: GitRemoteOptions): Promise<void>;
        push(name: string, options?: GitRemoteOptions & {
            branch?: string;
        }): Promise<void>;
        /** Fetch, then merge the current branch's counterpart there. */
        pull(name: string, options?: GitRemoteOptions): Promise<GitMergeResult>;
    };
    /** Carry commits without a remote, as Studio Collab does. */
    objects: {
        /** `ref`'s commits and all they need, without what `have` reaches. */
        pack(options: {
            ref: GitRef;
            have?: string[];
        }): Promise<GitPack>;
        /** Take a pack in, check it holds only a Safelight history, and point
         *  refs/remotes/<as> ("<who>/<branch>") at its head. */
        unpack(pack: GitPack, options: {
            as: string;
        }): Promise<{
            ref: string;
            head: string;
        }>;
    };
    /** Called after any change to the history from any window. */
    onChange(cb: () => void): () => void;
    /** Called before a branch switch, checkout, merge, fast-forward or restore
     *  writes the history's state into the catalogue, in this window, before
     *  anything is written. Each listener is awaited, up to 5 seconds; one that
     *  throws or takes longer never stops the write-back. Pause anything that
     *  would send the catalogue's changes elsewhere here (Studio Collab's sync).
     *  Returns the call that removes it. Needs Safelight 3.2.10. */
    onWillWriteBack(cb: (e: GitWriteBackEvent) => void | Promise<void>): () => void;
    /** Called once that write-back has ended, `ok` false when it failed partway
     *  (the catalogue may then hold part of it). After a switch or fast-forward
     *  HEAD has moved by now. Needs Safelight 3.2.10. */
    onDidWriteBack(cb: (e: GitWriteBackEvent & {
        ok: boolean;
    }) => void | Promise<void>): () => void;
}

// src/extensions/api/image-models.ts

/** Where a model may run: on the graphics card ("webgpu") or the processor
 *  ("wasm"). */
export type ImageModelBackend = "webgpu" | "wasm";

/** A segmentation model: an ONNX file with one image input (1 × 3 × size ×
 *  size, RGB planes) whose first output plane says, per pixel, how much
 *  belongs to what it finds. The file is your extension's cached file
 *  (`api.network.cachedFile` with the same url, sha256 and name), downloaded
 *  when the person asks. */
export interface ImageModelSpec extends CachedFileSpec {
    /** The square the model reads, in pixels, 64 to 2048: the whole photo is
     *  stretched to it. */
    inputSize: number;
    /** Per channel (red, green, blue), on values 0 to 1: each is read as
     *  (value - mean) / std. ImageNet's are [0.485, 0.456, 0.406] and
     *  [0.229, 0.224, 0.225]. */
    mean: readonly [number, number, number];
    std: readonly [number, number, number];
    /** How the output becomes 0 to 1: "sigmoid" for logits, "linear" for an
     *  answer already 0 to 1 (clipped), "stretch" for one stretched so its least
     *  is 0 and its most 1. */
    activation: "sigmoid" | "linear" | "stretch";
    /** Where it may run, tried in order; ["webgpu", "wasm"] when left out. The
     *  processor's memory for a model is 4 GB: a model that needs more names
     *  "webgpu" alone. */
    backends?: readonly ImageModelBackend[];
}

/** What a model found in a photo: one byte a pixel over the whole uncropped
 *  source, row 0 at source v 0, at most 2048 px on its long edge, as a mask
 *  component's coverage is. */
export interface ImageModelMask {
    width: number;
    height: number;
    data: Uint8Array;
    /** False while it was found in the camera preview, before the RAW decoded:
     *  it isn't kept, and once the photo's own source arrives Safelight asks your
     *  mask component kinds for coverage again. */
    final: boolean;
}

/** How a mask is drawn: `invert` first (the complement, as a background is
 *  the subject's), then `edge` from -100 (shrink) to 100 (grow) moves its
 *  outline by up to 1.5 % of the long edge, then `feather` from 0 to 100
 *  softens it by up to 1 %: the Edge and Feather every model-backed mask
 *  component offers. */
export interface MaskShape {
    edge?: number;
    feather?: number;
    invert?: boolean;
}

/** A mask component kind drawn from what a model finds (`registerMaskKind`). */
export interface ModelMaskKind {
    /** The kind's name among yours: lower-case letters, digits and dashes. */
    name: string;
    /** As Masking lists it; the panel's undo steps start with it too
     *  ("Select Subject Edge"). */
    label: string;
    /** A short glyph for Masking's menus. */
    icon?: string;
    /** The model (see ImageModelSpec): its file is your cached file, so
     *  declare its origin in `permissions.network`. */
    model: ImageModelSpec;
    /** What the model finds, one or two lower-case words the panel names it by:
     *  "subject" reads "Finding the subject", "No clear subject found in this
     *  photo." and "Downloading the subject model". */
    finds: string;
    /** Cover everything but what the model finds, as a background is the
     *  subject's complement. */
    invert?: boolean;
}

/** Models that find things in photos, run on the person's computer.
 *  Needs Safelight 3.2.10. */
export interface ImageModelsAPI {
    /** Register a mask component kind drawn from what `kind.model` finds, in
     *  one call: Masking lists it and makes it at once from its menus (there is
     *  nothing to place), with Edge (-100 to 100, from 0) and Feather (0 to 100,
     *  from 10) in its panel, each an undo step. The first time, the panel
     *  offers the model's download (its tooltip gives the size, names every
     *  installed kind that shares the file, and says where it runs); it then
     *  says while the model looks at the open photo, when it found nothing
     *  clear, and why it couldn't run, until dismissed. The mask is
     *  `photoMask`'s, kept with the photo, so every kind naming the same file
     *  shares one run per photo; it is drawn with `shapeMask`. Your kinds that
     *  name one model share one panel state and download. Returns the way to
     *  take the kind back; it goes when your extension stops too. Throws a
     *  TypeError for a model or `finds` that is wrong; a name or label Masking
     *  can't use is refused with a console warning, as by
     *  `api.develop.registerMaskComponentKind`. */
    registerMaskKind(kind: ModelMaskKind): () => void;
    /** What `model` finds in photo `photoId`. It is found once per model and
     *  photo source (a virtual copy shares its original's; a replaced file or a
     *  rotation is another source) and shared by every extension that names
     *  the same file, then kept with the photo, so reopening, exporting or
     *  another computer without the model never runs it again. The photo is
     *  read as mask components compare it: the open photo's live frame, any
     *  other photo rendered at its current edit. Null when nothing is kept and
     *  your copy of the model isn't downloaded (offer the download then), or
     *  for a photo the catalogue doesn't hold. Rejects with a reason worded for
     *  the person when the model can't run here, and with an "AbortError" when
     *  `signal` aborts; the model's run goes on for whoever asks next. Each call
     *  hands over a copy. When any extension's download of the file finishes,
     *  Safelight asks your mask component kinds for coverage again. */
    photoMask(photoId: string, model: ImageModelSpec, options?: {
        signal?: AbortSignal;
    }): Promise<ImageModelMask | null>;
    /** `mask` drawn with `shape` (see MaskShape), in a worker of its own, so a
     *  slider's release never waits behind a model. A new array; rejects with an
     *  "AbortError" when `signal` aborts. */
    shapeMask(mask: {
        width: number;
        height: number;
        data: Uint8Array;
    }, shape: MaskShape, options?: {
        signal?: AbortSignal;
    }): Promise<Uint8Array>;
}

// src/catalog/pixel-layers.ts

/** A layer's pixels: a file named by its content, and the picture's size. */
export interface LayerPixels {
    id: string;
    width: number;
    height: number;
}

/** One pixel layer of a photo. The list runs bottom to top. Needs Safelight
 *  3.4.0. */
export interface PixelLayer {
    id: string;
    name: string;
    /** The extension that made its picture. */
    by: string;
    visible: boolean;
    /** 0 to 1. */
    opacity: number;
    /** A blend mode's number: its index in api.develop.blendModes. */
    blend: number;
    pixels: LayerPixels;
    /** Where the picture lies: the matrix, in rows, that takes a place in the whole
     *  photo (0 to 1 each way, before its crop) to one in the picture. Left out for
     *  a picture of the whole photo. */
    place?: number[];
    /** The photo's rotation in degrees when the picture was made: a photo turned
     *  since takes the layer round with it. */
    turn: number;
    /** The id of the photo's mask that limits the layer, if one does. */
    mask?: string;
    /** The edit the picture was made from (layerInputKey). */
    madeFrom?: string;
    /** What its maker needs to make it again: plain JSON, its own. */
    recipe?: unknown;
}

// src/extensions/api/layers.ts

/** What a layer's pixels may be given as. They are read as sRGB and kept as
 *  8-bit PNG files, made smaller when there are more than 16.7 million of them or
 *  an edge is longer than 8192. */
export type LayerPicture = ImageData | ImageBitmap | Blob;

/** A photo as it reaches its layers: what to make a layer from. */
export interface LayerInput {
    photoId: string;
    /** The whole photo, before its crop, straighten, Transform and lens correction,
     *  as 8-bit sRGB with every pixel opaque, rows from the top. */
    image: ImageData;
    /** Names the edit it was made from: what the layer's `madeFrom` holds. */
    key: string;
    /** The photo's rotation in degrees as it was read. */
    turn: number;
}

/** What a layer may be given when it is made and changed to afterwards. */
export interface LayerSettings {
    /** Your extension's name when left out. */
    name?: string;
    visible?: boolean;
    /** 0 to 1. */
    opacity?: number;
    /** A blend mode's number: its index in api.develop.blendModes. */
    blend?: number;
    /** The id of one of the photo's masks, whose coverage then limits the layer, or
     *  null for none. The layer isn't drawn while that mask is hidden or deleted. */
    mask?: string | null;
    /** What you need to make the layer again: plain JSON, yours alone. */
    recipe?: unknown;
}

/** Which photo a call is for: the one open in Develop when left out. */
export interface LayerPhoto {
    photoId?: string;
}

export interface LayerSource extends LayerPhoto {
    /** The input the picture was made from, whatever size the picture came out: it
     *  covers the whole photo. Left out, the picture is of the photo as its crop,
     *  straighten and Transform show it now, and stays over that part when they
     *  change; with a lens correction it may sit slightly off. */
    from?: LayerInput;
}

export interface LayerAddition extends LayerSettings, LayerSource {
    /** Other values of yours to set in the step that adds the layer, of those the
     *  photo holds then: switch off a panel the layer stands in for here, so its
     *  work is never done twice and one undo brings it back. */
    also?(paramBag: Readonly<Record<string, unknown>>): Record<string, unknown>;
}

/** How your extension makes a layer again, for a person who asks for one that
 *  was made before the photo's latest edits (api.layers.remake). */
export interface LayerMaker {
    /** Why this layer of yours can't be made again now, in the person's language
     *  (a recipe you can't read, a program that is gone), or null when it can.
     *  Left out, every layer of yours can. Register the maker again when the
     *  answer changes. */
    blocked?(layer: PixelLayer): string | null;
    /** The layer's picture again, by its `recipe`, from the whole photo as it is
     *  now, at the size the layer has. Core lays it over the photo and keeps the
     *  layer's settings. Reject to leave the layer as it is, and stop when `signal`
     *  aborts. */
    make(input: LayerInput, layer: PixelLayer, signal: AbortSignal): Promise<LayerPicture>;
}

/** A layer of the open photo made before what is under it was last changed. */
export interface OutdatedLayer {
    id: string;
    /** Its maker is making it again. */
    updating: boolean;
    /** Why it can't be made again, for a tooltip, or null when it can. */
    blocked: string | null;
}

/** Every change is one history step in your extension's name, on a photo that
 *  isn't open in Develop too, and virtual copies share the pixels. Layers stay
 *  with their photo: Copy Settings, Paste and presets leave them out. Needs
 *  Safelight 3.4.0; on older builds api.layers is undefined. */
export interface LayersAPI {
    /** The most layers a photo may have. */
    readonly max: number;
    /** A photo's layers, bottom to top. */
    list(photoId?: string): Promise<readonly PixelLayer[]>;
    /** React hook: the open photo's layers as Develop draws them, bottom to top. */
    useLayers(): readonly PixelLayer[];
    /** React hook: the ids of the open photo's layers whose pixels aren't on this
     *  computer. An edit that came in a sidecar names its layers without them. */
    useMissing(): readonly string[];
    /** The photo as it reaches its layers, whole, at most `maxEdge` px on its long
     *  edge, 8192 px and 16.7 million pixels. Without `maxEdge` it is as large as Develop
     *  holds the open photo, at most 4096 px: the first of a session takes a few
     *  seconds, the next ones come at once. A larger one, or one of another photo,
     *  is decoded first, which takes seconds for a RAW. Null
     *  when it can't be drawn; rejects while no extension that draws layers is on
     *  (drawnBy). */
    input(options?: LayerPhoto & {
        maxEdge?: number;
    }): Promise<LayerInput | null>;
    /** Lay `picture` over the photo as its top layer. Resolves with the layer's id,
     *  and rejects when the photo has `max` already or the pixels can't be stored. */
    add(picture: LayerPicture, options?: LayerAddition): Promise<string>;
    /** Give a layer, whoever made it, other pixels. Its name, blend mode, opacity,
     *  mask and place in the order stay. It is your extension's from then on
     *  (`by`): without a `recipe`, one of another extension's goes. */
    replace(id: string, picture: LayerPicture, options?: LayerSource & {
        recipe?: unknown;
    }): Promise<void>;
    /** Say how your extension makes a layer of its own again. One maker per
     *  extension: registering another takes its place. */
    registerMaker(maker: LayerMaker): void;
    /** React hook: the open photo's layers made before what is under them was last
     *  changed: a setting, a mask's adjustment or an effect ahead of the layers, not
     *  the crop or what is laid over them. */
    useOutdated(): readonly OutdatedLayer[];
    /** Have a layer, whoever's it is, made again by its maker from the photo as it is
     *  now, as one step in the maker's name that keeps its settings. Rejects when it
     *  can't be made (OutdatedLayer.blocked) or `signal` aborts. */
    remake(id: string, options?: LayerPhoto & {
        signal?: AbortSignal;
    }): Promise<void>;
    /** Change a layer's settings. With `live` the change is drawn without a history
     *  step, as a slider does while it is dragged: call once more without it at the
     *  end. `live` does nothing for a photo that isn't open. */
    update(id: string, settings: LayerSettings, options?: LayerPhoto & {
        live?: boolean;
    }): Promise<void>;
    /** Move a layer to place `index`: 0 is the bottom. */
    move(id: string, index: number, options?: LayerPhoto): Promise<void>;
    /** Take a layer off the photo. Nothing is developed again, and undo brings it
     *  back with its pixels. */
    remove(id: string, options?: LayerPhoto): Promise<void>;
    /** A layer's own picture, without its opacity and blend mode, or null when its
     *  pixels aren't on this computer. Close it when done. */
    picture(id: string, options?: LayerPhoto): Promise<ImageBitmap | null>;
    /** The extension that draws the photos' layers, the first to start of those that
     *  can, or null when none is on: layers are kept then, but don't show in the view
     *  or in exports. */
    drawnBy(): {
        id: string;
        name: string;
    } | null;
}

// src/extensions/api/welcome.ts

/** A card on the welcome screen, in the background layer's layout pixels. */
export interface WelcomeCard {
    /** The same for as long as the project is listed. */
    id: string;
    /** "empty" is the plate behind "No recent projects". */
    kind: "project" | "empty";
    x: number;
    y: number;
    width: number;
    height: number;
    /** Of its corners. */
    radius: number;
    /** The project's cover, or null. Good for as long as the card is listed. */
    coverUrl: string | null;
}

export interface WelcomePointer {
    /** "tap" is a click that landed on no card and no control. */
    type: "move" | "down" | "up" | "leave" | "tap";
    x: number;
    y: number;
    /** The card under the pointer, or null. */
    cardId: string | null;
    /** Whether the main button is held. */
    pressed: boolean;
    /** Takes the press under way: the click that ends it opens no card and is no tap. */
    claim(): void;
}

/** One object for as long as the welcome screen shows. Read its fields when you draw. */
export interface WelcomeStage {
    readonly width: number;
    readonly height: number;
    /** How far down the header reaches; 0 on a screen without one. */
    readonly headerHeight: number;
    /** Device pixels to a layout pixel: the display's scale times the Interface scale. */
    readonly pixelRatio: number;
    /** The cards at least partly in view, in the order they are listed. Any size and
     *  place: don't count on rows. Empty until the list is read. */
    readonly cards: readonly WelcomeCard[];
    /** After the list, the scroll position, the size or a scale changed. Returns the unsubscribe. */
    onChange(listener: () => void): () => void;
    onPointer(listener: (event: WelcomePointer) => void): () => void;
}

// src/catalog/develop-params.ts

export interface CurvePoint {
    x: number;
    y: number;
}

declare const TONE_CURVE_CHANNELS: readonly ["rgb", "red", "green", "blue"];

export type ToneCurveChannel = (typeof TONE_CURVE_CHANNELS)[number];

export interface ToneCurves {
    rgb: CurvePoint[];
    red: CurvePoint[];
    green: CurvePoint[];
    blue: CurvePoint[];
}

export interface CropRect {
    x: number;
    y: number;
    width: number;
    height: number;
}

declare const HSL_CHANNELS: readonly ["red", "orange", "yellow", "green", "aqua", "blue", "purple", "magenta"];

export type HSLChannel = (typeof HSL_CHANNELS)[number];

export type HSLValues = Record<HSLChannel, number>;

export interface HSLAdjustments {
    hue: HSLValues;
    saturation: HSLValues;
    luminance: HSLValues;
}

export interface TransformParams {
    perspectiveV: number;
    perspectiveH: number;
    aspect: number;
    scale: number;
    offsetX: number;
    offsetY: number;
    flipH: boolean;
    flipV: boolean;
}

export type UprightMode = "off" | "auto" | "level" | "vertical" | "full" | "guided";

export interface GuidedLine {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
}

export interface ColorGradingRange {
    hue: number;
    sat: number;
    luma: number;
}

export interface ColorGradingParams {
    shadows: ColorGradingRange;
    midtones: ColorGradingRange;
    highlights: ColorGradingRange;
    global: ColorGradingRange;
    shadowRange: number;
    highlightRange: number;
}

export interface VignetteParams {
    amount: number;
    midpoint: number;
    roundness: number;
    feather: number;
    highlights: number;
}

export interface GrainParams {
    amount: number;
    size: number;
    roughness: number;
    color: number;
}

export interface MaskAdjustments {
    exposure: number;
    contrast: number;
    highlights: number;
    shadows: number;
    whites: number;
    blacks: number;
    saturation: number;
    vibrance: number;
    temperature: number;
    tint: number;
    texture: number;
    clarity: number;
    dehaze: number;
    sharpness: number;
}

export type MaskType = "linear" | "radial" | "brush" | "path";

export interface BrushDab {
    x: number;
    y: number;
    radius: number;
    erase: boolean;
    feather: number;
    opacity?: number;
    flow?: number;
    strokeStart?: boolean;
    tip?: string;
    angle?: number;
    edge?: string;
}

export interface LinearMaskGeo {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
}

export interface RadialMaskGeo {
    cx: number;
    cy: number;
    rx: number;
    ry: number;
    feather: number;
    angle: number;
}

export interface BrushMaskGeo {
    dabs: BrushDab[];
    feather: number;
}

/** An outline drawn point by point, in source-UV. It covers what it encloses
 *  once closed; feather (0..1) softens its edge on both sides. Needs
 *  Safelight 3.2.12. */
export interface PathMaskGeo {
    points: {
        x: number;
        y: number;
    }[];
    feather: number;
    closed: boolean;
}

export interface LumRangeGeo {
    lo: number;
    hi: number;
    loFeather: number;
    hiFeather: number;
}

export interface ColorRangeGeo {
    r: number;
    g: number;
    b: number;
    hueRange: number;
    satRange: number;
    smoothness: number;
}

export type MaskComponentKind = MaskType | "lumRange" | "colorRange" | "extension";

export type MaskComponentMode = "add" | "subtract" | "intersect";

/** What an extension's own component kind keeps: its qualified type
 *  ("{extensionId}.{name}") and the plain-JSON values it chose. */
export interface MaskComponentExtension {
    type: string;
    values: Record<string, unknown>;
}

export interface MaskComponent {
    id: string;
    kind: MaskComponentKind;
    mode: MaskComponentMode;
    invert: boolean;
    linear?: LinearMaskGeo;
    radial?: RadialMaskGeo;
    brush?: BrushMaskGeo;
    path?: PathMaskGeo;
    lumRange?: LumRangeGeo;
    colorRange?: ColorRangeGeo;
    extension?: MaskComponentExtension;
}

export interface Mask {
    id: string;
    name: string;
    visible: boolean;
    invert: boolean;
    opacity: number;
    adj: MaskAdjustments;
    panels: string[];
    hsl?: HSLAdjustments;
    toneCurve?: ToneCurves;
    /** Mask-scoped extension params, keyed by qualified key ("{stageId}.{key}")
     *  like DevelopParams.paramBag. Extension sub-panels store their values here,
     *  and a maskable stage with any key here runs once more inside this mask
     *  with these values (version 2 and later; mask-stage-instances.ts).
     *  Unknown keys are preserved, mirroring the global bag. */
    bag?: Record<string, unknown>;
    components: MaskComponent[];
}

export interface RetouchSpot {
    id: string;
    shape: "circle" | "brush";
    mode: "heal" | "clone";
    visible: boolean;
    dstX: number;
    dstY: number;
    srcX: number;
    srcY: number;
    radius: number;
    feather: number;
    opacity: number;
    angle?: number;
    scale?: number;
    recolorR?: number;
    recolorG?: number;
    recolorB?: number;
    dabs?: BrushDab[];
    /** Spot-scoped extension data, keyed by qualified key ("{stageId}.{key}")
     *  like Mask.bag: what an extension draws the spot with beyond these fields
     *  (Heal's fill from several sources). Kept as saved, so it travels with
     *  the spot through presets, Copy Settings and sync. Needs Safelight
     *  3.2.10; older builds drop it when the edit is loaded or pasted. */
    bag?: Record<string, unknown>;
}

export interface DevelopParams {
    exposure: number;
    contrast: number;
    highlights: number;
    shadows: number;
    highlightDetail: number;
    shadowDetail: number;
    whites: number;
    blacks: number;
    texture: number;
    clarity: number;
    dehaze: number;
    sharpening: number;
    sharpenRadius: number;
    sharpenDetail: number;
    sharpenMasking: number;
    luminanceNR: number;
    luminanceNRDetail: number;
    luminanceNRContrast: number;
    luminanceNRShadows: number;
    luminanceNRHighlights: number;
    colorNR: number;
    colorNRDetail: number;
    colorNRSmoothness: number;
    vibrance: number;
    saturation: number;
    temperature: number;
    tint: number;
    straighten: number;
    crop: CropRect;
    transform: TransformParams;
    uprightMode: UprightMode;
    guidedLines: GuidedLine[];
    toneCurve: ToneCurves;
    hsl: HSLAdjustments;
    colorGrading: ColorGradingParams;
    vignette: VignetteParams;
    grain: GrainParams;
    masks: Mask[];
    retouch: RetouchSpot[];
    /** Display transform (tone mapper) picked for this photo, by pipeline id,
     *  or null to follow the Preferences default. Resolved by
     *  resolvePipelineFor in extensions/pipelines.ts. */
    displayTransform: string | null;
    /** The rendering generation this edit was made with. Edits saved before
     *  process versions existed carry none and read as LEGACY_PROCESS_VERSION,
     *  so they render exactly as they always have; new edits get
     *  CURRENT_PROCESS_VERSION. Presets and pasted settings never change it. */
    processVersion: number;
}

// src/extensions/api/develop.ts

/** Where a panel's extension params live: the photo's bag, or one mask's.
 *  Reads see the store as it is now, not as the render was handed it, so a
 *  drag's handler can start each step from the last one's write. */
export interface ParamScope {
    /** The mask being edited, or null for the photo's own values. */
    maskId: string | null;
    /** A param by qualified key ("{stageId}.{key}"). Reads fall back to the
     *  param's registered default when the scope stores nothing. */
    getParam(key: string): unknown;
    /** The values the scope stores, by qualified key, without defaults: the
     *  photo's paramBag or the mask's bag. */
    getParams(): Readonly<Record<string, unknown>>;
    /** Writes several params in one update; an undefined value clears its key. */
    setParams(patch: Record<string, unknown>): void;
    /** End the gesture: one undo step with this label. `options.detail` says
     *  what it did when it set several values at once or an array (3.2.10). */
    commit(label: string, options?: CommitOptions): void;
}

export interface MaskParamScope extends ParamScope {
    maskId: string;
    /** Core local adjustments — relative strengths, all -100..100, 0 = none. */
    adj: MaskAdjustments;
    setAdj(patch: Partial<MaskAdjustments>): void;
    /** Structured blocks; present only while their sub-panel is added. */
    hsl: HSLAdjustments | undefined;
    setHsl(value: HSLAdjustments): void;
    toneCurve: ToneCurves | undefined;
    setToneCurve(value: ToneCurves): void;
    setParam(key: string, value: unknown): void;
}

/** The box the displayed image occupies, in the canvas's pixels. */
export interface OverlayRect2 {
    x: number;
    y: number;
    w: number;
    h: number;
}

/** An extension's on-image tool that takes the canvas over while it is held. */
export interface CanvasTool {
    /** Drawn over the image, inside the view: `rect` is the box the frame
     *  shows. Reads the canvas mapping with api.develop.useDevelopOverlay. */
    overlay: ComponentType<{
        rect: OverlayRect2;
    }>;
    /** Whether zoom and pan still reach the canvas under the overlay. */
    zoomable?: boolean;
    /** The params the live view draws while the tool is held, from the edit's
     *  (crop mode draws the whole image past the crop). View-only: the edit is
     *  untouched. */
    viewParams?(params: DevelopParams): DevelopParams;
    /** Escape was pressed: core lets the tool go after this. */
    onEscape?(): void;
    /** A shortcut's action (keybinding id, e.g. "brush.larger") pressed while
     *  the tool is held: whether the tool took it. Core acts on one it didn't. */
    onAction?(action: string): boolean;
    /** Whether the tool would take `action` now, without acting: a key another
     *  handler also binds (Delete) is left to the tool when it would. */
    wants?(action: string): boolean;
}

/** "pre-output": the signed colour every stage has finished with, as the
 *  output stage receives it. "output": what the output stage makes of it in
 *  sRGB, in [0, 1]. "scene": the scene-linear colour the display transform
 *  receives, signed, before any display tool. "decode": the linear colour
 *  the decode and noise-reduction stages leave, ahead of the built-in noise
 *  reduction, white balance and every later tool (Safelight 3.2.6). "mask":
 *  the scene-linear colour the mask components compare (after white balance
 *  and the tone tools, before any mask applies), over the whole uncropped
 *  source in source UV, without the crop or the geometry stages: row 0 is
 *  source v 0, the orientation of a brush dab's y. Needs Safelight 3.2.8.
 *  "stage-input": the colour the stage `stage` names receives, right ahead of
 *  its own block and its mask copies, in the view's frame as at "scene":
 *  `lin` for a stage from decode through tone-map, `c` for a display stage.
 *  A dormant stage's input is taken where it would run. Needs Safelight
 *  3.2.9; check api.develop.capturePoints, since 3.2.8 draws a point it
 *  doesn't know as "output" and labels the frame with the point asked for. */
export type CapturePoint = "pre-output" | "output" | "scene" | "decode" | "mask" | "stage-input";

export interface FloatCaptureOptions {
    /** Default linear Rec.709. */
    space?: StageSpace;
    /** Default "pre-output". */
    point?: CapturePoint;
    /** For "stage-input": the id of the stage whose input is read, as it was
     *  registered. The frame is null for an id that isn't registered, a
     *  geometry stage, a view-only stage, a stage of another display transform
     *  and a stage the GPU refused. Needs Safelight 3.2.9. */
    stage?: string;
    /** Merged over the photo's extension-stage params for this capture only. */
    paramBag?: Record<string, unknown>;
    /** For renderPhotoFloatFrame: the frame's long edge in pixels, up to 2048
     *  (default 640). Needs Safelight 3.2.8 at "mask" and 3.3.1 at every other
     *  point, where older builds read the frame small. */
    maxEdge?: number;
}

/** What a live capture (captureFloatFrame) takes: the options of any float
 *  frame, and the size it is read at. */
export type LiveFloatCaptureOptions = FloatCaptureOptions & {
    /** The frame's long edge in pixels. */
    maxEdge?: number;
};

/** A frame as floats: RGBA, top-down, in `space`. Alpha is 1. */
export interface FloatFrame {
    data: Float32Array;
    width: number;
    height: number;
    space: StageSpace;
    point: CapturePoint;
    /** For a "stage-input" frame: the stage whose input it is. Needs Safelight
     *  3.2.9. */
    stage?: string;
    /** For a "mask" frame: what the colour the mask components compare is made
     *  from, as api.develop.maskInputKey keys it: compare it with the key a
     *  saved result was made from. Needs Safelight 3.2.8. */
    inputKey?: string;
    /** False while the frame was drawn from a stand-in for the photo (the camera
     *  preview before a RAW decodes, or while its original is out of reach), true
     *  from the photo's own decode. On a "mask" frame since Safelight 3.2.8, and
     *  on every renderPhotoFloatFrame frame since 3.3.1. */
    finalSource?: boolean;
}

/** The developed frame of the whole image, untransformed and uncropped, as
 *  RGBA8 rows from the top. */
export interface DevelopedPixels {
    data: Uint8Array;
    width: number;
    height: number;
}

/** A panel that can be added to a mask (PanelContribution.mask). */
export interface MaskPanelEntry {
    /** The panel's id: what a mask's `panels` list holds. */
    id: string;
    title: string;
    /** The values the sub-panel owns on a mask (MaskPanelContribution.owns). */
    owns: readonly string[];
    component: ComponentType;
    /** Whether it owns an extension's params, which run in the mask only at
     *  the current processing. */
    extensionParams: boolean;
}

/** A panel's own switch (PanelContribution.switch) as the kit Section takes
 *  it (api.develop.usePanelSwitch). */
export interface PanelSwitchProps {
    /** Whether the param says the effect is on. */
    enabled: boolean;
    /** Writes the param, with the switch's `patch`, as one undo step named
     *  "<title> on" or "<title> off". */
    onEnabledChange: (on: boolean) => void;
    /** The panel's reason the effect can't apply here; the switch is held off. */
    switchDisabled?: string;
    /** What the panel shows in place of its body while the switch is off
     *  (PanelSwitchContribution.offBody). */
    offBody?: ComponentType;
    /** Nothing of the panel's is set: its switch and every value it holds are
     *  at their defaults. components.PanelSwitchButton then draws a switch
     *  that's off as an untouched panel's, dimmed, rather than crossed out. Pass
     *  it with `switchDisabled` for a switch with nothing to switch. Needs
     *  Safelight 3.2.12. */
    atDefaults?: boolean;
}

/** Core's auto adjustments (api.develop.autoAdjust). */
export interface AutoAdjust {
    whiteBalance: () => Promise<void>;
    whiteBalanceAt: (point: CanvasPoint) => Promise<void>;
    tone: () => Promise<void>;
    /** Auto Tone (`tone`), Auto White Balance (`whiteBalance`) or both for any
     *  catalogue photo, open or not, without committing anything: core's own
     *  steps, each measured on a renderPhotoFrame frame of the values the last
     *  step set, until they settle. Resolves to the values reached for the
     *  adjustments asked for (Exposure, Contrast, Highlights, Shadows, Whites
     *  and Blacks; Temp and Tint), for you to apply, or null for a photo the
     *  catalogue doesn't hold or one a frame of couldn't be rendered. It starts
     *  from `params` and `paramBag`, by default the photo's edit as it stands
     *  (Develop's live values for the open photo, its saved edit for any
     *  other), and solves white balance against the as-shot temperature the
     *  frame is drawn with. Each pass costs a renderPhotoFrame, up to 8, or 10
     *  for both. Needs Safelight 3.2.9. */
    forPhoto: (photoId: string, options: PhotoAutoAdjustOptions) => Promise<PhotoAutoAdjustResult | null>;
}

/** Core's white-balance model (api.develop.whiteBalance): the blackbody curve
 *  the White Balance stage and the Auto buttons translate Kelvin through, so a
 *  stored Temp means the same thing to you as to the render. Gains are
 *  linear-light and green-normalized. Needs Safelight 3.2.9. */
export interface WhiteBalanceModel {
    /** The lowest Temp, in Kelvin, the slider and the solves reach. */
    readonly TEMPERATURE_MIN: number;
    /** The highest Temp, in Kelvin. */
    readonly TEMPERATURE_MAX: number;
    /** Tint runs from -TINT_RANGE (green) to +TINT_RANGE (magenta). */
    readonly TINT_RANGE: number;
    readonly blackbodyLinear: typeof blackbodyLinear;
    /** The red, green and blue gains for Temp `kelvin` on a photo shot at
     *  `asShotKelvin`, without Tint: unity where the two agree. */
    readonly gain: typeof whiteBalanceGain;
    /** The gains the stage multiplies a pixel by for Temp, Tint and the
     *  photo's process version (from 2, a neutral keeps its luminance). */
    readonly gains: typeof whiteBalanceGains;
    /** The green gain Tint `tint` gives. */
    readonly tintGain: typeof tintGain;
    /** The Tint that gives green gain `gain`. */
    readonly tintForGreenGain: typeof tintForGreenGain;
    /** The Temp whose gains give `Math.log(gainR / gainB)`, measured against
     *  `asShotKelvin` (6500 K by default). */
    readonly kelvinForGainRatio: typeof kelvinForGainRatio;
    /** The as-shot Temp a camera's red, green and blue multipliers imply, to
     *  the slider's 10 K, or undefined for a channel that isn't positive. */
    readonly kelvinFromGains: typeof kelvinFromWhiteBalanceGains;
}

/** One of core's develop values as its panel shows it (api.develop.controls).
 *  Needs Safelight 3.2.9. */
export interface DevelopControlInfo {
    /** The stored key, dotted into a structured value: "exposure",
     *  "vignette.amount", "hsl.saturation.blue". */
    key: string;
    /** As the panel labels it. */
    label: string;
    /** The panel section: "Basic", "Vignette", "Shadows". */
    group: string;
    /** The official extension whose panel shows it, such as "safelight.basic";
     *  "core" for one Safelight holds itself. */
    toolId: string;
    /** A number with a range, an on/off switch, one of `choices`, or an id. */
    kind: "number" | "switch" | "choice" | "id";
    min?: number;
    max?: number;
    /** The slider's step. */
    step?: number;
    /** The places the panel prints. */
    decimals?: number;
    unit?: ControlUnit;
    choices?: readonly {
        value: string;
        label: string;
    }[];
    /** "asShot" for Temp, whose default is the photo's as-shot temperature. */
    defaultFrom?: "asShot";
    /** What a fresh edit holds; Temp's is the open photo's as-shot. */
    default: number | boolean | string | undefined;
}

/** The photo's geometry (api.develop.geometry): the crop, and the matrices
 *  between the transformed image and the source, each 3×3 row-major on image
 *  coordinates (0 to 1, from the top-left). Needs Safelight 3.2.9. */
export interface PhotoGeometry {
    /** The region of the transformed image the frame shows. */
    region: CropRect;
    /** The transformed image to the source: where a point of the frame reads. */
    inverse: number[];
    /** The source to the transformed image. */
    forward: number[];
}

/** How a non-RAW photo's codes, 8-bit or 16-bit, become linear Rec.709
 *  (api.develop.registerInputProfiles). Nothing is clamped, so a colour
 *  outside sRGB arrives as negative channels, as it does from a RAW. */
export interface InputTransform {
    /** Encoded [0, 1] to linear, one table a channel (red, green, blue), each
     *  2 to 65536 finite samples at even steps, all three the same length. A
     *  code between two samples is interpolated linearly. */
    trc: [Float32Array, Float32Array, Float32Array];
    /** Profile-linear RGB to linear Rec.709 (D65), row-major: 9 finite numbers. */
    toRec709: number[];
}

/** The photo an InputProfileResolver is asked about. */
export interface InputProfilePhoto {
    id: string;
    filename: string;
    /** The token api.catalog.setInputProfile stored for it, if any. */
    inputProfile?: string;
}

/** The one extension that turns non-RAW photos into linear Rec.709
 *  (api.develop.registerInputProfiles). */
export interface InputProfileResolver {
    /** The transform for `photo`, whose original is `file`; null leaves the
     *  photo to Safelight's own reading, as without a resolver: a TIFF or 16-bit
     *  PNG through the profile it carries, any other file as sRGB. A
     *  throw, an answer later than 3 s or an invalid transform counts as null. */
    resolve(photo: InputProfilePhoto, file: Blob): Promise<InputTransform | null>;
}

/** What api.develop.readSource reads. */
export interface SourceReadOptions {
    /** The part of the uncropped photo, each from 0 to 1 across it, `y` down from
     *  its top; all of it when left out. */
    rect?: {
        x: number;
        y: number;
        width: number;
        height: number;
    };
    /** The long edge in pixels, 1280 when left out and 4096 at most; a part with
     *  fewer pixels is never enlarged. */
    maxEdge?: number;
}

/** A part of the source a photo develops from (api.develop.readSource). */
export interface SourceRead {
    /** RGBA floats, rows from the top, nothing clipped; alpha is 1. */
    data: Float32Array;
    width: number;
    height: number;
    /** Whether the values are proportional to light, as a RAW's are (linear
     *  Rec.709 with its white balance as shot, before the baseline tone); false
     *  for a photo kept display-encoded, as an 8-bit JPEG is. The same as
     *  `uSrcLinear` in a stage that sets `redrawsSource`. */
    linear: boolean;
    /** False while the camera preview stands in for the photo's own decode. */
    finalSource: boolean;
}

// src/extensions/api/export.ts

export type ExportFormat = "image/jpeg" | "image/png" | "image/webp" | "image/tiff";

export type DeliveryMode = "zip" | "files" | "folder";

/** Per-processor settings, keyed by export processor id. */
export type ProcessorSettings = Record<string, Record<string, unknown>>;

export interface ExportSettings {
    format: ExportFormat;
    /** 0..1, used by JPEG and WebP (ignored for PNG). */
    quality: number;
    /** null = original (largest decodable) size. */
    longEdge: number | null;
    /** @deprecated Use delivery instead */
    bundle: boolean;
    delivery: DeliveryMode;
    /** Output colour space (pixel convert + embedded ICC). Defaults to sRGB. */
    colorSpace?: ColorSpaceId;
    /** Current values for each registered export processor, keyed by processor
     *  id. Missing keys fall back to the processor's declared field defaults. */
    processorSettings?: ProcessorSettings;
    /** Active filename template id (from a FilenameTemplateContribution), or
     *  undefined to use the built-in base-name + extension behaviour. */
    filenameTemplateId?: string;
    /** A filename template string, with the variables a registered template
     *  takes ({filename}, {ext}, {year}, {month}, {day}, {rating}, {camera},
     *  {lens}), for naming an export without registering a template. A
     *  registered `filenameTemplateId` wins over it; empty names the files as
     *  without either. Needs Safelight 3.2.4. */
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
     *  into the exported file. Off unless enabled. */
    includeMetadata?: boolean;
    /** Keep GPS location tags when metadata is included. Also off unless
     *  enabled. */
    includeLocation?: boolean;
    /** A folder export's answer to a file of the same name already there:
     *  "number" writes beside it as "name (2).ext", "replace" writes over it.
     *  The original of a photo in the catalogue is never replaced; it gets a
     *  number either way. Left out, the Preference decides. */
    ifExists?: "number" | "replace";
}

/** The output an export asks for, as an export processor is told it: the
 *  export settings without the delivery, the filename template or the
 *  processors' own settings. */
export type ExportOutput = Pick<ExportSettings, "format" | "quality" | "longEdge" | "colorSpace" | "tiffBitDepth" | "pngBitDepth" | "sharpenAmount" | "sharpenRadius" | "includeMetadata" | "includeLocation">;

export interface ExportProgress {
    done: number;
    total: number;
    filename: string;
    /** In an export of several jobs, the index of the job the file was for.
     *  Needs Safelight 3.2.4. */
    job?: number;
}

/** One way to export a batch, in an export of several (`exportPhotos` with a
 *  list of jobs): its settings, and the folder a "folder" delivery writes
 *  into. Needs Safelight 3.2.4. */
export interface ExportJob {
    settings: ExportSettings;
    destDir?: FileSystemDirectoryHandle;
}

/** What an exported photo was made from, when that isn't its original in full:
 *  - "preview": the camera's preview inside a RAW Safelight can't open;
 *  - "decoder": another decoder's reading of it, the usual one having failed.
 *    Colours and detail may differ;
 *  - "smaller": a frame smaller than the size asked for, the whole one being too
 *    large for this computer to read or draw;
 *  - "still": the picture an extension gives of a file that isn't a photo, such
 *    as a video clip (api.library.registerFileType);
 *  - "incomplete": what could be read of a RAW whose file is cut short on disk:
 *    part of the photo may be missing, or it is the camera's preview. */
export type StandInKind = "preview" | "decoder" | "smaller" | "still" | "incomplete";

export interface ExportResult {
    exported: number;
    /** Filenames that could not be rendered. */
    failed: string[];
    /** Why some of them failed, worded for the user, where that is known. */
    failures?: {
        filename: string;
        reason: string;
    }[];
    /** Count of photos whose 16-bit export fell back to 8-bit because the
     *  device can't render or read back a 16-bit frame. */
    degradedTo8Bit: number;
    /** Count of photos whose 16-bit export was drawn at reduced precision (half
     *  float) because the device can't render to a full-precision target. */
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
     *  Safelight's own noise reduction, its name (from 3.2.10). */
    withoutEffects?: string[];
    /** Those of withoutEffects that only ever missed out for the export's size,
     *  not because they failed to build or were too many at once: the graphics
     *  card refused a target or layer that large for their result. A smaller
     *  export may keep them. Needs Safelight 3.2.10. */
    withoutEffectsAtSize?: string[];
    /** Those of withoutEffects that missed out because too many effects were on
     *  at once: the graphics card had no texture unit left for their result, or
     *  a program couldn't hold a copy for every mask. Fewer effects may keep
     *  them, at any size. Needs Safelight 3.2.10. */
    withoutEffectsTooMany?: string[];
    /** The exported photos drawn without an extension's mask, because the size it
     *  gave didn't match its data, each with the names of the extensions. Needs
     *  Safelight 3.3.1. */
    masksLeftOut?: {
        filename: string;
        effects: string[];
    }[];
    /** The exported photos that weren't made from their originals in full, and what
     *  each was made from instead. A photo with nothing fit to stand in for it
     *  fails (see failures). Needs Safelight 3.3.1. */
    standIns?: {
        filename: string;
        used: StandInKind;
    }[];
    /** The file names of the photos skipped because their originals are missing
     *  (CatalogPhoto.missing). Needs Safelight 3.2.10. */
    missing?: string[];
}

/** One job of a finished export, as api.export.onExport tells it: its settings,
 *  and the path of the folder it wrote into, null for another delivery or
 *  outside the desktop app. */
export interface FinishedExportJob {
    settings: ExportSettings;
    folder: string | null;
}

/** An export that ended (api.export.onExport). Needs Safelight 3.3.1. */
export interface FinishedExport {
    /** The extension whose exportPhotos call it was. */
    extensionId: string;
    photoIds: string[];
    jobs: FinishedExportJob[];
    /** How each job went, in the jobs' order; `cancelled` on one that was stopped. */
    results: ExportResult[];
}

/** What a headless render (api.export.renderPhotos) takes beyond the export
 *  settings. */
export interface RenderPhotosOptions {
    /** Merged over each photo's own extension-stage params for this render
     *  only. */
    paramBag?: Record<string, unknown>;
    /** Stop once this fires, partway through a photo too: the render resolves at
     *  once with the photos finished by then, and the photo in flight is left
     *  unfinished and out of the result, with those not reached. Stopping
     *  partway needs Safelight 3.2.10; older builds stop before the next photo. */
    signal?: AbortSignal;
    /** Run the registered export processors (a watermark, say) on each render.
     *  Defaults to true. Pass false for a frame you use as source pixels rather
     *  than as a delivered file. */
    processors?: boolean;
}

/** What a batch export takes beyond the photos and settings. */
export interface ExportPhotosOptions {
    /** Stop once this fires, partway through a photo too: the result says how
     *  many were exported and `cancelled`, and nothing of the photo in flight is
     *  written, not even part of a file. A ZIP in progress is delivered with what
     *  it holds. Stopping partway needs Safelight 3.2.10; older builds stop
     *  before the next photo, so the photo in flight is written. */
    signal?: AbortSignal;
}

export interface RenderedPhoto {
    photo: CatalogPhoto;
    /** The rendered image, or null if the photo couldn't be decoded/rendered. */
    blob: Blob | null;
    /** The encoded image's pixel size (0 when blob is null). */
    width: number;
    height: number;
    /** Why there is no image, worded for the user, where that is known. Needs
     *  Safelight 3.3.1. */
    failure?: string;
    /** What the image was made from, when that isn't the original in full. Needs
     *  Safelight 3.3.1. */
    standIn?: StandInKind;
    /** The processing stages, by id, that the photo's edit calls for and it was
     *  drawn without, because they couldn't run on this graphics card: a shader
     *  that failed to build, or no room on the GPU for a stage's result. Absent
     *  when every stage drew. Needs Safelight 3.2.10. */
    stagesDrawnWithout?: string[];
}

/** The settings proPhotoAt8Bit reads. */
export type BitDepthSettings = Pick<ExportSettings, "format" | "tiffBitDepth" | "pngBitDepth" | "colorSpace">;

// src/rendering/color-space.ts

export type ColorSpaceId = "srgb" | "display-p3" | "adobe-rgb" | "prophoto-rgb";

/** The spaces a screen frame can encode for: the ones a canvas can be tagged with. */
export type DisplaySpace = Extract<ColorSpaceId, "srgb" | "display-p3">;

// src/rendering/source-sample.ts

export interface SourceSample {
    /** RGBA, rows top-down, linear Rec.709 as decoded: white balance applied,
     *  before the baseline tone and before any edit. Alpha is 1. */
    data: Float32Array;
    width: number;
    height: number;
    /** Where the sample sits in the decoded frame, in that frame's pixels. */
    x: number;
    y: number;
    /** The decoded frame's size. */
    sourceWidth: number;
    sourceHeight: number;
}

// src/git/sections.ts

export interface HistorySection {
    /** Names the file: letters, digits, ".", "_" and "-", up to 80. */
    id: string;
    /** The value for the open project, as JSON, or null to keep no file. */
    read(): unknown;
    /** Take back a value from the history (null: the commit had no file). */
    write(value: unknown): void | Promise<void>;
}

// src/extensions/api/components.ts

export interface PanelProps {
    /** Names where whether it is open is kept; the title when left out. Give
     *  one (such as the English title) when the title is translated, so a
     *  language switch keeps it. Needs Safelight 3.2.11. */
    id?: string;
    title: string;
    defaultOpen?: boolean;
    children: ReactNode;
}

export interface SliderProps {
    label: string;
    /** Accessible name when `label` is intentionally empty. */
    ariaLabel?: string;
    /** Slider-icon contribution id (e.g. "core.exposure"); renders nothing if
     *  unregistered. */
    icon?: string;
    /** Shown with a "+" when positive only if `min` is below zero (from
     *  Safelight 3.2.9; older builds sign every positive value). */
    value: number;
    min?: number;
    max?: number;
    /** A value typed into the box lands on the step. Typed values snap from
     *  Safelight 3.2.9; older builds pass them on as typed. */
    step?: number;
    /** Double-clicking the track resets to this. */
    defaultValue?: number;
    /** Hide the editable numeric field. */
    hideValue?: boolean;
    /** Narrow label and value, for tight columns. */
    compact?: boolean;
    /** A colour for the track (e.g. a hue gradient from `api.ui.gradients`).
     *  From Safelight 3.2.10 it is drawn only while Preferences ▸ Interface ▸
     *  Colour in controls is on (`colourInControls`, off by default);
     *  off, the slider is drawn exactly as a plain one. On, it sits on the
     *  plain slider's own track: the ramp up to the value is the filled bar,
     *  veiled past it, and a knob shows only where an input style shows the
     *  plain slider's. */
    trackBackground?: string;
    onChange: (value: number) => void;
    onCommit?: () => void;
    /** Fired with true while a drag is held with Alt or Ctrl down, and false
     *  when that ends. */
    onModifierPreview?: (active: boolean) => void;
    /** Shift+double-click on the track sets this one value automatically; a
     *  plain double-click still resets. Make your own undo step. Needs
     *  Safelight 3.2.5; older builds reset on any double-click. */
    onAuto?: () => void;
    /** Tooltip for the label and value. The track keeps its own drag hint,
     *  which shows over the track instead. Needs Safelight 3.2.9. */
    title?: string;
    /** Dimmed, with the track and value field out of reach of the pointer,
     *  wheel and keyboard. The track drops its drag hint, so `title` shows over
     *  the whole row. Needs Safelight 3.2.9. */
    disabled?: boolean;
    /** Lets a value typed into the box go past `min` and `max`, which then bound
     *  only the track; the box shows such a value red. Without it a typed value
     *  is clamped to the range. Needs Safelight 3.2.10; older builds keep every
     *  typed value. */
    allowOverRange?: boolean;
}

/** Markers on a graph strip, as a levels histogram's black, grey and white
 *  points: in the curve editors' look and the theme's curve colours, not a
 *  slider's, so input styles leave it alone. Each handle is a marker line
 *  across the strip with a grip under it. A press moves the nearest handle to
 *  the pointer and the drag follows it; of stacked handles, a press right of
 *  them takes the later one. Each handle takes focus, and the arrow keys step
 *  it (ten times as far with Shift or Page Up and Down; Home and End go to its
 *  bounds). `onChange` is live through a gesture and `onCommit` comes once
 *  when it ends, or when a key is let go. Needs Safelight 3.2.10. */
export interface MarkerStripProps {
    /** Names the control for screen readers; it isn't shown. */
    label: string;
    /** The handles' values, left to right as drawn. */
    values: readonly number[];
    /** Default 0. */
    min?: number;
    /** Default 100. */
    max?: number;
    /** Values land on multiples of it from `min`. Default 0, which leaves them
     *  where the pointer puts them. */
    step?: number;
    /** How far an arrow key moves a handle. Default `step`, or a hundredth of
     *  the track without one. */
    keyStep?: number;
    /** Keeps the handles in order, at least this far apart. Without it each
     *  handle moves over the whole track, and your `onChange` applies any rule
     *  between them. */
    minGap?: number;
    /** Each handle's accessible name. Default `label` and the handle's number. */
    handleLabels?: readonly string[];
    /** A handle's value as a screen reader reads it, such as "128" for 0.5. */
    formatValue?: (value: number) => string;
    /** CSS background for a band along the strip's foot, such as a ramp of
     *  what the handles set; drawn only while Colour in controls is on,
     *  and plain at the same height while it is off. */
    gradient?: string;
    /** The graph the markers stand on, such as a histogram of what the strip
     *  spans: it fills the strip's width, at its own height. */
    backdrop?: ReactNode;
    /** Two handles, by index, whose span is tinted and draggable: a press
     *  between them moves both and keeps the gap. It takes focus too, and the
     *  arrow keys move it. */
    span?: readonly [number, number];
    /** With `span`, a press outside the span centres the span there, rather
     *  than moving the nearest handle to it. */
    spanJumps?: boolean;
    /** The span's accessible name. Default `label`. */
    spanLabel?: string;
    /** Called with all the values and the handle that moved, or "span" when the
     *  span moved both of its handles. */
    onChange: (values: number[], moved: number | "span") => void;
    onCommit?: () => void;
    /** Tooltip for the control. Default a drag hint. */
    title?: string;
    /** Dimmed, out of reach of the pointer and keyboard. */
    disabled?: boolean;
    /** Which handle a press at `value` takes, by index, or null for none (a
     *  press then does nothing). Default the nearest handle. */
    pick?: (value: number) => number | null;
    /** False takes a pressed handle where it is, so a click alone moves
     *  nothing and only the drag moves it. Default true: the handle goes to
     *  the pointer at once. */
    pressMoves?: boolean;
    /** Called when a press takes a handle, before it moves, as to place a
     *  marker on a border that had none. */
    onGrab?: (index: number) => void;
    /** Whether a handle is drawn, as only the borders that carry a marker. A
     *  hidden handle can still be taken by a press. Default every handle. */
    handleShown?: (index: number) => boolean;
    /** With `handleShown`, a hidden handle shows while the pointer is where a
     *  press would take it. */
    revealOnHover?: boolean;
    /** A focused handle's keys, before the strip's own: call
     *  `preventDefault` to keep a key from stepping it, as Delete removing a
     *  marker. */
    onHandleKeyDown?: (index: number, e: KeyboardEvent<HTMLElement>) => void;
    /** More keys, space-separated, that the app's shortcuts leave to a focused
     *  handle, such as "Delete Backspace". */
    ownKeys?: string;
    /** A right-click on the control, with the value under the pointer. Call
     *  `preventDefault` to keep the browser's menu shut. */
    onContextMenu?: (value: number, e: MouseEvent<HTMLElement>) => void;
    /** The wheel over the control, as to change how many handles there are.
     *  Called from a listener that isn't passive, so `preventDefault` keeps
     *  the panel from scrolling. */
    onWheel?: (e: WheelEvent) => void;
}

/** Tonal zones across the histogram, left (dark) to right (light). */
export type HistogramZone = "blacks" | "shadows" | "exposure" | "highlights" | "whites";

export interface HistogramProps {
    data: HistogramData | null;
    onAdjust?: (zone: HistogramZone, deltaPx: number, phase: "start" | "move" | "end") => void;
    onReset?: (zone: HistogramZone) => void;
    showClipping?: ClippingMask;
    onToggleClipping?: () => void;
    onSetClipping?: (mode: ClippingMask) => void;
}

export interface CurveEditorProps {
    curves: ToneCurves;
    onChange: (channel: ToneCurveChannel, points: CurvePoint[]) => void;
    onCommit: () => void;
    /** Accepted for editors embedded in another panel (mask sub-panels). The
     *  gesture help is a tooltip, so the editor renders the same either way. */
    compact?: boolean;
    /** Show the selected point's In/Out row even without keyboard canvas editing. */
    showPointValues?: boolean;
    /** The photo's histogram, such as Develop's `histogram`, drawn faintly
     *  behind the grid: the luma under the RGB curve and each colour channel's
     *  own under R, G and B. While it shows, the curve takes a halo in the
     *  panel's surface colour. Needs Safelight 3.2.12. */
    histogram?: HistogramData | null;
}

/** Callbacks take the photo id, so one stable function serves every cell. */
export interface ThumbnailProps {
    photo: CatalogPhoto;
    selected: boolean;
    active: boolean;
    size: number;
    onClick: (id: string, e: MouseEvent) => void;
    onDoubleClick?: (id: string) => void;
    onContextMenu?: (id: string, e: MouseEvent) => void;
    onRatingChange?: (id: string, rating: number) => void;
    onDragStart?: (id: string, e: DragEvent) => void;
}

export interface PhotoListRowProps {
    photo: CatalogPhoto;
    selected: boolean;
    active: boolean;
    /** Drop the dimension and camera columns, for rows in a narrow container. */
    compact?: boolean;
    onClick: (id: string, e: MouseEvent) => void;
    onDoubleClick: (id: string) => void;
    onContextMenu?: (id: string, e: MouseEvent) => void;
    onDragStart?: (id: string, e: DragEvent) => void;
}

export interface ContextMenuItem {
    label: string;
    onClick: () => void;
    /** Render in the red danger colour (e.g. Remove). */
    danger?: boolean;
    disabled?: boolean;
}

/** A horizontal divider between groups of items. */
export type ContextMenuEntry = ContextMenuItem | "separator";

export interface ContextMenuProps {
    x: number;
    y: number;
    items: ContextMenuEntry[];
    onClose: () => void;
}

export interface ScaleStepperProps {
    value: number;
    onChange: (value: number) => void;
    label: string;
}

export interface SlotProps {
    name: SlotName;
    fallback?: ReactNode;
}

export interface MaskScopeProps {
    maskId: string;
    children: ReactNode;
}

export interface PanelSwitchButtonProps {
    /** What api.develop.usePanelSwitch gives; null draws nothing. */
    panelSwitch: PanelSwitchProps | null;
    /** The panel's title: the switch's name and tooltip. */
    title: string;
}

export interface PanelSwitchBodyProps {
    /** What api.develop.usePanelSwitch gives; null shows the body as it is. */
    panelSwitch: PanelSwitchProps | null;
    children: ReactNode;
}

export interface DevelopCanvasProps {
    /** The view's zoom: null fits the photo, 1 is 100%. */
    zoom: number | null;
    onZoomChange(zoom: number | null): void;
    /** Shown in the surround while no photo is open. */
    empty?: ReactNode;
}

/** `header` is the look of a control in a dock panel's header, as core's Pin:
 *  secondary text that lifts to surface-3 and primary under the pointer, where
 *  `ghost`'s hover matches the header and can't be seen. Needs
 *  Safelight 3.2.9. */
export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "header";

/** `icon` is a 20px square with no padding for an icon or a single glyph, as the
 *  dock header's Pin; a glyph is set at 11px, 13px under Larger text. Give it
 *  an `aria-label` and a `title`. Needs Safelight 3.2.9. */
export type ButtonSize = "sm" | "md" | "icon";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: ButtonVariant;
    size?: ButtonSize;
    /** Render as the selected/active state (accent fill), overriding the variant.
     *  Set, true or false, it makes the button a toggle announced as pressed or
     *  not (from Safelight 3.2.9); leave it out for a one-off action. */
    active?: boolean;
    /** Stretch to the container width. */
    full?: boolean;
}

export interface StatusButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    /** A toggle's state: lit while true, and announced as pressed or not. Leave it
     *  out for a one-off action. */
    pressed?: boolean;
    /** A menu trigger's state: lit while its menu is open, and announced as
     *  expanded or collapsed. */
    expanded?: boolean;
}

export interface ToolbarButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    /** A toggle's state: lit while true, and announced as pressed or not. Leave it
     *  out for a one-off action. */
    active?: boolean;
}

export interface SelectOption {
    value: string;
    label: string;
    disabled?: boolean;
}

export interface SelectGroup {
    /** Optional heading shown above the group (like <optgroup label>). */
    title?: string;
    items: SelectOption[];
}

export interface SelectProps {
    value: string;
    onChange: (value: string) => void;
    /** Flat options, or `groups` for headed sections. */
    options?: SelectOption[];
    groups?: SelectGroup[];
    placeholder?: string;
    disabled?: boolean;
    className?: string;
    ariaLabel?: string;
    title?: string;
}

/** A row in a `TextInput`'s suggestion list. Needs Safelight 3.2.9. */
export interface TextSuggestion {
    /** What taking it hands `onAccept`, and the row's text when `label` is left
     *  out. */
    value: string;
    /** The row's text in place of `value`. */
    label?: ReactNode;
    /** Muted text at the row's end, such as a keyword's count or its path. */
    context?: ReactNode;
}

export interface TextInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> {
    value: string;
    onChange: (value: string) => void;
    /** Makes the field a combobox: while it has focus these show in a list under
     *  it, on the surface core's menus wear, in the order given. Filter them
     *  yourself as `value` changes; an empty list shows nothing. The first starts
     *  highlighted unless Preferences ▸ Interface ▸ Highlight the top suggestion
     *  is off; ↑ and ↓ move the highlight, Enter or a click takes it, Tab takes it
     *  only once the arrows have moved it, and Esc shuts the list until the next
     *  keystroke. While the list is open those keys don't reach `onKeyDown`.
     *  Needs Safelight 3.2.9. */
    suggestions?: TextSuggestion[];
    /** Called with a suggestion's `value` when one is taken. Defaults to putting
     *  it in the field through `onChange`. Needs Safelight 3.2.9. */
    onAccept?: (value: string) => void;
}

/** A text field for a number. `onChange` gets only numbers inside `min` and
 *  `max` as they are typed; text on its way to one ("-", "1.") waits, a value
 *  outside them lands clamped on Enter or blur, and text that isn't a number
 *  puts `value` back. "," or "." is the decimal separator, and the arrow keys
 *  move by `step` (default 1). */
export interface NumberInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value" | "type"> {
    value: number;
    onChange: (value: number) => void;
    /** CSS width (e.g. "54px"); defaults to a compact fixed width. */
    width?: string;
}

export interface TextAreaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "onChange" | "value"> {
    value: string;
    onChange: (value: string) => void;
    /** Use the monospace font (for code / SVG markup). */
    mono?: boolean;
}

export interface ToggleProps {
    checked: boolean;
    onChange: (checked: boolean) => void;
    /** Optional inline label shown before the switch. */
    label?: ReactNode;
    ariaLabel?: string;
    /** Tooltip over the label and the switch. Needs Safelight 3.2.9. */
    title?: string;
    /** Dimmed and out of reach of the pointer and keyboard; the tooltip still
     *  shows. Needs Safelight 3.2.9. */
    disabled?: boolean;
}

export interface CheckboxProps {
    /** `"mixed"` for a choice that holds for only some of what it covers, such
     *  as a keyword on some of the selected photos: the box shows a dash. */
    checked: boolean | "mixed";
    /** Called with the state a click asks for: the opposite of `checked`, and
     *  true from `"mixed"`, as a native checkbox does. */
    onChange: (checked: boolean) => void;
    /** Shown after the box; clicking it clicks the box. */
    label?: ReactNode;
    /** The box's accessible name when `label` is absent or isn't text. */
    ariaLabel?: string;
    /** Tooltip over the label and the box. */
    title?: string;
    /** Dimmed and out of reach of the pointer and keyboard; the tooltip still
     *  shows. */
    disabled?: boolean;
}

export interface SegmentedOption {
    value: string;
    /** Cut short with an ellipsis when the control is too wide for its panel
     *  (from Safelight 3.2.9). */
    label: ReactNode;
    /** Tooltip; defaults to a text `label`, so a shortened one can be read in
     *  full (from Safelight 3.2.9). */
    title?: string;
}

export interface SegmentedControlProps {
    value: string;
    onChange: (value: string) => void;
    options: SegmentedOption[];
    size?: "sm" | "md";
    /** Every option dimmed and out of reach of the pointer and keyboard; their
     *  tooltips still show. Needs Safelight 3.2.9. */
    disabled?: boolean;
    /** Names the options as a group to a screen reader, such as "Mode". Needs
     *  Safelight 3.2.10. */
    ariaLabel?: string;
}

export interface TabOption {
    value: string;
    /** Text, or text with a Badge such as a count. */
    label: ReactNode;
    title?: string;
}

/** A strip of tabs over a view that switches what is under it, the chosen tab
 *  underlined in the accent. One tab stop: the arrow keys, Home and End move
 *  along the tabs and choose as they go, and the app's shortcuts leave those
 *  keys to the strip while it has focus. Draw the chosen tab's content
 *  yourself. Needs Safelight 3.2.10. */
export interface TabsProps {
    value: string;
    onChange: (value: string) => void;
    tabs: TabOption[];
    /** The tablist's accessible name. */
    ariaLabel?: string;
    /** At the strip's end, outside the tabs: a control of your own, such as a
     *  pop-out button. */
    right?: ReactNode;
}

export interface ColourSwatch {
    id: string;
    /** The swatch's tooltip and the name a screen reader gives it. */
    label: string;
    /** Any CSS colour. */
    colour: string;
}

/** A row of colour dots, one chosen, for picking the colour a mixer edits.
 *  Needs Safelight 3.2.10. */
export interface ColourSwatchesProps {
    items: ColourSwatch[];
    /** The `id` of the chosen swatch. */
    value: string;
    onChange: (id: string) => void;
    size?: "sm" | "md";
    /** Every swatch dimmed and out of reach of the pointer and keyboard; their
     *  tooltips still show. */
    disabled?: boolean;
    /** Names the row as a radio group to a screen reader. */
    ariaLabel?: string;
}

/** A coloured marker, such as a colour label, a mixer's colour or a status:
 *  a thin ring in its colour, filled only for the one that is chosen or on.
 *  Needs Safelight 3.2.11. */
export interface ColourMarkProps {
    /** Any CSS colour, a theme token's var() included. */
    colour: string;
    /** Filled in its colour: the chosen or active one. */
    filled?: boolean;
    /** Its width and height in px; 10 by default. */
    size?: number;
    /** A tooltip. The mark itself is hidden from a screen reader, so name what
     *  it marks in the control or text beside it. */
    title?: string;
}

/** A hex colour as a small swatch that opens a picker in a popover. Needs
 *  Safelight 3.2.10. */
export interface ColourSwatchPickerProps {
    /** The colour as hex: `#rrggbb`, or `#rrggbbaa` with alpha; `#rgb` and
     *  `#rgba` read too. */
    value: string;
    /** Live while a drag lasts, and once for a key or a typed hex: lower-case
     *  `#rrggbb`, or `#rrggbbaa` for a colour that isn't opaque with `alpha`. */
    onChange(hex: string): void;
    /** A drag ended, or a key or a typed hex changed the colour. */
    onCommit?(): void;
    /** The swatch's accessible name, such as "Accent colour". */
    label: string;
    /** Adds an opacity bar, and the hex field takes 8 digits. */
    alpha?: boolean;
    /** The swatch's tooltip; "Choose the <label>" by default. */
    title?: string;
    disabled?: boolean;
}

/** The eyedropper button for a tool that marks or reads a colour from the
 *  photo: core's icon and the label "Picker", so every tool names it alike.
 *  Give it a `title` saying what that tool's pick does. Needs Safelight 3.2.10. */
export interface PickerButtonProps extends Omit<ButtonProps, "variant" | "children" | "size" | "title"> {
    /** What this tool's pick does, as its tooltip. */
    title: string;
    /** Whether the pick is running: lit and announced as pressed. */
    active: boolean;
    size?: "sm" | "md";
    /** Steps dots after the label while the pick waits, such as for its first
     *  sample. */
    busy?: boolean;
}

export interface FieldProps {
    label?: ReactNode;
    hint?: ReactNode;
    children: ReactNode;
    /** Tooltip over the whole field. A control inside with its own title shows
     *  that one instead. Needs Safelight 3.2.9. */
    title?: string;
}

export interface SectionProps {
    title: ReactNode;
    /** Optional control rendered at the right of the section header. In a
     *  collapsible section it sits beside the header button, so using it never
     *  folds the section. */
    right?: ReactNode;
    children: ReactNode;
    /** Tooltip over the header title (the header button when `collapsible`),
     *  not over `right`. Needs Safelight 3.2.9. */
    titleTip?: string;
    /** The header becomes a button that folds the body away, with a marker
     *  before the title as a dock panel's header has. The body unmounts while
     *  folded. Needs Safelight 3.2.9. */
    collapsible?: boolean;
    /** Whether a collapsible section starts open when `open` is left out.
     *  Defaults to true. The section doesn't remember it; keep it in your
     *  settings through `open` and `onOpenChange` if it should last. Needs
     *  Safelight 3.2.9. */
    defaultOpen?: boolean;
    /** Holds a collapsible section open or folded; the header then only asks
     *  through `onOpenChange`. Needs Safelight 3.2.9. */
    open?: boolean;
    /** Called with the state the header asks for each time it is clicked.
     *  Needs Safelight 3.2.9. */
    onOpenChange?: (open: boolean) => void;
    /** Whether the effect this section holds is on. While it is false the body
     *  follows Preferences ▸ Interface ▸ Switched-off effects: left out, so only
     *  the header shows (the default), or greyed out and out of reach of the
     *  pointer, wheel and keyboard. Left undefined, the body always shows. Used
     *  alone, for an effect with its own way to turn off such as a mode named
     *  Off (kept outside this section), the whole section, header too, is left
     *  out or greyed out. Needs Safelight 3.2.10. */
    enabled?: boolean;
    /** Draws the effect's on/off switch at the end of the header, after
     *  `right`, with core's tooltip, and is called with the state it asks for.
     *  Pass `enabled` with it. Needs Safelight 3.2.10. */
    onEnabledChange?: (on: boolean) => void;
    /** Holds the switch off, with this as its tooltip, where the effect doesn't
     *  apply, such as a RAW-only effect on a JPEG. Needs Safelight 3.2.10. */
    switchDisabled?: string;
}

export interface CardProps {
    children: ReactNode;
    className?: string;
}

/** `accent` tints a chip with the accent, for a choice that's on, such as a
 *  keyword in a filter; `neutral` is grey. */
export type BadgeTone = "neutral" | "accent";

export interface BadgeProps {
    children: ReactNode;
    /** Explicit background colour, with white text; defaults to a neutral surface chip. */
    color?: string;
    /** Makes the badge a chip, drawn in the look the user picks in Preferences ▸
     *  Interface ▸ Chip style: 10px on a 4px corner by default, or the 9px grey
     *  pill, where every tone is grey. Defaults to `neutral` on a chip. Needs
     *  Safelight 3.2.9. */
    tone?: BadgeTone;
    /** Makes the badge a chip with an ✕ after its text that calls this. Needs
     *  Safelight 3.2.9. */
    onRemove?: () => void;
    /** The ✕'s accessible name and tooltip, such as "Remove Sunset from keyword
     *  filter". Defaults to "Remove" and the badge's text. Needs Safelight 3.2.9. */
    removeLabel?: string;
}

/** A keyword `KeywordInput` may suggest. Needs Safelight 3.2.9. */
export interface KeywordSuggestion {
    value: string;
    /** How many photos carry it, shown muted at the row's end. */
    count?: number;
}

export interface KeywordInputProps {
    /** The keywords, each shown as a chip with an ✕ above the field. */
    values: string[];
    /** Called with a keyword to add, trimmed: what was typed, on Enter or a
     *  comma, each keyword in turn when it holds commas, or a suggestion taken.
     *  Never one already in `values`, whatever its case. */
    onAdd: (keyword: string) => void;
    /** Called from a chip's ✕, and with the last keyword on Backspace in the
     *  empty field. */
    onRemove: (keyword: string) => void;
    /** Every keyword to suggest from, such as the catalogue's with their counts.
     *  The field shows up to eight that contain what's typed and aren't in
     *  `values`: one matching it exactly first, then those starting with it, then
     *  the most used. */
    suggestions?: KeywordSuggestion[];
    placeholder?: string;
    /** The field's accessible name; defaults to `placeholder`. */
    ariaLabel?: string;
    /** The chips' tone: `accent` for keywords that are on as a choice, such as
     *  a filter's. Defaults to `neutral`. */
    tone?: BadgeTone;
    /** Each chip's ✕ name and tooltip, such as `` (k) => `Remove ${k} from keyword
     *  filter` ``. Defaults to "Remove" and the keyword. */
    removeLabel?: (keyword: string) => string;
    /** The text field, to focus it from a shortcut. */
    inputRef?: Ref<HTMLInputElement>;
}

export type TextTone = "primary" | "secondary" | "muted" | "danger" | "warning" | "success";

/** Core's small sizes: 9, 10 and 11px, which Larger text raises to 11, 12 and 13px. */
export type TextSize = "2xs" | "xs" | "sm";

export interface TextProps {
    /** Defaults to `primary`. */
    tone?: TextTone;
    /** Defaults to `sm`, the size of the kit's controls. */
    size?: TextSize;
    /** The code font, as TextArea's `mono`. */
    mono?: boolean;
    /** One line, cut with an ellipsis; it renders as a block that can shrink in a Row. */
    truncate?: boolean;
    /** Selectable even inside a container that turns selection off. */
    selectable?: boolean;
    role?: "status" | "alert";
    title?: string;
    children: ReactNode;
}

export interface CalloutProps {
    /** The bar's colour, in `notify`'s tones: the slider fill for `info`, green,
     *  the warning colour or the danger colour. Defaults to `info`. */
    tone?: NoticeTone;
    /** `alert` for an error that appears after an action, `status` for a result
     *  that replaces the last one; none for a note that's there from the start. */
    role?: "status" | "alert";
    children: ReactNode;
}

export interface ListProps {
    /** `ListRow`s, and `ListGroup`s of them. */
    children: ReactNode;
    /** The list's accessible name, such as "Snapshots". */
    ariaLabel?: string;
    /** Called for a click on the list's own space, such as the gaps between
     *  its rows or a group's, and never for one on a row or a group's header:
     *  for deselecting the picked row. Needs Safelight 3.2.9. */
    onBackgroundClick?(): void;
}

/** A small button after a row's main button, shown while the row is under the
 *  pointer or holds focus, and always without a pointer that hovers. */
export interface ListRowAction {
    /** The button's accessible name, such as "Compare with Warm", and its text
     *  when `icon` is left out. */
    label: string;
    /** A glyph or icon shown in place of `label`, such as "⇆". */
    icon?: ReactNode;
    /** The tooltip; defaults to `label`. */
    title?: string;
    onClick(): void;
    disabled?: boolean;
    /** Turns the danger colour under the pointer, as a Delete does. */
    danger?: boolean;
    /** A toggle's state: lit in the accent and shown while the row isn't
     *  hovered, and announced as pressed or not. Leave it out for a one-off
     *  action. */
    pressed?: boolean;
}

/** The row's main button takes every `<button>` attribute and handler given,
 *  so a click, a held press, a context menu or a key reaches it as it would a
 *  button of your own. `title` is its tooltip. `onMouseEnter` and
 *  `onMouseLeave` go to the whole row instead. */
export interface ListRowProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "onMouseEnter" | "onMouseLeave"> {
    /** Called as the pointer comes onto the row, its switch, actions, ✕ and name
     *  field included, so moving among them never leaves it: for a preview of
     *  the row's layer while it is pointed at. Needs Safelight 3.2.9. */
    onMouseEnter?: MouseEventHandler<HTMLLIElement>;
    /** Called as the pointer leaves the whole row. Needs Safelight 3.2.9. */
    onMouseLeave?: MouseEventHandler<HTMLLIElement>;
    /** The row's name, cut with an ellipsis when it doesn't fit. */
    label: ReactNode;
    /** Muted text at the row's end, such as a count or what a step changed. */
    detail?: ReactNode;
    /** A second line under the label, inside the main button, in small muted
     *  text that wraps rather than being cut, such as who wrote a value or why
     *  a stage failed. Needs Safelight 3.2.10. */
    subtitle?: ReactNode;
    /** How deep the row sits under the rows before it, such as a stage under
     *  its extension: each level insets it by a leading slot and its gap, so
     *  its label starts under its parent's label. Default 0. Needs Safelight
     *  3.2.10. */
    indent?: number;
    /** Before the label, inside the main button: a colour swatch or a kind's
     *  icon. It sits in a slot at least 12px wide (from Safelight 3.2.10), so
     *  labels line up whatever the icon. Not for a control; use
     *  `onToggleVisible` or `actions`. */
    leading?: ReactNode;
    /** The row picked in the list, such as the mask being edited or a keyword
     *  filtered by: drawn in the tint Preferences ▸ Interface ▸ Selected row
     *  picks, the accent at 20% by default or surface 3, in primary text, and
     *  announced as current. */
    selected?: boolean;
    /** The row in force, such as the history step or the snapshot shown: the
     *  selected tint with a 2px accent bar at its start, announced as current.
     *  Pass `aria-current="step"` for a history step. */
    current?: boolean;
    /** Faded, as a step that would be redone or a hidden layer. */
    dimmed?: boolean;
    /** Whether the row's layer shows; the switch's state. Defaults to true. */
    visible?: boolean;
    /** Puts a visibility switch before the main button, ◉ while `visible` and ○
     *  while not, named "Hide" or "Show" and the label. A hidden row isn't
     *  dimmed unless `dimmed` says so. */
    onToggleVisible?(): void;
    /** Lets the row be renamed in place: a double-click or F2 on it opens a name
     *  field holding the label's text, and the app's shortcuts leave F2 to the
     *  row while it has focus (`data-own-keys`), so Rename photo stays out of
     *  it. Enter or leaving the field calls this with the trimmed name, unless
     *  it's empty or unchanged; Escape keeps the old name. A caller's
     *  `onDoubleClick` or `onKeyDown` runs first and keeps the field shut by
     *  calling `preventDefault`. */
    onRename?(name: string): void;
    /** Holds the name field open or shut, for a Rename button or menu item of
     *  your own; the row then only asks through `onRenamingChange`. */
    renaming?: boolean;
    /** Called with true when a double-click or F2 asks to open the name field,
     *  and false when Enter, Escape or leaving it closes it. */
    onRenamingChange?(renaming: boolean): void;
    /** Small buttons after the main button, shown under the pointer. */
    actions?: ListRowAction[];
    /** Puts an ✕ at the row's end, shown under the pointer, that calls this. */
    onRemove?(): void;
    /** The ✕'s accessible name and tooltip, such as "Delete preset Warm".
     *  Defaults to "Remove" and the label's text. */
    removeLabel?: string;
}

export interface ListGroupProps {
    /** The group's heading, in core's small uppercase muted text. */
    title: ReactNode;
    /** How many rows the group holds, shown at the header's end. */
    count?: number;
    /** Whether the group starts open when `open` is left out. Defaults to true.
     *  The group doesn't remember it; keep it in your settings through `open`
     *  and `onOpenChange` if it should last. */
    defaultOpen?: boolean;
    /** Holds the group open or folded; the header then only asks through
     *  `onOpenChange`. */
    open?: boolean;
    /** Called with the state the header asks for each time it is clicked. */
    onOpenChange?(open: boolean): void;
    /** The group's `ListRow`s, unmounted while it is folded. */
    children: ReactNode;
}

export interface ProgressBarProps {
    /** 0..1. Ignored while `indeterminate`. */
    value?: number;
    /** A wait of unknown length: a segment slides along the track instead. */
    indeterminate?: boolean;
    /** Stay hidden until the bar has been shown this long, so a quick task never flashes it. */
    delayMs?: number;
    /** What is in progress, for screen readers, such as "Exporting". */
    label?: string;
}

export interface LoadingDotsProps {
    /** Text before the dots, such as "Loading". Read out as written; the dots are not. */
    label?: string;
}

export interface SkeletonProps {
    /** Size and shape: the width and height of what will arrive. */
    style?: CSSProperties;
    className?: string;
}

export interface StackProps {
    children: ReactNode;
    /** Gap in pixels. */
    gap?: number;
    style?: CSSProperties;
}

export interface RowProps {
    children: ReactNode;
    gap?: number;
    align?: CSSProperties["alignItems"];
    justify?: CSSProperties["justifyContent"];
    wrap?: boolean;
    style?: CSSProperties;
}

/** The canonical theme CSS-variable strings, for the rare inline-style case. */
export interface UITokens {
    readonly surface0: "var(--color-surface-0)";
    readonly surface1: "var(--color-surface-1)";
    readonly surface2: "var(--color-surface-2)";
    readonly surface3: "var(--color-surface-3)";
    readonly surface4: "var(--color-surface-4)";
    readonly border: "var(--color-border)";
    readonly borderSubtle: "var(--color-border-subtle)";
    readonly textPrimary: "var(--color-text-primary)";
    readonly textSecondary: "var(--color-text-secondary)";
    readonly textMuted: "var(--color-text-muted)";
    readonly accent: "var(--color-accent)";
    readonly accentHover: "var(--color-accent-hover)";
    readonly sliderFill: "var(--color-slider-fill)";
    readonly rating: "var(--color-rating)";
    readonly labelRed: "var(--color-label-red)";
    readonly labelYellow: "var(--color-label-yellow)";
    readonly labelGreen: "var(--color-label-green)";
    readonly labelBlue: "var(--color-label-blue)";
    readonly labelPurple: "var(--color-label-purple)";
    readonly white: "var(--color-white)";
    readonly fontMono: "var(--font-mono)";
    readonly fontCode: "var(--font-code)";
    /** 9px; 11px under Larger text. Needs Safelight 3.2.9. */
    readonly text2xs: "var(--sl-text-2xs)";
    /** 10px; 12px under Larger text. Needs Safelight 3.2.9. */
    readonly textXs: "var(--sl-text-xs)";
    /** 11px; 13px under Larger text. Needs Safelight 3.2.9. */
    readonly textSm: "var(--sl-text-sm)";
    /** A heading's `text-transform`: uppercase, none under Larger text, capitalize
     *  under Lowercase headings. Needs Safelight 3.2.9. */
    readonly headingCase: "var(--sl-heading-case)";
    /** A heading's `letter-spacing`: 0.1em, normal under Larger text. Needs
     *  Safelight 3.2.9. */
    readonly headingTracking: "var(--sl-heading-tracking)";
    /** The shadow under menus, popovers and dialogue cards, core's own included;
     *  a `box-shadow` value. Needs Safelight 3.2.9. */
    readonly shadowMenu: "var(--shadow-menu)";
    /** The lighter shadow under notices and toolbars floating over the
     *  workspace; a `box-shadow` value. Needs Safelight 3.2.9. */
    readonly shadowOverlay: "var(--shadow-overlay)";
    /** The dim behind a dialogue, as core's dialogues use. Needs Safelight 3.2.9. */
    readonly scrim: "var(--color-scrim)";
    /** Warning text and marks: `labelYellow` unless the theme sets its own.
     *  Needs Safelight 3.2.9. */
    readonly warning: "var(--color-warning)";
    /** Errors and destructive actions: `labelRed` unless the theme sets its
     *  own. Needs Safelight 3.2.9. */
    readonly danger: "var(--color-danger)";
    /** The background of a selected row in a list, as Preferences ▸ Interface ▸
     *  Selected row picks: the accent at 20% by default, or surface 3. For a
     *  list `ListRow` can't draw. Needs Safelight 3.2.9. */
    readonly rowSelected: "var(--sl-row-selected)";
}

/** Every `tokens` entry as the browser computes it, for a `<canvas>`, which
 *  can't read a `var()`: colours as strings `fillStyle` takes (`rgb()` or
 *  `rgba()` for any sRGB colour, a variable naming another, a relative colour or
 *  a `color-mix()` included), the text sizes in pixels, the shadows with their
 *  colours computed, and the fonts, heading case and tracking as the theme
 *  writes them. A variable nothing defines is "". Needs Safelight 3.2.9. */
export type ResolvedTokens = {
    readonly [K in keyof UITokens]: string;
} & {
    /** The family the interface's text is set in, for a canvas `font`:
     *  `` `${t.textXs} ${t.fontFamily}` ``. */
    readonly fontFamily: string;
};

export interface UIKit {
    Button: (props: ButtonProps) => JSX.Element;
    /** A small word in the Develop status bar, as core's own Assess and Proof:
     *  muted, brighter under the pointer and while pressed or expanded, with a hit
     *  box padded past its text that leaves the bar's spacing as it was. Needs
     *  Safelight 3.2.9. */
    StatusButton: (props: StatusButtonProps) => JSX.Element;
    /** A button in the Library toolbar's look, as its own action buttons, lit
     *  with a tint of its own while `active`. Needs Safelight 3.2.9. */
    ToolbarButton: (props: ToolbarButtonProps) => JSX.Element;
    Select: (props: SelectProps) => JSX.Element;
    TextInput: (props: TextInputProps) => JSX.Element;
    /** A field of keywords: each a chip with an ✕, in the look of Preferences ▸
     *  Interface ▸ Chip style, over a text field that suggests from the
     *  keywords you give it. Needs Safelight 3.2.9. */
    KeywordInput: (props: KeywordInputProps) => JSX.Element;
    NumberInput: (props: NumberInputProps) => JSX.Element;
    TextArea: (props: TextAreaProps) => JSX.Element;
    Toggle: (props: ToggleProps) => JSX.Element;
    /** The app's native checkbox, with its label in core's small secondary text,
     *  and a mixed state for a choice that holds for only some of what it
     *  covers. Needs Safelight 3.2.9. */
    Checkbox: (props: CheckboxProps) => JSX.Element;
    /** A row of options, one chosen. It is a radio group: one tab stop, and
     *  from 3.2.10 the arrow keys, Home and End move through the options and
     *  choose, so they never step the photo while an option has focus. */
    SegmentedControl: (props: SegmentedControlProps) => JSX.Element;
    /** A tab strip over a view, the chosen tab underlined in the accent; see
     *  TabsProps. Needs Safelight 3.2.10. */
    Tabs: (props: TabsProps) => JSX.Element;
    /** The eyedropper button, core's icon and the label "Picker". Needs Safelight 3.2.10. */
    PickerButton: (props: PickerButtonProps) => JSX.Element;
    /** A row of colour swatches, one chosen: a radio group like
     *  `SegmentedControl`. Needs Safelight 3.2.10. */
    ColourSwatches: (props: ColourSwatchesProps) => JSX.Element;
    /** A hex colour as a small swatch that shows it at its own opacity and
     *  opens a picker in a popover, with an opacity bar for `alpha`. Needs
     *  Safelight 3.2.10. */
    ColourSwatchPicker: (props: ColourSwatchPickerProps) => JSX.Element;
    /** A coloured marker: a ring in its colour, filled when `filled`, as
     *  `ColourSwatches` and the colour labels draw theirs. Use it for any
     *  coloured dot, so colour stays a thin line beside the photo. Needs
     *  Safelight 3.2.11. */
    ColourMark: (props: ColourMarkProps) => JSX.Element;
    Field: (props: FieldProps) => JSX.Element;
    Section: (props: SectionProps) => JSX.Element | null;
    Card: (props: CardProps) => JSX.Element;
    /** A small label: a 9px pill, or with a `tone` or `onRemove` a chip, such
     *  as a keyword, in the look of Preferences ▸ Interface ▸ Chip style. */
    Badge: (props: BadgeProps) => JSX.Element;
    /** Small text at core's sizes and theme colours, which grows with Larger text.
     *  Needs Safelight 3.2.9. */
    Text: (props: TextProps) => JSX.Element;
    /** A short note inside a panel, such as a warning about the settings above
     *  it: core's small secondary text, selectable, behind a 2px bar in its
     *  tone's colour. For a message about the app rather than the panel, use
     *  `notify`. Needs Safelight 3.2.9. */
    Callout: (props: CalloutProps) => JSX.Element;
    /** A list of `ListRow`s, as an ordered list with 2px between rows. Needs
     *  Safelight 3.2.9. From 3.2.10 it is a grid to the keyboard: one tab stop,
     *  ↑/↓ to the next or previous row (a group's header included), Home and
     *  End to the first and last, ←/→ along a row's switch, main button,
     *  actions and ✕. A focused row keeps those keys from the app, so they
     *  never step the photo; leave them to the List rather than handling them
     *  on the rows. */
    List: (props: ListProps) => JSX.Element;
    /** A row in a panel's list, such as a history step, a preset, a keyword
     *  with its count or a mask layer: one main button holding the label, with
     *  a visibility switch before it, actions and an ✕ after it, and rename in
     *  place. Selected rows take the tint the person picks in Preferences ▸
     *  Interface ▸ Selected row, as core's own lists do. Put it in a `List` or
     *  a `ListGroup`. Needs Safelight 3.2.9. */
    ListRow: (props: ListRowProps) => JSX.Element;
    /** A headed group of rows in a `List`, which folds away under its header
     *  button, with a count at the header's end. Needs Safelight 3.2.9. */
    ListGroup: (props: ListGroupProps) => JSX.Element;
    /** Renders nothing until `delayMs` has passed. */
    ProgressBar: (props: ProgressBarProps) => JSX.Element | null;
    /** An ellipsis whose dots step in turn, for status text of a wait with no known end. */
    LoadingDots: (props: LoadingDotsProps) => JSX.Element;
    /** A breathing block standing in for content still loading, at its expected size. */
    Skeleton: (props: SkeletonProps) => JSX.Element;
    /** True once `active` has stayed true for `ms` (default 300), false the moment it
     *  ends: gate a wait indicator on it so a quick load never flashes one. A hook. */
    useDelayedFlag: (active: boolean, ms?: number) => boolean;
    Stack: (props: StackProps) => JSX.Element;
    Row: (props: RowProps) => JSX.Element;
    tokens: UITokens;
    /** The colour labels' names as core shows them ("Red" … "Purple"), keyed by
     *  label: use them rather than a map of your own. Needs Safelight 3.2.10. */
    labelNames: {
        readonly red: "Red";
        readonly yellow: "Yellow";
        readonly green: "Green";
        readonly blue: "Blue";
        readonly purple: "Purple";
    };
    /** The tokens resolved for canvas drawing, re-rendering once a theme, high
     *  contrast, custom colours or Larger text has rewritten them; the object
     *  keeps its identity until a value changes, so it can be an effect's
     *  dependency. Resolved at the document root. A hook. Needs Safelight 3.2.9. */
    useResolvedTokens: () => ResolvedTokens;
    /** The tokens resolved once, as in force on `el` (the document root by
     *  default), for drawing outside React or under an element that sets its own
     *  variables. Call it again after a theme change. Needs Safelight 3.2.9. */
    resolveTokens: (el?: Element) => ResolvedTokens;
}

export interface DevFolderControlsProps {
    /** Laid out for the Developer Tools tab or a settings dialogue. */
    variant: "tab" | "settings";
}

// src/ui/components/NodeCurveEditor.ts

/** The edit a gesture made, for the history label you commit it under.
 *  Needs Safelight 3.2.9. */
export type NodeCurveEdit = "add" | "move" | "remove" | "flatten";

/** The plot inside the editor's canvas, in its CSS px, with the curve's 0..1
 *  mapped onto it: `x(0)` is the left edge, `y(1)` the top. Needs Safelight
 *  3.2.9. */
export interface NodeCurvePlot {
    left: number;
    top: number;
    width: number;
    height: number;
    x(value: number): number;
    y(value: number): number;
    /** Whether Colour in controls is on. Decorative colour, such as a field of
     *  hues or a tint behind the plot, must follow it and stay plain while it is
     *  off; data colours, such as a histogram or a channel's curve, don't. */
    decorativeColour: boolean;
}

/** How a value 0..1 sits along the plot's axes: `toPlot` maps it to 0..1
 *  across the plot and `fromPlot` maps back. Needs Safelight 3.2.10. */
export interface NodeCurveAxis {
    toPlot(value: number): number;
    fromPlot(position: number): number;
}

/** A line across the plot at an input value. Needs Safelight 3.2.10. */
export interface NodeCurveMarker {
    /** The input, 0..1. */
    x: number;
    /** The line's colour; the curve's by default. */
    color?: string;
    /** Rings the point where the line meets the curve. */
    onCurve?: boolean;
}

export interface NodeCurveEditorCommonProps<N extends CurvePoint> {
    /** The curve's nodes, sorted by x, each in 0..1 on both axes. */
    nodes: readonly N[];
    /** The nodes after a gesture, live while it runs. Fields of your own on a
     *  node come through. */
    onChange(nodes: N[]): void;
    /** A gesture finished: commit one undo step for it. */
    onCommit(edit: NodeCurveEdit): void;
    /** Put the whole curve back; a double-click calls it. */
    onReset?(): void;
    /** The graph's accessible name, such as "Hue curve". */
    label: string;
    /** The curve through the nodes as your stage applies it, drawn across the
     *  plot and used to place a Ctrl+click's node. Core's monotone curve
     *  through the nodes by default. */
    evaluate?(x: number): number;
    /** The y that changes nothing on a flat curve, drawn as a line across the
     *  plot and where Ctrl+right-click puts a node back. Leave it out for a
     *  curve whose identity is the diagonal y = x. */
    baseline?: number;
    /** The curve wraps at x = 1, as a hue axis does: its first and last nodes
     *  also keep `minGap` apart across the wrap. */
    periodic?: boolean;
    /** The least distance in x between two nodes (0.001). */
    minGap?: number;
    /** The fewest nodes a right-click can leave (2). */
    minNodes?: number;
    /** The most nodes the curve takes (20). */
    maxNodes?: number;
    /** How near a node, in px, the pointer picks it (10). */
    hoverRadius?: number;
    /** The plot's height over its width (0.6). */
    aspect?: number;
    /** The curve's colour; the theme's curve colour by default. */
    color?: string;
    /** A CSS `background` for a strip under the plot that names the x axis,
     *  such as a `linear-gradient` of hues; drawn only while Colour in controls
     *  is on, and the strip keeps its place, plain, while it is off. */
    axisGradient?: string;
    /** Draw behind the grid and the curve, such as what the curve does along
     *  its axis. Clipped to the plot. Once it paints, the curve takes a halo
     *  in the panel's surface colour so it stays readable over it. */
    paintBackground?(ctx: CanvasRenderingContext2D, plot: NodeCurvePlot): void;
    /** Draw over the curve and its nodes, such as a picked colour's place on
     *  the axis. */
    paintOverlay?(ctx: CanvasRenderingContext2D, plot: NodeCurvePlot): void;
    /** Both axes drawn through a scale of your own, such as a log scale that
     *  spreads out the shadows. The grid's quarters, the curve, the nodes, the
     *  pointer and `plot.x`/`plot.y` all go through it. Linear by default.
     *  Needs Safelight 3.2.10. */
    axis?: NodeCurveAxis;
    /** The selected node, -1 for none, for a selection you share with controls
     *  of your own: the editor shows it and asks for every change through
     *  `onSelect`. Without it the editor keeps its own. Needs Safelight
     *  3.2.10. */
    selected?: number;
    /** The node the editor would select, -1 for none. Needs Safelight 3.2.10. */
    onSelect?(index: number): void;
    /** The node under the pointer is selected as the pointer moves, and none
     *  off the nodes or once the pointer leaves, unless the graph has the
     *  keyboard focus. Needs Safelight 3.2.10. */
    selectOnHover?: boolean;
    /** A node dragged past a neighbour is taken out, as one `"remove"`, and the
     *  rest of the drag does nothing; the end nodes stop short instead. Needs
     *  Safelight 3.2.10. */
    dragPastRemoves?: boolean;
    /** A right-click or Delete on the first or last node puts it back in its
     *  corner, (0, 0) or (1, 1), as a `"flatten"`, instead of taking it out.
     *  Needs Safelight 3.2.10. */
    endsToCorners?: boolean;
    /** The least distance in x from a neighbour for a node Ctrl+click adds on
     *  the curve (`minGap`). Needs Safelight 3.2.10. */
    addGap?: number;
    /** What one arrow press moves the selected node, Shift ×10 and Ctrl ×0.1.
     *  Without it: 0.01, and 0.05 with Shift. Needs Safelight 3.2.10. */
    keyStep?: number;
    /** Shift+wheel moves the node under the pointer (or the focused graph's
     *  selected node) up by this much a notch, one `"move"` once the notches
     *  stop. Without it the wheel is left to the panel. Needs Safelight
     *  3.2.10. */
    wheelStep?: number;
    /** The selected node as text, shown in the plot's lower right corner.
     *  Needs Safelight 3.2.10. */
    readout?(node: N): string;
    /** Lines across the plot at input values, such as a picked value or the
     *  input under the pointer on the photo. Needs Safelight 3.2.10. */
    markers?: readonly NodeCurveMarker[];
}

/** A node with fields of its own (tangents, say) needs `createNode` to make
 *  the ones a gesture adds; a plain `{ x, y }` node doesn't. Needs Safelight
 *  3.2.9. */
export type NodeCurveEditorProps<N extends CurvePoint = CurvePoint> = NodeCurveEditorCommonProps<N> & (CurvePoint extends N ? {
    createNode?: (x: number, y: number) => N;
} : {
    createNode: (x: number, y: number) => N;
});

/** A controlled editor for a curve through nodes, such as a hue curve or a
 *  noise profile, in the Tone Curve editor's look. Its gestures: drag a point
 *  to move it, drag elsewhere to add one, Ctrl+click to add one on the curve,
 *  right-click to remove one, Ctrl+right-click to put it back on the line,
 *  double-click to reset. With Keyboard canvas editing on (the Accessibility
 *  extension's setting) it is a tab stop: the arrows nudge the selected point
 *  (Shift for larger steps), Page Up and Page Down select, Enter adds and
 *  Delete removes. Needs Safelight 3.2.9. */
declare function NodeCurveEditor<N extends CurvePoint = CurvePoint>(props: NodeCurveEditorProps<N>): JSX.Element;

// src/ui/components/BandCurveEditor.ts

/** The edit a gesture made, for the history label you commit it under: a
 *  drag on the plot, a key's nudge, a band moved along the strip, a typed
 *  value. Needs Safelight 3.2.10. */
export type BandCurveEdit = "pull" | "nudge" | "position" | "type";

/** One curve the editor draws: a value per band. Needs Safelight 3.2.10. */
export interface BandCurve {
    /** One value per band, in the editor's `range`. */
    values: readonly number[];
    /** Its name for screen readers, such as "Red" or "Luma threshold". */
    label: string;
    /** Its colour; the theme's curve colour by default. */
    color?: string;
    /** The curve through `values` at x (0..1) as your stage applies it. It is
     *  called with the curve's own values and with a drag's trial ones, for
     *  the reach it draws. Straight lines between the bands by default. */
    evaluate?(x: number, values: readonly number[]): number;
    /** The value that changes nothing, drawn across the plot while this curve
     *  is the active one. */
    baseline?: number;
    /** With `onActiveChange`, the pointer hovering nearest it or the T key
     *  makes it the active curve. */
    pickable?: boolean;
    /** Shade the area between the curve and its `baseline` (true; the range's
     *  bottom without one), a value (a number) or another curve ({ curve:
     *  index }), faintly in its colour. */
    fill?: boolean | number | {
        curve: number;
    };
    /** The curve as it applies while the editor is at rest (no pointer on it,
     *  no gesture, no focus), such as with a strength setting folded in. Its
     *  band marks hide then, since the values they mark aren't the ones drawn. */
    evaluateAtRest?(x: number): number;
}

/** How a drag on the plot reshapes the active curve. "toward" pulls every
 *  band toward the pointer's height from where the drag began, by `weight`
 *  of its distance from the press (a Gaussian by default), keeping the grab's
 *  distance from the curve. "step" adds each move's rise in range units at
 *  the previous pointer's x (0..1) to the values last handed out; return
 *  null for a step your model can't make. Needs Safelight 3.2.10. */
export type BandPull = {
    kind: "toward";
    weight?: BandWeight;
} | {
    kind: "step";
    step(values: readonly number[], centre: number, delta: number): number[] | null;
};

/** The plot inside the editor's canvas, in its CSS px: `x` maps a position
 *  (0..1) and `y` a value in the editor's range. Needs Safelight 3.2.10. */
export interface BandCurvePlot {
    left: number;
    top: number;
    width: number;
    height: number;
    x(position: number): number;
    y(value: number): number;
    /** Whether Colour in controls is on. Decorative colour, such as a field of
     *  hues or a tint behind the plot, must follow it and stay plain while it is
     *  off; data colours, such as a histogram or a channel's curve, don't. */
    decorativeColour: boolean;
}

/** Words for the plot's edges, such as "coarse" and "fine" across and
 *  "smooth" and "noisy" up and down. Needs Safelight 3.2.10. */
export interface BandCurveLabels {
    top?: string;
    bottom?: string;
    left?: string;
    right?: string;
}

/** A labelled mark on an axis: `at` is a position (0..1) across, or a value
 *  of the range up and down. Needs Safelight 3.2.10. */
export interface BandCurveTick {
    at: number;
    label: string;
}

/** Labels along the plot's top (`x`) and down its right side (`y`), outside
 *  it. Needs Safelight 3.2.10. */
export interface BandCurveTicks {
    x?: readonly BandCurveTick[];
    y?: readonly BandCurveTick[];
}

/** Needs Safelight 3.2.10. */
export interface BandCurveEditorProps {
    /** The graph's accessible name, such as "Noise curve". */
    label: string;
    /** Each band's x in 0..1, ascending, shared by every curve. */
    positions: readonly number[];
    /** Drawn together: the active one in full, with its bands marked, the
     *  others faintly. */
    curves: readonly BandCurve[];
    /** The curve the gestures edit (0). */
    active?: number;
    /** Lets the pointer and the T key choose among the `pickable` curves. */
    onActiveChange?(curve: number): void;
    /** The values at the bottom and top of the plot ([0, 1]). */
    range?: readonly [number, number];
    /** How a drag reshapes the curve: { kind: "toward" } by default. */
    pull?: BandPull;
    /** How far a drag reaches, in plot widths, drawn as a ring on the curve
     *  (1 / the number of bands). */
    radius?: number;
    /** With `onRadiusChange`, the wheel scales `radius` a tenth a notch inside
     *  these bounds ([0.01, 1]); up widens it. */
    radiusBounds?: readonly [number, number];
    onRadiusChange?(radius: number): void;
    /** The active curve's values after a gesture, live while it runs. */
    onChange(values: number[], curve: number): void;
    /** A gesture finished: commit one undo step for it. */
    onCommit(edit: BandCurveEdit, curve: number): void;
    /** Put the curve back; a double-click calls it. */
    onReset?(curve: number): void;
    /** Lets the inner bands move along a strip under the plot; the first and
     *  last stay where they are. */
    onPositionsChange?(positions: number[]): void;
    /** The least distance between two bands' positions (0.001). */
    positionGap?: number;
    /** Each band's name, for the readout and screen readers: "−3 EV". */
    bandLabels?: readonly string[];
    /** A value as the readout and screen readers show it: "+0.40 EV". */
    formatValue?(value: number): string;
    /** A row under the plot naming the band under the pointer (or the
     *  selected one) with its value, which takes a typed value. */
    readout?: boolean;
    labels?: BandCurveLabels;
    /** Numbers along the top and down the right, such as each band's exposure
     *  and the correction's steps; the plot shrinks to make room. */
    ticks?: BandCurveTicks;
    /** A band to ring in the hot ring, such as the one a pointer on the photo
     *  would change. */
    highlight?: number;
    /** The plot's height over its width (0.6). */
    aspect?: number;
    /** Draw behind the grid and curves, clipped to the plot, such as a
     *  histogram. Once it paints, the curves take a halo in the panel's surface
     *  colour so they stay readable over it. */
    paintBackground?(ctx: CanvasRenderingContext2D, plot: BandCurvePlot): void;
    /** Draw over the curves and their marks, such as a picked value's place. */
    paintOverlay?(ctx: CanvasRenderingContext2D, plot: BandCurvePlot): void;
    /** Tooltip; a list of the gestures by default. */
    title?: string;
    /** Dimmed, with the pointer, wheel and keys ignored. */
    disabled?: boolean;
}

/** Curves over fixed bands, shaped by a pull rather than node by node: the
 *  profile editors of noise and wavelet tools and exposure equalizers. Drag
 *  on the plot to pull the active curve toward the pointer (the ring shows
 *  how far it reaches; the wheel sets that), drag in the strip under it to
 *  move a band, double-click to reset. With Keyboard canvas editing on it is
 *  a tab stop: Up and Down nudge the selected band (Shift for larger steps),
 *  Left and Right select another (or move it, when the bands move), Page Up
 *  and Page Down, Home and End select, and T switches the curve. Needs
 *  Safelight 3.2.10. */
declare function BandCurveEditor(props: BandCurveEditorProps): JSX.Element;

// src/ui/components/ColourWheel.ts

/** A wheel's place: hue in degrees, 0 to 360, saturation in percent. */
export interface ColourWheelValue {
    hue: number;
    saturation: number;
}

/** A slider under the wheel. Needs Safelight 3.2.10. */
export interface ColourWheelLevel {
    /** Its name after the wheel's, for the tooltip and screen readers:
     *  "brightness" names a Shadows wheel's slider "Shadows brightness". */
    label: string;
    value: number;
    min?: number;
    max?: number;
    step?: number;
    /** Double-clicking the track resets to this. */
    defaultValue?: number;
    onChange(value: number): void;
    onCommit?(): void;
}

export interface ColourWheelProps {
    /** Shown over the wheel, and names its disc, fields and slider, such as
     *  "Shadows". */
    label: string;
    /** Degrees, 0 to 360: 0 points right and hue runs clockwise, 90 down. */
    hue: number;
    /** Percent, 0 at the centre to 100 at the rim. */
    saturation: number;
    /** Live while a drag lasts, and once for each key or typed value. */
    onChange(value: ColourWheelValue): void;
    /** A gesture ended: commit one undo step. A click waits a double-click's
     *  time first, so the double-click's reset stands as one step in its
     *  place; a key press, the pointer leaving the wheel or another wheel's
     *  press ends the wait at once. */
    onCommit?(): void;
    /** Where a double-click puts the puck. The centre by default. */
    defaultValue?: ColourWheelValue;
    /** The lightness, in percent, the disc's colours are drawn at. Default 50. */
    lightness?: number;
    /** The colour to show for hue, saturation and lightness, display sRGB 0 to
     *  1, as ColourField takes it. Default: HSL. */
    toRgb?(hue: number, saturation: number, lightness: number): Rgb;
    /** A slider under the wheel, such as its brightness. */
    level?: ColourWheelLevel;
    /** The widest the disc draws, in CSS px. It fills its column by default,
     *  and shrinks with a narrower one either way. */
    maxSize?: number;
    /** Leave out the hue and saturation fields. */
    hideValue?: boolean;
    /** Tooltip on the wheel's label. The disc keeps its own gesture hint, and
     *  each field names itself. */
    title?: string;
}

/** A hue and saturation wheel. Drag or click to set the colour, with Shift
 *  for fine control; double-click to reset; the arrows step hue (Left and
 *  Right) and saturation (Up and Down), 10 with Shift. Needs Safelight 3.2.10. */
declare function ColourWheel(props: ColourWheelProps): import("react").JSX.Element;

// src/ui/components/ColourPlane.ts

/** A point on the plane. Needs Safelight 3.2.10. */
export interface ColourPlanePoint {
    /** Its name for screen readers, such as "Shadows". */
    label: string;
    /** From -extent at the left to +extent at the right. */
    x: number;
    /** From -extent at the bottom to +extent at the top. */
    y: number;
    /** "light" or "dark" for a point whose brightness means something, such
     *  as a highlight and a shadow tint; the theme's marker face otherwise. */
    tone?: "light" | "dark";
}

export interface ColourPlaneProps {
    /** The board's accessible name, such as "Colour board". */
    label: string;
    /** Later points draw over earlier ones and win a tie when picked. */
    points: readonly ColourPlanePoint[];
    /** Both axes run from -extent to +extent. */
    extent: number;
    /** The colour of the cell at `u` from 0 at the left to 1 at the right and
     *  `v` from 0 at the bottom to 1 at the top, ends included: display sRGB
     *  0 to 1. */
    colour(u: number, v: number): Rgb;
    /** Cells along each side. Default 8. */
    cells?: number;
    /** A line joins the points in order. */
    joined?: boolean;
    /** How near, in plane units, the pointer picks a point. Default extent / 8. */
    pickRadius?: number;
    /** One arrow key's move, in plane units; Shift moves 10 times as far and
     *  Ctrl a tenth. Default extent / 80. */
    keyStep?: number;
    /** Live while a drag lasts, and once for each key. Points come clamped to
     *  the plane; snap them to a step of your own if you keep one. */
    onChange(index: number, point: {
        x: number;
        y: number;
    }): void;
    /** A drag ended, or a run of keys: commit one undo step. */
    onCommit?(): void;
    /** A double-click: `index` is the picked point, or null with none picked. */
    onReset?(index: number | null): void;
    /** Tooltip for the board, such as what its points set. */
    title?: string;
}

/** A board of colours with points to drag. Hover picks the point under the
 *  pointer and a drag moves it; double-click resets it (or everything, with
 *  none picked); the arrows nudge the picked point, Page Up and Page Down pick
 *  the next and previous. Needs Safelight 3.2.10. */
declare function ColourPlane(props: ColourPlaneProps): import("react").JSX.Element;

// src/ui/components/Rating.ts

export interface RatingProps {
    value: number;
    onChange?: (rating: number) => void;
    size?: "sm" | "md";
}

declare function Rating({ value, onChange, size }: RatingProps): import("react").JSX.Element;

// src/modules/export/ResolutionControl.ts

declare const VARIANTS: {
    panel: {
        container: string;
        input: string;
        chip: (active: boolean) => string;
    };
    preferences: {
        container: string;
        input: string;
        chip: (active: boolean) => string;
    };
};

export interface ResolutionControlProps {
    value: number | null;
    onChange: (v: number | null) => void;
    variant: keyof typeof VARIANTS;
    /** Tooltip over the preset chips and the custom field. Needs Safelight
     *  3.2.9. */
    title?: string;
}

declare function ResolutionControl({ value, onChange, variant, title }: ResolutionControlProps): import("react").JSX.Element;

// src/ui/components/VirtualGrid.ts

/** The grid's client box: its size inside the scrollbar. */
export interface VirtualGridViewport {
    width: number;
    height: number;
}

/** A cell's extent in pixels, or one worked out from the viewport, such as a
 *  square thumbnail as tall as a strip. */
export type VirtualGridCellSize = number | ((viewport: VirtualGridViewport) => number);

export interface VirtualGridProps<T> {
    /** What the cells draw. A vertical grid given the list useVisiblePhotos
     *  returned draws a heading over each of the Library's groups; a copy of the
     *  list has none. Headings need Safelight 3.3.1. */
    items: T[];
    /** "vertical" (the default) fills rows across and scrolls down. "horizontal"
     *  fills columns downward and scrolls across, for a strip in a bottom rail,
     *  and a vertical wheel scrolls it across. Needs Safelight 3.2.9. */
    direction?: "vertical" | "horizontal";
    /** Cell width in pixels (ignored when a vertical grid has columns=1 — cells
     *  stretch to fill). A function needs Safelight 3.2.9. */
    cellWidth?: VirtualGridCellSize;
    /** Cell height in pixels. A function needs Safelight 3.2.9. */
    cellHeight: VirtualGridCellSize;
    /** Gap between cells in pixels. */
    gap?: number;
    /** Padding around the grid in pixels. */
    padding?: number;
    /** Fixed column count of a vertical grid. When omitted, columns are calculated from container width. */
    columns?: number;
    /** Fixed row count of a horizontal grid. When omitted, as many rows as fit
     *  the container's height. Needs Safelight 3.2.9. */
    rows?: number;
    /** Rows (columns, in a horizontal grid) of extra cells to render either side of the viewport. */
    overscan?: number;
    /** Render a single cell. The wrapper handles positioning. `cell` is its size
     *  in pixels, for a cell drawn at a size, such as a Thumbnail (3.2.9). */
    renderCell: (item: T, index: number, cell: {
        width: number;
        height: number;
    }) => React.ReactNode;
    /** Stable key extractor. */
    getKey: (item: T) => string;
    /** Index to keep visible (keyboard navigation). Scrolls into view when it changes. */
    scrollToIndex?: number;
    /** Notified whenever a vertical grid's computed column count changes (for row-wise nav). */
    onColumnsChange?: (columns: number) => void;
    /** Click on the scroll container (e.g. empty space between/around cells). */
    onClick?: (e: React.MouseEvent) => void;
    className?: string;
    /** ARIA role of the scroll container: "listbox" when the cells are photos, each
     *  an option. Its arrow and paging keys stay the app's, which move the active
     *  photo, from the grid and its group headings too (3.3.1). */
    role?: "listbox";
    "aria-label"?: string;
}

declare function VirtualGrid<T>({ items, direction, cellWidth: cellWidthProp, cellHeight: cellHeightProp, gap, padding, columns: fixedColumns, rows: fixedRows, overscan, renderCell, getKey, scrollToIndex, onColumnsChange, onClick, className, role, "aria-label": ariaLabel, }: VirtualGridProps<T>): import("react").JSX.Element;

// src/ui/ZoomControls.ts

declare function ZoomControls({ zoom, onChange, }: {
    zoom: number | null;
    onChange: (zoom: number | null) => void;
}): import("react").JSX.Element;

// src/ui/components/PickerIcon.ts

export interface PickerIconProps {
    size?: number;
}

declare function PickerIcon({ size }: PickerIconProps): import("react").JSX.Element;

// src/ui/components/AutoButton.ts

export interface AutoButtonProps {
    onClick: () => void;
    disabled?: boolean;
    title?: string;
}

declare function AutoButton({ onClick, disabled, title }: AutoButtonProps): import("react").JSX.Element;

// src/ui/components/ThumbnailBadge.ts

export interface ThumbnailBadgeProps2 {
    children: ReactNode;
    /** The tooltip, and the name a screen reader gives the badge. */
    title?: string;
    /** Keeps its size in a cell too small for every badge: Safelight's own
     *  marks. Without it a badge narrows to fit, its text cut with an ellipsis. */
    fixed?: boolean;
    /** A shorter label ("E" for "Edited"), shown in place of `children` while
     *  the thumbnail's badge row is too narrow for every badge's full label,
     *  before any is cut with an ellipsis. `title` stays the tooltip. Needs
     *  Safelight 3.2.10. */
    short?: string;
}

/** A small marker on a thumbnail, with the look of the flag and keyword badges:
 *  edited, the file type, or a badge an extension registers (api.registerThumbnailBadge). */
declare function ThumbnailBadge({ children, title, fixed, short }: ThumbnailBadgeProps2): import("react").JSX.Element;

// src/ui/components/ShortcutField.ts

export interface ShortcutFieldProps {
    /** A built-in action's id, or one an extension registered. */
    actionId: string;
}

declare function ShortcutField({ actionId }: ShortcutFieldProps): import("react").JSX.Element;

// src/ui/components/LayoutExtensionsEditor.ts

declare function LayoutExtensionsEditor({ layoutId }: {
    layoutId: string;
}): import("react").JSX.Element | null;

// src/ui/components/WorkspaceLockEditor.ts

declare function WorkspaceLockEditor({ layoutId }: {
    layoutId: string;
}): import("react").JSX.Element | null;

// src/ui/components/Dialog.ts

export interface DialogCommonProps {
    /** Called on Esc, a press outside the card (unless `dismissOnBackdrop` is
     *  false) and wherever you close it yourself, such as a Cancel button. */
    onClose: () => void;
    /** The dialogue's main action, run by Enter unless a button, an open
     *  dropdown or a multi-line field has the key. A closed dropdown leaves it. */
    onSubmit?: () => void;
    /** Classes added to the card, a column of the title, the body and the footer. */
    className?: string;
    /** The card's width in CSS pixels, 360 by default; never wider than 90% of
     *  the window. */
    width?: number;
    /** The buttons under the body, at its right and behind a divider, as core's
     *  dialogues set Cancel and their main action. */
    footer?: ReactNode;
    /** False keeps the dialogue open on a press outside the card, for one whose
     *  work a stray click shouldn't throw away; Esc and your own buttons still
     *  close it. True by default. */
    dismissOnBackdrop?: boolean;
    children: ReactNode;
}

/** Core's dialogue card. Give a `title`, set as core's dialogue headings are
 *  and naming the dialogue, with the body under it scrolling when it runs
 *  taller than the window; or lay the card out yourself and name it with
 *  `labelledBy`, the id of your own visible heading. */
export type DialogProps = DialogCommonProps & ({
    title: ReactNode;
    labelledBy?: undefined;
} | {
    title?: undefined;
    labelledBy: string;
});

declare function Dialog({ title, labelledBy, onClose, onSubmit, className, width, footer, dismissOnBackdrop, children, }: DialogProps): import("react").ReactPortal;

// src/ui/components/Popover.ts

/** The side of the anchor the card opens on, and the anchor edge it lines up
 *  with: `start` its left edge, `end` its right. */
export type PopoverPlacement = "top-start" | "top-end" | "bottom-start" | "bottom-end";

export interface PopoverProps {
    /** Shows the card while true. */
    open: boolean;
    /** Called on Esc and on a press outside the card and its anchor. */
    onClose: () => void;
    /** The card's accessible name, such as "Focus mask options". */
    ariaLabel: string;
    /** The element the card opens against, usually the wrapper around its
     *  trigger or the trigger itself. A press on it leaves the card to the
     *  trigger's own toggle. Defaults to the element the Popover is rendered
     *  in. */
    anchor?: RefObject<HTMLElement | null>;
    /** Where the card opens; `bottom-start` by default. It flips to the other
     *  side when its own lacks the room, and keeps inside the window's edges. */
    placement?: PopoverPlacement;
    /** The card's width in CSS pixels, 240 by default; never wider than the
     *  window. */
    width?: number;
    children: ReactNode;
}

/** A small card of controls opened from a button, on the menu surface, placed
 *  against its anchor. Needs Safelight 3.2.9. */
declare function Popover(props: PopoverProps): import("react").JSX.Element | null;

// src/ui/components/CanvasNotice.ts

/** A button on a canvas notice. Needs Safelight 3.2.9. */
export interface CanvasNoticeAction {
    /** The button's text: a short verb, such as "Turn on". */
    label: string;
    /** Called on a click. The notice stays until whoever renders it stops. */
    run(): void;
    /** The button's tooltip. */
    title?: string;
}

/** Needs Safelight 3.2.9. */
export interface CanvasNoticeProps {
    /** The message: a sentence or two about the open photo. */
    children: ReactNode;
    /** Buttons after the message, in order. */
    actions?: readonly CanvasNoticeAction[];
    /** Puts a × at the end, which calls this. Stop rendering the notice in it. */
    onDismiss?(): void;
    /** `status` (the default) is announced politely; `alert`, for something
     *  that stops the edit being kept, at once. */
    role?: "status" | "alert";
}

/** A short word about the open photo over the Develop canvas, stacked with
 *  core's own. Needs Safelight 3.2.9. */
declare function CanvasNotice(props: CanvasNoticeProps): import("react").JSX.Element | null;

// src/ui/components/Menu.ts

export interface MenuItemProps {
    /** A setting's or a choice's state, shown as a tick and announced as
     *  checked or not. Leave it out for an action, such as "Manage layouts…". */
    checked?: boolean;
    /** With `checked`: one of a set of choices, announced as a radio item rather
     *  than an on/off setting. Needs Safelight 3.2.12. */
    radio?: boolean;
    /** A small glyph before the label (about 14 px); decorative, so the label
     *  alone names the item. Needs Safelight 3.2.12. */
    icon?: ReactNode;
    /** Highlight in the danger colour, for an item that removes something.
     *  Needs Safelight 3.2.12. */
    danger?: boolean;
    /** Greyed out and skipped by the arrow keys; `title` can say why.
     *  Needs Safelight 3.2.12. */
    disabled?: boolean;
    title?: string;
    /** Muted text at the row's end, such as the item's shortcut. */
    hint?: ReactNode;
    onClick(): void;
    children: ReactNode;
}

export interface MenuLabelProps {
    /** For a group's `aria-labelledby`. */
    id?: string;
    children: ReactNode;
}

export interface MenuNameFieldProps {
    /** The field's placeholder and its accessible name, such as "Workspace name". */
    placeholder: string;
    /** The text it starts with, such as the current name for a rename. */
    defaultValue?: string;
    /** Called on Enter with the name trimmed; never with an empty one. */
    onSubmit(name: string): void;
    /** Called on Escape, and when focus leaves the field without a save. */
    onCancel(): void;
}

/** A row of a menu: a tick column, an optional icon, the label cut with an
 *  ellipsis, and an optional hint at the end. */
declare function MenuItem({ checked, radio, icon, danger, disabled, title, hint, onClick, children }: MenuItemProps): import("react").JSX.Element;

/** A heading over a group of menu items. */
declare function MenuLabel({ id, children }: MenuLabelProps): import("react").JSX.Element;

/** A divider between groups of menu items. */
declare function MenuSeparator(): import("react").JSX.Element;

/** A text field in place of a menu item, for naming what the item creates. */
declare function MenuNameField({ placeholder, defaultValue, onSubmit, onCancel }: MenuNameFieldProps): import("react").JSX.Element;

// src/ui/components/ConfirmDialog.ts

export interface ConfirmDialogOptions {
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    /** "danger" paints the confirm button in the destructive red and opens with
     *  Cancel focused — reserve it for actions that destroy data (deleting files,
     *  irreversible removals). */
    variant?: "default" | "danger";
}

export type AlertDialogOptions = Pick<ConfirmDialogOptions, "title" | "message" | "confirmLabel">;

/** One button of a choiceDialog, and the answer it gives. */
export interface DialogChoice<T extends string> {
    value: T;
    label: string;
    /** Paints the button in the destructive red, as confirmDialog's danger
     *  variant does, and opens the dialogue with Cancel focused. Keep it for a
     *  choice that destroys data. Needs Safelight 3.2.10. */
    danger?: boolean;
}

export interface ChoiceDialogOptions<T extends string> extends Pick<ConfirmDialogOptions, "title" | "message" | "cancelLabel"> {
    /** The buttons after Cancel, in order; the last is the default. */
    choices: readonly DialogChoice<T>[];
}

declare function confirmDialog(options: ConfirmDialogOptions): Promise<boolean>;

/** Ask the person to pick one of several answers; null when they cancel. */
declare function choiceDialog<T extends string>(options: ChoiceDialogOptions<T>): Promise<T | null>;

declare function alertDialog(options: AlertDialogOptions): Promise<void>;

// src/extensions/dialog-host.ts

/** What `api.ui.openDialog` hands the component it mounts. */
export interface DialogContentProps {
    /** Takes the dialogue down: call it from the Dialog's `onClose` and once
     *  its work is done. */
    close(): void;
}

// src/state/notification-store.ts

export type NoticeTone = "info" | "success" | "warning" | "error";

export interface NoticeAction {
    /** The button's text: a short verb, such as "Browse importers". */
    label: string;
    /** Called on a click, after the notice is taken down. Needs Safelight 3.2.9. */
    run(): void;
}

export interface NoticeOptions {
    message: string;
    /** info and success go by themselves unless they carry an action; warning
     *  and error stay until dismissed. */
    tone?: NoticeTone;
    /** 0..1 while a run is under way, which keeps the notice up; null for none. */
    progress?: number | null;
    /** A button beside the message. It keeps the notice up until it is used or
     *  dismissed, and using it takes the notice down; null for none. Needs
     *  Safelight 3.2.9. */
    action?: NoticeAction | null;
    /** The notice is about the open project (a merge, a branch switch): it is
     *  taken down when the project is closed or another opened. Needs Safelight
     *  3.2.10. */
    project?: boolean;
}

export interface NoticeHandle {
    update(next: Partial<NoticeOptions>): void;
    close(): void;
}

// src/ui/components/ColourField.ts

/** The channels a field has: always hue, saturation and lightness when given. */
export interface ColourValue {
    hue: number;
    saturation?: number;
    lightness?: number;
}

export interface ColourFieldProps {
    label: string;
    /** Degrees, 0 to 360. */
    hue: number;
    /** Percent, 0 to 100. Leave it out for a hue-only field. */
    saturation?: number;
    /** Percent, 0 to 100. Give it for a field that also sets lightness. */
    lightness?: number;
    /** Live while a drag lasts, and once for a key, hex or pick; carries the
     *  field's channels only. */
    onChange(value: ColourValue): void;
    /** A drag ended, or a key, hex or pick changed the colour. */
    onCommit?(): void;
    /** The colour to show for hue, saturation and lightness (a missing channel
     *  comes as 100 and 50), display sRGB 0 to 1. Default: HSL. */
    toRgb?(hue: number, saturation: number, lightness: number): Rgb;
    /** A typed or picked colour (display sRGB 0 to 1) in the field's channels.
     *  Default: HSL. */
    fromRgb?(rgb: Rgb): Hsl;
    /** The eyedropper. `true` (the default) takes the colour the view shows;
     *  `{ paramBag }` samples a capture with that bag merged over the photo's,
     *  to leave the extension's own effect out; `false` hides it. */
    pick?: boolean | {
        paramBag: Record<string, unknown>;
    };
    /** The swatch's tooltip. */
    title?: string;
}

// src/ui/track-gradients.ts

/** An extension's colour model: hue in degrees, saturation and lightness in
 *  percent, to display sRGB 0 to 1. ColourField takes the same function. */
export type TrackColourModel = (hue: number, saturation: number, lightness: number) => Rgb;

export interface HueTrackOptions {
    /** Percent, 0 to 100. Default 100. */
    saturation?: number;
    /** Percent, 0 to 100. Default 50. */
    lightness?: number;
    /** The hue at the track's left end, in degrees. Default 0. */
    from?: number;
    /** The hue at the track's right end, in degrees. Default 360. */
    to?: number;
    /** How many colours the track is drawn from, ends included. Default 13. */
    stops?: number;
    /** Default: HSL. */
    toRgb?: TrackColourModel;
}

export interface SaturationTrackOptions {
    /** Percent, 0 to 100. Default 50. */
    lightness?: number;
    /** The colour at the left end in place of the model's saturation 0, such
     *  as a dark grey; the track blends from it to the full hue. */
    neutral?: Rgb;
    /** How many colours the track is drawn from, ends included. Default 11. */
    stops?: number;
    /** Default: HSL. */
    toRgb?: TrackColourModel;
}

export interface LightnessTrackOptions {
    /** Percent, 0 to 100. Default 100. */
    saturation?: number;
    /** How many colours the track is drawn from, ends included. Default 11. */
    stops?: number;
    /** Default: HSL. */
    toRgb?: TrackColourModel;
}

/** A colour on a track: evenly spaced among its neighbours, or `at` a place
 *  along it, 0 to 1. */
export type TrackStop = Rgb | {
    colour: Rgb;
    at: number;
};

/** CSS `linear-gradient`s for slider tracks, drawn as core's own colour bars
 *  draw them. Needs Safelight 3.2.10. */
export interface TrackGradients {
    /** The hue wheel, left to right, at one saturation and lightness. */
    hue(options?: HueTrackOptions): string;
    /** One hue from no saturation to full. `hue` in degrees. */
    saturation(hue: number, options?: SaturationTrackOptions): string;
    /** One hue from black, through the colour, to white. `hue` in degrees. */
    lightness(hue: number, options?: LightnessTrackOptions): string;
    /** `colour(t)` for t from 0 at the left to 1 at the right, at `stops`
     *  evenly spaced places (default 13), for a track a single model can't draw. */
    sample(colour: (t: number) => Rgb, stops?: number): string;
    /** The colours given, left to right. */
    stops(colours: readonly TrackStop[]): string;
    /** Each colour a hard-edged band of equal width, left to right. */
    bands(colours: readonly Rgb[]): string;
}

// src/state/presets-store.ts

export interface Preset {
    id: string;
    name: string;
    /** Optional group/folder name. Presets without a group render ungrouped. */
    group?: string;
    /** Only the adjustments this preset carries. Applying merges these over the
     *  photo's current params (Lightroom-style partial presets), so a preset can
     *  hold as little as a single slider. Older full-snapshot presets simply carry
     *  every key. */
    params: Partial<DevelopParams>;
    /** Extension-contributed processing-stage params (e.g. denoise), keyed by
     *  qualified key. Stored whole; merged over the photo's current bag on apply.
     *  Absent on older presets and on file-imported presets. */
    paramBag?: Record<string, unknown>;
}

export interface PresetsState {
    presets: Preset[];
    /** Returns false, leaving the list unchanged, when the preset couldn't be saved
     *  (storage full): it would otherwise vanish on the next launch. */
    add: (name: string, params: Partial<DevelopParams>, group?: string, paramBag?: Record<string, unknown>) => boolean;
    /** Replace an existing preset's params/group in place (keeps id, name, position).
     *  Returns false, leaving the preset as it was, when the change couldn't be saved. */
    update: (id: string, params: Partial<DevelopParams>, group?: string, paramBag?: Record<string, unknown>) => boolean;
    /** Rename a preset, leaving its params/group/position untouched. */
    rename: (id: string, name: string) => void;
    /** Move a preset to another group (empty/undefined clears it to ungrouped). */
    setGroup: (id: string, group?: string) => void;
    remove: (id: string) => void;
}

declare const usePresetsStore: import("zustand").UseBoundStore<import("zustand").StoreApi<PresetsState>>;

// src/state/keybindings-store.ts

/** Maps action id → combo. Only overrides are stored. */
declare const useKeybindings: import("zustand").UseBoundStore<import("zustand").StoreApi<{
    overrides: Record<string, string>;
}>>;

// src/extensions/api/registry.ts

export interface RegisteredPanel extends PanelContribution {
    extensionId: string;
}

export interface RegisteredTheme extends ThemeContribution {
    extensionId: string;
}

export interface RegisteredIcon extends SliderIconContribution {
    extensionId: string;
}

export interface RegisteredLayout extends LayoutContribution {
    extensionId: string;
}

export interface RegisteredSettings extends SettingsContribution {
    extensionId: string;
}

export interface RegisteredPipeline extends PipelineContribution {
    extensionId: string;
}

export interface RegisteredExportProcessor extends ExportProcessorContribution {
    extensionId: string;
    /** Insertion index; processors run in registration order. */
    order: number;
}

export interface RegisteredFilenameTemplate extends FilenameTemplateContribution {
    extensionId: string;
}

export interface RegisteredProcessingStage extends ProcessingStageContribution {
    extensionId: string;
}

export interface RegisteredCatalogHooks extends CatalogHooksContribution {
    extensionId: string;
}

export interface RegisteredPresetImporter extends PresetImporterContribution {
    extensionId: string;
}

export interface RegisteredGridFilter extends GridFilterContribution {
    extensionId: string;
}

export interface RegisteredGridMenuItem extends GridMenuItemContribution {
    extensionId: string;
}

export interface RegisteredSlot extends SlotContribution {
    extensionId: string;
}

export interface RegisteredPanelHeaderAccessory extends PanelHeaderAccessoryContribution {
    extensionId: string;
}

export interface RegisteredLibraryGrouping extends LibraryGroupingContribution {
    extensionId: string;
}

export interface RegisteredLibrarySort extends LibrarySortContribution {
    extensionId: string;
}

export interface RegisteredThumbnailBadge extends ThumbnailBadgeContribution {
    extensionId: string;
}

export interface RegisteredThumbnailFinisher extends ThumbnailFinisherContribution {
    extensionId: string;
}

export interface RegisteredLayerMaker extends LayerMaker {
    extensionId: string;
}

export interface RegisteredStylesheet extends StylesheetContribution {
    extensionId: string;
}

export interface RegisteredModule extends ModuleContribution {
    extensionId: string;
}

export interface RegisteredTopBarButton extends TopBarButtonContribution {
    extensionId: string;
}

export interface RegisteredWindow extends WindowContribution {
    extensionId: string;
}

export interface RegisteredLayoutMenu extends LayoutMenuContribution {
    extensionId: string;
}

/** A console command as the registry holds it, keyed by its name (`id`). */
export interface RegisteredCommandEntry extends CommandContribution {
    id: string;
    extensionId: string;
}

export interface RegistryState {
    panels: Record<string, RegisteredPanel>;
    themes: Record<string, RegisteredTheme>;
    sliderIcons: Record<string, RegisteredIcon>;
    layouts: Record<string, RegisteredLayout>;
    /** Keyed by extension id — one settings dialogue per extension. */
    settings: Record<string, RegisteredSettings>;
    pipelines: Record<string, RegisteredPipeline>;
    exportProcessors: Record<string, RegisteredExportProcessor>;
    filenameTemplates: Record<string, RegisteredFilenameTemplate>;
    processingStages: Record<string, RegisteredProcessingStage>;
    /** Keyed by contribution id. */
    catalogHooks: Record<string, RegisteredCatalogHooks>;
    presetImporters: Record<string, RegisteredPresetImporter>;
    /** Keyed by contribution id. Extra predicates that narrow the Library grid. */
    gridFilters: Record<string, RegisteredGridFilter>;
    /** Keyed by contribution id. Extra items appended to the grid's right-click menu. */
    gridMenuItems: Record<string, RegisteredGridMenuItem>;
    /** Keyed by contribution id. Components mounted into named core UI slots. */
    slots: Record<string, RegisteredSlot>;
    /** Keyed by contribution id. Controls rendered in every panel's dock header. */
    panelHeaderAccessories: Record<string, RegisteredPanelHeaderAccessory>;
    /** Keyed by contribution id. Extra Library sort orders. */
    librarySorts: Record<string, RegisteredLibrarySort>;
    /** Keyed by contribution id. Ways to group the Library's photos. Needs
     *  Safelight 3.3.1. */
    libraryGroupings: Record<string, RegisteredLibraryGrouping>;
    /** Keyed by contribution id. Badges drawn on grid and Filmstrip thumbnails. */
    thumbnailBadges: Record<string, RegisteredThumbnailBadge>;
    /** Keyed by contribution id, in registration order. Steps run on the
     *  thumbnails of the photos they name. */
    thumbnailFinishers: Record<string, RegisteredThumbnailFinisher>;
    /** Keyed by extension. How each makes its pixel layers again. */
    layerMakers: Record<string, RegisteredLayerMaker>;
    /** Keyed by contribution id, in registration order. CSS applied to every
     *  window after the core styles. */
    stylesheets: Record<string, RegisteredStylesheet>;
    /** Keyed by module id. Top-level modules, Library and Develop among them. */
    modules: Record<string, RegisteredModule>;
    /** Keyed by command name. Console commands (api.commands). */
    commands: Record<string, RegisteredCommandEntry>;
    /** Keyed by contribution id. Icon buttons in the main window's top bar.
     *  Needs Safelight 3.2.6. */
    topBarButtons: Record<string, RegisteredTopBarButton>;
    /** Keyed by contribution id. Window-style pop-ups (api.registerWindow).
     *  Needs Safelight 3.2.6. */
    windows: Record<string, RegisteredWindow>;
    /** Keyed by contribution id. Sections in the Layout menu
     *  (api.registerLayoutMenu). Needs Safelight 3.2.6. */
    layoutMenus: Record<string, RegisteredLayoutMenu>;
}

/** A stage uniform another extension contributed, as api.params lists it. */
export interface ParamDescriptor {
    qualifiedKey: string;
    localKey: string;
    stageId: string;
    /** Human-facing name of the owning stage (ProcessingStageContribution.name). */
    stageName: string;
    extensionId: string;
    /** Human-facing name of the owning extension (its manifest name). */
    extensionName: string;
    glslType: GlslType;
    /** UniformDeclaration.length: the uniform is an array of this many, its value a flat number array. */
    length?: number;
    default: number | number[] | boolean;
    range?: {
        min: number;
        max: number;
        step?: number;
    };
    label?: string;
    /** The extension works this value out for each photo (UniformDeclaration.computed),
     *  so it is never an edit: Copy Settings and presets leave it out, and a tool
     *  that blends or copies looks should too. Needs Safelight 3.2.9. */
    computed: boolean;
    /** UniformDeclaration.display: how the value reads to the person. Show it
     *  with api.params.format. Needs Safelight 3.2.10. */
    display?: ParamDisplay;
}

// src/ui/preferences/fields.ts

/** A field wrapper is visible when there's no active search, or its text matches it.
 *  Exported so extension-contributed settings sections (e.g. Accessibility)
 *  can reuse the same search-aware field primitives. */
declare function useFieldVisible(label: string, hint?: string): boolean;

declare function Field({ label, hint, children, }: {
    label: string;
    hint?: string;
    children: React.ReactNode;
}): import("react").JSX.Element | null;

declare function ToggleField({ label, hint, title, checked, onChange, }: {
    label: string;
    hint?: string;
    /** A tooltip, for a setting explained on hover rather than under it. */
    title?: string;
    checked: boolean;
    onChange: (v: boolean) => void;
}): import("react").JSX.Element | null;

declare function OptionRow<T extends string | number>({ value, options, onChange, }: {
    value: T;
    options: {
        value: T;
        label: string;
        title?: string;
    }[];
    onChange: (v: T) => void;
}): import("react").JSX.Element;

// src/extensions/develop-host.ts

export interface OverlayRect {
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface OverlayPoint {
    x: number;
    y: number;
}

export interface DevelopOverlayState {
    /** Where the displayed image pixels sit on screen, in Develop-canvas-local
     *  coords. In a zoomed (ROI) view this is the visible window. Use it to align
     *  a captured "before" frame. Null until the first frame lays out. */
    rect: OverlayRect | null;
    /** Where the FULL image sits in the same coords (extends past the frame when
     *  zoomed) — the frame for the mapping helpers below. Null until first layout. */
    imageRect: OverlayRect | null;
    /** Bumped whenever the view geometry changes (zoom, pan, fit, resize, photo
     *  switch). An overlay watches this to re-grab a `captureFrame` aligned to the
     *  new view. */
    nonce: number;
    /** Source-UV (0..1 of the original image) -> screen point, in Develop-canvas
     *  coords. Accounts for zoom, pan, crop, and straighten/perspective — the same
     *  mapping the built-in mask/heal overlays use, so interactive marks anchored
     *  to the image stay correct at any zoom. Null until first layout. */
    toScreen: ((u: number, v: number) => OverlayPoint) | null;
    /** Screen point (Develop-canvas coords) -> source-UV. Inverse of toScreen. */
    toImage: ((x: number, y: number) => OverlayPoint) | null;
    /** A source-UV radius (fraction of image height) -> on-screen pixels. */
    radiusToScreen: ((r: number) => number) | null;
    /** On-screen pixels -> source-UV radius (fraction of image height). */
    radiusToImage: ((px: number) => number) | null;
    /** The region of the transformed image the frame shows (x, y, width,
     *  height, 0 to 1 of the image): the crop, or crop mode's wider view. Null
     *  until first layout. Needs Safelight 3.2.0. */
    region: CropRect | null;
    /** The decoded image's width over its height. Needs Safelight 3.2.0. */
    imageAspect: number;
    /** The device pixels a pixel of the view's whole frame (the pixels
     *  captureRegion draws in) spans at Develop's 100 %. 1, except with Dynamic
     *  render resolution on a RAW whose decoded size is larger than the source
     *  Develop holds, where zoom is measured in the photo's own pixels: the
     *  decoded width over the source's. Needs Safelight 3.2.7. */
    zoomScale: number;
}

// src/modules/develop/panel-bypass.ts

/** An edit as the develop store holds it. */
export interface PanelEdit {
    params: DevelopParams;
    paramBag: Record<string, unknown>;
}

/** What switching panels off made of an edit. */
export interface PanelsSwitchedOff {
    /** The edit with the panels' settings at their defaults and their extension
     *  values dropped. The very `params` or `paramBag` given when nothing in it
     *  changed. */
    edit: PanelEdit;
    /** The settings and extension values switching them off changed, as they
     *  stood: merge them back over the edit to switch the panels on again. Empty
     *  when the panels were already at their defaults. */
    taken: {
        params: Partial<DevelopParams>;
        paramBag: Record<string, unknown>;
    };
}

// src/state/local-history-types.ts

/** One step an extension made. */
export interface LocalStep {
    /** The step's place in the photo's history (`useDevelopStore().history`). */
    index: number;
    label: string;
    timestamp: number;
}

export interface LocalHistory {
    /** The extension's id. */
    source: string;
    /** The extension's steps on the open photo, oldest first; those past
     *  `cursor` are its redo. */
    steps: LocalStep[];
    /** The step whose values the extension's settings show now, -1 before its first. */
    cursor: number;
}

export interface LocalHistoryView extends LocalHistory {
    /** The extension's name, or its id once it is gone. */
    name: string;
}

/** An extension with steps on the open photo. */
export interface HistorySource {
    id: string;
    name: string;
}

// src/rendering/blend-modes.ts

export type BlendModeId = "normal" | "multiply" | "screen" | "overlay" | "darken" | "lighten" | "colorDodge" | "colorBurn" | "hardLight" | "softLight" | "difference" | "exclusion" | "hue" | "saturation" | "color" | "luminosity";

/** A blend mode as a panel lists it. Its number is its index in
 *  api.develop.blendModes (BLEND_MODES). */
export interface BlendModeInfo {
    readonly id: BlendModeId;
    /** Its name in the interface, such as "Colour Dodge". */
    readonly label: string;
}

// src/rendering/region-capture.ts

/** A patch asked for: its centre, 0 to 1 across the frame the view shows (x
 *  right, y down), and its size in the frame's pixels. */
export interface RegionRequest {
    x: number;
    y: number;
    width: number;
    height: number;
}

/** A rectangle in the frame's pixels, from its top-left corner. */
export interface RegionRect {
    x: number;
    y: number;
    width: number;
    height: number;
}

/** A patch of the live frame (api.develop.captureRegion): `bitmap` holds the
 *  part of the patch inside the frame, `rect` in the frame's pixels, of a frame
 *  `frameWidth` × `frameHeight`, encoded for `colorSpace` as the canvas is: draw
 *  it into a 2D context opened with that colour space, or wide colour clips. */
export interface RegionCapture {
    bitmap: ImageBitmap;
    rect: RegionRect;
    frameWidth: number;
    frameHeight: number;
    colorSpace: PredefinedColorSpace;
}

// src/modules/develop/pick-drag.ts

/** A point on the canvas, in its pixels, from its top-left corner. */
export interface CanvasPoint {
    x: number;
    y: number;
}

/** A point 0 to 1 across the frame the canvas holds, from its top-left
 *  corner: the pixels captureFrame and captureFloatFrame render, so it indexes
 *  them as it is. That frame is the photo through its crop and geometry (crop
 *  mode's wider view while that is held), and only the part on screen while
 *  Develop is zoomed in so far that the photo fills the view. Needs Safelight
 *  3.2.9. */
export interface FrameUv {
    x: number;
    y: number;
}

export interface PickDragTool {
    /** A press on the image, as it happens. `uv` is the point across the frame:
     *  null while the canvas holds no frame, and undefined before Safelight
     *  3.2.9. */
    onPress?(point: CanvasPoint, uv?: FrameUv | null): void;
    /** A press on the image with the colour the view shows there, sRGB 0-1,
     *  once the probe answers. A press released before that still comes, with
     *  its onUp straight after (before Safelight 3.2.10 it was dropped, and the
     *  colour was linear). */
    onDown?(rgb: readonly [number, number, number], point: CanvasPoint, uv?: FrameUv | null): void;
    /** The drag, after an onDown: `uv` runs below 0 or past 1 where it leaves
     *  the frame. */
    onMove?(point: CanvasPoint, uv?: FrameUv | null): void;
    /** The drag ended, after an onDown. */
    onUp?(): void;
}

// src/modules/develop/action-claim.ts

/** What api.develop.setActionClaim takes. Needs Safelight 3.2.10. */
export interface ActionClaim {
    /** Whether you would take `action` (a keybinding id, such as "mask.delete")
     *  now, without acting: true while you have a selection it applies to. */
    wants(action: string): boolean;
    /** Act on `action`, pressed in Develop while `wants` says you would take
     *  it; whether you took it. */
    onAction(action: string): boolean;
}

// src/modules/develop/area-pick.ts

/** A rectangle 0 to 1 across the frame the canvas holds (as FrameUv), with
 *  x0 ≤ x1 and y0 ≤ y1. Needs Safelight 3.2.9. */
export interface FrameUvRect {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
}

/** What api.develop.setAreaPick waits with. Needs Safelight 3.2.9. */
export interface AreaPick {
    /** What was picked: the rectangle dragged, or the point of a click (a press
     *  that moved less than 4 px). */
    onPick(area: FrameUvRect | FrameUv): void;
    /** The pick ended without one: Escape, or another tool or area pick, your
     *  own included, took the canvas. */
    onCancel?(): void;
}

// src/rendering/source-pixels.ts

/** RGBA8 rows from the top. */
export interface SourcePixels {
    data: Uint8ClampedArray;
    width: number;
    height: number;
}

// src/rendering/mask-component-kinds.ts

/** Coverage over the whole uncropped source: one byte per pixel, row 0 at
 *  source v 0 (the orientation of a brush dab's y). */
export interface MaskCoverageBitmap {
    width: number;
    height: number;
    data: Uint8Array;
}

/** A click or drag point on the photo, in source UV, with the modifiers held. */
export interface MaskComponentPoint {
    u: number;
    v: number;
    alt: boolean;
    shift: boolean;
}

export interface MaskComponentControlsProps {
    values: Record<string, unknown>;
    setValues(patch: Record<string, unknown>): void;
    commit(label: string): void;
}

export interface MaskCoverageRequest {
    photoId: string;
    componentId: string;
    values: Record<string, unknown>;
    signal: AbortSignal;
}

export interface MaskComponentKindContribution {
    name: string;
    label: string;
    icon?: string;
    commitLabel?: string;
    create(): Record<string, unknown>;
    onPoint?(values: Record<string, unknown>, p: MaskComponentPoint): Record<string, unknown> | null;
    markers?(values: Record<string, unknown>): {
        u: number;
        v: number;
        subtract?: boolean;
    }[];
    Controls?: ComponentType<MaskComponentControlsProps>;
    coverage(req: MaskCoverageRequest): Promise<MaskCoverageBitmap | null>;
}

export interface RegisteredMaskComponentKind extends MaskComponentKindContribution {
    type: string;
    owner: string;
    generation: number;
}

// src/modules/develop/brush.ts

export interface BrushSettings {
    size: number;
    feather: number;
    opacity: number;
    flow: number;
}

export type BrushSetting = keyof BrushSettings;

/** A tool's own limits for a setting, where they differ from the brush's
 *  (red-eye rings run far smaller than a mask brush). */
export type BrushRange = Partial<Record<BrushSetting, {
    min?: number;
    max?: number;
}>>;

/** The setting a brush shortcut changes and its value after the step, held to
 *  its range (the tool's own `range` where given); null for an action that
 *  isn't a brush shortcut, or one for a setting `brush` doesn't have, so a
 *  tool without flow leaves the flow keys alone. A step never moves a setting
 *  the wrong way. A canvas tool answers onAction and wants with it. */
declare function stepBrush(action: string, brush: Partial<BrushSettings>, range?: BrushRange): {
    key: BrushSetting;
    value: number;
} | null;

export interface BrushPoint {
    x: number;
    y: number;
}

/** What a dab takes from the brush: all of a BrushDab but where it lands and
 *  whether it starts a stroke, with whatever else a painter keeps on its dabs
 *  (a colour). */
export type BrushDabStyle = Omit<BrushDab, "x" | "y" | "strokeStart">;

/** Whether a stroke lays a dab at `cur`: always for its first (`last` null),
 *  then once the pointer is `spacing` of the radius `size` from the last dab,
 *  in source UV with x scaled by `aspect` (the photo's width over its
 *  height). Masking's spacing, which every brush shares. */
declare function shouldStamp(last: BrushPoint | null, cur: BrushPoint, size: number, aspect: number, spacing?: number): boolean;

/** A Shift+click line from `from` to `to` (source UV): `dab` laid at equal
 *  steps of at most `spacing` of its radius, past `from` and ending on `to`,
 *  as its own stroke. The first dab carries `strokeStart` and the `tip`, if
 *  `dab` names one, which the stroke's other dabs inherit. */
declare function lineDabs<D extends BrushDabStyle>(from: BrushPoint, to: BrushPoint, dab: D, aspect: number, spacing?: number): (Omit<D, "tip"> & BrushPoint & Pick<BrushDab, "strokeStart" | "tip">)[];

/** The spacing a tip lays its stroke at, for shouldStamp and lineDabs: its
 *  `spacing`, a share of the diameter, as a share of the radius. Undefined for
 *  the round brush or a tip without one, which keep the official spacing. */
declare function tipSpacing(tip: BrushTipSettings | undefined): number | undefined;

/** A dab tipDabs lays: `dab` turned, with its flow and, on the first, its
 *  stroke start and tip. */
export type TipDab<D extends BrushDab> = Omit<D, "strokeStart" | "tip"> & Pick<BrushDab, "strokeStart" | "tip" | "flow" | "angle">;

/** The dabs a tip lays for one dab of its stroke, as its settings say:
 *  `count` of them, each scattered across the stroke, shrunk, turned and
 *  thinned at random. `heading` is the stroke's movement into the dab in
 *  source UV (zero on its first dab, which heads along x), and `aspect` the
 *  photo's width over its height, so the scatter and turn are measured on
 *  screen. Each dab is turned by the tip's `angle`, the heading when it
 *  `followStroke`s, and its jitter; the first keeps `dab`'s `strokeStart` and
 *  `tip`, which the others inherit. A setting left out does nothing (one dab,
 *  unturned). `random` gives numbers in [0, 1), four a dab in a fixed order,
 *  so a seeded source lays the same dabs every time. The round brush (`tip`
 *  undefined) lays `dab` as it is and draws none. */
declare function tipDabs<D extends BrushDab>(dab: D, tip: BrushTipSettings | undefined, heading: BrushPoint, aspect: number, random: () => number): TipDab<D>[];

// src/modules/develop/brush-pressure.ts

/** What a pointer event says of a press. */
export type PointerPress = Pick<PointerEvent, "pointerType" | "pressure">;

/** `settings` as pressed in the pointer event `e`: each one Preferences ▸
 *  Interface lets a pen's pressure change, as a share of itself. Size keeps a
 *  tenth of itself under the lightest press. */
declare function withPressure<S extends Partial<BrushSettings>>(settings: S, e: PointerPress): S;

/** The dabs a stroke lays as the pointer moves from `last`, the dab it laid
 *  before, to `dab`, where the pointer is now with its settings as pressed
 *  (withPressure). The last of them is the next move's `last`; none until the
 *  pointer is `spacing` of the radius away, in source UV with x scaled by
 *  `aspect`. A mouse or a finger lays `dab` itself (shouldStamp). A pen lays
 *  one every `spacing` on the way, easing from one press to the next, and
 *  `dab` when it presses harder without moving. */
declare function strokeDabs<D extends BrushDab>(e: PointerPress, last: BrushDab, dab: D, aspect: number, spacing?: number): D[];

// src/modules/develop/edge-stencil.ts

/** A painter's edge setting: whether its dabs stop at edges, and how slight a
 *  change in colour and brightness stops them, 0 to 1. */
export interface BrushEdge {
    on: boolean;
    sensitivity: number;
}

/** The frame a dab is judged against: RGBA floats, rows from source v 0, over
 *  the whole uncropped source, in linear Rec.709. captureFloatFrame's "mask"
 *  frame in its default space is one. */
export interface EdgeFrame {
    width: number;
    height: number;
    data: Float32Array;
}

/** The stencil (BrushDab.edge) of a dab painted over `frame`: each cell of
 *  its square covered as far as its colour lies within the tolerance
 *  `sensitivity` (0 to 1) sets of the colour under the dab's centre. Undefined
 *  when the whole disc matches, so the dab needs none. */
declare function edgeStencil(frame: EdgeFrame, dab: Pick<BrushDab, "x" | "y" | "radius">, sensitivity: number): string | undefined;

// src/modules/develop/BrushCursor.ts

export interface BrushCursorProps {
    /** The pointer in the overlay's layout px (api.develop.framePoint), or
     *  "centre" for the reference ring a size slider shows; null draws nothing. */
    at: {
        x: number;
        y: number;
    } | "centre" | null;
    /** The brush's radius, a share of the photo's height. */
    size: number;
    /** 0 to 1: how much of the radius fades. */
    feather: number;
    /** An erasing (subtracting) brush, drawn red and dashed. */
    erase?: boolean;
}

declare function BrushCursor({ at, size, feather, erase }: BrushCursorProps): import("react").JSX.Element | null;

// src/modules/develop/BrushMaskTint.ts

export interface BrushMaskTintProps {
    /** The dabs painted, in source UV, as the stage reads them. */
    dabs: readonly BrushDab[];
    /** How strongly the tint covers the photo where the dabs fully cover it, 0
     *  to 1; core's mask tint strength by default. */
    opacity?: number;
}

declare function BrushMaskTint({ dabs, opacity }: BrushMaskTintProps): import("react").JSX.Element | null;

// src/modules/develop/BrushControls.ts

export interface BrushControlsProps {
    /** The brush's settings as the tool holds them. */
    settings: Readonly<BrushSettings>;
    /** Called as a slider moves, with the settings it leaves. */
    onChange(settings: BrushSettings): void;
    /** Called with true as a slider moves and false as it lets go: show
     *  BrushCursor at "centre" meanwhile. */
    onPreview?(on: boolean): void;
    /** The Erase switch's state. Leave it and `onEraseChange` out for a brush
     *  that can't erase, which then has no switch. */
    erase?: boolean;
    onEraseChange?(erase: boolean): void;
    /** The Edge aware switch's state and its Sensitivity: a tool whose dabs
     *  take `brush.edgeStencil` while it is on. Leave it and `onEdgeChange` out
     *  for a brush that can't, which then has no switch. */
    edge?: Readonly<BrushEdge>;
    onEdgeChange?(edge: BrushEdge): void;
    /** The tool's own controls, such as a Show mask switch, in the row beside
     *  Erase. */
    extras?: ReactNode;
}

declare function BrushControls({ settings, onChange, onPreview, erase, onEraseChange, edge, onEdgeChange, extras }: BrushControlsProps): import("react").JSX.Element;

// src/modules/develop/BrushTipPicker.ts

export interface BrushTipPickerProps {
    /** The tips to offer, as api.develop.useBrushTips gives them. */
    tips: readonly BrushTipContribution[];
    /** The picked tip's id, or null for the round brush. An id none of `tips`
     *  holds shows as the round brush, as it paints. */
    value: string | null;
    /** Called with the tip picked, so its `brush` settings can be loaded, or
     *  null for the round brush. */
    onChange(id: string | null, tip: BrushTipContribution | null): void;
    /** The round brush's tooltip, such as where to find more tips while there
     *  are none; "Round" by default. */
    roundTitle?: string;
}

declare function BrushTipPicker({ tips, value, onChange, roundTitle }: BrushTipPickerProps): import("react").JSX.Element;

// src/modules/develop/brush-tip-thumbnail.ts

/** `tip`'s thumbnail at most `edge` px a side, as a PNG data URL; empty for a
 *  shape with no pixels or too few values, or where the window can't draw. */
declare function brushTipThumbnail(tip: BrushTipContribution, edge?: number): string;

// src/modules/develop/OverlayHandles.ts

/** The events a handle's grab passes on. With `onPointerDown` it takes the
 *  pointer; without it the handle is only a mark. Needs Safelight 3.2.9;
 *  `onKeyDown`, `onFocus` and `onBlur` need 3.2.10 and a `label`. */
export type OverlayHandleEvents = Pick<DOMAttributes<SVGElement>, "onKeyDown" | "onFocus" | "onBlur" | "onPointerDown" | "onPointerMove" | "onPointerUp" | "onPointerCancel" | "onLostPointerCapture" | "onPointerEnter" | "onPointerLeave" | "onClick" | "onDoubleClick" | "onContextMenu">;

/** What HandleDot, HandleLine and HandleRing share. Needs Safelight 3.2.9. */
export interface OverlayHandleProps extends OverlayHandleEvents {
    /** Lit, as under the pointer: pass it while the handle is dragged, so it
     *  stays lit when the pointer runs ahead of it. The handle also lights
     *  itself under the pointer. */
    hot?: boolean;
    /** The one the tool's settings show, drawn at full strength. */
    selected?: boolean;
    /** A cursor token (api.cursors.labels) or a CSS cursor, over the grab;
     *  a cursor theme's restyling of a token reaches it. */
    cursor?: string;
    /** Tooltip over the grab. */
    title?: string;
    /** The handle's name for the keyboard and screen readers, such as "Light 2":
     *  with it the grab takes the focus by Tab, so `onKeyDown` reaches it, and
     *  while it has the focus the arrow keys are its own, never the app's
     *  (photo switching). Focus a press gave it, by `focus()` in your
     *  `onPointerDown`, stays, so keys such as Delete reach it. Needs Safelight 3.2.10. */
    label?: string;
    /** How a labelled grab is read out: a "button" by default, or a "slider"
     *  for a handle that sets a value, its arrow keys reaching `onKeyDown`.
     *  Needs Safelight 3.2.10. */
    role?: "button" | "slider";
    /** A slider's value as it is read out, such as "40 %, 60 %". Needs
     *  Safelight 3.2.10. */
    valueText?: string;
}

export interface HandleDotProps extends OverlayHandleProps {
    at: OverlayPoint;
    /** A colour the dot shows, such as a light's: it fills the dot, ringed in
     *  the mark. Needs Safelight 3.2.10. */
    swatch?: string;
    /** In place of the dot, on a halo disc: "remove", a cross, for a handle
     *  whose click takes something away; "split", a two-headed arrow, for the
     *  knob of a divider dragged sideways. Needs Safelight 3.2.10. */
    glyph?: "remove" | "split";
}

export interface HandleLineProps extends OverlayHandleProps {
    from: OverlayPoint;
    to: OverlayPoint;
    /** Drawn dashed, for a guide rather than something to drag. Needs
     *  Safelight 3.2.10. */
    dashed?: boolean;
    /** How far either side of the line a press takes it, in px: HANDLE_GRAB
     *  (10) by default. Needs Safelight 3.2.10. */
    grab?: number;
}

export interface HandleRingProps extends OverlayHandleProps {
    /** The ring's centre. */
    at: OverlayPoint;
    /** In px. */
    radius: number;
    /** Drawn dashed, for a reach shown rather than dragged. Needs Safelight
     *  3.2.10. */
    dashed?: boolean;
}

/** Needs Safelight 3.2.10. */
export interface HandleShapeProps extends OverlayHandleProps {
    /** The outline's corners in order; fewer than two draw nothing. */
    points: readonly OverlayPoint[];
    /** Joined back to the first point, as a box or a triangle is. */
    closed?: boolean;
    /** Filled with the mark, dimmed as a dot is until lit, such as a small
     *  marker; otherwise only outlined, as a line is. */
    filled?: boolean;
    /** Drawn dashed, for a guide rather than something to drag. */
    dashed?: boolean;
}

/** Needs Safelight 3.2.10. */
export interface HandleLabelProps {
    /** Where the text sits: its baseline, at its middle unless `anchor` says. */
    at: OverlayPoint;
    text: string;
    anchor?: "start" | "middle" | "end";
}

/** A point to drag, such as a control point or a line's end. */
declare function HandleDot({ at, swatch, glyph, ...props }: HandleDotProps): import("react").JSX.Element;

/** A line to drag, such as a graduated filter's, or one drawn as a guide. */
declare function HandleLine({ from, to, dashed, grab: reach, ...props }: HandleLineProps): import("react").JSX.Element;

/** A ring around a point to drag, such as how far a control point reaches. */
declare function HandleRing({ at, radius, dashed, ...props }: HandleRingProps): import("react").JSX.Element;

/** An outline through points, such as a box drawn on the photo or a small
 *  marker beside a handle. */
declare function HandleShape({ points, closed, filled, dashed, ...props }: HandleShapeProps): import("react").JSX.Element | null;

/** A few words on the photo, such as what a press there will do, in the
 *  handles' colours; a mark only, taking no pointer. */
declare function HandleLabel({ at, text, anchor }: HandleLabelProps): import("react").JSX.Element;

// src/ui/wheel-steps.ts

export type WheelDelta = Pick<WheelEvent, "deltaX" | "deltaY" | "deltaMode">;

export interface WheelSteps {
    /** The whole steps this event completes: positive for a scroll up (or
     *  left), negative down, 0 while small deltas haven't made a step yet. */
    push(e: WheelDelta): number;
    /** Forget what small deltas have added up, such as when the pointer leaves
     *  the control. */
    reset(): void;
}

// src/catalog/normalize.ts

declare function normalizeParams(p: Partial<DevelopParams> | undefined): DevelopParams;

// src/rendering/crop-fit.ts

/** The largest crop centred on the transformed image that `inverse` (the
 *  transformed image to the source) leaves without empty corners. A positive
 *  `cropAspect` (width to height, in pixels) keeps that ratio; anything else,
 *  or an `imageAspect` (the image's own width to height) that isn't positive,
 *  shrinks the whole frame evenly. */
declare function maxCropForTransform(inverse: readonly number[], cropAspect: number, imageAspect: number): CropRect;

// src/rendering/curve.ts

declare function makeCurveEvaluator(points: readonly CurvePoint[]): (x: number) => number;

declare function buildMaskCurveLUT(curves: ToneCurves, out?: Uint8Array, offset?: number): Uint8Array;

declare function buildMaskCurveLUTFloat(curves: ToneCurves, out?: Float32Array, offset?: number): Float32Array;

// src/catalog/defaults.ts

declare function isDefaultToneCurves(c: ToneCurves): boolean;

// src/rendering/webgl/pass-helpers.ts

/** What `api.develop.passes.atrousCascade` builds a pass from. */
export interface AtrousCascadeOptions {
    /** The blur's standard deviation as a fraction of the frame's long edge: a
     *  number, or a GLSL float expression over the pass's uniforms and helpers,
     *  such as `"size * 0.0005"`. */
    sigma: number | string;
    /** GLSL body of `vec3 slAtrousLight(vec3 p)`: what the first draw takes
     *  from each pixel `p` it reads, such as the light above a threshold. By
     *  default the pixel as it is. */
    light?: string;
    /** Your own GLSL functions, which `sigma` and `light` may call. */
    helpers?: string;
    /** The draws: each is a 5×5 B3-spline at twice the last one's spacing. Give
     *  the count `atrousDrawCount` works out for your largest sigma. */
    iterations: number | PassDrawCount;
    /** The pass's own uniforms, as a StagePass declares them. */
    uniforms?: UniformDeclaration[];
    /** Keeps the state after the pass, as a StagePass's `keep` does. */
    keep?: boolean;
}

/** A blur to a Gaussian of `sigma`, as a cascade of draws: each a 5×5
 *  B3-spline read at twice the last one's spacing, the spacings scaled so the
 *  draws' variances sum to sigma², whatever the draw count. Needs Safelight
 *  3.2.9. */
declare function atrousCascade(o: AtrousCascadeOptions): StagePass;

/** The fewest draws of an à trous cascade of `sigma` (a fraction of the long
 *  edge) whose finest step is at most a texel at an 8192-pixel long edge, so
 *  the first draw skips no texel at any size up to it; at least 1, at most
 *  `max` (a whole number from 1 to 1024). Needs Safelight 3.2.9. */
declare function atrousDrawCount(sigma: number, max: number): number;

/** What `api.develop.passes.bilateralGrid` builds a pass from. */
export interface BilateralGridOptions {
    /** GLSL body of `float slGridValue(ivec2 texel)`: the value at a texel of
     *  the stage's input that the grid sorts pixels by and smooths, on a scale
     *  of 0 to 100, such as L*. `fetchInput(texel)` reads the texel. */
    value: string;
    /** The spatial sigma in pixels of the decoded source, scaled to the pass's
     *  size and widened where the grid wouldn't fit the target: a number, or a
     *  GLSL float expression over the pass's uniforms. */
    sigmaSpatial: number | string;
    /** The range sigma in units of `value`, above 0: a number or a GLSL
     *  float expression. */
    sigmaRange: number | string;
    /** GLSL body of `vec4 slGridSlice(float d, float value, vec4 sigmas)`,
     *  the last draw's texel at each pixel. `d` is the slope of the blurred
     *  grid along the value axis at the pixel's place and `value`, trilinear;
     *  `sigmas.z * 0.04 * (100.0 / (sigmas.x * sigmas.x)) * d` is how far the
     *  edge-aware smoothed value lies from `value`. `sigmas` is the grid's
     *  (spatial sigma in pass pixels, its inverse, range sigma, its inverse),
     *  after rounding to whole cells. The target holds half floats:
     *  `slGridHalf(v)` and `slGridQuantize(v)` round as it does. */
    slice: string;
    /** Your own GLSL functions, which `value` and `slice` may call. They come
     *  after `slGridHalf` and `slGridQuantize`. */
    helpers?: string;
    /** The draws: give at least `bilateralGridDraws` for your sigmas. Extra
     *  draws run idle first. */
    iterations: number | PassDrawCount;
    /** The pass's own uniforms, as a StagePass declares them. */
    uniforms?: UniformDeclaration[];
    /** Keeps the state after the pass, as a StagePass's `keep` does. */
    keep?: boolean;
}

/** An edge-aware smoothing of `value` through a bilateral grid, in one
 *  four-channel pass: the first draw plans the grid, the draws after it
 *  splat and blur it in the target, and the last slices it at each pixel.
 *  Needs Safelight 3.2.9. */
declare function bilateralGrid(o: BilateralGridOptions): StagePass;

/** The draws a `bilateralGrid` pass needs at these sigmas for any frame of
 *  64 px and up, at most 1024. Needs Safelight 3.2.9. */
declare function bilateralGridDraws(sigmaSpatial: number, sigmaRange: number): number;

// src/rendering/histogram.ts

export interface HistogramData {
    r: Uint32Array;
    g: Uint32Array;
    b: Uint32Array;
    luma: Uint32Array;
    extended?: ExtendedHistogramData;
}

export interface ExtendedHistogramData {
    r: Uint32Array;
    g: Uint32Array;
    b: Uint32Array;
    luma: Uint32Array;
    rangeMin: number;
    rangeMax: number;
    clipLow: number;
    clipHigh: number;
}

// src/catalog/copy-name.ts

export type Named = Pick<CatalogPhoto, "filename" | "copyName">;

/** Human display name, e.g. "IMG_0001_copy.NEF" for a copy, or the plain
 *  filename for a master (or any record without a copy name). */
declare function photoDisplayName(photo: Named): string;

// src/state/broadcast.ts

/** What one catalogue write stored: edit histories, photo records as catalog.json
 *  holds them, and the ids of photos removed from the catalogue. */
export interface CatalogRecords {
    edits: EditState[];
    photos: StoredPhoto[];
    deletedIds: string[];
}

/** Catalogue records as a window's ProjectStorage sends them to the others. */
export interface SentCatalogRecords extends CatalogRecords {
    /** The catalogue file they belong to (see catalogKey in project-storage). */
    catalog: string;
    /** The sending storage, not just its window. */
    origin: string;
    /** When the records entered the sender's copy (Date.now()): any save of it
     *  that began later holds them. */
    since: number;
    /** Set, with no records, by a sender whose window left the catalogue and whose
     *  writes kept failing: what it sent from `since` on may be in no file, so each
     *  window that holds all of it saves: one listening from before then, or one
     *  that had the sender's answer. */
    unsaved?: true;
    /** The change stamps of these records (see project/change-stamps). */
    changed?: ChangeStamps;
    /** Set on a storage's answer to another's hello: every record it changed or took
     *  in since it opened, its removals, and the files it removed (`removed`). */
    answer?: true;
    /** In an answer: the files removed from the catalogue in the sender's session that
     *  are still on disk, so a window opening now doesn't import them again. */
    removed?: string[];
    /** In an answer: the storage whose hello it answers, the only one that takes it. */
    to?: string;
}

/** A storage that has just read catalog.json, asking the others on it for the
 *  changes the file may not hold yet. `since` is when it began listening: what the
 *  others wrote before then is in the file it read. */
export interface CatalogHello {
    catalog: string;
    origin: string;
    since: number;
}

export type BroadcastMessage = {
    type: "selection-change";
    payload: {
        activePhotoId: string;
    };
} | {
    type: "edit-update";
    payload: {
        photoId: string | null;
    };
} | {
    type: "catalog-change";
    payload: {
        action: string;
        id?: string;
        origin: string;
    };
} | {
    type: "detach" | "attach";
    payload: {
        module: AppModule;
    };
} | {
    type: "navigate";
    payload: {
        module: AppModule;
    };
} | {
    type: "catalog-records";
    payload: SentCatalogRecords;
} | {
    type: "catalog-hello";
    payload: CatalogHello;
};

declare function onBroadcast(handler: (message: BroadcastMessage) => void): () => void;

// src/project/fs.ts

/** Whether folder `dir` has a file or folder called `name` now. Without
 *  `caseInsensitive` the name is looked up as the disk looks it up, so on
 *  Windows and macOS another case matches and on Linux it doesn't; with it,
 *  the folder's listing is read and a name differing only in case, or in how
 *  its accents are encoded, counts on every system. Rejects a name that isn't
 *  one plain entry name. Needs Safelight 3.2.9. */
declare function folderHolds(dir: FileSystemDirectoryHandle, name: string, options?: {
    caseInsensitive?: boolean;
}): Promise<boolean>;

// src/project/native-fs.ts

/** Part of a file, with what getFile() would say of the whole file. */
export interface FileSlice {
    data: Uint8Array<ArrayBuffer>;
    size: number;
    lastModified: number;
    type: string;
}

/** The size in bytes and the modification time (ms since the epoch) of folder
 *  `dir`'s file `name` now, or null when it isn't there: ask again to learn that
 *  another program saved it. On the desktop none of the file is read, however
 *  large. Rejects while another program keeps the file to itself, as some do on
 *  Windows until they have written it. Needs Safelight 3.3.1. */
declare function fileInfo(dir: FileSystemDirectoryHandle, name: string): Promise<{
    size: number;
    modified: number;
} | null>;

// src/modules/library/import-files.ts

export interface IngestFile {
    name: string;
    data: Blob;
}

export interface IngestOptions {
    /** A folder of the project, relative to its root with "/" between names; created
     *  if it isn't there. The project root when omitted. */
    folder?: string;
    /** Added to the keywords the file itself carries. */
    keywords?: string[];
    /** Number a name already in use instead of refusing it: "a.jpg" becomes
     *  "a-2.jpg", then "a-3.jpg". Files of one call that share a base name (a RAW
     *  and its JPEG) get the same number, and a sidecar such as "a-2.xmp" left in
     *  the folder holds its number too. Each result taken gives the name written
     *  as `savedAs`. */
    unique?: boolean;
}

/** `name` is always the name the file was handed over with. With `unique`, a
 *  file taken also says the name it was written as in `savedAs`. */
export type IngestResult = {
    name: string;
    id: string;
    savedAs?: string;
} | {
    name: string;
    error: string;
};

/** `updated` marks a file the catalogue held already, read again. */
export type InPlaceResult = {
    path: string;
    id: string;
    updated?: true;
} | {
    path: string;
    error: string;
};

/** Write each file into the open project and import it as a photo. Results come
 *  back in the order given; a file that can't be taken, whatever the reason, is
 *  reported and leaves the rest unaffected. Nothing is overwritten and nothing
 *  lands outside the project folder. Calls run one after another, since imports
 *  share the decode pool. */
declare function importFiles(files: readonly IngestFile[], options?: IngestOptions): Promise<IngestResult[]>;

/** Bring the catalogue up to date with files already in the open project, by
 *  their paths relative to its root: a file another program put there is
 *  imported as a photo, and one the catalogue holds is read again as Re-import
 *  reads it, its curation and edits kept. The files are never written or
 *  removed. One result per path, in order; one that fails leaves the rest
 *  unaffected. Calls run one after another, with importFiles'. */
declare function importInPlace(paths: readonly string[]): Promise<InPlaceResult[]>;

// src/modules/library/offline-copies.ts

export interface OfflineCopiesOptions {
    /** Copies made so far, of those that had to be decoded. */
    onProgress?: (done: number, total: number) => void;
    /** Stops after the photos being decoded; the copies made stay. */
    signal?: AbortSignal;
}

/** What came of each photo asked for, by id. One not reached before a stop is in
 *  no list. */
export interface OfflineCopiesMade {
    made: string[];
    /** Its file couldn't be read or decoded. */
    failed: string[];
    notRaw: string[];
    /** It stopped because the disk took no more. */
    full: boolean;
}

export interface OfflineCopies {
    /** The open project's photos that have a copy, virtual copies included. */
    ids: string[];
    /** Those whose only copy was made before another program saved the RAW: Develop
     *  can't draw from it. `make` replaces it. */
    outdated: string[];
    /** Every copy on the disk, the outdated ones too. */
    count: number;
    bytes: number;
    /** The copies of every other project. */
    elsewhere: {
        count: number;
        bytes: number;
    };
}

/** Make offline copies of the photos `ids`. One the cache holds already is kept as
 *  it is; the rest are decoded, a few at a time, behind any photo being opened.
 *  Rejects where copies can't be made: in the browser, with no project open, on a
 *  catalogue not kept on this computer, or with the folder away. */
declare function makeOfflineCopies(ids: readonly string[], { onProgress, signal }?: OfflineCopiesOptions): Promise<OfflineCopiesMade>;

/** The offline copies there are, and the disk space they take. */
declare function offlineCopies(): Promise<OfflineCopies>;

/** Remove the copies of the photos `ids`, or every one of the open project's. What
 *  Safelight cached by itself stays. */
declare function removeOfflineCopies(ids?: readonly string[]): Promise<void>;

/** Remove the copies of every project, those of folders that are gone too. */
declare function removeEveryOfflineCopy(): Promise<void>;

// src/modules/library/read-metadata.ts

export interface FileMetadata {
    exif: ExifData;
    /** The capture time in ms, else the file's modification time. */
    dateCreated: number | undefined;
    /** The XMP star rating the camera wrote, if any. */
    rating?: number;
    keywords: string[];
    /** The whole file's size in bytes. */
    size: number;
}

/** The EXIF and XMP Safelight reads when it imports `file`, read now, before
 *  it is imported: a desktop file handle reads only as much of the file's first
 *  MiB as its capture time needs, and the parts that hold it in a HEIF, X3F or CRW. Null for a file of a type Safelight doesn't import
 *  (by its name; a Blob without one is read), or one that can't be read. */
declare function readMetadata(file: FileSystemFileHandle | Blob): Promise<FileMetadata | null>;

// src/catalog/decoder-formats.ts

/** A file format as extensions see it. */
export interface FileFormat {
    /** "jpeg", "heif", a RAW format's extension such as "nef". */
    id: string;
    /** Its name, the same in every language: "JPEG", "HEIC / HEIF", "NEF". */
    label: string;
    raw: boolean;
}

// src/project/memory-cards.ts

export interface MemoryCard {
    /** New for each card put in, even in the same slot. */
    id: string;
    /** The volume's name, or its drive ("E:") on Windows. */
    name: string;
    /** Where it is mounted, to show the person. */
    path: string;
    /** The card's root folder. It lists and reads, and can't change the card. */
    folder: FileSystemDirectoryHandle;
}

/** Call `listener` with the memory cards in the computer: once when the first
 *  check answers (the cards already in, maybe none), then whenever they change
 *  (a card put in or taken out), until the function it returns is called. */
declare function onMemoryCards(listener: (cards: MemoryCard[]) => void): () => void;

// src/catalog/naming.ts

/** What a name is made from. A CatalogPhoto is one, given its folder's name. */
export interface NameSubject {
    /** The file's name with its extension: {name} and {ext}. */
    filename: string;
    /** Date tokens read dateTimeOriginal, {subsec} subSecTimeOriginal. */
    exif: ExifData;
    /** The capture time in ms when the EXIF has none. */
    dateCreated?: number;
    /** {folder}: the name of the folder the file is in. */
    folderName?: string;
}

export type NameCase = "asis" | "lower" | "upper";

export interface NameOptions {
    /** The subject's place in its batch, from 0: {seq} and {letter}. */
    index?: number;
    /** {seq} of the first subject. Default 1. */
    seqStart?: number;
    /** Added to {seq} per subject. Default 1. */
    seqStep?: number;
    /** Zero-padded width of {seq} without its own width. Default 3. */
    seqPad?: number;
    /** Case of the whole name. Default "asis". */
    caseMode?: NameCase;
}

export interface NameToken {
    /** The text to insert into a template. */
    insert: string;
    label: string;
    /** What it renders as for a typical photo. */
    sample: string;
}

/** Every token, grouped for a palette that inserts them into a template. */
declare const NAME_TOKENS: readonly {
    group: string;
    tokens: readonly NameToken[];
}[];

/** A file's base name (no extension) from `template`: tokens filled, unknown
 *  ones dropped, every character no file system takes replaced by "_", doubled
 *  separators an empty token leaves collapsed, and no separator or dot at
 *  either end. Empty when nothing is left. */
declare function renderName(template: string, subject: NameSubject, options?: NameOptions): string;

/** A folder path from `template`, "/" or "\" between its folders: each folder
 *  rendered as renderName renders a name, the empty ones left out, joined by
 *  "/". "" when nothing is left. No folder can be "." or "..". */
declare function renderFolder(template: string, subject: NameSubject, options?: NameOptions): string;

/** `text` with its tokens filled, for a caption or a headline: values are kept
 *  as they are (a shutter of 1/250 stays 1/250) and a {word} that is no token
 *  stays as written. */
declare function expandName(text: string, subject: NameSubject, options?: NameOptions): string;

/** The {tokens} of `template` that aren't tokens, as written, each once. */
declare function unknownTokens(template: string): string[];

// src/extensions/api/devtools.ts

export type ProcessVersion = 1 | 2 | 3;

/** Whether a stage's block sees scene-linear or display-encoded values. */
export type StageDomain = "scene" | "display";

/** When a clip runs: on every frame; while the tool above it is in use; inside
 *  each mask that uses it, blended in by the mask's coverage; only for a
 *  fallback preview's source, which has no headroom above 1; only when the
 *  output isn't sRGB (an export to a wider space, or a monitor profile); only
 *  on a GPU without float render targets (or none it can mipmap), where an
 *  intermediate is stored in a format that holds [0, 1]. */
export type ClipWhen = "always" | "while-active" | "per-mask" | "fallback-preview" | "non-srgb-output" | "no-float-targets";

/** One row of the develop program as the Pipeline tab lists it. */
export type PipelineRow = {
    kind: "core";
    label: string;
    note?: string;
} | {
    kind: "stage";
    id: string;
    name: string;
    phase: ProcessingPhase;
    priority: number;
    /** The extension that registered it; null for Safelight's own. */
    owner: string | null;
    space: StageSpace | null;
    /** The values its block sees: scene-linear `lin`, display-encoded `c`,
     *  or none for geometry, which moves pixels and holds no colour. */
    domain: StageDomain | null;
    reads: "source" | "current";
    maskable: boolean;
    /** Floors and clips found in its GLSL. */
    floors: string[];
    /** How many mask copies run it again. They have no rows of their own:
     *  `note` says what is written for each. */
    copies?: number;
    note?: string;
} | {
    kind: "convert";
    from: string;
    to: string;
    elided: boolean;
} | {
    kind: "clamp";
    /** One of the develop shader's own blocks (the core row above it), or
     *  the output encode. */
    reason: "core" | "output";
    /** The values coming in, or what the block made. */
    where: "input" | "result";
    when: ClipWhen;
    detail: string;
} | {
    kind: "clamp";
    reason: "legacy-display-stage";
    /** The stage that declares no space. */
    stageId: string;
    /** Its block's input, or what its passes read (their split draw only,
     *  not the frame). */
    where: "input" | "pass-input";
    when: "always";
    detail: string;
} | {
    kind: "clamp";
    /** A clip inside one of Safelight's own stages that a scan of its GLSL
     *  can't see, such as one in its passes. */
    reason: "builtin-stage";
    stageId: string;
    where: "result";
    when: "while-active";
    detail: string;
} | {
    kind: "transform";
    /** null for the built-in transform. */
    id: string | null;
    /** The flags the transform sets, each with whether this version honours it. */
    flags: {
        flag: "skipBaseCurve" | "skipToneShoulder";
        honoured: boolean;
    }[];
} | {
    kind: "output";
    mapped: boolean;
    detail: string;
};

/** Where the view's frames go. */
export interface ScreenTarget {
    space: DisplaySpace;
    /** The active monitor profile's description; null without one. */
    profile: string | null;
}

export type VariableOutcome = "accepted" | "stale" | "invalid" | "lost";

export interface VariableHistoryItem {
    time: number;
    writer: VariableWriter;
    /** accepted and lost: the write's own revision. stale and invalid: the
     *  current revision the write was refused against. */
    revision: VariableRevision;
    outcome: VariableOutcome;
    /** stale: who wrote the revision the writer hadn't seen. lost: who won. */
    other?: VariableWriter;
    /** invalid: why. */
    message?: string;
}

export interface VariableInspection {
    snapshot: VariableSnapshot<unknown>;
    size: number;
    history: readonly VariableHistoryItem[];
    /** Extension ids subscribed in this window, in subscription order. */
    subscribers: string[];
}

/** Every shared variable in this window, as the Variables tab reads them. */
export interface VariablesInspector {
    inspect(): VariableInspection[];
    /** For useSyncExternalStore: fires on every change the Variables tab shows. */
    subscribeChanges(listener: () => void): () => void;
    changeCount(): number;
    /** "this window", another window's label, or the first four characters of its id. */
    windowName(id: string): string;
}

export interface WebGLInfo {
    vendor: string;
    renderer: string;
    glsl: string;
    maxTexture: number;
    /** MAX_FRAGMENT_UNIFORM_VECTORS: the develop program's uniforms must fit in it to link. */
    fragmentUniformVectors: number;
    /** EXT_color_buffer_float: without it the render pipeline's intermediates are 8-bit. */
    colorBufferFloat: boolean;
}

/** A value that can be read now, watched, or used as a React hook. */
export interface DevtoolsObservable<T> {
    get(): T;
    subscribe(listener: () => void): () => void;
    use(): T;
}

export interface DevExtensionInfo {
    id: string;
    name: string;
    version: string;
    source: "builtin" | "installed" | "dev";
    /** An instance of it is live in this window. */
    running: boolean;
    /** Not in the turned-off list. */
    enabled: boolean;
    /** Why it failed to start, while that stands. */
    failure: {
        reason: string;
        message: string;
    } | null;
    /** 1 while one of its callbacks has thrown and been guarded, else 0. */
    callbackFailures: number;
    /** A dev-folder copy's load error. */
    devError: string | null;
}

/** Every extension this window knows of: running, turned off, failed to start
 *  or sitting in the dev folder. */
export interface DevtoolsExtensions extends DevtoolsObservable<readonly DevExtensionInfo[]> {
    /** Reload a dev-folder extension from disk. */
    reloadDev(id: string): Promise<void>;
}

/** What this window's live develop view last drew. */
export interface LiveRenderStatus {
    /** Date.now() of the last live frame written. A frame that changes nothing
     *  but its time is written at most once a second. */
    at: number;
    photoId: string | null;
    processVersion: ProcessVersion;
    /** Stage ids in the live program, program order; mask copies as `id@n`. */
    programStages: readonly string[];
    /** Stages (and copies) the live renderer has built without since it
     *  started: no frame has needed them. */
    dormant: readonly string[];
    /** The last frame's overflowedStages. */
    overflowed: readonly string[];
    /** The request-to-answer time of the last render the view asked for, ms. */
    frameMs: number | null;
    /** The last renderError, while no later frame has succeeded. */
    lastError: {
        at: number;
        message: string;
    } | null;
}

export interface StageFailureInfo {
    log: string;
    /** The log is the GPU's crash notice, not a compile or link error. */
    crashed: boolean;
}

export interface DevtoolsRender {
    /** This window's live develop view; null with none since launch. */
    live: DevtoolsObservable<LiveRenderStatus | null>;
    /** Standing failures, by stage id. */
    stageFailures: DevtoolsObservable<Readonly<Record<string, StageFailureInfo>>>;
    /** The values this window's live view last drew for the stage's uniforms,
     *  by uniform key, derived values included; null with no live view. */
    liveValues(stageId: string): Readonly<Record<string, unknown>> | null;
}

// src/project/storage-options.ts

export type LockOwner = "safelight" | "slu";

/** Who holds a writer lock. `machine` is the system it was taken on, absent from
 *  locks written before 3.2.10. */
export interface LockInfo {
    app: LockOwner;
    pid: number;
    host: string;
    machine?: string;
    since: number;
    refreshedAt: number;
}

/** Where a lock's holder runs: this system, another system that answers this
 *  computer's host name (Windows and a Linux system running on it do), another
 *  computer, or unknown when the lock names no host. */
export type LockHolderPlace = "this-system" | "other-system" | "other-computer" | "unknown";

// src/state/shared-settings.ts

export interface SharedSettings {
    version: 1;
    appVersion: string;
    writtenAt: number;
    guiPid: number | null;
    recentProjects: string[];
    storage: Record<string, string>;
}

export interface ExtensionDescriptors {
    version: 1;
    id: string;
    extVersion: string;
    name: string;
    writtenAt: number;
    stages: {
        id: string;
        phase: string;
        priority?: number;
        after?: string[];
        anchor?: string;
    }[];
    uniforms: {
        key: string;
        glslType: string;
        length?: number;
        default: unknown;
        range?: {
            min: number;
            max: number;
            step?: number;
        };
        label?: string;
        /** UniformDeclaration.display. Absent from files Safelight before 3.2.10 wrote. */
        display?: ParamDisplay;
    }[];
    panels: {
        id: string;
        title: string;
        owns?: string[];
    }[];
    hasCatalogHooks: boolean;
    /** The bag keys of uniforms the extension computes for each photo
     *  (UniformDeclaration.computed), inline and in passes. Absent from files an
     *  older Safelight wrote. */
    computed?: string[];
}

// src/ui/colour-field-math.ts

/** Display-encoded sRGB, 0 to 1. */
export type Rgb = readonly [number, number, number];

export interface Hsl {
    /** Degrees, 0 to 360. */
    hue: number;
    /** Percent, 0 to 100. */
    saturation: number;
    /** Percent, 0 to 100. */
    lightness: number;
}

// src/project/folder-node.ts

export interface FolderNode {
    name: string;
    /** Path relative to the project root; "" for the root itself. */
    path: string;
    children: FolderNode[];
    /** Direct (non-recursive) photo count. */
    count: number;
    /** Set when the folder couldn't be listed, so its contents are unknown. */
    unreadable?: boolean;
    /** Set when the folder is no longer on disk and is shown only for its photos
     *  whose original is missing. Needs Safelight 3.2.10. */
    gone?: boolean;
}

// src/state/photo-auto-adjust.ts

export interface PhotoAutoAdjustOptions {
    /** Auto Tone: Exposure, Highlights, Shadows, Whites and Blacks. */
    tone?: boolean;
    /** Auto White Balance (grey world): Temp and Tint. */
    whiteBalance?: boolean;
    /** Where the run starts. By default the photo's edit as it stands: Develop's
     *  live values for the open photo, its saved edit for any other. */
    params?: DevelopParams;
    /** The extension-stage values drawn under `params`, by qualified key. By
     *  default the photo's own, from where `params` defaults from. The bag is
     *  open-ended: every installed extension's stage values live in it. */
    paramBag?: Record<string, unknown>;
}

export type AutoToneValues = Pick<DevelopParams, "exposure" | "contrast" | "highlights" | "shadows" | "whites" | "blacks">;

export type AutoWhiteBalanceValues = Pick<DevelopParams, "temperature" | "tint">;

/** The values a run settled on, for the adjustments it was asked for. */
export type PhotoAutoAdjustResult = Partial<AutoToneValues & AutoWhiteBalanceValues>;

// src/rendering/blackbody.ts

export type LinearRgb = readonly [number, number, number];

/** Linear-light RGB of a blackbody radiator at `kelvin` (Tanner Helland's fit). */
declare function blackbodyLinear(kelvin: number): LinearRgb;

/**
 * Green-normalized white-balance gain for a slider temperature, given the
 * as-shot Kelvin already baked into the decoded pixels. Unity when the two
 * agree — the shader's `applyWhiteBalance`, minus the tint term.
 */
declare function whiteBalanceGain(kelvin: number, asShotKelvin: number): LinearRgb;

/** Green gain the tint slider contributes (+tint magenta, −tint green). */
declare function tintGain(tint: number): number;

/**
 * The gains the shader's `applyWhiteBalance` multiplies a pixel by. Version 1
 * keeps green at the tint gain, so Tint and Temperature also moved a grey's
 * brightness; from version 2 the gains are scaled so a neutral keeps its
 * Rec.709 luminance. Exactly unity at the as-shot point on every version.
 */
declare function whiteBalanceGains(kelvin: number, tint: number, asShotKelvin: number, processVersion: number): LinearRgb;

/** Inverse of `tintGain`: the tint that would produce a given green gain. */
declare function tintForGreenGain(gain: number): number;

/**
 * The temperature whose white-balance gains reproduce a target red/blue ratio,
 * expressed as `Math.log(gainR / gainB)` and measured against `asShotKelvin`.
 * The fit has no closed-form inverse, so scan log-Kelvin space; the grid is an
 * order of magnitude finer than the 10 K the UI quantizes to.
 */
declare function kelvinForGainRatio(logRedOverBlue: number, asShotKelvin?: number): number;

/**
 * As-shot Kelvin implied by a camera's white-balance gains (red, green, blue).
 * Only a ratio match against the blackbody curve — it knows nothing of the
 * camera's primaries, so prefer a colour-matrix CCT where the tags exist.
 * Rounded to the 10 K the temperature slider steps in.
 */
declare function kelvinFromWhiteBalanceGains(gainR: number, gainG: number, gainB: number): number | undefined;

// src/catalog/develop-controls.ts

export type ControlUnit = "EV" | "K" | "°";

// src/ui/components/band-curve-edit.ts

/** How much of a pull reaches a band `distance` (in plot widths) from the
 *  pointer, for a reach of `radius`: 1 at the pointer, falling toward 0.
 *  Needs Safelight 3.2.10. */
export type BandWeight = (distance: number, radius: number) => number;

// src/project/change-stamps.ts

/** When a change was made, by the clock of the storage that made it, and that
 *  storage's origin, which orders two changes stamped at the same time. */
export type ChangeStamp = [at: number, by: string];

export type PhotoGroup = "location" | "shape" | "file" | "rating" | "colorLabel" | "flag" | "keywords" | "decodeError" | "copyName" | "stack" | "inputProfile" | "fileReading" | "decodedAs" | "created";

/** A photo record's stamps, by group. */
export type PhotoStamps = Partial<Record<PhotoGroup, ChangeStamp>>;

/** The stamps of some records, as catalog.json and catalog-records carry them. */
export interface ChangeStamps {
    photos: Record<string, PhotoStamps>;
    edits: Record<string, ChangeStamp>;
}
