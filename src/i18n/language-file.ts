// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The file a native speaker writes a language in. Each text stands beside its
// English, so the file says by itself what it means and, later, whether the
// English it was translated from is still Safelight's. It comes from a stranger:
// only plain text is taken from it, a text at a time, and one that wouldn't work
// is left out and named. Nothing here knows the texts Safelight has now; they
// are handed in, as the website and the workflow for translations sent in judge a
// file by these rules too (translation-rules.ts).

import { formatMessage, isMessage, placeholders, type Message, type MessageValues, type PluralMessage } from "./format";
import { canonicalTag, SOURCE_LANGUAGE } from "./language-tags";
import WORDS from "./locales/language/en";

const FORMAT = 1;
/** Well over every text of Safelight and all its extensions. */
export const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_NAME = 40;

/** One text of a language file. */
export interface LanguageEntry {
  english: Message;
  /** As it stands in the file, checked by reviewText. */
  translation: unknown;
  /** The English it was translated from, when `english` has changed since. */
  was?: Message;
}

export type LanguageEntries = Readonly<Record<string, LanguageEntry>>;

export interface LanguageFile {
  code: string;
  /** The language's name in itself. */
  name: string;
  /** The Safelight version whose texts it was made from, when it says. */
  madeWith: string | null;
  texts: LanguageEntries;
  /** The main process's own words (electron/locales). */
  systemTexts: LanguageEntries;
  /** By extension id, then by the key the extension gives the text. */
  extensions: Readonly<Record<string, LanguageEntries>>;
}

type FileMessage = Extract<keyof typeof WORDS, `languageFile.${string}`>;

/** Something to tell the person whose file it is: a key of the catalogue. */
export interface FileRemark {
  key: FileMessage;
  values?: MessageValues;
}

export const remarkInEnglish = ({ key, values }: FileRemark): string => formatMessage(WORDS[key], values, SOURCE_LANGUAGE);

/** A file Safelight can't use. Its message is English; `remark` says it in the
 *  language in use. */
export class LanguageFileError extends Error {
  readonly remark: FileRemark;
  constructor(key: FileMessage, values?: MessageValues) {
    super(remarkInEnglish({ key, values }));
    this.remark = { key, values };
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

// Control characters, line separators and the marks that reorder or hide the
// text around them. The marks Hebrew and Arabic are typed with stay allowed.
const HIDDEN = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u2028-\u202E\u2060-\u2069\uFEFF]/;
const HIDDEN_ALL = new RegExp(HIDDEN, "g");

// Object.fromEntries makes "__proto__" a key like any other.
function entriesOf(value: unknown): LanguageEntries {
  if (!isObject(value)) return {};
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, entry]): [string, LanguageEntry][] => {
      if (!isObject(entry) || !isMessage(entry.english)) return [];
      const { english, translation, was } = entry;
      return [[key, isMessage(was) ? { english, translation, was } : { english, translation }]];
    }),
  );
}

const CASED = /^[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}]/u;

// Names Chromium has only in English, or that read better in a list.
const OWN_NAMES: Readonly<Record<string, string>> = {
  be: "Беларуская",
  cy: "Cymraeg",
  "en-GB": "English (UK)",
  "en-US": "English (US)",
  "es-419": "Español (Latinoamérica)",
  eu: "Euskara",
  "fr-CA": "Français (Canada)",
  ga: "Gaeilge",
  gl: "Galego",
  hy: "Հայերեն",
  is: "Íslenska",
  ka: "ქართული",
  km: "ខ្មែរ",
  lo: "ລາວ",
  mk: "Македонски",
  mn: "Монгол",
  my: "မြန်မာ",
  ne: "नेपाली",
  nn: "Norsk nynorsk",
  "pt-BR": "Português (Brasil)",
  "pt-PT": "Português (Portugal)",
  si: "සිංහල",
  sq: "Shqip",
  zu: "isiZulu",
};

/** The name `code`'s language has in itself, as far as it is known. */
export function ownName(code: string): string {
  if (Object.hasOwn(OWN_NAMES, code)) return OWN_NAMES[code];
  let name: string = code;
  try {
    name = new Intl.DisplayNames([code, "en"], { type: "language" }).of(code) ?? code;
  } catch {}
  return CASED.test(name) ? name.charAt(0).toLocaleUpperCase([code, "en"]) + name.slice(1) : name;
}

function nameOf(value: unknown, code: string): string {
  if (typeof value !== "string") return ownName(code);
  const plain = value.replace(/\s+/g, " ").replace(HIDDEN_ALL, "").trim();
  return [...plain].slice(0, MAX_NAME).join("").trim() || ownName(code);
}

function jsonOf(text: string): unknown {
  const json = text.replace(/^\uFEFF/, "");
  try {
    return JSON.parse(json);
  } catch (e) {
    // V8 says where as a position, and only for some mistakes.
    const at = e instanceof Error ? /\bposition (\d+)/.exec(e.message)?.[1] : undefined;
    const line = at && json.slice(0, Number(at)).split("\n").length;
    throw line ? new LanguageFileError("languageFile.notJsonLine", { line }) : new LanguageFileError("languageFile.notJson");
  }
}

/** The language file `text` holds. Throws a LanguageFileError when it isn't one
 *  Safelight can use; the texts themselves are judged by reviewText. */
export function parseLanguageFile(text: string): LanguageFile {
  if (text.length > MAX_FILE_BYTES) throw new LanguageFileError("languageFile.tooLarge");
  return languageFileOf(jsonOf(text));
}

/** The language file `data`, read from JSON or from text, holds. */
export function languageFileOf(data: unknown): LanguageFile {
  if (!isObject(data) || typeof data.safelightLanguage !== "number") throw new LanguageFileError("languageFile.notOne");
  if (data.safelightLanguage > FORMAT) throw new LanguageFileError("languageFile.newer");
  const code = canonicalTag(data.code);
  if (!code) throw new LanguageFileError("languageFile.noCode");
  if (code === SOURCE_LANGUAGE) throw new LanguageFileError("languageFile.english");
  return {
    code,
    name: nameOf(data.name, code),
    madeWith: typeof data.madeWith === "string" && /^[\w.+-]{1,40}$/.test(data.madeWith) ? data.madeWith : null,
    texts: entriesOf(data.texts),
    systemTexts: entriesOf(data.systemTexts),
    extensions: isObject(data.extensions)
      ? Object.fromEntries(Object.entries(data.extensions).map(([id, entries]) => [id, entriesOf(entries)]))
      : {},
  };
}

/** Why a translation isn't used. */
export type TextProblem =
  /** It must have exactly the placeholders `names` lists ("" for none). */
  | { kind: "placeholders"; names: string }
  /** Neither text nor plural forms. */
  | { kind: "shape" }
  /** Plural forms without the one every language needs. */
  | { kind: "other" }
  | { kind: "long" }
  | { kind: "characters" };

export function problemRemark(problem: TextProblem): FileRemark {
  if (problem.kind !== "placeholders") return { key: `languageFile.problem.${problem.kind}` };
  return problem.names
    ? { key: "languageFile.problem.placeholders", values: { names: problem.names } }
    : { key: "languageFile.problem.noPlaceholders" };
}

export interface ReviewedText {
  state: "done" | "missing" | "changed" | "refused";
  /** What to show, when the translation can be used. */
  message?: Message;
  problem?: TextProblem;
}

const formsOf = (message: Message): [string, string][] =>
  typeof message === "string" ? [["other", message]] : Object.entries(message).filter((f): f is [string, string] => typeof f[1] === "string");

export function sameMessage(a: Message, b: Message): boolean {
  if (typeof a === "string" || typeof b === "string") return a === b;
  const forms = new Map(formsOf(a));
  const others = formsOf(b);
  return forms.size === others.length && others.every(([form, text]) => forms.get(form) === text);
}

const names = (message: Message): string => placeholders(message).map((n) => `{${n}}`).join(", ");

const COUNTED_TO = 200;

/** The plural forms `language` gives whole numbers, in Intl's order. Intl also
 *  lists forms only fractions and millions take, which no text here needs. */
export function countingForms(language: string): string[] {
  const rules = new Intl.PluralRules([language, SOURCE_LANGUAGE]);
  const used = new Set<string>();
  for (let n = 0; n <= COUNTED_TO; n++) used.add(rules.select(n));
  used.add("other");
  return ["zero", "one", "two", "few", "many", "other"].filter((form) => used.has(form));
}

/** `translation` without the forms left empty: null when nothing is filled in,
 *  or what keeps it from being a message. */
function filledIn(translation: unknown): Message | TextProblem | null {
  if (translation === undefined || translation === null) return null;
  if (typeof translation === "string") return translation.trim() === "" ? null : translation;
  if (!isObject(translation)) return { kind: "shape" };
  const filled = Object.entries(translation).filter(([, text]) => typeof text !== "string" || text.trim() !== "");
  if (filled.length === 0) return null;
  const message: unknown = Object.fromEntries(filled);
  if (isMessage(message)) return message;
  return isMessage({ other: "", ...(message as object) }) ? { kind: "other" } : { kind: "shape" };
}

const isProblem = (v: Message | TextProblem): v is TextProblem => isObject(v) && "kind" in v;

/** More than any language counts with, and the exact numbers a text may word apart. */
const MAX_FORMS = 12;
const MAX_FORM_NAME = 8;

function problemWith(message: Message, english: Message): TextProblem | null {
  const forms = formsOf(message);
  if (forms.length > MAX_FORMS || forms.some(([form]) => form.length > MAX_FORM_NAME)) return { kind: "shape" };
  if (names(message) !== names(english)) return { kind: "placeholders", names: names(english) };
  const longest = Math.max(...formsOf(english).map(([, text]) => text.length));
  const texts = forms.map(([, text]) => text);
  if (texts.some((text) => text.length > longest * 4 + 100)) return { kind: "long" };
  return texts.some((text) => HIDDEN.test(text)) ? { kind: "characters" } : null;
}

// The space between sentences, which some languages write without.
const isBlank = (english: Message): boolean => typeof english === "string" && english.trim() === "";

/** What a file's `entry` gives for a text whose English is `english` now. One
 *  translated from an earlier English is used while it has today's placeholders. */
export function reviewText(english: Message, entry: LanguageEntry | undefined, language: string): ReviewedText {
  if (isBlank(english)) {
    const text = entry?.translation;
    return typeof text === "string" && !problemWith(text, english) ? { message: text, state: "done" } : { state: "done" };
  }
  const message = filledIn(entry?.translation);
  if (!entry || message === null) return { state: "missing" };
  if (isProblem(message)) return { state: "refused", problem: message };
  const from = entry.was ?? entry.english;
  const problem = problemWith(message, from);
  if (problem) return { state: "refused", problem };
  if (!sameMessage(from, english))
    return problemWith(message, english) ? { state: "changed" } : { message, state: "changed" };
  const counted = typeof english !== "string" && typeof message !== "string";
  const complete = !counted || countingForms(language).every((form) => Object.hasOwn(message, form));
  return { message, state: complete ? "done" : "missing" };
}

/** The empty place for a translation of `english`: with plural forms, one for
 *  each form `language` counts with and each exact number English words apart. */
export function languageTemplate(english: Message, language: string): Message {
  if (typeof english === "string") return isBlank(english) ? english : "";
  const exact = Object.keys(english).filter((form) => form.startsWith("="));
  return Object.fromEntries([...exact, ...countingForms(language)].map((form) => [form, ""])) as PluralMessage;
}

/** One text to write in a language file. */
export interface SourceText {
  key: string;
  english: Message;
  /** What a loaded file has for it. */
  entry?: LanguageEntry;
  /** The translation Safelight or the extension comes with. */
  shipped?: Message;
}

interface WrittenEntry {
  english: Message;
  translation: unknown;
  was?: Message;
  problem?: string;
}

const LEFT_TO_DO: readonly ReviewedText["state"][] = ["refused", "missing", "changed", "done"];

function written(source: SourceText, language: string, explain: (problem: TextProblem) => string): [ReviewedText["state"], WrittenEntry] {
  const { english, entry, shipped } = source;
  const { state, problem } = reviewText(english, entry, language);
  if (state === "missing" && shipped !== undefined) return ["done", { english, translation: shipped }];
  const template = languageTemplate(english, language);
  const given = entry?.translation;
  if (state === "refused" && problem) return [state, { english, translation: given, problem: explain(problem) }];
  if (state === "missing" && isObject(given) && isObject(template)) return [state, { english, translation: { ...template, ...given } }];
  if (state === "missing" || given === undefined) return [state, { english, translation: shipped ?? template }];
  return [state, state === "changed" ? { english, translation: given, was: entry?.was ?? entry?.english } : { english, translation: given }];
}

/** The texts as a file holds them, what is left to do first. */
function section(sources: readonly SourceText[], language: string, explain: (problem: TextProblem) => string): Record<string, WrittenEntry> {
  const entries = sources.map((source) => [source.key, ...written(source, language, explain)] as const);
  return Object.fromEntries(
    LEFT_TO_DO.flatMap((state) => entries.filter((e) => e[1] === state).map(([key, , entry]) => [key, entry])),
  );
}

/** A language file to translate in, or to go on translating in. */
export function languageFileText(file: {
  code: string;
  name: string;
  /** How to fill it in, a line each. */
  about: readonly string[];
  madeWith: string;
  texts: readonly SourceText[];
  systemTexts: readonly SourceText[];
  extensions: Readonly<Record<string, readonly SourceText[]>>;
  explain: (problem: TextProblem) => string;
}): string {
  const { code, name, about, madeWith, explain } = file;
  return `${JSON.stringify(
    {
      safelightLanguage: FORMAT,
      about,
      code,
      name,
      madeWith,
      texts: section(file.texts, code, explain),
      systemTexts: section(file.systemTexts, code, explain),
      extensions: Object.fromEntries(
        Object.entries(file.extensions).map(([id, sources]) => [id, section(sources, code, explain)]),
      ),
    },
    null,
    2,
  )}\n`;
}

/** The texts Safelight, or an extension, comes with in a language, by key. */
export type ShippedTexts = Readonly<Record<string, Message | undefined>>;

/** `file` as Safelight keeps it: the texts that are filled in, without those that
 *  say what Safelight or the extension comes with, so they go on following it. */
export function keptFileText(
  file: LanguageFile,
  shipped: { texts: ShippedTexts; systemTexts: ShippedTexts; extensions: Readonly<Record<string, ShippedTexts>> },
): string {
  const kept = (entries: LanguageEntries, comesWith: ShippedTexts = {}) =>
    Object.fromEntries(
      Object.entries(entries).filter(([key, entry]) => {
        const { english, translation } = entry;
        const text = isBlank(english) && typeof translation === "string" ? translation : filledIn(translation);
        if (text === null) return false;
        const same = Object.hasOwn(comesWith, key) ? comesWith[key] : undefined;
        return same === undefined || isProblem(text) || !sameMessage(text, same);
      }),
    );
  const extensions = Object.entries(file.extensions)
    .map(([id, entries]) => [id, kept(entries, Object.hasOwn(shipped.extensions, id) ? shipped.extensions[id] : undefined)] as const)
    .filter(([, entries]) => Object.keys(entries).length > 0);
  return JSON.stringify({
    safelightLanguage: FORMAT,
    code: file.code,
    name: file.name,
    madeWith: file.madeWith,
    texts: kept(file.texts, shipped.texts),
    systemTexts: kept(file.systemTexts, shipped.systemTexts),
    extensions: Object.fromEntries(extensions),
  });
}
