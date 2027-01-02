// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The languages Safelight comes with. A translation sent in by someone adds or
// changes a line here (build-scripts/translation-request.mjs), and the website
// reads the list from this file: keep each language on one line of plain values.

export interface ShippedLanguage {
  code: string;
  /** In the language itself, so a person can find their own in a list written in
   *  a language they can't read. */
  name: string;
  /** Sent in from outside, and shown in English where it has nothing. */
  community?: true;
  /** Nobody who grew up with it has read it yet. */
  needsReader?: true;
  /** Who translated or corrected it, as they want to be named. */
  translators?: readonly string[];
}

export const LANGUAGES = [
  { code: "en", name: "English" },
  { code: "fr", name: "Français", needsReader: true },
  { code: "de", name: "Deutsch", needsReader: true },
  { code: "zh-Hans", name: "简体中文", needsReader: true },
  { code: "zh-Hant", name: "繁體中文", needsReader: true },
] as const satisfies readonly ShippedLanguage[];
