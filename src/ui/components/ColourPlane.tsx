// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The shared colour plane, handed to extensions as api.components.ColourPlane:
// a square board of colour cells with points on it, such as a split-tone's
// shadow and highlight tints on an a/b board. Its points wear the colour
// wheel's puck. Its picking, pointer maths and keys came from Colour
// Correction's colour board.

import { useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent } from "react";
import { cssRgb, type Rgb } from "@/ui/colour-field-math";
import { PUCK, shownScale } from "./ColourWheel";

/** A point on the plane. Needs Safelight 3.2.10. */
export interface ColourPlanePoint {
  /** Its name for screen readers, such as "Shadows". */
  label: string;
  /** From -extent at the left to +extent at the right. */
  x: number;
  /** From -extent at the bottom to +extent at the top. */
  y: number;
  /** "light" or "dark" for a point whose brightness means something, such
   *  as a highlight and a shadow tint; the theme's marker face otherwise. */
  tone?: "light" | "dark";
}

export interface ColourPlaneProps {
  /** The board's accessible name, such as "Colour board". */
  label: string;
  /** Later points draw over earlier ones and win a tie when picked. */
  points: readonly ColourPlanePoint[];
  /** Both axes run from -extent to +extent. */
  extent: number;
  /** The colour of the cell at `u` from 0 at the left to 1 at the right and
   *  `v` from 0 at the bottom to 1 at the top, ends included: display sRGB
   *  0 to 1. */
  colour(u: number, v: number): Rgb;
  /** Cells along each side. Default 8. */
  cells?: number;
  /** A line joins the points in order. */
  joined?: boolean;
  /** How near, in plane units, the pointer picks a point. Default extent / 8. */
  pickRadius?: number;
  /** One arrow key's move, in plane units; Shift moves 10 times as far and
   *  Ctrl a tenth. Default extent / 80. */
  keyStep?: number;
  /** Live while a drag lasts, and once for each key. Points come clamped to
   *  the plane; snap them to a step of your own if you keep one. */
  onChange(index: number, point: { x: number; y: number }): void;
  /** A drag ended, or a run of keys: commit one undo step. */
  onCommit?(): void;
  /** A double-click: `index` is the picked point, or null with none picked. */
  onReset?(index: number | null): void;
  /** Tooltip for the board, such as what its points set. */
  title?: string;
}

/** CSS px between the board's edge and its cells. */
const INSET = 5;
const FINE = 0.25;
const DRAG_THRESHOLD = 3;
const COARSE = 10;
const KEY_FINE = 0.1;

const ARROWS: Record<string, readonly [number, number]> = {
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
  ArrowRight: [1, 0],
  ArrowLeft: [-1, 0],
};

const OWN_KEYS = "Ctrl+ArrowLeft Ctrl+ArrowRight Ctrl+ArrowUp Ctrl+ArrowDown";

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

interface Press {
  x: number;
  y: number;
  moved: boolean;
  /** Where the pointer and the point were as Shift went down, for a fine
   *  drag that moves from there. */
  anchor: { px: number; py: number; x: number; y: number } | null;
}

/** A board of colours with points to drag. Hover picks the point under the
 *  pointer and a drag moves it; double-click resets it (or everything, with
 *  none picked); the arrows nudge the picked point, Page Up and Page Down pick
 *  the next and previous. Needs Safelight 3.2.10. */
export function ColourPlane(props: ColourPlaneProps) {
  const { label, points, extent, cells = 8, joined = false, title } = props;
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  });
  const [picked, setPickedState] = useState<number | null>(null);
  const [pressing, setPressing] = useState(false);
  const [announce, setAnnounce] = useState("");
  const pickedRef = useRef<number | null>(null);
  const pressRef = useRef<Press | null>(null);
  const keyedRef = useRef(false);

  const setPicked = (i: number | null) => {
    pickedRef.current = i;
    setPickedState(i);
  };

  const describe = (i: number) => {
    const p = latest.current.points[i];
    if (p) setAnnounce(`${p.label} at ${p.x.toFixed(2)}, ${p.y.toFixed(2)}`);
  };

  /** The pointer on the plane, clamped to it. */
  const planeAt = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const inset = INSET * shownScale(e.currentTarget, rect);
    const w = Math.max(1, rect.width - 2 * inset);
    const h = Math.max(1, rect.height - 2 * inset);
    const e2 = latest.current.extent;
    return {
      x: ((2 * clamp(e.clientX - rect.left - inset, 0, w) - w) * e2) / w,
      y: ((2 * clamp(h - (e.clientY - rect.top - inset), 0, h) - h) * e2) / h,
      perPx: (2 * e2) / w,
    };
  };

  const pickAt = (x: number, y: number): number | null => {
    const { points: pts, extent: e2, pickRadius = e2 / 8 } = latest.current;
    const r2 = pickRadius * pickRadius;
    let best: number | null = null;
    let bestD = Infinity;
    pts.forEach((p, i) => {
      const d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d < r2 && d <= bestD) {
        best = i;
        bestD = d;
      }
    });
    return best;
  };

  const move = (i: number, x: number, y: number) => {
    const e2 = latest.current.extent;
    latest.current.onChange(i, { x: clamp(x, -e2, e2), y: clamp(y, -e2, e2) });
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const i = pickedRef.current;
    const p = i === null ? undefined : latest.current.points[i];
    pressRef.current = {
      x: e.clientX,
      y: e.clientY,
      moved: false,
      anchor: e.shiftKey && p ? { px: e.clientX, py: e.clientY, x: p.x, y: p.y } : null,
    };
    e.currentTarget.focus({ preventScroll: true });
    setPressing(true);
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const at = planeAt(e);
    const press = pressRef.current;
    if (!press) {
      setPicked(pickAt(at.x, at.y));
      return;
    }
    const i = pickedRef.current;
    const p = i === null ? undefined : latest.current.points[i];
    if (i === null || !p) return;
    if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) < DRAG_THRESHOLD) return;
    press.moved = true;
    if (!e.shiftKey) {
      press.anchor = null;
      move(i, at.x, at.y);
      return;
    }
    if (!press.anchor) press.anchor = { px: e.clientX, py: e.clientY, x: p.x, y: p.y };
    const a = press.anchor;
    move(i, a.x + (e.clientX - a.px) * FINE * at.perPx, a.y - (e.clientY - a.py) * FINE * at.perPx);
  };

  const onPointerUp = () => {
    const press = pressRef.current;
    pressRef.current = null;
    setPressing(false);
    if (press?.moved) latest.current.onCommit?.();
  };

  const commitKeys = () => {
    if (!keyedRef.current) return;
    keyedRef.current = false;
    latest.current.onCommit?.();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const count = latest.current.points.length;
    if (e.key === "PageUp" || e.key === "PageDown") {
      e.preventDefault();
      const i = pickedRef.current;
      const next =
        e.key === "PageUp" ? (i === null ? count - 1 : Math.min(count - 1, i + 1)) : i === null ? 0 : Math.max(0, i - 1);
      setPicked(next);
      describe(next);
      return;
    }
    const dir = ARROWS[e.key];
    const i = pickedRef.current;
    const p = i === null ? undefined : latest.current.points[i];
    if (!dir || i === null || !p) return;
    e.preventDefault();
    const { extent: e2, keyStep = e2 / 80 } = latest.current;
    const step = keyStep * (e.shiftKey ? COARSE : e.ctrlKey || e.metaKey ? KEY_FINE : 1);
    move(i, p.x + dir[0] * step, p.y + dir[1] * step);
    keyedRef.current = true;
  };

  // The keyboard's focus picks the top point so the arrows have one to move;
  // a press keeps whatever the hover picked, nothing included.
  const onFocus = () => {
    if (pressRef.current || pickedRef.current !== null) return;
    const top = latest.current.points.length - 1;
    if (top < 0) return;
    setPicked(top);
    describe(top);
  };

  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget)) commitKeys();
  };

  const at = (p: ColourPlanePoint) => ({
    left: ((p.x + extent) / (2 * extent)) * 100,
    top: ((extent - p.y) / (2 * extent)) * 100,
  });

  const n = Math.max(1, Math.round(cells));
  const t = (k: number) => (n === 1 ? 0.5 : k / (n - 1));
  const cellColours: string[] = [];
  for (let row = n - 1; row >= 0; row--) {
    for (let col = 0; col < n; col++) cellColours.push(cssRgb(props.colour(t(col), t(row))));
  }

  const holding = picked !== null;
  const cursor = pressing && holding ? "grabbing" : holding ? "grab" : "default";

  return (
    <div className="relative w-full">
      <div
        role="application"
        tabIndex={0}
        aria-label={label}
        title={title}
        data-keyboard-capture={holding ? "" : undefined}
        data-own-keys={holding ? OWN_KEYS : undefined}
        className="sl-colour-plane relative aspect-square w-full touch-none select-none rounded bg-surface-0"
        style={{ cursor }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={() => latest.current.onReset?.(pickedRef.current)}
        onKeyDown={onKeyDown}
        onKeyUp={(e) => {
          if (ARROWS[e.key]) commitKeys();
        }}
        onFocus={onFocus}
        onBlur={onBlur}
      >
        <div
          aria-hidden="true"
          className="absolute grid gap-px"
          style={{ inset: INSET, gridTemplateColumns: `repeat(${n}, 1fr)`, gridTemplateRows: `repeat(${n}, 1fr)` }}
        >
          {cellColours.map((c, i) => (
            <div key={i} className="sl-colour-plane-cell" style={{ backgroundColor: c }} />
          ))}
        </div>
        <div aria-hidden="true" className="pointer-events-none absolute" style={{ inset: INSET }}>
          {joined && points.length > 1 && (
            <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
              <polyline
                className="sl-colour-plane-line"
                points={points.map((p) => `${at(p).left},${at(p).top}`).join(" ")}
                fill="none"
                stroke="var(--color-text-muted)"
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          )}
          {points.map((p, i) => (
            <span
              key={i}
              className={PUCK}
              data-tone={p.tone}
              data-picked={picked === i ? "" : undefined}
              style={{ left: `${at(p).left}%`, top: `${at(p).top}%` }}
            />
          ))}
        </div>
      </div>
      <div aria-live="polite" className="sr-only">
        {announce}
      </div>
    </div>
  );
}
