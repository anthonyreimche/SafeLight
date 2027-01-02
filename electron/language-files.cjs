// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The languages people added from a file, kept in <userData>/languages for the
// windows (src/i18n/kept-languages.ts) and for the words the main process says
// itself (language.cjs). A file comes from a stranger. The window judges its
// texts as it is added; the few used here are judged again as they are read, by
// the rules of reviewText in src/i18n/language-file.ts, which the main process
// can't load.

const fs = require("node:fs");
const path = require("node:path");
const { writeAtomicSync } = require("./atomic-write.cjs");

// The limit of src/i18n/language-file.ts.
const MAX_FILE_CHARS = 8 * 1024 * 1024;
const MAX_LANGUAGES = 64;
const TAG = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8}){0,3}$/;
// The prefix keeps a code such as `con` from being a name Windows refuses.
const FILE = /^language-([A-Za-z0-9-]+)\.json$/;
const HIDDEN = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u2028-\u202E\u2060-\u2069\uFEFF]/;

/** @param {unknown} v @returns {v is Record<string, unknown>} */
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

/** @param {string} text */
const placeholders = (text) =>
  [...new Set([...text.matchAll(/\{\{|\}\}|\{([A-Za-z0-9_]+)\}/g)].flatMap((m) => (m[1] ? [m[1]] : [])))].sort().join();

/** @param {string} text @param {string} english */
const fits = (text, english) =>
  placeholders(text) === placeholders(english) && text.length <= english.length * 4 + 100 && !HIDDEN.test(text);

/** The text `entry` gives for a message whose English is `english`, or null.
 *  @param {string} english @param {unknown} entry @param {boolean} corrects */
function usable(english, entry, corrects) {
  if (!isObject(entry) || typeof entry.translation !== "string" || entry.translation.trim() === "") return null;
  const from = entry.was ?? entry.english;
  if (typeof from !== "string" || !fits(entry.translation, from) || !fits(entry.translation, english)) return null;
  // Safelight's own translation is of today's English.
  return corrects && from !== english ? null : entry.translation;
}

/** @param {string} text @returns {Record<string, unknown>} */
function languageFile(text) {
  const data = JSON.parse(text);
  if (!isObject(data) || typeof data.safelightLanguage !== "number") throw new Error("not a language file");
  return data;
}

/**
 * @param {{
 *   dir: string,
 *   english: Readonly<Record<string, string>>,
 *   isBuiltIn: (code: string) => boolean,
 * }} deps
 */
function createLanguageFiles({ dir, english, isBuiltIn }) {
  /** @type {Map<string, Readonly<Record<string, string>>>} */
  const tables = new Map();
  /** @type {string[] | null} */
  let known = null;
  const fileOf = (code) => path.join(dir, `language-${code}.json`);

  function codes() {
    if (known) return known;
    /** @type {string[]} */
    let names = [];
    try {
      names = fs.readdirSync(dir);
    } catch {}
    known = names
      .map((name) => FILE.exec(name)?.[1] ?? "")
      .filter((code) => TAG.test(code))
      .slice(0, MAX_LANGUAGES);
    return known;
  }

  /** @param {unknown} code */
  function checkedCode(code) {
    if (typeof code !== "string" || !TAG.test(code)) throw new Error("not a language code");
    return code;
  }

  function changed() {
    known = null;
    tables.clear();
  }

  return {
    codes,

    /** Every kept file's text. One that can't be read is left out. */
    async texts() {
      const read = await Promise.all(
        codes().map((code) =>
          fs.promises.readFile(fileOf(code), "utf8").catch((e) => {
            console.warn(`[safelight] couldn't read the language ${code}:`, e);
            return null;
          }),
        ),
      );
      return read.filter((text) => text !== null);
    },

    /** Keep `text`, a language file for `code`, in place of an earlier one.
     *  @param {unknown} code @param {unknown} text */
    keep(code, text) {
      const name = checkedCode(code);
      if (typeof text !== "string" || text.length > MAX_FILE_CHARS) throw new Error("not a language file");
      if (languageFile(text).code !== name) throw new Error("the file is for another language");
      if (!codes().includes(name) && codes().length >= MAX_LANGUAGES) throw new Error("too many languages");
      writeAtomicSync(fileOf(name), text);
      changed();
    },

    /** @param {unknown} code */
    forget(code) {
      fs.rmSync(fileOf(checkedCode(code)), { force: true });
      changed();
    },

    /** The main process's own words the file for `code` has, by key.
     *  @param {string} code */
    table(code) {
      const held = tables.get(code);
      if (held) return held;
      /** @type {Record<string, string>} */
      const table = {};
      if (codes().includes(code))
        try {
          const { systemTexts } = languageFile(fs.readFileSync(fileOf(code), "utf8"));
          const entries = isObject(systemTexts) ? systemTexts : {};
          for (const [key, source] of Object.entries(english)) {
            const text = usable(source, Object.hasOwn(entries, key) ? entries[key] : undefined, isBuiltIn(code));
            if (text !== null) table[key] = text;
          }
        } catch (e) {
          console.warn(`[safelight] couldn't read the language ${code}:`, e);
        }
      tables.set(code, table);
      return table;
    },
  };
}

module.exports = { createLanguageFiles };
