// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// How far an export got, kept where a reload of the window finds it. A computer
// out of memory can lose the graphics or the page process in the middle of a
// large photo, and the window then loads again (electron/main.cjs) with nothing
// left of the export to say it stopped. A file is written whole or not at all
// (electron/atomic-write.cjs), so what was exported before is sound.

import { create } from "zustand";

const KEY = "safelight.exportUnderWay";

export interface UnfinishedExport {
  /** The photo it was at. */
  filename: string;
  /** Its place in the export, from 1. */
  at: number;
  total: number;
}

function stored(): UnfinishedExport | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as UnfinishedExport | null;
    return value && typeof value.filename === "string" ? value : null;
  } catch {
    return null;
  }
}

/** The export a reload cut short, until it is dismissed. */
export const useUnfinishedExport = create<{ cut: UnfinishedExport | null }>(() => ({ cut: stored() }));

const underWay = new Set<symbol>();

/** An export under way: `at` as each photo is begun, `end` however it finishes. */
export function noteExport(): { at: (place: UnfinishedExport) => void; end: () => void } {
  const run = Symbol("export");
  underWay.add(run);
  return {
    at: (place) => {
      try {
        sessionStorage.setItem(KEY, JSON.stringify(place));
      } catch {
        // no storage to keep it in: a reload goes unexplained, as before
      }
    },
    end: () => {
      underWay.delete(run);
      if (underWay.size === 0) forget();
    },
  };
}

function forget(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // nothing was kept
  }
}

export function dismissUnfinishedExport(): void {
  if (underWay.size === 0) forget();
  useUnfinishedExport.setState({ cut: null });
}
