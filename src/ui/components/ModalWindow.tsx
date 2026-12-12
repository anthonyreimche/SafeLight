// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Shared chrome for the app's window-style pop-ups (Preferences, Extensions,
// and any future "window" dialogue): a dimmed backdrop that closes on outside
// click, a centred surface, and a titlebar you can drag the whole window by.
// Centralized so every such window behaves identically — drag, edge and corner
// resizing, close, and (for callers that opt in) maximize/restore.
// (The small single-purpose confirm dialogues — preset rename/delete, lens picker
// — are a separate lightweight pattern and intentionally don't use this.)

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { getSettings, updateSettings, useSettings, type WindowSize } from "@/state/settings-store";
import { trapTab } from "@/ui/focus-trap";
import { useT } from "@/i18n";

interface ModalWindowProps {
  title: string;
  onClose: () => void;
  /** Extra controls shown right-aligned in the titlebar, before the close × —
   *  e.g. a search box. */
  titlebar?: ReactNode;
  /** Override the surface box classes (size/border/etc). Defaults to the
   *  standard 960×640 window. Ignored while maximized. */
  boxClassName?: string;
  /** Fill the app below its top bar instead of floating centred. Only
   *  meaningful with onToggleMaximize; the caller owns (and may persist) the
   *  state. */
  maximized?: boolean;
  /** Shows a Maximize/Restore button beside the close × and makes a titlebar
   *  double-click toggle, like a desktop window. */
  onToggleMaximize?: () => void;
  /** Remembers the size the window is resized to under this key in
   *  settings.windowSizes, so it reopens at it. Without one it opens at its
   *  usual size each time. */
  sizeKey?: string;
  children: ReactNode;
}

const DEFAULT_BOX =
  "flex h-[640px] max-h-[90%] w-[960px] max-w-[94%] flex-col overflow-hidden rounded-lg border border-border bg-surface-1 shadow-2xl";

const MAXIMIZED_BOX = "absolute inset-x-0 bottom-0 flex flex-col overflow-hidden bg-surface-1";

// Layout height of the titlebar (its h-[38px] class).
const TITLEBAR_PX = 38;

// Layout height of the app's top bar (TopBar's, and the welcome screens', h-[38px]).
// A maximized window starts below it, so the top bar stays the OS title bar with
// the native window controls beside it, apart from the window's own Restore and ×.
const TOP_BAR_PX = 38;

// The smallest a window can be resized to, in layout px.
const MIN_WIDTH = 360;
const MIN_HEIGHT = 240;

// How far the resize handles reach outside the box, in layout px. The box clips
// with this much margin instead of hiding its overflow, so the handles stay off
// its scrollbars and titlebar.
const HANDLE_REACH_PX = 6;

type Edge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

// Strips along each side and squares at the corners; corners come last so they
// sit on top.
const HANDLES: { edge: Edge; className: string }[] = [
  { edge: "n", className: "inset-x-2 -top-1.5 h-2 cursor-ns-resize" },
  { edge: "s", className: "inset-x-2 -bottom-1.5 h-2 cursor-ns-resize" },
  { edge: "w", className: "inset-y-2 -left-1.5 w-2 cursor-ew-resize" },
  { edge: "e", className: "inset-y-2 -right-1.5 w-2 cursor-ew-resize" },
  { edge: "nw", className: "-left-1.5 -top-1.5 h-3.5 w-3.5 cursor-nwse-resize" },
  { edge: "se", className: "-bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize" },
  { edge: "ne", className: "-right-1.5 -top-1.5 h-3.5 w-3.5 cursor-nesw-resize" },
  { edge: "sw", className: "-bottom-1.5 -left-1.5 h-3.5 w-3.5 cursor-nesw-resize" },
];

const isControl = (target: EventTarget) =>
  !!(target as HTMLElement).closest("input,button,a,select,textarea");

// Diagonal arrows: outward to maximize, inward to restore.
function MaximizeIcon({ maximized }: { maximized: boolean }) {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {maximized ? (
        <path d="M10.5 1.5 7 5M7 2v3h3M1.5 10.5 5 7M2 7h3v3" />
      ) : (
        <path d="M7 5l3.5-3.5M7.5 1.5h3v3M5 7l-3.5 3.5M1.5 7.5v3h3" />
      )}
    </svg>
  );
}

export function ModalWindow({
  title,
  onClose,
  titlebar,
  boxClassName,
  maximized = false,
  onToggleMaximize,
  sizeKey,
  children,
}: ModalWindowProps) {
  // Drag-to-move by the titlebar. `pos` is an offset from the centred resting
  // position. The component mounts fresh each time it opens (callers render it
  // only while open), so it always starts centred — no reset needed. clientX/Y
  // are visual px under the <body> UI-scale zoom while `transform: translate` is
  // layout px, so divide deltas by uiScale to track the pointer 1:1 (mirrors
  // frame-point.ts).
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const moveRef = useRef<{
    sx: number;
    sy: number;
    bx: number;
    by: number;
    rect: DOMRect;
  } | null>(null);
  // A maximized window has nowhere to move; the offset is kept for Restore.
  const onTitleDown = (e: React.PointerEvent) => {
    // Leave interactive titlebar controls (search box, close ×) to themselves.
    if (maximized || isControl(e.target) || !boxRef.current) return;
    e.preventDefault();
    const rect = boxRef.current.getBoundingClientRect();
    moveRef.current = { sx: e.clientX, sy: e.clientY, bx: pos.x, by: pos.y, rect };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  };
  // The titlebar is the only handle, so the drag stops (in visual px, like the
  // rect) before any of it leaves the viewport; left and top win when the box
  // is bigger than the window.
  const onTitleMove = (e: React.PointerEvent) => {
    const m = moveRef.current;
    if (!m) return;
    const z = getSettings().uiScale || 1;
    const { left, right, top } = m.rect;
    const dx = Math.max(-left, Math.min(window.innerWidth - right, e.clientX - m.sx));
    const dy = Math.max(-top, Math.min(window.innerHeight - TITLEBAR_PX * z - top, e.clientY - m.sy));
    setPos({ x: m.bx + dx / z, y: m.by + dy / z });
  };
  const onTitleUp = (e: React.PointerEvent) => {
    if (!moveRef.current) return;
    moveRef.current = null;
    (e.currentTarget as Element).releasePointerCapture(e.pointerId);
  };
  // The browser has already dropped the capture by the time pointercancel
  // fires, so only the drag state needs clearing — without this the window
  // keeps following a button-less pointer until the next click.
  const onTitleCancel = () => {
    moveRef.current = null;
  };

  // Resizing by an edge or corner. Each side of `size` is unset until it is
  // first resized, so the caller's box classes (a content-fitted height, say)
  // size it until then. The box is centred plus `pos`, so `pos` moves by half
  // the growth to keep the opposite edge still. Like the drag, the edges stop at
  // the viewport, worked in visual px and stored in layout px. A set side swaps
  // the caller's cap for the whole backdrop, so the drawn size is the stored one
  // until the app window shrinks under it. With a sizeKey the size starts from
  // the one remembered and is remembered again when a resize ends; a
  // double-click on an edge forgets it.
  const [size, setSize] = useState<WindowSize>(() =>
    sizeKey === undefined ? {} : (getSettings().windowSizes[sizeKey] ?? {}),
  );
  const resizeRef = useRef<{
    edge: Edge;
    sx: number;
    sy: number;
    bx: number;
    by: number;
    rect: DOMRect;
    size: WindowSize;
  } | null>(null);
  const remember = (next: WindowSize | undefined) => {
    if (sizeKey === undefined) return;
    const { [sizeKey]: _old, ...others } = getSettings().windowSizes;
    updateSettings({ windowSizes: next ? { ...others, [sizeKey]: next } : others });
  };
  const onResizeDown = (edge: Edge) => (e: React.PointerEvent) => {
    if (!boxRef.current) return;
    e.preventDefault();
    const rect = boxRef.current.getBoundingClientRect();
    resizeRef.current = { edge, sx: e.clientX, sy: e.clientY, bx: pos.x, by: pos.y, rect, size };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  };
  const onResizeMove = (e: React.PointerEvent) => {
    const r = resizeRef.current;
    if (!r) return;
    const z = getSettings().uiScale || 1;
    const dx = e.clientX - r.sx;
    const dy = e.clientY - r.sy;
    let { left, right, top, bottom } = r.rect;
    if (r.edge.includes("e")) right = Math.max(left + MIN_WIDTH * z, Math.min(window.innerWidth, right + dx));
    if (r.edge.includes("w")) left = Math.min(right - MIN_WIDTH * z, Math.max(0, left + dx));
    if (r.edge.includes("s")) bottom = Math.max(top + MIN_HEIGHT * z, Math.min(window.innerHeight, bottom + dy));
    if (r.edge.includes("n")) top = Math.min(bottom - MIN_HEIGHT * z, Math.max(0, top + dy));
    r.size = {
      width: /[ew]/.test(r.edge) ? (right - left) / z : r.size.width,
      height: /[ns]/.test(r.edge) ? (bottom - top) / z : r.size.height,
    };
    setSize(r.size);
    setPos({
      x: r.bx + (left + right - r.rect.left - r.rect.right) / 2 / z,
      y: r.by + (top + bottom - r.rect.top - r.rect.bottom) / 2 / z,
    });
  };
  const endResize = () => {
    const r = resizeRef.current;
    if (!r) return false;
    resizeRef.current = null;
    if (r.size.width !== undefined || r.size.height !== undefined) remember(r.size);
    return true;
  };
  const onResizeUp = (e: React.PointerEvent) => {
    if (endResize()) (e.currentTarget as Element).releasePointerCapture(e.pointerId);
  };
  const onResizeReset = () => {
    setSize({});
    remember(undefined);
  };

  // Backdrop dim is user-tunable (Interface › Background dimming). 0 leaves the
  // app fully visible behind the window; the backdrop still catches the
  // outside-click-to-close because it's painted (transparent black), not absent.
  const dim = useSettings((s) => s.windowDim);

  // Accessible dialogue: name it by its titlebar, move focus in on open, trap Tab
  // inside while open, and restore focus to the trigger on close (WCAG 2.4.3 /
  // 2.1.2). Esc is handled by callers via the escape stack, not here.
  const titleId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const box = boxRef.current;
    // Respect any child autoFocus (e.g. a search box); only pull focus to the
    // dialogue itself when nothing inside has claimed it.
    if (box && !box.contains(document.activeElement)) box.focus();
    return () => prev?.focus?.();
  }, []);
  const onBoxKeyDown = (e: React.KeyboardEvent) => trapTab(e, boxRef.current);
  const t = useT();

  return (
    <div
      className="sl-enter-dim fixed inset-0 z-[100] flex items-center justify-center"
      style={{ backgroundColor: `rgba(0, 0, 0, ${dim})` }}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={boxRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={onBoxKeyDown}
        data-maximized={maximized || undefined}
        className={`sl-enter-pop ${maximized ? MAXIMIZED_BOX : `relative ${boxClassName ?? DEFAULT_BOX}`} outline-none`}
        style={
          maximized
            ? { top: TOP_BAR_PX }
            : {
                transform: pos.x || pos.y ? `translate(${pos.x}px, ${pos.y}px)` : undefined,
                overflow: "clip",
                overflowClipMargin: HANDLE_REACH_PX,
                ...(size.width === undefined ? {} : { width: size.width, maxWidth: "100%" }),
                ...(size.height === undefined ? {} : { height: size.height, maxHeight: "100%" }),
              }
        }
      >
        {!maximized &&
          HANDLES.map(({ edge, className }) => (
            <div
              key={edge}
              data-resize={edge}
              aria-hidden="true"
              className={`absolute z-10 touch-none ${className}`}
              onPointerDown={onResizeDown(edge)}
              onPointerMove={onResizeMove}
              onPointerUp={onResizeUp}
              onPointerCancel={endResize}
              onDoubleClick={onResizeReset}
            />
          ))}
        <div
          className={`flex h-[38px] shrink-0 touch-none select-none items-center gap-3 border-b border-border bg-surface-2 px-3 ${
            maximized ? "" : "cursor-move"
          }`}
          onPointerDown={onTitleDown}
          onPointerMove={onTitleMove}
          onPointerUp={onTitleUp}
          onPointerCancel={onTitleCancel}
          onDoubleClick={(e) => {
            if (onToggleMaximize && !isControl(e.target)) onToggleMaximize();
          }}
        >
          <span
            id={titleId}
            className="text-[11px] font-semibold uppercase tracking-widest text-text-secondary"
          >
            {title}
          </span>
          <div className="ml-auto flex items-center gap-3">
            {titlebar}
            {onToggleMaximize && (
              <button
                type="button"
                onClick={onToggleMaximize}
                aria-label={t(maximized ? "common.restore" : "common.maximize")}
                title={t(maximized ? "dialogs.window.restore.tooltip" : "common.maximize")}
                className="flex h-5 w-5 items-center justify-center rounded text-text-muted hover:text-text-primary"
              >
                <MaximizeIcon maximized={maximized} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={t("common.close")}
              className="rounded px-1.5 text-[14px] leading-none text-text-muted hover:text-text-primary"
            >
              ×
            </button>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}
