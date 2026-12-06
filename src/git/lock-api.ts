// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What a checkout of a whole commit asks of the workspace extension lock
// (#332): use the extension versions the commit's workspace recorded, and let
// them go again. #332 provides the two calls (provideWorkspaceLock); until it
// does, they do nothing. A checkout of some photos only never calls them.

export interface WorkspaceLockSource {
  source: "checkout";
  /** "checkout:<commit id>": which apply this is, so a release lets go of it. */
  key: string;
  /** Shown to the person: the commit's message. */
  name: string;
}

export interface WorkspaceLockApi {
  /** Use the versions `lock` records, as the workspace lock's own setting allows. */
  applyWorkspaceLock(lock: unknown, from: WorkspaceLockSource): Promise<void>;
  /** Put the installed versions back. */
  releaseWorkspaceLock(): Promise<void>;
}

const none: WorkspaceLockApi = {
  applyWorkspaceLock: async () => {},
  releaseWorkspaceLock: async () => {},
};

let provided: WorkspaceLockApi = none;

/** Called once by the workspace lock (#332). */
export function provideWorkspaceLock(api: WorkspaceLockApi): void {
  provided = api;
}

export const workspaceLock = (): WorkspaceLockApi => provided;
