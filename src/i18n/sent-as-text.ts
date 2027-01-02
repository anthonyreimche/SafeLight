// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A few corrections as text, so they go in a mail or a form without a file. A
// person can read it, and it comes back whole after a mail program has wrapped,
// quoted or signed it: every text stands on one line, and the end is marked, so a
// text cut short is noticed.

import { languageFileOf, type LanguageFile } from "./language-file";
import type { Message } from "./format";
import type { SentText } from "./sent-translation";

/** What a sender agrees to. A mail has it in its text. */
export const LICENCE_SENTENCE = "These texts are mine to share, and may be used under Safelight's licence, the GPL v3.";

const TITLE = "Corrections for Safelight:";
const END = "[end]";
const CREDIT = "Name for the credits:";
const LINE_BREAK = "↵";
const EDGE_SPACE = "␣";

const onOneLine = (text: string): string => text.replace(/^ | $/g, EDGE_SPACE).replace(/\n/g, LINE_BREAK);
const asItWas = (line: string): string => line.trim().replaceAll(EDGE_SPACE, " ").replaceAll(LINE_BREAK, "\n");

const linesOf = (label: string, message: Message): string[] =>
  typeof message === "string"
    ? [`${label}: ${onOneLine(message)}`]
    : Object.entries(message).map(([form, text]) => `${label} (${form}): ${onOneLine(text ?? "")}`);

export function correctionsText({ code, name }: { code: string; name: string }, texts: readonly SentText[]): string {
  const blocks = texts.map(({ key, english, after }) => [`[${key}]`, ...linesOf("English", english), ...linesOf("New", after)].join("\n"));
  return [`${TITLE} ${name} (${code})`, ...blocks, END].join("\n\n");
}

/** The whole text of a mail around `body`: the corrections, or what is attached. */
export const mailText = ({ credit, body }: { credit: string; body: string }): string =>
  [body, [credit && `${CREDIT} ${credit}`, LICENCE_SENTENCE].filter(Boolean).join("\n")].join("\n\n");

interface Written {
  english: Map<string, string>;
  translation: Map<string, string>;
}

const HEAD = /^Corrections for Safelight: (.+) \(([A-Za-z0-9-]+)\)$/;
const KEY = /^\[([\w.-]+)\]$/;
const FIELD = /^(English|New)(?: \(([a-z]+|=\d+)\))?: ?(.*)$/;
const WHOLE = "";
// Scripts written without spaces, where a wrapped line goes on at once.
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}\u3000-\u303F\uFF00-\uFFEF]/u;

const joined = (line: string, next: string): string =>
  line.endsWith(" ") || (UNSPACED.test(line.slice(-1)) && UNSPACED.test(next.slice(0, 1))) ? line + next : `${line} ${next}`;

const messageOf = (forms: ReadonlyMap<string, string>): unknown => {
  const whole = forms.get(WHOLE);
  return whole === undefined ? Object.fromEntries([...forms].map(([form, line]) => [form, asItWas(line)])) : asItWas(whole);
};

function correctionsIn(lines: readonly string[]): LanguageFile | null {
  const start = lines.findIndex((line) => HEAD.test(line.trim()));
  const [, name, code] = HEAD.exec(lines[start]?.trim() ?? "") ?? [];
  if (!code) return null;
  const written = new Map<string, Written>();
  let text: Written | null = null;
  let open: { forms: Map<string, string>; form: string } | null = null;
  for (const line of lines.slice(start + 1)) {
    const said = line.trim();
    if (said === END) {
      const entries = Object.fromEntries(
        [...written].map(([key, { english, translation }]) => [key, { english: messageOf(english), translation: messageOf(translation) }]),
      );
      // A key belongs to one of the two, and only that one is looked at.
      return languageFileOf({ safelightLanguage: 1, code, name, texts: entries, systemTexts: entries });
    }
    const key = KEY.exec(said)?.[1];
    const [, label, form = WHOLE, value = ""] = FIELD.exec(line.trimStart()) ?? [];
    const forms: Map<string, string> | undefined = label && text ? (label === "New" ? text.translation : text.english) : undefined;
    if (key !== undefined) {
      text = { english: new Map(), translation: new Map() };
      written.set(key, text);
      open = null;
    } else if (said === "") open = null;
    else if (forms && !forms.has(form)) {
      forms.set(form, value);
      open = { forms, form };
    } else if (open) open.forms.set(open.form, joined(open.forms.get(open.form) ?? "", line.trimStart()));
  }
  throw new Error(`The corrections were cut short: the line ${END} at their end is missing.`);
}

/** Far more than the website lets anyone paste. */
const MAX_SENT = 100_000;

/** What someone sent as text: a mail, or the corrections alone. Throws when they
 *  are cut short or are for a language Safelight can't take. */
export function readSentText(sent: string): { corrections: LanguageFile | null; credit: string; licensed: boolean } {
  if (sent.length > MAX_SENT) throw new Error("The text is too long for a few corrections. Send a language file instead.");
  const lines = sent
    .replace(/^\uFEFF/, "")
    .split(/\r\n?|\n/)
    .map((line) => line.replace(/^(?:> ?)+/, ""));
  const credit = lines.findLast((line) => line.startsWith(CREDIT));
  return {
    corrections: correctionsIn(lines),
    credit: credit?.slice(CREDIT.length).trim() ?? "",
    licensed: lines.join(" ").replace(/\s+/g, " ").includes(LICENCE_SENTENCE),
  };
}
