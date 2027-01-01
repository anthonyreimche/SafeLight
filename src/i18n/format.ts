// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// One message of a catalogue, core's or an extension's, and how it becomes
// text. A message is text with {name} placeholders, or a plural message: one
// text per plural category of the language (Intl.PluralRules), picked by the
// `count` value, with "=N" forms for exact counts. {{ and }} are literal braces.

/** A plural message: `other` is required, as every language has it. */
export type PluralMessage = { other: string } & Partial<
  Record<Intl.LDMLPluralRule | `=${number}`, string>
>;

export type Message = string | PluralMessage;

/** The values a message's placeholders are filled from. */
export type MessageValues = Readonly<Record<string, string | number>>;

const PLURAL_CATEGORIES: readonly string[] = ["zero", "one", "two", "few", "many", "other"];
const EXACT_FORM = /^=\d+$/;

export function isMessage(value: unknown): value is Message {
  if (typeof value === "string") return true;
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const forms = Object.entries(value);
  return (
    Object.hasOwn(value, "other") &&
    forms.every(([form, text]) => typeof text === "string" && (PLURAL_CATEGORIES.includes(form) || EXACT_FORM.test(form)))
  );
}

const pluralRules = new Map<string, Intl.PluralRules>();

function pluralCategory(count: number, language: string): string {
  let rules = pluralRules.get(language);
  if (!rules) {
    try {
      // English's rules for a language Intl doesn't know, not the computer's.
      rules = new Intl.PluralRules([language, "en"]);
    } catch {
      rules = new Intl.PluralRules("en");
    }
    pluralRules.set(language, rules);
  }
  return rules.select(count);
}

function pluralForm(message: PluralMessage, values: MessageValues | undefined, language: string): string {
  const count = values?.count;
  if (typeof count !== "number") return message.other;
  const forms: Partial<Record<string, string>> = message;
  return forms[`=${count}`] ?? forms[pluralCategory(count, language)] ?? message.other;
}

const TOKEN = /\{\{|\}\}|\{([A-Za-z0-9_]+)\}/g;

function fill(text: string, values: MessageValues | undefined): string {
  return text.replace(TOKEN, (token, name: string | undefined) => {
    if (name === undefined) return token[0];
    const value = values?.[name];
    return value === undefined ? token : String(value);
  });
}

/** `message` as text in `language`, its placeholders filled from `values`. A
 *  placeholder with no value stays in view, so the gap is seen, not hidden. */
export function formatMessage(message: Message, values: MessageValues | undefined, language: string): string {
  return fill(typeof message === "string" ? message : pluralForm(message, values, language), values);
}

/** The names of `message`'s placeholders in every form, sorted, once each. */
export function placeholders(message: Message): string[] {
  const texts =
    typeof message === "string"
      ? [message]
      : Object.values(message).filter((text): text is string => typeof text === "string");
  const names = new Set<string>();
  for (const text of texts)
    for (const match of text.matchAll(TOKEN)) if (match[1] !== undefined) names.add(match[1]);
  return [...names].sort();
}
