// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { textWidth } from "@/ui/text-width";

export interface ThumbnailBadgeProps {
  children: ReactNode;
  /** The tooltip, and the name a screen reader gives the badge. */
  title?: string;
  /** Keeps its size in a cell too small for every badge: Safelight's own
   *  marks. Without it a badge narrows to fit, its text cut with an ellipsis. */
  fixed?: boolean;
  /** A shorter label ("E" for "Edited"), shown in place of `children` while
   *  the thumbnail's badge row is too narrow for every badge's full label,
   *  before any is cut with an ellipsis. `title` stays the tooltip. Needs
   *  Safelight 3.2.10. */
  short?: string;
}

/** Whether the badge row of the thumbnail a badge sits in shows short labels. */
const ShortLabels = createContext(false);

export const BadgeRowShortLabels = ShortLabels.Provider;

/** The gap between badges in the row (gap-0.5). */
const GAP_PX = 2;

/** How a badge row is measured: a badge's full label by its text's width (its
 *  box may have shrunk, cutting the text, so the box can't say), anything else
 *  in the row (the flag) as it lays out, and the room the row has. */
export interface BadgeMeasure {
  label(badge: HTMLElement, text: string): number;
  natural(el: HTMLElement): number;
  available(row: HTMLElement): number;
}

const px = (value: string) => Number.parseFloat(value) || 0;

const domMeasure: BadgeMeasure = {
  label: (badge, text) => {
    const cs = getComputedStyle(badge);
    return textWidth(badge, text) + px(cs.paddingLeft) + px(cs.paddingRight) + px(cs.borderLeftWidth) + px(cs.borderRightWidth);
  },
  natural: (el) => el.scrollWidth,
  available: (row) => row.clientWidth,
};

const Measure = createContext<BadgeMeasure>(domMeasure);

/** Measure badge rows another way (a test, with no layout to read). */
export const BadgeMeasureProvider = Measure.Provider;

/** The width `row`'s badges need with every full label shown. */
export function badgeRowNeed(row: HTMLElement, measure: BadgeMeasure): number {
  const children = [...row.children] as HTMLElement[];
  const widths = children.map((child) => {
    const badge = child.matches(".sl-thumbnail-badge") ? child : child.querySelector<HTMLElement>(".sl-thumbnail-badge");
    return badge ? measure.label(badge, badge.dataset.badgeFull ?? badge.textContent ?? "") : measure.natural(child);
  });
  return widths.reduce((sum, w) => sum + w, 0) + GAP_PX * Math.max(0, children.length - 1);
}

/** Decide, for one thumbnail's badge row, whether its badges show their short
 *  labels: when the row has less room than every full label needs. The need is
 *  the labels' text width, so showing the short ones doesn't change it and the
 *  row doesn't flip back and forth. Measured again as the row resizes and once
 *  the app's font has loaded; only a row holding a badge with a short label is
 *  measured. */
export function useBadgeRowShortLabels(): { ref: RefObject<HTMLDivElement | null>; short: boolean } {
  const ref = useRef<HTMLDivElement | null>(null);
  const [short, setShort] = useState(false);
  const measure = useContext(Measure);
  useLayoutEffect(() => {
    const row = ref.current;
    if (!row) return;
    const decide = () => setShort(!!row.querySelector("[data-badge-short]") && badgeRowNeed(row, measure) > measure.available(row));
    decide();
    const fonts = typeof document !== "undefined" ? document.fonts : undefined;
    fonts?.addEventListener("loadingdone", decide);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(decide);
    observer?.observe(row);
    return () => {
      fonts?.removeEventListener("loadingdone", decide);
      observer?.disconnect();
    };
  });
  return { ref, short };
}

/** A small marker on a thumbnail, with the look of the flag and keyword badges:
 *  edited, the file type, or a badge an extension registers (api.registerThumbnailBadge). */
export function ThumbnailBadge({ children, title, fixed = false, short }: ThumbnailBadgeProps) {
  const showShort = useContext(ShortLabels) && short !== undefined && short !== "";
  return (
    <div
      title={title}
      aria-label={title}
      {...(short ? { "data-badge-short": "" } : {})}
      {...(short && (typeof children === "string" || typeof children === "number") ? { "data-badge-full": String(children) } : {})}
      className={`sl-thumbnail-badge rounded bg-black/50 px-1 text-[10px] leading-tight text-on-media-muted ${
        fixed ? "shrink-0" : "min-w-0 overflow-hidden text-ellipsis whitespace-nowrap"
      }`}
    >
      {showShort ? short : children}
    </div>
  );
}
