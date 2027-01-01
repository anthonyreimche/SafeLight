// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The main process's own words (electron/locales), which a language file carries
// too: electron/language.cjs reads them there, and this is what they are judged by.

import en from "../../electron/locales/en.json";
import type { BuiltInLanguage } from "./languages";

const TABLES = import.meta.glob<Record<string, string>>("../../electron/locales/*.json", { eager: true, import: "default" });

/** Each language's, by its code. One that isn't complete lacks the rest. */
export const SYSTEM_TEXTS = {
  ...Object.fromEntries(Object.entries(TABLES).map(([file, table]) => [file.split("/").at(-1)?.replace(".json", ""), table])),
  en,
} as { en: typeof en } & Record<BuiltInLanguage, Readonly<Record<string, string>>>;
