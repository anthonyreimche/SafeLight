// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.
// Names for the grid previews extensions finished (finished-preview.ts), and for
// those drawn without some (drawn-without.ts). A leaf module: the catalogue store
// turns previews and can't load who draws them.

const MARK = "|by:";
const TURNED = "|turned";
const LACKS = "|without:";
const LACKED = /\|without:([^|]*)/;

/** The name of a preview of the edit `fingerprint` names, finished as `how` says. */
export const finishedName = (fingerprint: string, how: string): string => `${fingerprint}${MARK}${how}`;

/** Whether extensions had a part in a stored preview. */
export const isFinished = (previewEdit: string | undefined): previewEdit is string => previewEdit?.includes(MARK) === true;

/** The name `previewEdit` of a preview drawn without the `parts` of its edit that
 *  nothing could draw: they follow the fingerprint, ahead of a finish or a crop. */
export function lackingName(previewEdit: string, parts: readonly string[]): string {
  if (parts.length === 0) return previewEdit;
  const at = previewEdit.indexOf("|");
  const end = at < 0 ? previewEdit.length : at;
  return `${previewEdit.slice(0, end)}${LACKS}${parts.map((part) => part.replace(/[|,]/g, "_")).join(",")}${previewEdit.slice(end)}`;
}

/** The parts of its edit a stored preview was drawn without. */
export const lackedParts = (previewEdit: string | undefined): string[] =>
  previewEdit?.includes(LACKS) ? (LACKED.exec(previewEdit)?.[1].split(",") ?? []) : [];

/** The name of a stored preview as if it lacked nothing. */
export const withoutLacks = (previewEdit: string): string => previewEdit.replace(LACKED, "");

/** The fingerprint of the edit a stored preview shows, whoever finished it and
 *  whatever it was drawn without. */
export const withoutFinish = (previewEdit: string): string => withoutLacks(previewEdit).split(MARK, 1)[0];

/** The name of a preview turned with its photo. What an extension added follows
 *  the picture's sides (a border wider at the bottom), so turning a finished one
 *  doesn't give what finishing the turned photo would: it shows the edit still,
 *  but isn't the one the grid wants. */
export const turnedName = (previewEdit: string | undefined): string | undefined =>
  isFinished(previewEdit) ? previewEdit + TURNED : previewEdit;

type TurnListener = (photoIds: readonly string[]) => void;
let redraw: TurnListener = () => {};

/** Who draws again the finished previews of photos that were turned. */
export function onFinishedTurned(listener: TurnListener): void {
  redraw = listener;
}

/** `photos` were turned, and the turn is stored. */
export function noteTurned(photos: Iterable<{ id: string; previewEdit?: string }>): void {
  const ids = [...photos].filter((p) => isFinished(p.previewEdit)).map((p) => p.id);
  if (ids.length > 0) redraw(ids);
}
