// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The locked copies running in this window, by extension id: the manifest each
// started from, its repository and install origin taken from the record
// Safelight wrote for its folder. A leaf, so the loader and the recorder can
// both read it.

import type { ExtensionManifest } from "@/extensions/types";

const running = new Map<string, ExtensionManifest>();

export const lockedManifests = (): Record<string, ExtensionManifest> => Object.fromEntries(running);

export const lockedManifest = (id: string): ExtensionManifest | null => running.get(id) ?? null;

export function noteLockedCopy(id: string, manifest: ExtensionManifest | null): void {
  if (manifest) running.set(id, manifest);
  else running.delete(id);
}
