// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// How a language is named in code: BCP 47 tags, checked and written one way. Kept
// free of which languages Safelight has, as the website uses it too.

/** The language of the source catalogue, and the last link of every chain. */
export const SOURCE_LANGUAGE = "en";

// Letters and digits in dash-separated parts: nothing that could step out of a
// folder when it names a file.
const TAG = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8}){0,3}$/;

/** Whether `value` has the shape of a BCP 47 tag, of a language Safelight has or not. */
export const isLanguageTag = (value: unknown): value is string => typeof value === "string" && TAG.test(value);

/** `value` as the one way its tag is written (pt-br → pt-BR, zh-TW → zh-Hant-TW),
 *  or null when it isn't a tag. */
export function canonicalTag(value: unknown): string | null {
  if (!isLanguageTag(value)) return null;
  try {
    return Intl.getCanonicalLocales(withChineseScript(value.toLowerCase().split("-")).join("-"))[0] ?? null;
  } catch {
    return null;
  }
}

// Chinese tags often name a region instead of a script.
const TRADITIONAL_REGIONS = ["tw", "hk", "mo"];

/** `tag` with a Chinese script added from its region when it names none:
 *  zh-TW → zh-Hant-TW, zh / zh-CN → zh-Hans. Other tags are returned as is. */
export function withChineseScript(parts: string[]): string[] {
  if (parts[0] !== "zh" || parts[1] === "hans" || parts[1] === "hant") return parts;
  const script = parts[1] && TRADITIONAL_REGIONS.includes(parts[1]) ? "hant" : "hans";
  return ["zh", script, ...parts.slice(1)];
}
