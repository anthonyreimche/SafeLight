// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The file extensions an extension's file type covers (file-types.ts). A module
// of its own, free of the DOM, for the rule on which names are photos
// (photo-names.ts), which the CLI shares.

const names = new Set<string>();

/** Whether files ending in `ext` (lower case, with its dot) are an extension's. */
export const hasFileType = (ext: string): boolean => names.has(ext);

export function setFileTypeNames(extensions: Iterable<string>): void {
  names.clear();
  for (const ext of extensions) names.add(ext);
}
