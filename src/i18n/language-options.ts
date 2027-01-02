// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useSettings } from "@/state/settings-store";
import { useT } from ".";
import { offeredLanguages, resolveLanguage, systemLanguages, type LanguageSetting } from "./languages";

export interface LanguageOption {
  value: LanguageSetting;
  label: string;
}

export interface LanguageChoice {
  options: LanguageOption[];
  /** The option that is on: following the system, when the setting is a language
   *  whose file is gone. */
  chosen: LanguageSetting;
}

/** The language choices Preferences and the welcome setup offer: following
 *  the system, named with the language that gives now, then every language
 *  named in itself, those added from a file last. */
export function useLanguageChoice(): LanguageChoice {
  const t = useT();
  const setting = useSettings((s) => s.language);
  const system = resolveLanguage("system", systemLanguages());
  const languages = offeredLanguages();
  const systemName = languages.find((l) => l.code === system)?.name ?? system;
  const options = [
    { value: "system", label: t("language.system", { language: systemName }) },
    ...languages.map((l) => ({ value: l.code, label: l.name })),
  ];
  return { options, chosen: options.some((o) => o.value === setting) ? setting : "system" };
}
