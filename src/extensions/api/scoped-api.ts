// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type {
  CatalogHooksContribution,
  BrushTipContribution,
  CursorContribution,
  ExportProcessorContribution,
  FilenameTemplateContribution,
  GridFilterContribution,
  GridMenuItemContribution,
  KeyActionContribution,
  KeybindingInfo,
  LayoutContribution,
  LayoutMenuContribution,
  ModuleLayoutDef,
  ExtensionFile,
  SavedLayout,
  SavedLayoutInput,
  LibraryGroupingContribution,
  LibrarySortContribution,
  ModuleContribution,
  ModuleId,
  PanelContribution,
  DockPanelPlacement,
  PanelHeaderAccessoryContribution,
  PanelPlacement,
  ParamFormatOptions,
  PipelineContribution,
  PresetImporterContribution,
  ProcessingStageContribution,
  SettingsContribution,
  SliderIconContribution,
  SlotContribution,
  StageTextureData,
  StageTextureProviderOptions,
  StageVariantUse,
  StylesheetContribution,
  ThemeContribution,
  ThumbnailBadgeContribution,
  ThumbnailFinisherContribution,
  TopBarButtonContribution,
  WindowContribution,
} from "./contributions";
import type { JSX, MemoExoticComponent } from "react";
import type {
  ContextMenuProps,
  CurveEditorProps,
  DevelopCanvasProps,
  DevFolderControlsProps,
  HistogramProps,
  MaskScopeProps,
  PanelProps,
  PanelSwitchBodyProps,
  PanelSwitchButtonProps,
  PhotoListRowProps,
  ScaleStepperProps,
  SliderProps,
  SlotProps,
  ThumbnailProps,
  UIKit,
} from "./components";
import type {
  AutoAdjust,
  CanvasTool,
  CapturePoint,
  DevelopControlInfo,
  DevelopedPixels,
  SourceRead,
  SourceReadOptions,
  FloatCaptureOptions,
  FloatFrame,
  InputProfileResolver,
  LiveFloatCaptureOptions,
  MaskPanelEntry,
  MaskParamScope,
  PanelSwitchProps,
  ParamScope,
  PhotoGeometry,
  WhiteBalanceModel,
} from "./develop";
import type {
  DevtoolsExtensions,
  DevtoolsRender,
  ProcessVersion,
  PipelineRow,
  ScreenTarget,
  VariablesInspector,
  WebGLInfo,
} from "./devtools";
import type {
  BitDepthSettings,
  ExportJob,
  ExportPhotosOptions,
  ExportProgress,
  ExportResult,
  ExportSettings,
  RenderedPhoto,
  RenderPhotosOptions,
} from "./export";
import type {
  CullingShortcutOptions,
  FileTypeContribution,
  ImageDecoderContribution,
  ImageDecoderInfo,
  KeptDirectory,
  PhotoActions,
  PresetDiff,
  PresetField,
  PresetImportOutcome,
  RenamePhotoResult,
} from "./library";
import type {
  ParamDescriptor,
  RegisteredPresetImporter,
  RegistryState,
} from "./registry";
import type {
  ActiveIdState,
  LayoutState,
  AppSettings,
  AppStore,
  CatalogState,
  DevelopState,
  LibraryFilter,
  ProjectState,
  RatingOp,
  UIState,
} from "./stores";
import type { HistorySource, LocalHistoryView } from "@/state/local-history-types";
import type { PanelEdit, PanelsSwitchedOff } from "@/modules/develop/panel-bypass";
import type { SharedVariablesAPI } from "./variables";
import type { CommandsAPI } from "./commands";
import type { NetworkAPI } from "./network";
import type { ImageModelsAPI } from "./image-models";
import type { SocketsAPI } from "./sockets";
import type { ProgramsAPI } from "./programs";
import type { GitAPI } from "./git";
import type { HistorySection } from "@/git/sections";
import type { SecretsAPI } from "./secrets";
import type { LayersAPI } from "./layers";
import type { LibrarySourceContribution, LibrarySourceEntry } from "./sources";
import type { WelcomeStage } from "./welcome";
import type { DevelopOverlayState } from "../develop-host";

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
  setStageTexture(
    stageId: string,
    key: string,
    tex: StageTextureData | null,
    variant?: string,
  ): void;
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
  setStageTextureProvider(
    stageId: string,
    key: string,
    provide:
      | ((
          variant: string,
          signal: AbortSignal,
          bag: Readonly<Record<string, unknown>>,
          use: StageVariantUse,
        ) => Promise<StageTextureData | null>)
      | null,
    options?: StageTextureProviderOptions,
  ): void;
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
    MarkerStrip: (props: import("./components").MarkerStripProps) => JSX.Element;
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
    NodeCurveEditor: typeof import("@/ui/components/NodeCurveEditor").NodeCurveEditor;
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
    BandCurveEditor: typeof import("@/ui/components/BandCurveEditor").BandCurveEditor;
    /** A hue and saturation wheel with a puck, its hue and saturation fields,
     *  and an optional `level` slider under it, such as a colour grade's
     *  brightness. Drag or click to set the colour (Shift for fine control),
     *  double-click to put the puck back at `defaultValue` (the centre), and
     *  the arrows step hue and saturation. A click waits a double-click's time
     *  before its `onCommit`, so a double-click's reset is one undo step. The
     *  disc is drawn through your `toRgb` at `lightness`, as ColourField draws,
     *  and the puck wears a gradient slider's marker, so the theme and input
     *  styling reach it. Needs Safelight 3.2.10. */
    ColourWheel: typeof import("@/ui/components/ColourWheel").ColourWheel;
    /** A square board of colour cells with points to drag, such as a
     *  split-tone's shadow and highlight tints on an a/b board: hover picks
     *  the point under the pointer and a drag moves it (Shift for fine
     *  control), double-click calls `onReset` with the picked point (or null),
     *  the arrows nudge it and Page Up and Page Down pick another. Points wear
     *  the colour wheel's puck; `tone` keeps one light or dark. Needs
     *  Safelight 3.2.10. */
    ColourPlane: typeof import("@/ui/components/ColourPlane").ColourPlane;
    Rating: typeof import("@/ui/components/Rating").Rating;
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
    ResolutionControl: typeof import("@/modules/export/ResolutionControl").ResolutionControl;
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
    VirtualGrid: typeof import("@/ui/components/VirtualGrid").VirtualGrid;
    /** Develop's canvas area: the surround (theme shade, or the ISO grey under
     *  colour assessment), the active photo's canvas with every core overlay
     *  (the held canvas tool, extension overlays) and the photo's
     *  edit loaded as it opens. `empty` shows while no photo is open. Fills
     *  its container. */
    DevelopCanvas: (props: DevelopCanvasProps) => JSX.Element;
    /** The zoom readout and fit / 100% / step buttons for a DevelopCanvas
     *  sharing the same `zoom`. */
    ZoomControls: typeof import("@/ui/ZoomControls").ZoomControls;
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
    PickerIcon: typeof import("@/ui/components/PickerIcon").PickerIcon;
    /** The small "Auto" button of the develop panels (Auto Tone, Auto White
     *  Balance). */
    AutoButton: typeof import("@/ui/components/AutoButton").AutoButton;
    /** The small marker core draws on thumbnails (edited, the file type), for a badge
     *  registered with registerThumbnailBadge. `title` is its tooltip. */
    ThumbnailBadge: typeof import("@/ui/components/ThumbnailBadge").ThumbnailBadge;
    /** The shortcut of one action, as Preferences ▸ Shortcuts shows it: click,
     *  then press the new keys; Esc or a click elsewhere cancels, ↺ puts back
     *  the default. For an action you registered with registerKeybinding (or a
     *  built-in one). Needs Safelight 3.2.6. */
    ShortcutField: typeof import("@/ui/components/ShortcutField").ShortcutField;
    /** The extensions a saved layout switches, as Preferences ▸ Interface
     *  shows them under its Extensions button: whether picking the layout
     *  switches extensions, and a tick for each. The person sets them here;
     *  api.layouts.saved.save never does. Needs Safelight 3.2.6. */
    LayoutExtensionsEditor: typeof import("@/ui/components/LayoutExtensionsEditor").LayoutExtensionsEditor;
    /** Whether a saved layout keeps its extensions' versions (Off, Record,
     *  Lock) and the versions it recorded, as Preferences ▸ Interface shows
     *  them under its Versions button. The person sets the mode here; no
     *  extension can. Needs Safelight 3.2.10. */
    WorkspaceLockEditor: typeof import("@/ui/components/WorkspaceLockEditor").WorkspaceLockEditor;
    /** Core's dialogue card, centred over the window it is rendered in, docked
     *  panel, floating panel or popped-out window alike, behind a dimmed
     *  backdrop: Esc and a press outside the card call `onClose` (the press
     *  only while `dismissOnBackdrop` is true, the default), Enter runs
     *  `onSubmit` unless a button, an open dropdown or a multi-line field has
     *  it (a closed dropdown leaves it, as a desktop dialogue does), Tab stays in
     *  the card and the app's shortcuts stand down while it is up. Render it
     *  while it should show. `title` names it and sets core's heading; `footer`
     *  holds the buttons. Needs Safelight 3.2.9. */
    Dialog: typeof import("@/ui/components/Dialog").Dialog;
    /** A small card of controls opened from a button, such as a toggle's
     *  options in the Develop status bar, on the surface core's menus wear.
     *  Render it with `open`; it opens against `anchor` (by default the
     *  element it is rendered in) on the side `placement` names, flips when
     *  that side lacks the room and keeps inside the window, and a panel's
     *  clipping can't trap it. Esc and a press outside the card and its
     *  anchor call `onClose`; a press in a menu opened from inside it, such
     *  as a Select's list, doesn't. Focus moves into it as it opens and back
     *  to the trigger when Esc closes it. Needs Safelight 3.2.9. */
    Popover: typeof import("@/ui/components/Popover").Popover;
    /** A sentence or two about the open photo over the Develop canvas, in the
     *  card core's own canvas notices wear: centred at the top of the canvas,
     *  over a held canvas tool, and stacked under core's and other extensions'
     *  notices rather than over them, wherever under the canvas it is rendered.
     *  Render it from a "develop-canvas-overlay" component while it should
     *  show. `actions` are buttons after the message; `onDismiss` puts a ×
     *  at the end, after which stop rendering it. `role: "alert"` is for
     *  something that stops the edit being kept. Needs Safelight 3.2.9. */
    CanvasNotice: typeof import("@/ui/components/CanvasNotice").CanvasNotice;
    /** A row of the top-bar Layout menu, for a section you add to it
     *  (registerLayoutMenu): a tick column, the label cut with an ellipsis and
     *  an optional `hint` at the end, such as the item's shortcut. With
     *  `checked` it is a checkbox item, announced as checked or not; without,
     *  an action. The menu's arrow keys and type-to-jump reach it, and it
     *  grows with Larger text, as core's own items do. Needs Safelight 3.2.9. */
    MenuItem: typeof import("@/ui/components/Menu").MenuItem;
    /** The small heading over a group of Layout menu items; give it an `id`
     *  for the group's `aria-labelledby`. Needs Safelight 3.2.9. */
    MenuLabel: typeof import("@/ui/components/Menu").MenuLabel;
    /** The divider between groups of Layout menu items. Needs Safelight 3.2.9. */
    MenuSeparator: typeof import("@/ui/components/Menu").MenuSeparator;
    /** A name field in place of a Layout menu item, such as "Save workspace
     *  as…": it takes focus, Enter calls `onSubmit` with the name trimmed
     *  (never an empty one), and Escape or focus leaving it calls `onCancel`.
     *  The menu's keys and the app's Escape stand down while it is typed in,
     *  so a letter never jumps to an item and Escape leaves the menu open,
     *  with focus on the item that takes the field's place. Needs Safelight
     *  3.2.9. */
    MenuNameField: typeof import("@/ui/components/Menu").MenuNameField;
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
    confirmDialog: typeof import("@/ui/components/ConfirmDialog").confirmDialog;
    /** Ask the person to pick one of several answers in the app's dialogue
     *  card, such as "Forget faces" / "Forget faces and their keywords" /
     *  Cancel, rather than two confirmations in a row. `choices` are the
     *  buttons after Cancel, in order, the last the default; resolves with the
     *  `value` of the one picked, or null on Cancel, Esc or a click outside.
     *  Needs Safelight 3.2.10. */
    choiceDialog: typeof import("@/ui/components/ConfirmDialog").choiceDialog;
    /** Tell the person something in the app's dialogue card; resolves when they
     *  close it. Use it instead of `window.alert`. */
    alertDialog: typeof import("@/ui/components/ConfirmDialog").alertDialog;
    /** Mount `component` over the window this is called from, for a dialogue
     *  with nowhere of its own to render, such as from a grid menu item. It
     *  renders an `api.components.Dialog` and is handed `close`, which takes
     *  it down. Returns the same close. A newer dialogue stacks over an older
     *  one, and core takes yours down when your extension stops. Needs
     *  Safelight 3.2.9. */
    openDialog(
      component: import("react").ComponentType<import("@/extensions/dialog-host").DialogContentProps>,
    ): () => void;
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
    notify(
      notice: string | import("@/state/notification-store").NoticeOptions,
    ): import("@/state/notification-store").NoticeHandle;
    /** A colour control: a swatch as wide as the row that opens a picker under
     *  it (a hue-by-saturation area, or a hue bar for a field without
     *  saturation; a lightness bar for a field with lightness; a hex field),
     *  and an eyedropper that takes the colour of the photo where it is
     *  clicked. `toRgb` and `fromRgb` carry your own colour model (default HSL);
     *  `pick: { paramBag }` samples a capture with that bag, to leave your own
     *  effect out of the sample. Needs Safelight 3.2.8. */
    ColourField(props: import("@/ui/components/ColourField").ColourFieldProps): import("react").JSX.Element;
    /** Colour tracks for a Slider's `trackBackground` or NodeCurveEditor's
     *  `axisGradient`, drawn as core's own colour bars draw them: `hue()`,
     *  `saturation(hue)`, `lightness(hue)`, each through your own colour model
     *  if you pass `toRgb` (as ColourField takes it), and `sample`, `stops`
     *  and `bands` for a track no single model draws. Needs Safelight 3.2.10. */
    gradients: import("@/ui/track-gradients").TrackGradients;
  };
  /** React DOM's `createPortal`, from the app's copy, for a tooltip or popover
   *  that must escape its panel's clipping. Extension bundles can't import
   *  react-dom themselves. */
  reactDom: { createPortal: typeof import("react-dom").createPortal };
  /** The app's Zustand store hooks and the zustand `create` factory, shared so
   *  plugins read/write the app's stores rather than their own copies. Typed
   *  with each store's actual state shape. */
  stores: {
    useDevelopStore: AppStore<DevelopState>;
    useCatalogStore: AppStore<CatalogState>;
    useUIStore: AppStore<UIState>;
    useSettings: AppStore<AppSettings>;
    usePresetsStore: typeof import("@/state/presets-store").usePresetsStore;
    useKeybindings: typeof import("@/state/keybindings-store").useKeybindings;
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
  themes: { apply(id: string): void };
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
      storeExtensionFile(file: Pick<ExtensionFile, "sha256" | "zip">): Promise<{ added: boolean }>;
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
      Field: typeof import("@/ui/preferences/fields").Field;
      ToggleField: typeof import("@/ui/preferences/fields").ToggleField;
      OptionRow: typeof import("@/ui/preferences/fields").OptionRow;
      useFieldVisible: typeof import("@/ui/preferences/fields").useFieldVisible;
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
    captureFrame(
      params: import("@/catalog/types").DevelopParams,
      options?: { asShown?: boolean; paramBag?: Record<string, unknown> },
    ): Promise<ImageBitmap>;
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
    captureFloatFrame(
      params: import("@/catalog/types").DevelopParams,
      options?: LiveFloatCaptureOptions,
    ): Promise<FloatFrame | null>;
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
    readonly blendModes: readonly import("@/rendering/blend-modes").BlendModeInfo[];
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
    captureRegion(
      request: import("@/rendering/region-capture").RegionRequest,
    ): Promise<import("@/rendering/region-capture").RegionCapture | null>;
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
    renderPhotoFrame(
      photoId: string,
      params: import("@/catalog/types").DevelopParams,
      paramBag?: Record<string, unknown>,
      options?: { lossless?: boolean; maxEdge?: number },
    ): Promise<ImageBitmap | null>;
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
    renderPhotoFloatFrame(
      photoId: string,
      params: import("@/catalog/types").DevelopParams,
      options?: FloatCaptureOptions,
    ): Promise<FloatFrame | null>;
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
    readSourceSample(): Promise<import("@/rendering/source-sample").SourceSample | null>;
    /** A part of the source the open photo develops from, ahead of Heal and
     *  every edit, as floats at the size Develop holds it or smaller: what a
     *  stage that sets `redrawsSource` is handed, with what such stages drew into
     *  it. Its place doesn't change with the crop, the angle or a lens
     *  correction. Null while no photo is open, between photos, without float
     *  render targets and for an empty part. Each call hands over a copy. Needs
     *  Safelight 3.4.0. */
    readSource(options?: SourceReadOptions): Promise<SourceRead | null>;
    /** Drive the Develop-canvas cursor while a tool is active. Pass a registered
     *  cursor id (built-in token or one from registerCursor), an inline spec, or
     *  a raw CSS value; pass null to clear. Higher `priority` wins when several
     *  tools request at once (default 10). Returns a release fn — call it (or
     *  pass null) on tool deactivate; the request is also swept if the extension
     *  unloads. The built-in zoom/pan/pick cursors take over during an active
     *  drag or pick, so a passive tool cursor never fights a live gesture. */
    setCanvasCursor(
      cursor: string | CursorContribution | null,
      opts?: { priority?: number },
    ): () => void;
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
    removeLocalPhotoDataFromHistory(key: string): Promise<{ versions: number; removed: boolean }>;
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
    setPickDrag(tool: import("@/modules/develop/pick-drag").PickDragTool | null): void;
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
    setActionClaim(claim: import("@/modules/develop/action-claim").ActionClaim | null): void;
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
    setAreaPick(pick: import("@/modules/develop/area-pick").AreaPick | null): void;
    /** The open photo's developed frame of the whole image, untransformed and
     *  uncropped, as RGBA8 rows from the top with its long edge at `edge` px:
     *  what Upright detects lines in. Null without a frame. Needs Safelight
     *  3.2.0. */
    readDevelopedPixels(edge: number): Promise<DevelopedPixels | null>;
    /** A small 8-bit sRGB copy of the open photo's source (RGBA8 rows from the
     *  top, about 1024 px on its long edge), for searches of the image itself:
     *  what Heal picks a source from. Null before the photo's first frame.
     *  Needs Safelight 3.2.0. */
    sourcePixels(): import("@/rendering/source-pixels").SourcePixels | null;
    /** Calls `listener` with each new sourcePixels image (another photo, a
     *  new decode); returns the unsubscribe. Needs Safelight 3.2.0. */
    onSourcePixels(listener: (pixels: import("@/rendering/source-pixels").SourcePixels) => void): () => void;
    /** The colour the develop canvas shows at `point` (in its pixels, as the
     *  pick-drag tool gives them), sRGB 0-1, read from the live frame; null
     *  with no canvas or no frame yet. Before Safelight 3.2.10 it gave the
     *  linear colour instead. */
    probe(point: import("@/modules/develop/pick-drag").CanvasPoint): Promise<readonly [number, number, number] | null>;
    /** What ColourField's eyedropper reads: the average of the 5×5 pixels
     *  around `point` (in the canvas's pixels, as the pick-drag tool gives
     *  them) of a capture of the view, sRGB 0-1, with `paramBag` merged over
     *  the photo's and over each mask's copy of a stage it names, to leave
     *  your own effect out of the sample. Null off the frame, without a
     *  renderer, or when another photo opened before the capture landed.
     *  Needs Safelight 3.2.8. */
    sampleView(
      point: import("@/modules/develop/pick-drag").CanvasPoint,
      paramBag?: Record<string, unknown>,
    ): Promise<readonly [number, number, number] | null>;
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
    setViewValues(values: Record<string, unknown> | null, options?: { maskId?: string | null }): void;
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
    registerMaskComponentKind(kind: import("@/rendering/mask-component-kinds").MaskComponentKindContribution): void;
    /** Take back a kind you registered, by its `name`. Components that use it
     *  stay in their masks, covering nothing, until it is back. Needs
     *  Safelight 3.2.8. */
    unregisterMaskComponentKind(name: string): void;
    /** Every registered mask component kind, whichever extension registered
     *  it, in the order they came. The same array until the set changes. Needs
     *  Safelight 3.2.8. */
    maskComponentKinds(): readonly import("@/rendering/mask-component-kinds").RegisteredMaskComponentKind[];
    /** React hook: maskComponentKinds(), re-rendering as kinds come and go.
     *  Needs Safelight 3.2.8. */
    useMaskComponentKinds(): readonly import("@/rendering/mask-component-kinds").RegisteredMaskComponentKind[];
    /** Say the coverage of your kind `name` has changed for the values its
     *  components already hold (a model finished loading, say): coverage is
     *  asked for again. Only your own kinds. Needs Safelight 3.2.8. */
    refreshMaskCoverage(name: string): void;
    /** The raster channel (0 to 3) each extension component of `masks` is
     *  packed into, by component id: its place among extension components
     *  across the masks in order. The fifth and later get -1 and cover
     *  nothing. Needs Safelight 3.2.8. */
    maskRasterChannels(masks: readonly import("@/catalog/types").Mask[]): Record<string, number>;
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
      defaults: Readonly<import("@/modules/develop/brush").BrushSettings>;
      actions: readonly string[];
      step: typeof import("@/modules/develop/brush").stepBrush;
      /** Whether a stroke lays a dab at `cur`: always for its first (`last`
       *  null), then once the pointer is `spacing` (0.25 by default) of the
       *  radius `size` from the last dab. Points are source UV; `aspect` is
       *  the photo's width over its height (useDevelopOverlay's imageAspect).
       *  Needs Safelight 3.2.9. */
      shouldStamp: typeof import("@/modules/develop/brush").shouldStamp;
      /** A Shift+click line from `from` to `to`: `dab` (all of a BrushDab but
       *  x, y and strokeStart, with any fields of your own, such as a colour)
       *  laid at equal steps of at most `spacing` of its radius, past `from`
       *  and ending on `to`. The first dab carries `strokeStart` and the
       *  `tip`, if `dab` names one, which the stroke's other dabs inherit.
       *  Needs Safelight 3.2.9. */
      lineDabs: typeof import("@/modules/develop/brush").lineDabs;
      /** A tip's spacing for shouldStamp and lineDabs: its `spacing`, a share
       *  of the diameter, as a share of the radius; undefined for the round
       *  brush (`tip` undefined) or a tip without one, which keep the official
       *  spacing. Needs Safelight 3.2.10. */
      tipSpacing: typeof import("@/modules/develop/brush").tipSpacing;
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
      tipDabs: typeof import("@/modules/develop/brush").tipDabs;
      /** The brush as a pen is pressed in the pointer event `e`: `settings`
       *  with its opacity, flow and size a share of themselves, each where
       *  Preferences ▸ Interface lets pressure change it (opacity does unless
       *  told otherwise). Pass the settings the tool has, by their official
       *  names, on a stroke's press and on every move. A mouse, a finger and a
       *  pen with pressure turned off get `settings` back. Leave it off a
       *  Shift+click line, whose press is only a tap. Needs Safelight 3.4.0. */
      withPressure: typeof import("@/modules/develop/brush-pressure").withPressure;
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
      strokeDabs: typeof import("@/modules/develop/brush-pressure").strokeDabs;
      /** The Edge aware switch's start: off, at a middling Sensitivity, as
       *  BrushControls' `edge` takes it. Needs Safelight 3.2.12. */
      edgeDefaults: Readonly<import("@/modules/develop/edge-stencil").BrushEdge>;
      /** An edge-aware dab's stencil, for its `edge`: the part of its disc
       *  whose colour and brightness match the colour under its centre,
       *  within the tolerance `sensitivity` (0 to 1, higher stopping at
       *  slighter changes) sets. `frame` is captureFloatFrame's "mask" frame
       *  in its default space, captured when the stroke starts; undefined
       *  when the whole disc matches, so the dab needs none. The test runs as
       *  the dab is painted and the edit keeps its answer, so the bake, the
       *  tint and every export draw the same coverage however the photo is
       *  edited later. Needs Safelight 3.2.12. */
      edgeStencil: typeof import("@/modules/develop/edge-stencil").edgeStencil;
    };
    /** The official brush ring, for a canvas tool's overlay: the brush's edge
     *  and its feathered core at `at` (overlay layout px, from framePoint; or
     *  "centre", the reference a size slider shows while dragged), sized as a
     *  dab paints in the photo through any crop, zoom or Perspective; red and
     *  dashed for an erasing brush. It draws around the crosshair cursor, as
     *  Masking's brush does. Needs Safelight 3.2.8. */
    BrushCursor: typeof import("@/modules/develop/BrushCursor").BrushCursor;
    /** A brush tool's painted area over the photo, for its overlay: `dabs`
     *  tinted in the red core shows a mask's coverage in, at core's strength
     *  unless `opacity` says otherwise, with each dab's feather, opacity, flow
     *  and erase as the stage bakes them, and its `edge` stencil from Safelight
     *  3.2.12. It follows a stroke as it grows, drawing only the dabs added.
     *  From 3.4.0 it is as strong as the coverage is, holding each stroke to
     *  its opacity however its dabs overlap, and shows a registered tip's
     *  shape. Needs Safelight 3.2.9. */
    BrushMaskTint: typeof import("@/modules/develop/BrushMaskTint").BrushMaskTint;
    /** The brush's settings in a painting tool's panel, as Masking lays them
     *  out: Size, Feather, Opacity and Flow as whole percentages on the
     *  shortcuts' ranges, each naming its shortcuts in its tooltip and reset
     *  by a double-click to `brush.defaults`, then an Erase switch (when you
     *  pass `erase` and `onEraseChange`), an Edge aware switch (when you pass
     *  `edge` and `onEdgeChange`; Needs Safelight 3.2.12) and your `extras` in
     *  a row beneath, with the edge's Sensitivity under them while it is on.
     *  `onPreview` is called with true as a slider moves and false as it lets
     *  go, for BrushCursor's "centre" ring. Needs Safelight 3.2.9. */
    BrushControls: typeof import("@/modules/develop/BrushControls").BrushControls;
    /** The brush tips a painter offers: the round brush, then each of `tips`
     *  as its thumbnail, those with a group under its heading, the picked one
     *  in the selected-row tint. `onChange` gets the tip picked, so you can
     *  load its `brush` settings, or null for the round brush. Needs
     *  Safelight 3.2.9. */
    BrushTipPicker: typeof import("@/modules/develop/BrushTipPicker").BrushTipPicker;
    /** A tip's shape as a PNG data URL at most `edge` px a side (48 by
     *  default), white with the tip's alpha and its densest pixel at full, so
     *  a faint tip still reads: use it as a CSS mask over a theme colour, as
     *  BrushTipPicker does, so it follows the theme. Drawn once per shape and
     *  size; empty for a shape with no pixels or where the window can't draw.
     *  Needs Safelight 3.2.9. */
    brushTipThumbnail: typeof import("@/modules/develop/brush-tip-thumbnail").brushTipThumbnail;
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
    HandleDot: typeof import("@/modules/develop/OverlayHandles").HandleDot;
    /** A line to drag on the photo, such as a graduated filter's, from `from`
     *  to `to`, drawn as HandleDot is, in the theme's colours: thicker while
     *  `hot` and at full strength while selected, with a grab 10 px either side.
     *  Needs Safelight 3.2.9. */
    HandleLine: typeof import("@/modules/develop/OverlayHandles").HandleLine;
    /** A ring of `radius` px around `at` to drag, such as how far a control
     *  point reaches, drawn as HandleLine is. Only the ring takes a press,
     *  6 px either side of it, so a dot inside a small ring keeps its own;
     *  its cursor is "crop-resize-ew" by default. Needs Safelight 3.2.9.
     *  From 3.2.10 a line or ring can be `dashed`, a line's grab can reach
     *  `grab` px either side, a dot can show a `swatch` colour or a `glyph`
     *  ("remove", "split"), and any handle given a `label` takes the keyboard
     *  focus and `onKeyDown`, read out as a button or, with `role="slider"`,
     *  a slider saying `valueText`. */
    HandleRing: typeof import("@/modules/develop/OverlayHandles").HandleRing;
    /** An outline through `points` on the photo, drawn as HandleLine is:
     *  `closed` for a box or a triangle, `filled` for a small marker (filled
     *  with the mark, dimmed as a dot is until lit), `dashed` for a guide.
     *  With `onPointerDown` it takes a press along its outline, or anywhere on
     *  it when filled. Needs Safelight 3.2.10. */
    HandleShape: typeof import("@/modules/develop/OverlayHandles").HandleShape;
    /** A few words on the photo at `at`, in the handles' colours (the theme's
     *  text colour haloed in its base surface), centred unless `anchor` says;
     *  a mark only, the pointer passes through. Needs Safelight 3.2.10. */
    HandleLabel: typeof import("@/modules/develop/OverlayHandles").HandleLabel;
    /** Whole steps from wheel events, for a value that moves a step a notch:
     *  `push` each wheel event and move by what it returns, positive for a
     *  scroll up. A mouse notch is a step whatever the display scale makes of
     *  it, a touchpad's small deltas add up to one, a change of direction
     *  drops what they held, and a horizontal wheel (Shift on some systems)
     *  counts too. `reset` forgets what they held, such as when the pointer
     *  leaves. Keep one per control. Needs Safelight 3.2.9. */
    createWheelSteps(): import("@/ui/wheel-steps").WheelSteps;
    /** The pointer in `el`'s layout px: the space an overlay's `rect`, the
     *  mapping helpers and CSS left/top use. Interface scale zooms the page,
     *  so clientX minus the element's left is off by the zoom. Needs Safelight
     *  3.2.8. */
    framePoint(el: Element, clientX: number, clientY: number): { x: number; y: number };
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
    normalizeParams: typeof import("@/catalog/types").normalizeParams;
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
    geometry(params: import("@/catalog/types").DevelopParams, imageAspect: number): PhotoGeometry;
    /** The largest crop centred on the transformed image that leaves no empty
     *  corner through `inverse` (geometry's), in the crop's normalized
     *  coordinates. A positive `cropAspect` (width to height, in pixels)
     *  keeps that ratio; 0 shrinks the whole frame evenly. Needs Safelight
     *  3.2.9. */
    maxCropForTransform: typeof import("@/rendering/crop-fit").maxCropForTransform;
    /** History labels core writes, for an extension that reads or matches
     *  them: `updateProcessing` is the step Update processing adds. Needs
     *  Safelight 3.2.9. */
    labels: { readonly updateProcessing: string };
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
      makeEvaluator: typeof import("@/rendering/curve").makeCurveEvaluator;
      buildLUT: typeof import("@/rendering/curve").buildMaskCurveLUT;
      buildLUTFloat: typeof import("@/rendering/curve").buildMaskCurveLUTFloat;
      isIdentity: typeof import("@/catalog/types").isDefaultToneCurves;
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
      atrousCascade: typeof import("@/rendering/webgl/pass-helpers").atrousCascade;
      atrousDrawCount: typeof import("@/rendering/webgl/pass-helpers").atrousDrawCount;
      bilateralGrid: typeof import("@/rendering/webgl/pass-helpers").bilateralGrid;
      bilateralGridDraws: typeof import("@/rendering/webgl/pass-helpers").bilateralGridDraws;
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
    renderPhotos(
      photos: import("@/catalog/types").CatalogPhoto[],
      settings?: Partial<ExportSettings>,
      onProgress?: (p: ExportProgress) => void,
      options?: RenderPhotosOptions,
    ): Promise<RenderedPhoto[]>;
    /** The Export panel's run: render, run the export processors, name and
     *  deliver the files (downloads, a ZIP, or into `destDir`, a folder from
     *  `api.project.pickDirectory`). `settings` is the whole of them, not
     *  merged over the defaults. A `signal` in `options` stops the batch once it
     *  fires, writing nothing of the photo in flight (from Safelight 3.2.10;
     *  before, at its next photo); a failure every later write would meet (a full
     *  disk) stops it too, with `stopped` set on the result. */
    exportPhotos(
      photos: import("@/catalog/types").CatalogPhoto[],
      settings: ExportSettings,
      onProgress?: (p: ExportProgress) => void,
      destDir?: FileSystemDirectoryHandle,
      options?: ExportPhotosOptions,
    ): Promise<ExportResult>;
    /** The same run for several jobs at once (an archive TIFF and a web JPEG,
     *  say), each with its own settings and folder: every photo is decoded
     *  once and drawn once per job. Resolves with one result per job, in
     *  order. Progress counts every file of every job and names the job. A
     *  job that stops (its disk is full) leaves the others running; a signal
     *  stops them all, the photo in flight included (from 3.2.10; before, at
     *  their next file). Needs Safelight 3.2.4. */
    exportPhotos(
      photos: import("@/catalog/types").CatalogPhoto[],
      jobs: ExportJob[],
      onProgress?: (p: ExportProgress) => void,
      options?: ExportPhotosOptions,
    ): Promise<ExportResult[]>;
    /** Called after each `exportPhotos` run in this window ends, yours or
     *  another extension's (the Export panel's, Export Recipes'), for a tool
     *  that keeps what the person does: the photos, each job's settings and
     *  folder, and how it went. A run that rejects isn't told. Returns the
     *  unsubscribe function. Needs Safelight 3.3.1. */
    onExport(cb: (run: import("./export").FinishedExport) => void): () => void;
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
    addPhotos(
      photos: import("@/catalog/types").CatalogPhoto[],
      opts?: { afterId?: string },
    ): Promise<void>;
    getEditState(
      photoId: string,
    ): Promise<import("@/catalog/types").EditState | null>;
    putEditState(
      editState: import("@/catalog/types").EditState,
    ): Promise<void>;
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
      params: import("@/catalog/types").DevelopParams;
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
    applyParamPatches(
      patches: {
        photoId: string;
        params?: Partial<import("@/catalog/types").DevelopParams>;
        paramBag?: Record<string, unknown>;
      }[],
      label: string,
    ): Promise<number>;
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
    renamePhoto(
      photoId: string,
      newBaseName: string,
    ): Promise<RenamePhotoResult>;
    /** The photos the Library grid is currently showing, in display order —
     *  active folder, filters, sort direction, extension grid filters and
     *  extension sorts all applied. React hook; the same list core's ←/→
     *  photo navigation walks, so a strip built on it always agrees with the
     *  grid. Photos of a group closed in the Library stay in it: only the
     *  Library folds them away. `without` names grid-filter contribution ids to leave out, for a
     *  surface that registers a filter and must not narrow itself by it. */
    useVisiblePhotos(options?: {
      without?: readonly string[];
    }): import("@/catalog/types").CatalogPhoto[];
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
    contentsRevision(
      photo: Pick<import("@/catalog/types").CatalogPhoto, "fileRevision">,
    ): string | undefined;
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
    selectByClick(
      id: string,
      e: Pick<MouseEvent, "shiftKey" | "ctrlKey" | "metaKey">,
      orderedIds: readonly string[],
    ): void;
    /** Mount the Library's culling shortcuts (ratings, flags, colour labels,
     *  rotate, remove/delete, rename, reveal, select-all, prev/next) for as
     *  long as the calling component is mounted — so a photo surface docked in
     *  Develop culls exactly like the grid. Combos stay rebindable in
     *  Preferences ▸ Shortcuts, and Develop's own bindings keep priority where
     *  they overlap (Delete belongs to a selected mask component). React hook. */
    useCullingShortcuts(
      options?: CullingShortcutOptions,
    ): void;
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
    renderHistogram(
      photo: import("@/catalog/types").CatalogPhoto,
    ): Promise<import("@/rendering/histogram").HistogramData | null>;
    /** The photo open in Develop (the active photo), or undefined. React hook;
     *  a write to any other photo leaves it alone. */
    useActivePhoto(): import("@/catalog/types").CatalogPhoto | undefined;
    /** The ids a command on "these photos" acts on: the selection, else the
     *  active photo, else none. Core's rating, rotate and delete shortcuts use
     *  the same rule. Needs Safelight 3.2.8. */
    targetIds(): string[];
    /** The target photos (as targetIds) in the catalogue's order. React hook.
     *  Needs Safelight 3.2.8. */
    useTargetPhotos(): import("@/catalog/types").CatalogPhoto[];
    /** Put the photos in one new stack (a burst, a bracket), `opts.cover` (one
     *  of them) as its cover; a photo in another stack leaves it. The grid shows
     *  a collapsed stack as its cover alone, and ←/→ culling, select all and
     *  `useVisiblePhotos` follow what is shown. Written like a rating: no undo
     *  entry. Does nothing for fewer than two photos in the catalogue. */
    setStack(ids: string[], opts?: { cover?: string }): Promise<void>;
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
    groupUndo<T>(
      label: string,
      run: () => T | Promise<T>,
      hooks?: { onUndo?(): void; onRedo?(): void },
    ): Promise<T>;
    /** Say a change to many photos is about to start (a Sync across a
     *  selection): with the open project's history on and the person's
     *  Preferences asking for it, Safelight takes a snapshot first, so the
     *  batch can be taken back. Resolves once it is taken, or at once; it
     *  never rejects. Needs Safelight 3.2.10. */
    beforeBatch(label: string, ids: string[]): Promise<void>;
    /** The stack photo `id` belongs to among all the catalogue's photos: its
     *  id, its members in catalogue order and its cover (the marked member with
     *  the lowest id, else the first member). Null for a photo in no stack. */
    stackOf(id: string): { stackId: string; ids: string[]; cover: string } | null;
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
    photoDisplayName: typeof import("@/catalog/copy-name").photoDisplayName;
    /** Write `.safelight.json` sidecars (ratings, labels, edits) next to the
     *  photos' files; resolves with how many were written. */
    exportPhotoData(ids: string[]): Promise<number>;
    /** The Library's thumbnail sizes in pixels: what `useUIStore`'s
     *  `setGridSize` accepts, in the steps its zoom shortcuts take. */
    gridSize: { readonly min: number; readonly max: number; readonly step: number };
  };
  /** Messages between the app's windows: catalogue changes, edit updates and
   *  the like, from other windows and this one. Returns an unsubscribe fn. */
  events: {
    onBroadcast: typeof import("@/state/broadcast").onBroadcast;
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
    pickKeptDirectory(
      id: string,
      replacing?: string | null,
    ): Promise<{ token: string; folder: FileSystemDirectoryHandle } | null>;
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
    openKeptDirectory(token: string, options?: { toRead?: boolean }): Promise<KeptDirectory>;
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
    holds: typeof import("@/project/fs").folderHolds;
    /** The size and modification time of folder `dir`'s file `name` now, or null
     *  when it isn't there: ask again to learn that another program saved it. On
     *  the desktop none of the file is read, however large. Rejects a name that
     *  isn't one plain entry name, and while another program keeps the file to
     *  itself, as some do on Windows until they have written it. Needs Safelight
     *  3.3.1. */
    fileInfo: typeof import("@/project/native-fs").fileInfo;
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
      failed: { filename: string; message: string }[];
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
    importFiles: typeof import("@/modules/library/import-files").importFiles;
    /** Bring the Library up to date with files that are already in the open
     *  project, by their paths relative to its root ("2024/trip/a.tif"): one
     *  another program put there is imported as a photo, and one the catalogue
     *  holds is read again as Re-import does (`updated`), its rating, keywords
     *  and edits kept. The files themselves are never written or removed. One
     *  result per path, in order. Calls run one at a time, with importFiles'.
     *  Needs Safelight 3.3.1. */
    importInPlace: typeof import("@/modules/library/import-files").importInPlace;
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
    useOpenSource(): { id: string; name: string } | null;
    /** The originals kept for source `id`'s library (one of yours): how many,
     *  and the bytes they take on this computer. Needs Safelight 3.2.4. */
    keptOriginals(id: string): Promise<{ count: number; bytes: number }>;
    /** Remove the originals kept for source `id`'s library (one of yours), but
     *  for those in use (the photo open in Develop, photos being exported). Each
     *  is read from the source again when it is next needed. Needs Safelight
     *  3.2.4. */
    clearKeptOriginals(id: string): Promise<{ removed: number; kept: number }>;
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
      make: typeof import("@/modules/library/offline-copies").makeOfflineCopies;
      /** The open project's copies: the photos that have one, how many files and
       *  bytes they are, and what other projects' copies take (`elsewhere`). */
      list: typeof import("@/modules/library/offline-copies").offlineCopies;
      /** Remove the copies of the photos `ids`, or all of the open project's. */
      remove: typeof import("@/modules/library/offline-copies").removeOfflineCopies;
      /** Remove every project's copies. */
      removeEverywhere: typeof import("@/modules/library/offline-copies").removeEveryOfflineCopy;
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
    readMetadata: typeof import("@/modules/library/read-metadata").readMetadata;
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
    fileFormat(name: string): import("@/catalog/decoder-formats").FileFormat | null;
    /** When a photo was taken, from its EXIF: the camera's clock reading with its
     *  sub-seconds, in milliseconds on one fixed clock (read as UTC, so only
     *  differences mean anything and a daylight-saving change can't reorder a
     *  time-lapse). Null without a usable time. Needs Safelight 3.2.9. */
    captureTimeMs(exif: Pick<import("@/catalog/types").ExifData, "dateTimeOriginal" | "subSecTimeOriginal">): number | null;
    /** A photo's shutter speed in seconds, read from its EXIF text ("1/250",
     *  "2.5s"); null without a usable speed. Needs Safelight 3.2.9. */
    shutterSeconds(exif: Pick<import("@/catalog/types").ExifData, "shutterSpeed">): number | null;
    /** React hook: the memory cards in the computer now, each a mounted volume
     *  holding a DCIM folder: `{ id, name, path, folder }`. `id` is new for
     *  each card put in, even in the same slot; `folder` is the card's root,
     *  read-only (it lists and reads, and can't write, make or remove
     *  anything). Checked every few seconds and when the window comes to the
     *  front, while a component uses the hook; the list keeps its identity
     *  while nothing changes. Empty in the browser build. Needs Safelight
     *  3.2.8. */
    useMemoryCards(): import("@/project/memory-cards").MemoryCard[];
    /** `useMemoryCards` outside React: calls `listener` with the cards once
     *  the first check answers (those already in, maybe none), then each time
     *  they change (one put in or taken out), checking while subscribed.
     *  Returns the unsubscribe; core drops it when your extension stops.
     *  Needs Safelight 3.2.8. */
    onMemoryCards: typeof import("@/project/memory-cards").onMemoryCards;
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
      set(e: { readonly dataTransfer: DataTransfer | null }, ids: readonly string[]): void;
      read(e: { readonly dataTransfer: DataTransfer | null }): string[] | null;
      has(e: { readonly dataTransfer: DataTransfer | null }): boolean;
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
    tokens: typeof import("@/catalog/naming").NAME_TOKENS;
    /** A filename-safe base name (no extension); unknown tokens drop out. */
    render: typeof import("@/catalog/naming").renderName;
    /** A folder path, "/" between folders, each rendered as `render` does and
     *  the empty ones left out. */
    renderFolder: typeof import("@/catalog/naming").renderFolder;
    /** Free text (a caption) with its tokens filled: values as they are, and a
     *  {word} that is no token kept. */
    expand: typeof import("@/catalog/naming").expandName;
    /** The {tokens} of a template that aren't tokens, as written. */
    unknownTokens: typeof import("@/catalog/naming").unknownTokens;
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
    readRange(handle: FileSystemFileHandle, start: number, end: number): Promise<import("./files").FileSlice>;
  };
  /** Presets: the file formats and the descriptions the Presets panel and
   *  Copy Settings share. */
  presets: {
    /** The registered preset importers. React hook. */
    useImporters(): RegisteredPresetImporter[];
    /** The labels of the extension stages a preset's paramBag carries. */
    describeBag(bag: Record<string, unknown> | undefined): string[];
    /** What a preset changes, for its tooltip. */
    summarize(params: Partial<import("@/catalog/types").DevelopParams>): PresetDiff[];
    /** The adjustments a preset can be saved with from these params and bag:
     *  core fields, the display transform's params, then every extension
     *  stage's, as the save dialogue lists them. */
    fields(
      params: import("@/catalog/types").DevelopParams,
      paramBag: Record<string, unknown>,
    ): PresetField[];
    /** Download a preset as a Safelight JSON preset file. */
    exportFile(
      name: string,
      params: Partial<import("@/catalog/types").DevelopParams>,
      group?: string,
      paramBag?: Record<string, unknown>,
    ): void;
    /** Read a Safelight JSON preset, or another app's through the importers. */
    importFile(
      file: File,
      importers: readonly PresetImporterContribution[],
    ): Promise<PresetImportOutcome>;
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
      useOpenVersion(): { photoId: string | null; version: ProcessVersion };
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
