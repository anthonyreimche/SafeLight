// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Keeps a panel in view as it expands in a side column that scrolls.

import { getSettings } from "@/state/settings-store";
import { uiZoom } from "@/ui/frame-point";

/** Long enough for the body to fold open and fill in, short enough that a panel
 *  changing height later on doesn't move the column. */
const FOLLOW_MS = 500;

let stopFollowing: (() => void) | null = null;

/** Scroll `id`'s column so the panel is in view below the pinned ones: all of
 *  it when it fits, otherwise with its header at the top. The column is followed
 *  until the body has opened, or until the person scrolls or presses in it. */
export function revealPanel(id: string): void {
  stopFollowing?.();
  const panel = Array.from(document.querySelectorAll<HTMLElement>("[data-dock-panel]")).find(
    (el) => el.dataset.dockPanel === id,
  );
  const column = panel?.parentElement;
  if (!panel || !column || typeof ResizeObserver === "undefined") return;

  // Reports the panel's first size too, once the column is laid out with it expanded.
  const observer = new ResizeObserver(() => scrollIntoColumn(panel, column));
  const stop = () => {
    observer.disconnect();
    clearTimeout(timer);
    column.removeEventListener("wheel", stop);
    column.removeEventListener("pointerdown", stop);
    stopFollowing = null;
  };
  const timer = setTimeout(stop, FOLLOW_MS);
  column.addEventListener("wheel", stop, { passive: true });
  column.addEventListener("pointerdown", stop);
  observer.observe(panel);
  stopFollowing = stop;
}

function scrollIntoColumn(panel: HTMLElement, column: HTMLElement): void {
  if (!("dockScrolls" in column.dataset)) return;
  // Rects are in visual px, scrollTop in layout px.
  const zoom = uiZoom();
  const view = column.getBoundingClientRect();
  const rect = panel.getBoundingClientRect();
  const pinned = pinnedBefore(panel);
  const covered = Math.max(view.top, ...pinned.map((el) => el.getBoundingClientRect().bottom));
  const hidden = (covered - rect.top) / zoom;
  // The pinned panels stack to this height once they all stick, as DockHost stacks them.
  const pinnedHeight = pinned.reduce((sum, el) => sum + el.offsetHeight, 0);
  const room = Math.max(0, (rect.top - view.top) / zoom - pinnedHeight);
  const cutOff = (rect.bottom - view.bottom) / zoom;
  // Under a pixel is rounding in the layout, not a panel out of view.
  if (hidden >= 1) column.scrollTop -= hidden;
  else if (cutOff >= 1) column.scrollTop += Math.min(cutOff, room);
}

function pinnedBefore(panel: HTMLElement): HTMLElement[] {
  const ids = getSettings().pinnedPanels;
  const siblings = Array.from(panel.parentElement?.children ?? []);
  return siblings
    .slice(0, siblings.indexOf(panel))
    .filter((el): el is HTMLElement => el instanceof HTMLElement && ids.includes(el.dataset.dockPanel ?? ""));
}
