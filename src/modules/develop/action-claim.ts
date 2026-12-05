// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { guardCallback } from "@/extensions/guard";
import { BRUSH_ACTIONS } from "./brush";

// An extension's claim on Develop's tool shortcuts without holding the canvas:
// Masking takes Delete for the selected mask's component while no mask tool is
// on, so the key never reaches photo removal and a plain drag still pans. Core
// asks the held canvas tool first, then each claim, in the order of their
// extensions' ids. Ephemeral, never persisted.

/** The actions only a tool acts on: core does nothing with them itself, so a
 *  claim can take them without standing in for anything core does. */
export const TOOL_ACTIONS: ReadonlySet<string> = new Set([...BRUSH_ACTIONS, "mask.delete"]);

/** What api.develop.setActionClaim takes. Needs Safelight 3.2.10. */
export interface ActionClaim {
  /** Whether you would take `action` (a keybinding id, such as "mask.delete")
   *  now, without acting: true while you have a selection it applies to. */
  wants(action: string): boolean;
  /** Act on `action`, pressed in Develop while `wants` says you would take
   *  it; whether you took it. */
  onAction(action: string): boolean;
}

// Each claim guarded: one that throws takes nothing.
const claims = new Map<string, ActionClaim>();

/** Set `owner`'s claim, or with null drop it; another extension's stays. */
export function setActionClaim(owner: string, claim: ActionClaim | null): void {
  if (!claim) {
    claims.delete(owner);
    return;
  }
  claims.set(owner, {
    wants: guardCallback(owner, "action claim wants", (action: string) => claim.wants(action), false),
    onAction: guardCallback(owner, "action claim", (action: string) => claim.onAction(action), false),
  });
}

const inOrder = (): ActionClaim[] =>
  [...claims].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, claim]) => claim);

/** Whether a claim would take `action` now. */
export function actionClaimed(action: string): boolean {
  return TOOL_ACTIONS.has(action) && inOrder().some((claim) => claim.wants(action));
}

/** Hand `action` to the first claim that takes it; whether one did. */
export function claimAction(action: string): boolean {
  return TOOL_ACTIONS.has(action) && inOrder().some((claim) => claim.wants(action) && claim.onAction(action));
}
