# UI Components & Theming

← [API Reference](README.md)

Two kits keep extension UI matching the app. Render them with `api.react` (`React.createElement(api.components.Slider, props)`), never a bundled React.

- **`api.components`**: the app's own `Panel`, `Slider`, `MarkerStrip`, `Histogram`, `CurveEditor`, `NodeCurveEditor`, `BandCurveEditor`, `ColourWheel`, `ColourPlane`, `Rating`, `Thumbnail` and `PhotoListRow`.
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
  trackBackground?: string; // colour track, e.g. api.ui.gradients.hue(); drawn only with Colour in controls on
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
- `trackBackground` offers a colour for the track, such as a hue ramp. Build it with [`api.ui.gradients`](#track-gradients) rather than writing your own, and always pass it: whether it shows is the person's choice, not yours. From Safelight 3.2.10 it is drawn only while **Preferences ▸ Interface ▸ Colour in controls** is on (`colourInControls`, off by default, so colour in the panels doesn't pull the eye from the photo); off, the slider is drawn exactly as a plain one, and the switch is live. On, the ramp takes the filled bar's place on the same `.sl-slider-track`, row, hit area, focus ring, value field and gestures: full strength up to the value, and past it a `.sl-slider-veil` in the plain track's colour (`--color-surface-3`, mostly opaque) with a crisp edge at the value. There is no knob, as on the plain slider; a knob style shows the same `.sl-slider-thumb` there, also marked `.sl-slider-marker`, which edges it in `--color-surface-0` so it reads on any colour. Older builds always draw the colour, as a thin outlined bar with a white marker of its own.
- **Colour in controls** covers every decorative colour core draws in a control: a `Slider`'s `trackBackground`, a `NodeCurveEditor`'s `axisGradient` strip (which keeps its place, plain, while off) and a `MarkerStrip`'s `gradient` band. Colour pickers always show colour, and colours that are the information, such as histograms and red, green and blue curves, are never touched. Colour you paint yourself, such as a hue field in `paintBackground` or `paintOverlay`, must follow it too: both curve editors hand every painter `plot.decorativeColour`, true while Colour in controls is on and live when it changes. Draw decorative colour (hue fields, tints) only when it is true and plain neutral cells or grid otherwise; data colours such as histograms and channel curves are drawn either way. Needs Safelight 3.2.10.
- Every slider-like control in core is this `Slider`, so all of them measure the same: a 20 px row, a 16 px hit area and a 6 px fully rounded track, in every theme and knob style. Under **Preferences ▸ Accessibility ▸ Larger controls** every one of them grows the same way: a 30 px hit area (1.9rem, as tall as its value field then) and a 10 px track, over any input style's thickness. That covers the colour pickers' bars, `ColourWheel`'s level and the sliders in Preferences and in an extension's settings section. Build yours from it too, never from copies of its classes. Needs Safelight 3.2.10.
- `disabled` dims the slider as a disabled `Button` is dimmed. The track and the value field are disabled, so the pointer, Shift+wheel and the keyboard can't change the value. The track drops its drag-gesture tooltip, so `title` shows over the whole row and can say why the slider is off. Use it rather than `pointer-events: none` and an opacity on a wrapper, which leave the slider in the tab order and hide the tooltip. Needs Safelight 3.2.9.

## `MarkerStrip`

Markers on a graph strip, such as a histogram's black, grey and white points or the near and far edges of a focal range over the photo's depths. It is a graph, not a slider. Needs Safelight 3.2.10.

```typescript
interface MarkerStripProps {
  label: string;               // accessible name; not shown
  values: readonly number[];   // left to right as drawn
  onChange: (values: number[], moved: number | "span") => void; // live
  onCommit?: () => void;       // pointer up, key up
  min?: number;                // default 0
  max?: number;                // default 100
  step?: number;               // default 0: values stay where the pointer puts them
  keyStep?: number;            // arrow-key step; default step, else a hundredth of the strip
  minGap?: number;             // keep the handles in order, this far apart
  handleLabels?: readonly string[];
  formatValue?: (value: number) => string; // a handle's value as read out
  gradient?: string;           // CSS gradient for a band at the strip's foot, e.g. a ramp of the handles' effect
  backdrop?: ReactNode;        // the graph the markers stand on, e.g. a histogram
  span?: readonly [number, number]; // two handles whose span drags both
  spanJumps?: boolean;         // a press outside the span centres it there
  spanLabel?: string;
  title?: string;
  disabled?: boolean;
  // For handles a person places and removes, as Zones' borders:
  pick?: (value: number) => number | null; // which handle a press takes; null for none
  pressMoves?: boolean;        // false: a press takes the handle where it is
  onGrab?: (index: number) => void; // a press took it, before any move
  handleShown?: (index: number) => boolean; // draw only these
  revealOnHover?: boolean;     // and the one a press would take
  onHandleKeyDown?: (index: number, e: KeyboardEvent) => void; // preventDefault keeps a key from stepping it
  ownKeys?: string;            // more keys kept from the app's shortcuts, e.g. "Delete Backspace"
  onContextMenu?: (value: number, e: MouseEvent) => void;
  onWheel?: (e: WheelEvent) => void; // non-passive: preventDefault keeps the panel still
}
```

Notes:

- It looks like the curve editors, not a slider: a `.sl-marker-strip-graph` on `--color-surface-0` with quarter lines in `--curve-grid`, the `backdrop` filling its width, and `gradient` as an 8 px band at its foot, in colour only while **Colour in controls** is on (from 3.2.10; off, the band keeps its height, plain). Each handle is a `.sl-marker-strip-handle`: a 1 px line across the graph in `--curve-ring` with a grip triangle under it in `--curve-point`, both in `--curve-ring-focused` while the pointer would take it, while it is dragged and while it has the keyboard focus. The `span` is tinted lightly in `--color-slider-fill`. No slider class is on it, so **Input Styling** and knob rules leave it alone.
- A press moves the nearest handle to the pointer and the drag follows it. Of handles stacked on one value, a press right of them takes the last, and left of them the first, so they open towards the side pressed. `moved` is the handle's index.
- Without `minGap` each handle moves over the whole strip and `onChange` applies any rule between them, as Levels holds black at or below white and puts grey from gamma. With it the handles stay in order, `minGap` apart.
- With `span`, a press between the two handles drags both and keeps their gap; a press within 6 px of a handle takes that handle. A press on a handle gives it the focus, and a press on the span gives the span the focus, so the keys go on from there. `spanJumps` makes a press outside the span centre the span there, as a focus picker does. `moved` is `"span"` when both moved.
- Each handle takes focus as a `slider`, named from `handleLabels` and read out through `formatValue`. The arrow keys step it by `keyStep` (ten times as far with Shift, Page Up and Page Down), and Home and End send it to its bounds; the span takes focus too, and its keys move both. The app's shortcuts leave those keys to it while it has focus. One commit comes when the key is let go.
- Draw the `backdrop` to fill the strip's width with a transparent background, so the grid shows through; its height is your content's. With neither `backdrop` nor `gradient` the graph is 16 px tall.
- For handles a person places and removes, as Zones' borders: `pick` says which handle a press at a value takes, or none; `pressMoves: false` takes it where it is, so a click alone moves nothing; `onGrab` comes as it is taken, before any move, as to place a marker. `handleShown` draws only the handles you name (a hidden one can still be taken), and `revealOnHover` draws the one a press would take while the pointer is there. `onHandleKeyDown` sees a focused handle's keys first, `ownKeys` keeps more of them from the app's shortcuts, and `onContextMenu` and `onWheel` hand over a right-click (with the value under the pointer) and the wheel.
- A gesture belongs to the photo open in Develop when it began, as a `Slider`'s does: if Develop moves to another photo mid-drag the rest of it changes and commits nothing.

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
  histogram?: HistogramData | null; // faint backdrop (Safelight 3.2.12)
}
```

Pass Develop's `histogram` to draw the photo's histogram behind the grid: the luma under the RGB curve, each colour channel's own under R, G and B, with a halo round the curve so it stays readable over it.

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
  axisGradient?: string;        // CSS background of a strip under the plot; 3.2.10: drawn only with Colour in controls on
  paintBackground?(ctx: CanvasRenderingContext2D, plot: NodeCurvePlot): void;
  paintOverlay?(ctx: CanvasRenderingContext2D, plot: NodeCurvePlot): void;
  createNode?(x: number, y: number): N; // required when N has fields of its own
  // Needs Safelight 3.2.10:
  axis?: { toPlot(v: number): number; fromPlot(p: number): number }; // both axes' scale; linear by default
  selected?: number;            // a selection you share: -1 for none
  onSelect?(index: number): void;
  selectOnHover?: boolean;      // the point under the pointer is the selection
  dragPastRemoves?: boolean;    // a point dragged past a neighbour is taken out
  endsToCorners?: boolean;      // right-click or Delete puts an end back at (0, 0) or (1, 1)
  addGap?: number;              // least x from a neighbour for a Ctrl+click (minGap)
  keyStep?: number;             // an arrow press, Shift ×10, Ctrl ×0.1
  wheelStep?: number;           // Shift+wheel moves a point up or down this much a notch
  readout?(node: N): string;    // the selected point as text, in the plot's lower right
  markers?: readonly { x: number; color?: string; onCurve?: boolean }[]; // lines across the plot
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

The options added in Safelight 3.2.10 suit a graph like a base curve's:

- `axis` draws both axes through a scale of your own, such as a log scale your panel's "Graph scale" slider sets. The grid's quarters, the curve, the points, the pointer and `plot.x`/`plot.y` all go through it, and a dragged point stays under the pointer. `fromPlot` must undo `toPlot` over 0..1.
- `selected` and `onSelect` share the selection with controls of your own, such as sliders for the selected point's x and y: the graph shows what you pass and asks for each change. With `selectOnHover` the point under the pointer is the selection, and none is once the pointer moves off the points or leaves, unless the graph has the keyboard focus. A keyboard arrival with none selected selects the last one selected, or the middle one; with none selected the arrows are left to the app.
- `dragPastRemoves` takes out a middle point dragged past a neighbour, one `"remove"` on release; an end point stops short instead. `endsToCorners` makes a right-click or Delete on an end point put it back in its corner, as a `"flatten"`.
- `keyStep` sets an arrow press's step (Shift ×10, Ctrl ×0.1) in place of 0.01 and 0.05. `wheelStep` lets Shift+wheel move the point under the pointer, or the focused graph's selected point, up or down by that much a notch, one `"move"` once the notches have stopped for 400 ms; a plain wheel still scrolls the panel.
- `readout` shows the selected point as text in the plot's lower right corner, and `markers` draws lines across the plot at input values, in the curve's colour unless you give one, with a ring where a line meets the curve for `onCurve`.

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

## `BandCurveEditor`

Curves over fixed bands, shaped by a pull rather than point by point: a noise profile per wavelet scale, a boost per detail level, a gain per exposure octave. It wears the `NodeCurveEditor`'s look (grid, line, curve, the same point marks and rings, the panel's surface behind) and sizes itself to the panel's width (Safelight 3.2.10). Use it instead of drawing such a graph on a canvas of your own.

```typescript
api.components.BandCurveEditor(props: {
  label: string;                         // the graph's accessible name
  positions: readonly number[];          // each band's x in 0..1, ascending, shared by the curves
  curves: readonly BandCurve[];          // drawn together; the active one in full, the rest faintly
  active?: number;                       // the curve the gestures edit (0)
  onActiveChange?(curve: number): void;  // hovering nearest and T pick among `pickable` curves
  range?: readonly [number, number];     // values at the plot's bottom and top ([0, 1])
  pull?: BandPull;                       // { kind: "toward" } by default
  radius?: number;                       // a drag's reach in plot widths, drawn as a ring (1 / bands)
  radiusBounds?: readonly [number, number]; // the wheel keeps it inside these ([0.01, 1])
  onRadiusChange?(radius: number): void; // turns the wheel on: a tenth a notch, up widens
  onChange(values: number[], curve: number): void;                // live through a gesture
  onCommit(edit: "pull" | "nudge" | "position" | "type", curve: number): void; // once it ends
  onReset?(curve: number): void;         // double-click
  onPositionsChange?(positions: number[]): void; // a strip under the plot moves the inner bands
  positionGap?: number;                  // least distance between positions (0.001)
  bandLabels?: readonly string[];        // "−3 EV": the readout and screen readers
  formatValue?(value: number): string;   // "+0.40 EV": the readout and screen readers
  readout?: boolean;                     // a row with the band's name and a typable value
  labels?: { top?: string; bottom?: string; left?: string; right?: string };
  ticks?: {                              // numbers outside the plot, which shrinks to make room
    x?: readonly { at: number; label: string }[]; // along the top, at positions 0..1
    y?: readonly { at: number; label: string }[]; // down the right, at values of the range
  };
  highlight?: number;                    // a band in the hot ring: the one the photo's pointer would change
  aspect?: number;                       // plot height / width (0.6)
  paintBackground?(ctx: CanvasRenderingContext2D, plot: BandCurvePlot): void;
  paintOverlay?(ctx: CanvasRenderingContext2D, plot: BandCurvePlot): void;
  title?: string;                        // tooltip; the gestures by default
  disabled?: boolean;
}): JSX.Element

interface BandCurve {
  values: readonly number[];             // one per band, in `range`
  label: string;                         // "Red", "Luma threshold"
  color?: string;                        // the theme's curve colour by default
  evaluate?(x: number, values: readonly number[]): number; // your stage's curve; straight lines by default
  baseline?: number;                     // the no-change value, drawn while the curve is active
  pickable?: boolean;
  fill?: boolean | number | { curve: number }; // shade to the baseline, a value or another curve
  evaluateAtRest?(x: number): number;    // the curve as it applies at rest, such as with a strength folded in
}

type BandPull =
  | { kind: "toward"; weight?: (distance: number, radius: number) => number }
  | { kind: "step"; step(values: readonly number[], centre: number, delta: number): number[] | null };
```

| Gesture | Does |
|---|---|
| Drag on the plot ("toward") | Pulls every band toward the pointer's height from where the drag began: v′ = (1 − w)·v + w·target, w = `weight(press x − band x, radius)`, e^(−d²/r²) by default. The centre stays at the press and the grab's distance from the curve is kept, so the curve doesn't jump. `"pull"` on release |
| Drag on the plot ("step") | Each move calls `step` with the values last handed out, the previous pointer's x (0..1) and its rise in range units; null skips that move. `"pull"` on release if a step landed |
| Wheel | With `onRadiusChange`, scales `radius` a tenth a notch inside `radiusBounds` |
| Hover | With `onActiveChange`, makes the `pickable` curve whose value at the nearest band is nearest the pointer active |
| Drag in the strip | With `onPositionsChange`, moves the inner band nearest the press, held `positionGap` short of its neighbours; `"position"` on release |
| Double-click | Calls `onReset` with the active curve |

While the pointer is over the plot a ring rides the active curve, as wide as the reach, and a "toward" pull shades how far a drag from there can move the curve. A curve with `fill` is shaded faintly in its colour down (or up) to its `baseline` (`true`), a value of the range (a number) or another curve (`{ curve: index }`), as a wavelet equalizer shades the band between a boost curve and its threshold. A curve with `evaluateAtRest` is drawn by it while no pointer, gesture or focus is on the editor, so a strength setting can show the curve as it applies; its band marks hide then. `ticks` set short numbers in the labels' type outside the plot: `x` along the top, centred on their positions, `y` down the right at their values, kept within the plot's height. `highlight` rings a band in the hot ring, such as the band under an on-image cursor. The `labels` sit inside the plot's edges on a ring of the surface colour, left and right turned. `readout` adds a row under the plot in the `Slider`'s label and value styles (`.sl-slider-label`, `.sl-slider-value`), naming the band under the pointer (or the selected one); typing a value there sets that band, inside `range`, and commits `"type"`.

With **Keyboard canvas editing** on, the graph is a slider tab stop that reads out the selected band: Up and Down nudge it by a hundredth of the range (Shift: a twentieth) and its neighbours by their weight (a `step` model gets the nudge as a step at the band), Left and Right select the previous or next band (with `onPositionsChange`, they move it along by 0.01 instead), Page Up and Page Down, Home and End select, and T switches to the next `pickable` curve. A run of presses commits once on key-up.

`paintBackground` draws under the grid and is clipped to the plot; the curves then take a halo in the surface colour. Both painters get the plot's box in CSS px with `x(position)` and `y(value)`, `y` in your range's units. They run on every draw, so keep them cheap.

```typescript
const { BandCurveEditor } = api.components;
const [radius, setRadius] = React.useState(0.1);

<BandCurveEditor
  label="Noise curve"
  positions={[0, 0.25, 0.5, 0.75, 1]}
  curves={[{ values: profile, label: "All channels", baseline: 0.5, evaluate: (x, ys) => myCurve(ys, x) }]}
  radius={radius}
  radiusBounds={[0.04, 1]}
  onRadiusChange={setRadius}
  labels={{ left: "coarse", right: "fine", top: "smooth", bottom: "noisy" }}
  onChange={(values) => scope.setParams(profilePatch(values))}
  onCommit={() => scope.commit("Noise curve")}
  onReset={() => { scope.setParams(profilePatch(NEUTRAL)); scope.commit("Reset noise curve"); }}
/>
```

## `ColourWheel`

A hue and saturation wheel for a panel of your own, such as a colour grade's shadow, midtone and highlight wheels: a disc with a puck, the hue and saturation fields under it, and an optional level slider (Safelight 3.2.10).

```typescript
api.components.ColourWheel(props: {
  label: string;               // over the wheel; names its disc, fields and slider
  hue: number;                 // degrees, 0 to 360: 0 points right, 90 down
  saturation: number;          // percent, 0 at the centre to 100 at the rim
  onChange(value: { hue: number; saturation: number }): void; // live through a drag
  onCommit?(): void;           // one undo step per gesture
  defaultValue?: { hue: number; saturation: number }; // a double-click's; the centre
  lightness?: number;          // percent the disc is drawn at (50)
  toRgb?(hue: number, saturation: number, lightness: number): Rgb; // HSL by default
  level?: {                    // core's compact Slider under the wheel
    label: string;             // "brightness" names it "<label> brightness"
    value: number; min?: number; max?: number; step?: number; defaultValue?: number;
    onChange(value: number): void;
    onCommit?(): void;
  };
  maxSize?: number;            // widest the disc draws, in CSS px; fills its column by default
  hideValue?: boolean;         // leave out the hue and saturation fields
  title?: string;              // tooltip on the label
}): JSX.Element
```

| Gesture | Does |
|---|---|
| Click or drag | Sets the colour under the pointer: the angle is the hue, the distance from the centre the saturation, which stops at 100 past the rim |
| Shift+drag | Moves the puck a quarter as far as the pointer, from where it was |
| Double-click | Puts the puck back at `defaultValue`, as one step |
| Left / Right, Up / Down | Steps the hue, and the saturation, by 1 (Shift: 10); one commit on key-up |
| Typing in a field | Hue wraps round the wheel, saturation stays in 0 to 100; Enter or leaving the field commits, Escape puts the value back |

A click sets the colour at once but waits a double-click's time (500 ms) before its `onCommit`, so the reset a double-click makes is one undo step in its place and Redo survives a double-click on a wheel that was already neutral. A key press, the pointer leaving the wheel, another wheel's press or the wheel going away ends the wait at once. Commit under a label of your own, such as ``scope.commit(`Colour Grading – ${label}`)``.

The disc is drawn as `ColourField` and `api.ui.gradients` draw colours: the hues round the rim at full saturation through your `toRgb`, blending to its grey at the centre. The puck is a gradient slider's `.sl-slider-marker`, round, so the theme and any knob style reach it. The wheel takes the cursor theme's crosshair.

```typescript
const { ColourWheel } = api.components;
h(ColourWheel, {
  label: "Shadows",
  hue: grade.hue,
  saturation: grade.sat,
  lightness: 35,
  maxSize: 112,
  level: { label: "brightness", value: grade.luma, min: -100, max: 100, onChange: setLuma, onCommit: commit },
  onChange: ({ hue, saturation }) => setGrade({ hue, sat: saturation }),
  onCommit: commit,
});
```

## `ColourPlane`

A square board of colour cells with points on it, for a colour set on two axes rather than a wheel: a split-tone's shadow and highlight tints on an a/b board, say (Safelight 3.2.10). Its points wear the colour wheel's puck.

```typescript
api.components.ColourPlane(props: {
  label: string;               // the board's accessible name
  points: readonly { label: string; x: number; y: number; tone?: "light" | "dark" }[];
  extent: number;              // both axes run from -extent to +extent, y up
  colour(u: number, v: number): Rgb; // a cell's colour; u left to right, v bottom to top, 0 to 1, ends included
  cells?: number;              // cells along each side (8)
  joined?: boolean;            // a line joins the points in order
  pickRadius?: number;         // plane units (extent / 8)
  keyStep?: number;            // one arrow key (extent / 80); Shift 10 times, Ctrl a tenth
  onChange(index: number, point: { x: number; y: number }): void; // clamped to the plane
  onCommit?(): void;           // a drag's release, or a run of keys on key-up
  onReset?(index: number | null): void; // double-click: the picked point, or null
  title?: string;
}): JSX.Element
```

The pointer picks the point under it (within `pickRadius`; on a tie the later one, drawn on top), and a press that travels 3 px moves the picked point to the pointer, or a quarter as far with Shift. A press with no point picked moves nothing. Keyboard focus picks the top point; Page Up and Page Down pick the next and previous, and while one is picked the board keeps the arrows, Ctrl+arrows included, from the app's shortcuts. `tone` keeps a point's face light or dark in every theme, for a point whose brightness means something. Snap the points to a step of your own in `onChange` if you keep one.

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

The button shows a panel switched off with its settings kept crossed out, or dimmed beside a bright switch that's on, as **Preferences ▸ Interface ▸ Panel switches** says. A switch that's off with `atDefaults` (3.2.12), which `usePanelSwitch` sets while nothing of the panel's is set, shows dimmed as an untouched panel's. A power switch of your own for a panel, such as one on every panel's header, should be this button too, so every switch looks the same: hand it `{ enabled, onEnabledChange }`, and for a panel with nothing to switch `{ enabled: false, atDefaults: true, switchDisabled: "<why>", onEnabledChange }`.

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
- A vertical grid whose `items` is the very list `useVisiblePhotos` returned draws a heading over each of the Library's [groups](contributions.md#librarygroupingcontribution) (3.3.1), as the Library does. Pass a copy of the list, `[...photos]`, for a grid without them.
- Pass `role="listbox"` and an `aria-label` when the cells are photos: a `Thumbnail` or `PhotoListRow` is an option, and a screen reader reads its name and whether it is selected only inside a listbox. The grid is then a multi-select listbox, and focus follows the active photo from one of its cells to the next. The arrow and paging keys stay the app's from the grid itself and its group headings as well as from a cell (3.3.1; before, a listbox kept them there and the photo didn't change).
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
| `SegmentedControl` | `value`, `onChange`, `options` (`{ value, label, title? }[]`), `size?`, `disabled?`, `ariaLabel?` | Mutually exclusive buttons, as a radio group: one tab stop on the chosen option, and the arrow keys, Home and End move through the options and choose as they go, so a focused option never passes them on to step the photo (3.2.10). `ariaLabel` names the group, such as "Mode" (3.2.10). `disabled` dims the group and disables every option, keeping their tooltips (3.2.9). Too wide for its panel, the options wrap onto another row; only one option wider than the whole panel cuts its label short. A text label is each option's tooltip unless it has a `title` (3.2.9). |
| `PickerButton` | `title` (what this tool's pick does), `active`, `onClick`, `size?` (`sm` default or `md`), `busy?`, `disabled?` | The eyedropper button for a tool that marks or reads a colour from the photo: core's icon and the label "Picker", so every tool names it alike. It is a Button, lit and announced as pressed while `active`; the tooltip is yours. `busy` steps dots after the label while the pick waits for something, such as its first sample. Needs Safelight 3.2.10. |
| `Tabs` | `value`, `onChange`, `tabs` (`{ value, label, title? }[]`), `ariaLabel?`, `right?` | A tab strip over a view that switches what is under it: a `tablist` along a bottom border, the chosen tab underlined in `--color-slider-fill`. One tab stop; the arrow keys, Home and End move along the tabs and choose as they go, and the app's shortcuts leave those keys to it. A `label` may hold a `Badge`, such as a count. `right` sits at the strip's end, outside the tabs, for a control of your own. Draw the chosen tab's content yourself. Use `SegmentedControl` for a setting, `Tabs` for views. Needs Safelight 3.2.10. |
| `ColourSwatches` | `items` (`{ id, label, colour }[]`), `value` (the chosen `id`), `onChange(id)`, `size?` (`sm` default), `disabled?`, `ariaLabel?` | A row of colour swatches for picking the colour a mixer edits. Each is a `ColourMark`: a ring in its colour, filled for the chosen one (3.2.11). The chosen one also takes the active Button's look and is checked; the row is a radio group like `SegmentedControl`'s, and each swatch a radio named and titled by its `label`, `colour` is any CSS colour, and the row names itself to a screen reader with `ariaLabel`. Needs Safelight 3.2.10. |
| `ColourMark` | `colour` (any CSS colour, a `var()` token included), `filled?`, `size?` (10 default, in px), `title?` | A coloured marker, such as a colour label, a mixer's colour or a status: a thin ring in its colour, filled only for the one that is chosen or on, so colour stays a thin line beside the photo. Use it for every coloured dot rather than a filled circle of your own. It is hidden from a screen reader, so name what it marks in the control or text beside it. Needs Safelight 3.2.11. |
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
| `ColourSwatchPicker` | `label`, `value` (hex), `onChange(hex)`, `onCommit?`, `alpha?`, `title?`, `disabled?` | A hex colour as a small swatch for a row of settings: see [Colour swatch picker](#colour-swatch-picker). Needs Safelight 3.2.10. |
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
- `subtitle` puts a second line under the label, inside the main button, in 10px muted text that wraps rather than being cut: who wrote a value, or why a stage failed (colour it with a span of your own). `indent` insets the row a level at a time by a leading slot and its gap, for rows that belong to the row above them, such as an extension's stages under it: a nested row's label, or its own leading, starts where its parent's label does. Every row's `leading` sits in a slot at least 12px wide, centred, so labels line up whatever the swatch or icon (a wider leading keeps its width). Rows without either stay on one line as before. Needs Safelight 3.2.10.
- `selected` marks the row picked in the list, such as the mask being edited or a keyword filtered by. `current` marks the row in force, such as the history step or the snapshot shown, with a 2px accent bar at its start as well. Both draw the tint the person picks in **Preferences ▸ Interface ▸ Selected row**, the accent at 20% by default or surface 3, in primary text, and announce the row as current; pass `aria-current="step"` for a history step. Core's own lists use the same tint, so yours change with them. `dimmed` fades the row, for a step that would be redone or a hidden layer.
- `onToggleVisible` puts a visibility switch before the main button, ◉ while `visible` and ○ while not, named "Hide" or "Show" and the label. A hidden row isn't dimmed unless you pass `dimmed` too.
- `actions` are small buttons after the main button, and `onRemove` an ✕ at the end, named and titled by `removeLabel`, by default "Remove" and the label. They show while the row is under the pointer or holds focus, and always without a pointer that hovers. An action's `label` is its accessible name and its text unless `icon` is given; `danger` turns it red under the pointer, and `pressed` makes it a toggle that stays lit in the accent and shown.
- `onRename` lets the row be renamed in place: a double-click or F2 opens a name field holding the label's text, and the app's shortcuts leave F2 to the row while it has focus, so it never renames the photo instead. Enter or leaving the field calls `onRename` with the trimmed name, unless it's empty or unchanged. Escape keeps the old name. Your own `onDoubleClick` or `onKeyDown` runs first, and calling `preventDefault` there keeps the field shut. To open it from a Rename button or menu item of your own, hold it in `renaming` and follow `onRenamingChange`.

To the keyboard a `List` is a grid with one tab stop, on the control last focused in it or else the current or selected row. ↑ and ↓ move to the next or previous row's main button, a group's header included, Home and End to the first and last row, and ← and → along the row's switch, main button, actions and ✕, none of them wrapping. A focused row keeps these keys from the app's shortcuts, so they never step the photo; leave them to the `List` rather than handling them on your rows. A rename field types its own keys. Needs Safelight 3.2.10.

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

`ColourField` is the one control for choosing a colour. A swatch as wide as the row shows the colour, with an eyedropper beside it. Clicking the swatch opens a picker under it: a hue-by-saturation area (a hue bar when the field has no `saturation`), a lightness bar when it has `lightness`, and a hex field. The area and hue bar are drawn in full colour whatever the colour chosen, so a grey or white still shows every hue to aim at. The bars are core `Slider`s with no label or value field, so they measure, move and take knob styles as every slider does; they keep their colour with **Colour in controls** off, since the colour is the value being chosen (3.2.10). Escape or another click on the swatch closes it. Keep your Hue and Saturation sliders under it for fine control if you have them.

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

### Colour swatch picker

`ColourSwatchPicker` is the compact sibling of `ColourField`, for a colour stored as hex in a row of other controls, such as an interface colour. A small swatch shows the colour at its own opacity over a checkerboard; clicking it opens the same picker parts in a popover against it: the hue-by-saturation area, the lightness bar, an opacity bar with `alpha`, and a hex field. Escape, a press outside or another click on the swatch closes it. The area takes the arrows as `ColourField`'s does (by 1, Shift by 10); the bars are core `Slider`s, as `ColourField`'s are.

- `value` is `#rrggbb`, or `#rrggbbaa` with alpha; `#rgb` and `#rgba` are read too. `onChange` gets lower-case `#rrggbb`, or `#rrggbbaa` for a colour that isn't opaque when `alpha` is on, live through a drag and once for a key or a typed hex; `onCommit` follows a drag's end, a key and a typed hex.
- Nothing is sent until the person moves the colour, so a value shown and left comes back as it was. A grey keeps the hue it had while its lightness moves.
- Without `alpha` there is no opacity bar and the hex field refuses 8 digits.

```js
const { ColourSwatchPicker } = api.ui;
h(ColourSwatchPicker, {
  label: "Accent colour",
  value: saved ?? "#4a90d9",
  alpha: true,
  onChange: (hex) => api.settings.set("accent", hex),
});
```

### Track gradients

`api.ui.gradients` builds the CSS gradient for a `Slider`'s `trackBackground` or a `NodeCurveEditor`'s `axisGradient`, drawn as core's own colour bars draw them. A slider or curve shows it only while **Colour in controls** is on (see [`Slider`](#slider)). Colours are display sRGB, 0 to 1, as `ColourField`'s `toRgb` returns them; pass your `toRgb` and the track shows the colours your model makes, as your `ColourField` does. Needs Safelight 3.2.10.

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

`api.ui.labelNames` gives the colour labels' names as core shows them (`red` is "Red" … `purple` is "Purple"), to pair with the `label*` tokens in a menu or filter of your own rather than a map of your own. Needs Safelight 3.2.10.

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
| `.sl-colour-field` | `ColourField` container; `.sl-colour-swatch`, `.sl-colour-pick`, `.sl-colour-picker`, `.sl-colour-area`, `.sl-colour-marker` (the area's ring) and `.sl-colour-hex` are its parts. A hue or lightness bar is a core `Slider` (`.sl-slider-wrap`, `.sl-slider-track`, `.sl-slider-veil`, `.sl-slider-thumb.sl-slider-marker`), so slider rules shape it too (3.2.10) |
| `.sl-colour-swatch-picker` | `ColourSwatchPicker`'s swatch, with `.sl-colour-swatch-fill` the colour over its checkerboard; its popover holds `.sl-colour-picker` and the same `.sl-colour-area`, `.sl-colour-marker` and `.sl-colour-hex` parts and the same `Slider` bars as `ColourField`'s (3.2.10) |
| `.sl-segmented` | `SegmentedControl` container (options are `button`s with `role="radio"`) |
| `.sl-status-button`, `.sl-toolbar-button` | A `StatusButton` and a `ToolbarButton`, core's own status-bar toggles included; `aria-pressed="true"` when on (3.2.9) |
| `.sl-tabs`, `.sl-tab` | `Tabs` strip and each tab (`role="tab"`, `aria-selected="true"` when chosen) (3.2.10) |
| `.sl-colour-wheel` | `ColourWheel` container; `.sl-colour-wheel-label`, `.sl-colour-wheel-disc`, `.sl-colour-wheel-face` (the coloured disc) and `.sl-colour-wheel-values` are its parts. Its puck is `.sl-slider-marker.sl-colour-wheel-puck`, so a knob rule shapes it too; `ColourPlane`'s points are the same puck, with `data-tone` and `data-picked` (3.2.10) |
| `.sl-colour-plane`, `.sl-colour-plane-cell`, `.sl-colour-plane-line` | `ColourPlane`'s board, its cells and the line joining its points (3.2.10) |
| `.sl-marker-strip`, `.sl-marker-strip-graph`, `.sl-marker-strip-band`, `.sl-marker-strip-handle` | `MarkerStrip`, its graph, its gradient band and each handle (`data-hot` while lit); no slider class reaches it (3.2.10) |
| `.sl-select` | `Select` trigger |
| `.sl-checkbox` | A `Checkbox`'s label; the `input[type="checkbox"]` inside matches `:checked` when on and `:indeterminate` while mixed (3.2.9) |
| `.sl-switch`, `.sl-switch-track`, `.sl-switch-knob` | Toggle switch; `aria-checked="true"` when on |
| `.sl-slider-wrap` | Develop `Slider` track area (relative, 16 px) |
| `.sl-slider-label`, `.sl-slider-value` | Its label and numeric field |
| `.sl-slider-track`, `.sl-slider-fill` | Track bar and filled part; a colour track is the same `.sl-slider-track`, with no fill (3.2.10) |
| `.sl-slider-veil` | On a colour track, covers the ramp from the value on, in `--color-surface-3` at 0.75 opacity, so the ramp up to the value reads as the filled bar (3.2.10) |
| `.sl-slider-thumb` | Knob at `left: <pct>%`. **Hidden by default**: set `display: block`, size and shape. A rule for it reaches a colour track's knob and every slider-like control's, all drawn by the `Slider` (3.2.10) |
| `.sl-slider-marker` | Marks the knob on a colour track (also `.sl-slider-thumb`, so hidden by default). It is the plain knob, sized and shaped only by your rules, filled `--color-text-primary` and edged in `--color-surface-0` at no specificity so any rule replaces them (3.2.10) |
| `input[type="checkbox"]`, `input[type="text"]`, `input[inputmode="decimal"]`, `input[type="number"]`, `textarea` | Native fields |
| `.sl-dock-panel` | Every dock panel, in a side column, a bottom strip or floating; `data-active` on the one last pressed or focused. No panel has it until one is used, and it goes when that panel closes or the module changes. To offset one, use margins that cancel out: a pinned panel sticks by its inline `top`, and a `transform` or `translate` traps `position: fixed` content inside it (3.3.0) |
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
