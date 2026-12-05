// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { CatalogPhoto } from "./photo";

/** The tooltip of a photo whose original the folder's last open didn't find
 *  (CatalogPhoto.missing), wherever the photo is shown. */
export function missingOriginalTip(photo: Pick<CatalogPhoto, "relPath">): string {
  return `Original missing: ${photo.relPath} wasn't found. The photo keeps its edits; put the file back and open the folder again to work on it.`;
}
