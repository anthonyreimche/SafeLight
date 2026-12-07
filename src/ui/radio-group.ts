// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A row of buttons where one is chosen (the kit's SegmentedControl and
// ColourSwatches, the curve channels, the zoom stops) is a WAI-ARIA radio
// group: role="radiogroup" around role="radio" buttons with aria-checked, one
// tab stop on the chosen radio, and the arrows moving through the radios and
// choosing as they go. keybindings-store's role rule leaves those keys to the
// group, so a focused option never passes them on to step the photo.

import type { KeyboardEvent } from "react";

const STEP: Readonly<Record<string, number>> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** The radio group's onKeyDown: an arrow moves focus to the next or previous
 *  radio and chooses it as a click would, wrapping at the ends; Home and End
 *  go to the first and last. The radios are the group's role="radio" elements
 *  that aren't disabled, in document order. */
export function radioGroupKeyDown(e: KeyboardEvent<HTMLElement>): void {
  if (e.ctrlKey || e.metaKey) return;
  const radios = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')].filter((r) => !r.matches(":disabled"));
  const n = radios.length;
  const target = e.target;
  const at = target instanceof Node ? radios.findIndex((r) => r.contains(target)) : -1;
  const step = STEP[e.key];
  const next =
    e.key === "Home" ? 0 : e.key === "End" ? n - 1 : step === undefined ? null : at < 0 ? (step > 0 ? 0 : n - 1) : (at + step + n) % n;
  if (next === null || n === 0) return;
  e.preventDefault();
  const to = radios[next];
  to.focus();
  if (to.getAttribute("aria-checked") !== "true") to.click();
}

/** A radio's tabIndex: the checked radio is the group's one tab stop, or the
 *  first radio while none is checked. */
export function radioTabIndex(checked: boolean, index: number, anyChecked: boolean): 0 | -1 {
  return checked || (!anyChecked && index === 0) ? 0 : -1;
}
