// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Which file names are photos. Free of the DOM, so the GUI's import and the
// `safelight` CLI share one rule.

import photoTypes from "../../electron/photo-types.json";
import { hasFileType } from "./file-type-names";
import { RAW_EXTENSIONS, getExtension } from "@/raw/raw-preview";

export const STANDARD_EXTENSIONS: ReadonlySet<string> = new Set(Object.keys(photoTypes.standard));

/** Whether `name` is a photo the app opens, or a file an extension gives a
 *  still of (file-types.ts), by its extension alone. */
export function isSupportedName(name: string): boolean {
  const ext = getExtension(name);
  return STANDARD_EXTENSIONS.has(ext) || RAW_EXTENSIONS.has(ext) || hasFileType(ext);
}

/** Whether `name` is a RAW format the app opens, by its extension alone. */
export function isRawName(name: string): boolean {
  return RAW_EXTENSIONS.has(getExtension(name));
}
