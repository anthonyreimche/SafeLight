// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The extensions that didn't start: their activate threw or didn't finish, or
// they need a newer Safelight than this one and were never imported. Kept
// for the Extensions window to name on their rows; it forgets one when the
// extension starts, is stopped or is swept.

import { create } from "zustand";
import type { Translate } from "@/i18n";
import { MessageError } from "@/i18n/message-error";
import { ExtensionTimeoutError } from "./guard";

/** `message` is as the extension or the log words it. */
export type StartFailure =
  | { reason: "threw" | "timed out"; message: string }
  /** `version`: the Safelight it needs. */
  | { reason: "needs app"; message: string; version: string };

/** The extensions that failed to start, by extension id. */
export const useStartFailures = create<Record<string, StartFailure>>(() => ({}));

/** What the extension's row, and an issue report, say of a start that failed. */
export const startFailureText = (t: Translate, failure: StartFailure): string => {
  switch (failure.reason) {
    case "timed out":
      return t("extensions.failure.slow");
    case "needs app":
      return t("store.versions.needsApp", { version: failure.version });
    case "threw":
      return t("extensions.failure.threw", { error: failure.message });
  }
};

export function recordStartFailure(extensionId: string, error: unknown): void {
  useStartFailures.setState({
    [extensionId]: {
      reason: error instanceof ExtensionTimeoutError ? "timed out" : "threw",
      message: error instanceof Error ? error.message : String(error),
    },
  });
}

/** Record an extension left unstarted because it needs Safelight `version`,
 *  newer than this build. Returns the error that says so. */
export function recordAppBlock(extensionId: string, version: string): MessageError {
  const error = new MessageError("store.versions.needsApp", { version });
  useStartFailures.setState({ [extensionId]: { reason: "needs app", message: error.message, version } });
  return error;
}

export function forgetStartFailure(extensionId: string): void {
  if (!(extensionId in useStartFailures.getState())) return;
  const { [extensionId]: _gone, ...rest } = useStartFailures.getState();
  useStartFailures.setState(rest, true);
}
