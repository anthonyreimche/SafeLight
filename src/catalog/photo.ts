// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { DevelopParams } from "./develop-params";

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
  rotation: number; // baked-in display rotation, degrees CW (0/90/180/270)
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

/** A grid preview as a loader returns it, with the edit it shows. `previewEdit` is
 *  the edit its record named when it was read from the stored copy; one without it,
 *  such as a preview built from the photo's source file, shows none. It rides on
 *  the Blob because the project's reader also hands its result on as a plain Blob.
 *  `frame` is the upright size of the picture it was made from, for a library
 *  source's photo listed without a size, which takes it until its original is
 *  decoded. */
export type LoadedPreview = Blob & {
  readonly previewEdit?: string;
  readonly frame?: { readonly width: number; readonly height: number };
};

/** A photo record as catalog.json stores it. The live file handles, the preview
 *  blob and its object URL belong to the window holding the record. */
export type StoredPhoto = Omit<
  CatalogPhoto,
  "directoryHandle" | "fileHandle" | "thumbnailBlob" | "thumbnailUrl" | "missing"
>;

export function storedPhoto(photo: CatalogPhoto): StoredPhoto {
  const {
    directoryHandle: _d,
    fileHandle: _f,
    thumbnailBlob: _b,
    thumbnailUrl: _u,
    missing: _m,
    ...stored
  } = photo;
  return stored;
}

/** The record `stored`, which another window wrote, with this window's own
 *  handles, preview blob and URL, and missing mark, from `local`. A field the
 *  other window cleared by leaving it out is cleared here too. */
export function mergeStoredPhoto(local: CatalogPhoto, stored: StoredPhoto): CatalogPhoto {
  return {
    ...stored,
    directoryHandle: local.directoryHandle,
    fileHandle: local.fileHandle,
    thumbnailBlob: local.thumbnailBlob,
    thumbnailUrl: local.thumbnailUrl,
    ...(local.missing ? { missing: true } : {}),
  };
}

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
  subjectDistance?: number; // metres
  sceneCaptureType?: string;
  colorSpace?: string;
  artist?: string;
  copyright?: string;
  software?: string;
  imageDescription?: string;
  dateTimeOriginal?: string;
  subSecTimeOriginal?: string; // fractional-second digits of dateTimeOriginal
  orientation?: number; // EXIF Orientation tag (1..8)
  colorTemperature?: number; // as-shot WB in Kelvin (from AsShotNeutral / libraw)
  /** The camera's as-shot white balance multipliers (red, green, blue), green
   *  at 1: libraw's cam_mul, or 1 / AsShotNeutral for a DNG. The decode bakes
   *  them into the pixels; a white balance tool can measure against them.
   *  Photos imported before 3.2.5 learn them at their next Develop open. */
  asShotMultipliers?: [number, number, number];
  rawExposureBias?: number;  // EV the sensor sat below the tagged ISO (Fujifilm DR modes); the decode compensates it
  // EV the camera baseline adds to a RAW to reach its camera's brightness,
  // learned from the embedded JPEG at its first decode (raw/camera-match.ts);
  // null when that preview gave no usable match, so the maker table applies.
  baselineExposure?: number | null;
  // The Shadows the camera baseline adds with it (0 to 100), learned in the same
  // match; null beside a null exposure. Undefined on a photo matched before the
  // lift was learned, which is matched again.
  baselineShadows?: number | null;
  // The camera match version (raw/camera-match.ts) the two above were learned
  // by; a photo matched by an older one is matched again.
  cameraMatchVersion?: number;
  // The decoders they were learned from (image-decoders.ts chainSignature),
  // unset for libraw's; a photo decoded by others since is matched again.
  cameraMatchDecoders?: string;
  gpsLatitude?: number;  // decimal degrees (positive = N, negative = S)
  gpsLongitude?: number; // decimal degrees (positive = E, negative = W)
  gpsAltitude?: number;  // metres above sea level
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
  local?: { to: number | null };
  /** Set on a step that turned panel `panelId`'s own switch
   *  (PanelContribution.switch) on or off: it reads as its label alone, whatever
   *  else the switch set with it. Needs Safelight 3.2.10. */
  panelSwitch?: { panelId: string; on: boolean };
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
