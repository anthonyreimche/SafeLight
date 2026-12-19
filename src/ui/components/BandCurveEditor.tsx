// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useEffect, useId, useMemo, useRef, useState, type JSX } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { useThemeStore } from "@/extensions/themes";
import { useT } from "@/i18n";
import { useResolvedTokens } from "@/extensions/ui-kit";
import { useKeyboardCanvasEditing } from "@/state/accessibility";
import { resolveCursorCss, useCursorStore } from "@/state/cursor-store";
import { useSettings } from "@/state/settings-store";
import { parseDecimal } from "@/ui/parse-decimal";
import { createWheelSteps } from "@/ui/wheel-steps";
import { gaussianWeight, moveBandPosition, nearestBand, nudgeBands, pullBands, scaleRadius, type BandWeight } from "./band-curve-edit";
import { readPalette, type Palette } from "./CurveEditor";
import { SLIDER_VALUE_WIDTH } from "./Slider";

const INSET = 8;
/** Room under the plot for the bands' position marks. */
const STRIP = 13;
const MARK_GAP = 2;
/** The ring round a selected or hovered band's mark. */
const RING = 6;
const MARK_H = 7;
/** Air round an edge label's line of text. */
const LABEL_AIR = 4;
/** The step from one upright character to the next, in text sizes. */
const UPRIGHT_LINE = 1.15;
// Arrow-key steps, as fractions of the range (values) or the plot (positions),
// the node curve editor's; Shift = coarse.
const STEP = 0.01;
const COARSE = 0.05;
const INACTIVE_ALPHA = 0.3;
const FILL_ALPHA = 0.25;
const INACTIVE_FILL_ALPHA = 0.12;
const REACH_ALPHA = 0.15;
const DEFAULT_RANGE: readonly [number, number] = [0, 1];
const DEFAULT_BOUNDS: readonly [number, number] = [0.01, 1];

/** The edit a gesture made, for the history label you commit it under: a
 *  drag on the plot, a key's nudge, a band moved along the strip, a typed
 *  value. Needs Safelight 3.2.10. */
export type BandCurveEdit = "pull" | "nudge" | "position" | "type";

/** One curve the editor draws: a value per band. Needs Safelight 3.2.10. */
export interface BandCurve {
  /** One value per band, in the editor's `range`. */
  values: readonly number[];
  /** Its name for screen readers, such as "Red" or "Luma threshold". */
  label: string;
  /** Its colour; the theme's curve colour by default. */
  color?: string;
  /** The curve through `values` at x (0..1) as your stage applies it. It is
   *  called with the curve's own values and with a drag's trial ones, for
   *  the reach it draws. Straight lines between the bands by default. */
  evaluate?(x: number, values: readonly number[]): number;
  /** The value that changes nothing, drawn across the plot while this curve
   *  is the active one. */
  baseline?: number;
  /** With `onActiveChange`, the pointer hovering nearest it or the T key
   *  makes it the active curve. */
  pickable?: boolean;
  /** Shade the area between the curve and its `baseline` (true; the range's
   *  bottom without one), a value (a number) or another curve ({ curve:
   *  index }), faintly in its colour. */
  fill?: boolean | number | { curve: number };
  /** The curve as it applies while the editor is at rest (no pointer on it,
   *  no gesture, no focus), such as with a strength setting folded in. Its
   *  band marks hide then, since the values they mark aren't the ones drawn. */
  evaluateAtRest?(x: number): number;
}

/** How a drag on the plot reshapes the active curve. "toward" pulls every
 *  band toward the pointer's height from where the drag began, by `weight`
 *  of its distance from the press (a Gaussian by default), keeping the grab's
 *  distance from the curve. "step" adds each move's rise in range units at
 *  the previous pointer's x (0..1) to the values last handed out; return
 *  null for a step your model can't make. Needs Safelight 3.2.10. */
export type BandPull =
  | { kind: "toward"; weight?: BandWeight }
  | { kind: "step"; step(values: readonly number[], centre: number, delta: number): number[] | null };

/** The plot inside the editor's canvas, in its CSS px: `x` maps a position
 *  (0..1) and `y` a value in the editor's range. Needs Safelight 3.2.10. */
export interface BandCurvePlot {
  left: number;
  top: number;
  width: number;
  height: number;
  x(position: number): number;
  y(value: number): number;
  /** Whether Colour in controls is on. Decorative colour, such as a field of
   *  hues or a tint behind the plot, must follow it and stay plain while it is
   *  off; data colours, such as a histogram or a channel's curve, don't. */
  decorativeColour: boolean;
}

/** Words for the plot's edges, such as "coarse" and "fine" across and
 *  "smooth" and "noisy" up and down. Needs Safelight 3.2.10. */
export interface BandCurveLabels {
  top?: string;
  bottom?: string;
  left?: string;
  right?: string;
}

/** A labelled mark on an axis: `at` is a position (0..1) across, or a value
 *  of the range up and down. Needs Safelight 3.2.10. */
export interface BandCurveTick {
  at: number;
  label: string;
}

/** Labels along the plot's top (`x`) and down its right side (`y`), outside
 *  it. Needs Safelight 3.2.10. */
export interface BandCurveTicks {
  x?: readonly BandCurveTick[];
  y?: readonly BandCurveTick[];
}

/** Needs Safelight 3.2.10. */
export interface BandCurveEditorProps {
  /** The graph's accessible name, such as "Noise curve". */
  label: string;
  /** Each band's x in 0..1, ascending, shared by every curve. */
  positions: readonly number[];
  /** Drawn together: the active one in full, with its bands marked, the
   *  others faintly. */
  curves: readonly BandCurve[];
  /** The curve the gestures edit (0). */
  active?: number;
  /** Lets the pointer and the T key choose among the `pickable` curves. */
  onActiveChange?(curve: number): void;
  /** The values at the bottom and top of the plot ([0, 1]). */
  range?: readonly [number, number];
  /** How a drag reshapes the curve: { kind: "toward" } by default. */
  pull?: BandPull;
  /** How far a drag reaches, in plot widths, drawn as a ring on the curve
   *  (1 / the number of bands). */
  radius?: number;
  /** With `onRadiusChange`, the wheel scales `radius` a tenth a notch inside
   *  these bounds ([0.01, 1]); up widens it. */
  radiusBounds?: readonly [number, number];
  onRadiusChange?(radius: number): void;
  /** The active curve's values after a gesture, live while it runs. */
  onChange(values: number[], curve: number): void;
  /** A gesture finished: commit one undo step for it. */
  onCommit(edit: BandCurveEdit, curve: number): void;
  /** Put the curve back; a double-click calls it. */
  onReset?(curve: number): void;
  /** Lets the inner bands move along a strip under the plot; the first and
   *  last stay where they are. */
  onPositionsChange?(positions: number[]): void;
  /** The least distance between two bands' positions (0.001). */
  positionGap?: number;
  /** Each band's name, for the readout and screen readers: "−3 EV". */
  bandLabels?: readonly string[];
  /** A value as the readout and screen readers show it: "+0.40 EV". */
  formatValue?(value: number): string;
  /** A row under the plot naming the band under the pointer (or the
   *  selected one) with its value, which takes a typed value. */
  readout?: boolean;
  labels?: BandCurveLabels;
  /** Numbers along the top and down the right, such as each band's exposure
   *  and the correction's steps; the plot shrinks to make room. */
  ticks?: BandCurveTicks;
  /** A band to ring in the hot ring, such as the one a pointer on the photo
   *  would change. */
  highlight?: number;
  /** The plot's height over its width (0.6). */
  aspect?: number;
  /** Draw behind the grid and curves, clipped to the plot, such as a
   *  histogram. Once it paints, the curves take a halo in the panel's surface
   *  colour so they stay readable over it. */
  paintBackground?(ctx: CanvasRenderingContext2D, plot: BandCurvePlot): void;
  /** Draw over the curves and their marks, such as a picked value's place. */
  paintOverlay?(ctx: CanvasRenderingContext2D, plot: BandCurvePlot): void;
  /** Tooltip; a list of the gestures by default. */
  title?: string;
  /** Dimmed, with the pointer, wheel and keys ignored. */
  disabled?: boolean;
}

interface Hover {
  /** 0..1 across the plot. */
  x: number;
  /** In range units. */
  value: number;
  strip: boolean;
}

type Drag =
  | { kind: "toward"; start: readonly number[]; positions: readonly number[]; centre: number; pick: number; moved: boolean }
  | { kind: "step"; px: number; py: number; moved: boolean }
  | { kind: "position"; band: number; start: readonly number[]; moved: boolean };

const TOWARD: BandPull = { kind: "toward" };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const clamp01 = (v: number) => clamp(v, 0, 1);

/** Straight lines between the bands, flat past the ends. */
function linear(positions: readonly number[], values: readonly number[], x: number): number {
  const last = positions.length - 1;
  if (last < 0) return 0;
  if (x <= positions[0]) return values[0];
  if (x >= positions[last]) return values[last];
  let k = 0;
  while (k < last - 1 && x > positions[k + 1]) k++;
  const span = positions[k + 1] - positions[k];
  const t = span > 0 ? (x - positions[k]) / span : 0;
  return values[k] + (values[k + 1] - values[k]) * t;
}

/** Curves over fixed bands, shaped by a pull rather than node by node: the
 *  profile editors of noise and wavelet tools and exposure equalizers. Drag
 *  on the plot to pull the active curve toward the pointer (the ring shows
 *  how far it reaches; the wheel sets that), drag in the strip under it to
 *  move a band, double-click to reset. With Keyboard canvas editing on it is
 *  a tab stop: Up and Down nudge the selected band (Shift for larger steps),
 *  Left and Right select another (or move it, when the bands move), Page Up
 *  and Page Down, Home and End select, and T switches the curve. Needs
 *  Safelight 3.2.10. */
export function BandCurveEditor(props: BandCurveEditorProps): JSX.Element {
  const {
    label,
    positions,
    curves,
    range = DEFAULT_RANGE,
    radiusBounds = DEFAULT_BOUNDS,
    positionGap = 0.001,
    aspect = 0.6,
    disabled = false,
  } = props;
  const pull = props.pull ?? TOWARD;
  const radius = props.radius ?? 1 / Math.max(1, positions.length);
  const active = clamp(props.active ?? 0, 0, Math.max(0, curves.length - 1));
  const curve: BandCurve | undefined = curves[active];
  const values = curve?.values ?? [];
  const [lo, hi] = range;
  const span = hi - lo;
  const movable = props.onPositionsChange !== undefined;
  const bands = positions.length;

  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(220);
  const [hover, setHover] = useState<Hover | null>(null);
  const [selected, setSelectedState] = useState(() => Math.floor((bands - 1) / 2));
  const [focused, setFocused] = useState(false);
  const [editing, setEditing] = useState<{ band: number; text: string } | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const selectedRef = useRef(selected);
  // A run of key presses commits once on key-up, under the edit it made.
  const keyRunRef = useRef<BandCurveEdit | null>(null);
  const cancelTypingRef = useRef(false);
  // Pointer and key events outrun renders: each edit starts from what was
  // last handed out.
  const latestRef = useRef<readonly number[]>(values);
  const positionsRef = useRef<readonly number[]>(positions);
  useEffect(() => {
    latestRef.current = values;
  }, [values]);
  useEffect(() => {
    positionsRef.current = positions;
  }, [positions]);
  const radiusRef = useRef(radius);
  radiusRef.current = radius;
  const wheelSteps = useMemo(() => createWheelSteps(), []);
  const helpId = useId();
  const t = useT();
  const kbd = useKeyboardCanvasEditing();
  const showHighlights = useSettings((s) => s.editingHighlights);
  const themeId = useThemeStore((s) => s.activeId);
  const highContrast = useSettings((s) => s.highContrast);
  const colourInControls = useSettings((s) => s.colourInControls);
  const palette = useMemo(() => readPalette(), [themeId, highContrast]);
  const tokens = useResolvedTokens();
  useCursorStore((s) => s.cursors.crosshair);

  const text = { colour: tokens.textSecondary, halo: tokens.surface0, font: `${tokens.textXs} ${tokens.fontFamily}`, size: Number.parseFloat(tokens.textXs) || 10 };
  const room = tickRoom(props.ticks, text.size);
  const edge = labelRoom(props.labels, text.size);
  const left = Math.max(INSET, edge.left);
  const top = room.top + edge.top;
  const plotW = Math.max(1, width - left - room.right - edge.right);
  const plotH = Math.max(1, Math.round(plotW * aspect));
  const height = top + plotH + INSET + (movable ? STRIP : 0) + edge.bottom;
  const plot: BandCurvePlot = {
    left,
    top,
    width: plotW,
    height: plotH,
    x: (p) => left + p * plotW,
    y: (v) => top + (1 - (v - lo) / span) * plotH,
    decorativeColour: colourInControls,
  };
  const sel = clamp(selected, 0, Math.max(0, bands - 1));
  const curveAt = (c: BandCurve, x: number, ys: readonly number[]) =>
    c.evaluate ? c.evaluate(x, ys) : linear(positionsRef.current, ys, x);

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
    if (!disabled) return;
    dragRef.current = null;
    setHover(null);
  }, [disabled]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const drag = dragRef.current;
    const pointer = hover && !hover.strip ? hover : focused && !hover && curve ? { x: positions[sel], value: values[sel], strip: false } : null;
    draw(ctx, {
      width,
      height,
      plot,
      range,
      positions,
      curves,
      active,
      palette,
      text,
      ticks: props.ticks,
      halo: props.paintBackground ? tokens.surface0 : null,
      pointer: disabled ? null : pointer,
      reach: pull.kind === "toward" && (drag === null || drag.kind === "toward"),
      radius,
      weight: pull.kind === "toward" ? (pull.weight ?? gaussianWeight) : gaussianWeight,
      hoverBand: hover && !hover.strip ? nearestBand(positions, hover.x) : -1,
      highlight: props.highlight ?? -1,
      idle: hover === null && drag === null && !focused,
      selected: showHighlights || focused ? sel : -1,
      focused,
      movable,
      mark: drag?.kind === "position" ? drag.band : hover?.strip ? nearestBand(positions, hover.x) : focused && movable ? sel : -1,
      labels: props.labels,
      paintBackground: props.paintBackground,
      paintOverlay: props.paintOverlay,
      curveAt,
    });
  });

  const change = (next: number[]) => {
    latestRef.current = next;
    props.onChange(next, active);
  };
  const changePositions = (next: number[]) => {
    positionsRef.current = next;
    props.onPositionsChange?.(next);
  };
  const setSelected = (k: number) => {
    const next = clamp(k, 0, Math.max(0, bands - 1));
    selectedRef.current = next;
    setSelectedState(next);
  };

  // Pointer position in the canvas's layout px, from the client point and the
  // element's rect, which also corrects for Interface scale and CSS stretching.
  const local = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const sx = r.width > 0 ? width / r.width : 1;
    const sy = r.height > 0 ? height / r.height : 1;
    return { px: (e.clientX - r.left) * sx, py: (e.clientY - r.top) * sy };
  };
  const toPlot = (px: number, py: number): Hover => ({
    x: clamp01((px - left) / plotW),
    value: lo + clamp01(1 - (py - top) / plotH) * span,
    strip: movable && py > top + plotH,
  });

  const pickCurve = (at: Hover) => {
    if (!props.onActiveChange || !curve?.pickable) return;
    const k = nearestBand(positions, at.x);
    let best = -1;
    curves.forEach((c, i) => {
      if (!c.pickable) return;
      if (best < 0 || Math.abs(at.value - c.values[k]) < Math.abs(at.value - curves[best].values[k])) best = i;
    });
    if (best >= 0 && best !== active) props.onActiveChange(best);
  };

  const onPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (disabled || e.button !== 0 || !curve) return;
    const { px, py } = local(e);
    const at = toPlot(px, py);
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setHover(at);
    if (at.strip) {
      const band = nearestBand(positionsRef.current, at.x);
      setSelected(band);
      dragRef.current = { kind: "position", band, start: positionsRef.current, moved: false };
      return;
    }
    setSelected(nearestBand(positionsRef.current, at.x));
    if (pull.kind === "step") {
      dragRef.current = { kind: "step", px, py, moved: false };
      return;
    }
    const start = latestRef.current;
    dragRef.current = {
      kind: "toward",
      start,
      positions: positionsRef.current,
      centre: at.x,
      pick: curveAt(curve, at.x, start) - at.value,
      moved: false,
    };
  };

  const onPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    const { px, py } = local(e);
    const at = toPlot(px, py);
    const drag = dragRef.current;
    if (!drag) {
      setHover(at);
      if (!at.strip) pickCurve(at);
      return;
    }
    if (drag.kind === "toward") {
      const weight = pull.kind === "toward" ? pull.weight : undefined;
      change(pullBands(drag.start, drag.positions, drag.centre, at.value + drag.pick, radiusRef.current, weight, range));
      drag.moved = true;
      setHover({ x: drag.centre, value: at.value, strip: false });
    } else if (drag.kind === "step") {
      if (pull.kind !== "step") return;
      const next = pull.step(latestRef.current, (drag.px - left) / plotW, ((drag.py - py) / plotH) * span);
      if (next) {
        change(next);
        drag.moved = true;
      }
      drag.px = px;
      drag.py = py;
      setHover(at);
    } else {
      if (drag.band > 0 && drag.band < drag.start.length - 1) {
        changePositions(moveBandPosition(drag.start, drag.band, at.x, positionGap));
        drag.moved = true;
      }
      setHover({ ...at, strip: true });
    }
  };

  // Release, cancel and a lost capture all end the drag; only the first acts.
  const onPointerUp = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag?.moved) props.onCommit(drag.kind === "position" ? "position" : "pull", active);
  };

  const onDoubleClick = () => {
    dragRef.current = null;
    if (disabled) return;
    props.onReset?.(active);
  };

  // The wheel listener reads the latest props through a ref, so it is added
  // once and stays non-passive: the wheel doesn't also scroll the panel.
  const wheelRef = useRef<(e: WheelEvent) => void>(() => {});
  wheelRef.current = (e: WheelEvent) => {
    if (disabled || !props.onRadiusChange) return;
    e.preventDefault();
    const steps = wheelSteps.push(e);
    if (steps !== 0) props.onRadiusChange(scaleRadius(radiusRef.current, steps, radiusBounds));
  };
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => wheelRef.current(e);
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // ── Keyboard editing ──────────────────────────────────────────────────────
  const nudge = (band: number, delta: number) => {
    const cur = latestRef.current;
    const next =
      pull.kind === "step"
        ? pull.step(cur, positionsRef.current[band], delta)
        : nudgeBands(cur, positionsRef.current, band, delta, radiusRef.current, pull.weight, range);
    if (!next) return;
    change(next);
    keyRunRef.current = "nudge";
  };

  const movePosition = (band: number, delta: number) => {
    const cur = positionsRef.current;
    if (band <= 0 || band >= cur.length - 1) return;
    changePositions(moveBandPosition(cur, band, cur[band] + delta, positionGap));
    keyRunRef.current = "position";
  };

  const cycleCurve = () => {
    if (!props.onActiveChange) return;
    for (let i = 1; i < curves.length; i++) {
      const next = (active + i) % curves.length;
      if (curves[next].pickable) {
        props.onActiveChange(next);
        return;
      }
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLCanvasElement>) => {
    if (disabled || !curve || e.altKey || e.ctrlKey || e.metaKey) return;
    const step = e.shiftKey ? COARSE : STEP;
    const k = selectedRef.current;
    switch (e.key) {
      case "ArrowUp": nudge(k, step * span); break;
      case "ArrowDown": nudge(k, -step * span); break;
      case "ArrowRight": if (movable) movePosition(k, step); else setSelected(k + 1); break;
      case "ArrowLeft": if (movable) movePosition(k, -step); else setSelected(k - 1); break;
      case "PageUp": setSelected(k + 1); break;
      case "PageDown": setSelected(k - 1); break;
      case "Home": setSelected(0); break;
      case "End": setSelected(bands - 1); break;
      case "t":
      case "T": cycleCurve(); break;
      default: return;
    }
    e.preventDefault();
  };

  // Key-up, or focus leaving before the key comes up, ends a run of presses.
  const commitKeys = () => {
    const edit = keyRunRef.current;
    keyRunRef.current = null;
    if (edit) props.onCommit(edit, active);
  };

  // ── Readout ───────────────────────────────────────────────────────────────
  const bandName = (k: number) => props.bandLabels?.[k] ?? t("bands.band", { n: k + 1 });
  const formatted = (v: number) => (props.formatValue ? props.formatValue(v) : v.toFixed(2));
  const readoutBand = editing ? editing.band : hover && !hover.strip ? nearestBand(positions, hover.x) : sel;

  const commitTyped = () => {
    const typed = editing;
    setEditing(null);
    if (!typed || cancelTypingRef.current) {
      cancelTypingRef.current = false;
      return;
    }
    const n = parseDecimal(typed.text);
    if (!Number.isFinite(n)) return;
    const cur = latestRef.current;
    const v = clamp(n, lo, hi);
    if (v === cur[typed.band]) return;
    change(cur.map((old, k) => (k === typed.band ? v : old)));
    props.onCommit("type", active);
  };

  const gestures = [
    t(pull.kind === "step" ? "bands.raise" : "bands.pull"),
    ...(props.onRadiusChange ? [t("bands.reach")] : []),
    ...(movable ? [t("bands.move")] : []),
    ...(props.onReset ? [t("gesture.reset")] : []),
  ].join(" · ");
  const switches = props.onActiveChange !== undefined;
  const keys = t(movable ? (switches ? "bands.keys.movable.switch" : "bands.keys.movable") : switches ? "bands.keys.switch" : "bands.keys");
  const help = t(movable ? (switches ? "bands.help.movable.switch" : "bands.help.movable") : switches ? "bands.help.switch" : "bands.help");
  const tip = (props.title ?? gestures) + (kbd ? `\n${keys}` : "");
  const shownValue = values[sel];

  return (
    // Positioned so the absolutely placed sr-only text stays within the editor.
    <div className={`relative ${disabled ? "opacity-45" : ""}`}>
      <div ref={wrapRef} className="w-full">
        <canvas
          ref={canvasRef}
          tabIndex={kbd && !disabled ? 0 : undefined}
          data-keyboard-capture={kbd ? "" : undefined}
          role={kbd ? "slider" : "img"}
          aria-label={label}
          aria-disabled={disabled || undefined}
          aria-describedby={kbd ? helpId : undefined}
          aria-valuemin={kbd ? lo : undefined}
          aria-valuemax={kbd ? hi : undefined}
          aria-valuenow={kbd && shownValue !== undefined ? shownValue : undefined}
          aria-valuetext={
            kbd && curve && shownValue !== undefined
              ? `${curves.length > 1 ? `${curve.label}, ` : ""}${bandName(sel)}: ${formatted(shownValue)}`
              : undefined
          }
          title={disabled ? undefined : tip}
          style={{ width, height, touchAction: "none", cursor: disabled ? "default" : resolveCursorCss("crosshair") }}
          className="block rounded bg-surface-0"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onLostPointerCapture={onPointerUp}
          onPointerLeave={() => {
            wheelSteps.reset();
            if (!dragRef.current) setHover(null);
          }}
          onDoubleClick={onDoubleClick}
          onKeyDown={kbd ? onKeyDown : undefined}
          onKeyUp={kbd ? commitKeys : undefined}
          onFocus={kbd ? () => setFocused(true) : undefined}
          onBlur={
            kbd
              ? () => {
                  setFocused(false);
                  commitKeys();
                }
              : undefined
          }
        />
      </div>
      {props.readout && curve && values[readoutBand] !== undefined && (
        <div className="flex items-center gap-2 py-0.5">
          <span className="sl-slider-label min-w-0 flex-1 truncate text-[11px] text-text-secondary">{bandName(readoutBand)}</span>
          <input
            type="text"
            inputMode="decimal"
            disabled={disabled}
            data-own-escape=""
            aria-label={t("slider.value", { name: bandName(readoutBand) })}
            value={editing ? editing.text : formatted(values[readoutBand])}
            onFocus={() => setEditing({ band: readoutBand, text: String(values[readoutBand]) })}
            onChange={(e) => setEditing({ band: editing?.band ?? readoutBand, text: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.currentTarget.blur();
              } else if (e.key === "Escape") {
                e.stopPropagation();
                cancelTypingRef.current = true;
                e.currentTarget.blur();
              }
            }}
            onBlur={commitTyped}
            className={`sl-slider-value ${SLIDER_VALUE_WIDTH} shrink-0 rounded bg-transparent px-1 text-right text-[11px] tabular-nums text-text-secondary outline-none focus:bg-surface-2 focus:text-text-primary`}
          />
        </div>
      )}
      {kbd && (
        <p id={helpId} className="sr-only">
          {help}
        </p>
      )}
    </div>
  );
}

interface DrawState {
  width: number;
  height: number;
  plot: BandCurvePlot;
  range: readonly [number, number];
  positions: readonly number[];
  curves: readonly BandCurve[];
  active: number;
  palette: Palette;
  text: { colour: string; halo: string; font: string; size: number };
  /** The curves' halo over a painted background, or null for none. */
  halo: string | null;
  /** Where the ring rides, or null for no ring. */
  pointer: Hover | null;
  /** Whether to shade how far a "toward" drag from the pointer reaches. */
  reach: boolean;
  radius: number;
  weight: BandWeight;
  hoverBand: number;
  highlight: number;
  /** No pointer on the editor, no gesture, no focus: curves show as they apply at rest. */
  idle: boolean;
  /** -1 while editing highlights are off and the editor has no focus. */
  selected: number;
  focused: boolean;
  movable: boolean;
  /** The position mark to fill, or -1. */
  mark: number;
  labels?: BandCurveLabels;
  ticks?: BandCurveTicks;
  paintBackground?: (ctx: CanvasRenderingContext2D, plot: BandCurvePlot) => void;
  paintOverlay?: (ctx: CanvasRenderingContext2D, plot: BandCurvePlot) => void;
  curveAt: (c: BandCurve, x: number, values: readonly number[]) => number;
}

function draw(ctx: CanvasRenderingContext2D, s: DrawState): void {
  const { plot, palette } = s;
  const [lo, hi] = s.range;
  const right = plot.left + plot.width;
  const bottom = plot.top + plot.height;
  const yOf = (v: number) => plot.y(clamp(v, lo, hi));
  const steps = Math.max(1, Math.round(plot.width));
  const traceOf = (at: (x: number) => number, fromRight = false) => {
    for (let i = 0; i <= steps; i++) {
      const x = fromRight ? 1 - i / steps : i / steps;
      const px = plot.x(x);
      const py = yOf(at(x));
      if (i === 0 && !fromRight) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
  };
  const trace = (c: BandCurve, values: readonly number[], fromRight = false) => traceOf((x) => s.curveAt(c, x, values), fromRight);
  const shown = (c: BandCurve) => {
    const rest = s.idle ? c.evaluateAtRest : undefined;
    return rest ? (x: number) => rest(x) : (x: number) => s.curveAt(c, x, c.values);
  };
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

  const curve = s.curves[s.active];
  if (curve?.baseline !== undefined) {
    ctx.strokeStyle = palette.identity;
    ctx.beginPath();
    ctx.moveTo(plot.left, yOf(curve.baseline));
    ctx.lineTo(right, yOf(curve.baseline));
    ctx.stroke();
  }

  if (curve && s.pointer && s.reach) {
    const up = pullBands(curve.values, s.positions, s.pointer.x, hi, s.radius, s.weight, s.range);
    const down = pullBands(curve.values, s.positions, s.pointer.x, lo, s.radius, s.weight, s.range);
    ctx.beginPath();
    trace(curve, up);
    trace(curve, down, true);
    ctx.closePath();
    ctx.fillStyle = curve.color ?? palette.rgb;
    ctx.globalAlpha = REACH_ALPHA;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  const order = s.curves.map((_, i) => i).filter((i) => i !== s.active);
  if (curve) order.push(s.active);
  for (const i of order) {
    const c = s.curves[i];
    if (c.fill === undefined || c.fill === false) continue;
    const to = c.fill;
    ctx.beginPath();
    traceOf(shown(c));
    if (typeof to === "object") {
      const other = s.curves[to.curve];
      if (other) traceOf(shown(other), true);
    } else {
      const v = to === true ? (c.baseline ?? lo) : to;
      ctx.lineTo(right, yOf(v));
      ctx.lineTo(plot.left, yOf(v));
    }
    ctx.closePath();
    ctx.fillStyle = c.color ?? palette.rgb;
    ctx.globalAlpha = i === s.active ? FILL_ALPHA : INACTIVE_FILL_ALPHA;
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  for (const i of order) {
    const c = s.curves[i];
    ctx.beginPath();
    traceOf(shown(c));
    ctx.globalAlpha = i === s.active ? 1 : INACTIVE_ALPHA;
    if (s.halo) {
      ctx.strokeStyle = s.halo;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.strokeStyle = c.color ?? palette.rgb;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  if (curve && !(s.idle && curve.evaluateAtRest)) {
    // A ring on the selected band (brighter when focused) and on the one under
    // the pointer, as the node curve editor rings its points; the highlighted
    // band takes the hot ring.
    s.positions.forEach((p, k) => {
      const cx = plot.x(p);
      const cy = yOf(curve.values[k]);
      if (k === s.highlight) {
        ctx.strokeStyle = palette.ringFocused;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, RING, 0, Math.PI * 2);
        ctx.stroke();
      } else if (k === s.selected || k === s.hoverBand) {
        const focusRing = k === s.selected && s.focused;
        ctx.strokeStyle = focusRing ? palette.ringFocused : palette.ring;
        ctx.lineWidth = focusRing ? 2 : 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy, RING, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = palette.point;
      ctx.beginPath();
      ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  if (curve && s.pointer) {
    ctx.strokeStyle = palette.ring;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(plot.x(s.pointer.x), yOf(s.curveAt(curve, s.pointer.x, curve.values)), s.radius * plot.width, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (s.labels) drawLabels(ctx, s, s.labels);
  if (s.ticks) drawTicks(ctx, s, s.ticks);

  if (s.movable) {
    const top = bottom + MARK_GAP + 2;
    ctx.lineWidth = 1;
    for (let k = 1; k < s.positions.length - 1; k++) {
      const tx = plot.x(s.positions[k]);
      ctx.beginPath();
      ctx.moveTo(tx - 3.5, top + MARK_H);
      ctx.lineTo(tx, top);
      ctx.lineTo(tx + 3.5, top + MARK_H);
      ctx.closePath();
      if (k === s.mark) {
        ctx.fillStyle = palette.point;
        ctx.fill();
      } else {
        ctx.strokeStyle = palette.ring;
        ctx.stroke();
      }
    }
  }

  s.paintOverlay?.(ctx, plot);
}

/** A tick label's width: the canvas can't measure text before it lays the
 *  plot out, and ticks are short numbers. */
const tickWidth = (label: string, size: number) => Math.ceil(0.65 * size * label.length);

/** The margins the ticks need: a row above the plot for `x`, a column right
 *  of it for `y`, clear of the end bands' rings. */
function tickRoom(ticks: BandCurveTicks | undefined, size: number): { top: number; right: number } {
  const widest = Math.max(0, ...(ticks?.y ?? []).map((t) => tickWidth(t.label, size)));
  const lastX = ticks?.x?.length ? tickWidth(ticks.x[ticks.x.length - 1].label, size) / 2 : 0;
  return {
    top: ticks?.x?.length ? Math.max(INSET, Math.ceil(size) + RING) : INSET,
    right: Math.max(INSET, Math.ceil(lastX) + 2, ticks?.y?.length ? RING + MARK_GAP + widest + 2 : 0),
  };
}

/** The ticks in the labels' type: across the top, centred on their place,
 *  and down the right, kept within the plot's height. */
function drawTicks(ctx: CanvasRenderingContext2D, s: DrawState, ticks: BandCurveTicks): void {
  const { plot, text } = s;
  const [lo, hi] = s.range;
  ctx.font = text.font;
  ctx.fillStyle = text.colour;
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  for (const t of ticks.x ?? []) ctx.fillText(t.label, plot.x(t.at), plot.top - MARK_GAP);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const half = text.size / 2;
  for (const t of ticks.y ?? []) {
    const y = clamp(plot.y(clamp(t.at, lo, hi)), plot.top + half, plot.top + plot.height - half);
    ctx.fillText(t.label, plot.left + plot.width + RING + MARK_GAP, y);
  }
}

/** The room each edge label takes in the margin it sits in: one line of text
 *  and a little air. */
function labelRoom(labels: BandCurveLabels | undefined, size: number): { top: number; bottom: number; left: number; right: number } {
  const line = Math.ceil(size) + LABEL_AIR;
  return {
    top: labels?.top ? line : 0,
    bottom: labels?.bottom ? line : 0,
    left: labels?.left ? line + INSET / 2 : 0,
    right: labels?.right ? line : 0,
  };
}

/** Text in a script written upright down a vertical line (Chinese, Japanese,
 *  Korean): turned on its side, it reads as a row of glyphs lying down. */
const UPRIGHT_SCRIPT = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\s]+$/u;

/** Each label in the margin beside its edge of the plot, in the ticks' type:
 *  the top one above any tick row, the bottom one under the strip, the left
 *  and right ones outside the plot and its ticks, turned, or in an upright
 *  script one character under the next. */
function drawLabels(ctx: CanvasRenderingContext2D, s: DrawState, labels: BandCurveLabels): void {
  const { plot, text } = s;
  const half = text.size / 2;
  const place = (value: string, x: number, y: number, turned: boolean) => {
    ctx.save();
    ctx.translate(x, y);
    if (turned) ctx.rotate(-Math.PI / 2);
    ctx.fillText(value, 0, 0);
    ctx.restore();
  };
  const put = (value: string | undefined, x: number, y: number, turned: boolean) => {
    if (!value) return;
    if (!turned || !UPRIGHT_SCRIPT.test(value)) return place(value, x, y, turned);
    const glyphs = [...value.replace(/\s+/g, "")];
    const line = text.size * UPRIGHT_LINE;
    glyphs.forEach((glyph, i) => place(glyph, x, y + (i - (glyphs.length - 1) / 2) * line, false));
  };
  ctx.font = text.font;
  ctx.fillStyle = text.colour;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const midY = plot.top + plot.height / 2;
  const midX = plot.left + plot.width / 2;
  put(labels.top, midX, LABEL_AIR / 2 + half, false);
  put(labels.bottom, midX, plot.top + plot.height + (s.movable ? STRIP : 0) + LABEL_AIR / 2 + half, false);
  put(labels.left, LABEL_AIR / 2 + half, midY, true);
  put(labels.right, s.width - LABEL_AIR / 2 - half, midY, true);
}
