// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Renders every extension-contributed component for a named core UI slot.
// Generic mount point so extensions can inject chrome (e.g. a Library search
// bar) without core knowing what they are. Reactive: appears/disappears as
// extensions load, enable, or disable. `fallback` shows while nothing is in
// the slot.

import { memo, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useT } from "@/i18n";
import { ErrorBoundary } from "@/ui/components/ErrorBoundary";
import { Popover } from "@/ui/components/Popover";
import { boundaryKey } from "./guard";
import { useSlot, type RegisteredSlot } from "./registry";
import type { SlotName } from "./types";
import { StatusButton } from "./ui-kit";

// Slots in a one-line bar, which must not push the bar's own controls (the
// zoom row) out of the window.
const ONE_LINE_SLOTS: ReadonlySet<SlotName> = new Set(["develop-toolbar"]);

function SlotItem({ item: { id, component: C } }: { item: RegisteredSlot }) {
  return (
    <ErrorBoundary key={boundaryKey(id, C)} what={`Slot item "${id}"`} className="text-[11px] text-danger">
      <C />
    </ErrorBoundary>
  );
}

// Memoized: a slot draws again when its own contents change, not with every
// render of the view it sits in (Develop's canvas renders on each slider tick).
export const Slot = memo(function Slot({ name, fallback = null }: { name: SlotName; fallback?: ReactNode }) {
  const items = useSlot(name);
  if (items.length === 0) return <>{fallback}</>;
  if (ONE_LINE_SLOTS.has(name)) return <OneLineSlot items={items} />;
  return (
    <>
      {items.map((item) => (
        <SlotItem key={item.id} item={item} />
      ))}
    </>
  );
});

/** The items on one line that shrinks with the bar. What doesn't fit wraps onto
 *  a second line the row clips, kept from Tab and screen readers, and a "»"
 *  button lists it in a card. Items keep their place on the line, so the hidden
 *  copies stay mounted and are measured again as the bar's room changes. */
function OneLineSlot({ items }: { items: RegisteredSlot[] }) {
  const t = useT();
  const rowRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLSpanElement>(null);
  const [hidden, setHidden] = useState<string[]>([]);
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const measure = () => {
      const cells = Array.from(row.querySelectorAll<HTMLElement>(":scope > [data-slot-item]"));
      const top = cells[0]?.offsetTop ?? 0;
      // An item wider than the whole row stays on the first line and hangs
      // past the row's start (it's right-aligned), so it goes too.
      const next = cells.filter((c) => c.offsetTop > top || c.offsetLeft < 0).map((c) => c.dataset.slotItem ?? "");
      setHidden((was) => (was.length === next.length && was.every((id, i) => id === next[i]) ? was : next));
    };
    measure();
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    resize?.observe(row);
    for (const cell of Array.from(row.children)) resize?.observe(cell);
    window.addEventListener("resize", measure);
    return () => {
      resize?.disconnect();
      window.removeEventListener("resize", measure);
    };
  });

  const overflow = items.filter((item) => hidden.includes(item.id));
  return (
    <>
      <div
        ref={rowRef}
        data-slot-row=""
        className="relative flex h-6 flex-wrap content-start justify-end gap-x-3 overflow-hidden"
        // Inline: a bar's own stylesheet, which outranks utility classes, may
        // keep its other controls from shrinking; this row must still give way.
        style={{ flexShrink: 1, minWidth: 0 }}
      >
        {items.map((item) => {
          const off = hidden.includes(item.id);
          return (
            <span
              key={item.id}
              data-slot-item={item.id}
              aria-hidden={off || undefined}
              inert={off}
              className={off ? "invisible flex h-6 items-center" : "flex h-6 items-center"}
            >
              <SlotItem item={item} />
            </span>
          );
        })}
      </div>
      {overflow.length > 0 && (
        <span ref={moreRef} className="flex items-center">
          <StatusButton
            expanded={open}
            aria-haspopup="dialog"
            aria-label={t("extensions.slot.more")}
            title={t("extensions.slot.more.tooltip", { count: overflow.length })}
            onClick={() => setOpen((o) => !o)}
          >
            »
          </StatusButton>
          <Popover
            open={open}
            onClose={() => setOpen(false)}
            ariaLabel={t("extensions.slot.more")}
            anchor={moreRef}
            placement="top-end"
            width={200}
          >
            <div className="flex flex-col items-start gap-2 text-[10px] text-text-muted">
              {overflow.map((item) => (
                <SlotItem key={item.id} item={item} />
              ))}
            </div>
          </Popover>
        </span>
      )}
    </>
  );
}
