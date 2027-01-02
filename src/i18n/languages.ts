// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The languages Safelight's own interface speaks, those it comes with and those
// added from a file (added-languages.ts), and how a person's language tags (the
// setting, or the system's list) are matched to one. Codes are BCP 47 tags: a
// language, with a script where the script is what tells two written forms apart
// (Chinese).

import { LANGUAGES } from "./language-list";
import { SOURCE_LANGUAGE, withChineseScript } from "./language-tags";

export { LANGUAGES } from "./language-list";
export { canonicalTag, isLanguageTag, SOURCE_LANGUAGE } from "./language-tags";

export type BuiltInLanguage = (typeof LANGUAGES)[number]["code"];

/** The BCP 47 tag of a language Safelight speaks: one of LANGUAGES, or one added
 *  from a file. */
export type LanguageCode = string;

export interface Language {
  code: LanguageCode;
  name: string;
}

let onlyLanguage: LanguageCode | null = null;

/** Have core's own text outside React speak `language` whatever the setting says:
 *  `slu` and its engine print English. Null follows the setting again. */
export function speakOnly(language: LanguageCode | null): void {
  onlyLanguage = language;
}

export const spokenOnly = (): LanguageCode | null => onlyLanguage;

/** The language setting: "system" follows the system's languages, or a code. */
export type LanguageSetting = LanguageCode;

const BUILT_IN: readonly string[] = LANGUAGES.map((l) => l.code);

export const isBuiltInLanguage = (code: string): code is BuiltInLanguage => BUILT_IN.includes(code);

let offered: readonly Language[] = LANGUAGES;

/** Every language the interface can speak now: LANGUAGES, then the added ones. */
export const offeredLanguages = (): readonly Language[] => offered;

/** Offer `added` beside LANGUAGES. A code Safelight comes with stays as it is. */
export function offerLanguages(added: readonly Language[]): void {
  offered = [...LANGUAGES, ...added.filter((l) => !isBuiltInLanguage(l.code))];
}

export const isLanguageCode = (value: unknown): value is LanguageCode =>
  offered.some((l) => l.code === value);

/** The locales to give Intl for `language`: Canadian English for English, and for
 *  a language Intl doesn't know, whatever the computer's own is. */
export const intlLocales = (language: LanguageCode): string[] =>
  language === SOURCE_LANGUAGE ? ["en-CA"] : [language, "en-CA"];

/** The tag in `offered` that best serves `tag`: the same tag, else ever
 *  shorter prefixes of it (fr-CA → fr, zh-Hant-HK → zh-Hant), matched without
 *  regard to case. Null when none of it is offered. */
export function matchLanguage(tag: string, offered: readonly string[]): string | null {
  if (!tag) return null;
  const byLower = new Map(offered.map((o) => [o.toLowerCase(), o]));
  const parts = withChineseScript(tag.toLowerCase().split(/[-_]/));
  for (let n = parts.length; n > 0; n--) {
    const found = byLower.get(parts.slice(0, n).join("-"));
    if (found) return found;
  }
  return null;
}

const RIGHT_TO_LEFT = ["Arab", "Hebr", "Thaa", "Syrc", "Nkoo", "Adlm", "Rohg"];

/** Whether `language` is written from right to left. */
export function isRightToLeft(language: LanguageCode): boolean {
  try {
    return RIGHT_TO_LEFT.includes(new Intl.Locale(language).maximize().script ?? "");
  } catch {
    return false;
  }
}

/** Tell the page its language, for screen readers, hyphens and fonts. The layout
 *  stays left to right; a right-to-left language's texts run their own way in it
 *  (sl-rtl-text in index.css). */
export function markPageLanguage(language: LanguageCode): void {
  document.documentElement.lang = language;
  document.documentElement.classList.toggle("sl-rtl-text", isRightToLeft(language));
}

/** The language the interface speaks for `setting`: the one chosen, or with
 *  "system" (or a stored code this build doesn't have) the first of the
 *  system's `preferred` languages Safelight has, else English. */
export function resolveLanguage(setting: string, preferred: readonly string[]): LanguageCode {
  if (isLanguageCode(setting)) return setting;
  const codes = offered.map((l) => l.code);
  for (const tag of preferred) {
    const found = matchLanguage(tag, codes);
    if (found) return found;
  }
  return SOURCE_LANGUAGE;
}

/** The languages to look a message up in, in order and once each: `language`,
 *  each shorter prefix of it, then `fallback` when given, then English. */
export function languageChain(language: string, fallback: string | undefined): string[] {
  const chain: string[] = [];
  const add = (code: string) => {
    if (code && !chain.includes(code)) chain.push(code);
  };
  const parts = language.split("-");
  for (let n = parts.length; n > 0; n--) add(parts.slice(0, n).join("-"));
  if (fallback) add(fallback);
  add(SOURCE_LANGUAGE);
  return chain;
}

/** The system's languages, most preferred first (Electron: the OS's). */
export function systemLanguages(): readonly string[] {
  if (typeof navigator === "undefined") return [];
  if (navigator.languages?.length) return navigator.languages;
  return navigator.language ? [navigator.language] : [];
}
