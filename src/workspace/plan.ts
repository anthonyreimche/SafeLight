// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What opening a locked workspace would change in this window: the versions to
// bring back, and those that can't be, each with the reason in plain words.

import type { LockedExtension, WorkspaceLock } from "@/extensions/types";
import type { WorkspaceLockScope } from "@/state/settings-store";
import { sentences, t } from "@/i18n";
import { compareSemver } from "@/update/semver";
import { blockFor, inScope } from "./lock-status";

export interface LockSwap {
  id: string;
  entry: LockedExtension;
  /** The version installed here, or null. */
  installed: string | null;
}

export interface LockRefusal {
  id: string;
  /** "Film Look 1.4.0: Needs Safelight 3.3.0 or newer." */
  text: string;
}

export interface LockPlan {
  swaps: LockSwap[];
  refusals: LockRefusal[];
}

export interface PlanInput {
  lock: WorkspaceLock;
  scope: WorkspaceLockScope;
  appVersion: string;
  /** Installed version by id. */
  installed: Record<string, string>;
  /** What runs here now, by id. */
  running: Record<string, { version: string; source: string }>;
  isDisabled(id: string): boolean;
  bannedReason(repo: string | null): string | null;
}

export function planLock(input: PlanInput): LockPlan {
  const plan: LockPlan = { swaps: [], refusals: [] };
  if (input.lock.mode !== "lock") return plan;
  for (const [id, entry] of Object.entries(input.lock.extensions)) {
    if (!inScope(entry, input.scope) || input.isDisabled(id)) continue;
    const running = Object.hasOwn(input.running, id) ? input.running[id] : undefined;
    const installed = Object.hasOwn(input.installed, id) ? input.installed[id] : null;
    const label = `${entry.name} ${entry.version}`;
    const refuse = (why: string) => plan.refusals.push({ id, text: t("workspace.refused", { extension: label, reason: why }) });
    if (running?.source === "dev") {
      refuse(t("workspace.refused.dev"));
      continue;
    }
    if (running && compareSemver(running.version, entry.version) === 0) continue;
    const blocked = blockFor(entry, input.appVersion);
    if (blocked) {
      refuse(installed ? sentences([blocked.reason, t("workspace.refused.staysInUse", { installed })]) : blocked.reason);
      continue;
    }
    const banned = input.bannedReason(entry.repo);
    if (banned) {
      plan.refusals.push({ id, text: t("workspace.refused.banned", { extension: label, reason: banned }) });
      continue;
    }
    plan.swaps.push({ id, entry, installed });
  }
  return plan;
}
