// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The extensions that didn't start: their activate threw or didn't finish, or
// they need a newer Safelight than this one and were never imported. Kept
// for the Extensions window to name on their rows; it forgets one when the
// extension starts, is stopped or is swept.

import { create } from "zustand";
import { ExtensionTimeoutError } from "./guard";

export interface StartFailure {
  reason: "threw" | "timed out" | "needs app";
  message: string;
}

/** The extensions that failed to start, by extension id. */
export const useStartFailures = create<Record<string, StartFailure>>(() => ({}));

/** What the extension's row, and an issue report, say of a start that failed. */
export const startFailureText = (failure: StartFailure): string => {
  switch (failure.reason) {
    case "timed out":
      return "Didn't start: it took too long to start.";
    case "needs app":
      return failure.message;
    case "threw":
      return `Didn't start: ${failure.message}`;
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

/** Record an extension left unstarted because its manifest's minAppVersion is
 *  above this build; `block` is appBlock's wording of why. */
export function recordAppBlock(extensionId: string, block: string): void {
  useStartFailures.setState({ [extensionId]: { reason: "needs app", message: block } });
}

export function forgetStartFailure(extensionId: string): void {
  if (!(extensionId in useStartFailures.getState())) return;
  const { [extensionId]: _gone, ...rest } = useStartFailures.getState();
  useStartFailures.setState(rest, true);
}
