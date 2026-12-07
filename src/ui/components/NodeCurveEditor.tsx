// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type JSX } from "react";
import type { KeyboardEvent, MouseEvent, PointerEvent } from "react";
import type { CurvePoint } from "@/catalog/types";
import { useThemeStore } from "@/extensions/themes";
import { makeCurveEvaluator } from "@/rendering/curve";
import { useKeyboardCanvasEditing } from "@/state/accessibility";
import { useDevelopStore } from "@/state/develop-store";
import { useSettings } from "@/state/settings-store";
import { createWheelSteps } from "@/ui/wheel-steps";
import { readPalette, type Palette } from "./CurveEditor";
import {
  cornerNode,
  crowded,
  flattenNode,
  insertNode,
  moveNode,
  nearestNode,
  removeNode,
  type NodeCurveRules,
} from "./node-curve-edit";

const INSET = 8;
const AXIS_HEIGHT = 8;
// Arrow-key nudge amounts (fraction of the 0..1 range); Shift = coarse.
const STEP = 0.01;
const COARSE = 0.05;
// With a keyStep of the caller's: Shift and Ctrl multiply it.
const SHIFT_TIMES = 10;
const CTRL_TIMES = 0.1;
// Shift+wheel notches commit once they have been still this long, as a
// Slider's do.
const WHEEL_COMMIT_MS = 400;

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

interface NodeCurveEditorCommonProps<N extends CurvePoint> {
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
export type NodeCurveEditorProps<N extends CurvePoint = CurvePoint> = NodeCurveEditorCommonProps<N> &
  (CurvePoint extends N
    ? { createNode?: (x: number, y: number) => N }
    : { createNode: (x: number, y: number) => N });

interface Drag {
  /** The node being dragged, or -1 until a drag from empty space adds one. */
  node: number;
  /** Node minus pointer at the grab, in plot fractions, so the node doesn't
   *  jump to the pointer. */
  dx: number;
  dy: number;
  moved: boolean;
  added: boolean;
  /** The node was dragged past a neighbour and taken out: the drag is over. */
  removed: boolean;
}

const LINEAR: NodeCurveAxis = { toPlot: (v) => v, fromPlot: (p) => p };

// Only reached for a plain node: the props make createNode required for a node
// with fields of its own.
function plainNode<N extends CurvePoint>(x: number, y: number): N {
  return { x, y } as N;
}

function readSurface(): string {
  return getComputedStyle(document.documentElement).getPropertyValue("--color-surface-0").trim();
}

const openPhoto = () => useDevelopStore.getState().photoId;

/** A controlled editor for a curve through nodes, such as a hue curve or a
 *  noise profile, in the Tone Curve editor's look. Its gestures: drag a point
 *  to move it, drag elsewhere to add one, Ctrl+click to add one on the curve,
 *  right-click to remove one, Ctrl+right-click to put it back on the line,
 *  double-click to reset. With Keyboard canvas editing on (the Accessibility
 *  extension's setting) it is a tab stop: the arrows nudge the selected point
 *  (Shift for larger steps), Page Up and Page Down select, Enter adds and
 *  Delete removes. Needs Safelight 3.2.9. */
export function NodeCurveEditor<N extends CurvePoint = CurvePoint>(props: NodeCurveEditorProps<N>): JSX.Element {
  const {
    nodes,
    label,
    baseline,
    periodic = false,
    minGap = 0.001,
    minNodes = 2,
    maxNodes = 20,
    hoverRadius = 10,
    aspect = 0.6,
    axisGradient,
    axis = LINEAR,
  } = props;
  const rules: NodeCurveRules = { minGap, periodic, minNodes, maxNodes };
  const shared = props.selected !== undefined;
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(220);
  const [hover, setHoverState] = useState(-1);
  const [ownSelected, setOwnSelected] = useState(0);
  const [focused, setFocused] = useState(false);
  const [announce, setAnnounce] = useState("");
  // Key and pointer events can arrive before React renders the last state.
  const hoverRef = useRef(-1);
  const selectedRef = useRef(props.selected ?? 0);
  // The node a keyboard arrival selects when a shared selection has none.
  const lastSelectedRef = useRef(-1);
  const dragRef = useRef<Drag | null>(null);
  // A run of arrow nudges commits once on key-up, not per repeat.
  const dirtyRef = useRef(false);
  // A Ctrl+click on a Mac is also a right-click; the add it made stands alone.
  const pressAddedRef = useRef(false);
  // Focus that a press brings selects what the press selects, not a node of its own.
  const pressingRef = useRef(false);
  const overRef = useRef(false);
  const [wheelSteps] = useState(createWheelSteps);
  const wheelTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wheelPhotoRef = useRef<string | null>(null);
  // Pointer moves outrun renders: each edit starts from the nodes last handed out.
  const latestRef = useRef<readonly N[]>(nodes);
  useEffect(() => {
    latestRef.current = nodes;
  }, [nodes]);
  useLayoutEffect(() => {
    if (props.selected === undefined) return;
    selectedRef.current = props.selected;
    if (props.selected >= 0) lastSelectedRef.current = props.selected;
  }, [props.selected]);
  const helpId = useId();
  const kbd = useKeyboardCanvasEditing();
  const showHighlights = useSettings((s) => s.editingHighlights);
  const themeId = useThemeStore((s) => s.activeId);
  const highContrast = useSettings((s) => s.highContrast);
  const colourInControls = useSettings((s) => s.colourInControls);
  const palette = useMemo(() => readPalette(), [themeId, highContrast]);
  const surface = useMemo(() => readSurface(), [themeId, highContrast]);

  const plotW = Math.max(1, width - 2 * INSET);
  const plotH = Math.max(1, Math.round(plotW * aspect));
  const height = plotH + 2 * INSET;
  const plot: NodeCurvePlot = {
    left: INSET,
    top: INSET,
    width: plotW,
    height: plotH,
    x: (v) => INSET + axis.toPlot(v) * plotW,
    y: (v) => INSET + (1 - axis.toPlot(v)) * plotH,
    decorativeColour: colourInControls,
  };
  const toPx = (p: CurvePoint) => ({ x: plot.x(p.x), y: plot.y(p.y) });
  const selectedNow = shared ? (props.selected ?? -1) : ownSelected;
  const sel = shared
    ? selectedNow >= 0 && selectedNow < nodes.length
      ? selectedNow
      : -1
    : Math.max(0, Math.min(selectedNow, nodes.length - 1));
  const curveColor = props.color ?? palette.rgb;

  useEffect(() => {
    if (!wrapRef.current) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0].contentRect.width;
      if (w > 0) setWidth(Math.round(w));
    });
    ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(ctx, {
      width,
      height,
      plot,
      axis,
      nodes,
      evaluate: props.evaluate ?? makeCurveEvaluator(nodes),
      baseline,
      color: curveColor,
      palette,
      halo: props.paintBackground ? surface : null,
      hover,
      selected: showHighlights ? sel : -1,
      focused,
      markers: props.markers ?? [],
      paintBackground: props.paintBackground,
      paintOverlay: props.paintOverlay,
    });
  });

  const setHover = (k: number) => {
    hoverRef.current = k;
    setHoverState(k);
  };
  const setSelected = (k: number) => {
    if (k >= 0) lastSelectedRef.current = k;
    if (!shared) {
      selectedRef.current = k;
      setOwnSelected(k);
      return;
    }
    if (k === selectedRef.current) return;
    selectedRef.current = k;
    props.onSelect?.(k);
  };
  const change = (next: N[]) => {
    latestRef.current = next;
    props.onChange(next);
  };
  const create = (x: number, y: number): N => (props.createNode ? props.createNode(x, y) : plainNode<N>(x, y));
  const curveAt = (cur: readonly N[], x: number) => clamp01((props.evaluate ?? makeCurveEvaluator(cur))(x));
  const describe = (i: number, p: CurvePoint, count: number) =>
    `Point ${i + 1} of ${count} at ${p.x.toFixed(2)}, ${p.y.toFixed(2)}`;

  // Pointer position in the canvas's layout px, from the client point and the
  // element's rect, which also corrects for Interface scale and CSS stretching.
  const localAt = (el: Element, clientX: number, clientY: number) => {
    const r = el.getBoundingClientRect();
    const sx = r.width > 0 ? width / r.width : 1;
    const sy = r.height > 0 ? height / r.height : 1;
    return { px: (clientX - r.left) * sx, py: (clientY - r.top) * sy };
  };
  const local = (e: PointerEvent<HTMLCanvasElement> | MouseEvent<HTMLCanvasElement>) =>
    localAt(e.currentTarget, e.clientX, e.clientY);
  /** The pointer as fractions of the plot, held to it, up positive. */
  const toPlotPos = (px: number, py: number) => ({
    gx: clamp01((px - INSET) / plotW),
    gy: clamp01(1 - (py - INSET) / plotH),
  });
  const toCurve = (px: number, py: number) => {
    const g = toPlotPos(px, py);
    return { x: axis.fromPlot(g.gx), y: axis.fromPlot(g.gy) };
  };

  const commitWheel = () => {
    if (wheelTimerRef.current === null) return;
    clearTimeout(wheelTimerRef.current);
    wheelTimerRef.current = null;
    if (wheelPhotoRef.current === openPhoto()) props.onCommit("move");
  };
  const commitWheelRef = useRef(commitWheel);
  commitWheelRef.current = commitWheel;
  useEffect(() => () => commitWheelRef.current(), []);

  const onPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    pressAddedRef.current = false;
    commitWheel();
    pressingRef.current = true;
    overRef.current = true;
    if (e.button !== 0) return;
    const { px, py } = local(e);
    const cur = latestRef.current;
    const k = nearestNode(cur, toPx, px, py, hoverRadius);
    const at = toCurve(px, py);
    if (e.ctrlKey || e.metaKey) {
      if (k >= 0) return;
      if (props.addGap !== undefined && crowded(cur, at.x, props.addGap)) return;
      const added = insertNode(cur, create(at.x, curveAt(cur, at.x)), rules);
      if (!added) return;
      pressAddedRef.current = true;
      change(added.nodes);
      setSelected(added.index);
      setHover(added.index);
      props.onCommit("add");
      return;
    }
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const g = toPlotPos(px, py);
    dragRef.current =
      k >= 0
        ? {
            node: k,
            dx: axis.toPlot(cur[k].x) - g.gx,
            dy: axis.toPlot(cur[k].y) - g.gy,
            moved: false,
            added: false,
            removed: false,
          }
        : { node: -1, dx: 0, dy: 0, moved: false, added: false, removed: false };
    if (k >= 0 || props.selectOnHover) setSelected(k);
    setHover(k);
  };

  const onPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    overRef.current = true;
    const { px, py } = local(e);
    const cur = latestRef.current;
    const drag = dragRef.current;
    if (!drag) {
      const k = nearestNode(cur, toPx, px, py, hoverRadius);
      setHover(k);
      if (props.selectOnHover) setSelected(k);
      return;
    }
    if (drag.removed) return;
    const at = toCurve(px, py);
    if (drag.node < 0) {
      const added = insertNode(cur, create(at.x, at.y), rules);
      if (!added) return;
      change(added.nodes);
      drag.node = added.index;
      drag.added = true;
      setSelected(added.index);
      setHover(added.index);
      return;
    }
    const was = cur[drag.node];
    // The caller can take the point away mid-drag, by an undo say.
    if (!was) {
      dragRef.current = null;
      return;
    }
    const g = toPlotPos(px, py);
    const tx = axis.fromPlot(clamp01(g.gx + drag.dx));
    const ty = axis.fromPlot(clamp01(g.gy + drag.dy));
    const k = drag.node;
    if (props.dragPastRemoves && k > 0 && k < cur.length - 1 && (tx <= cur[k - 1].x || tx >= cur[k + 1].x)) {
      const next = removeNode(cur, k, rules);
      if (next) {
        change(next);
        drag.removed = true;
        setSelected(shared ? -1 : Math.max(0, k - 1));
        setHover(-1);
        return;
      }
    }
    const next = moveNode(cur, k, tx, ty, rules);
    const now = next[k];
    if (now.x === was.x && now.y === was.y) return;
    change(next);
    drag.moved = true;
  };

  // Release, cancel and a lost capture all end the drag; only the first acts.
  const onPointerUp = () => {
    pressingRef.current = false;
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag?.removed) props.onCommit("remove");
    else if (drag?.added) props.onCommit("add");
    else if (drag?.moved) props.onCommit("move");
  };

  const onPointerLeave = () => {
    overRef.current = false;
    pressingRef.current = false;
    wheelSteps.reset();
    commitWheel();
    if (dragRef.current) return;
    setHover(-1);
    if (props.selectOnHover && document.activeElement !== canvasRef.current) setSelected(-1);
  };

  /** What a right-click or Delete does to node k: an end back in its corner
   *  with endsToCorners, any other node taken out. */
  const takeOut = (cur: readonly N[], k: number): { nodes: N[]; edit: NodeCurveEdit } | null => {
    if (props.endsToCorners && (k === 0 || k === cur.length - 1)) return { nodes: cornerNode(cur, k), edit: "flatten" };
    const next = removeNode(cur, k, rules);
    return next ? { nodes: next, edit: "remove" } : null;
  };

  const onContextMenu = (e: MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    commitWheel();
    if (pressAddedRef.current) {
      pressAddedRef.current = false;
      return;
    }
    const { px, py } = local(e);
    const cur = latestRef.current;
    const k = nearestNode(cur, toPx, px, py, hoverRadius);
    if (k < 0) return;
    if (e.ctrlKey || e.metaKey) {
      change(flattenNode(cur, k, baseline));
      setSelected(k);
      props.onCommit("flatten");
      return;
    }
    const out = takeOut(cur, k);
    if (!out) return;
    change(out.nodes);
    if (out.edit === "remove") {
      setSelected(shared ? -1 : Math.max(0, k - 1));
      setHover(-1);
    } else {
      setSelected(k);
    }
    props.onCommit(out.edit);
  };

  const onDoubleClick = () => {
    dragRef.current = null;
    commitWheel();
    if (!props.onReset) return;
    props.onReset();
    setHover(-1);
  };

  // ── Keyboard editing ──────────────────────────────────────────────────────
  /** The selected node; -1 for none, which only a shared selection has. */
  const selectedIndex = () => {
    const count = latestRef.current.length;
    const k = selectedRef.current;
    if (shared) return k >= 0 && k < count ? k : -1;
    return Math.max(0, Math.min(k, count - 1));
  };

  const moveSelected = (dx: number, dy: number): boolean => {
    const cur = latestRef.current;
    const i = selectedIndex();
    if (i < 0 || !cur[i]) return false;
    const next = moveNode(cur, i, cur[i].x + dx, cur[i].y + dy, rules);
    change(next);
    dirtyRef.current = true;
    setAnnounce(describe(i, next[i], next.length));
    return true;
  };

  const addPoint = () => {
    const cur = latestRef.current;
    const i = selectedIndex();
    if (i < 0) return;
    const nx =
      cur.length < 2 ? 0.5 : i < cur.length - 1 ? (cur[i].x + cur[i + 1].x) / 2 : (cur[i - 1].x + cur[i].x) / 2;
    const added = insertNode(cur, create(nx, curveAt(cur, nx)), rules);
    if (!added) {
      setAnnounce("No room for another point here");
      return;
    }
    change(added.nodes);
    props.onCommit("add");
    setSelected(added.index);
    setAnnounce(`Added. ${describe(added.index, added.nodes[added.index], added.nodes.length)}`);
  };

  const removePoint = () => {
    const cur = latestRef.current;
    const i = selectedIndex();
    if (i < 0) return;
    const out = takeOut(cur, i);
    if (!out) {
      setAnnounce(`The curve keeps at least ${minNodes} points`);
      return;
    }
    change(out.nodes);
    props.onCommit(out.edit);
    if (out.edit === "flatten") {
      setAnnounce(`Put back in its corner. ${describe(i, out.nodes[i], out.nodes.length)}`);
      return;
    }
    setSelected(Math.max(0, i - 1));
    setAnnounce(`Removed point. ${out.nodes.length} points remain`);
  };

  const selectIndex = (i: number) => {
    const cur = latestRef.current;
    const ni = Math.max(0, Math.min(cur.length - 1, i));
    setSelected(ni);
    if (cur[ni]) setAnnounce(describe(ni, cur[ni], cur.length));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLCanvasElement>) => {
    commitWheel();
    const step =
      props.keyStep === undefined
        ? e.shiftKey
          ? COARSE
          : STEP
        : props.keyStep * (e.shiftKey ? SHIFT_TIMES : 1) * (e.ctrlKey ? CTRL_TIMES : 1);
    const i = selectedIndex();
    const nudge = (dx: number, dy: number) => {
      if (moveSelected(dx, dy)) e.preventDefault();
    };
    switch (e.key) {
      case "ArrowLeft": nudge(-step, 0); break;
      case "ArrowRight": nudge(step, 0); break;
      case "ArrowUp": nudge(0, step); break;
      case "ArrowDown": nudge(0, -step); break;
      case "PageUp": e.preventDefault(); selectIndex(i + 1); break;
      case "PageDown": e.preventDefault(); selectIndex(i < 0 ? latestRef.current.length - 1 : i - 1); break;
      case "Home": e.preventDefault(); selectIndex(0); break;
      case "End": e.preventDefault(); selectIndex(latestRef.current.length - 1); break;
      case "Enter":
      case "Insert":
      case "+":
      case "=": e.preventDefault(); addPoint(); break;
      case "Delete":
      case "Backspace": e.preventDefault(); removePoint(); break;
    }
  };

  // Key-up, or focus leaving before the key comes up, ends a run of nudges.
  const commitNudges = () => {
    if (dirtyRef.current) {
      dirtyRef.current = false;
      props.onCommit("move");
    }
  };

  const onFocus = () => {
    setFocused(true);
    const pressed = pressingRef.current;
    pressingRef.current = false;
    if (!shared || pressed || selectedIndex() >= 0) return;
    const count = latestRef.current.length;
    if (count === 0) return;
    const last = lastSelectedRef.current;
    setSelected(last >= 0 && last < count ? last : Math.floor(count / 2));
  };

  const onBlur = () => {
    setFocused(false);
    commitNudges();
    commitWheel();
    if (props.selectOnHover && !overRef.current) setSelected(-1);
  };

  // Attached natively and non-passive: React's onWheel can't stop the panel
  // scrolling. A plain wheel scrolls the panel; Ctrl, Cmd and Alt are left to
  // the app.
  const wheelRef = useRef<(e: WheelEvent) => void>(() => {});
  wheelRef.current = (e: WheelEvent) => {
    const step = props.wheelStep;
    const canvas = canvasRef.current;
    if (step === undefined || !canvas || !e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.deltaX === 0 && e.deltaY === 0) return;
    const { px, py } = localAt(canvas, e.clientX, e.clientY);
    const cur = latestRef.current;
    const near = nearestNode(cur, toPx, px, py, hoverRadius);
    const i = near >= 0 ? near : document.activeElement === canvas ? selectedIndex() : -1;
    if (i < 0 || !cur[i]) return;
    e.preventDefault();
    e.stopPropagation();
    setSelected(i);
    const steps = wheelSteps.push(e);
    if (steps === 0) return;
    change(moveNode(cur, i, cur[i].x, cur[i].y + steps * step, rules));
    if (wheelTimerRef.current !== null) clearTimeout(wheelTimerRef.current);
    wheelPhotoRef.current = openPhoto();
    wheelTimerRef.current = setTimeout(() => commitWheelRef.current(), WHEEL_COMMIT_MS);
  };
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => wheelRef.current(e);
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const gestures = [
    "Drag a point to move it",
    "drag elsewhere to add one",
    "Ctrl+click to add one on the curve",
    ...(props.wheelStep !== undefined ? ["Shift+wheel to move one"] : []),
    ...(props.dragPastRemoves ? ["drag one past a neighbour to remove it"] : []),
    props.endsToCorners ? "right-click to remove one or put an end back in its corner" : "right-click to remove one",
    "Ctrl+right-click to put it back on the line",
    ...(props.onReset ? ["double-click to reset"] : []),
  ].join(" · ");
  const keySteps = props.keyStep === undefined ? "" : " (Shift ×10, Ctrl ×0.1)";

  return (
    // Positioned so the absolutely placed sr-only text stays within the editor
    // and can't give a scroll box far above overflow to scroll.
    <div className="relative">
      <div ref={wrapRef} className="w-full">
        <canvas
          ref={canvasRef}
          tabIndex={kbd ? 0 : undefined}
          data-keyboard-capture={kbd ? "" : undefined}
          role={kbd ? "application" : "img"}
          aria-label={label}
          aria-describedby={kbd ? helpId : undefined}
          title={
            gestures +
            (kbd ? `. Focused: arrows nudge${keySteps}, Page Up/Down select, Enter adds, Delete removes` : "")
          }
          style={{ width, height, touchAction: "none" }}
          className="block cursor-crosshair rounded bg-surface-0"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onLostPointerCapture={onPointerUp}
          onPointerLeave={onPointerLeave}
          onContextMenu={onContextMenu}
          onDoubleClick={onDoubleClick}
          onKeyDown={kbd ? onKeyDown : undefined}
          onKeyUp={kbd ? commitNudges : undefined}
          onFocus={kbd ? onFocus : undefined}
          onBlur={kbd ? onBlur : undefined}
        />
        {props.readout && sel >= 0 && nodes[sel] && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute text-[10px] tabular-nums text-text-primary"
            style={{ right: INSET + 4, top: INSET + plotH - 4, transform: "translateY(-100%)" }}
          >
            {props.readout(nodes[sel])}
          </span>
        )}
      </div>
      {axisGradient && (
        <div
          aria-hidden="true"
          className="sl-curve-axis rounded-sm"
          style={{ height: AXIS_HEIGHT, margin: `2px ${INSET}px 0`, background: colourInControls ? axisGradient : undefined }}
        />
      )}
      {kbd && (
        <p id={helpId} className="sr-only">
          Curve graph editor. Arrow keys move the selected point; hold Shift for larger steps
          {props.keyStep === undefined ? "" : " or Ctrl for smaller ones"}. Page Up and Page Down select the next or
          previous point; Home and End select the first or last. Enter adds a point; Delete removes the selected one.
        </p>
      )}
      <div aria-live="polite" className="sr-only">
        {announce}
      </div>
    </div>
  );
}

interface DrawState<N extends CurvePoint> {
  width: number;
  height: number;
  plot: NodeCurvePlot;
  axis: NodeCurveAxis;
  nodes: readonly N[];
  evaluate: (x: number) => number;
  baseline: number | undefined;
  color: string;
  palette: Palette;
  /** The curve's halo over a painted background, or null for none. */
  halo: string | null;
  hover: number;
  /** -1 while editing highlights are off. */
  selected: number;
  focused: boolean;
  markers: readonly NodeCurveMarker[];
  paintBackground?: (ctx: CanvasRenderingContext2D, plot: NodeCurvePlot) => void;
  paintOverlay?: (ctx: CanvasRenderingContext2D, plot: NodeCurvePlot) => void;
}

function draw<N extends CurvePoint>(ctx: CanvasRenderingContext2D, s: DrawState<N>): void {
  const { plot, palette } = s;
  const right = plot.left + plot.width;
  const bottom = plot.top + plot.height;
  ctx.clearRect(0, 0, s.width, s.height);

  if (s.paintBackground) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(plot.left, plot.top, plot.width, plot.height);
    ctx.clip();
    s.paintBackground(ctx, plot);
    ctx.restore();
  }

  // The quarters of each axis, where its scale puts them.
  ctx.strokeStyle = palette.grid;
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const tx = plot.x(i / 4);
    const ty = plot.y(i / 4);
    ctx.beginPath();
    ctx.moveTo(tx, plot.top);
    ctx.lineTo(tx, bottom);
    ctx.moveTo(plot.left, ty);
    ctx.lineTo(right, ty);
    ctx.stroke();
  }

  ctx.strokeStyle = palette.identity;
  ctx.beginPath();
  if (s.baseline === undefined) {
    ctx.moveTo(plot.left, bottom);
    ctx.lineTo(right, plot.top);
  } else {
    ctx.moveTo(plot.left, plot.y(s.baseline));
    ctx.lineTo(right, plot.y(s.baseline));
  }
  ctx.stroke();

  ctx.beginPath();
  const steps = Math.max(1, Math.round(plot.width));
  for (let i = 0; i <= steps; i++) {
    const x = s.axis.fromPlot(i / steps);
    const cx = plot.x(x);
    const cy = plot.y(clamp01(s.evaluate(x)));
    if (i === 0) ctx.moveTo(cx, cy);
    else ctx.lineTo(cx, cy);
  }
  if (s.halo) {
    ctx.strokeStyle = s.halo;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.strokeStyle = s.color;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  for (const m of s.markers) {
    const x = clamp01(m.x);
    const mx = plot.x(x);
    ctx.strokeStyle = m.color ?? s.color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(mx, plot.top);
    ctx.lineTo(mx, bottom);
    ctx.stroke();
    if (m.onCurve) {
      ctx.beginPath();
      ctx.arc(mx, plot.y(clamp01(s.evaluate(x))), 4, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // A ring on the selected point (brighter when focused) and on the one under
  // the pointer, as the Tone Curve editor rings its selection.
  s.nodes.forEach((n, i) => {
    const cx = plot.x(n.x);
    const cy = plot.y(n.y);
    if (i === s.selected || i === s.hover) {
      const focusRing = i === s.selected && s.focused;
      ctx.strokeStyle = focusRing ? palette.ringFocused : palette.ring;
      ctx.lineWidth = focusRing ? 2 : 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, 6, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = palette.point;
    ctx.beginPath();
    ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
    ctx.fill();
  });

  s.paintOverlay?.(ctx, plot);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
