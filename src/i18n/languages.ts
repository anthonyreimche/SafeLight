// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The languages Safelight's own interface speaks, and how a person's language
// tags (the setting, or the system's list) are matched to one. Codes are BCP 47
// tags: a language, with a script where the script is what tells two written
// forms apart (Chinese).

/** Every language the core catalogue covers, each named in itself so a person
 *  can find their own in a list written in a language they can't read. */
export const LANGUAGES = [
  { code: "en", name: "English" },
  { code: "fr", name: "Français" },
  { code: "de", name: "Deutsch" },
  { code: "zh-Hans", name: "简体中文" },
  { code: "zh-Hant", name: "繁體中文" },
] as const;

export type LanguageCode = (typeof LANGUAGES)[number]["code"];

/** The language of the source catalogue, and the last link of every chain. */
export const SOURCE_LANGUAGE: LanguageCode = "en";

let onlyLanguage: LanguageCode | null = null;

/** Have core's own text outside React speak `language` whatever the setting says:
 *  `slu` and its engine print English. Null follows the setting again. */
export function speakOnly(language: LanguageCode | null): void {
  onlyLanguage = language;
}

export const spokenOnly = (): LanguageCode | null => onlyLanguage;

/** The language setting: "system" follows the system's languages, or a code. */
export type LanguageSetting = "system" | LanguageCode;

const CODES: readonly string[] = LANGUAGES.map((l) => l.code);

export const isLanguageCode = (value: unknown): value is LanguageCode =>
  typeof value === "string" && CODES.includes(value);

// Chinese tags often name a region instead of a script.
const TRADITIONAL_REGIONS = ["tw", "hk", "mo"];

/** `tag` with a Chinese script added from its region when it names none:
 *  zh-TW → zh-Hant-TW, zh / zh-CN → zh-Hans. Other tags are returned as is. */
function withChineseScript(parts: string[]): string[] {
  if (parts[0] !== "zh" || parts[1] === "hans" || parts[1] === "hant") return parts;
  const script = parts[1] && TRADITIONAL_REGIONS.includes(parts[1]) ? "hant" : "hans";
  return ["zh", script, ...parts.slice(1)];
}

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

/** The language the interface speaks for `setting`: the one chosen, or with
 *  "system" (or a stored code this build doesn't have) the first of the
 *  system's `preferred` languages Safelight has, else English. */
export function resolveLanguage(setting: string, preferred: readonly string[]): LanguageCode {
  if (isLanguageCode(setting)) return setting;
  for (const tag of preferred) {
    const found = matchLanguage(tag, CODES);
    if (isLanguageCode(found)) return found;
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
