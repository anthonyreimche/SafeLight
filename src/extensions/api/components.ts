// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The props of the core components api.components and api.ui hand out.

import type {
  ButtonHTMLAttributes,
  CSSProperties,
  DragEvent,
  InputHTMLAttributes,
  JSX,
  KeyboardEvent,
  MouseEvent,
  MouseEventHandler,
  ReactNode,
  Ref,
  TextareaHTMLAttributes,
} from "react";
import type {
  CatalogPhoto,
  CurvePoint,
  ToneCurveChannel,
  ToneCurves,
} from "@/catalog/types";
import type { HistogramData } from "@/rendering/histogram";
import type { NoticeTone } from "@/state/notification-store";
import type { SlotName } from "./contributions";
import type { PanelSwitchProps } from "./develop";
import type { ClippingMask } from "./stores";

// ── api.components ───────────────────────────────────────────────────────────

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
export type HistogramZone =
  | "blacks"
  | "shadows"
  | "exposure"
  | "highlights"
  | "whites";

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

// ── api.ui ───────────────────────────────────────────────────────────────────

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

export interface TextInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> {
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
export interface NumberInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value" | "type"> {
  value: number;
  onChange: (value: number) => void;
  /** CSS width (e.g. "54px"); defaults to a compact fixed width. */
  width?: string;
}

export interface TextAreaProps
  extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "onChange" | "value"> {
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
export interface ListRowProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "onMouseEnter" | "onMouseLeave"> {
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
export type ResolvedTokens = { readonly [K in keyof UITokens]: string } & {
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
  labelNames: { readonly red: "Red"; readonly yellow: "Yellow"; readonly green: "Green"; readonly blue: "Blue"; readonly purple: "Purple" };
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

// ── api.devtools ─────────────────────────────────────────────────────────────

export interface DevFolderControlsProps {
  /** Laid out for the Developer Tools tab or a settings dialogue. */
  variant: "tab" | "settings";
}
