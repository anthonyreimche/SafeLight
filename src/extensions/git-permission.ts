// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Which running extensions get api.git: those whose manifest declares
// `"permissions": { "git": true }`. A leaf, so the loaders can note it without
// importing the history.

const mayUse = new Set<string>();

/** Note whether `manifest`'s extension may use api.git. The loaders call it
 *  with each manifest they start. */
export function noteGitPermission(manifest: { id: string; permissions?: { git?: boolean } }): void {
  if (manifest.permissions?.git === true) mayUse.add(manifest.id);
  else mayUse.delete(manifest.id);
}

export const mayUseGit = (extensionId: string): boolean => mayUse.has(extensionId);
