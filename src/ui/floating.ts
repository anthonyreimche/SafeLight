// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

/** The surface every floating menu shares: the top-bar menus, the context
 *  menu, a Select's list and the status-bar popovers. Rows inside it highlight
 *  with surface-3; inside `p-1` padding they take `rounded-sm`, the menu's
 *  radius less the padding, so their corners run parallel to its own. */
export const MENU_SURFACE = "rounded-md border border-border bg-surface-2 shadow-(--shadow-menu)";

/** The widest a dropdown list grows to fit its rows, in layout px (24rem). */
export const MENU_MAX_WIDTH_PX = 384;

/** The width every command menu shares: at least 14rem, else as wide as its
 *  widest row, up to MENU_MAX_WIDTH_PX and never past the window's edge. A
 *  Select keeps its trigger's width as the minimum instead. */
export const MENU_WIDTH = "w-max min-w-56 max-w-[min(24rem,calc(100vw/var(--sl-ui-scale,1)_-_2rem))]";
