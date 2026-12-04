// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A small card of controls opened from a button, such as a toggle's options in
// the Develop status bar. It wears the menu surface and is portalled to the
// body, placed against its anchor with fixed coordinates, so a panel's clipping
// or transform can't trap it.
//
// A press outside the card and its anchor closes it. The anchor is spared so
// the trigger inside it can toggle the card itself. A press in a menu opened
// from inside the card (a Select's list) is in another portal, outside the card
// in the DOM but inside it in React's tree: the window's capture listener only
// marks a press as a candidate, the card's React capture handler clears it, and
// the window's bubble listener closes on what is left. A candidate an element
// stopped before the bubble listener closes at its release or cancel instead.
//
// React bubbles portal events through the owner tree, so presses and keys stop
// at the card, as Dialog's do: a panel acting on pointerdown or Delete would
// otherwise take them as its own.
//
// z-[170] puts it over floating panels, ModalWindow (100), the banner stack
// (150) and Dialog (160), so it opens from inside a dialogue, and under
// ConfirmDialog (200) and a Select's list, so either can open from inside it.

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
  type SyntheticEvent,
} from "react";
import { createPortal } from "react-dom";
import { pushEscapeHandler } from "@/ui/escape-stack";
import { MENU_SURFACE } from "@/ui/floating";
import { uiZoom } from "@/ui/frame-point";

/** The side of the anchor the card opens on, and the anchor edge it lines up
 *  with: `start` its left edge, `end` its right. */
export type PopoverPlacement = "top-start" | "top-end" | "bottom-start" | "bottom-end";

export interface PopoverProps {
  /** Shows the card while true. */
  open: boolean;
  /** Called on Esc and on a press outside the card and its anchor. */
  onClose: () => void;
  /** The card's accessible name, such as "Focus mask options". */
  ariaLabel: string;
  /** The element the card opens against, usually the wrapper around its
   *  trigger or the trigger itself. A press on it leaves the card to the
   *  trigger's own toggle. Defaults to the element the Popover is rendered
   *  in. */
  anchor?: RefObject<HTMLElement | null>;
  /** Where the card opens; `bottom-start` by default. It flips to the other
   *  side when its own lacks the room, and keeps inside the window's edges. */
  placement?: PopoverPlacement;
  /** The card's width in CSS pixels, 240 by default; never wider than the
   *  window. */
  width?: number;
  children: ReactNode;
}

const GAP = 6;
const MARGIN = 8;

const stop = (e: SyntheticEvent) => e.stopPropagation();

/** A small card of controls opened from a button, on the menu surface, placed
 *  against its anchor. Needs Safelight 3.2.9. */
export function Popover(props: PopoverProps) {
  if (!props.open) return null;
  return <OpenPopover {...props} />;
}

/** Core's own uses of the card beyond a Popover's, such as a combobox's list,
 *  which must leave focus in its field so typing carries on. */
export interface AnchoredCardProps extends PopoverProps {
  role?: "dialog" | "listbox";
  id?: string;
  /** Leaves focus where it is as the card opens and closes, and while it is
   *  pressed: the card takes no focus of its own. */
  keepFocus?: boolean;
  /** As wide as the anchor, in place of `width`. */
  fitAnchor?: boolean;
  /** The card's padding; `p-2` by default. */
  padding?: "p-1" | "p-2";
}

export function AnchoredCard(props: AnchoredCardProps) {
  if (!props.open) return null;
  return <OpenPopover {...props} />;
}

function OpenPopover({
  onClose,
  ariaLabel,
  anchor,
  placement = "bottom-start",
  width = 240,
  children,
  role = "dialog",
  id,
  keepFocus = false,
  fitAnchor = false,
  padding = "p-2",
}: AnchoredCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const markerRef = useRef<HTMLSpanElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const candidate = useRef<Event | null>(null);
  // Read while rendering: a child's autoFocus moves focus before any effect runs.
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null));

  const anchorEl = (): HTMLElement | null => anchor?.current ?? markerRef.current?.parentElement ?? null;

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const place = () => {
      const target = anchorEl();
      if (!target) return;
      // Client rects and window extents are visual px under the <body> zoom;
      // the card's fixed left/top are layout px.
      const z = uiZoom();
      const r = target.getBoundingClientRect();
      if (fitAnchor) card.style.width = `${r.width / z}px`;
      const top = r.top / z;
      const bottom = r.bottom / z;
      const vw = window.innerWidth / z;
      const vh = window.innerHeight / z;
      const w = card.offsetWidth;
      const h = card.offsetHeight;
      const [want, align] = placement.split("-") as ["top" | "bottom", "start" | "end"];
      const above = top - GAP - MARGIN;
      const below = vh - bottom - GAP - MARGIN;
      const side =
        want === "top" ? (h > above && below > above ? "bottom" : "top") : h > below && above > below ? "top" : "bottom";
      const y = side === "top" ? top - GAP - h : bottom + GAP;
      const x = align === "start" ? r.left / z : r.right / z - w;
      card.style.left = `${Math.max(MARGIN, Math.min(x, vw - MARGIN - w))}px`;
      card.style.top = `${Math.max(MARGIN, Math.min(y, vh - MARGIN - h))}px`;
      card.style.maxHeight = `${vh - 2 * MARGIN}px`;
      card.dataset.side = side;
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    resize?.observe(card);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      resize?.disconnect();
    };
    // anchorEl reads refs, which hold the same elements for the card's life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placement, width, fitAnchor]);

  // Runs after effects inside the card, so a control that focuses itself as
  // it mounts keeps the focus.
  useEffect(() => {
    const card = cardRef.current;
    if (!keepFocus && card && !card.contains(document.activeElement)) card.focus();
    const close = () => {
      candidate.current = null;
      onCloseRef.current();
    };
    const onCapture = (e: Event) => {
      candidate.current = null;
      const t = e.target;
      if (!(t instanceof Node) || card?.contains(t) || anchorEl()?.contains(t)) return;
      candidate.current = e;
    };
    const onBubble = (e: Event) => {
      if (candidate.current === e) close();
    };
    const onRelease = () => {
      if (candidate.current) close();
    };
    window.addEventListener("pointerdown", onCapture, true);
    window.addEventListener("pointerdown", onBubble);
    window.addEventListener("pointerup", onRelease, true);
    window.addEventListener("pointercancel", onRelease, true);
    const popEsc = pushEscapeHandler(close);
    return () => {
      window.removeEventListener("pointerdown", onCapture, true);
      window.removeEventListener("pointerdown", onBubble);
      window.removeEventListener("pointerup", onRelease, true);
      window.removeEventListener("pointercancel", onRelease, true);
      popEsc();
      if (keepFocus) return;
      const active = document.activeElement;
      if (active === null || active === document.body || card?.contains(active)) opener?.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      {anchor === undefined && <span ref={markerRef} hidden />}
      {createPortal(
        <div
          ref={cardRef}
          id={id}
          role={role}
          aria-label={ariaLabel}
          tabIndex={keepFocus ? undefined : -1}
          style={{
            position: "fixed",
            left: 0,
            top: 0,
            width: fitAnchor ? undefined : width,
            maxWidth: `calc(100% - ${2 * MARGIN}px)`,
          }}
          className={`sl-enter-fade z-[170] overflow-y-auto ${padding} text-text-primary outline-none ${MENU_SURFACE}`}
          onPointerDownCapture={(e) => {
            if (candidate.current === e.nativeEvent) candidate.current = null;
          }}
          onPointerDown={stop}
          onMouseDown={(e) => {
            if (keepFocus) e.preventDefault();
            e.stopPropagation();
          }}
          onClick={stop}
          onDoubleClick={stop}
          onContextMenu={stop}
          onKeyDown={stop}
        >
          {children}
        </div>,
        document.body,
      )}
    </>
  );
}
