// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The app's one command menu: the panel and its rows (items, group labels,
// dividers and a name field that stands in for an item). The top-bar menus,
// the context menu and the status-bar drop-ups all draw with these, and
// extensions get the rows for their Layout menu sections (registerLayoutMenu).

import { useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { MENU_SURFACE, MENU_WIDTH } from "@/ui/floating";
import { handleMenuKeyDown } from "@/ui/menu-keys";

export interface MenuItemProps {
  /** A setting's or a choice's state, shown as a tick and announced as
   *  checked or not. Leave it out for an action, such as "Manage layouts…". */
  checked?: boolean;
  /** With `checked`: one of a set of choices, announced as a radio item rather
   *  than an on/off setting. Needs Safelight 3.2.12. */
  radio?: boolean;
  /** A small glyph before the label (about 14 px); decorative, so the label
   *  alone names the item. Needs Safelight 3.2.12. */
  icon?: ReactNode;
  /** Highlight in the danger colour, for an item that removes something.
   *  Needs Safelight 3.2.12. */
  danger?: boolean;
  /** Greyed out and skipped by the arrow keys; `title` can say why.
   *  Needs Safelight 3.2.12. */
  disabled?: boolean;
  title?: string;
  /** Muted text at the row's end, such as the item's shortcut. */
  hint?: ReactNode;
  onClick(): void;
  children: ReactNode;
}

export interface MenuPanelProps {
  ref: RefObject<HTMLDivElement | null>;
  /** The menu's accessible name, such as its trigger's label. */
  label?: string;
  /** Where the panel sits, such as `absolute left-0 top-full mt-1`. */
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}

export interface MenuLabelProps {
  /** For a group's `aria-labelledby`. */
  id?: string;
  children: ReactNode;
}

export interface MenuNameFieldProps {
  /** The field's placeholder and its accessible name, such as "Workspace name". */
  placeholder: string;
  /** The text it starts with, such as the current name for a rename. */
  defaultValue?: string;
  /** Called on Enter with the name trimmed; never with an empty one. */
  onSubmit(name: string): void;
  /** Called on Escape, and when focus leaves the field without a save. */
  onCancel(): void;
}

/** The panel of a menu: the shared surface and width, scrolling when it is
 *  taller than its cap, with the arrow keys, Home, End and type-to-jump
 *  walking its enabled items. Opening, closing and focus stay with the owner. */
export function MenuPanel({ ref, label, className = "", style, children }: MenuPanelProps) {
  return (
    <div
      ref={ref}
      role="menu"
      aria-label={label}
      onKeyDown={(e) => handleMenuKeyDown(ref.current, e, "vertical")}
      style={style}
      className={`sl-enter-fade overflow-y-auto overscroll-contain py-1 ${MENU_WIDTH} ${MENU_SURFACE} ${className}`}
    >
      {children}
    </div>
  );
}

const ITEM_HIGHLIGHT =
  "enabled:hover:bg-surface-3 enabled:hover:text-text-primary focus-visible:bg-surface-3 focus-visible:text-text-primary";
const DANGER_HIGHLIGHT =
  "enabled:hover:bg-danger enabled:hover:text-on-danger focus-visible:bg-danger focus-visible:text-on-danger";

/** A row of a menu: a tick column, an optional icon, the label cut with an
 *  ellipsis, and an optional hint at the end. */
export function MenuItem({ checked, radio, icon, danger, disabled, title, hint, onClick, children }: MenuItemProps) {
  return (
    <button
      type="button"
      role={checked === undefined ? "menuitem" : radio ? "menuitemradio" : "menuitemcheckbox"}
      // The tick is the only visual cue for state, so expose it as checked
      // state rather than letting it leak into the accessible name as a "✓".
      aria-checked={checked}
      disabled={disabled}
      onClick={onClick}
      title={title}
      className={`flex w-full items-center gap-2 px-3 py-1 text-left text-[11px] text-text-secondary disabled:cursor-not-allowed disabled:opacity-40 ${
        danger ? DANGER_HIGHLIGHT : ITEM_HIGHLIGHT
      }`}
    >
      <span aria-hidden="true" className="w-3 shrink-0 text-slider-fill">
        {checked ? "✓" : ""}
      </span>
      {icon !== undefined && (
        <span aria-hidden="true" className="flex h-3.5 w-3.5 shrink-0 items-center justify-center">
          {icon}
        </span>
      )}
      <span className="min-w-0 truncate">{children}</span>
      {hint != null && hint !== false && (
        // When the row runs out of room the hint gives way before the label.
        <span className="ml-auto min-w-0 shrink-[4] truncate pl-2 text-text-muted">{hint}</span>
      )}
    </button>
  );
}

/** A heading over a group of menu items. */
export function MenuLabel({ id, children }: MenuLabelProps) {
  return (
    <div
      id={id}
      role="presentation"
      className="px-3 pb-0.5 pt-1.5 text-[9px] uppercase tracking-widest text-text-muted"
    >
      {children}
    </div>
  );
}

/** A divider between groups of menu items. */
export function MenuSeparator() {
  return <div role="separator" className="my-1 border-t border-border-subtle" />;
}

const MENU_ITEMS = '[role^="menuitem"]:not(:disabled)';

/** Runs `settle`, which takes the field away, then puts focus on the item now
 *  in the field's place if the menu is still open and focus went nowhere, so
 *  the menu's keys keep working. */
function refocusMenuAfter(field: HTMLElement, settle: () => void) {
  const menu = field.closest<HTMLElement>('[role="menu"]');
  const before = menu
    ? Array.from(menu.querySelectorAll(MENU_ITEMS)).filter(
        (el) => el.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).length
    : 0;
  settle();
  if (!menu) return;
  setTimeout(() => {
    const lost = !document.activeElement || document.activeElement === document.body;
    if (!lost || !menu.isConnected) return;
    const items = menu.querySelectorAll<HTMLElement>(MENU_ITEMS);
    items[Math.min(before, items.length - 1)]?.focus();
  });
}

/** A text field in place of a menu item, for naming what the item creates. */
export function MenuNameField({ placeholder, defaultValue = "", onSubmit, onCancel }: MenuNameFieldProps) {
  const [draft, setDraft] = useState(defaultValue);
  // The blur that follows a save, as the consumer swaps the field back for its
  // item, must not also cancel.
  const settled = useRef(false);
  return (
    <div className="flex items-center gap-1.5 px-3 py-1">
      <input
        autoFocus
        value={draft}
        placeholder={placeholder}
        aria-label={placeholder}
        spellCheck={false}
        // The app's Escape handler would otherwise close the whole menu.
        data-own-escape=""
        onChange={(e) => {
          settled.current = false;
          setDraft(e.target.value);
        }}
        onKeyDown={(e) => {
          // The menu's own keys (type-to-jump, arrows, Escape, Left/Right to
          // the next menu) would otherwise take the typing.
          e.stopPropagation();
          if (e.key === "Enter") {
            e.preventDefault();
            const name = draft.trim();
            if (!name) return;
            settled.current = true;
            refocusMenuAfter(e.currentTarget, () => onSubmit(name));
          } else if (e.key === "Escape") {
            e.preventDefault();
            settled.current = true;
            refocusMenuAfter(e.currentTarget, onCancel);
          }
        }}
        onBlur={() => {
          if (settled.current) return;
          settled.current = true;
          onCancel();
        }}
        className="min-w-0 flex-1 rounded bg-surface-1 px-1.5 py-0.5 text-[11px] text-text-primary outline-none placeholder:text-text-muted focus:bg-surface-3"
      />
    </div>
  );
}
