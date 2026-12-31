// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Moves the keyboard from one area of the window to the next: the top bar, each
// side of panels, the main view, a floating panel, the status bar. Tab alone
// takes a hundred presses to cross Develop's panels, and hides them all while
// nothing is focused.

import { tabStops } from "@/ui/focus-trap";

const AREA = "[data-focus-area]";

/** Where the focus was in an area it left this way, to go back to. */
const leftAt = new WeakMap<Element, Element>();

/** Focus the next area with something to focus in it, or the previous one for
 *  -1, going round at the ends. It returns to the control last left there, else
 *  goes to the area's first. A modal surface keeps the focus. */
export function focusNextArea(step: 1 | -1): void {
  if (document.querySelector('[aria-modal="true"]')) return;
  const areas = Array.from(document.querySelectorAll(AREA));
  const { activeElement } = document;
  const from = activeElement?.closest(AREA) ?? null;
  if (from && activeElement) leftAt.set(from, activeElement);
  const at = from ? areas.indexOf(from) : step > 0 ? -1 : areas.length;
  for (let i = 1; i <= areas.length; i++) {
    const area = areas[(at + step * i + 2 * areas.length) % areas.length];
    const stops = tabStops(area);
    const target = stops.find((el) => el === leftAt.get(area)) ?? stops[0];
    if (!target) continue;
    target.focus();
    return;
  }
}
