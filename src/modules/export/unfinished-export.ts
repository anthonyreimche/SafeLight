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

// Where each export under way is, by the order they began in: one can render its
// photo again while another is at it (an export processor's auxiliary image).
const underWay = new Map<symbol, UnfinishedExport | null>();

/** How long a failed export's place is kept: what failed it can be what makes the
 *  window load again a moment later, and the reason it gave goes with the window. */
const FAILED_KEPT_MS = 15_000;
let justFailed: UnfinishedExport | null = null;

/** Keeps the place of the export that began first. */
function keepPlace(): void {
  const place = [...underWay.values()].find((p) => p !== null) ?? justFailed;
  if (!place) return forget();
  try {
    sessionStorage.setItem(KEY, JSON.stringify(place));
  } catch {
    // no storage to keep it in: a reload goes unexplained, as before
  }
}

/** An export or a render of photos under way, from before its first decode: `at` as
 *  each photo is begun, `end` however it finishes. */
export function noteExport(): { at: (place: UnfinishedExport) => void; end: (how?: { failed: boolean }) => void } {
  const run = Symbol("export");
  justFailed = null;
  underWay.set(run, null);
  return {
    at: (place) => {
      underWay.set(run, place);
      keepPlace();
    },
    end: ({ failed } = { failed: false }) => {
      const place = underWay.get(run) ?? null;
      underWay.delete(run);
      if (failed) {
        justFailed = place;
        setTimeout(() => {
          if (justFailed !== place) return;
          justFailed = null;
          keepPlace();
        }, FAILED_KEPT_MS);
      }
      keepPlace();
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
