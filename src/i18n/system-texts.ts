// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The main process's own words (electron/locales), which a language file carries
// too: electron/language.cjs reads them there, and this is what they are judged by.

import de from "../../electron/locales/de.json";
import en from "../../electron/locales/en.json";
import fr from "../../electron/locales/fr.json";
import zhHans from "../../electron/locales/zh-Hans.json";
import zhHant from "../../electron/locales/zh-Hant.json";
import type { BuiltInLanguage } from "./languages";

export const SYSTEM_TEXTS: Readonly<Record<BuiltInLanguage, Readonly<Record<string, string>>>> = {
  en,
  fr,
  de,
  "zh-Hans": zhHans,
  "zh-Hant": zhHant,
};
