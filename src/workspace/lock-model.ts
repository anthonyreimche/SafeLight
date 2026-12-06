// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A workspace's extension lock as stored, read from places any extension or
// another computer can write (localStorage, a layouts file, git history), so
// every entry is checked before it is believed.

import type { LockedExtension, WorkspaceLock, WorkspaceLockMode } from "@/extensions/types";
import { isPlainObject } from "@/project/fs";
import { isSemver } from "@/update/semver";

export const LOCK_MODES: readonly WorkspaceLockMode[] = ["off", "record", "lock"];
const FROM: readonly LockedExtension["from"][] = ["release", "source", "branch", "dev"];
const KINDS: readonly LockedExtension["kind"][] = ["pixels", "interface", "unknown"];
const REPO = /^[\w.-]+\/[\w.-]+$/;
const SHA256 = /^[0-9a-f]{64}$/;
const EXTENSION_ID = /^[a-z0-9][a-z0-9._-]*$/i;

export const EMPTY_LOCK: WorkspaceLock = Object.freeze({ mode: "off", extensions: Object.freeze({}) });

function readEntry(v: unknown): LockedExtension | null {
  if (!isPlainObject(v)) return null;
  const { version, repo, sha256, from, name, minAppVersion, kind } = v;
  if (typeof version !== "string" || !isSemver(version)) return null;
  const fromOk = FROM.find((f) => f === from);
  if (!fromOk) return null;
  return {
    version,
    repo: typeof repo === "string" && REPO.test(repo) ? repo.toLowerCase() : null,
    sha256: typeof sha256 === "string" && SHA256.test(sha256.toLowerCase()) ? sha256.toLowerCase() : null,
    from: fromOk,
    name: typeof name === "string" && name.trim() ? name.trim() : "",
    ...(typeof minAppVersion === "string" && isSemver(minAppVersion) ? { minAppVersion } : {}),
    kind: KINDS.find((k) => k === kind) ?? "unknown",
  };
}

/** The lock `v` holds, with malformed entries dropped; Off when it isn't one.
 *  `accepted` is believed only from this profile's own storage (`trusted`). */
export function readLock(v: unknown, { trusted = false }: { trusted?: boolean } = {}): WorkspaceLock {
  if (!isPlainObject(v)) return EMPTY_LOCK;
  const mode = LOCK_MODES.find((m) => m === v.mode) ?? "off";
  const extensions: Record<string, LockedExtension> = {};
  if (isPlainObject(v.extensions)) {
    for (const [id, raw] of Object.entries(v.extensions)) {
      const entry = EXTENSION_ID.test(id) ? readEntry(raw) : null;
      if (entry) extensions[id] = { ...entry, name: entry.name || id };
    }
  }
  const app = isPlainObject(v.recorded) && typeof v.recorded.app === "string" ? v.recorded.app : null;
  return {
    mode,
    extensions,
    ...(app ? { recorded: { app } } : {}),
    ...(trusted && v.accepted === true ? { accepted: true } : {}),
  };
}

/** The lock as a mirror or a file carries it: never whether it was accepted. */
export function lockForMirror(lock: WorkspaceLock): Omit<WorkspaceLock, "accepted"> {
  const { accepted: _accepted, ...rest } = lock;
  return rest;
}
