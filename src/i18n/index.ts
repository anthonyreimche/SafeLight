// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The interface's language (#326). `t` translates a core key in the language in
// use now, for code outside React; components call `useT()`, which re-renders
// them when the language changes, so a new choice applies without a restart.

import { useMemo } from "react";
import { useSettings, getSettings } from "@/state/settings-store";
import { CATALOGUES, type CoreKey } from "./catalogue";
import type { MessageValues } from "./format";
import { resolveLanguage, SOURCE_LANGUAGE, systemLanguages, type LanguageCode } from "./languages";
import { translateWith } from "./lookup";

export type { CoreKey } from "./catalogue";
export { isCoreKey } from "./catalogue";
export type { Message, MessageValues, PluralMessage } from "./format";
export { LANGUAGES, type LanguageCode, type LanguageSetting } from "./languages";

/** Translates a core key, filling its placeholders from `values`. */
export type Translate = (key: CoreKey, values?: MessageValues) => string;

/** The language the interface speaks now. */
export const currentLanguage = (): LanguageCode =>
  resolveLanguage(getSettings().language, systemLanguages());

const translators = new Map<LanguageCode, Translate>();

/** The translator for `language`, one per language so its identity is stable
 *  while the language is. */
function translatorFor(language: LanguageCode): Translate {
  let translate = translators.get(language);
  if (!translate) {
    const chain = language === SOURCE_LANGUAGE ? [language] : [language, SOURCE_LANGUAGE];
    translate = (key, values) => translateWith(CATALOGUES, chain, key, values);
    translators.set(language, translate);
  }
  return translate;
}

/** `key` in the language in use now. Not reactive: in a component, use useT. */
export const t: Translate = (key, values) => translatorFor(currentLanguage())(key, values);

/** React hook: the language in use, re-rendering when it changes. */
export function useLanguage(): LanguageCode {
  const setting = useSettings((s) => s.language);
  return useMemo(() => resolveLanguage(setting, systemLanguages()), [setting]);
}

/** React hook: a translator for the language in use. It changes identity with
 *  the language, so memoised text that lists it as a dependency follows too. */
export function useT(): Translate {
  return translatorFor(useLanguage());
}
