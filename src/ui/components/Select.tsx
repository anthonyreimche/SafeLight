// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The app's dropdown. A custom listbox that replaces the native <select> so every
// dropdown matches the theme (the native popup can't be styled and ignores the
// app's dark surfaces). Drop-in for `<select value onChange>` with <option>s:
// pass `options`, or `groups` for headed sections (the old <optgroup>). The menu
// is portalled to <body> and fixed-positioned from the trigger rect, so it's
// never clipped by a scroll container and sits above dialogues. It's at least as
// wide as the trigger and grows to fit its longest label up to the menus' shared
// maximum (MENU_MAX_WIDTH_PX); a label that still doesn't fit shows in full on
// hover. Keyboard: open with
// Enter/Space/↑/↓ or by typing, navigate with ↑/↓/Home/End, type to jump
// (repeat a letter to cycle), Enter to choose, Esc to close. Shift+wheel over the closed trigger picks the next or previous
// option, and so does the plain wheel when the dropdownWheelSelect preference
// is on.

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { useSettings } from "@/state/settings-store";
import { pushEscapeHandler } from "@/ui/escape-stack";
import { uiZoom } from "@/ui/frame-point";
import { MENU_MAX_WIDTH_PX, MENU_SURFACE } from "@/ui/floating";
import { createTypeahead, isTypeaheadKey } from "@/ui/typeahead";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectGroup {
  /** Optional heading shown above the group (like <optgroup label>). */
  title?: string;
  items: SelectOption[];
}

export interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  /** Flat options, or use `groups` for headed sections. */
  options?: SelectOption[];
  groups?: SelectGroup[];
  placeholder?: string;
  disabled?: boolean;
  /** Extra classes for the trigger (width, margin, etc.). */
  className?: string;
  style?: CSSProperties;
  ariaLabel?: string;
  title?: string;
}

// `sl-select` is a styling hook for input-styling extensions.
const TRIGGER_CLS =
  "sl-select inline-flex items-center justify-between gap-2 rounded bg-surface-2 px-2 py-1 text-[11px] text-text-primary outline-none cursor-pointer hover:bg-surface-3 focus-visible:ring-1 focus-visible:ring-slider-fill disabled:cursor-default disabled:opacity-45";

function firstEnabled(list: SelectOption[]): number {
  for (let i = 0; i < list.length; i++) if (!list[i].disabled) return i;
  return -1;
}
function lastEnabled(list: SelectOption[]): number {
  for (let i = list.length - 1; i >= 0; i--) if (!list[i].disabled) return i;
  return -1;
}
function step(list: SelectOption[], from: number, dir: number): number {
  if (list.length === 0) return -1;
  let i = from;
  for (let n = 0; n < list.length; n++) {
    i = (i + dir + list.length) % list.length;
    if (!list[i].disabled) return i;
  }
  return from;
}

export function Select({
  value,
  onChange,
  options,
  groups,
  placeholder,
  disabled,
  className = "",
  style,
  ariaLabel,
  title,
}: SelectProps) {
  // Normalize once, defensively: a caller (often an extension's `select`
  // settings field) can hand us a group with missing `items` or a nullish
  // option. A single bad entry must never throw here — a crash during render
  // tears down the subtree and can strand a global listener's effect cleanup,
  // which is how dropdowns/inputs go dead until restart. So drop holes up front.
  const groupList: SelectGroup[] = (groups ?? [{ items: options ?? [] }]).map((g) => ({
    ...g,
    items: (g?.items ?? []).filter((o): o is SelectOption => o != null),
  }));
  const flat: SelectOption[] = groupList.flatMap((g) => g.items);
  const selectedIndex = flat.findIndex((o) => o.value === value);
  // Trigger label is qualified by its group heading (e.g. "Grain · Amount"), so a
  // selection stays unambiguous once the menu is closed; list items stay short.
  let currentLabel = placeholder ?? "";
  for (const g of groupList)
    for (const o of g.items)
      if (o.value === value) currentLabel = g.title ? `${g.title} · ${o.label}` : o.label;

  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [tip, setTip] = useState(-1);
  const [pos, setPos] = useState<{
    side: number;
    leftward: boolean;
    edge: number;
    width: number;
    maxW: number;
    maxH: number;
    up: boolean;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const typeahead = useRef(createTypeahead());
  const baseId = useId();
  const listboxId = `${baseId}-listbox`;

  const place = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    // The trigger rect and window extents are visual px under the <body>
    // UI-scale zoom, while the fixed menu's CSS left/top/bottom/width are
    // layout px (see frame-point.ts) — divide everything into layout px so
    // the menu stays glued to its trigger at any Interface scale.
    const z = uiZoom();
    const r = el.getBoundingClientRect();
    const below = (window.innerHeight - r.bottom) / z;
    const above = r.top / z;
    const up = below < 220 && above > below;
    const maxH = Math.max(120, Math.min(280, (up ? above : below) - 12));
    // Room for the menu's growth to the menus' shared maximum, or the
    // trigger's own width when that is wider: anchored at the trigger's left
    // edge, or at its right edge growing leftward when the window's right side
    // has less room (a trigger in the right panel).
    const width = r.width / z;
    const cap = Math.max(width, MENU_MAX_WIDTH_PX);
    const rightRoom = (window.innerWidth - r.left) / z - 8;
    const leftRoom = r.right / z - 8;
    const leftward = rightRoom < cap && leftRoom > rightRoom;
    setPos({
      side: (leftward ? window.innerWidth - r.right : r.left) / z,
      leftward,
      edge: (up ? window.innerHeight - r.top : r.bottom) / z,
      width,
      maxW: Math.min(cap, leftward ? leftRoom : rightRoom),
      maxH,
      up,
    });
  }, []);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const reposition = () => place();
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
    };
    // Close on Escape via the shared stack, so the menu (most recently opened)
    // closes before any dialogue it lives inside.
    const popEsc = pushEscapeHandler(() => setOpen(false));
    window.addEventListener("scroll", reposition, true);
    window.addEventListener("resize", reposition);
    document.addEventListener("mousedown", onDown, true);
    return () => {
      popEsc();
      window.removeEventListener("scroll", reposition, true);
      window.removeEventListener("resize", reposition);
      document.removeEventListener("mousedown", onDown, true);
    };
  }, [open, place]);

  // Shift+wheel over the closed trigger steps through the options, stopping at
  // the ends; the plain wheel does too when the preference is on. Non-passive
  // and ref-read for the same reasons as Slider's.
  const plainWheel = useSettings((s) => s.dropdownWheelSelect);
  const wheelRef = useRef<(e: WheelEvent) => void>(() => {});
  wheelRef.current = (e: WheelEvent) => {
    if (!(e.shiftKey || plainWheel) || open || disabled) return;
    // Shift turns the wheel horizontal on some systems.
    const delta = e.deltaY || e.deltaX;
    if (delta === 0) return;
    e.preventDefault();
    const dir = delta > 0 ? 1 : -1;
    for (let i = selectedIndex + dir; i >= 0 && i < flat.length; i += dir) {
      if (!flat[i].disabled) {
        onChange(flat[i].value);
        return;
      }
    }
  };

  useEffect(() => {
    const el = triggerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => wheelRef.current(e);
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  useEffect(() => {
    if (!open) return;
    const el = menuRef.current?.querySelector(`[data-idx="${active}"]`);
    (el as HTMLElement | null)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const openMenu = (at = selectedIndex) => {
    if (disabled) return;
    setActive(at >= 0 ? at : firstEnabled(flat));
    setOpen(true);
  };
  const jump = (key: string, from: number) =>
    typeahead.current.match(
      flat.map((o) => o.label),
      key,
      from,
      Date.now(),
      (i) => !flat[i].disabled,
    );
  const choose = (o: SelectOption | undefined) => {
    if (!o || o.disabled) return;
    onChange(o.value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        openMenu();
      } else if (isTypeaheadKey(e)) {
        // Typing on the closed trigger opens it at the match (the ARIA
        // select-only combobox pattern) rather than changing the value unseen.
        e.preventDefault();
        const i = jump(e.key, selectedIndex);
        openMenu(i >= 0 ? i : selectedIndex);
      }
      return;
    }
    // A space mid-prefix ("Dark r…") is part of what is being typed.
    if (isTypeaheadKey(e) && (e.key !== " " || typeahead.current.active())) {
      e.preventDefault();
      const i = jump(e.key, active);
      if (i >= 0) setActive(i);
      return;
    }
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setActive((i) => step(flat, i, 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        setActive((i) => step(flat, i, -1));
        break;
      case "Home":
        e.preventDefault();
        setActive(firstEnabled(flat));
        break;
      case "End":
        e.preventDefault();
        setActive(lastEnabled(flat));
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        choose(flat[active]);
        break;
      case "Escape":
        // Also registered on the escape stack for the app's global handler, but
        // a focused listbox must close on its own key too — the trigger is where
        // the event lands, so don't make it depend on an ancestor being mounted.
        e.preventDefault();
        setOpen(false);
        break;
      case "Tab":
        setOpen(false);
        break;
    }
  };

  let idx = -1;
  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        // The select-only combobox pattern (ARIA 1.2): focus stays on the
        // trigger and the active option is named by aria-activedescendant —
        // which only resolves through aria-controls, since the listbox is
        // portalled out of this subtree. `button` doesn't support
        // aria-activedescendant at all, hence the explicit combobox role.
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={open && active >= 0 ? `${baseId}-opt-${active}` : undefined}
        aria-label={ariaLabel}
        title={title}
        // This custom dropdown is a <button>, not a native <select>, so the
        // global capture-phase shortcut handler doesn't treat it as a text-entry
        // target by default — it would steal the keys this listbox needs (↑/↓,
        // Enter/Space to open, type-ahead letters), especially once an extension
        // binds a bare key. Opt into the keyboard-capture convention so the
        // global handlers defer while the trigger is focused, exactly as they did
        // for the native <select> this replaced. See isEditableTarget().
        data-keyboard-capture=""
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={onKeyDown}
        className={`${TRIGGER_CLS} ${className}`}
        style={style}
      >
        <span className="truncate">{currentLabel}</span>
        <svg width="10" height="10" viewBox="0 0 24 24" className="shrink-0 opacity-60" aria-hidden="true">
          <path
            d="M6 9l6 6 6-6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {open &&
        pos &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            style={{
              position: "fixed",
              left: pos.leftward ? undefined : pos.side,
              right: pos.leftward ? pos.side : undefined,
              top: pos.up ? undefined : pos.edge + 4,
              bottom: pos.up ? pos.edge + 4 : undefined,
              width: "max-content",
              minWidth: pos.width,
              maxWidth: pos.maxW,
              maxHeight: pos.maxH,
              zIndex: 9999,
            }}
            className={`sl-enter-fade overflow-y-auto p-1 ${MENU_SURFACE}`}
          >
            {groupList.map((g, gi) => (
              <div key={gi}>
                {g.title && (
                  <div className="px-2 pb-0.5 pt-1 text-[9px] uppercase tracking-widest text-text-muted">
                    {g.title}
                  </div>
                )}
                {g.items.map((o) => {
                  idx += 1;
                  const i = idx;
                  const sel = o.value === value;
                  const act = i === active;
                  return (
                    <div
                      key={o.value}
                      id={`${baseId}-opt-${i}`}
                      data-idx={i}
                      role="option"
                      aria-selected={sel}
                      aria-disabled={o.disabled || undefined}
                      title={tip === i ? o.label : undefined}
                      onMouseEnter={(e) => {
                        if (!o.disabled) setActive(i);
                        setTip(e.currentTarget.scrollWidth > e.currentTarget.clientWidth ? i : -1);
                      }}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => choose(o)}
                      className={`truncate rounded-sm px-2 py-1 text-[11px] ${
                        o.disabled
                          ? "cursor-default text-text-muted opacity-60"
                          : sel
                            ? "cursor-pointer bg-slider-fill text-on-accent"
                            : act
                              ? "cursor-pointer bg-surface-3 text-text-primary"
                              : "cursor-pointer text-text-primary"
                      }`}
                    >
                      {o.label}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
