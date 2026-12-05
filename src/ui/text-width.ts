// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The width a line of text takes in an element's font, without laying it out:
// a cut label's box measures the cut, not the text.

import { useSyncExternalStore } from "react";

let context: CanvasRenderingContext2D | null | undefined;

/** `text`'s one-line width in CSS px, in `el`'s computed font. 0 where there is
 *  no canvas to measure with. */
export function textWidth(el: HTMLElement, text: string): number {
  if (context === undefined) context = document.createElement("canvas").getContext("2d");
  if (!context) return 0;
  const cs = getComputedStyle(el);
  context.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  return context.measureText(text).width;
}

// The app's web font lands after the first panels have measured in a fallback.
let fontsVersion = 0;
const listeners = new Set<() => void>();
if (typeof document !== "undefined" && document.fonts) {
  document.fonts.addEventListener("loadingdone", () => {
    fontsVersion++;
    for (const l of listeners) l();
  });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Changes each time a font finishes loading, so measurements can be taken again. */
export const useFontsVersion = (): number => useSyncExternalStore(subscribe, () => fontsVersion);
