// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What the dock does to its own layout: the public toggles (View menu, Tab,
// extensions) and the mutations drags and resizes apply. Edits go through
// commit(), which turns an active preset into Custom and queues the save.

import { flushSync } from "react-dom";
import type { DockPanelPlacement } from "../api/contributions";
import { onMac } from "@/state/keybindings-store";
import { getSettings, updateSettings } from "@/state/settings-store";
import { useRegistry } from "../registry";
import {
  allowsBottom,
  allowsModule,
  DEFAULT_BOTTOM,
  MAX_BOTTOM,
  MAX_RAIL,
  MIN_BOTTOM,
  MIN_RAIL,
  openList,
  scheduleSave,
  spotlightSide,
  useDockStore,
  type ClosedPanel,
  type DockSide,
  type DockState,
  type RailSpot,
  type RailState,
} from "./store";
import { homeFor, homeIndex, homeRail } from "./home";
import { markLayoutCustom, saveCollapsedToLayout } from "./layouts";
import { revealPanel } from "./reveal";

export function commit(partial: Partial<DockState>) {
  const s = useDockStore.getState();
  const rails = partial.rails ?? s.rails;
  const floating = partial.floating ?? s.floating;
  useDockStore.setState({ ...partial, open: openList(rails, floating) });
  markLayoutCustom(); // any user edit to a preset turns it into "Custom"
  scheduleSave();
}

/** Layout with `id` removed everywhere; empty rails dropped. */
export function without(id: string) {
  const s = useDockStore.getState();
  const rails = s.rails
    .map((r) => ({ ...r, panels: r.panels.filter((p) => p !== id) }))
    .filter((r) => r.panels.length > 0);
  const floating = { ...s.floating };
  delete floating[id];
  return { rails, floating, zOrder: s.zOrder.filter((p) => p !== id) };
}

// ---------------------------------------------------------------------------
// Public dock API (View menu, Tab toggle, extensions)
// ---------------------------------------------------------------------------

/** `at` places a panel that has no default dock in the current module (an
 *  extension's console that any module may open). */
export function toggleDockPanel(id: string, at?: DockPanelPlacement): void {
  const s = useDockStore.getState();
  if (s.open.includes(id)) {
    // Open on a side the person hid: the toggle means "show it".
    const side = id in s.floating ? "floating" : s.rails.find((r) => r.panels.includes(id))?.side;
    if (at && side && s.hidden[side]) {
      useDockStore.setState({ hidden: { ...s.hidden, [side]: false } });
      return;
    }
    closeDockPanel(id);
    return;
  }
  if (!openableHere(id)) return;
  // A closed panel with a default dock in the current module reopens there —
  // appended to the first rail on its side, or in a fresh rail — instead of
  // floating, so extension togglePanel calls land panels where they belong.
  // (The View menu opens panels centred instead: toggleDockPanelFloating.)
  const place =
    defaultDockHere(id) ?? placementFor(at, allowsBottom(useRegistry.getState().panels[id]));
  if (place) {
    dockAtEnd(id, place);
    return;
  }
  const n = Object.keys(s.floating).length;
  commit({
    floating: {
      ...s.floating,
      [id]: { x: 60 + n * 24, y: 60 + n * 24, width: 320 },
    },
    zOrder: [...s.zOrder, id],
  });
  spotlight(id);
}

/** The default dock of panel `id`, when it is in the module showing. */
function defaultDockHere(id: string) {
  const def = useRegistry.getState().panels[id]?.defaultDock;
  return def && def.module === useDockStore.getState().module ? def : null;
}

/** Dock `id` last in the first rail on `place`'s side, or in a fresh one. */
function dockAtEnd(id: string, place: DockPanelPlacement) {
  const rail = useDockStore.getState().rails.find((r) => r.side === place.direction);
  if (rail) dropToRail(id, rail.id, rail.panels.length);
  else dropToNewRail(id, place.direction, 0, place);
  showSide(place.direction);
}

/** Whether the module showing allows panel `id` (its `modules` list). */
function openableHere(id: string): boolean {
  const { module } = useDockStore.getState();
  return !module || allowsModule(useRegistry.getState().panels[id], module);
}

/** An extension's placement, checked and its size clamped into the rail's
 *  limits; null for one that isn't usable (bad input, or the bottom rail for a
 *  panel that doesn't lay out across it). */
function placementFor(at: DockPanelPlacement | undefined, bottomOk: boolean): DockPanelPlacement | null {
  if (!at || typeof at !== "object") return null;
  const { direction } = at;
  if (direction !== "left" && direction !== "right" && direction !== "bottom") return null;
  if (direction === "bottom" && !bottomOk) return null;
  const clamp = (v: unknown, lo: number, hi: number, fallback: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : fallback;
  return {
    direction,
    width: clamp(at.width, MIN_RAIL, MAX_RAIL, 280),
    height: clamp(at.height, MIN_BOTTOM, MAX_BOTTOM, DEFAULT_BOTTOM),
  };
}

/** View-menu toggle. Closing matches toggleDockPanel, but opening always
 *  floats the panel centred over the workspace — never into a rail, where it
 *  could land scrolled out of sight. Consecutive opens stagger so each new
 *  window leaves the previous one visible. */
export function toggleDockPanelFloating(id: string): void {
  const s = useDockStore.getState();
  if (s.open.includes(id)) {
    closeDockPanel(id);
    return;
  }
  if (!openableHere(id)) return;
  const n = Object.values(s.floating).filter((f) => f.centered).length;
  commit({
    floating: {
      ...s.floating,
      [id]: { x: n * 24, y: n * 24, width: 320, centered: true },
    },
    zOrder: [...s.zOrder, id],
  });
  spotlight(id);
}

/** Bring panel `id` in front of the person, expanded: scrolled into view where
 *  it is open, else opened in its default dock, or floating when it has none
 *  in this module. */
export function showDockPanel(id: string): void {
  if (!openableHere(id)) return;
  const { floating, rails, open } = useDockStore.getState();
  // Rendered at once, so there is a panel to scroll to.
  flushSync(() => {
    if (open.includes(id)) {
      const side = id in floating ? "floating" : rails.find((r) => r.panels.includes(id))?.side;
      if (side) showSide(side);
      bringToFront(id);
    } else {
      const place = defaultDockHere(id);
      if (place) dockAtEnd(id, place);
      else {
        toggleDockPanelFloating(id);
        showSide("floating");
      }
    }
    setPanelCollapsed(id, false);
  });
  revealPanel(id);
}

const CLOSED_LIMIT = 25;

/** Close a panel, remembering where it sat for reopenClosedDockPanel. */
export function closeDockPanel(id: string): void {
  const s = useDockStore.getState();
  const place = placeOf(s, id);
  const closed =
    place && s.module
      ? [
          ...s.closed.filter((c) => c.id !== id || c.module !== s.module),
          { id, module: s.module, place },
        ].slice(-CLOSED_LIMIT)
      : s.closed;
  commit({ ...without(id), closed });
}

function placeOf(s: DockState, id: string): ClosedPanel["place"] | null {
  const float = s.floating[id];
  if (float) return { kind: "float", float };
  const rail = s.rails.find((r) => r.panels.includes(id));
  if (!rail) return null;
  return { kind: "rail", ...spotOf(s, rail), index: rail.panels.indexOf(id) };
}

function spotOf(s: DockState, rail: RailState): RailSpot {
  return {
    railId: rail.id,
    side: rail.side,
    railIndex: s.rails.filter((r) => r.side === rail.side).indexOf(rail),
    width: rail.width,
    ...(rail.height !== undefined ? { height: rail.height } : {}),
  };
}

/** Reopen the current module's most recently closed panel where it sat. Panels
 *  open again or no longer installed are passed over and forgotten. Returns the
 *  reopened id, or null when there is none. */
export function reopenClosedDockPanel(): string | null {
  const { closed, module, open } = useDockStore.getState();
  const panels = useRegistry.getState().panels;
  const rest = [...closed];
  for (let i = rest.length - 1; i >= 0; i--) {
    const c = rest[i];
    if (c.module !== module) continue;
    rest.splice(i, 1);
    if (!panels[c.id] || open.includes(c.id) || !allowsModule(panels[c.id], c.module)) continue;
    useDockStore.setState({ closed: rest });
    restore(c);
    return c.id;
  }
  useDockStore.setState({ closed: rest });
  return null;
}

function restore({ id, place }: ClosedPanel): void {
  const s = useDockStore.getState();
  if (place.kind === "float") {
    commit({ floating: { ...s.floating, [id]: place.float }, zOrder: [...s.zOrder, id] });
    spotlight(id);
    showSide("floating");
    return;
  }
  const rail = s.rails.find((r) => r.id === place.railId);
  if (rail) dropToRail(id, rail.id, Math.min(place.index, rail.panels.length));
  else dropToNewRail(id, place.side, place.railIndex, place);
  showSide(place.side);
}

/** Send a floating panel back to the place it was dragged out of, or to its
 *  default dock when it was opened floating. False when it has neither. */
export function returnToPlace(id: string): boolean {
  const { floating, rails } = useDockStore.getState();
  if (!(id in floating)) return false;
  const { home } = floating[id];
  const def = defaultDockHere(id);
  if (!home && !def) return false;
  // Rendered at once, so there is a docked panel to bring into view.
  flushSync(() => {
    if (home) {
      const rail = homeRail(rails, home);
      if (rail) dropToRail(id, rail.id, homeIndex(rail.panels, id, home.order));
      else dropToNewRail(id, home.side, home.railIndex, home);
      showSide(home.side);
    } else if (def) dockAtEnd(id, def);
  });
  revealPanel(id);
  return true;
}

export function showSide(side: DockSide): void {
  if (!useDockStore.getState().hidden[side]) return;
  useDockStore.setState((st) => ({ hidden: { ...st.hidden, [side]: false } }));
}

/** Hides every panel while any side is showing, else shows them all. */
export function toggleDockVisibility(): void {
  useDockStore.setState((s) => {
    const hide = Object.values(s.hidden).some((h) => !h);
    return { hidden: { left: hide, right: hide, bottom: hide, floating: hide } };
  });
}

export function toggleDockSide(side: RailState["side"]): void {
  useDockStore.setState((s) => ({ hidden: { ...s.hidden, [side]: !s.hidden[side] } }));
}

// ---------------------------------------------------------------------------
// Layout mutations
// ---------------------------------------------------------------------------

function toggleCollapsed(id: string) {
  const s = useDockStore.getState();
  setCollapsed(id, { ...s.collapsed, [id]: !s.collapsed[id] });
}

/** Expand `id` and collapse the other panels of its rail, except the pinned
 *  ones, which are pinned to stay in view. A floating panel has no rail, so it
 *  just expands. */
function soloCollapsed(id: string) {
  const s = useDockStore.getState();
  const rail = s.rails.find((r) => r.panels.includes(id));
  const pinned = getSettings().pinnedPanels;
  const collapsed = { ...s.collapsed, [id]: false };
  for (const p of rail?.panels ?? []) if (p !== id && !pinned.includes(p)) collapsed[p] = true;
  setCollapsed(id, collapsed);
}

/** A click on a panel's header. Alt+click solos the panel; with "Expand one
 *  panel at a time" on, a plain click that expands a panel solos it and
 *  Alt+click toggles it alone. */
function clickCollapsed(id: string, alt: boolean) {
  if (!getSettings().soloPanels) {
    if (alt) soloCollapsed(id);
    else toggleCollapsed(id);
    return;
  }
  if (!alt && useDockStore.getState().collapsed[id]) soloCollapsed(id);
  else toggleCollapsed(id);
}

/** A click, or Enter, on a panel's header: with Ctrl (Cmd on macOS, where
 *  Ctrl+click is the right-click) a floating panel goes back to its place. */
export function clickHeader(id: string, e: Pick<MouseEvent, "altKey" | "ctrlKey" | "metaKey">) {
  if ((onMac() ? e.metaKey : e.ctrlKey) && returnToPlace(id)) return;
  clickCollapsed(id, e.altKey);
}

/** Collapse an open panel to its header or expand it, as a click on its header
 *  would. */
export function setPanelCollapsed(id: string, collapsed: boolean): void {
  const s = useDockStore.getState();
  if (!s.open.includes(id) || !!s.collapsed[id] === collapsed) return;
  clickCollapsed(id, false);
}

/** Apply the flags that expanding or collapsing `id` led to. */
function setCollapsed(id: string, collapsed: Record<string, boolean>) {
  if (!saveCollapsedToLayout(collapsed)) commit({ collapsed });
  if (collapsed[id]) return;
  spotlight(id);
  revealPanel(id);
}

/** Pin `id` to the top of its side column, or unpin it. */
export function togglePinned(id: string) {
  const pinned = getSettings().pinnedPanels;
  updateSettings({
    pinnedPanels: pinned.includes(id) ? pinned.filter((p) => p !== id) : [...pinned, id],
  });
}

export function bringToFront(id: string) {
  const s = useDockStore.getState();
  if (!(id in s.floating)) return;
  if (s.zOrder[s.zOrder.length - 1] === id) return;
  commit({ zOrder: [...s.zOrder.filter((p) => p !== id), id] });
}

/** Mark `id` as the panel in use. Not a layout edit, so no commit(). */
export function setActivePanel(id: string) {
  if (useDockStore.getState().active !== id) useDockStore.setState({ active: id });
  spotlight(id);
}

/** Dim around `id` from now on, if it is expanded where one can stand out. */
function spotlight(id: string) {
  const s = useDockStore.getState();
  if (s.spotlit !== id && spotlightSide(s, id)) useDockStore.setState({ spotlit: id });
}

export function setRailWidth(railId: string, width: number) {
  const s = useDockStore.getState();
  commit({
    rails: s.rails.map((r) => (r.id === railId ? { ...r, width } : r)),
  });
}

export function setRailHeight(railId: string, height: number) {
  const s = useDockStore.getState();
  commit({
    rails: s.rails.map((r) => (r.id === railId ? { ...r, height } : r)),
  });
}

/** A `height` of null gives the window back its natural height. */
export function setFloatSize(id: string, size: { width?: number; height?: number | null }) {
  const s = useDockStore.getState();
  const f = s.floating[id];
  if (!f) return;
  const { height, ...rest } = { ...f, ...size };
  commit({
    floating: { ...s.floating, [id]: height == null ? rest : { ...rest, height } },
  });
}

export function dropToRail(id: string, railId: string, index: number) {
  const s = useDockStore.getState();
  let rails = s.rails.map((r) => ({
    ...r,
    panels: r.panels.filter((p) => p !== id),
  }));
  const floating = { ...s.floating };
  delete floating[id];
  rails = rails
    .map((r) =>
      r.id === railId
        ? {
            ...r,
            panels: [...r.panels.slice(0, index), id, ...r.panels.slice(index)],
          }
        : r,
    )
    .filter((r) => r.panels.length > 0);
  commit({ rails, floating, zOrder: s.zOrder.filter((p) => p !== id) });
  spotlight(id);
}

/** `size.railId` names the new rail, so a rail rebuilt for a reopened panel
 *  keeps the id that later reopens of its neighbours look for. */
export function dropToNewRail(
  id: string,
  side: RailState["side"],
  index: number,
  size?: { width?: number; height?: number; railId?: string },
) {
  const s = useDockStore.getState();
  const rails = s.rails
    .map((r) => ({ ...r, panels: r.panels.filter((p) => p !== id) }))
    .filter((r) => r.panels.length > 0);
  const floating = { ...s.floating };
  delete floating[id];
  const def = size ?? useRegistry.getState().panels[id]?.defaultDock;
  const rail: RailState = {
    id: size?.railId ?? `rail-${Date.now().toString(36)}`,
    side,
    width: def?.width ?? 280,
    ...(side === "bottom" ? { height: def?.height ?? DEFAULT_BOTTOM } : {}),
    panels: [id],
  };
  const same = rails.filter((r) => r.side === side);
  const other = rails.filter((r) => r.side !== side);
  same.splice(Math.min(index, same.length), 0, rail);
  commit({
    rails: side === "left" ? [...same, ...other] : [...other, ...same],
    floating,
    zOrder: s.zOrder.filter((p) => p !== id),
  });
  spotlight(id);
}

export function dropToFloat(id: string, x: number, y: number, width: number) {
  const s = useDockStore.getState();
  const from = s.rails.find((r) => r.panels.includes(id));
  const home = from ? homeFor(s, from, spotOf(s, from)) : s.floating[id]?.home;
  const rails = s.rails
    .map((r) => ({ ...r, panels: r.panels.filter((p) => p !== id) }))
    .filter((r) => r.panels.length > 0);
  commit({
    rails,
    floating: { ...s.floating, [id]: { x, y, width, ...(home && { home }) } },
    zOrder: [...s.zOrder.filter((p) => p !== id), id],
  });
  spotlight(id);
}
