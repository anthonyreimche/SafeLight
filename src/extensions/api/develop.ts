// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The shapes api.develop hands out and takes: param scopes, the canvas tool,
// float frames and pixel reads.

import type { ComponentType } from "react";
import type {
  CommitOptions,
  CropRect,
  DevelopParams,
  HSLAdjustments,
  MaskAdjustments,
  ToneCurves,
} from "@/catalog/types";
import type { ControlUnit } from "@/catalog/develop-controls";
import type { CanvasPoint } from "@/modules/develop/pick-drag";
import type { PhotoAutoAdjustOptions, PhotoAutoAdjustResult } from "@/state/photo-auto-adjust";
import type { StageSpace } from "./contributions";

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
export interface OverlayRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** An extension's on-image tool that takes the canvas over while it is held. */
export interface CanvasTool {
  /** Drawn over the image, inside the view: `rect` is the box the frame
   *  shows. Reads the canvas mapping with api.develop.useDevelopOverlay. */
  overlay: ComponentType<{ rect: OverlayRect }>;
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
  readonly blackbodyLinear: typeof import("@/rendering/blackbody").blackbodyLinear;
  /** The red, green and blue gains for Temp `kelvin` on a photo shot at
   *  `asShotKelvin`, without Tint: unity where the two agree. */
  readonly gain: typeof import("@/rendering/blackbody").whiteBalanceGain;
  /** The gains the stage multiplies a pixel by for Temp, Tint and the
   *  photo's process version (from 2, a neutral keeps its luminance). */
  readonly gains: typeof import("@/rendering/blackbody").whiteBalanceGains;
  /** The green gain Tint `tint` gives. */
  readonly tintGain: typeof import("@/rendering/blackbody").tintGain;
  /** The Tint that gives green gain `gain`. */
  readonly tintForGreenGain: typeof import("@/rendering/blackbody").tintForGreenGain;
  /** The Temp whose gains give `Math.log(gainR / gainB)`, measured against
   *  `asShotKelvin` (6500 K by default). */
  readonly kelvinForGainRatio: typeof import("@/rendering/blackbody").kelvinForGainRatio;
  /** The as-shot Temp a camera's red, green and blue multipliers imply, to
   *  the slider's 10 K, or undefined for a channel that isn't positive. */
  readonly kelvinFromGains: typeof import("@/rendering/blackbody").kelvinFromWhiteBalanceGains;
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
  choices?: readonly { value: string; label: string }[];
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
  rect?: { x: number; y: number; width: number; height: number };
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
