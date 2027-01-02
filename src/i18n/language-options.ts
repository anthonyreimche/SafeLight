// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useSettings } from "@/state/settings-store";
import { listed, useT, type Translate } from ".";
import { LANGUAGES, type ShippedLanguage } from "./language-list";
import { offeredLanguages, resolveLanguage, systemLanguages, type LanguageSetting } from "./languages";

export interface LanguageOption {
  value: LanguageSetting;
  label: string;
  /** Who translated it, and whether it still needs someone to read it. */
  note?: string;
}

const SHIPPED: readonly ShippedLanguage[] = LANGUAGES;

/** The languages Safelight comes with that no native speaker has read, by name. */
export const needingReader = (): string[] => SHIPPED.filter((l) => l.needsReader).map((l) => l.name);

function translationNote(code: string, t: Translate): string | undefined {
  const { community, needsReader, translators } = SHIPPED.find((l) => l.code === code) ?? {};
  const names = translators && listed(translators);
  const said = [
    names && t(community ? "language.note.community" : "language.note.corrected", { names }),
    needsReader && t("language.note.needsReader"),
  ];
  return said.filter(Boolean).join("\n") || undefined;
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
  const options: LanguageOption[] = [
    { value: "system", label: t("language.system", { language: systemName }) },
    ...languages.map((l) => ({ value: l.code, label: l.name, note: translationNote(l.code, t) })),
  ];
  return { options, chosen: options.some((o) => o.value === setting) ? setting : "system" };
}
