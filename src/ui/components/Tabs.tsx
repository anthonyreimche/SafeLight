// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useRef } from "react";
import type { KeyboardEvent } from "react";
import type { TabsProps } from "@/extensions/api/components";

export type { TabOption, TabsProps } from "@/extensions/api/components";

export function Tabs({ value, onChange, tabs, ariaLabel, right }: TabsProps) {
  const listRef = useRef<HTMLDivElement>(null);

  const choose = (index: number) => {
    const tab = tabs[index];
    if (!tab) return;
    listRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[index]?.focus();
    if (tab.value !== value) onChange(tab.value);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const at = tabs.findIndex((t) => t.value === value);
    const n = tabs.length;
    const next =
      e.key === "ArrowRight" ? (at + 1) % n : e.key === "ArrowLeft" ? (at - 1 + n) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : null;
    if (next === null || n === 0) return;
    e.preventDefault();
    choose(next);
  };

  return (
    <div className="sl-tabs flex min-w-0 shrink-0 items-center gap-0.5 border-b border-border-subtle px-1">
      <div
        ref={listRef}
        role="tablist"
        aria-label={ariaLabel}
        className="flex min-w-0 flex-1 flex-wrap items-center gap-0.5"
        onKeyDown={onKeyDown}
      >
        {tabs.map((t) => {
          const chosen = t.value === value;
          return (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={chosen}
              tabIndex={chosen ? 0 : -1}
              title={t.title}
              onClick={() => {
                if (!chosen) onChange(t.value);
              }}
              className={`sl-tab relative shrink-0 whitespace-nowrap px-2.5 py-1.5 text-[11px] tracking-wide transition-colors ${
                chosen ? "text-text-primary" : "text-text-muted hover:text-text-secondary"
              }`}
            >
              {t.label}
              {chosen && (
                <span
                  aria-hidden="true"
                  data-tab-indicator=""
                  className="pointer-events-none absolute inset-x-1.5 -bottom-px h-0.5 rounded bg-slider-fill"
                />
              )}
            </button>
          );
        })}
      </div>
      {right != null && <div className="flex shrink-0 items-center">{right}</div>}
    </div>
  );
}
