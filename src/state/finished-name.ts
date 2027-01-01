// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.
// Names for the grid previews extensions finished (finished-preview.ts). A leaf
// module: the catalogue store turns previews and can't load who draws them.

const MARK = "|by:";
const TURNED = "|turned";

/** The name of a preview of the edit `fingerprint` names, finished as `how` says. */
export const finishedName = (fingerprint: string, how: string): string => `${fingerprint}${MARK}${how}`;

/** Whether extensions had a part in a stored preview. */
export const isFinished = (previewEdit: string | undefined): previewEdit is string => previewEdit?.includes(MARK) === true;

/** The fingerprint of the edit a stored preview shows, whoever finished it. */
export const withoutFinish = (previewEdit: string): string => previewEdit.split(MARK, 1)[0];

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
