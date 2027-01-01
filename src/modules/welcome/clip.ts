// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A theme may make its cards translucent (Glass). Whatever an extension draws
// behind them would then show behind the projects' names, so the cards are cut
// out of its layer.

import type { WelcomeCard, WelcomeStage } from "@/extensions/api/welcome";
import { hexOfColour } from "@/ui/window-chrome";

function hole({ x, y, width, height, radius }: WelcomeCard): string {
  const r = Math.min(radius, width / 2, height / 2);
  const w = width - 2 * r;
  const h = height - 2 * r;
  const corner = (dx: number, dy: number) => `a${r} ${r} 0 0 1 ${dx} ${dy}`;
  return `M${x + r} ${y}h${w}${corner(r, r)}v${h}${corner(-r, r)}h${-w}${corner(-r, -r)}v${-h}${corner(r, -r)}z`;
}

/** The whole layer but the cards, as a CSS clip-path. */
export function clipAround(cards: readonly WelcomeCard[], width: number, height: number): string {
  return `path(evenodd, "M0 0h${width}v${height}h${-width}z${cards.map(hole).join("")}")`;
}

function cardsAreTranslucent(): boolean {
  const styles = getComputedStyle(document.documentElement);
  return ["--color-surface-0", "--color-surface-1"].some(
    (name) => hexOfColour(styles.getPropertyValue(name).trim())?.length === "#aarrggbb".length,
  );
}

/** Keeps the cards cut out of `layer` for as long as the theme needs it. Returns the stop. */
export function keepCardsClear(layer: HTMLElement, stage: WelcomeStage): () => void {
  let translucent = cardsAreTranslucent();
  const apply = () => {
    layer.style.clipPath = translucent ? clipAround(stage.cards, stage.width, stage.height) : "";
  };
  // A theme writes its colours on <html>, and a window material adds a class there.
  const themed = new MutationObserver(() => {
    translucent = cardsAreTranslucent();
    apply();
  });
  themed.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "class"] });
  const unsubscribe = stage.onChange(apply);
  apply();
  return () => {
    themed.disconnect();
    unsubscribe();
    layer.style.clipPath = "";
  };
}
