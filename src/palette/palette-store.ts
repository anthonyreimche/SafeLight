// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Whether the command palette is open and what leads in it, and what was picked
// from it before. A leaf, so the shortcuts and the View menu can open it.

import { create } from "zustand";

/** What the palette's first results are: commands (Ctrl+Shift+P), or folders
 *  and photos (Ctrl+P). Both are found from either. */
export type PaletteLead = "commands" | "places";

export const usePaletteStore = create<{ open: PaletteLead | null }>(() => ({ open: null }));

export const openPalette = (lead: PaletteLead): void => usePaletteStore.setState({ open: lead });
export const closePalette = (): void => usePaletteStore.setState({ open: null });

const KEY = "sl_palette_recent_v1";
const RECENT_LIMIT = 30;

/** The ids of the commands picked last, newest first. */
export function recentCommands(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(stored) ? stored.filter((id) => typeof id === "string").slice(0, RECENT_LIMIT) : [];
  } catch {
    return [];
  }
}

const inFront = (id: string, ids: readonly string[]): string[] =>
  [id, ...ids.filter((other) => other !== id)].slice(0, RECENT_LIMIT);

export function noteCommand(id: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(inFront(id, recentCommands())));
  } catch {
    // Storage is full or off: the palette opens without what was used last.
  }
}

// Folders and photos belong to the open project, so they are remembered for
// the session only.
let places: string[] = [];

export const recentPlaces = (): readonly string[] => places;

export function notePlace(id: string): void {
  places = inFront(id, places);
}
