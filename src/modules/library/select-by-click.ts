// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

/** The keys held during a click: React's MouseEvent or the DOM's. */
export type SelectionClick = Pick<MouseEvent, "shiftKey" | "ctrlKey" | "metaKey">;

/** The catalogue store's selection actions. */
export interface SelectionActions {
  select(id: string): void;
  toggleSelect(id: string): void;
  selectRange(id: string, orderedIds?: string[]): void;
}

/** A click on photo `id`, as the Library grid takes it: Shift extends the
 *  selection to it over `orderedIds` (the order the surface shows), Ctrl or Cmd
 *  adds or removes it, and a plain click selects it alone. */
export function selectByClick(
  store: SelectionActions,
  id: string,
  e: SelectionClick,
  orderedIds: readonly string[],
): void {
  if (e.shiftKey) store.selectRange(id, [...orderedIds]);
  else if (e.ctrlKey || e.metaKey) store.toggleSelect(id);
  else store.select(id);
}
