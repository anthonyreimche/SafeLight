// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Message } from "./format";

/** One area's translation of its English table: only keys English has, so a
 *  key renamed or removed in English fails the type check where it's stale.
 *  Partial, so a new language can land before it's complete; the catalogue
 *  test holds the shipped ones to every key. */
export type Translation<English> = Partial<Record<keyof English, Message>>;
