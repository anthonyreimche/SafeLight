// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Corrections written as text and read back, as a mail program or a form may hand
// them on: wrapped, quoted, signed, cut short.

import { describe, expect, test } from "vitest";
import { CATALOGUES } from "./catalogue";
import type { LanguageFile } from "./language-file";
import { correctionsText, LICENCE_SENTENCE, mailText, readSentText } from "./sent-as-text";
import type { SentText } from "./sent-translation";
import { SYSTEM_TEXTS } from "./system-texts";

const german = { code: "de", name: "Deutsch" };
const text = (key: string, english: SentText["english"], after: SentText["after"]): SentText => ({ from: "texts", key, english, after });
const TEXTS = [
  text("common.cancel", "Cancel", "Abbrechen"),
  text("language.corrections", { one: "{count} corrected text", other: "{count} corrected texts" }, { one: "{count} Text", other: "{count} Texte" }),
  text("extensions.risk.notice", "First.\n\nSecond: it's a long line that a mail program will wrap somewhere.", "Erstens.\n\nZweitens: eine lange Zeile, die ein Mailprogramm irgendwo umbrechen wird."),
  text("install.gap", "; ", "; "),
];
const translations = (file: LanguageFile | null) => Object.fromEntries(Object.entries(file?.texts ?? {}).map(([key, entry]) => [key, entry.translation]));
const sent = Object.fromEntries(TEXTS.map(({ key, after }) => [key, after]));

describe("corrections as text", () => {
  test("can be read by a person", () => {
    expect(correctionsText(german, TEXTS.slice(0, 2))).toBe(
      `Corrections for Safelight: Deutsch (de)

[common.cancel]
English: Cancel
New: Abbrechen

[language.corrections]
English (one): {count} corrected text
English (other): {count} corrected texts
New (one): {count} Text
New (other): {count} Texte

[end]`,
    );
  });

  test("come back as they were, each with its English", () => {
    const { corrections } = readSentText(correctionsText(german, TEXTS));
    expect(corrections).toMatchObject(german);
    expect(translations(corrections)).toEqual(sent);
    for (const { key, english } of TEXTS) expect(corrections?.texts[key].english).toEqual(english);
  });

  test("serve the interface's texts and the main process's, which share no key", () => {
    expect(Object.keys(SYSTEM_TEXTS.en).filter((key) => Object.hasOwn(CATALOGUES.en, key))).toEqual([]);
    const { corrections } = readSentText(correctionsText(german, TEXTS));
    expect(corrections?.systemTexts).toEqual(corrections?.texts);
  });

  const wrapped = (width: number, softly: boolean) =>
    correctionsText(german, TEXTS)
      .split("\n")
      .map((line) => (line.length <= width ? line : line.replace(new RegExp(`(.{1,${width}}) (?=.)`, "g"), softly ? "$1 \n" : "$1\n")))
      .join("\n");
  test.each([
    ["wrapped", wrapped(40, false)],
    ["wrapped with a space left at each end", wrapped(40, true)],
    ["quoted", correctionsText(german, TEXTS).replace(/^/gm, "> ")],
    ["with Windows line ends", correctionsText(german, TEXTS).replace(/\n/g, "\r\n")],
    ["with an empty line after each", correctionsText(german, TEXTS).replace(/\n/g, "\n\n")],
    ["in a code block", `\`\`\`text\n${correctionsText(german, TEXTS)}\n\`\`\``],
    ["between a greeting and a signature", `Hello Anthony,\nNew: see below\n\n${correctionsText(german, TEXTS)}\n-- \nOla\nNew: 1`],
  ])("survive being %s", (_how, handed) => {
    expect(translations(readSentText(handed).corrections)).toEqual(sent);
  });

  test("wrapped between two signs that take no space get none", () => {
    const handed = correctionsText({ code: "zh-Hans", name: "简体中文" }, [text("common.cancel", "Cancel", "取消更改")]).replace("取消", "取消\n");
    expect(translations(readSentText(handed).corrections)).toEqual({ "common.cancel": "取消更改" });
  });

  test("cut short are refused, not taken in part", () => {
    const whole = correctionsText(german, TEXTS);
    expect(() => readSentText(whole.slice(0, whole.indexOf("[end]")))).toThrow(/\[end\]/);
  });

  test("of a length nobody pastes are refused before they are read", () => {
    const endless = `Corrections for Safelight: Deutsch (de)\n[common.cancel]\nNew: a\n${"b\n".repeat(200_000)}[end]`;
    const start = performance.now();
    expect(() => readSentText(endless)).toThrow(/too long/);
    expect(performance.now() - start).toBeLessThan(200);
  });

  test("for no language are refused as a file is", () => {
    expect(() => readSentText(correctionsText({ code: "en", name: "English" }, TEXTS))).toThrow(/texts are in English/);
  });

  test("can't be made to hold anything but texts", () => {
    const { corrections } = readSentText("Corrections for Safelight: x (de)\n[__proto__]\nEnglish: a\nNew: b\n[../x]\nNew: c\n[end]");
    expect(Object.keys(corrections?.texts ?? {})).toEqual(["__proto__"]);
    expect({}).not.toHaveProperty("english");
  });
});

describe("the mail", () => {
  test("says who to credit and that the texts may be used, and both are read back", () => {
    const mail = mailText({ credit: "Ola Nowak", body: correctionsText(german, TEXTS) });
    expect(mail).toContain(LICENCE_SENTENCE);
    expect(readSentText(mail)).toMatchObject({ credit: "Ola Nowak", licensed: true });
    expect(translations(readSentText(mail).corrections)).toEqual(sent);
  });

  test("with a file attached has no corrections", () => {
    const mail = mailText({ credit: "", body: "The file safelight-de.json is attached." });
    expect(readSentText(mail)).toEqual({ corrections: null, credit: "", licensed: true });
  });

  test("without the licence sentence isn't licensed, and a wrapped one is", () => {
    expect(readSentText("Hello").licensed).toBe(false);
    expect(readSentText(`> ${LICENCE_SENTENCE.replace("may be", "may\n> be")}`).licensed).toBe(true);
  });
});
