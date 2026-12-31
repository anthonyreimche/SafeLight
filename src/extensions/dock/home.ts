// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The place in a rail a floating panel was dragged out of: what it remembers,
// and where that is in the rails as they are now.

import type { DockState, FloatHome, RailSpot, RailState } from "./store";

/** What a panel leaving `rail` remembers of it. */
export function homeFor(s: DockState, rail: RailState, spot: RailSpot): FloatHome {
  const order = [...rail.panels];
  for (const [id, { home }] of Object.entries(s.floating)) {
    if (home && homeRail(s.rails, home) === rail) order.splice(homeIndex(order, id, home.order), 0, id);
  }
  return { ...spot, order };
}

/** The rail `home` names, else the one on its side that now holds a panel it
 *  was with; undefined when the rail is gone. */
export function homeRail(rails: RailState[], home: FloatHome): RailState | undefined {
  const side = rails.filter((r) => r.side === home.side);
  return (
    side.find((r) => r.id === home.railId) ??
    side.find((r) => r.panels.some((id) => home.order.includes(id)))
  );
}

/** Where `id` goes among `panels` to keep `order`: after the nearest panel that
 *  came before it, else before the nearest that came after, else last. */
export function homeIndex(panels: string[], id: string, order: string[]): number {
  const at = order.indexOf(id);
  const before = order.slice(0, at).findLast((p) => panels.includes(p));
  if (before) return panels.indexOf(before) + 1;
  const after = order.slice(at + 1).find((p) => panels.includes(p));
  return after ? panels.indexOf(after) : panels.length;
}
