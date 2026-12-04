// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Shell for the small single-purpose dialogues (rename, copy settings): a centred
// card over a dimmed backdrop that closes on a press outside the card. ModalWindow
// is the draggable, titled window; this is its lightweight sibling with the same
// modal contract — named by its title or the caller's heading, focus moved in on
// open and handed back on close, Tab kept inside, Esc closes, Enter runs onSubmit.
//
// Portalled to the body so a transformed ancestor (a centred floating panel, a
// window's opening animation) can't become the fixed backdrop's containing
// block. React still bubbles portal events through the owner tree, so presses
// and key presses stop at the backdrop: a host panel acting on pointerdown,
// a double-click or Delete would otherwise take them as its own. Releases go
// on, for window listeners ending a drag or a held key.
//
// App shortcuts stand down while it is up. Their capture-phase listeners
// would otherwise rate, flag or remove the selection behind it, since a
// focused checkbox or button isn't a text field they defer to. Paused, they
// no longer drain the escape stack either, so Esc is handled here.

import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode, type SyntheticEvent } from "react";
import { createPortal } from "react-dom";
import { useBackdropDismiss } from "./backdrop-dismiss";
import { suspendShortcuts } from "@/state/keybindings-store";
import { trapTab } from "@/ui/focus-trap";

interface DialogCommonProps {
  /** Called on Esc, a press outside the card (unless `dismissOnBackdrop` is
   *  false) and wherever you close it yourself, such as a Cancel button. */
  onClose: () => void;
  /** The dialogue's main action, run by Enter unless a button, an open
   *  dropdown or a multi-line field has the key. A closed dropdown leaves it. */
  onSubmit?: () => void;
  /** Classes added to the card, a column of the title, the body and the footer. */
  className?: string;
  /** The card's width in CSS pixels, 360 by default; never wider than 90% of
   *  the window. */
  width?: number;
  /** The buttons under the body, at its right and behind a divider, as core's
   *  dialogues set Cancel and their main action. */
  footer?: ReactNode;
  /** False keeps the dialogue open on a press outside the card, for one whose
   *  work a stray click shouldn't throw away; Esc and your own buttons still
   *  close it. True by default. */
  dismissOnBackdrop?: boolean;
  children: ReactNode;
}

/** Core's dialogue card. Give a `title`, set as core's dialogue headings are
 *  and naming the dialogue, with the body under it scrolling when it runs
 *  taller than the window; or lay the card out yourself and name it with
 *  `labelledBy`, the id of your own visible heading. */
export type DialogProps = DialogCommonProps &
  ({ title: ReactNode; labelledBy?: undefined } | { title?: undefined; labelledBy: string });

const CARD =
  "flex max-h-[80%] max-w-[90%] flex-col rounded-lg border border-border bg-surface-1 shadow-(--shadow-menu)";

const stop = (e: SyntheticEvent) => e.stopPropagation();

export function Dialog({
  title,
  labelledBy,
  onClose,
  onSubmit,
  className,
  width = 360,
  footer,
  dismissOnBackdrop = true,
  children,
}: DialogProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const backdrop = useBackdropDismiss(onClose);

  // Runs before the caller's own effects, so a caller that focuses a field
  // still wins over the card itself.
  useEffect(() => {
    const prev = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const releaseShortcuts = suspendShortcuts();
    const box = boxRef.current;
    if (box && !box.contains(document.activeElement)) box.focus();
    return () => {
      releaseShortcuts();
      prev?.focus();
    };
  }, []);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    trapTab(e, boxRef.current);
    // A control that took the key itself (an open menu closing) has it.
    if (e.defaultPrevented) return;
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "Enter" && onSubmit && !keepsEnter(e.target)) {
      e.preventDefault();
      onSubmit();
    }
  };

  // A closed dropdown would open on Enter. In a dialogue Enter is the main
  // action, as on a desktop dialogue's default button; Space and ↑/↓ open it.
  // Taken before the dropdown sees it, so the menu stays shut.
  const onKeyDownCapture = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Enter" || !onSubmit || !isClosedDropdown(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
    onSubmit();
  };

  // A press on the backdrop leaves focus in the card, so Esc still reaches it
  // when the press doesn't close it.
  const onBackdropMouseDown = (e: SyntheticEvent) => {
    e.stopPropagation();
    if (e.target === e.currentTarget) e.preventDefault();
  };

  return createPortal(
    <div
      className="sl-enter-dim fixed inset-0 z-[160] flex items-center justify-center bg-scrim"
      onPointerDown={(e) => {
        e.stopPropagation();
        if (dismissOnBackdrop) backdrop.onPointerDown(e);
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (dismissOnBackdrop) backdrop.onClick(e);
      }}
      onMouseDown={onBackdropMouseDown}
      onDoubleClick={stop}
      onContextMenu={stop}
      onKeyDown={stop}
    >
      <div
        ref={boxRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title === undefined ? labelledBy : titleId}
        tabIndex={-1}
        onKeyDownCapture={onKeyDownCapture}
        onKeyDown={onKeyDown}
        style={{ width }}
        className={`sl-enter-pop ${CARD} ${className ?? ""} outline-none`}
      >
        {title === undefined ? (
          children
        ) : (
          <>
            <div id={titleId} className="px-3 pt-3 text-[10px] uppercase tracking-widest text-text-muted">
              {title}
            </div>
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 pb-3 pt-2">{children}</div>
          </>
        )}
        {footer !== undefined && (
          <div className="flex shrink-0 justify-end gap-2 border-t border-border p-3">{footer}</div>
        )}
      </div>
    </div>,
    document.body,
  );
}

function keepsEnter(target: EventTarget): boolean {
  return (
    target instanceof HTMLButtonElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.getAttribute("role") === "button")
  );
}

function isClosedDropdown(target: EventTarget): boolean {
  return (
    target instanceof HTMLElement &&
    target.getAttribute("role") === "combobox" &&
    target.getAttribute("aria-expanded") === "false"
  );
}
