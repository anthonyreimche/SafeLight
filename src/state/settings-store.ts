// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Global application preferences. One persisted zustand store, shared across
// windows via the storage event (same pattern as themes/layouts). Non-React
// modules read it with getSettings(); React components subscribe with
// useSettings(). Theme and layout are NOT duplicated here — they already have
// their own persisted stores; the Preferences dialogue drives them directly.

import { create } from "zustand";
import type { SortDirection, SortField } from "@/catalog/types";
import type { ColorSpaceId } from "@/rendering/color-space";
import type { UpdateChannel } from "@/update/update-checker";
import type { CoreKey } from "@/i18n/catalogue";
import {
  canonicalTag,
  isLanguageTag,
  markPageLanguage,
  resolveLanguage,
  systemLanguages,
  type LanguageSetting,
} from "@/i18n/languages";

export type ExportFormatPref = "image/jpeg" | "image/png" | "image/webp" | "image/tiff";

/** The surround shades, dark → light: pure black, darktable's own five-rung grey
 *  ladder centred on #777777 (the ~18% middle grey both darktable and Ansel use
 *  for the darkroom canvas, the standard for colour-critical viewing), then pure
 *  white. Black and white bracket the ladder for a darkroom-black or lightbox-
 *  white surround; middle grey stays the default. */
export const CANVAS_SURROUND_SHADES: { value: string; labelKey: CoreKey }[] = [
  { value: "#000000", labelKey: "settings.shade.black" },
  { value: "#3b3b3b", labelKey: "settings.shade.darkGrey" },
  { value: "#525252", labelKey: "settings.shade.grey" },
  { value: "#686868", labelKey: "settings.shade.midGrey" },
  { value: "#777777", labelKey: "settings.shade.middleGrey" },
  { value: "#8a8a8a", labelKey: "settings.shade.lightGrey" },
  { value: "#ffffff", labelKey: "settings.shade.white" },
];

/** Factory-default surround: the ~18% middle grey used for colour-critical
 *  viewing, and the rung the −/+ stepper falls back to when the stored shade
 *  isn't on the ladder. */
export const DEFAULT_CANVAS_SURROUND = "#777777";

/** Index of DEFAULT_CANVAS_SURROUND within CANVAS_SURROUND_SHADES. Derived so
 *  it stays correct as rungs are added at either end of the ladder. */
export const DEFAULT_CANVAS_SURROUND_INDEX = CANVAS_SURROUND_SHADES.findIndex(
  (s) => s.value === DEFAULT_CANVAS_SURROUND,
);

/** How grid previews are built for RAW files on import:
 *  - "auto": use the embedded camera JPEG when it's already at least the
 *    thumbnail resolution, otherwise render the sensor for a sharper preview.
 *  - "embedded": always use the embedded JPEG (fastest import, camera look).
 *  - "rendered": always decode the RAW sensor (slower, neutral/accurate). */
export type PreviewSource = "auto" | "embedded" | "rendered";

/** A cropped photo's thumbnail: the crop's result, or the whole frame with the
 *  crop marked. */
export const THUMBNAIL_CROPS = ["result", "frame"] as const;
export type ThumbnailCrop = (typeof THUMBNAIL_CROPS)[number];

/** Whether switching to a workspace that keeps other extension versions uses
 *  them: ask each time, always, or never. */
export const WORKSPACE_LOCK_SWAPS = ["ask", "always", "never"] as const;
export type WorkspaceLockSwap = (typeof WORKSPACE_LOCK_SWAPS)[number];

/** Which extensions a workspace's lock brings back: those that change how
 *  photos look (or that were never seen not to), or all of them. */
export const WORKSPACE_LOCK_SCOPES = ["pixels", "all"] as const;
export type WorkspaceLockScope = (typeof WORKSPACE_LOCK_SCOPES)[number];

/** How api.ui.Badge's chips look: the keyword chip, or the compact pill. */
export const CHIP_STYLES = ["chip", "pill"] as const;
export type ChipStyle = (typeof CHIP_STYLES)[number];

/** The tint behind a selected list row: the accent at 20%, or surface 3. */
export const SELECTED_ROW_STYLES = ["accent", "neutral"] as const;
export type SelectedRowStyle = (typeof SELECTED_ROW_STYLES)[number];

/** What a switched-off effect's Section does with its controls: hides them, or
 *  greys them out of reach. */
export const OFF_EFFECT_CONTROLS = ["hide", "dim"] as const;
export type OffEffectControls = (typeof OFF_EFFECT_CONTROLS)[number];

/** How a panel header's power switch shows a panel switched off: crossed out,
 *  or dimmed beside a bright switch that's on. */
export const PANEL_SWITCH_LOOKS = ["crossed", "dim"] as const;
export type PanelSwitchLook = (typeof PANEL_SWITCH_LOOKS)[number];

/** Per-theme custom UI colour overrides: theme id → (CSS custom property → hex).
 *  Layered over the active theme (and over high contrast) by the accessibility
 *  extension; absent keys fall back to the theme's own value. */
export type ColorOverrides = Record<string, Record<string, string>>;

/** A pop-up window's size in layout px, per side: a side never resized is
 *  absent and keeps the window's usual size. */
export interface WindowSize {
  width?: number;
  height?: number;
}

/** Colour-vision simulation filter applied over the whole window so you can
 *  check how the UI and your photo read to colour-blind viewers. "none" = off. */
export type ColorVisionFilter =
  | "none"
  | "protanopia"
  | "deuteranopia"
  | "tritanopia";

/** The maximum zooms Preferences offers for Develop's view, as scales. */
export const DEVELOP_MAX_ZOOMS = [2, 4, 8, 16] as const;
export type DevelopMaxZoom = (typeof DEVELOP_MAX_ZOOMS)[number];

/** The zoom buttons Develop's status bar can show, as scales. */
export const DEVELOP_ZOOM_STOPS: readonly number[] = [0.25, 0.5, 1, 1.5, 2, 3, 4, 8, 16];

/** A zoom scale as the status bar and Preferences write it: 1.5 → "150%". */
export const formatZoom = (scale: number): string => `${Math.round(scale * 100)}%`;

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

export interface AppSettings {
  // ── Interface ──────────────────────────────────────────────────────────
  /** The interface's language: "system" (the default) follows the system's
   *  languages when Safelight has one of them, else English; or a language's
   *  BCP 47 code, such as "fr" or one added from a file. Extensions follow it
   *  too (api.i18n). */
  language: LanguageSetting;
  /** Whole-UI zoom (0.8–2.0). Applied as CSS zoom on <body>. Doubles as the
   *  "scale beyond 100%" accessibility control — the px-based typography scales
   *  with it, so this is how text is enlarged. */
  uiScale: number;
  /** Reduce motion: disables spinners/animated affordances where practical. */
  reduceMotion: boolean;
  /** UI font: CSS font-family string. "" = the built-in stack (Afacad). */
  uiFont: string;
  /** The look of every chip, a Badge with a tone or a remove button: "chip"
   *  (the default) is 10px on a 4px corner with the accent tint behind an
   *  accent chip; "pill" is the 9px grey pill a plain Badge is. Applied as
   *  html.sl-chip-pill. */
  chipStyle: ChipStyle;
  /** The tint behind a selected list row, api.ui.ListRow's and core's own:
   *  "accent" (the default) is the accent at 20%; "neutral" is surface 3.
   *  Applied as html.sl-row-selected-neutral, which index.css turns into
   *  --sl-row-selected. */
  selectedRowStyle: SelectedRowStyle;
  /** Use a fixed neutral-grey shade behind the image in Develop (see
   *  canvasSurround), independent of the theme. On by default — a middle-grey
   *  surround keeps brightness/contrast/saturation perception accurate while
   *  editing, like darktable/Ansel. Off = the surround follows the active
   *  theme's surface-0 instead. */
  canvasSurroundOverride: boolean;
  /** The fixed surround shade used when canvasSurroundOverride is on. One of
   *  CANVAS_SURROUND_SHADES (black, white, or a neutral grey hex). Defaults to
   *  middle grey. */
  canvasSurround: string;
  /** Width of the white colour-assessment mat as a percentage of the smaller
   *  viewport dimension (resolution-independent). Tunable so the band reads
   *  right on any display size. */
  assessBorderPct: number;
  /** How much the app behind a window-style pop-up (Preferences, Extensions)
   *  is dimmed: the backdrop's black opacity, 0 (no dimming) – 0.8. Default
   *  0.6. Lower it to keep the photo visible while a window is open. */
  windowDim: number;
  /** Clicking a slider jumps its value to the cursor position, then continues
   *  as a drag from there. Off (the default) keeps the relative drag-to-adjust
   *  model: a click grabs the current value and only movement changes it. */
  sliderJumpToCursor: boolean;
  /** Decorative colour in controls is drawn: a Slider's colour track, a
   *  NodeCurveEditor's axis strip and a MarkerStrip's band. Off (the default)
   *  draws them plain, to keep colour in the interface from pulling the eye
   *  off the photo. Colour pickers always show colour (the colour is the value
   *  chosen), and colours that are the information, such as histograms and
   *  per-channel curves, are never touched. */
  colourInControls: boolean;
  /** The plain wheel over a closed dropdown picks the previous or next option.
   *  Off (the default) leaves the wheel to scroll the panel, and only
   *  Shift+wheel changes the dropdown. */
  dropdownWheelSelect: boolean;
  /** What a pen's pressure changes on the brush every painting tool shares
   *  (modules/develop/brush-pressure.ts): its opacity (the default), its flow
   *  and its size, each as a share of its setting. With all three off, a pen
   *  paints as a mouse does. */
  penPressureOpacity: boolean;
  penPressureFlow: boolean;
  penPressureSize: boolean;
  /** In a field that suggests values as you type, such as api.ui.KeywordInput,
   *  the first suggestion starts highlighted, so Enter takes it. Off, nothing is
   *  highlighted until an arrow key moves into the list, and Enter keeps what
   *  was typed. On by default. */
  highlightTopSuggestion: boolean;
  /** Collapsing or expanding a dock panel while a saved layout is picked writes
   *  the change into that layout. Off = the edit turns the layout into Custom,
   *  like any other dock edit, until it is saved with ↻. */
  autoSaveCollapsedPanels: boolean;
  /** Expanding a dock panel by clicking its header collapses the other panels
   *  in its column, and Alt+click toggles the panel on its own. Off (the
   *  default) is the other way round: a click toggles one panel, and Alt+click
   *  expands it and collapses the others. */
  soloPanels: boolean;
  /** Dock panels pinned in a side column: each keeps its place in the column
   *  but sticks to the top of it once scrolled there, under any pinned above
   *  it. A choice about the panel, so it holds in every layout and module. */
  pinnedPanels: string[];
  /** Floating dock panels get a bottom edge and corner that set their height,
   *  up to the workspace's. Off (the default), a floating panel takes its
   *  natural height and any height it was given waits for the setting. */
  floatPanelHeight: boolean;
  /** How far the other dock panels and the bars fade around the expanded panel
   *  in use: 0 (the default, no dimming) – 0.8. The photo and its surround
   *  never do (#542). */
  panelDim: number;
  /** A dot in a dock panel's header while the panel's effect changes the
   *  photo open in Develop, or at least one photo selected in the Library
   *  (#371). Off by default. */
  panelEffectDots: boolean;
  /** What api.ui.Section does with its body while the effect it switches is
   *  off: "hide" (the default) leaves only the header and its switch; "dim"
   *  keeps the controls in view, greyed out and out of reach. */
  offEffectControls: OffEffectControls;
  /** How a dock panel's power switch shows a panel switched off with its
   *  settings kept: "crossed" (the default) crosses the power icon out;
   *  "dim" dims it, and a switch that's on is bright (#388). A panel at its
   *  defaults shows dimmed either way. */
  panelSwitchLook: PanelSwitchLook;

  // ── Accessibility ──────────────────────────────────────────────────────
  // All off/neutral by default: the themes ship as designed, and a user who
  // needs more enables these opt-in overrides. Applied in accessibility.ts.
  /** Override the active theme's text/surface/accent vars with a maximal-
   *  contrast palette (dark polarity for the Dark and Neutral themes, light for
   *  the Light theme). Lets users who can't read the as-designed mid-grey chrome
   *  force WCAG-AA contrast without changing the default look for everyone. */
  highContrast: boolean;
  /** Always-visible keyboard focus ring (a thick outline on :focus-visible),
   *  for users who navigate by keyboard or need a stronger focus cue. */
  strongFocus: boolean;
  /** Colour-vision simulation applied to the whole window (see ColorVisionFilter).
   *  A proofing/empathy aid — it filters the photo too, so turn it off for
   *  colour-critical editing. */
  colorVisionFilter: ColorVisionFilter;
  /** Enlarge the smallest UI labels and drop their all-caps + wide-tracking
   *  styling, which is hardest to read at size — the labels are otherwise 9–11px
   *  and some are uppercase. */
  largerText: boolean;
  /** Grow interactive controls to a comfortable minimum hit target (WCAG 2.2
   *  SC 2.5.8, ≥24px) for pointer/motor accessibility. */
  largerControls: boolean;
  /** Render the all-caps section headings in Title Case (capitalize the first
   *  letter of each word) instead of UPPERCASE — easier to read for some users,
   *  since all-caps slows word recognition. */
  lowercaseHeadings: boolean;
  /** Make the decorative translucent backgrounds opaque so edges and content
   *  read clearly. */
  reduceTransparency: boolean;
  /** Write the name of a photo's colour label on its thumbnail and in its list
   *  row, so labels can be told apart without their colour. */
  showLabelNames: boolean;
  /** Also follow the OS's own accessibility preferences — reduced motion,
   *  increased contrast, reduced transparency — on top of the toggles above. On
   *  by default; the explicit toggles can only ADD to what the OS asks for (they
   *  never switch an OS preference back off). Applied in accessibility.ts. */
  syncOSAccessibility: boolean;
  /** Opt-in on-canvas keyboard editing for direct-manipulation tools (tone-curve
   *  points, mask handles, viewport pan/zoom). Off by default; the numeric
   *  fallbacks (curve In/Out, mask geometry) are always available. Gated through
   *  the accessibility extension — see useKeyboardCanvasEditing. */
  keyboardCanvasEditing: boolean;
  /** Per-theme custom colour overrides (see ColorOverrides). Edited in
   *  Preferences ▸ Accessibility ▸ Custom colours; applied in accessibility.ts. */
  colorOverrides: ColorOverrides;
  /** Draw the selection/focus highlight rings in the canvas editors (e.g. the
   *  ring on the selected tone-curve point). On by default; turn off to hide
   *  those visible editing highlights. */
  editingHighlights: boolean;

  // ── Startup ────────────────────────────────────────────────────────────
  /** Reopen the most-recently-used project on launch instead of the welcome
   *  grid. Falls back to the grid if the folder can't be reopened. */
  restoreLastProject: boolean;

  // ── Library ────────────────────────────────────────────────────────────
  defaultGridSize: number; // px, 120–360
  defaultSortField: SortField;
  defaultSortDirection: SortDirection;
  /** Prompt for confirmation before removing photos from the catalogue. */
  confirmRemovePhotos: boolean;
  /** When a folder is selected, also show photos in its subfolders. Off =
   *  only photos directly inside the selected folder. */
  showSubfolderPhotos: boolean;
  /** Show each photo's file type (NEF, JPG) on its grid and Filmstrip thumbnail. */
  thumbnailFileType: boolean;
  /** Mark the grid and Filmstrip thumbnails of photos with an edit. */
  thumbnailEdited: boolean;
  /** How a cropped photo's grid and Filmstrip thumbnail reads: the crop's
   *  result, or the whole frame with the crop bright and the rest darkened. */
  thumbnailCrop: ThumbnailCrop;
  /** How many recently edited photos, from every folder, the Library's Recent
   *  scope keeps (src/project/recent-edits.ts). */
  recentEditsLimit: number;

  // ── Previews / thumbnails ──────────────────────────────────────────────
  /** How RAW grid previews are built on import (see PreviewSource). */
  previewSource: PreviewSource;
  /** Long edge of rendered thumbnails (quality vs. memory/speed). */
  thumbMaxEdge: 320 | 640 | 960;
  /** Persist grid previews to <project>/.safelight/previews. Off = memory-only,
   *  rebuilt on demand each open (keeps the project folder small). */
  persistPreviews: boolean;
  /** Each format's decoders in the order they're tried, by format id (see
   *  image-decoders.ts). A format left out tries core's own decoder first. */
  decoderOrder: Record<string, string[]>;
  /** Where a project's .safelight working dir (catalog/previews/cache) lives:
   *  - "in-folder": beside the photos, in <project>/.safelight. A read-only
   *    source (e.g. a memory card) that can't host one falls back to the separate
   *    location automatically.
   *  - "external": always under externalCatalogDir, regardless of writeability —
   *    keeps photo folders clean and catalogues on fast storage. Native only. */
  catalogLocation: "in-folder" | "external";
  /** Base directory for "external" catalogues and for read-only source fallbacks,
   *  which can't host their own .safelight. "" = the app's own data directory. An
   *  absolute path overrides it (e.g. a fast scratch SSD). Each source folder gets
   *  its own subdirectory, keyed by path so it's stable across opens. Native only. */
  externalCatalogDir: string;

  // ── Project history ────────────────────────────────────────────────────
  /** The name a project's history records as each commit's author. Studio
   *  Collab sets it from its profile name; empty until someone gives one. */
  personName: string;
  /** The e-mail address commits record beside the name; may stay empty. */
  personEmail: string;
  /** Commit a project's changes to its history when the project is closed or
   *  another opened, and on the next open for an app that quit with changes. */
  historyCommitOnClose: boolean;
  /** Commit before a change to many photos at once (Paste Settings, Sync). */
  historyCommitBeforeBatch: boolean;
  /** Per-photo data files (an extension's warp field, say) larger than this,
   *  in MB, are left out of the history. */
  historyDataFileLimitMB: number;

  // ── Develop cache ──────────────────────────────────────────────────────
  /** Cache decoded RAW develop previews (IndexedDB or <project>/.safelight/raw).
   *  Master switch: off = never read or write the develop cache. */
  rawCacheEnabled: boolean;
  /** When caching is on, pre-decode the whole catalogue on open ("Cache all").
   *  Off = "As needed": only cache photos as they're opened in Develop. */
  rawCachePrefetch: boolean;
  /** Long-edge cap of cached previews (bigger = sharper re-opens, more disk). */
  rawCacheMaxEdge: 2048 | 3072 | 4096;

  // ── Render pipeline ────────────────────────────────────────────────────
  /** Resolution cap of the Develop render buffer (true 1:1 zoom vs. memory). */
  developMaxEdge: 2560 | 3072 | 4096 | 6144 | 8192;
  /** Sharpen the visible area from the original when zoomed past the render buffer. */
  developDynamicDetail: boolean;
  /** GPU memory budget (bytes) for resident decoded RAW sources. Larger keeps
   *  more photos ready for instant re-open and crisp zoom, at the cost of VRAM. */
  gpuSourceCacheBytes: number;
  /** Background-decode the previous/next photo while editing so navigating to it
   *  is instant. Off saves CPU/VRAM at the cost of a decode on each step. */
  developPrefetchNeighbors: boolean;
  /** Lets the heal/clone copy of a photo with the older processing be 16-bit instead of
   *  8-bit, on graphics cards that support it. Newer photos ignore it. Read when a
   *  window's renderer starts and at each export. */
  highBitDepth: boolean;
  /** Recompute the histogram on every render (off = after edits settle). */
  liveHistogram: boolean;
  /** Zoom a photo opens at in Develop: fit-to-window or 100% (1:1). */
  developOpenZoom: "fit" | "100";
  /** How far in Develop's view zooms, as a scale (8 = 800%). One of
   *  DEVELOP_MAX_ZOOMS. */
  developMaxZoom: DevelopMaxZoom;
  /** The zoom buttons Develop's status bar shows after Fit, as scales, in
   *  order. Picked from DEVELOP_ZOOM_STOPS; ones past developMaxZoom are hidden. */
  developZoomStops: number[];
  /** The monitor's ICC profile the Develop view converts to; "" = none.
   *  Linux only: Windows and macOS convert the window themselves. */
  displayProfilePath: string;

  // ── Export defaults ────────────────────────────────────────────────────
  exportFormat: ExportFormatPref;
  exportQuality: number; // 1–100
  exportLongEdge: number | null; // null = original
  exportBundle: boolean; // zip when exporting multiple
  /** Output colour space; converts pixels and embeds the matching ICC profile. */
  exportColorSpace: ColorSpaceId;
  /** Default bits per sample for TIFF export (8 or 16). */
  exportTiffBitDepth: 8 | 16;
  /** Default bits per sample for PNG export (8 or 16). 8 unlike TIFF's 16: a
   *  16-bit PNG is large and slow to encode, and most viewers show it as 8-bit,
   *  so no PNG turns 16-bit unasked. */
  exportPngBitDepth: 8 | 16;
  /** Carry the source photo's EXIF (camera, lens, exposure) into exports.
   *  Off by default — exports have always shipped clean, and quietly starting
   *  to embed metadata would break that privacy promise. Opt-in only. */
  exportIncludeMetadata: boolean;
  /** Keep GPS location tags when metadata is included. A second opt-in:
   *  position data is easy to leak and hard to recall. */
  exportIncludeLocation: boolean;
  /** What a folder export does with a file of the same name already there:
   *  write beside it with a number, or replace it. A photo's original is never
   *  replaced. */
  exportIfExists: "number" | "replace";
  /** Saved export presets (format + quality + resolution + sharpening). */
  exportPresets: ExportPreset[];

  // ── Shortcuts ──────────────────────────────────────────────────────────
  /** Single-letter shortcuts (G/D/F). Tab and Ctrl-combos always work. */
  singleKeyShortcuts: boolean;

  // ── Extensions ─────────────────────────────────────────────────────────
  /** GitHub topic that marks official extensions in the browser. */
  extensionTopic: string;
  /** Check installed extensions for newer releases on launch (shows a badge). */
  checkExtensionUpdates: boolean;
  /** Silently install extension updates in the background when found. */
  autoUpdateExtensions: boolean;
  /** Only allow installing extensions on the verified allowlist. Off by default;
   *  a strict gate for cautious users / managed deployments. */
  onlyVerifiedExtensions: boolean;
  /** Switching to a workspace that keeps other extension versions: ask, use
   *  them, or keep the installed ones. A version that hasn't been reviewed
   *  still asks, whatever this says. */
  workspaceLockSwap: WorkspaceLockSwap;
  /** Which extensions a workspace's lock brings back. */
  workspaceLockScope: WorkspaceLockScope;
  /** The Extensions window opens maximized, filling the app window like a
   *  module, instead of as the centred pop-up. Set by its titlebar button. */
  extensionsMaximized: boolean;
  /** The Preferences window opens maximized, filling the app below the top
   *  bar, instead of as the centred pop-up. Set by its titlebar button. */
  preferencesMaximized: boolean;
  /** The size each pop-up window (Preferences, Extensions, …) was last resized
   *  to, by its ModalWindow sizeKey, so it reopens at it. */
  windowSizes: Record<string, WindowSize>;

  // ── Updates ────────────────────────────────────────────────────────────
  /** Check GitHub for a newer release on startup and show a banner. */
  checkForUpdates: boolean;
  /** Which releases trigger a notification: "all" includes pre-releases,
   *  "stable" only full releases. */
  updateChannel: UpdateChannel;
}

/** The font stack the interface used before Afacad; offered as a preset. */
export const MONO_FONT_STACK =
  '"JetBrains Mono", "SF Mono", "Cascadia Code", "Fira Code", ui-monospace, monospace';

/** The built-in interface font stack: index.css's --font-mono, which an empty
 *  uiFont falls back to. Previews need it literally, because picking a font
 *  overrides --font-mono inline. A test keeps the two in step. */
export const DEFAULT_UI_FONT_STACK =
  '"Afacad", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** Interface fonts offered by Preferences and the welcome setup, each with
 *  the catalogue key of its name. The empty value is the built-in stack. */
export const UI_FONT_PRESETS: { value: string; labelKey: CoreKey }[] = [
  { value: "", labelKey: "settings.uiFont.afacad" },
  { value: MONO_FONT_STACK, labelKey: "settings.uiFont.jetbrainsMono" },
  {
    value: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    labelKey: "settings.uiFont.systemSans",
  },
  { value: "Inter, system-ui, sans-serif", labelKey: "settings.uiFont.inter" },
  { value: 'Georgia, "Times New Roman", serif', labelKey: "settings.uiFont.serif" },
];

export const UI_SCALE_MIN = 0.8;
export const UI_SCALE_MAX = 2;

export const PANEL_DIM_MAX = 0.8;

/** One 10% step of the interface scale, on the 10% grid: a value between
 *  stops (105% from the old 5% slider) moves to the next stop in that
 *  direction, and an out-of-range value steps back into range. */
export function stepUiScale(value: number, direction: -1 | 1): number {
  const tenths = value * 10;
  const next =
    direction > 0
      ? Math.floor(tenths + 1e-6) + 1
      : Math.ceil(tenths - 1e-6) - 1;
  return Math.min(UI_SCALE_MAX, Math.max(UI_SCALE_MIN, next / 10));
}

export const canStepUiScale = (value: number, direction: -1 | 1): boolean =>
  direction > 0 ? value < UI_SCALE_MAX - 1e-6 : value > UI_SCALE_MIN + 1e-6;

export const DEFAULT_SETTINGS: AppSettings = {
  language: "system",
  uiScale: 1,
  reduceMotion: false,
  uiFont: "",
  chipStyle: "chip",
  selectedRowStyle: "accent",
  canvasSurroundOverride: true,
  canvasSurround: DEFAULT_CANVAS_SURROUND,
  assessBorderPct: 4.5,
  windowDim: 0.6,
  sliderJumpToCursor: false,
  colourInControls: false,
  dropdownWheelSelect: false,
  penPressureOpacity: true,
  penPressureFlow: false,
  penPressureSize: false,
  highlightTopSuggestion: true,
  autoSaveCollapsedPanels: true,
  soloPanels: false,
  pinnedPanels: [],
  floatPanelHeight: false,
  panelDim: 0,
  panelEffectDots: false,
  offEffectControls: "hide",
  panelSwitchLook: "crossed",
  highContrast: false,
  strongFocus: false,
  colorVisionFilter: "none",
  largerText: false,
  largerControls: false,
  lowercaseHeadings: false,
  reduceTransparency: false,
  showLabelNames: false,
  syncOSAccessibility: true,
  keyboardCanvasEditing: false,
  colorOverrides: {},
  editingHighlights: true,
  restoreLastProject: false,
  defaultGridSize: 200,
  defaultSortField: "dateImported",
  defaultSortDirection: "desc",
  confirmRemovePhotos: true,
  showSubfolderPhotos: false,
  thumbnailFileType: false,
  thumbnailEdited: true,
  thumbnailCrop: "result",
  recentEditsLimit: 50,
  previewSource: "auto",
  thumbMaxEdge: 640,
  persistPreviews: true,
  decoderOrder: {},
  catalogLocation: "in-folder",
  externalCatalogDir: "",
  personName: "",
  personEmail: "",
  historyCommitOnClose: true,
  historyCommitBeforeBatch: true,
  historyDataFileLimitMB: 8,
  rawCacheEnabled: true,
  rawCachePrefetch: true,
  rawCacheMaxEdge: 3072,
  developMaxEdge: 4096,
  developDynamicDetail: true,
  gpuSourceCacheBytes: 512 * 1024 * 1024,
  developPrefetchNeighbors: true,
  highBitDepth: true,
  liveHistogram: true,
  developOpenZoom: "fit",
  developMaxZoom: 8,
  developZoomStops: [0.25, 0.5, 1, 1.5, 2],
  displayProfilePath: "",
  exportFormat: "image/jpeg",
  exportQuality: 90,
  exportLongEdge: null,
  exportBundle: true,
  exportColorSpace: "srgb",
  exportTiffBitDepth: 16,
  exportPngBitDepth: 8,
  exportIncludeMetadata: false,
  exportIncludeLocation: false,
  exportIfExists: "number",
  exportPresets: [],
  singleKeyShortcuts: true,
  extensionTopic: "safelight-extension",
  checkExtensionUpdates: true,
  autoUpdateExtensions: false,
  onlyVerifiedExtensions: false,
  workspaceLockSwap: "ask",
  workspaceLockScope: "pixels",
  extensionsMaximized: false,
  preferencesMaximized: false,
  windowSizes: {},
  checkForUpdates: true,
  updateChannel: "stable",
};

const KEY = "sl_settings_v1";

// Stamped into every payload saved since the panel effect dots turned off by
// default. A payload without it was saved by 3.2.11, whose stored true for
// panelEffectDots was that build's default, not a choice.
const DOTS_OFF_BY_DEFAULT = "panelEffectDotsOffByDefault";

/** Written only by updateSettings, i.e. by a person's choice. */
export const SETTINGS_STORAGE_KEY = KEY;

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const isSide = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

/** The sizes with a positive width or height, keeping only those sides. */
function validWindowSizes(value: Record<string, unknown>): Record<string, WindowSize> {
  const out: Record<string, WindowSize> = {};
  for (const [key, size] of Object.entries(value)) {
    if (!isPlainObject(size)) continue;
    const kept: WindowSize = {};
    if (isSide(size.width)) kept.width = size.width;
    if (isSide(size.height)) kept.height = size.height;
    if (kept.width !== undefined || kept.height !== undefined) out[key] = kept;
  }
  return out;
}

/** The value if it fits setting `key`, else undefined (no setting is undefined).
 *  The scale is clamped rather than refused, except when it isn't a positive
 *  number: a zero or negative CSS zoom blanks the window. The dimming around a
 *  panel is clamped too, so nothing fades out of sight. The zoom stops keep
 *  the offered ones they name, in the offered order. */
function validSetting(key: keyof AppSettings, value: unknown): unknown {
  const fallback: unknown = DEFAULT_SETTINGS[key];
  if (key === "exportLongEdge") {
    return value === null || (typeof value === "number" && Number.isFinite(value) && value > 0)
      ? value
      : undefined;
  }
  if (key === "uiScale") {
    return typeof value === "number" && Number.isFinite(value) && value > 0
      ? Math.min(UI_SCALE_MAX, Math.max(UI_SCALE_MIN, value))
      : undefined;
  }
  if (key === "panelDim") {
    return typeof value === "number" && Number.isFinite(value)
      ? Math.min(PANEL_DIM_MAX, Math.max(0, value))
      : undefined;
  }
  if (key === "pinnedPanels") {
    return Array.isArray(value)
      ? value.filter((id): id is string => typeof id === "string")
      : undefined;
  }
  if (key === "windowSizes") return isPlainObject(value) ? validWindowSizes(value) : undefined;
  if (key === "developMaxZoom") return DEVELOP_MAX_ZOOMS.find((z) => z === value);
  if (key === "thumbnailCrop") return THUMBNAIL_CROPS.find((c) => c === value);
  // A language added from a file is known only once its file is read.
  if (key === "language") return value === "system" || (isLanguageTag(value) && canonicalTag(value) === value) ? value : undefined;
  if (key === "chipStyle") return CHIP_STYLES.find((c) => c === value);
  if (key === "workspaceLockSwap") return WORKSPACE_LOCK_SWAPS.find((c) => c === value);
  if (key === "workspaceLockScope") return WORKSPACE_LOCK_SCOPES.find((c) => c === value);
  if (key === "selectedRowStyle") return SELECTED_ROW_STYLES.find((c) => c === value);
  if (key === "offEffectControls") return OFF_EFFECT_CONTROLS.find((c) => c === value);
  if (key === "panelSwitchLook") return PANEL_SWITCH_LOOKS.find((c) => c === value);
  if (key === "developZoomStops") {
    return Array.isArray(value)
      ? DEVELOP_ZOOM_STOPS.filter((stop) => value.includes(stop))
      : undefined;
  }
  if (typeof fallback === "number") {
    return typeof value === "number" && Number.isFinite(value) ? value : undefined;
  }
  if (Array.isArray(fallback)) return Array.isArray(value) ? value : undefined;
  if (isPlainObject(fallback)) return isPlainObject(value) ? value : undefined;
  return typeof value === typeof fallback ? value : undefined;
}

/** The entries of `input` that are known settings holding a value of the right
 *  shape. JSON turns NaN and Infinity into null, which lands here as invalid. */
function sanitizeSettings(input: Record<string, unknown>): Partial<AppSettings> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof AppSettings)[]) {
    if (!Object.hasOwn(input, key)) continue;
    const value = validSetting(key, input[key]);
    if (value !== undefined) out[key] = value;
  }
  return out as Partial<AppSettings>;
}

/** Layer a persisted payload over the defaults, or null if it isn't one. Shared
 *  by the boot-time read and the cross-window storage event so a settings object
 *  written by any build is validated and migrated exactly once, the same way. */
function parseSettings(raw: string): AppSettings | null {
  let stored: unknown;
  try {
    stored = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isPlainObject(stored)) return null;
  const s: AppSettings = { ...stored, ...DEFAULT_SETTINGS, ...sanitizeSettings(stored) };
  // updateChannel used to be "minor" | "patch" (version-number granularity);
  // neither expressed pre-release intent, so both fold into "stable".
  if (s.updateChannel !== "all" && s.updateChannel !== "stable") {
    s.updateChannel = "stable";
  }
  if (!Object.hasOwn(stored, DOTS_OFF_BY_DEFAULT)) s.panelEffectDots = false;
  return s;
}

function load(): AppSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return parseSettings(raw) ?? { ...DEFAULT_SETTINGS };
  } catch {}
  return { ...DEFAULT_SETTINGS };
}

export const useSettings = create<AppSettings>(() => load());

export const getSettings = (): AppSettings => useSettings.getState();

function applySideEffects(s: AppSettings): void {
  markPageLanguage(resolveLanguage(s.language, systemLanguages()));
  // CSS zoom scales the whole px-based UI cleanly in Chromium.
  (document.body.style as CSSStyleDeclaration & { zoom: string }).zoom =
    s.uiScale === 1 ? "" : String(s.uiScale);
  // The zoom multiplies vh/vw too, so a 70vh cap outgrows the window at high
  // scales; such caps divide by this to stay in window terms (#330):
  // max-h-[calc(70vh/var(--sl-ui-scale,1))].
  if (s.uiScale === 1) {
    document.documentElement.style.removeProperty("--sl-ui-scale");
  } else {
    document.documentElement.style.setProperty("--sl-ui-scale", String(s.uiScale));
  }
  // Reduce-motion holds even when the accessibility extension is disabled. Both
  // this and the extension's applyAccessibility write the class absolutely, so
  // both MUST resolve it to the same value — manual OR the OS signal — or the two
  // uncoordinated writes race and clobber each other.
  const osReduceMotion =
    typeof window !== "undefined" && window.matchMedia
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false;
  document.documentElement.classList.toggle(
    "sl-reduce-motion",
    s.reduceMotion || osReduceMotion,
  );
  // Body font-family reads var(--font-mono); an inline :root override wins.
  if (s.uiFont) {
    document.documentElement.style.setProperty("--font-mono", s.uiFont);
  } else {
    document.documentElement.style.removeProperty("--font-mono");
  }
  document.documentElement.classList.toggle("sl-chip-pill", s.chipStyle === "pill");
  document.documentElement.classList.toggle("sl-row-selected-neutral", s.selectedRowStyle === "neutral");
  // Canvas surround override: set a fixed shade on :root, or remove it so the
  // surround falls back to the theme's --color-surface-0 (see ViewportImage).
  if (s.canvasSurroundOverride) {
    document.documentElement.style.setProperty(
      "--color-canvas-surround",
      s.canvasSurround,
    );
  } else {
    document.documentElement.style.removeProperty("--color-canvas-surround");
  }
}

export function updateSettings(patch: Partial<AppSettings>): void {
  useSettings.setState(sanitizeSettings(patch));
  const s = useSettings.getState();
  applySideEffects(s);
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...s, [DOTS_OFF_BY_DEFAULT]: true }));
  } catch {}
}

// Whether and how Safelight updates itself and its extensions stays the user's
// call in Preferences.
const EXTENSION_LOCKED_SETTINGS = [
  "checkExtensionUpdates",
  "autoUpdateExtensions",
  "checkForUpdates",
  "updateChannel",
  // Both decide whether extension code is fetched and run on a workspace switch.
  "workspaceLockSwap",
  "workspaceLockScope",
] as const satisfies readonly (keyof AppSettings)[];

/** updateSettings for extensions (api.appSettings.update): the update policy
 *  keys are dropped with a warning, the rest applies. */
export function updateSettingsFromExtension(patch: Partial<AppSettings>): void {
  const allowed: Partial<AppSettings> = { ...patch };
  const dropped = EXTENSION_LOCKED_SETTINGS.filter((k) => k in allowed);
  for (const k of dropped) delete allowed[k];
  if (dropped.length)
    console.warn(`[extensions] update settings can only be changed in Preferences; ignored ${dropped.join(", ")}`);
  updateSettings(allowed);
}

export function resetSettings(): void {
  updateSettings({ ...DEFAULT_SETTINGS });
}

/** Step the Develop surround one rung darker (-1) or lighter (+1) through
 *  CANVAS_SURROUND_SHADES, pinning a fixed shade (so it works even when the
 *  surround was following the theme). Shared by the toolbar widget and the
 *  keybindings. Clamps at the ends of the ladder. */
export function stepCanvasSurround(dir: -1 | 1): void {
  const found = CANVAS_SURROUND_SHADES.findIndex(
    (s) => s.value === getSettings().canvasSurround,
  );
  // -1 (no stored shade) falls back to the middle-grey rung.
  const idx = found === -1 ? DEFAULT_CANVAS_SURROUND_INDEX : found;
  const next = Math.min(
    CANVAS_SURROUND_SHADES.length - 1,
    Math.max(0, idx + dir),
  );
  updateSettings({
    canvasSurroundOverride: true,
    canvasSurround: CANVAS_SURROUND_SHADES[next].value,
  });
}

/** Call once at boot: apply side effects and follow changes in other windows. */
export function initSettings(): void {
  applySideEffects(useSettings.getState());
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY || !e.newValue) return;
    const s = parseSettings(e.newValue);
    if (!s) return;
    useSettings.setState(s);
    applySideEffects(s);
  });
}
