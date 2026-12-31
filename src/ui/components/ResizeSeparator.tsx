// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The edge between two areas that resizes one of them: dragged by the pointer,
// or focused and moved with the arrow keys (the ARIA window splitter).

import type { HTMLAttributes, KeyboardEvent } from "react";

const STEP = 10;
const LARGE_STEP = 50;

interface Props extends Omit<HTMLAttributes<HTMLDivElement>, "aria-label" | "onKeyDown" | "onMouseDown" | "role"> {
  /** What it sizes, for a screen reader: "Width of the left panels". */
  label: string;
  /** "vertical" is an upright edge, moved left and right. */
  orientation: "vertical" | "horizontal";
  value: number;
  min: number;
  max: number;
  /** The arrow that makes the sized area larger. */
  grows: "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";
  /** A key asks for `by` more px, negative for less. Home and End ask for
   *  -Infinity and Infinity, so the caller keeps it within its limits. */
  onStep: (by: number, edge: HTMLElement) => void;
  /** Enter, for an edge that can fit its content. */
  onFit?: () => void;
}

const OPPOSITE = {
  ArrowLeft: "ArrowRight",
  ArrowRight: "ArrowLeft",
  ArrowUp: "ArrowDown",
  ArrowDown: "ArrowUp",
} as const;

export function ResizeSeparator({ label, orientation, value, min, max, grows, onStep, onFit, className = "", ...rest }: Props) {
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const step = e.shiftKey ? LARGE_STEP : STEP;
    if (e.key === "Enter" && onFit) onFit();
    else if (e.key === "Home") onStep(-Infinity, e.currentTarget);
    else if (e.key === "End") onStep(Infinity, e.currentTarget);
    else if (e.key === grows) onStep(step, e.currentTarget);
    else if (e.key === OPPOSITE[grows]) onStep(-step, e.currentTarget);
    else return;
    e.preventDefault();
  };
  return (
    <div
      {...rest}
      className={`${className} focus-visible:bg-accent`}
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={orientation}
      aria-valuenow={Math.round(value)}
      aria-valuemin={min}
      aria-valuemax={Math.round(max)}
      onKeyDown={onKeyDown}
      // A drag leaves the focus where it was, so the arrows still step through
      // the photos after it.
      onMouseDown={(e) => e.preventDefault()}
    />
  );
}
