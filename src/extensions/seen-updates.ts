// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The updates the person has already been shown. The dot on the Extensions
// button marks only what came since they last had the window open; the count
// inside the window is of everything still waiting.

import { useEffect, useMemo } from "react";
import { create } from "zustand";
import { offeredCoreUpdate, useCoreUpdate } from "@/update/update-checker";
import { CORE_EXTENSION_ID } from "./core-extension";
import { usePins } from "./pins";
import { useExtStoreUI, type ExtUpdateInfo } from "./store-ui";

const SEEN_KEY = "sl_ext_updates_seen";

/** Extension id → version; Safelight's own is under the core extension's id. */
type Versions = Readonly<Record<string, string>>;

function loadSeen(): Versions {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "{}");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    return Object.fromEntries(
      Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === "string"),
    );
  } catch {
    return {};
  }
}

export const useSeenUpdates = create<{ seen: Versions }>(() => ({ seen: loadSeen() }));

/** Whether an update is one to point out: not for an extension kept at its
 *  version, nor one that already failed to start here. */
export const countsAsUpdate = (update: ExtUpdateInfo, kept: boolean): boolean =>
  update.hasUpdate && !!update.latestTag && update.failed?.version !== update.latestTag && !kept;

function useWaitingUpdates(): Versions {
  const updates = useExtStoreUI((s) => s.updates);
  const pins = usePins((s) => s.pins);
  const core = useCoreUpdate(offeredCoreUpdate);
  return useMemo(() => {
    const waiting: Record<string, string> = {};
    for (const [id, update] of Object.entries(updates))
      if (update.latestTag && countsAsUpdate(update, !!pins[id])) waiting[id] = update.latestTag;
    if (core) waiting[CORE_EXTENSION_ID] = core.version;
    return waiting;
  }, [updates, pins, core]);
}

const unseen = (waiting: Versions, seen: Versions): [string, string][] =>
  Object.entries(waiting).filter(([id, version]) => seen[id] !== version);

/** How many updates came since the Extensions window was last open. */
export function useNewUpdates(): number {
  const waiting = useWaitingUpdates();
  const seen = useSeenUpdates((s) => s.seen);
  return unseen(waiting, seen).length;
}

/** While `open`, every update waiting counts as seen, also one found meanwhile. */
export function useMarkUpdatesSeen(open: boolean): void {
  const waiting = useWaitingUpdates();
  useEffect(() => {
    if (!open) return;
    const { seen } = useSeenUpdates.getState();
    if (unseen(waiting, seen).length === 0) return;
    const next = { ...seen, ...waiting };
    useSeenUpdates.setState({ seen: next });
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify(next));
    } catch {}
  }, [open, waiting]);
}
