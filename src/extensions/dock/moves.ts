// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The moves a panel can make without being dragged, for its header's menu: a
// place along its rail, another side of the workspace, or a window of its own.

import type { CoreKey } from "@/i18n";
import { useRegistry } from "../registry";
import { dropToFloat, dropToNewRail, dropToRail, showSide } from "./actions";
import { allowsBottom, useDockStore, type DockState, type RailState } from "./store";

export interface PanelMove {
  label: CoreKey;
  run: () => void;
}

const SIDES: readonly { side: RailState["side"]; label: CoreKey }[] = [
  { side: "left", label: "dock.move.leftSide" },
  { side: "right", label: "dock.move.rightSide" },
  { side: "bottom", label: "dock.move.bottom" },
];

const FLOAT_WIDTH = 320;
const FLOAT_AT = 60;
const FLOAT_STAGGER = 24;

export function panelMoves({ rails, floating }: Pick<DockState, "rails" | "floating">, id: string): PanelMove[] {
  const rail = rails.find((r) => r.panels.includes(id));
  const moves: PanelMove[] = [];
  if (rail) {
    const at = rail.panels.indexOf(id);
    const across = rail.side === "bottom";
    if (at > 0) {
      moves.push({ label: across ? "dock.move.left" : "dock.move.up", run: () => dropToRail(id, rail.id, at - 1) });
    }
    if (at < rail.panels.length - 1) {
      moves.push({ label: across ? "dock.move.right" : "dock.move.down", run: () => dropToRail(id, rail.id, at + 1) });
    }
  }
  const canBottom = allowsBottom(useRegistry.getState().panels[id]);
  for (const { side, label } of SIDES) {
    if (side === rail?.side || (side === "bottom" && !canBottom)) continue;
    moves.push({ label, run: () => moveToSide(id, side) });
  }
  if (rail) {
    const at = FLOAT_AT + Object.keys(floating).length * FLOAT_STAGGER;
    moves.push({ label: "dock.move.float", run: () => dropToFloat(id, at, at, FLOAT_WIDTH) });
  }
  return moves;
}

function moveToSide(id: string, side: RailState["side"]) {
  const rail = useDockStore.getState().rails.find((r) => r.side === side);
  if (rail) dropToRail(id, rail.id, rail.panels.length);
  else dropToNewRail(id, side, 0);
  showSide(side);
}
