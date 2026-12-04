// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useEffect, useId, useMemo, useRef, useState, type JSX } from "react";
import type { KeyboardEvent, MouseEvent, PointerEvent } from "react";
import type { CurvePoint } from "@/catalog/types";
import { useThemeStore } from "@/extensions/themes";
import { makeCurveEvaluator } from "@/rendering/curve";
import { useKeyboardCanvasEditing } from "@/state/accessibility";
import { useSettings } from "@/state/settings-store";
import { readPalette, type Palette } from "./CurveEditor";
import { flattenNode, insertNode, moveNode, nearestNode, removeNode, type NodeCurveRules } from "./node-curve-edit";

const INSET = 8;
const AXIS_HEIGHT = 8;
// Arrow-key nudge amounts (fraction of the 0..1 range); Shift = coarse.
const STEP = 0.01;
const COARSE = 0.05;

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
   *  such as a `linear-gradient` of hues. */
  axisGradient?: string;
  /** Draw behind the grid and the curve, such as what the curve does along
   *  its axis. Clipped to the plot. Once it paints, the curve takes a halo
   *  in the panel's surface colour so it stays readable over it. */
  paintBackground?(ctx: CanvasRenderingContext2D, plot: NodeCurvePlot): void;
  /** Draw over the curve and its nodes, such as a picked colour's place on
   *  the axis. */
  paintOverlay?(ctx: CanvasRenderingContext2D, plot: NodeCurvePlot): void;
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
  /** Node minus pointer at the grab, so the node doesn't jump to the pointer. */
  dx: number;
  dy: number;
  moved: boolean;
  added: boolean;
}

// Only reached for a plain node: the props make createNode required for a node
// with fields of its own.
function plainNode<N extends CurvePoint>(x: number, y: number): N {
  return { x, y } as N;
}

function readSurface(): string {
  return getComputedStyle(document.documentElement).getPropertyValue("--color-surface-0").trim();
}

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
  } = props;
  const rules: NodeCurveRules = { minGap, periodic, minNodes, maxNodes };
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(220);
  const [hover, setHoverState] = useState(-1);
  const [selected, setSelectedState] = useState(0);
  const [focused, setFocused] = useState(false);
  const [announce, setAnnounce] = useState("");
  // Key and pointer events can arrive before React renders the last state.
  const hoverRef = useRef(-1);
  const selectedRef = useRef(0);
  const dragRef = useRef<Drag | null>(null);
  // A run of arrow nudges commits once on key-up, not per repeat.
  const dirtyRef = useRef(false);
  // A Ctrl+click on a Mac is also a right-click; the add it made stands alone.
  const pressAddedRef = useRef(false);
  // Pointer moves outrun renders: each edit starts from the nodes last handed out.
  const latestRef = useRef<readonly N[]>(nodes);
  useEffect(() => {
    latestRef.current = nodes;
  }, [nodes]);
  const helpId = useId();
  const kbd = useKeyboardCanvasEditing();
  const showHighlights = useSettings((s) => s.editingHighlights);
  const themeId = useThemeStore((s) => s.activeId);
  const highContrast = useSettings((s) => s.highContrast);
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
    x: (v) => INSET + v * plotW,
    y: (v) => INSET + (1 - v) * plotH,
  };
  const toPx = (p: CurvePoint) => ({ x: plot.x(p.x), y: plot.y(p.y) });
  const sel = Math.max(0, Math.min(selected, nodes.length - 1));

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
      nodes,
      evaluate: props.evaluate ?? makeCurveEvaluator(nodes),
      baseline,
      color: props.color ?? palette.rgb,
      palette,
      halo: props.paintBackground ? surface : null,
      hover,
      selected: showHighlights ? sel : -1,
      focused,
      paintBackground: props.paintBackground,
      paintOverlay: props.paintOverlay,
    });
  });

  const setHover = (k: number) => {
    hoverRef.current = k;
    setHoverState(k);
  };
  const setSelected = (k: number) => {
    selectedRef.current = k;
    setSelectedState(k);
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
  const local = (e: PointerEvent<HTMLCanvasElement> | MouseEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const sx = r.width > 0 ? width / r.width : 1;
    const sy = r.height > 0 ? height / r.height : 1;
    return { px: (e.clientX - r.left) * sx, py: (e.clientY - r.top) * sy };
  };
  const toCurve = (px: number, py: number) => ({
    x: clamp01((px - INSET) / plotW),
    y: clamp01(1 - (py - INSET) / plotH),
  });

  const onPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    pressAddedRef.current = false;
    if (e.button !== 0) return;
    const { px, py } = local(e);
    const cur = latestRef.current;
    const k = nearestNode(cur, toPx, px, py, hoverRadius);
    const at = toCurve(px, py);
    if (e.ctrlKey || e.metaKey) {
      if (k >= 0) return;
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
    dragRef.current =
      k >= 0
        ? { node: k, dx: cur[k].x - at.x, dy: cur[k].y - at.y, moved: false, added: false }
        : { node: -1, dx: 0, dy: 0, moved: false, added: false };
    if (k >= 0) setSelected(k);
    setHover(k);
  };

  const onPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const { px, py } = local(e);
    const cur = latestRef.current;
    const drag = dragRef.current;
    if (!drag) {
      setHover(nearestNode(cur, toPx, px, py, hoverRadius));
      return;
    }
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
    const next = moveNode(cur, drag.node, at.x + drag.dx, at.y + drag.dy, rules);
    const now = next[drag.node];
    if (now.x === was.x && now.y === was.y) return;
    change(next);
    drag.moved = true;
  };

  // Release, cancel and a lost capture all end the drag; only the first acts.
  const onPointerUp = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag?.added) props.onCommit("add");
    else if (drag?.moved) props.onCommit("move");
  };

  const onContextMenu = (e: MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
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
    const next = removeNode(cur, k, rules);
    if (!next) return;
    change(next);
    setSelected(Math.max(0, k - 1));
    setHover(-1);
    props.onCommit("remove");
  };

  const onDoubleClick = () => {
    dragRef.current = null;
    if (!props.onReset) return;
    props.onReset();
    setHover(-1);
  };

  // ── Keyboard editing ──────────────────────────────────────────────────────
  const selectedIndex = () => Math.max(0, Math.min(selectedRef.current, latestRef.current.length - 1));

  const moveSelected = (dx: number, dy: number) => {
    const cur = latestRef.current;
    const i = selectedIndex();
    if (!cur[i]) return;
    const next = moveNode(cur, i, cur[i].x + dx, cur[i].y + dy, rules);
    change(next);
    dirtyRef.current = true;
    setAnnounce(describe(i, next[i], next.length));
  };

  const addPoint = () => {
    const cur = latestRef.current;
    const i = selectedIndex();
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
    const next = removeNode(cur, i, rules);
    if (!next) {
      setAnnounce(`The curve keeps at least ${minNodes} points`);
      return;
    }
    change(next);
    props.onCommit("remove");
    setSelected(Math.max(0, i - 1));
    setAnnounce(`Removed point. ${next.length} points remain`);
  };

  const selectIndex = (i: number) => {
    const cur = latestRef.current;
    const ni = Math.max(0, Math.min(cur.length - 1, i));
    setSelected(ni);
    if (cur[ni]) setAnnounce(describe(ni, cur[ni], cur.length));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLCanvasElement>) => {
    const step = e.shiftKey ? COARSE : STEP;
    const i = selectedIndex();
    switch (e.key) {
      case "ArrowLeft": e.preventDefault(); moveSelected(-step, 0); break;
      case "ArrowRight": e.preventDefault(); moveSelected(step, 0); break;
      case "ArrowUp": e.preventDefault(); moveSelected(0, step); break;
      case "ArrowDown": e.preventDefault(); moveSelected(0, -step); break;
      case "PageUp": e.preventDefault(); selectIndex(i + 1); break;
      case "PageDown": e.preventDefault(); selectIndex(i - 1); break;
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

  const gestures = [
    "Drag a point to move it",
    "drag elsewhere to add one",
    "Ctrl+click to add one on the curve",
    "right-click to remove one",
    "Ctrl+right-click to put it back on the line",
    ...(props.onReset ? ["double-click to reset"] : []),
  ].join(" · ");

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
          title={gestures + (kbd ? ". Focused: arrows nudge, Page Up/Down select, Enter adds, Delete removes" : "")}
          style={{ width, height, touchAction: "none" }}
          className="block cursor-crosshair rounded bg-surface-0"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onLostPointerCapture={onPointerUp}
          onPointerLeave={() => {
            if (!dragRef.current) setHover(-1);
          }}
          onContextMenu={onContextMenu}
          onDoubleClick={onDoubleClick}
          onKeyDown={kbd ? onKeyDown : undefined}
          onKeyUp={kbd ? commitNudges : undefined}
          onFocus={kbd ? () => setFocused(true) : undefined}
          onBlur={
            kbd
              ? () => {
                  setFocused(false);
                  commitNudges();
                }
              : undefined
          }
        />
      </div>
      {axisGradient && (
        <div
          aria-hidden="true"
          className="rounded-sm"
          style={{ height: AXIS_HEIGHT, margin: `2px ${INSET}px 0`, background: axisGradient }}
        />
      )}
      {kbd && (
        <p id={helpId} className="sr-only">
          Curve graph editor. Arrow keys move the selected point; hold Shift for larger steps. Page Up and Page Down
          select the next or previous point; Home and End select the first or last. Enter adds a point; Delete removes
          the selected one.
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

  ctx.strokeStyle = palette.grid;
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const tx = plot.left + (i / 4) * plot.width;
    const ty = plot.top + (i / 4) * plot.height;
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
    const x = i / steps;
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
