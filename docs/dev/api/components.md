# UI Components & Theming

← [API Reference](README.md)

Two kits keep extension UI matching the app. Render them with `api.react` (`React.createElement(api.components.Slider, props)`), never a bundled React.

- **`api.components`**: the app's own `Panel`, `Slider`, `Histogram`, `CurveEditor`, `NodeCurveEditor`, `Rating`, `Thumbnail` and `PhotoListRow`.
- **`api.ui`**: themed form and layout primitives, `tokens`, and the app's dialogues. Use these over hand-rolled controls.

## `Panel`

A collapsible, titled section. Inside a dock panel with the same title, the header is dropped, so one component works standalone and docked.

```typescript
interface PanelProps {
  title: string;          // header; also keys the saved open state
  defaultOpen?: boolean;  // default true
  children: ReactNode;
}
```

## `Slider`

The labelled numeric control every Develop adjustment uses. Drag to scrub, **Shift** for fine control, double-click to reset, or type a value.

```typescript
interface SliderProps {
  label: string;           // "" for none (then set ariaLabel)
  ariaLabel?: string;
  value: number;
  onChange: (value: number) => void; // live, once per frame at most
  onCommit?: () => void;   // drag end, blur, key-up
  min?: number;            // default -100
  max?: number;            // default 100
  step?: number;           // default 1; sets the decimal places
  defaultValue?: number;   // double-click reset target (default 0)
  icon?: string;           // slider icon id, e.g. "core.exposure"
  hideValue?: boolean;     // hide the numeric field
  compact?: boolean;       // narrow label and value columns
  trackBackground?: string; // CSS gradient in place of the fill, e.g. api.ui.gradients.hue()
  onModifierPreview?: (active: boolean) => void; // Alt/Ctrl mid-drag
  onAuto?: () => void;     // 3.2.5: Shift+double-click sets this value automatically
  title?: string;          // 3.2.9: tooltip for the label and value
  disabled?: boolean;      // 3.2.9: dimmed, and the track and field are disabled
  allowOverRange?: boolean; // 3.2.10: a typed value may pass min/max
}
```

Notes:

- Update live state in `onChange` (cheap enough to bind straight to a store setter). Snapshot undo history in `onCommit`.
- With `onAuto`, Shift+double-click on the track calls it instead of resetting, and the track's tooltip names the gesture. A plain double-click still resets. Set the value and make the undo step yourself; the slider commits nothing for it. Older builds reset on any double-click.
- A typed value is clamped to `min`/`max`, as dragging and the arrow keys are. With `allowOverRange` it may pass them, and the field turns red, as Basic's Exposure past +5 does. Needs Safelight 3.2.10; older builds keep every typed value, so set `allowOverRange` only where a value past the track means something. From Safelight 3.2.9 a typed value lands on `step` before `onChange` gets it, so the edit holds what the field shows; older builds pass it on as typed.
- A positive value shows a "+" only when `min` is below zero, so a temperature, count or amount reads plain. Older builds sign every positive value.
- The label column and value field are sized from their own text, so under **Larger text** they widen with it and a long label or value keeps fitting. At the normal size they're 80 and 48 px (36 and 32 px `compact`). Needs Safelight 3.2.9.
- A label stays on one line. In a dock panel every slider's label column is as wide as the panel's longest label, never narrower than the normal width, so the tracks line up; a label longer than half the row is cut with an ellipsis and its tooltip gives it in full (with `title` after it). Outside a panel the column keeps the normal width. `compact` sliders keep their own narrow column. Needs Safelight 3.2.10; older builds wrap a long label onto two lines.
- `title` covers the whole row, so there's no need for a wrapper `div` to carry it. The track keeps its own tooltip, the drag gestures, which shows over the track instead. Needs Safelight 3.2.9.
- `trackBackground` paints the track with a gradient in place of the filled bar, and the knob shows the value. Build the gradient with [`api.ui.gradients`](#track-gradients) rather than writing your own. From Safelight 3.2.10 a gradient slider is the plain slider with only its fill changed: the same `.sl-slider-track` (so a stylesheet's thickness and corners reach it), row, hit area, focus ring, value field and gestures, and the same `.sl-slider-thumb` knob, which a stylesheet's knob shape and size reach too. With no knob style the knob is a line in the theme's text colour edged in its base surface (`--color-text-primary` on `--color-surface-0`), so it follows the theme and reads on any colour. Older builds draw a thin outlined bar with a white marker of its own.
- `disabled` dims the slider as a disabled `Button` is dimmed. The track and the value field are disabled, so the pointer, Shift+wheel and the keyboard can't change the value. The track drops its drag-gesture tooltip, so `title` shows over the whole row and can say why the slider is off. Use it rather than `pointer-events: none` and an opacity on a wrapper, which leave the slider in the tab order and hide the tooltip. Needs Safelight 3.2.9.

## `Histogram`

A live RGB/luma histogram with mode buttons and clipping toggles. With `onAdjust`, its five tonal zones (`blacks`, `shadows`, `exposure`, `highlights`, `whites`) become draggable.

```typescript
interface HistogramProps {
  data: HistogramData | null;  // null renders empty
  onAdjust?: (zone: HistogramZone, deltaPx: number,
              phase: "start" | "move" | "end") => void;
  onReset?: (zone: HistogramZone) => void; // double-click a zone
  showClipping?: ClippingMask; // 0-7 bitfield (default 0)
  onToggleClipping?: () => void;  // shows the "Clip" button
  onSetClipping?: (mode: ClippingMask) => void; // clip badges toggle
}
```

`showClipping` bits: `1` shadow clipping, `2` highlight clipping, `4` gamut warning (version 3 photos only). `deltaPx` is the offset from the drag start.

## `CurveEditor`

A controlled tone-curve editor, as in the Tone Curve panel.

```typescript
interface CurveEditorProps {
  curves: ToneCurves;      // { rgb, red, green, blue }, points in 0..1
  onChange: (channel: ToneCurveChannel, points: CurvePoint[]) => void;
  onCommit: () => void;    // drag end: snapshot history here
  compact?: boolean;       // smaller plot
  showPointValues?: boolean; // In/Out boxes (0-255) for the selection
}
```

## `NodeCurveEditor`

A controlled curve through nodes, for a panel of your own: a hue curve, a saturation curve, a noise profile. It wears the `CurveEditor`'s look (grid, identity line, curve and points in the theme's curve colours) and every node curve shares its gestures, so don't hand-roll one (Safelight 3.2.9).

```typescript
api.components.NodeCurveEditor<N extends CurvePoint>(props: {
  nodes: readonly N[];          // sorted by x, 0..1 on both axes
  onChange(nodes: N[]): void;   // live through a gesture
  onCommit(edit: "add" | "move" | "remove" | "flatten"): void; // once a gesture ends
  onReset?(): void;             // double-click
  label: string;                // the graph's accessible name
  evaluate?(x: number): number; // your stage's curve; core's monotone curve by default
  baseline?: number;            // a flat curve's no-change y; omit for the diagonal
  periodic?: boolean;           // a hue axis: the ends keep minGap across the wrap
  minGap?: number;              // least x between nodes (0.001)
  minNodes?: number;            // fewest a right-click leaves (2)
  maxNodes?: number;            // most nodes (20)
  hoverRadius?: number;         // px (10)
  aspect?: number;              // plot height / width (0.6)
  color?: string;               // the curve; the theme's curve colour by default
  axisGradient?: string;        // CSS background of a strip under the plot
  paintBackground?(ctx: CanvasRenderingContext2D, plot: NodeCurvePlot): void;
  paintOverlay?(ctx: CanvasRenderingContext2D, plot: NodeCurvePlot): void;
  createNode?(x: number, y: number): N; // required when N has fields of its own
}): JSX.Element
```

The gestures, agreed from the copies extensions carried:

| Gesture | Does |
|---|---|
| Drag a point | Moves it from where it was grabbed, held `minGap` short of its neighbours; `"move"` on release |
| Drag elsewhere | Adds a point where the drag goes and drags it; `"add"` on release. A plain click adds nothing |
| Ctrl+click (Cmd+click) | Adds a point on the curve (`evaluate` at that x); `"add"` |
| Right-click a point | Removes it, down to `minNodes`; `"remove"` |
| Ctrl+right-click a point | Puts it back on the line: `baseline`, or y = x without one; `"flatten"` |
| Double-click | Calls `onReset` |

With **Keyboard canvas editing** on (the Accessibility extension's setting), the graph is a tab stop that owns its bare keys, as the Tone Curve's is: the arrows nudge the selected point by 0.01 (Shift: 0.05) and commit one `"move"` on key-up (or when the graph loses focus first), Page Up and Page Down select the next or previous point, Home and End the first or last, Enter adds a point after the selected one on the curve, and Delete removes it. Without it the graph takes no keys, so the app's shortcuts keep working after a click on it.

`onChange` and `onCommit` are yours to write to the param bag and commit under a history label of your own, such as ``scope.commit(`Hue curve: ${edit}`)``. A gesture starts from the nodes it last handed out, so a drag that outruns your renders stays on its node. Fields of your own on a node (a flat curve's tangents) come through every edit; pass `createNode` to make the ones a gesture adds.

`paintBackground` draws under the grid and is clipped to the plot, such as what the curve does to colour along its axis; once you paint one, the curve takes a halo in the panel's surface colour so it reads over your colours. `paintOverlay` draws over the points, such as a picked colour's place on the axis. Both get the plot's box in the canvas's CSS px and `x(v)`, `y(v)` to map the curve's 0..1 onto it. They run on every draw, so keep them cheap: cache a background in an offscreen canvas.

```typescript
const { NodeCurveEditor } = api.components;
const scope = api.develop.useParamScope();
const nodes = readNodes(scope.getParams());

<NodeCurveEditor
  label="Hue curve"
  nodes={nodes}
  baseline={0.5}
  periodic
  evaluate={(x) => sampleMyCurve(nodes, x)}
  axisGradient="linear-gradient(to right, red, yellow, lime, cyan, blue, magenta, red)"
  onChange={(next) => scope.setParams(nodesPatch(next))}
  onCommit={(edit) => scope.commit(`Hue curve: ${edit}`)}
  onReset={() => { scope.setParams(nodesPatch(DEFAULT_NODES)); scope.commit("Hue curve: reset"); }}
/>
```

For core's tone-curve maths itself, see `api.develop.curves` in [`api.develop`](stores.md#apidevelop).

## `Rating`

A 0 to 5 star control. Clicking the current value resets it to 0.

```typescript
interface RatingProps {
  value: number;
  onChange?: (rating: number) => void; // omit for read-only
  size?: "sm" | "md";      // default "sm"
}
```

## `PickerIcon`

The eyedropper icon core's pickers show (3.2.0). It draws in the current text colour; `size` is in pixels (default 11).

## `AutoButton`

The small Auto button of the develop panels (3.2.0): `onClick`, `disabled` and a `title` for its tooltip. Pair it with `api.develop.autoAdjust`.

## `ThumbnailBadge`

The small marker core draws on thumbnails, such as the edited pencil and the file type (3.2.6): `children` is its text or glyph, `title` its tooltip and the name a screen reader gives it. Use it in a [`ThumbnailBadgeContribution`](contributions.md#thumbnailbadgecontribution).

```ts
<ThumbnailBadge title="Stage: Edited" short="E">Edited</ThumbnailBadge>
```

- `short` (3.2.10) is a shorter label. Core measures each thumbnail's badge row once, in one place. When the row is too narrow for every badge's full label, each badge that has a `short` shows it instead; `title` stays the tooltip. Only after that is a label cut with an ellipsis. Don't measure the cell yourself.
- Safelight's own marks (the edited pencil, the file type, the flag) keep their size. Extension badges narrow first, so the row never spills past the cell.

## `WorkspaceLockEditor`

Whether a saved layout keeps its extensions' versions, and the versions it recorded (3.2.10): `<WorkspaceLockEditor layoutId={id} />`, the list Preferences ▸ Interface shows under a layout's **Versions** button. The person picks **Off**, **Record** or **Lock** there, and each recorded version says what it means on this computer (installed, a different one installed, not installed, not kept, or why it can't be used) in its tooltip. The mode is the person's to set: no extension writes it. See [managing layouts](ui-shell.md#managing-layouts-apilayouts) for `api.layouts.saved.recordVersions`.

## `MaskScope`

Binds its children to one mask (3.2.0): `<MaskScope maskId={id}>`. A mask sub-panel's component (`PanelContribution.mask`) drawn inside reads and writes that mask through `useMaskScope` and `useParamScope`. A masking panel draws each of a mask's sub-panels inside one; `api.develop.useMaskPanels` lists them.

## `PanelSwitchButton` and `PanelSwitchBody`

A panel's own on/off switch (`PanelContribution.switch`) as core draws it in the panel's dock header (3.2.10): a power button, and the body it governs. A masking panel uses them on each sub-panel's card so the switch looks and works the same there:

```tsx
const panelSwitch = api.develop.usePanelSwitch(def.id); // inside the mask's MaskScope
<Section title={def.title} right={<>{remove}<PanelSwitchButton panelSwitch={panelSwitch} title={def.title} /></>}>
  <PanelSwitchBody panelSwitch={panelSwitch}><Body /></PanelSwitchBody>
</Section>
```

While the switch is off or held, `PanelSwitchBody` shows the panel's `offBody` in their place when it has one, or else leaves its children out or greys them out of reach, as **Preferences ▸ Interface ▸ Switched-off effects** says. With `panelSwitch` null the button draws nothing and the body shows as it is.

## `Thumbnail`

The Library grid cell. It shows the stored import preview, never an edited render. Callbacks take the photo id first and the cell is memoized, so pass one stable function to every cell.

```typescript
interface ThumbnailProps {
  photo: CatalogPhoto;
  selected: boolean;       // part of a multi-selection
  active: boolean;         // open in Develop
  size: number;            // square cell size, px
  onClick: (id: string, e: React.MouseEvent) => void;
  onDoubleClick?: (id: string) => void;
  onContextMenu?: (id: string, e: React.MouseEvent) => void;
  onRatingChange?: (id: string, rating: number) => void; // inline stars
  onDragStart?: (id: string, e: React.DragEvent) => void;
}
```

## `PhotoListRow`

The Library list-view row (53 px tall there), with the same callbacks as `Thumbnail`. `onDoubleClick` is required; `compact` drops the dimension and camera columns.

```typescript
interface PhotoListRowProps {
  photo: CatalogPhoto; selected: boolean; active: boolean; compact?: boolean;
  onClick: (id: string, e: React.MouseEvent) => void;
  onDoubleClick: (id: string) => void;
  onContextMenu?: (id: string, e: React.MouseEvent) => void;
  onDragStart?: (id: string, e: React.DragEvent) => void;
}
```

## `VirtualGrid`

The virtualized grid the Library draws its cells with: only the cells near the viewport are mounted, each in a positioned wrapper, so a project of thousands of photos scrolls without drawing them all.

```typescript
interface VirtualGridProps<T> {
  items: T[];
  renderCell: (item: T, index: number, cell: { width; height }) => ReactNode; // cell: 3.2.9
  getKey: (item: T) => string;
  direction?: "vertical" | "horizontal";   // 3.2.9
  cellWidth?: VirtualGridCellSize;         // ignored by a vertical grid of one column
  cellHeight: VirtualGridCellSize;
  gap?: number;
  padding?: number;
  columns?: number;                         // a vertical grid's; else as many as fit
  rows?: number;                            // 3.2.9: a horizontal grid's; else as many as fit
  overscan?: number;                        // rows (columns, across) mounted past each edge; 2
  scrollToIndex?: number;                   // kept in view as it changes
  onColumnsChange?: (columns: number) => void; // a vertical grid's column count
  onClick?: (e: React.MouseEvent) => void;  // the grid's own background
  className?: string;
  role?: "listbox";
  "aria-label"?: string;
}
type VirtualGridCellSize = number | ((viewport: { width: number; height: number }) => number); // function: 3.2.9
```

Notes:

- A vertical grid, the default, fills rows across and scrolls down. A single column stretches its cells to the grid's width, for list rows.
- `direction: "horizontal"` (3.2.9) fills each column downward and scrolls across, for a strip of thumbnails in a bottom rail. A plain vertical wheel scrolls it across, since it has nothing to scroll down.
- A cell size can be a function of the grid's viewport, its size inside the scrollbar, so thumbnails follow the rail they sit in. A grid whose cells follow its cross axis this way keeps its scrollbar showing, or the scrollbar coming and going would resize the cells.
- `renderCell`'s `cell` (3.2.9) is the size the cell was given, for a cell drawn at a size, such as a `Thumbnail`.

```typescript
const { VirtualGrid, Thumbnail } = api.components;
const thumb = (v: { height: number }) => Math.max(40, v.height - 12);

<VirtualGrid
  items={photos}
  direction="horizontal"
  rows={1}
  cellWidth={thumb}
  cellHeight={thumb}
  gap={4}
  padding={6}
  getKey={(p) => p.id}
  scrollToIndex={activeIndex}
  renderCell={(p, _i, cell) => <Thumbnail photo={p} size={cell.width} /* … */ />}
/>
```

## `ResolutionControl`

The long-edge picker of the Export panel and Preferences ▸ Export: the preset sizes, **Original** (`null`) and a custom pixel value, which commits on blur or Enter and clamps to 16–65536.

```typescript
interface ResolutionControlProps {
  value: number | null;
  onChange: (v: number | null) => void;
  variant: "panel" | "preferences"; // the chip look of the surface it sits in
  title?: string;                   // 3.2.9: tooltip over the chips and the field
}
```

## Photo surfaces: menu and shortcuts

A surface that lists photos (a filmstrip, a map) should reuse the grid's behaviour, which includes extension menu items and the user's rebound keys.

```typescript
const photos = api.catalog.useVisiblePhotos({ without: ["my-ext.in-view"] });
const { onContextMenu, overlays } = api.catalog.usePhotoActions(); // render {overlays}
api.catalog.useCullingShortcuts({ sizeSteps: false }); // while mounted
api.catalog.requestThumbnail(photoId);  // fills photo.thumbnailUrl
```

Notes:

- `useVisiblePhotos` returns the grid's photos in grid order. `without` leaves out your own grid filter.
- `onContextMenu` acts on the selection when the clicked photo is in it, else on that photo alone. Outside Develop it selects that photo first; in Develop (3.2.9) it leaves the selection, so the open photo stays.
- `api.catalog.selectByClick(id, e, orderedIds)` (3.2.9) takes a cell's click as the grid does, Shift-ranges over `orderedIds`. `api.library.photoDrag` (3.2.9) carries photos dragged from your surface to a folder or collection; see [Library helpers](stores.md#library-helpers-329).
- To draw the cells, use [`VirtualGrid`](#virtualgrid), across for a strip.
- `useCullingShortcuts` acts once per press however many surfaces are mounted. Pass `sizeSteps: false` when cells size to their container, so `-`/`=` stay with the grid. Pass `rowSteps: false` (3.2.8) when the surface has no grid rows, so ↑/↓ stay with the page.
- Call `requestThumbnail` only for photos you draw yourself that have no `thumbnailUrl` yet. A call for a photo that has one still reads from disk. Core releases the `thumbnailUrl` of photos far from view in a big project, so a surface that scrolls should ask again when a photo it draws has none.
- To read previews of many photos at once without loading them, use `api.catalog.readPreview(photoId)` (see [Stores: `api.catalog`](stores.md#apicatalog)).

## `api.ui` primitives

Themed controls that match Preferences. Controlled inputs take `value` and an `onChange` that receives the value, not an event.

| Component | Props | Notes |
|---|---|---|
| `Button` | `variant?` (`primary`, `secondary`, `ghost`, `danger`, `header`), `size?` (`sm`, `md`, `icon`), `active?`, `full?`, `<button>` attrs | Defaults `secondary`, `md`, `type="button"`. `full` fills the width. `header` is the look of a control in a dock panel's header, as core's Pin: secondary text that lifts to surface-3 and primary under the pointer, where `ghost`'s hover matches the header and can't be seen. `icon` is a 20px square with no padding for an icon or one glyph, set at 11px (13px under **Larger text**); give it an `aria-label` and a `title`. `active`, set true or false, makes it a toggle announced as pressed or not; leave it out for a one-off action. `header`, `icon` and the pressed announcement need Safelight 3.2.9. |
| `StatusButton` | `pressed?`, `expanded?`, `<button>` attrs | A small word for the Develop status bar, as core's **Assess** and **Proof**: muted, brighter under the pointer and while `pressed` or `expanded`, with a hit box padded past its text that keeps the bar's spacing. `pressed` makes it a toggle and `expanded` a menu trigger, each announced to screen readers; leave both out for a one-off action. Defaults `type="button"`. Needs Safelight 3.2.9. |
| `ToolbarButton` | `active?`, `<button>` attrs | A button in the Library toolbar's look, as its own action buttons, lit with a tint of its own while `active`, not the accent fill a `Button`'s `active` gives. `active` makes it a toggle announced to screen readers; leave it out for a one-off action. Defaults `type="button"`. Needs Safelight 3.2.9. |
| `Select` | `value`, `onChange`, `options?` (`{ value, label }[]`) or `groups?`, `placeholder?`, `disabled?`, `ariaLabel?`, `title?`, `className?` | The app's one dropdown. Full width. |
| `TextInput` | `value`, `onChange`, `suggestions?`, `onAccept?`, `<input>` attrs | Spellcheck off. `suggestions` makes it a combobox: see [Suggestions](#suggestions). `suggestions` and `onAccept` need Safelight 3.2.9. |
| `KeywordInput` | `values`, `onAdd`, `onRemove`, `suggestions?` (`{ value, count? }[]`), `placeholder?`, `ariaLabel?`, `tone?`, `removeLabel?`, `inputRef?` | A field of keywords, each a chip: see [Suggestions](#suggestions). Needs Safelight 3.2.9. |
| `NumberInput` | `value: number`, `onChange`, `width?` (default `"56px"`), `min?`, `max?`, `step?`, `<input>` attrs | A text field that keeps what is typed while it is edited. `onChange` gets only numbers inside `min` and `max` as they are typed, so "-" or "1." on the way to a number is never reported as 0; a value outside them lands clamped on Enter or blur, after which your `onBlur` runs, and text that isn't a number puts `value` back. "," or "." is the decimal separator. The arrow keys move by `step` (default 1) within `min` and `max`. |
| `TextArea` | `value`, `onChange`, `mono?`, `rows?` (default 4) | `mono` uses the code font. |
| `Toggle` | `checked`, `onChange`, `label?`, `ariaLabel?`, `title?`, `disabled?` | The app switch. `title` is the tooltip over the label and the switch (3.2.9). `disabled` dims it and takes it out of reach of the pointer and keyboard, keeping the tooltip (3.2.9). |
| `Checkbox` | `checked` (`true`, `false` or `"mixed"`), `onChange`, `label?`, `ariaLabel?`, `title?`, `disabled?` | The app's native checkbox, with its label after it in 11px secondary text; the label is part of the hit target. `"mixed"` is for a choice that holds for only some of what it covers, such as a keyword on some of the selected photos: the box is unchecked and `indeterminate`, so it shows a dash. `onChange` gets the state a click asks for, true from mixed, as a native checkbox does; keep it mixed and it stays mixed. `title` is the tooltip over the label and the box. `disabled` dims it and takes it out of reach of the pointer and keyboard, keeping the tooltip. Needs Safelight 3.2.9. |
| `SegmentedControl` | `value`, `onChange`, `options` (`{ value, label, title? }[]`), `size?`, `disabled?` | Mutually exclusive buttons. `disabled` dims the group and disables every option, keeping their tooltips (3.2.9). Too wide for its panel, the options wrap onto another row; only one option wider than the whole panel cuts its label short. A text label is each option's tooltip unless it has a `title` (3.2.9). |
| `PickerButton` | `title` (what this tool's pick does), `active`, `onClick`, `size?` (`sm` default or `md`), `busy?`, `disabled?` | The eyedropper button for a tool that marks or reads a colour from the photo: core's icon and the label "Picker", so every tool names it alike. It is a Button, lit and announced as pressed while `active`; the tooltip is yours. `busy` steps dots after the label while the pick waits for something, such as its first sample. Needs Safelight 3.2.10. |
| `ColourSwatches` | `items` (`{ id, label, colour }[]`), `value` (the chosen `id`), `onChange(id)`, `size?` (`sm` default), `disabled?`, `ariaLabel?` | A row of colour dots for picking the colour a mixer edits. The chosen one takes the active Button's look and says it is pressed; each is a button named and titled by its `label`, `colour` is any CSS colour, and the row names itself to a screen reader with `ariaLabel`. Needs Safelight 3.2.10. |
| `Field` | `label?`, `hint?`, `children`, `title?` | Label, control and hint, stacked. `title` is the tooltip over the whole field; a control inside with its own title shows that one instead (3.2.9). |
| `Section` | `title`, `right?`, `children`, `titleTip?`, `collapsible?`, `defaultOpen?`, `open?`, `onOpenChange?`, `enabled?`, `onEnabledChange?`, `switchDisabled?` | Uppercase header over its children. `titleTip` is the tooltip over the header title, not over `right`. `collapsible` makes the header a button that folds the body away, with a marker before the title as a dock panel's header has; the body unmounts while folded, and `right` sits beside the button, so using it never folds the section. It starts open unless `defaultOpen` is false, and doesn't remember its state: to keep it, hold it in `open` and save what `onOpenChange` asks for. For an effect that can be switched off, pass `enabled` and `onEnabledChange`: core draws the effect's on/off switch at the end of the header, after `right`, with its own tooltip, and calls `onEnabledChange` with the state it asks for. While `enabled` is false the body follows **Preferences ▸ Interface ▸ Switched-off effects**: left out so only the header shows (the default), or greyed out and out of reach of the pointer, wheel and keyboard. `switchDisabled` holds the switch off with that text as its tooltip, for an effect that doesn't apply here, such as a RAW-only effect on a JPEG. `enabled` alone, without the switch, is for an effect turned off another way, such as a mode named Off that sits outside the section: then the whole section, header too, is left out or greyed out. Left undefined, the body always shows. It works the same in a mask sub-panel. For a switch that turns the whole panel's effect on and off, declare it on the panel instead ([`PanelContribution.switch`](ui-shell.md#the-effects-onoff-switch-panelcontributionswitch)): core draws it in the panel's header as a power button (`PanelSwitchButton`), so the panel doesn't repeat its title in a section; keep `Section`'s slide switch for on/off switches inside a panel, such as one per correction. `enabled`, `onEnabledChange` and `switchDisabled` need Safelight 3.2.10; the rest but `title`, `right` and `children` need 3.2.9. |
| `Card` | `children`, `className?` | Bordered, raised container. |
| `Badge` | `children`, `color?`, `tone?` (`neutral`, `accent`), `onRemove?`, `removeLabel?` | Small pill; `color` sets its background, with white text. A `tone` or `onRemove` makes it a chip, such as a keyword, drawn in the look the user picks in **Preferences ▸ Interface ▸ Chip style**: the keyword chip, 10px on a 4px corner and tinted with the accent in the `accent` tone, or the compact pill, the 9px grey pill a plain Badge is, in every tone. Use `accent` for a choice that's on, such as a keyword in a filter; a chip's tone defaults to `neutral`. `onRemove` adds an ✕ after the text, named and titled by `removeLabel`, by default "Remove" and the badge's text; give your own when the text alone doesn't say what goes, as in "Remove Sunset from keyword filter". Both grow with **Larger text**. `tone`, `onRemove` and `removeLabel` need Safelight 3.2.9. |
| `Text` | `children`, `tone?` (`primary`, `secondary`, `muted`, `danger`, `warning`, `success`), `size?` (`2xs`, `xs`, `sm`), `mono?`, `truncate?`, `selectable?`, `role?` (`status`, `alert`), `title?` | Small text at core's sizes, 9, 10 and 11px, which **Larger text** raises to 11, 12 and 13px. Defaults `primary`, `sm`. `mono` uses the code font, `truncate` keeps one line with an ellipsis, and `selectable` turns selection back on inside a container that turns it off. Use it rather than an inline `fontSize`, which stays small under Larger text. Needs Safelight 3.2.9. |
| `Callout` | `children`, `tone?` (`info`, `success`, `warning`, `error`), `role?` (`status`, `alert`) | A short note inside a panel, such as a warning about the settings above it: 11px secondary text, which **Larger text** raises to 13px, behind a 2px bar in the tone's colour, the slider fill for `info`, green for `success`, the theme's warning and danger colours for the others. Defaults `info`. The text stays selectable, so an error can be copied. Give `role: "alert"` to an error that appears after an action and `"status"` to a result that replaces the last one. For a message about the app rather than the panel, use [`notify`](#notify). Needs Safelight 3.2.9. |
| `List` | `children`, `ariaLabel?`, `onBackgroundClick?` | An ordered list of `ListRow`s and `ListGroup`s, 2px apart. Give it an `ariaLabel`, such as "Snapshots". `onBackgroundClick` is called for a click on the list's own space, gaps between rows included, and never for one on a row: see [Lists](#lists). Needs Safelight 3.2.9. |
| `ListRow` | `label`, `detail?`, `leading?`, `selected?`, `current?`, `dimmed?`, `visible?`, `onToggleVisible?`, `onRename?`, `renaming?`, `onRenamingChange?`, `actions?`, `onRemove?`, `removeLabel?`, `<button>` attrs | A row in a panel's list: see [Lists](#lists). Needs Safelight 3.2.9. |
| `ListGroup` | `title`, `count?`, `defaultOpen?`, `open?`, `onOpenChange?`, `children` | A headed group of rows inside a `List`, such as a preset group: a header button in 10px uppercase muted text, with a marker before the title and `count` at its end, that folds the rows away; they unmount while folded. It starts open unless `defaultOpen` is false and doesn't remember its state: to keep it, hold it in `open` and save what `onOpenChange` asks for. The list of rows is named by the title, whatever it holds. Needs Safelight 3.2.9. |
| `ProgressBar` | `value?` (0..1), `indeterminate?`, `delayMs?`, `label?` | Thin accent bar. `indeterminate` slides a segment along it for a wait of unknown length. `delayMs` keeps it hidden until that long has passed. |
| `LoadingDots` | `label?` | Status text with an ellipsis whose dots step in turn, such as `Loading...`. The dots are hidden from screen readers. Under Reduce motion it shows a still `…`. |
| `Skeleton` | `style?`, `className?` | A breathing block standing in for content still loading. Give it the size of what will arrive, so nothing jumps when it does. |
| `useDelayedFlag(active, ms = 300)` | — | A hook: true once `active` has stayed true for `ms`, and false the moment it ends. Gate a wait indicator on it, so a quick load never flashes one. |
| `useResolvedTokens()` / `resolveTokens(el?)` | — | The theme tokens as values a `<canvas>` takes: see [Tokens for a canvas](#tokens-for-a-canvas). Needs Safelight 3.2.9. |
| `Stack` / `Row` | `gap?` (px, default 8), `style?`; `Row`: `align?`, `justify?`, `wrap?` | Vertical / horizontal flex. |
| `ColourField` | `label`, `hue`, `saturation?`, `lightness?`, `onChange`, `onCommit?`, `toRgb?`, `fromRgb?`, `pick?`, `title?` | A colour: see [Colour field](#colour-field). Needs Safelight 3.2.8. |
| `gradients` | `hue()`, `saturation(hue)`, `lightness(hue)`, `sample`, `stops`, `bands` | CSS gradients for a slider's colour track: see [Track gradients](#track-gradients). Needs Safelight 3.2.10. |

```js
const { Button, Field, Select, Stack } = api.ui;
const h = api.react.createElement;

h(Stack, { gap: 8 },
  h(Field, { label: "Long edge" },
    h(Select, { value: size, onChange: setSize,
      options: [{ value: "2048", label: "2048 px" }, { value: "4096", label: "4096 px" }] })),
  h(Button, { variant: "primary", full: true, onClick: run }, "Export"));
```

### Lists

`ListRow` is the one row for a panel's list: history steps, snapshots, presets, collections, keywords and folders with their counts, and mask or brush layers. It is a list item holding one main button, with any controls beside that button rather than inside it, so each is reachable on its own.

- The main button holds `leading` (a swatch or a kind's icon), the `label`, cut with an ellipsis, and `detail` in muted text at the end, such as a count or what a step changed. It takes every `<button>` attribute and handler you give, so `onClick`, a held press through `onPointerDown`, `onContextMenu` and `title` reach it as they would a button of your own. `onMouseEnter` and `onMouseLeave` are the exception: they go to the whole row, so moving onto its switch, an action, the ✕ or the name field never leaves it, which a preview of the row's layer while it is pointed at needs. Its text is 11px secondary, primary under the pointer, which lifts it to surface-2; **Larger text** raises it to 13px.
- `selected` marks the row picked in the list, such as the mask being edited or a keyword filtered by. `current` marks the row in force, such as the history step or the snapshot shown, with a 2px accent bar at its start as well. Both draw the tint the person picks in **Preferences ▸ Interface ▸ Selected row**, the accent at 20% by default or surface 3, in primary text, and announce the row as current; pass `aria-current="step"` for a history step. Core's own lists use the same tint, so yours change with them. `dimmed` fades the row, for a step that would be redone or a hidden layer.
- `onToggleVisible` puts a visibility switch before the main button, ◉ while `visible` and ○ while not, named "Hide" or "Show" and the label. A hidden row isn't dimmed unless you pass `dimmed` too.
- `actions` are small buttons after the main button, and `onRemove` an ✕ at the end, named and titled by `removeLabel`, by default "Remove" and the label. They show while the row is under the pointer or holds focus, and always without a pointer that hovers. An action's `label` is its accessible name and its text unless `icon` is given; `danger` turns it red under the pointer, and `pressed` makes it a toggle that stays lit in the accent and shown.
- `onRename` lets the row be renamed in place: a double-click or F2 opens a name field holding the label's text, and the app's shortcuts leave F2 to the row while it has focus, so it never renames the photo instead. Enter or leaving the field calls `onRename` with the trimmed name, unless it's empty or unchanged. Escape keeps the old name. Your own `onDoubleClick` or `onKeyDown` runs first, and calling `preventDefault` there keeps the field shut. To open it from a Rename button or menu item of your own, hold it in `renaming` and follow `onRenamingChange`.

Give `List` an `onBackgroundClick` to deselect: it is called for a click on the list's own space, such as the 2px gaps between rows or a group's, and never for one on a row or a group's header.

For a list `ListRow` can't draw, set a selected row's background to `tokens.rowSelected` so it follows the same preference.

```js
const { List, ListRow } = api.ui;
h(List, { ariaLabel: "Masks", onBackgroundClick: () => select(null) },
  masks.map((m) =>
    h(ListRow, {
      key: m.id,
      label: m.name,
      detail: m.components.length,
      selected: m.id === selectedId,
      visible: m.visible,
      dimmed: !m.visible,
      onToggleVisible: () => toggleVisible(m.id),
      onClick: () => select(m.id),
      onMouseEnter: () => preview(m.id),
      onMouseLeave: () => preview(null),
      onRename: (name) => rename(m.id, name),
      actions: [{ label: "Invert mask", icon: "⊘", pressed: m.invert, onClick: () => invert(m.id) }],
      onRemove: () => remove(m.id),
      removeLabel: `Delete ${m.name}`,
    })));
```

### Suggestions

Give `TextInput` a `suggestions` list and it suggests as the person types: the rows show under the field while it has focus, on the surface core's menus wear, as wide as the field, flipping above it near the window's bottom. Focus stays in the field, so typing carries on.

- Each suggestion is `{ value, label?, context? }`. The row shows `label`, or `value` without one, and `context` in muted text at its end, such as a keyword's count or its path. Taking a row calls `onAccept` with its `value`; without `onAccept` the value goes into the field through `onChange`.
- You choose what to suggest: filter the list yourself as `value` changes. An empty list shows nothing. Keep it short; eight rows is what `KeywordInput` shows.
- The first row starts highlighted, so Enter takes it, unless the person turns off **Preferences ▸ Interface ▸ Highlight the top suggestion**; then nothing is highlighted until ↓ or ↑, and Enter reaches your `onKeyDown` with what was typed. ↑ and ↓ move round the list, a click takes a row, Tab takes a row only once the arrows have moved to it and otherwise moves on, and Esc shuts the list until the next keystroke or ↓. While the list is open, the keys it uses don't reach your `onKeyDown`.

```js
const { TextInput } = api.ui;
const term = value.slice(value.lastIndexOf(",") + 1).trim().toLowerCase();
h(TextInput, {
  value, onChange: setValue, "aria-label": "Add keywords",
  suggestions: term ? names.filter((n) => n.name.toLowerCase().startsWith(term))
    .slice(0, 8).map((n) => ({ value: n.name, context: n.path })) : [],
  onAccept: (name) => setValue(value.slice(0, value.lastIndexOf(",") + 1) + name),
});
```

`KeywordInput` is the keyword field built on it, for a photo's keywords or a filter's. `values` show as chips with an ✕ above the field, in the look of **Preferences ▸ Interface ▸ Chip style**; `tone: "accent"` tints them for keywords that are on as a choice, such as a filter's, and `removeLabel` names each ✕, by default "Remove" and the keyword.

- Enter adds what was typed, or the highlighted suggestion. A comma always adds what was typed, so a keyword that's a shorter form of a suggestion can still go in. Text holding commas, as pasted, adds each keyword between them.
- `onAdd` gets each keyword trimmed, and never one already in `values`, whatever its case. Backspace in the empty field calls `onRemove` with the last keyword.
- `suggestions` is every keyword to suggest from, such as the catalogue's with their counts. The field shows up to eight that contain what's typed and aren't in `values`: one matching it exactly first, then those starting with it, then the most used, with the count at the row's end. Nothing shows until something is typed.
- `inputRef` hands you the text field, to focus it from a shortcut.

```js
const { KeywordInput } = api.ui;
h(KeywordInput, {
  values: filter.keywords,
  onAdd: (k) => setFilter({ keywords: [...filter.keywords, k] }),
  onRemove: (k) => setFilter({ keywords: filter.keywords.filter((x) => x !== k) }),
  suggestions: [...counts].map(([value, count]) => ({ value, count })),
  placeholder: "Filter by keyword…",
  tone: "accent",
  removeLabel: (k) => `Remove ${k} from keyword filter`,
});
```

### Colour field

`ColourField` is the one control for choosing a colour. A swatch as wide as the row shows the colour, with an eyedropper beside it. Clicking the swatch opens a picker under it: a hue-by-saturation area (a hue bar when the field has no `saturation`), a lightness bar when it has `lightness`, and a hex field. Escape or another click on the swatch closes it. Keep your Hue and Saturation sliders under it for fine control if you have them.

- `hue` is in degrees (0 to 360), `saturation` and `lightness` in percent. `onChange` gets only the channels the field has, live during a drag; `onCommit` follows once the drag ends, and after a key, a hex or a pick.
- `toRgb(hue, saturation, lightness)` returns the display sRGB colour (0 to 1) your model makes of those values, and `fromRgb(rgb)` reads a typed or picked colour back as `{ hue, saturation, lightness }`. Both default to HSL. A channel the field lacks is passed to `toRgb` as 100 (saturation) or 50 (lightness).
- The eyedropper holds the canvas's pick-drag tool, so it gives way to a canvas tool and lets go on Escape. With the default `pick: true` it takes the colour the view shows where the photo is clicked. Pass `pick: { paramBag }` to sample a capture with that bag merged over the photo's instead, and over each mask's copy of a stage it names, which leaves your own effect out of the sample (set your stage's opacity or amount to its off value there). `pick: false` hides it.

```js
const { ColourField } = api.ui;
h(ColourField, {
  label: "Tint",
  hue: p.hue,
  saturation: p.saturation,
  pick: { paramBag: { "my-ext.tint.amount": 0 } },
  onChange: (c) => scope.setParams({ "my-ext.tint.hue": c.hue, "my-ext.tint.saturation": c.saturation }),
  onCommit: () => scope.commit("Tint"),
});
```

### Track gradients

`api.ui.gradients` builds the CSS gradient for a `Slider`'s `trackBackground` or a `NodeCurveEditor`'s `axisGradient`, drawn as core's own colour bars draw them. Colours are display sRGB, 0 to 1, as `ColourField`'s `toRgb` returns them; pass your `toRgb` and the track shows the colours your model makes, as your `ColourField` does. Needs Safelight 3.2.10.

| Function | Track |
|---|---|
| `hue({ saturation?, lightness?, from?, to?, stops?, toRgb? })` | The hue wheel at one saturation (default 100) and lightness (default 50), from `from` to `to` degrees (default 0 to 360), drawn from 13 colours |
| `saturation(hue, { lightness?, neutral?, stops?, toRgb? })` | One hue (degrees) from saturation 0 to 100, from 11 colours. `neutral` puts a colour of your own, such as a dark grey, at the left end, blending to the full hue |
| `lightness(hue, { saturation?, stops?, toRgb? })` | One hue from black, through the colour, to white, from 11 colours |
| `sample(colour, stops?)` | `colour(t)` for t from 0 at the left to 1 at the right, at `stops` evenly spaced places (default 13): a track no single model draws |
| `stops(colours)` | The colours given, evenly spaced, or each `{ colour, at }` at a place from 0 to 1 |
| `bands(colours)` | Each colour a hard-edged band of equal width |

```js
const { gradients } = api.ui;
h(Slider, { label: "Hue", value: p.hue, min: 0, max: 360, trackBackground: gradients.hue(), ...rest });
h(Slider, { label: "Saturation", value: p.saturation, min: 0, max: 100,
  trackBackground: gradients.saturation(p.hue, { neutral: [0.2, 0.2, 0.2] }), ...rest });
```

## `api.ui` dialogues

Ask or tell the person something in the app's own dialogue card (3.2.0). Never call `window.confirm` or `window.alert`: in Electron a native dialogue can leave the window unaware it has focus again, and every key stops reaching the app until it is refocused or restarted.

```ts
confirmDialog(options: {
  title: string;
  message: string;
  confirmLabel?: string;            // default "OK"
  cancelLabel?: string;             // default "Cancel"
  variant?: "default" | "danger";
}): Promise<boolean>;

alertDialog(options: {
  title: string;
  message: string;
  confirmLabel?: string;            // default "OK"
}): Promise<void>;

choiceDialog<T extends string>(options: {   // 3.2.10
  title: string;
  message: string;
  cancelLabel?: string;             // default "Cancel"
  choices: readonly { value: T; label: string; danger?: boolean }[];
}): Promise<T | null>;
```

- `confirmDialog` resolves `true` on confirm. Cancel, Esc and a click outside the card all resolve `false`.
- `alertDialog` resolves however the card is closed.
- `choiceDialog` asks one question with several answers, such as **Forget faces** / **Forget faces and their keywords** / **Cancel**, where two confirmations in a row would otherwise be needed. `choices` are the buttons after Cancel, in order, and the last is the default. It resolves with the `value` of the one picked, and `null` on Cancel, Esc or a click outside. Needs Safelight 3.2.10. A choice with `danger: true` is painted red, like `confirmDialog`'s danger button, and the card then opens with Cancel focused. Keep it for a choice that destroys data.
- `variant: "danger"` paints the confirm button red and opens with Cancel focused. Keep it for actions that destroy data.
- A blank line in `message` starts a new paragraph; a single line break stays a line break.
- Dialogues queue: a second one waits until the first is answered. While one is open the app's own shortcuts stand down.
- A start of your extension that no longer counts (it timed out, or a newer copy took over) can't open one: the call throws, like a `register` call would.

### `Dialog`

```ts
api.components.Dialog(props: {
  title: ReactNode;                 // or labelledBy: the id of your own visible heading
  onClose(): void;
  onSubmit?(): void;
  footer?: ReactNode;
  width?: number;                   // default 360
  dismissOnBackdrop?: boolean;      // default true
  className?: string;
  children: ReactNode;
}): JSX.Element;
```

Core's dialogue card, for a question that needs more than `confirmDialog`'s text: a name to type, a group to pick, a list to tick. It is the card core's Rename and Copy settings use. Needs Safelight 3.2.9.

- Render it while it should show. It covers the window it is rendered in, from a docked panel, a floating one or a popped-out window alike, and a panel's clipping or transform can't trap it.
- `title` names the dialogue and sets core's heading. The body under it scrolls when it runs taller than the window. To lay the whole card out yourself, leave `title` out and pass `labelledBy`, the id of your own visible heading.
- `footer` holds the buttons, at the right under a divider, as core sets Cancel and its main action. `api.ui.Button` with `variant: "secondary"` and `"primary"` suits them.
- Esc calls `onClose`, unless a control in the card takes it first, such as an open `Select` closing its menu. So does a press outside the card unless `dismissOnBackdrop` is false. Set it false for a dialogue whose work a stray click shouldn't throw away, such as an editor with several fields.
- Enter runs `onSubmit`, unless a button, a multi-line field or an open `Select` has the key. A closed `Select` leaves Enter to the dialogue, as a desktop dialogue's default button does; Space or ↑/↓ opens it.
- Focus moves into the card as it opens and goes back where it was when it closes; Tab stays in the card. The app's shortcuts stand down while it is up, and presses and keys in the card don't reach the panel it was rendered from.
- The card is 360px wide; `width` sets another, never wider than 90% of the window. `className` adds classes to the card.

```tsx
const { Dialog } = api.components;
const { Button, TextInput } = api.ui;

{saving && (
  <Dialog
    title="Save preset"
    onClose={() => setSaving(false)}
    onSubmit={save}
    footer={
      <>
        <Button variant="secondary" onClick={() => setSaving(false)}>Cancel</Button>
        <Button variant="primary" onClick={save} disabled={!name.trim()}>Save</Button>
      </>
    }
  >
    <TextInput value={name} onChange={setName} aria-label="Name" />
  </Dialog>
)}
```

### `openDialog`

```ts
api.ui.openDialog(component: ComponentType<{ close(): void }>): () => void;
```

Opens a `Dialog` from code, for a caller with nowhere of its own to render one, such as a grid menu item handed only photo ids. Needs Safelight 3.2.9.

- `component` renders an `api.components.Dialog`. It is handed `close`, which takes it down: call it from the Dialog's `onClose` and once the work is done.
- It returns the same close, for taking the dialogue down from outside.
- It opens over the window it is called from. A newer dialogue stacks over an older one.
- Core takes your dialogues down when your extension stops. If the component throws, the card shows the error, with Close and Report this.

```tsx
api.registerGridMenuItem({
  id: "assign-profile",
  label: "Assign profile…",
  onClick: (ids) => {
    api.ui.openDialog(({ close }) => <AssignDialog photoIds={ids} onClose={close} />);
  },
});
```

### `Popover`

```ts
api.components.Popover(props: {
  open: boolean;
  onClose(): void;
  ariaLabel: string;
  anchor?: RefObject<HTMLElement | null>;  // default: the element it is rendered in
  placement?: "top-start" | "top-end" | "bottom-start" | "bottom-end";  // default "bottom-start"
  width?: number;                   // default 240
  children: ReactNode;
}): JSX.Element | null;
```

A small card of controls opened from a button, such as a toggle's options in the Develop status bar. It wears the surface core's menus and status-bar pickers wear, so a theme that restyles them reaches it too. Needs Safelight 3.2.9.

- Render it with `open`. It opens against `anchor`, usually the wrapper around its trigger or the trigger itself; leave `anchor` out and it opens against the element it is rendered in.
- `placement` names the side it opens on and the anchor edge it lines up with: `start` the left, `end` the right. It flips to the other side when its own lacks the room, keeps 8px inside the window's edges and follows the anchor as the window resizes or scrolls. It is portalled out of the panel, so a docked panel's clipping can't cut it off, and it opens over floating panels and dialogues. A `Select`'s list and `confirmDialog` open over it; a `Dialog` or context menu opened from inside it would sit beneath it, so close the card before opening one.
- Esc and a press outside the card and its anchor call `onClose`. A press on the anchor doesn't, so the trigger's own click can toggle it. A press in a menu opened from inside the card, such as a `Select`'s list, doesn't either.
- Focus moves into the card as it opens, unless a control inside takes it first, such as a field with `autoFocus`, and goes back to the trigger when Esc closes it. Presses and keys in the card don't reach the panel it was rendered from.
- The card is 240px wide with 8px padding; `width` sets another width, never wider than the window. Lay the controls out inside it with `api.ui.Stack`.

```tsx
const { Popover, Slider } = api.components;
const { StatusButton, Stack } = api.ui;
const anchor = React.useRef<HTMLSpanElement>(null);
const [open, setOpen] = React.useState(false);

<span ref={anchor}>
  <StatusButton expanded={open} aria-label="Focus mask options" onClick={() => setOpen(!open)}>▾</StatusButton>
  <Popover open={open} onClose={() => setOpen(false)} ariaLabel="Focus mask options" anchor={anchor} placement="top-end">
    <Stack gap={8}>
      <Slider label="Sensitivity" value={sensitivity} min={0} max={100} step={1} onChange={setSensitivity} />
    </Stack>
  </Popover>
</span>
```

### `onEscape`

```ts
api.ui.onEscape(handler: () => void): () => void;
```

Takes the Escape key while something of yours is open that Escape should close: an edit mode whose handles sit over the photo, a popover of your own. `Popover` takes it itself. Needs Safelight 3.2.4.

- The newest taker gets the key, so a dialogue or menu opened after yours closes first, and yours closes before an on-image tool (`setCanvasTool`) is let go. One press closes one thing.
- It returns the function that gives the key back. Call it as soon as there is nothing left to close, from a React effect's cleanup: while you hold the key, Escape reaches nothing below you.
- A slider's value field keeps Escape for its own revert.
- An on-image tool held with `setCanvasTool` already gets Escape through its `onEscape`; use this for everything else.

```tsx
React.useEffect(() => (editing ? api.ui.onEscape(() => setEditing(false)) : undefined), [editing]);
```

### `notify`

```ts
api.ui.notify(notice: string | {
  message: string;
  tone?: "info" | "success" | "warning" | "error";
  progress?: number | null;
  action?: { label: string; run(): void } | null;
}): {
  update(next: Partial<typeof notice>): void;
  close(): void;
};
```

Tells the person something without stopping them: a bar in the app's bottom stack, like core's own notices, under your extension's name and with a × to dismiss. Needs Safelight 3.2.8.

- `info` (the default) and `success` go by themselves after a few seconds. `warning` and `error` stay until dismissed.
- A notice with `progress` (0..1) shows a bar and stays while the run is under way. `update` it as the run goes, then update it to `progress: null` with the result.
- `action` puts a button beside the message, in the look of core's own notice buttons, for the one thing the person is likely to do next (open what was made, browse for what's missing). A notice with an action stays until it is used or dismissed, whatever its tone. A click takes the notice down, then calls `run`; an error `run` throws or a promise it rejects goes to the console under your extension's id. `update({ action: null })` takes the button away. Needs Safelight 3.2.9.
- The message is selectable, so an error can be copied into a report.
- Core takes your notices down when your extension stops.
- Use it for the outcome of work the person started and may not be watching (a merge, a batch). Ask a question with `confirmDialog` instead.

```js
const run = api.ui.notify({ message: "Aligning 5 frames…", progress: 0 });
run.update({ progress: 0.5 });
run.update({ message: "Merged 5 frames.", tone: "success", progress: null });
```

```js
api.ui.notify({
  message: "No installed extension can import .cube presets.",
  tone: "warning",
  action: { label: "Browse importers", run: () => api.extensions.openStore("preset") },
});
```

```js
const ok = await api.ui.confirmDialog({
  title: "Clear the cache",
  message: "This deletes every rendered preview. They are made again as you browse.",
  confirmLabel: "Clear",
  variant: "danger",
});
if (ok) clearCache();
```

### `CanvasNotice`

```ts
api.components.CanvasNotice(props: {
  children: ReactNode;
  actions?: readonly { label: string; run(): void; title?: string }[];
  onDismiss?(): void;
  role?: "status" | "alert";  // default "status"
}): JSX.Element | null;
```

A sentence or two about the open photo over the Develop canvas, in the card core's own canvas notices wear, such as its note that a photo uses adjustments from an extension that isn't running. Use it for something true of the photo while it is open; use `notify` for the outcome of work. Needs Safelight 3.2.9.

- Render it from a `develop-canvas-overlay` component while it should show. It is centred at the top of the canvas, over a held canvas tool's overlay, and stands under core's and other extensions' notices rather than over them, wherever in the overlay it is rendered. In a `DevelopCanvas` of your own, it gathers with the notices of that canvas.
- `actions` are buttons after the message, in the look of core's own notice buttons; `title` is a button's tooltip. Running one leaves the notice up: stop rendering it when it no longer applies.
- `onDismiss` puts a × at the end. Stop rendering the notice when it is called, and remember the choice for as long as it should stay away.
- `role: "alert"` is for something that stops the edit being kept; it is announced at once. The default, `status`, is announced politely.
- The message is selectable, and a press on the notice doesn't reach your overlay's own pointer handlers.

```tsx
function RenditionNotice() {
  const [seen, setSeen] = React.useState(false);
  if (seen) return null;
  return (
    <api.components.CanvasNotice onDismiss={() => setSeen(true)}>
      You're editing a JPEG rendering of this photo, not the original file.
    </api.components.CanvasNotice>
  );
}
api.registerSlot({ id: "acme.rendition-notice", slot: "develop-canvas-overlay", component: RenditionNotice });
```

## Theming tokens

Extension bundles get no Tailwind CSS. Style custom UI inline with these CSS variables, or the matching `api.ui.tokens` strings (`tokens.surface2` is `"var(--color-surface-2)"`). They update live when the theme changes. Native range, checkbox and radio inputs, `<select>` and `<progress>` are already themed through `accent-color`.

| CSS variable | `tokens` key | Role |
|---|---|---|
| `--color-surface-0` | `surface0` | App background |
| `--color-surface-1` … `-4` | `surface1` … `surface4` | Raised surfaces, ascending |
| `--color-border` | `border` | Borders |
| `--color-border-subtle` | `borderSubtle` | Hairline dividers |
| `--color-text-primary` | `textPrimary` | Primary text |
| `--color-text-secondary` | `textSecondary` | Labels |
| `--color-text-muted` | `textMuted` | Disabled text |
| `--color-accent` | `accent` | Active control, selection |
| `--color-accent-hover` | `accentHover` | Accent hover |
| `--color-slider-fill` | `sliderFill` | Slider fill, global `accent-color` |
| `--color-on-accent` | | Text and icons on accent and slider-fill backgrounds (white by default) |
| `--color-rating` | `rating` | Star rating |
| `--color-flag-pick` / `-reject` | | Flag colours |
| `--color-label-red` / `-yellow` / `-green` / `-blue` / `-purple` | | Colour labels |
| `--color-danger` | `danger` | Errors and destructive actions; `labelRed` by default (3.2.9) |
| `--color-warning` | `warning` | Warning text and marks; `labelYellow` by default (3.2.9) |
| `--color-scrim` | `scrim` | The dim behind a dialogue: half black by default (3.2.9) |
| `--shadow-menu` | `shadowMenu` | `box-shadow` under menus, popovers and dialogue cards (3.2.9) |
| `--shadow-overlay` | `shadowOverlay` | Lighter `box-shadow` under notices and toolbars over the workspace (3.2.9) |
| `--font-mono` | `fontMono` | Interface font (despite the name) |
| `--font-code` | `fontCode` | Monospace font |
| `--sl-row-selected` | `rowSelected` | A selected list row's background, as **Preferences ▸ Interface ▸ Selected row** picks: the accent at 20% by default, or surface 3 (3.2.9) |
| `--sl-text-2xs` / `-xs` / `-sm` | `text2xs` / `textXs` / `textSm` | Small type: 9, 10 and 11px, and 11, 12 and 13px under **Larger text** (3.2.9) |
| `--sl-heading-case` | `headingCase` | A heading's `text-transform`: `uppercase`, `none` under Larger text, `capitalize` under **Lowercase headings** (3.2.9) |
| `--sl-heading-tracking` | `headingTracking` | A heading's `letter-spacing`: `0.1em`, `normal` under Larger text (3.2.9) |

Size your own small text and headings with the `--sl-` variables, in a stylesheet or inline (`fontSize: tokens.textXs`), and they follow the accessibility preferences with no rules of your own. Themes don't set them. Needs Safelight 3.2.9.

Core's own menus, dialogues, notices and warning marks, and the kit's `danger` Button, use the danger, warning, scrim and shadow variables too, so a theme that sets them changes core and extensions together; one that leaves them out keeps the defaults above. Use `tokens.danger` and `tokens.warning` for error and warning text rather than `labelRed` or a hex value, and `boxShadow: tokens.shadowMenu` for a popover of your own. Needs Safelight 3.2.9.

A variable a [`ThemeContribution`](contributions.md#themecontribution) leaves out keeps the **Safelight Neutral** value. Set at least the first 13 (`surface-0` to `slider-fill`), or the theme's own colours end up mixed with Neutral's surfaces and text.

### Tokens for a canvas

A `<canvas>` can't read `var(--…)`, so `fillStyle = tokens.accent` draws nothing. `api.ui.useResolvedTokens()` gives every `tokens` key as the browser computes it, plus `fontFamily`, the family the interface's text is set in:

- colours as strings a canvas takes: `rgb()` or `rgba()` for an sRGB colour, whether the theme wrote a hex value, another variable, a relative colour or a `color-mix()`;
- `text2xs`, `textXs` and `textSm` in pixels, so `` `${t.textXs} ${t.fontFamily}` `` is a canvas `font` that grows with **Larger text**;
- the shadows with their colours computed, and the fonts, `headingCase` and `headingTracking` as written.

The hook re-renders once a theme, high contrast, custom colours or Larger text has rewritten the variables, not on the theme store's change, which comes before the write. It returns the same object until a value changes, so redraw in an effect that depends on it rather than reading the theme's brightness or subscribing to the theme yourself:

```tsx
const t = api.ui.useResolvedTokens();
useEffect(() => {
  const ctx = canvasRef.current?.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = t.surface2;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = t.borderSubtle;
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);
  ctx.font = `${t.textXs} ${t.fontFamily}`;
  ctx.fillStyle = t.textSecondary;
  ctx.fillText("Shadows", 4, 12);
}, [t, width, height]);
```

`api.ui.resolveTokens(el?)` reads them once, as in force on `el` (the document root by default): use it outside React, or under an element of your own that sets its own variables, and call it again after a theme change. Needs Safelight 3.2.9.

## Styling hooks

Themes recolour, stylesheets reshape. A [`StylesheetContribution`](contributions.md#stylesheetcontribution) can target these stable selectors (Tailwind classes beside them may change any release). Extension sheets beat utility classes without `!important`; inline styles still win.

| Selector | What it is |
|---|---|
| `button`, `[role="button"]` | Every button. Exclude `.sl-switch` and `.sl-select` for push buttons only. |
| `.sl-colour-field` | `ColourField` container; `.sl-colour-swatch`, `.sl-colour-pick`, `.sl-colour-picker`, `.sl-colour-area`, `.sl-colour-bar`, `.sl-colour-marker` and `.sl-colour-hex` are its parts. A hue or lightness bar holds a gradient slider's `.sl-slider-track` and `.sl-slider-thumb.sl-slider-marker`, so slider rules shape it too (3.2.10) |
| `.sl-segmented` | `SegmentedControl` container (options are `button`s) |
| `.sl-status-button`, `.sl-toolbar-button` | A `StatusButton` and a `ToolbarButton`, core's own status-bar toggles included; `aria-pressed="true"` when on (3.2.9) |
| `.sl-select` | `Select` trigger |
| `.sl-checkbox` | A `Checkbox`'s label; the `input[type="checkbox"]` inside matches `:checked` when on and `:indeterminate` while mixed (3.2.9) |
| `.sl-switch`, `.sl-switch-track`, `.sl-switch-knob` | Toggle switch; `aria-checked="true"` when on |
| `.sl-slider-wrap` | Develop `Slider` track area (relative, 16 px) |
| `.sl-slider-label`, `.sl-slider-value` | Its label and numeric field |
| `.sl-slider-track`, `.sl-slider-fill` | Track bar and filled part; a gradient slider's track is the same `.sl-slider-track`, with no fill (3.2.10) |
| `.sl-slider-thumb` | Knob at `left: <pct>%`. **Hidden by default** on a plain track: set `display: block`, size and shape. A rule for it reaches a gradient slider's knob too (3.2.10) |
| `.sl-slider-marker` | Marks the knob on a gradient track (also `.sl-slider-thumb` from 3.2.10), shown by default as a line in `--color-text-primary` edged in `--color-surface-0`, at no specificity so any rule replaces it (3.2.10) |
| `.sl-slider` | Native `<input type="range">` (style its `::-webkit-slider-thumb` / `::-moz-range-thumb`) |
| `input[type="checkbox"]`, `input[type="text"]`, `input[inputmode="decimal"]`, `input[type="number"]`, `textarea` | Native fields |
| `.sl-floating-panel` | A dock panel floated over the workspace (3.2.2) |
| `.sl-thumbnail-badge` | A `ThumbnailBadge` on a grid or Filmstrip thumbnail, core's edited pencil and file type, and extensions' badges (3.2.6) |
| `.sl-callout` | A `Callout`; `data-tone` is its tone (3.2.9) |
| `.sl-chip`, `.sl-chip-accent` | A `Badge` drawn as a chip, and one in the `accent` tone; `html.sl-chip-pill` while **Chip style** is the compact pill. Set `--sl-chip-bg`, `--sl-chip-fg`, `--sl-chip-radius`, `--sl-chip-text`, `--sl-chip-leading` or `--sl-chip-weight` on them to restyle every chip (3.2.9) |

```css
.sl-slider-thumb { display: block; width: 12px; height: 12px; border-radius: 50%;
  background: var(--color-text-primary); }
button:not(.sl-switch):not(.sl-select) { border-radius: 0; }
```

[Custom Input Styling](https://github.com/anthonyreimche/Custom-Input-Styling) is built entirely on these hooks.

## Building custom controls

Use `api.ui` first, and `Slider` for anything numeric (it brings scrubbing, reset and history commits). Otherwise use inline styles coloured from `api.ui.tokens`:

```js
const { tokens } = api.ui;
const style = { color: tokens.textPrimary, background: active ? tokens.accent : "transparent",
  border: "1px solid " + tokens.border, borderRadius: 4, padding: "4px 8px" };
```
