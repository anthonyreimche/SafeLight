// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Official and verified extensions' shortcut defaults come before other
// extensions' when two share keys (keybindings-store.ts). Official: an id
// under "safelight", which only an official extension may run under.
// Verified: installed from a repository on the trust registry's verified list,
// by the source recorded at install, not the manifest's own word.

import { isOfficialOnlyId } from "./official-extensions";
import { readSources } from "./sources";
import { isVerified } from "./trust";
import { setTrustedExtensionCheck } from "@/state/keybindings-store";

export function trustedForShortcuts(extensionId: string): boolean {
  return isOfficialOnlyId(extensionId) || isVerified(readSources()[extensionId]);
}

/** Hand the shortcuts this check. Call once at boot. */
export function initShortcutTrust(): void {
  setTrustedExtensionCheck(trustedForShortcuts);
}
