// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The workspace lock's entry points for the rest of core (#332), such as a git
// history checkout (#331): bring back the versions a workspace's lock keeps,
// and put the installed ones back. A checkout passes `source: "checkout"` and
// `key: "checkout:<commit>"`, and releases on restore-to-head, branch switch
// and project close; a checkout's swap never survives a restart, and it always
// asks first.

import { applyWorkspaceLock, releaseWorkspaceLock } from "./apply";
import { provideWorkspaceLock } from "@/git/lock-api";

export { applyWorkspaceLock, releaseWorkspaceLock };
export type { LockSource } from "./apply";
export type { WorkspaceLock } from "@/extensions/types";
export { lockForMirror, readLock } from "./lock-model";

/** What git history's `provideWorkspaceLock` takes (src/git/lock-api.ts). */
export const workspaceLockProvider = { applyWorkspaceLock, releaseWorkspaceLock } as const;

/** Lets a checkout of a whole commit use the versions its workspace kept. */
export function connectGitHistory(): void {
  provideWorkspaceLock(workspaceLockProvider);
}
