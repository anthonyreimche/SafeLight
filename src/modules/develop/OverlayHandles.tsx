// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The handles an on-image tool draws (api.develop.HandleDot, HandleLine,
// HandleRing, HandleShape, HandleLabel), inside the <svg> of its overlay, in useDevelopOverlay's
// coordinates. Each is a mark in the theme's text colour on a halo of its
// base surface, the pair every theme keeps far apart, so it reads over any
// photo and follows the theme, with a transparent grab wider than the mark on
// top. A held pick-drag tool takes a press on the photo, so the grab gives way
// while one is held.

import { useState, type DOMAttributes, type PointerEvent, type ReactNode } from "react";
import type { OverlayPoint } from "@/extensions/develop-host";
import { resolveCursorCss, useCursorStore } from "@/state/cursor-store";
import { usePickDragStore } from "./pick-drag";

/** How far from a dot or a line a press still takes it, in px. */
export const HANDLE_GRAB = 10;
/** How far either side of a ring a press still takes it, in px: narrower than
 *  a dot's, so a small ring leaves its centre to the dot inside it. */
export const HANDLE_RING_GRAB = 6;

const MARK = "var(--color-text-primary)";
const HALO = "var(--color-surface-0)";
/** How strongly a dot and a line or ring are drawn until lit. */
const DOT_REST = 0.6;
const STROKE_REST = 0.85;
const DOT_R = 4.5;
const DOT_HALO_R = 6;
const SWATCH_R = 6;
const SWATCH_HALO_R = 8;
const REMOVE_HALO_R = 7;
const REMOVE_ARM = 3;
const SPLIT_HALO_R = 10;
const SPLIT_ARM = 6;
const SPLIT_HEAD = 3;
const DASHES = "5 4";
const LABEL_SIZE = 12;

/** The events a handle's grab passes on. With `onPointerDown` it takes the
 *  pointer; without it the handle is only a mark. Needs Safelight 3.2.9;
 *  `onKeyDown`, `onFocus` and `onBlur` need 3.2.10 and a `label`. */
type OverlayHandleEvents = Pick<
  DOMAttributes<SVGElement>,
  | "onKeyDown"
  | "onFocus"
  | "onBlur"
  | "onPointerDown"
  | "onPointerMove"
  | "onPointerUp"
  | "onPointerCancel"
  | "onLostPointerCapture"
  | "onPointerEnter"
  | "onPointerLeave"
  | "onClick"
  | "onDoubleClick"
  | "onContextMenu"
>;

/** What HandleDot, HandleLine and HandleRing share. Needs Safelight 3.2.9. */
export interface OverlayHandleProps extends OverlayHandleEvents {
  /** Lit, as under the pointer: pass it while the handle is dragged, so it
   *  stays lit when the pointer runs ahead of it. The handle also lights
   *  itself under the pointer. */
  hot?: boolean;
  /** The one the tool's settings show, drawn at full strength. */
  selected?: boolean;
  /** A cursor token (api.cursors.labels) or a CSS cursor, over the grab;
   *  a cursor theme's restyling of a token reaches it. */
  cursor?: string;
  /** Tooltip over the grab. */
  title?: string;
  /** The handle's name for the keyboard and screen readers, such as "Light 2":
   *  with it the grab takes the focus by Tab, so `onKeyDown` reaches it, and
   *  while it has the focus the arrow keys are its own, never the app's
   *  (photo switching). Focus a press gave it, by `focus()` in your
   *  `onPointerDown`, stays, so keys such as Delete reach it. Needs Safelight 3.2.10. */
  label?: string;
  /** How a labelled grab is read out: a "button" by default, or a "slider"
   *  for a handle that sets a value, its arrow keys reaching `onKeyDown`.
   *  Needs Safelight 3.2.10. */
  role?: "button" | "slider";
  /** A slider's value as it is read out, such as "40 %, 60 %". Needs
   *  Safelight 3.2.10. */
  valueText?: string;
}

export interface HandleDotProps extends OverlayHandleProps {
  at: OverlayPoint;
  /** A colour the dot shows, such as a light's: it fills the dot, ringed in
   *  the mark. Needs Safelight 3.2.10. */
  swatch?: string;
  /** In place of the dot, on a halo disc: "remove", a cross, for a handle
   *  whose click takes something away; "split", a two-headed arrow, for the
   *  knob of a divider dragged sideways. Needs Safelight 3.2.10. */
  glyph?: "remove" | "split";
}

export interface HandleLineProps extends OverlayHandleProps {
  from: OverlayPoint;
  to: OverlayPoint;
  /** Drawn dashed, for a guide rather than something to drag. Needs
   *  Safelight 3.2.10. */
  dashed?: boolean;
  /** How far either side of the line a press takes it, in px: HANDLE_GRAB
   *  (10) by default. Needs Safelight 3.2.10. */
  grab?: number;
}

export interface HandleRingProps extends OverlayHandleProps {
  /** The ring's centre. */
  at: OverlayPoint;
  /** In px. */
  radius: number;
  /** Drawn dashed, for a reach shown rather than dragged. Needs Safelight
   *  3.2.10. */
  dashed?: boolean;
}

/** Needs Safelight 3.2.10. */
export interface HandleShapeProps extends OverlayHandleProps {
  /** The outline's corners in order; fewer than two draw nothing. */
  points: readonly OverlayPoint[];
  /** Joined back to the first point, as a box or a triangle is. */
  closed?: boolean;
  /** Filled with the mark, dimmed as a dot is until lit, such as a small
   *  marker; otherwise only outlined, as a line is. */
  filled?: boolean;
  /** Drawn dashed, for a guide rather than something to drag. */
  dashed?: boolean;
}

/** Needs Safelight 3.2.10. */
export interface HandleLabelProps {
  /** Where the text sits: its baseline, at its middle unless `anchor` says. */
  at: OverlayPoint;
  text: string;
  anchor?: "start" | "middle" | "end";
}

/** The keys a focused grab keeps from the app's shortcuts. */
const GRAB_KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];

interface Grab {
  /** Under the pointer or `hot`: drawn thicker. */
  hot: boolean;
  /** Hot or selected: drawn at full strength. */
  lit: boolean;
  /** The grab's props, or null for a handle that is only a mark. */
  props:
    | (OverlayHandleEvents & {
        style: { cursor: string; touchAction: "none" };
        tabIndex?: number;
        role?: "button" | "slider";
        "aria-label"?: string;
        "aria-valuetext"?: string;
        "data-own-keys"?: string;
      })
    | null;
  picking: boolean;
  title: ReactNode;
}

/** `rest` is the props past a handle's geometry: its events and any data
 *  attributes, which go to the grab; `data-own-keys` joins the grab's own. */
function useGrab(
  {
    hot,
    selected,
    cursor,
    title,
    label,
    role = "button",
    valueText,
    "data-own-keys": ownKeys,
    ...rest
  }: OverlayHandleProps & { "data-own-keys"?: string },
  fallbackCursor: string,
): Grab {
  const [hovered, setHovered] = useState(false);
  const token = cursor ?? fallbackCursor;
  useCursorStore((s) => s.cursors[token]);
  const picking = usePickDragStore((s) => s.held !== null);
  const isHot = Boolean(hot) || hovered;
  const lit = isHot || Boolean(selected);
  if (!rest.onPointerDown) return { hot: isHot, lit, props: null, picking, title: null };
  const { onPointerEnter, onPointerLeave, onPointerUp, onPointerCancel } = rest;
  const keys = [...(label ? GRAB_KEYS : []), ...(ownKeys ? ownKeys.split(/\s+/).filter(Boolean) : [])];
  return {
    hot: isHot,
    lit,
    picking,
    title: title ? <title>{title}</title> : null,
    props: {
      ...rest,
      onPointerEnter: (e: PointerEvent<SVGElement>) => {
        setHovered(true);
        onPointerEnter?.(e);
      },
      onPointerLeave: (e: PointerEvent<SVGElement>) => {
        setHovered(false);
        onPointerLeave?.(e);
      },
      onPointerUp,
      onPointerCancel,
      style: { cursor: resolveCursorCss(token), touchAction: "none" },
      ...(keys.length > 0 ? { "data-own-keys": keys.join(" ") } : {}),
      ...(label ? { tabIndex: 0, role, "aria-label": label } : {}),
      ...(label && role === "slider" && valueText !== undefined ? { "aria-valuetext": valueText } : {}),
    },
  };
}

/** A dashed stroke's dashes with square ends, which round ones would close up. */
const dash = (dashed: boolean | undefined) =>
  dashed ? { strokeDasharray: DASHES, strokeLinecap: "butt" as const } : { strokeLinecap: "round" as const };

/** The dot itself: the mark, a swatch ringed in it, or a cross. */
function DotMark({ at, swatch, glyph, lit }: Pick<HandleDotProps, "at" | "swatch" | "glyph"> & { lit: boolean }) {
  const opacity = lit ? 1 : DOT_REST;
  if (glyph === "split") {
    const { x, y } = at;
    const a = SPLIT_ARM;
    const h = SPLIT_HEAD;
    return (
      <>
        <circle cx={x} cy={y} r={SPLIT_HALO_R} style={{ fill: HALO }} pointerEvents="none" />
        <path
          d={`M${x - a} ${y} L${x + a} ${y} M${x - a + h} ${y - h} L${x - a} ${y} L${x - a + h} ${y + h} M${x + a - h} ${y - h} L${x + a} ${y} L${x + a - h} ${y + h}`}
          style={{ stroke: MARK, strokeOpacity: opacity }}
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
          pointerEvents="none"
        />
      </>
    );
  }
  if (glyph === "remove") {
    const { x, y } = at;
    const a = REMOVE_ARM;
    return (
      <>
        <circle cx={x} cy={y} r={REMOVE_HALO_R} style={{ fill: HALO }} pointerEvents="none" />
        <path
          d={`M${x - a} ${y - a} L${x + a} ${y + a} M${x + a} ${y - a} L${x - a} ${y + a}`}
          style={{ stroke: MARK, strokeOpacity: opacity }}
          strokeWidth={1.5}
          strokeLinecap="round"
          fill="none"
          pointerEvents="none"
        />
      </>
    );
  }
  if (swatch !== undefined) {
    return (
      <>
        <circle cx={at.x} cy={at.y} r={SWATCH_HALO_R} style={{ fill: HALO }} pointerEvents="none" />
        <circle
          cx={at.x}
          cy={at.y}
          r={SWATCH_R}
          style={{ fill: swatch, stroke: MARK, strokeOpacity: opacity }}
          strokeWidth={1.5}
          pointerEvents="none"
        />
      </>
    );
  }
  return (
    <>
      <circle cx={at.x} cy={at.y} r={DOT_HALO_R} style={{ fill: HALO }} pointerEvents="none" />
      <circle cx={at.x} cy={at.y} r={DOT_R} style={{ fill: MARK, fillOpacity: opacity }} pointerEvents="none" />
    </>
  );
}

/** A point to drag, such as a control point or a line's end. */
export function HandleDot({ at, swatch, glyph, ...props }: HandleDotProps) {
  const grab = useGrab(props, "crop-move");
  return (
    <g data-overlay-handle="dot">
      <DotMark at={at} swatch={swatch} glyph={glyph} lit={grab.lit} />
      {grab.props && (
        <circle
          data-handle-grab=""
          cx={at.x}
          cy={at.y}
          r={HANDLE_GRAB}
          fill="transparent"
          pointerEvents={grab.picking ? "none" : "all"}
          {...grab.props}
        >
          {grab.title}
        </circle>
      )}
    </g>
  );
}

/** A line to drag, such as a graduated filter's, or one drawn as a guide. */
export function HandleLine({ from, to, dashed, grab: reach = HANDLE_GRAB, ...props }: HandleLineProps) {
  const grab = useGrab(props, "crop-move");
  const ends = { x1: from.x, y1: from.y, x2: to.x, y2: to.y };
  return (
    <g data-overlay-handle="line">
      <line {...ends} {...dash(dashed)} style={{ stroke: HALO }} strokeWidth={grab.hot ? 4 : 3} pointerEvents="none" />
      <line
        {...ends}
        {...dash(dashed)}
        style={{ stroke: MARK, strokeOpacity: grab.lit ? 1 : STROKE_REST }}
        strokeWidth={grab.hot ? 2 : 1}
        pointerEvents="none"
      />
      {grab.props && (
        <line
          data-handle-grab=""
          {...ends}
          stroke="transparent"
          strokeWidth={2 * reach}
          strokeLinecap="round"
          pointerEvents={grab.picking ? "none" : "stroke"}
          {...grab.props}
        >
          {grab.title}
        </line>
      )}
    </g>
  );
}

/** A ring around a point to drag, such as how far a control point reaches. */
export function HandleRing({ at, radius, dashed, ...props }: HandleRingProps) {
  const grab = useGrab(props, "crop-resize-ew");
  const ring = { cx: at.x, cy: at.y, r: Math.max(0, radius), fill: "none" };
  const dashes = dashed ? { strokeDasharray: DASHES } : {};
  return (
    <g data-overlay-handle="ring">
      <circle {...ring} {...dashes} style={{ stroke: HALO }} strokeWidth={grab.hot ? 4 : 3} pointerEvents="none" />
      <circle
        {...ring}
        {...dashes}
        style={{ stroke: MARK, strokeOpacity: grab.lit ? 1 : STROKE_REST }}
        strokeWidth={grab.hot ? 2 : 1}
        pointerEvents="none"
      />
      {grab.props && (
        <circle
          data-handle-grab=""
          {...ring}
          stroke="transparent"
          strokeWidth={2 * HANDLE_RING_GRAB}
          pointerEvents={grab.picking ? "none" : "stroke"}
          {...grab.props}
        >
          {grab.title}
        </circle>
      )}
    </g>
  );
}

/** An outline through points, such as a box drawn on the photo or a small
 *  marker beside a handle. */
export function HandleShape({ points, closed, filled, dashed, ...props }: HandleShapeProps) {
  const grab = useGrab(props, "crop-move");
  if (points.length < 2) return null;
  const d = points.map((p, i) => `${i === 0 ? "M" : "L"}${p.x} ${p.y}`).join(" ") + (closed ? " Z" : "");
  const path = { d, strokeLinejoin: "round" as const, ...dash(dashed) };
  const opacity = grab.lit ? 1 : filled ? DOT_REST : STROKE_REST;
  return (
    <g data-overlay-handle="shape">
      <path {...path} fill="none" style={{ stroke: HALO }} strokeWidth={grab.hot ? 4 : 3} pointerEvents="none" />
      <path
        {...path}
        fill={filled ? undefined : "none"}
        style={
          filled
            ? { fill: MARK, fillOpacity: opacity, stroke: MARK, strokeOpacity: opacity }
            : { stroke: MARK, strokeOpacity: opacity }
        }
        strokeWidth={grab.hot ? 2 : 1}
        pointerEvents="none"
      />
      {grab.props && (
        <path
          data-handle-grab=""
          {...path}
          fill={filled ? "transparent" : "none"}
          stroke="transparent"
          strokeWidth={2 * HANDLE_GRAB}
          pointerEvents={grab.picking ? "none" : filled ? "all" : "stroke"}
          {...grab.props}
        >
          {grab.title}
        </path>
      )}
    </g>
  );
}

/** A few words on the photo, such as what a press there will do, in the
 *  handles' colours; a mark only, taking no pointer. */
export function HandleLabel({ at, text, anchor = "middle" }: HandleLabelProps) {
  return (
    <text
      data-overlay-handle="label"
      x={at.x}
      y={at.y}
      textAnchor={anchor}
      fontSize={LABEL_SIZE}
      strokeWidth={3}
      strokeLinejoin="round"
      style={{ fill: MARK, fillOpacity: STROKE_REST, stroke: HALO, paintOrder: "stroke", userSelect: "none" }}
      pointerEvents="none"
    >
      {text}
    </text>
  );
}
