// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Keeps the keyboard's place when a panel's header is redrawn somewhere else or
// taken away: without it the focus drops to the page and Tab starts over.

import { flushSync } from "react-dom";
import { closeDockPanel } from "./actions";
import { useDockStore } from "./store";

function focusHeader(id: string) {
  const titles = Array.from(document.querySelectorAll<HTMLElement>("[data-panel-title]"));
  titles.find((el) => el.dataset.panelTitle === id)?.focus();
}

/** Run what redraws panel `id`'s header, and focus the header where it lands. */
export function keepHeaderFocus(id: string, act: () => void): void {
  flushSync(act);
  focusHeader(id);
}

/** Close panel `id` and focus the header that takes its place in the rail, or
 *  the one before it. */
export function closeWithFocus(id: string): void {
  const panels = useDockStore.getState().rails.find((r) => r.panels.includes(id))?.panels ?? [];
  const at = panels.indexOf(id);
  const next = panels[at + 1] ?? panels[at - 1];
  flushSync(() => closeDockPanel(id));
  if (next) focusHeader(next);
}
