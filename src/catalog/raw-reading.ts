// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// How a RAW is read whose decode earlier versions turned down and this one takes: one
// taken in black and white, as of 3.4.0 (accept-decode.ts). A photo edited on its
// camera's preview stays on that until its person updates it (Update processing); any
// other takes the decode.

import { editedOnFirst } from "./decoded-as";
import type { CatalogPhoto } from "./types";

/** Whether `photo` stays on the camera's preview. `decodeKept`: the RAW cache holds a
 *  decode of it, so its edits were made on that. */
export const keepsOlderReading = (photo: CatalogPhoto, decodeKept: boolean): boolean => !decodeKept && editedOnFirst(photo);
