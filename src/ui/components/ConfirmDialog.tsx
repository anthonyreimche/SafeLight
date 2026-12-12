// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// In-app replacement for native window.confirm and window.alert. Native
// confirm/alert suspend the renderer, and Electron can lose the window's focus
// state when the native dialogue closes — keystrokes stop reaching inputs until
// the window is refocused or the app restarts (electron#31917) — so nothing in
// the renderer may call them. Callers await confirmDialog() or alertDialog();
// ConfirmDialogHost, mounted once per window, renders the oldest pending
// request as a lightweight card (the preset rename dialogue's pattern). Requests
// queue FIFO and the promise always resolves — for confirms, cancel, backdrop
// click, and Esc (via the shared escape stack) all resolve false; an alert is
// a one-button notice that resolves however it's dismissed.

import { useEffect, useRef } from "react";
import { create } from "zustand";
import { pushEscapeHandler } from "@/ui/escape-stack";
import { trapTab } from "@/ui/focus-trap";
import { useT } from "@/i18n";
import { useBackdropDismiss } from "./backdrop-dismiss";

export interface ConfirmDialogOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** "danger" paints the confirm button in the destructive red and opens with
   *  Cancel focused — reserve it for actions that destroy data (deleting files,
   *  irreversible removals). */
  variant?: "default" | "danger";
}

export type AlertDialogOptions = Pick<
  ConfirmDialogOptions,
  "title" | "message" | "confirmLabel"
>;

/** One button of a choiceDialog, and the answer it gives. */
export interface DialogChoice<T extends string> {
  value: T;
  label: string;
  /** Paints the button in the destructive red, as confirmDialog's danger
   *  variant does, and opens the dialogue with Cancel focused. Keep it for a
   *  choice that destroys data. Needs Safelight 3.2.10. */
  danger?: boolean;
}

// Each label stays on one line; buttons that don't fit beside each other wrap to
// a row of their own instead.
const BUTTON = "whitespace-nowrap rounded px-3 py-1 text-[11px]";
const PLAIN_BUTTON = `${BUTTON} bg-surface-2 text-text-secondary hover:bg-surface-3`;
const DANGER_BUTTON = `${BUTTON} bg-danger font-medium text-on-danger hover:opacity-90`;
/** A card of three buttons or more is wider, so they fit on one row. */
const CARD_WIDTH = "w-[400px]";
const WIDE_CARD_WIDTH = "w-[460px]";

export interface ChoiceDialogOptions<T extends string> extends Pick<ConfirmDialogOptions, "title" | "message" | "cancelLabel"> {
  /** The buttons after Cancel, in order; the last is the default. */
  choices: readonly DialogChoice<T>[];
}

/** What the confirm button of a confirm or alert answers. */
const CONFIRMED = "confirmed";

interface PendingConfirm extends ConfirmDialogOptions {
  id: number;
  kind: "confirm" | "alert" | "choice";
  choices?: readonly DialogChoice<string>[];
  /** Called with the answer: a choice's value, CONFIRMED, or null when dismissed. */
  resolve: (answer: string | null) => void;
}

const useConfirmQueue = create<{ queue: PendingConfirm[] }>(() => ({ queue: [] }));

let nextId = 0;

export function confirmDialog(options: ConfirmDialogOptions): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    useConfirmQueue.setState((s) => ({
      queue: [
        ...s.queue,
        { ...options, kind: "confirm", id: nextId++, resolve: (answer) => resolve(answer !== null) },
      ],
    }));
  });
}

/** Ask the person to pick one of several answers; null when they cancel. */
export function choiceDialog<T extends string>(options: ChoiceDialogOptions<T>): Promise<T | null> {
  const { choices, ...rest } = options;
  return new Promise<T | null>((resolve) => {
    useConfirmQueue.setState((s) => ({
      queue: [
        ...s.queue,
        {
          ...rest,
          kind: "choice",
          choices,
          id: nextId++,
          resolve: (answer) => resolve(choices.find((c) => c.value === answer)?.value ?? null),
        },
      ],
    }));
  });
}

export function alertDialog(options: AlertDialogOptions): Promise<void> {
  return new Promise<void>((resolve) => {
    useConfirmQueue.setState((s) => ({
      queue: [
        ...s.queue,
        { ...options, kind: "alert", id: nextId++, resolve: () => resolve() },
      ],
    }));
  });
}

/** True from the moment confirmDialog()/alertDialog() is called until its
 *  answer, before the card has even mounted. A native dialogue froze every key
 *  handler in the window; this card doesn't, so global shortcuts consult this
 *  and stand down. Not the Preferences shortcuts-suspended flag: that one is a
 *  single boolean, and a confirm opening over Preferences would clobber it. */
export function isDialogOpen(): boolean {
  return useConfirmQueue.getState().queue.length > 0;
}

function settle(request: PendingConfirm, answer: string | null): void {
  useConfirmQueue.setState((s) => ({ queue: s.queue.filter((q) => q !== request) }));
  request.resolve(answer);
}

export function ConfirmDialogHost() {
  const request = useConfirmQueue((s) => s.queue[0] ?? null);
  if (!request) return null;
  // Keyed by request so each queued confirm mounts fresh (focus + Esc handler).
  return <ConfirmCard key={request.id} request={request} />;
}

function ConfirmCard({ request }: { request: PendingConfirm }) {
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  // Focus the affirmative button (Enter confirms, like native confirm), or Cancel
  // for a destructive one so a stray Enter destroys nothing, and hand focus back
  // to wherever it was once the card closes.
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    (cancelRef.current ?? confirmRef.current)?.focus();
    const off = pushEscapeHandler(() => settle(request, null));
    return () => {
      off();
      prev?.focus?.();
    };
  }, [request]);

  const cardRef = useRef<HTMLDivElement>(null);
  const backdrop = useBackdropDismiss(() => settle(request, null));
  const titleId = `confirm-title-${request.id}`;
  const messageId = `confirm-message-${request.id}`;
  const isAlert = request.kind === "alert";
  const buttons = (isAlert ? 0 : 1) + (request.choices?.length ?? 1);
  const t = useT();
  return (
    // z above ModalWindow's z-[100] backdrop: confirms may open over the
    // Extensions/Preferences windows.
    <div
      className="sl-enter-dim fixed inset-0 z-[200] flex items-center justify-center bg-scrim"
      {...backdrop}
    >
      <div
        ref={cardRef}
        // Esc also closes from the card itself: a confirm may open over a
        // dialogue that has paused the app shortcuts, and with them the global
        // handler that drains the escape stack.
        onKeyDown={(e) => {
          trapTab(e, cardRef.current);
          if (e.key === "Escape" && !e.defaultPrevented) {
            e.preventDefault();
            settle(request, null);
          }
        }}
        role={isAlert ? "alertdialog" : "dialog"}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={messageId}
        // Held to the window: a long message scrolls between the title and the
        // buttons, which stay in view.
        className={`sl-enter-pop flex max-h-[90%] ${buttons > 2 ? WIDE_CARD_WIDTH : CARD_WIDTH} max-w-[90%] flex-col rounded-lg border border-border bg-surface-1 shadow-(--shadow-menu)`}
      >
        <div className="shrink-0 px-3 pt-3 pb-2">
          <div
            id={titleId}
            className="text-[10px] uppercase tracking-widest text-text-muted"
          >
            {request.title}
          </div>
        </div>
        {/* pre-line: single newlines carry list structure (e.g. per-file
            failure reports); blank lines still split real paragraphs. */}
        <div data-dialog-body className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
          <div id={messageId} className="space-y-2">
            {request.message.split(/\n{2,}/).map((paragraph, i) => (
              <p
                key={i}
                className="whitespace-pre-line text-[12px] leading-relaxed text-text-primary"
              >
                {paragraph}
              </p>
            ))}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-border p-3">
          {!isAlert && (
            <button
              ref={request.variant === "danger" || request.choices?.some((c) => c.danger) ? cancelRef : undefined}
              className={PLAIN_BUTTON}
              onClick={() => settle(request, null)}
            >
              {request.cancelLabel ?? t("common.cancel")}
            </button>
          )}
          {request.choices?.slice(0, -1).map((choice) => (
            <button
              key={choice.value}
              className={choice.danger ? DANGER_BUTTON : PLAIN_BUTTON}
              onClick={() => settle(request, choice.value)}
            >
              {choice.label}
            </button>
          ))}
          <button
            ref={confirmRef}
            className={
              request.variant === "danger" || request.choices?.at(-1)?.danger
                ? DANGER_BUTTON
                : `${BUTTON} bg-slider-fill font-medium text-on-accent hover:opacity-90`
            }
            onClick={() => settle(request, request.choices?.at(-1)?.value ?? CONFIRMED)}
          >
            {request.choices?.at(-1)?.label ?? request.confirmLabel ?? t("common.ok")}
          </button>
        </div>
      </div>
    </div>
  );
}
