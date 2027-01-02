// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The state of the app stores api.stores hands out. Written out here, not
// taken from the stores themselves, so the public shape is its own and the
// API's types import only core's leaf type modules (scoped-api.test.ts keeps
// the two in step).

import type { StoreApi, UseBoundStore } from "zustand";
import type {
  AppModule,
  CatalogPhoto,
  ColorLabel,
  CommitOptions,
  CurvePoint,
  DevelopParams,
  EditSnapshot,
  FlagStatus,
  Mask,
  RestorableFields,
  MaskAdjustments,
  SortDirection,
  SortField,
  StoredPhoto,
  ToneCurveChannel,
  ViewMode,
} from "@/catalog/types";
import type { ColorSpaceId } from "@/rendering/color-space";
import type { HistogramData } from "@/rendering/histogram";
import type { FolderNode } from "@/project/folder-node";

/** A store hook: call it with a selector in a component, or use its
 *  getState / setState / subscribe anywhere. */
export type AppStore<T> = UseBoundStore<StoreApi<T>>;

// ── Develop ──────────────────────────────────────────────────────────────────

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
  sourceSize: { width: number; height: number; fullWidth: number; fullHeight: number; native: boolean };
  /** Why the open photo's stored edit couldn't be read, or null. While set, the
   *  photo is open with no history, and its changes, undo and redo are not saved.
   *  Cleared by opening the photo again, or another one, successfully. */
  editError: string | null;

  setHistogram: (histogram: HistogramData | null) => void;
  setSourceSize: (width: number, height: number, full?: { width: number; height: number; native: boolean }) => void;
  /** Open a photo's stored edit. A change still uncommitted on the photo being
   *  left is committed to that photo first. */
  loadEdit: (photoId: string, asShotTemperature?: number) => Promise<void>;
  /** Take on the open photo's edit as the catalogue now holds it, after another
   *  window changed it. */
  reloadEdit: () => Promise<void>;
  setParam: <K extends keyof DevelopParams>(
    key: K,
    value: DevelopParams[K],
  ) => void;
  /** Set a dynamic parameter by qualified key (e.g. "core.exposure.exposure"). */
  setDynParam: (key: string, value: unknown) => void;
  /** Set multiple dynamic parameters at once. */
  setDynParams: (patch: Record<string, unknown>) => void;
  setToneCurve: (channel: ToneCurveChannel, points: CurvePoint[]) => void;
  /** Replace the live params wholesale (merge a partial preset over the current
   *  params first) and merge the preset's bag over the live one, committed as
   *  one undoable edit. The photo keeps its own process version. */
  applyPreset: (
    params: DevelopParams,
    paramBag?: Record<string, unknown>,
  ) => Promise<void>;
  /** Set (or clear with null) the render-only preview params, optionally with a
   *  preset's bag. No history write, no broadcast. With `{ exact: true }` the bag
   *  replaces the live one instead of layering over it and the params keep their
   *  own process version, so a past edit shows as stepping to it would (3.2.10). */
  setPreviewParams: (
    params: Partial<DevelopParams> | null,
    paramBag?: Record<string, unknown> | null,
    options?: { exact?: boolean },
  ) => void;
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

// ── Catalogue ──────────────────────────────────────────────────────────────────

/** A grid preview as a loader returns it, with the edit it shows. */
export type LoadedPreview = Blob & { readonly previewEdit?: string };

/** What a background rebuild of a photo changed (see mergeRebuiltPhoto). */
export type RebuiltChange = Partial<
  Pick<
    CatalogPhoto,
    | "thumbnailBlob"
    | "thumbnailUrl"
    | "previewEdit"
    | "width"
    | "height"
    | "rotation"
    | "exif"
    | "decodeError"
    | "fileSize"
    | "mimeType"
    | "dateCreated"
    | "metadataPending"
    | "undatedBy"
    | "fileReading"
    | "decodedAs"
    | "fileRevision"
    | "fileModified"
    | "fileHash"
  >
>;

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
  addPhotos: (
    photos: CatalogPhoto[],
    opts?: { afterId?: string },
  ) => Promise<void>;
  /** Finalize a progressive open with the authoritative list. */
  finalizeCatalog: (photos: CatalogPhoto[]) => void;
  /** Attach freshly read grid previews; returns the ids that took one. */
  mergeThumbnails: (updates: { id: string; blob: LoadedPreview }[]) => string[];
  /** Replace one photo record in place (same id). Persistence is the caller's job. */
  updatePhoto: (photo: CatalogPhoto) => void;
  /** Take only the fields in `change` onto the photo as the store holds it now. */
  mergeRebuiltPhoto: (id: string, change: RebuiltChange) => void;
  /** Replace one photo's preview blob in place. */
  replaceThumbnail: (id: string, blob: LoadedPreview) => void;
  /** Let go of previews the loader read; returns the ids let go. */
  dropThumbnails: (entries: { id: string; blob: LoadedPreview }[]) => string[];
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
  setStack: (ids: string[], opts?: { cover?: string }) => Promise<void>;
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
  setActivePhoto: (id: string | null, options?: { broadcast?: boolean }) => void;
}

// ── UI ───────────────────────────────────────────────────────────────────────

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
  setActiveFolder: (path: string | null, options?: { keepRecent?: boolean }) => void;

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

// ── Preferences ──────────────────────────────────────────────────────────────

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
export type ColorVisionFilter =
  | "none"
  | "protanopia"
  | "deuteranopia"
  | "tritanopia";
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
  // Interface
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

  // Accessibility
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

  // Startup
  restoreLastProject: boolean;

  // Library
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

  // Previews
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

  // Project history (Needs Safelight 3.2.10)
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

  // Develop cache
  rawCacheEnabled: boolean;
  rawCachePrefetch: boolean;
  rawCacheMaxEdge: 2048 | 3072 | 4096;

  // Render pipeline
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

  // Export defaults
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

  // Shortcuts
  singleKeyShortcuts: boolean;

  // Extensions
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

  // Updates
  checkForUpdates: boolean;
  updateChannel: UpdateChannel;
}

// ── Project ──────────────────────────────────────────────────────────────────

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
