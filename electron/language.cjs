// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The words the main process shows itself: its crash and permission prompts, the
// macOS menu, and the reasons an update or an install fails. They follow the
// language setting, which the window reports and a file keeps for the next
// launch, so a prompt that comes before any window speaks it too. A language
// added from a file (language-files.cjs) is spoken as those Safelight comes with.
// Nothing chosen is English: `slu` runs these modules as well, and prints English.

const fs = require("node:fs");
const { createLanguageFiles } = require("./language-files.cjs");
const TABLES = require("./locales/index.cjs");

/** The languages Safelight was translated into by its makers; the others were sent in. */
const OWN_LANGUAGES = ["en", "fr", "de", "zh-Hans", "zh-Hant"];

/** The setting that follows the computer's languages. */
const SYSTEM = "system";

/** The languages added from a file: their codes, and each one's messages. */
let added = { codes: () => [], table: (_code) => ({}) };

const isBuiltIn = (code) => Object.hasOwn(TABLES, code);
const isLanguage = (code) => isBuiltIn(code) || added.codes().includes(code);

/** Speak the languages kept in `dir` too. Returns what adds and removes them. */
function keepLanguagesIn(dir) {
  const files = createLanguageFiles({ dir, english: TABLES.en, isBuiltIn });
  added = files;
  return files;
}

const TRADITIONAL_REGIONS = ["tw", "hk", "mo"];

/** `tag`, then each shorter prefix of it, a Chinese one with its script. */
function* prefixes(tag) {
  let parts = tag.split("-");
  if (parts[0].toLowerCase() === "zh" && !/^han[st]$/i.test(parts[1] ?? "")) {
    const traditional = TRADITIONAL_REGIONS.includes((parts[1] ?? "").toLowerCase());
    parts = ["zh", traditional ? "Hant" : "Hans", ...parts.slice(1)];
  }
  for (let n = parts.length; n > 0; n--) yield parts.slice(0, n).join("-");
}

/** The language `tag` is best served by, or null: the rule of matchLanguage in
 *  src/i18n/languages.ts, which the main process can't load. */
function languageFor(tag) {
  const offered = new Map([...Object.keys(TABLES), ...added.codes()].map((code) => [code.toLowerCase(), code]));
  for (const prefix of prefixes(String(tag).replace(/_/g, "-"))) {
    const found = offered.get(prefix.toLowerCase());
    if (found) return found;
  }
  return null;
}

/** The language for `setting`: the one chosen, or the first of the computer's
 *  `preferred` languages Safelight has, else English. */
function resolveLanguage(setting, preferred) {
  if (isLanguage(setting)) return setting;
  for (const tag of preferred) {
    const found = languageFor(tag);
    if (found) return found;
  }
  return "en";
}

/** `value` as a language setting, or null when it isn't one. */
const parseSetting = (value) =>
  value === SYSTEM || (typeof value === "string" && isLanguage(value)) ? value : null;

let current = () => "en";

/** Speak the language `resolve` answers, asked each time: the computer's own
 *  languages can't be read until the app is ready. */
function speak(resolve) {
  current = resolve;
}

// A question that gives an extension more than it has. Words from a stranger, in a
// file or sent in, could say anything there, or swap the two answers, so the
// English stands beside them.
const PERMISSION = /^consent\./;
const LONG_TEXT = /\.(?:detail|plain)$/;

function messageFor(key) {
  const english = TABLES.en[key] ?? key;
  for (const code of prefixes(current())) {
    const fromFile = added.table(code)[key];
    const text = fromFile ?? (isBuiltIn(code) ? TABLES[code][key] : undefined);
    if (text === undefined) continue;
    if (!PERMISSION.test(key) || (fromFile === undefined && OWN_LANGUAGES.includes(code))) return text;
    return LONG_TEXT.test(key) ? `${text}\n\n${english}` : `${text} (${english})`;
  }
  return english;
}

/** The message `key` in the language in use, its {placeholders} filled from `values`. */
function say(key, values = {}) {
  return messageFor(key).replace(/\{(\w+)\}/g, (hole, name) => (Object.hasOwn(values, name) ? String(values[name]) : hole));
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

module.exports = { createLanguageSetting, keepLanguagesIn, resolveLanguage, say, speak };
