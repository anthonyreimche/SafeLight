// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The main process's half of a project's history (electron/ipc/git.cjs), as
// core reaches it: through the privileged bridge only, each answer read as
// untrusted, a failure turned back into a GitError with its code.

import type { NativeGitAnswer, NativeGitBridge } from "@/extensions/api/native-bridge";
import { privilegedGit } from "@/native/privileged";
import type { GitErrorCode } from "@/extensions/api/git";

export type { GitErrorCode };

const CODES: ReadonlySet<string> = new Set<GitErrorCode>([
  "unavailable", "no-project", "not-initialized", "not-open", "read-only-folder", "read-only-open",
  "main-window-only", "author-needed", "not-found", "name-taken", "bad-name", "bad-path", "moved",
  "too-new", "too-large", "damaged", "auth-required", "remote-refused", "remote-rejected",
  "remote-unsupported", "network", "cancelled", "not-yet",
]);

/** Why a history call failed. `detail` names what it failed on: a remote's
 *  address for auth-required, a ref for not-found. */
export class GitError extends Error {
  readonly code: GitErrorCode;
  readonly detail: string | null;
  constructor(code: GitErrorCode, message: string, detail: string | null = null) {
    super(message);
    this.name = "GitError";
    this.code = code;
    this.detail = detail;
  }
}

/** The calls the main process answers, by name. */
export type GitCall = Exclude<keyof NativeGitBridge, "onChanged" | "onProgress">;

export interface GitBridge {
  call<T>(name: GitCall, ...args: unknown[]): Promise<T>;
  onChanged(cb: (gitdir: string) => void): () => void;
  onProgress(cb: (event: { requestId: string; phase: string; loaded: number; total: number | null }) => void): () => void;
}

function read<T>(answer: NativeGitAnswer | unknown): T {
  if (answer && typeof answer === "object" && "ok" in answer) return (answer as { ok: T }).ok;
  if (answer && typeof answer === "object" && "error" in answer) {
    const error = (answer as { error: unknown }).error;
    const { code, message, detail } = (error && typeof error === "object" ? error : {}) as Record<string, unknown>;
    throw new GitError(
      typeof code === "string" && CODES.has(code) ? (code as GitErrorCode) : "damaged",
      typeof message === "string" ? message : "The history couldn't be read.",
      typeof detail === "string" ? detail : null,
    );
  }
  throw new GitError("damaged", "Safelight gave an answer about the history that it can't read.");
}

export function bridgeOver(native: NativeGitBridge): GitBridge {
  return {
    call: async <T>(name: GitCall, ...args: unknown[]) => read<T>(await native[name](...args)),
    onChanged: (cb) =>
      native.onChanged((event) => {
        if (event && typeof event.gitdir === "string") cb(event.gitdir);
      }),
    onProgress: (cb) =>
      native.onProgress((event) => {
        if (!event || typeof event.requestId !== "string") return;
        cb({
          requestId: event.requestId,
          phase: typeof event.phase === "string" ? event.phase : "",
          loaded: typeof event.loaded === "number" ? event.loaded : 0,
          total: typeof event.total === "number" ? event.total : null,
        });
      }),
  };
}

let bridge: GitBridge | null | undefined;

/** The `slu` engine's hidden page: it writes catalogues under their writer
 *  lock while the app may hold a history open, so it never writes one. */
const inEngine = (): boolean => typeof location !== "undefined" && /\/engine\.html$/.test(location.pathname);

/** The history bridge, or null in the browser build and the engine. */
export function gitBridge(): GitBridge | null {
  if (bridge === undefined) {
    const native = inEngine() ? null : privilegedGit();
    bridge = native ? bridgeOver(native) : null;
  }
  return bridge;
}
