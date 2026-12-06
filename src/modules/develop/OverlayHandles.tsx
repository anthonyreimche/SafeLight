// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The handles an on-image tool draws (api.develop.HandleDot, HandleLine,
// HandleRing), inside the <svg> of its overlay, in useDevelopOverlay's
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

/** The events a handle's grab passes on. With `onPointerDown` it takes the
 *  pointer; without it the handle is only a mark. Needs Safelight 3.2.9. */
type OverlayHandleEvents = Pick<
  DOMAttributes<SVGElement>,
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
}

export interface HandleDotProps extends OverlayHandleProps {
  at: OverlayPoint;
}

export interface HandleLineProps extends OverlayHandleProps {
  from: OverlayPoint;
  to: OverlayPoint;
}

export interface HandleRingProps extends OverlayHandleProps {
  /** The ring's centre. */
  at: OverlayPoint;
  /** In px. */
  radius: number;
}

interface Grab {
  /** Under the pointer or `hot`: drawn thicker. */
  hot: boolean;
  /** Hot or selected: drawn at full strength. */
  lit: boolean;
  /** The grab's props, or null for a handle that is only a mark. */
  props: (OverlayHandleEvents & { style: { cursor: string; touchAction: "none" } }) | null;
  picking: boolean;
  title: ReactNode;
}

/** `rest` is the props past a handle's geometry: its events and any data
 *  attributes, which go to the grab. */
function useGrab({ hot, selected, cursor, title, ...rest }: OverlayHandleProps, fallbackCursor: string): Grab {
  const [hovered, setHovered] = useState(false);
  const token = cursor ?? fallbackCursor;
  useCursorStore((s) => s.cursors[token]);
  const picking = usePickDragStore((s) => s.held !== null);
  const isHot = Boolean(hot) || hovered;
  const lit = isHot || Boolean(selected);
  if (!rest.onPointerDown) return { hot: isHot, lit, props: null, picking, title: null };
  const { onPointerEnter, onPointerLeave } = rest;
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
      style: { cursor: resolveCursorCss(token), touchAction: "none" },
    },
  };
}

/** A point to drag, such as a control point or a line's end. */
export function HandleDot({ at, ...props }: HandleDotProps) {
  const grab = useGrab(props, "crop-move");
  return (
    <g data-overlay-handle="dot">
      <circle cx={at.x} cy={at.y} r={DOT_HALO_R} style={{ fill: HALO }} pointerEvents="none" />
      <circle
        cx={at.x}
        cy={at.y}
        r={DOT_R}
        style={{ fill: MARK, fillOpacity: grab.lit ? 1 : DOT_REST }}
        pointerEvents="none"
      />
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
export function HandleLine({ from, to, ...props }: HandleLineProps) {
  const grab = useGrab(props, "crop-move");
  const ends = { x1: from.x, y1: from.y, x2: to.x, y2: to.y };
  return (
    <g data-overlay-handle="line">
      <line {...ends} style={{ stroke: HALO }} strokeWidth={grab.hot ? 4 : 3} strokeLinecap="round" pointerEvents="none" />
      <line
        {...ends}
        style={{ stroke: MARK, strokeOpacity: grab.lit ? 1 : STROKE_REST }}
        strokeWidth={grab.hot ? 2 : 1}
        strokeLinecap="round"
        pointerEvents="none"
      />
      {grab.props && (
        <line
          data-handle-grab=""
          {...ends}
          stroke="transparent"
          strokeWidth={2 * HANDLE_GRAB}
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
export function HandleRing({ at, radius, ...props }: HandleRingProps) {
  const grab = useGrab(props, "crop-resize-ew");
  const ring = { cx: at.x, cy: at.y, r: Math.max(0, radius), fill: "none" };
  return (
    <g data-overlay-handle="ring">
      <circle {...ring} style={{ stroke: HALO }} strokeWidth={grab.hot ? 4 : 3} pointerEvents="none" />
      <circle
        {...ring}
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
