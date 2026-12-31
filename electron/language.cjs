// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The words the main process shows itself: its crash and permission prompts, the
// macOS menu, and the reasons an update or an install fails. They follow the
// language setting, which the window reports and a file keeps for the next
// launch, so a prompt that comes before any window speaks it too. Nothing chosen
// is English: `slu` runs these modules as well, and prints English.

const fs = require("node:fs");

const TABLES = {
  en: require("./locales/en.json"),
  fr: require("./locales/fr.json"),
  de: require("./locales/de.json"),
  "zh-Hans": require("./locales/zh-Hans.json"),
  "zh-Hant": require("./locales/zh-Hant.json"),
};

/** The setting that follows the computer's languages. */
const SYSTEM = "system";

const TRADITIONAL_REGIONS = ["tw", "hk", "mo"];

/** The language `tag` is best served by, or null: the rule of matchLanguage in
 *  src/i18n/languages.ts, which the main process can't load. */
function languageFor(tag) {
  const [primary, ...rest] = String(tag).toLowerCase().split(/[-_]/);
  if (primary !== "zh") return Object.hasOwn(TABLES, primary) ? primary : null;
  const traditional = rest[0] === "hant" || (rest[0] !== "hans" && TRADITIONAL_REGIONS.includes(rest[0]));
  return traditional ? "zh-Hant" : "zh-Hans";
}

/** The language for `setting`: the one chosen, or the first of the computer's
 *  `preferred` languages Safelight has, else English. */
function resolveLanguage(setting, preferred) {
  if (Object.hasOwn(TABLES, setting)) return setting;
  for (const tag of preferred) {
    const found = languageFor(tag);
    if (found) return found;
  }
  return "en";
}

/** `value` as a language setting, or null when it isn't one. */
const parseSetting = (value) =>
  value === SYSTEM || (typeof value === "string" && Object.hasOwn(TABLES, value)) ? value : null;

let current = () => "en";

/** Speak the language `resolve` answers, asked each time: the computer's own
 *  languages can't be read until the app is ready. */
function speak(resolve) {
  current = resolve;
}

/** The message `key` in the language in use, its {placeholders} filled from `values`. */
function say(key, values = {}) {
  const message = TABLES[current()][key] ?? TABLES.en[key] ?? key;
  return message.replace(/\{(\w+)\}/g, (hole, name) => (Object.hasOwn(values, name) ? String(values[name]) : hole));
}

/**
 * The language setting as the main process keeps it, in `file`.
 * @param {{ file: string, systemLanguages: () => readonly string[] }} deps
 */
function createLanguageSetting({ file, systemLanguages }) {
  let setting;
  try {
    setting = parseSetting(fs.readFileSync(file, "utf8").trim());
  } catch {}
  setting ??= SYSTEM;
  return {
    language: () => resolveLanguage(setting, setting === SYSTEM ? systemLanguages() : []),
    /** Take the setting the window reports. True when it changed. */
    choose(value) {
      const chosen = parseSetting(value);
      if (!chosen || chosen === setting) return false;
      setting = chosen;
      try {
        fs.writeFileSync(file, chosen);
      } catch (e) {
        console.warn("[safelight] couldn't keep the language setting:", e);
      }
      return true;
    },
  };
}

module.exports = { createLanguageSetting, resolveLanguage, say, speak };
