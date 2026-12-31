// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What one recorded version means here: already in use, different from the one
// installed, not installed, outside what workspaces keep, or impossible to use.

import type { LockedExtension } from "@/extensions/types";
import type { WorkspaceLockScope } from "@/state/settings-store";
import { appBlock } from "@/extensions/release-picks";
import { t } from "@/i18n";
import { compareSemver } from "@/update/semver";
import { canBringBack } from "./record";

export type EntryStatus =
  | { kind: "same" }
  | { kind: "differs"; installed: string }
  | { kind: "missing" }
  | { kind: "outOfScope" }
  /** `short` for a list row, `reason` as a sentence for its tooltip. */
  | { kind: "blocked"; short: string; reason: string };

/** Whether workspaces keep `entry` under `scope`: an extension never seen not
 *  to change photos counts as one that does. */
export const inScope = (entry: LockedExtension, scope: WorkspaceLockScope): boolean =>
  scope === "all" || entry.kind !== "interface";

const CANT_BRING_BACK: Record<LockedExtension["from"], string> = {
  dev: "It ran from your developer folder, so it can't be brought back.",
  branch: "It was installed from a branch, not a release, so it can't be brought back.",
  source: "Its release has no fixed file to fetch again, so it can't be brought back.",
  release: "Safelight doesn't know where it was installed from, so it can't be brought back.",
};

/** Why `entry` can never be used here, or null: it needs a newer Safelight,
 *  Safelight has blocked its repo (when `bannedReason` is given), or there is
 *  no fixed file to fetch it again. */
export function blockFor(
  entry: LockedExtension,
  appVersion: string,
  bannedReason?: (repo: string | null) => string | null,
): { short: string; reason: string } | null {
  const tooNew = appBlock(t, entry.minAppVersion, appVersion);
  if (tooNew) return { short: `needs Safelight ${entry.minAppVersion}`, reason: `${tooNew}.` };
  const banned = bannedReason?.(entry.repo);
  if (banned) return { short: "blocked", reason: `Blocked by Safelight: ${banned}.` };
  return canBringBack(entry) ? null : { short: "can't be used", reason: CANT_BRING_BACK[entry.from] };
}

export function entryStatus(
  entry: LockedExtension,
  installed: string | null,
  scope: WorkspaceLockScope,
  appVersion: string,
  bannedReason?: (repo: string | null) => string | null,
): EntryStatus {
  if (installed !== null && compareSemver(installed, entry.version) === 0) return { kind: "same" };
  if (!inScope(entry, scope)) return { kind: "outOfScope" };
  const blocked = blockFor(entry, appVersion, bannedReason);
  if (blocked) return { kind: "blocked", ...blocked };
  return installed === null ? { kind: "missing" } : { kind: "differs", installed };
}
