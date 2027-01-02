// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The open extension, in a panel over the list's right side, or over all of it.
// The list keeps its place behind, and the arrows step through the list the
// extension was picked from. Esc closes it before it closes the window.

import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { useT } from "@/i18n";
import { pushEscapeHandler } from "@/ui/escape-stack";
import { ChevronButton } from "./ChevronButton";
import { useExtStoreUI } from "./store-ui";

const TYPES_TEXT = "input, textarea, select, [contenteditable=true]";

export function StorePeek({
  name,
  expanded,
  onStep,
  previous,
  next,
  children,
}: {
  name: string;
  expanded: boolean;
  /** The one before and the one after it in its list, where there are. */
  previous: string | null;
  next: string | null;
  onStep: (selected: string) => void;
  children: ReactNode;
}) {
  const t = useT();
  const fullPage = useExtStoreUI((s) => s.fullPage);
  const setFullPage = useExtStoreUI((s) => s.setFullPage);
  const back = useExtStoreUI((s) => s.back);
  const ref = useRef<HTMLElement>(null);

  useEffect(() => pushEscapeHandler(back), [back]);
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    ref.current?.focus({ preventScroll: true });
    return () => {
      // Once the page is gone the body has its focus; anything else took it, such as the search box.
      if (opener?.isConnected && document.activeElement === document.body) opener.focus({ preventScroll: true });
    };
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    const step = e.key === "ArrowLeft" ? previous : e.key === "ArrowRight" ? next : undefined;
    if (step === undefined || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.target instanceof Element && e.target.closest(TYPES_TEXT)) return;
    e.preventDefault();
    if (step !== null) onStep(step);
  };

  return (
    <aside
      ref={ref}
      tabIndex={-1}
      aria-label={name}
      data-own-keys="ArrowLeft ArrowRight"
      // It takes the focus to be read from, not to be acted on.
      style={{ outline: "none" }}
      onKeyDown={onKeyDown}
      className={`sl-enter-fade absolute inset-y-0 right-0 z-20 flex flex-col border-l border-border bg-surface-1 shadow-2xl ${
        fullPage ? "left-0" : expanded ? "w-[28.75rem]" : "w-[21.75rem]"
      }`}
    >
      <div className="flex h-[34px] shrink-0 items-center gap-0.5 border-b border-border-subtle px-1.5 text-[11px]">
        <ChevronButton
          direction="left"
          label={t("store.home.previous")}
          disabled={previous === null}
          onClick={() => previous !== null && onStep(previous)}
        />
        <ChevronButton
          direction="right"
          label={t("store.home.next")}
          disabled={next === null}
          onClick={() => next !== null && onStep(next)}
        />
        <div className="flex-1" />
        <button
          onClick={() => setFullPage(!fullPage)}
          className="px-1 text-text-secondary underline underline-offset-2 hover:text-text-primary"
        >
          {t(fullPage ? "store.detail.beside" : "store.detail.fullPage")}
        </button>
        <button
          onClick={back}
          aria-label={t("common.close")}
          title={t("common.close")}
          className="rounded px-1.5 text-[14px] leading-none text-text-muted hover:text-text-primary"
        >
          ×
        </button>
      </div>
      {children}
    </aside>
  );
}
