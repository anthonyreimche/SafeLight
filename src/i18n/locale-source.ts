// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The locale files as text: read without running them, and changed in place. The
// website reads Safelight's texts this way from the repository, and a translation
// sent in by someone is written into the files this way, so a pull request shows
// the texts that change and nothing else. Only plain values are understood:
// strings in straight double quotes, true, arrays and objects.

import type { Message } from "./format";

interface Value {
  start: number;
  end: number;
  value: unknown;
  /** Of an object, by key, in order. */
  fields?: ReadonlyMap<string, Value>;
  /** Of an array. */
  items?: readonly Value[];
}

const SPACE = /(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)*/y;
const TEXT = /"(?:[^"\\\n\r]|\\.)*"/y;
const NAME = /[A-Za-z_$][\w$]*/y;

/** The value written in `source` at `start`. Throws where it isn't a plain one. */
function readValue(source: string, start: number): Value {
  let at = start;
  const take = (pattern: RegExp): string | null => {
    pattern.lastIndex = at;
    const found = pattern.exec(source)?.[0] ?? null;
    at += found?.length ?? 0;
    return found;
  };
  const skip = () => void take(SPACE);
  const fail = (wanted: string): never => {
    throw new Error(`line ${source.slice(0, at).split("\n").length}: expected ${wanted}`);
  };
  const expect = (char: string) => (source[at] === char ? at++ : fail(`"${char}"`));

  /** What stands between the bracket at `at` and `close`, a comma after each. */
  const list = (close: string, one: () => void) => {
    at++;
    for (skip(); source[at] !== close; skip()) {
      one();
      skip();
      if (source[at] !== close) expect(",");
    }
    at++;
  };

  const value = (): Value => {
    const from = at;
    if (source[at] === "{") {
      const fields = new Map<string, Value>();
      list("}", () => {
        const quoted = take(TEXT);
        const key: string = quoted === null ? (take(NAME) ?? fail("a key")) : JSON.parse(quoted);
        skip();
        expect(":");
        skip();
        fields.set(key, value());
      });
      return { start: from, end: at, value: Object.fromEntries([...fields].map(([key, v]) => [key, v.value])), fields };
    }
    if (source[at] === "[") {
      const items: Value[] = [];
      list("]", () => void items.push(value()));
      return { start: from, end: at, value: items.map((v) => v.value), items };
    }
    const text = take(TEXT);
    if (text !== null) return { start: from, end: at, value: JSON.parse(text) };
    if (take(NAME) === "true") return { start: from, end: at, value: true };
    at = from;
    return fail("a plain value");
  };
  skip();
  return value();
}

const DECLARED = /^export (?:default|const LANGUAGES =) /m;

/** The value a locale file exports: one of src/i18n/locales, the list of
 *  languages, or a JSON file. */
function exported(source: string): Value {
  const declared = DECLARED.exec(source);
  return readValue(source, declared ? declared.index + declared[0].length : 0);
}

/** The value a locale file holds. */
export const readLocale = (source: string): unknown => exported(source).value;

const PLAIN_KEY = /^[A-Za-z]+$/;

/** `text` between straight double quotes, as TypeScript and JSON both read it. */
const quoted = (text: string): string => JSON.stringify(text).replace(/[\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`);

function written(message: Message): string {
  if (typeof message === "string") return quoted(message);
  const forms = Object.entries(message).map(([form, text]) => `${PLAIN_KEY.test(form) ? form : quoted(form)}: ${quoted(text ?? "")}`);
  return `{ ${forms.join(", ")} }`;
}

/** `source`, a locale file, with `texts` in place: a text it has is replaced where
 *  it stands, and a new one goes after the one before it in `order`. */
export function withTexts(source: string, texts: ReadonlyMap<string, Message>, order: readonly string[]): string {
  const table = exported(source);
  const fields = table.fields ?? new Map<string, Value>();
  const edits: { at: number; until: number; text: string }[] = [];
  let after: Value | null = null;
  for (const key of order) {
    const field = fields.get(key);
    const message = texts.get(key);
    if (message !== undefined) {
      const text = written(message);
      if (field) edits.push({ at: field.start, until: field.end, text });
      else {
        const at: number = after?.end ?? table.start + 1;
        edits.push({ at, until: at, text: after ? `,\n  ${quoted(key)}: ${text}` : `\n  ${quoted(key)}: ${text},` });
      }
    }
    after = field ?? after;
  }
  return edits
    .map((edit, n) => ({ ...edit, n }))
    .sort((a, b) => b.at - a.at || b.n - a.n)
    .reduce((file, { at, until, text }) => file.slice(0, at) + text + file.slice(until), source);
}

/** A new translation of one area of the interface. `notice` is the copyright
 *  notice its English file starts with. */
export const newLocale = (notice: string, texts: ReadonlyMap<string, Message>): string =>
  `${notice}
import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
${[...texts].map(([key, message]) => `  ${quoted(key)}: ${written(message)},\n`).join("")}} satisfies Translation<typeof en>;
`;

/** The list of languages with `language` as its line for that code, or as a new one
 *  at the end. */
export function withLanguage(source: string, language: { readonly code: string }): string {
  const list = exported(source);
  const line = `{ ${Object.entries(language)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}: ${Array.isArray(value) ? `[${value.map(quoted).join(", ")}]` : typeof value === "string" ? quoted(value) : String(value)}`)
    .join(", ")} }`;
  const has = list.items?.find((item) => item.fields?.get("code")?.value === language.code);
  return has
    ? source.slice(0, has.start) + line + source.slice(has.end)
    : `${source.slice(0, list.end - 1)}  ${line},\n${source.slice(list.end - 1)}`;
}
