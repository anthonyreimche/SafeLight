// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Keeps Tab inside a modal surface, per WCAG 2.4.3 (focus order) / modal focus
// containment: Tab from the last tab stop wraps to the first, Shift+Tab from
// the first wraps to the last. Focus on something inside that isn't a tab stop
// (a step heading, the container itself) moves to the nearest tab stop in the
// direction of travel, since the browser would otherwise step out of the
// surface from it. With no tab stops at all, Tab does nothing.

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

const follows = (el: Node, from: Node): boolean =>
  (from.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

/** The controls Tab stops at in `container`, in order. Ones that aren't laid out
 *  (display:none, collapsed) are left out, since focusing them would lose the
 *  user, and so are a radio group's or a grid's other items (tabindex -1). */
export const tabStops = (container: ParentNode): HTMLElement[] =>
  Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => el.tabIndex >= 0 && el.getClientRects().length > 0,
  );

export function trapTab(
  e: Pick<KeyboardEvent, "key" | "shiftKey" | "preventDefault">,
  container: HTMLElement | null,
): void {
  if (e.key !== "Tab" || !container) return;
  const items = tabStops(container);
  if (items.length === 0) {
    e.preventDefault();
    return;
  }
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  const atStop = items.some((el) => el === active);
  if (active && !atStop && container.contains(active)) {
    e.preventDefault();
    const next = e.shiftKey
      ? (items.findLast((el) => follows(active, el)) ?? last)
      : (items.find((el) => follows(el, active)) ?? first);
    next.focus();
  } else if (e.shiftKey && active === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && active === last) {
    e.preventDefault();
    first.focus();
  }
}
