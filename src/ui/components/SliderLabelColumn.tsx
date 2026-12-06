// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// One label column for every slider in a panel, as wide as the panel's longest
// label, so labels stay on one line and the tracks line up. Each dock panel's
// body has one. Sliders report their label's one-line width; the column never
// goes below the normal 80 px, so a panel whose labels fit keeps the width of
// every other such panel.

import { createContext, useContext, useMemo, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";

class LabelColumn {
  private widths = new Map<object, number>();
  private listeners = new Set<() => void>();
  private widest = 0;

  report(key: object, width: number | null): void {
    if (width === null) this.widths.delete(key);
    else this.widths.set(key, width);
    const widest = Math.ceil(Math.max(0, ...this.widths.values()));
    if (widest === this.widest) return;
    this.widest = widest;
    for (const l of this.listeners) l();
  }

  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  width = (): number => this.widest;
}

const LabelColumnCtx = createContext<LabelColumn | null>(null);

export function SliderLabelColumn({ children }: { children: ReactNode }) {
  const [column] = useState(() => new LabelColumn());
  return <LabelColumnCtx.Provider value={column}>{children}</LabelColumnCtx.Provider>;
}

/** The panel's label column a slider reports to, or null outside a panel. */
export const useLabelColumn = (): LabelColumn | null => useContext(LabelColumnCtx);

const none = () => () => {};
const zero = () => 0;

/** The custom property SLIDER_LABEL_WIDTH widens to. */
export const LABEL_COLUMN_VAR = "--sl-slider-label-column";

/** The style that gives a label with SLIDER_LABEL_WIDTH its panel's column:
 *  the panel's longest label, which the class keeps from going below the
 *  normal width. Undefined outside a panel. */
export function useLabelColumnStyle(): CSSProperties | undefined {
  const column = useContext(LabelColumnCtx);
  const widest = useSyncExternalStore(column?.subscribe ?? none, column?.width ?? zero);
  // React's CSSProperties has no custom properties, so the one used is cast in.
  return useMemo(() => (widest > 0 ? ({ [LABEL_COLUMN_VAR]: `${widest}px` } as CSSProperties) : undefined), [widest]);
}
