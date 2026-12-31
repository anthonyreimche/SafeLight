// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { AiUse } from "./types";

/** A manifest's `ai`, or undefined when it says neither thing the store can show. */
export const aiUseOf = (value: unknown): AiUse | undefined =>
  value === "local" || value === "server" ? value : undefined;
