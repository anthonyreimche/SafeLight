// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Extension contribution shapes: what a plugin registers through the SafelightAPI.

import type { ComponentType } from "react";
import type { BrushDab, CatalogPhoto, DevelopParams, ModuleId } from "@/catalog/types";
import type { ParamScope } from "./develop";

export type { ModuleId };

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
  owns?: readonly (keyof import("@/catalog/types").DevelopParams)[];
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
  floating?: Record<string, { x: number; y: number; width: number; height?: number }>;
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
  recorded?: { app: string };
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
  window?: { material: "acrylic" | "mica" };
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
export type SettingsField =
  | {
      key: string;
      label: string;
      hint?: string;
      type: "boolean";
      default: boolean;
    }
  | {
      key: string;
      label: string;
      hint?: string;
      type: "number";
      default: number;
      min?: number;
      max?: number;
      step?: number;
    }
  | {
      key: string;
      label: string;
      hint?: string;
      type: "string";
      default: string;
      placeholder?: string;
    }
  | {
      key: string;
      label: string;
      hint?: string;
      type: "select";
      default: string;
      options: { value: string; label: string }[];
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
export type ExportProcessorField =
  | {
      key: string;
      label: string;
      hint?: string;
      type: "boolean";
      default: boolean;
    }
  | {
      key: string;
      label: string;
      hint?: string;
      type: "number";
      default: number;
      min?: number;
      max?: number;
      step?: number;
    }
  | {
      key: string;
      label: string;
      hint?: string;
      type: "string";
      default: string;
      placeholder?: string;
    }
  | {
      key: string;
      label: string;
      hint?: string;
      type: "select";
      default: string;
      options: { value: string; label: string }[];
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
  settings: Readonly<import("./export").ExportOutput>;
}

/** An export's pixels before encoding: RGBA, top-down, encoded for the
 *  export's colour space, 0..65535 (an 8-bit export's value is this divided by
 *  257). */
export interface ExportFrame {
  data: Uint16Array;
  width: number;
  height: number;
  colorSpace: import("@/rendering/color-space").ColorSpaceId;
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
  process?(
    blob: Blob,
    photo: import("@/catalog/types").CatalogPhoto,
    settings: Record<string, unknown>,
    context: ExportProcessorContext,
  ): Promise<Blob>;
  /**
   * Called once per exported image with its pixels, after mapping and
   * sharpening, before quantization and encode. Change `frame.data` in place
   * and return nothing, or return a frame, which may change size (a mat). Only
   * the returned `data`, `width` and `height` are read. Needs Safelight 3.1.0:
   * older builds ignore it and require `process`.
   */
  processPixels?(
    frame: ExportFrame,
    photo: import("@/catalog/types").CatalogPhoto,
    settings: Record<string, unknown>,
    context: ExportProcessorContext,
  ): Promise<ExportFrame | void>;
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

// ---------------------------------------------------------------------------
// Processing stage contributions (orchestrator pipeline)
// ---------------------------------------------------------------------------

export type GlslType =
  | "float" | "int" | "bool"
  | "vec2" | "vec3" | "vec4"
  | "ivec2" | "ivec3" | "ivec4"
  | "mat3" | "mat4"
  | "sampler2D";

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
  range?: { min: number; max: number; step?: number };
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
  range?: { min: number; max: number; step?: number };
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
export type ProcessingPhase =
  | "geometry"
  | "decode"
  | "noise-reduction"
  | "scene-linear"
  | "tone-map"
  | "display-adjust"
  | "effects"
  | "output-encode";

/** Ordered phase list: the order stage-order.ts sorts stages by. */
export const PROCESSING_PHASE_ORDER: ProcessingPhase[] = [
  "geometry",
  "decode",
  "noise-reduction",
  "scene-linear",
  "tone-map",
  "display-adjust",
  "effects",
  "output-encode",
];

/** The phases a stage can be masked in (ProcessingStageContribution.mask):
 *  those that run after mask coverage is known. Geometry, decode and noise
 *  reduction run before it. */
export const MASKABLE_PHASES: readonly ProcessingPhase[] = [
  "scene-linear",
  "tone-map",
  "display-adjust",
  "effects",
  "output-encode",
];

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
export type StageAnchor =
  | "geometry"
  | "retouch"
  | "white-balance"
  | "tone"
  | "masks"
  | "display-basic"
  | "tone-curve"
  | "hsl"
  | "presence"
  | "band-detail"
  | "vibrance"
  | "color-grading"
  | "sharpen";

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
export const MAX_BRUSH_TIP_EDGE = 128;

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
  alpha: { width: number; height: number; data: Uint8Array };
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
export const MAX_PAINT_LAYERS = 4;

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
  dabs: import("@/catalog/types").BrushDab[];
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
export type EdgeResult = { as: "colour"; fade: number | string } | { as: "offset" | "factor" };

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
  patch?: { active: readonly string[] };

  /** For Safelight's own stages: constants defined ahead of the stage's
   *  uniforms, `#define NAME value`, which its uniforms may be sized by. */
  defines?: Record<string, number>;

  /** For Safelight's own stages: this stage is the photo's geometry. `region`
   *  names a `vec4` uniform whose derived value is the part of the transformed
   *  image a frame shows (x, y, width, height, 0 to 1), and `inverse` a `mat3`
   *  with `space: "image"` taking the transformed image to the source. Core
   *  sizes frames from the region and maps canvas points through both. One
   *  geometry stage at a time: the first registered. */
  geometry?: { region: string; inverse: string };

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
  mask?: { maskable: true };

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
  derive?(
    params: import("@/catalog/types").DevelopParams,
    ctx: StageDeriveContext,
  ): Record<string, StageValue | StageTextureData | StageAtlasItem[]>;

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
  computeUniforms?(
    input: ComputeUniformsInput,
  ): Record<string, UniformValue> | null | undefined | Promise<Record<string, UniformValue> | null | undefined>;
}

/** What a stage's computeUniforms is handed for one photo. Needs Safelight 3.2.10. */
export interface ComputeUniformsInput {
  photo: import("@/catalog/types").CatalogPhoto;
  /** The bag the render draws: the photo's stored bag at its history cursor,
   *  or the one handed to `renderPhotoFrame`, your own keys (a mode, a picked
   *  profile) among it. */
  paramBag: Readonly<Record<string, unknown>>;
  /** The decoded photo's size in pixels, as Develop's `sourceSize.fullWidth`
   *  and `fullHeight` give it for the open photo; the photo's size as the
   *  catalogue holds it for a render drawn from a source it already holds. */
  sourceSize: { width: number; height: number };
  /** The native-resolution centre of the decode, as `api.develop.readSourceSample`
   *  answers for the open photo, or null where the render has none (a non-RAW
   *  photo, a camera preview drawn in the RAW's place). Read once per photo,
   *  however many stages ask; a render that holds no decode reads one only
   *  when this is called. */
  readSourceSample(): Promise<import("@/rendering/source-sample").SourceSample | null>;
}

// ---------------------------------------------------------------------------
// Catalogue lifecycle hooks (orchestrator)
// ---------------------------------------------------------------------------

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
    photo: import("@/catalog/types").CatalogPhoto;
    dir: FileSystemDirectoryHandle;
    fileName: string;
  }): Promise<Partial<import("@/catalog/types").CatalogPhoto> | void>;
  /** Called after one or more photos' metadata (rating/label/flag/keywords)
   *  is committed. `getEditState` lazily fetches a photo's edit stack. */
  onMetadataChange?(ctx: {
    photos: import("@/catalog/types").CatalogPhoto[];
    getEditState(id: string): Promise<import("@/catalog/types").EditState | null>;
  }): Promise<void>;
  /** Called after a develop edit is committed to history. */
  onEditCommit?(ctx: {
    photo: import("@/catalog/types").CatalogPhoto;
    editState: import("@/catalog/types").EditState;
  }): Promise<void>;
  /** Called when a photo is removed from the catalogue. When several photos are
   *  removed at once, up to eight may be handled concurrently. */
  onPhotoRemove?(ctx: {
    photo: import("@/catalog/types").CatalogPhoto;
    dir: FileSystemDirectoryHandle;
    fileName: string;
  }): Promise<void>;
}

// ---------------------------------------------------------------------------
// Preset importers
// ---------------------------------------------------------------------------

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
    params: Partial<import("@/catalog/types").DevelopParams>;
  } | null>;
}

// ---------------------------------------------------------------------------
// Keyboard shortcuts
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Library grid filter predicates (generic — lets an extension narrow the grid
// beyond the built-in rating/flag/label filter, e.g. text / EXIF search)
// ---------------------------------------------------------------------------

/** A predicate applied as an extra AND step in the Library grid's
 *  visible-photos derivation. Core stays blind to *why* a photo is hidden — the
 *  extension owns the matching logic and re-registers (same id, fresh `test`)
 *  whenever its query changes. */
export interface GridFilterContribution {
  /** Globally unique, e.g. "my-ext.search". */
  id: string;
  /** Return false to hide the photo from the grid (and from culling nav). */
  test(photo: import("@/catalog/types").CatalogPhoto): boolean;
  /** The photo fields `test` reads, by their top-level name ("keywords",
   *  "exif"). Declared, the grid is filtered and sorted again only when one of
   *  them changes on some photo, or the filter is registered again; `[]` for a
   *  test that reads none, such as one that passes every photo while its filter
   *  is off. Left out, every change to any photo runs the filter again. */
  reads?: readonly (keyof import("@/catalog/types").CatalogPhoto)[];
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

// ---------------------------------------------------------------------------
// Library sort orders (generic — lets an extension add sort options to the
// Library toolbar's sort dropdown, e.g. by camera / lens)
// ---------------------------------------------------------------------------

/** An extra sort order offered in the Library sort dropdown. The comparator is
 *  ascending; the toolbar's direction toggle flips it. */
export interface LibrarySortContribution {
  /** Globally unique, also the persisted sort id, e.g. "my-ext.camera". */
  id: string;
  /** Shown in the sort dropdown. */
  label: string;
  /** Ascending comparator over two photos (return <0, 0, >0). */
  compare(
    a: import("@/catalog/types").CatalogPhoto,
    b: import("@/catalog/types").CatalogPhoto,
  ): number;
  /** The photo fields `compare` reads, by their top-level name ("exif",
   *  "rating"). Declared, the grid is sorted again only when one of them changes
   *  on some photo; left out, every change to any photo sorts it again. */
  reads?: readonly (keyof import("@/catalog/types").CatalogPhoto)[];
  /** Set when `compare` calls api.catalog.editedAt, as for a grid filter's
   *  `readsEdits`. Needs Safelight 3.2.6. */
  readsEdits?: boolean;
}

// ---------------------------------------------------------------------------
// Library groupings (generic — lets an extension gather the Library's photos
// under headings, e.g. by month or camera; core draws the headings)
// ---------------------------------------------------------------------------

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
  groupOf(photo: import("@/catalog/types").CatalogPhoto, stacked: boolean): LibraryPhotoGroup | null;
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

// ---------------------------------------------------------------------------
// Library grid context-menu items (generic — lets an extension add an action to
// the right-click menu on a photo / multi-selection, e.g. "Create virtual copy")
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// UI slots (generic named mount points in core chrome)
// ---------------------------------------------------------------------------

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
export type SlotName =
  // Behind the header and the cards of the welcome screen, as large as it is.
  // Clicks go through it and screen readers pass it over, so draw decoration
  // only. `api.welcome.useStage` says where the cards are. Needs Safelight 3.4.0.
  | "welcome-background"
  // The welcome screen's header, before Report an issue. One button-sized
  // control. Needs Safelight 3.4.0.
  | "welcome-toolbar"
  | "library-toolbar"
  | "library-subbar"
  | "develop-toolbar"
  | "develop-canvas-overlay"
  | "develop-canvas-beside"
  // Inside the Detail panel's Noise Reduction area. When an extension contributes
  // here (e.g. an alternative denoise method), the panel renders the slot in place
  // of the built-in NR sliders.
  | "develop-detail"
  // In the Develop status bar, after the open photo's rating, flag, colour label
  // and keyword count (api.components.PhotoMetadataControl), such as a keyword
  // editor. Keep it to one status-bar-sized control. Needs Safelight 3.2.8.
  | "develop-photo-metadata";

export interface SlotContribution {
  /** Globally unique, e.g. "my-ext.search-bar". */
  id: string;
  slot: SlotName;
  component: ComponentType;
  /** Sort position within the slot (lower = earlier). Default 100. */
  order?: number;
}

// ---------------------------------------------------------------------------
// Thumbnail badges (a marker in the corner of every grid and Filmstrip cell)
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Thumbnail finishers (an effect made outside the render stages, on thumbnails)
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Top-bar buttons (an icon beside the built-in ones in the main window's bar)
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Layout menu sections
// ---------------------------------------------------------------------------

/** A section in the top bar's Layout menu, below the layouts, such as a layout
 *  manager's own list. Needs Safelight 3.2.6. */
export interface LayoutMenuContribution {
  /** Globally unique, e.g. "my-ext.layouts". */
  id: string;
  /** The section's content. Call `close` once an item is chosen, to close the
   *  menu as the built-in items do. */
  component: ComponentType<{ close: () => void }>;
  /** Leave out the menu's own list of saved layouts and its "Manage layouts…"
   *  item, for a section that lists and manages them itself. Custom and the
   *  registered layouts stay. They come back when the extension stops. */
  replacesSavedLayouts?: boolean;
  /** Sort position among the sections (lower = higher up). Default 100. */
  order?: number;
}

// ---------------------------------------------------------------------------
// Windows (a pop-up over the app, like the Extensions window)
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Panel header accessories (a control on EVERY panel's dock header)
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Cursors (generic — a shared cursor vocabulary + custom cursor images)
// ---------------------------------------------------------------------------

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
