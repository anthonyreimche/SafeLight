// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The interface's language (#326). `t` translates a core key in the language in
// use now, for code outside React; components call `useT()`, which re-renders
// them when the language changes, so a new choice applies without a restart.

import { useMemo } from "react";
import { useSettings, getSettings } from "@/state/settings-store";
import { coreTables, useAddedLanguages, type AddedLanguage } from "./added-languages";
import type { CoreKey } from "./catalogue";
import type { MessageValues } from "./format";
import {
  intlLocales,
  languageChain,
  resolveLanguage,
  SOURCE_LANGUAGE,
  spokenOnly,
  systemLanguages,
  type LanguageCode,
} from "./languages";
import { translateWith } from "./lookup";
import { saidBy } from "./message-error";

export type { CoreKey } from "./catalogue";
export { isCoreKey } from "./catalogue";
export type { Message, MessageValues, PluralMessage } from "./format";
export { intlLocales, LANGUAGES, type LanguageCode, type LanguageSetting } from "./languages";

/** Translates a core key, filling its placeholders from `values`. */
export type Translate = (key: CoreKey, values?: MessageValues) => string;

/** The language the interface speaks now. */
export const currentLanguage = (): LanguageCode =>
  resolveLanguage(getSettings().language, systemLanguages());

const translators = new Map<LanguageCode, Translate>();
let translatorsOf: readonly AddedLanguage[] | null = null;

/** The translator for `language`, one per language so its identity is stable
 *  while the language, and what was added to it from a file, is. */
function translatorFor(language: LanguageCode): Translate {
  const { languages } = useAddedLanguages.getState();
  if (translatorsOf !== languages) {
    translators.clear();
    translatorsOf = languages;
  }
  let translate = translators.get(language);
  if (!translate) {
    const tables = coreTables();
    const chain = languageChain(language, undefined);
    translate = (key, values) => translateWith(tables, chain, key, values);
    translators.set(language, translate);
  }
  return translate;
}

/** `key` in the language in use now. Not reactive: in a component, use useT. */
export const t: Translate = (key, values) => translatorFor(spokenOnly() ?? currentLanguage())(key, values);

/** An object with the same fields as `keys`, each its message in the language in
 *  use when it is read: names core hands to extensions as plain objects. */
export function translatedLabels<K extends string>(keys: Readonly<Record<K, CoreKey>>): Readonly<Record<K, string>> {
  const labels = {} as Record<K, string>;
  for (const name of Object.keys(keys) as K[])
    Object.defineProperty(labels, name, { enumerable: true, get: () => t(keys[name]) });
  return Object.freeze(labels);
}

/** `key` in English, for a search that takes a thing's English name in every
 *  language, for a log and for an issue report. */
export const tEnglish: Translate = (key, values) => translatorFor(SOURCE_LANGUAGE)(key, values);

/** What `error` says, in the language in use when it was made from a catalogue
 *  message (message-error.ts); any other's message as it came. */
export function shownMessage(error: unknown): string {
  const from = saidBy(error);
  if (!from) return error instanceof Error ? error.message : String(error);
  const { key, values } = from;
  return t(
    key,
    values &&
      Object.fromEntries(Object.entries(values).map(([name, v]) => [name, v instanceof Error ? shownMessage(v) : v])),
  );
}

/** "A", "A and B", "A, B and C" in `language` (Canadian English's list has no
 *  comma before "and"). */
export const listed = (names: readonly string[], language: LanguageCode = spokenOnly() ?? currentLanguage()): string =>
  new Intl.ListFormat(intlLocales(language), { type: "conjunction" }).format(names);

/** "A", "A or B", "A, B or C", in the language in use. */
export const listedOr = (names: readonly string[]): string => {
  const language = spokenOnly() ?? currentLanguage();
  return new Intl.ListFormat(intlLocales(language), { type: "disjunction" }).format(names);
};

/** A date and time, worded in `language`. */
export const dateTimeText = (ms: number, language: LanguageCode = spokenOnly() ?? currentLanguage()): string =>
  new Intl.DateTimeFormat(intlLocales(language), { dateStyle: "medium", timeStyle: "short" }).format(ms);

/** Whole sentences run together, spaced as the language spaces them. */
export const sentences = (parts: readonly string[]): string => parts.join(t("common.sentenceGap"));

/** React hook: the language in use, re-rendering when it changes, and when a file
 *  adds to the languages there are. */
export function useLanguage(): LanguageCode {
  const setting = useSettings((s) => s.language);
  const added = useAddedLanguages((s) => s.languages);
  return useMemo(() => resolveLanguage(setting, systemLanguages()), [setting, added]);
}

/** React hook: a translator for the language in use. It changes identity with
 *  the language, so memoised text that lists it as a dependency follows too. */
export function useT(): Translate {
  return translatorFor(useLanguage());
}
