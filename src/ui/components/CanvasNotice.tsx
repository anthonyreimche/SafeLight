// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A short word over the Develop canvas about the open photo, such as core's
// note that it uses adjustments from an essential that isn't running.
//
// DevelopStage holds a stack at the top of the surround, and a notice rendered
// anywhere under it is portalled there, so core's and every extension's stand
// one under another instead of over each other, and over a held canvas tool's
// overlay rather than under it. Without a stack (a DevelopCanvas core didn't
// draw), a notice centres itself at the top of what it is rendered in.
//
// React bubbles portal events through the owner tree, so a press on the card
// stops at it: an overlay drawing on pointerdown would otherwise take a press
// on the notice's buttons as its own.

import { createContext, useContext, useState, type ReactNode, type SyntheticEvent } from "react";
import { createPortal } from "react-dom";
import { DismissButton } from "@/ui/components/DismissButton";

/** A button on a canvas notice. Needs Safelight 3.2.9. */
export interface CanvasNoticeAction {
  /** The button's text: a short verb, such as "Turn on". */
  label: string;
  /** Called on a click. The notice stays until whoever renders it stops. */
  run(): void;
  /** The button's tooltip. */
  title?: string;
}

/** Needs Safelight 3.2.9. */
export interface CanvasNoticeProps {
  /** The message: a sentence or two about the open photo. */
  children: ReactNode;
  /** Buttons after the message, in order. */
  actions?: readonly CanvasNoticeAction[];
  /** Puts a × at the end, which calls this. Stop rendering the notice in it. */
  onDismiss?(): void;
  /** `status` (the default) is announced politely; `alert`, for something
   *  that stops the edit being kept, at once. */
  role?: "status" | "alert";
}

const PLACE = "pointer-events-none absolute inset-x-0 top-3 z-10 flex";

const BUTTON = "rounded border border-border px-2 py-0.5 text-[11px] text-text-primary hover:bg-surface-3";

/** `undefined` with no stack above; `null` while the stack's element mounts. */
const StackContext = createContext<HTMLElement | null | undefined>(undefined);

const stop = (e: SyntheticEvent) => e.stopPropagation();

/** The notice card itself, where core places it outside the stack. */
export function CanvasNoticeCard({ children, actions, onDismiss, role = "status" }: CanvasNoticeProps) {
  return (
    <div
      role={role}
      onPointerDown={stop}
      onMouseDown={stop}
      className="pointer-events-auto flex items-center gap-2 rounded border border-border bg-surface-2 px-3 py-1.5 text-[11px] text-text-primary shadow-(--shadow-overlay)"
    >
      <span>{children}</span>
      {actions?.map((a) => (
        <button key={a.label} type="button" title={a.title} className={BUTTON} onClick={a.run}>
          {a.label}
        </button>
      ))}
      {onDismiss && <DismissButton onClick={onDismiss} />}
    </div>
  );
}

/** Gathers the canvas notices rendered in `children` at the top of the
 *  nearest positioned ancestor. */
export function CanvasNoticeStack({ children }: { children: ReactNode }) {
  const [stack, setStack] = useState<HTMLElement | null>(null);
  return (
    <StackContext.Provider value={stack}>
      {children}
      <div ref={setStack} data-canvas-notices="" className={`${PLACE} flex-col items-center gap-1`} />
    </StackContext.Provider>
  );
}

/** A short word about the open photo over the Develop canvas, stacked with
 *  core's own. Needs Safelight 3.2.9. */
export function CanvasNotice(props: CanvasNoticeProps) {
  const stack = useContext(StackContext);
  if (stack === null) return null;
  const card = <CanvasNoticeCard {...props} />;
  if (stack) return createPortal(card, stack);
  return <div className={`${PLACE} justify-center`}>{card}</div>;
}
