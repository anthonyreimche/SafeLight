// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useT } from ".";
import { LANGUAGES, resolveLanguage, systemLanguages, type LanguageSetting } from "./languages";

export interface LanguageOption {
  value: LanguageSetting;
  label: string;
}

/** The language choices Preferences and the welcome setup offer: following
 *  the system, named with the language that gives now, then every language
 *  named in itself. */
export function useLanguageOptions(): LanguageOption[] {
  const t = useT();
  const system = resolveLanguage("system", systemLanguages());
  const systemName = LANGUAGES.find((l) => l.code === system)?.name ?? system;
  return [
    { value: "system", label: t("language.system", { language: systemName }) },
    ...LANGUAGES.map((l) => ({ value: l.code, label: l.name })),
  ];
}
