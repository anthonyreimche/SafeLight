// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The view of the photo open in Develop: its zoom and the image point at the
// view's centre. Opening the project again (keeping a catalogue on this computer)
// builds the canvas anew, which would open the photo fitted; the view is held
// across it and the next canvas of that photo opens at it.

export interface DevelopView {
  photoId: string;
  /** null fits the photo; a number is the scale, 1 being 100%. */
  zoom: number | null;
  /** The image point at the view's centre, 0–1 across and down; null when fitted. */
  centre: { x: number; y: number } | null;
}

let reader: (() => DevelopView | null) | null = null;
let held: DevelopView | null = null;

/** Let the canvas on screen answer developView(). Returns the unregister. */
export function showDevelopView(read: () => DevelopView | null): () => void {
  reader = read;
  return () => {
    if (reader === read) reader = null;
  };
}

/** The view of the photo the Develop canvas shows, or null with none on screen. */
export function developView(): DevelopView | null {
  return reader?.() ?? null;
}

/** Hold `view` for the next canvas built; null lets a held one go. */
export function holdDevelopView(view: DevelopView | null): void {
  held = view;
}

/** The view held for `photoId`'s canvas, or null. */
export function heldDevelopView(photoId: string): DevelopView | null {
  return held?.photoId === photoId ? held : null;
}
