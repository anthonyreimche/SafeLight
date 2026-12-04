// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The Preferences window is data-driven: a list of sections grouped into
// "General" (core, each backed by a bespoke component) and "Extensions" (one per
// extension that registered settings, auto-rendered from its declarative fields).
//
// The header search renders every section's real controls and each one hides
// unless its label or hint matches (fields.tsx), so whatever a section shows
// can be found. A section's `keywords` are synonyms that match it as a whole,
// and lend their words to its settings' matches. `items` are only for
// sections whose body can't report its own matches: an extension's custom
// settings component that doesn't use the field primitives.

import { prefTextMatches, sectionContext, type PrefQuery } from "./search";

export type PrefGroup = "General" | "Extensions";

export interface PrefSetting {
  /** Display label. */
  label: string;
  /** Text this setting matches against (label + hint + option labels). */
  terms: string;
}

export interface PrefSection {
  id: string;
  label: string;
  group: PrefGroup;
  keywords: string[];
  /** Settings to match when the body can't say which of its own match. */
  items?: PrefSetting[];
  order?: number;
  /** `query` is the typed text, for a body that highlights it. */
  render: (query: string) => React.ReactNode;
}

/** A section matches as a whole by its title or a synonym. */
export const sectionMatches = (s: PrefSection, q: PrefQuery): boolean =>
  prefTextMatches(q, [s.label, ...s.keywords]);

/** Whether one of the settings a section declares matches, its name and
 *  synonyms helping. */
export const declaredSettingMatches = (s: PrefSection, q: PrefQuery): boolean => {
  const context = sectionContext(s.label, s.keywords);
  return (s.items ?? []).some((it) => prefTextMatches(q, [it.terms], context));
};
