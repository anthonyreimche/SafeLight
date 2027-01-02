// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What the Translate page works with (translate-work.js and the bundled rules), loaded
// as the page loads them: the texts it offers, how it judges and keeps what someone
// writes, and the links that send it in.

import { existsSync, readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { beforeAll, describe, expect, test, vi } from "vitest";
import { CATALOGUES } from "../src/i18n/catalogue";
import type { Message } from "../src/i18n/format";
import { countingForms, parseLanguageFile, type LanguageEntries, type LanguageFile } from "../src/i18n/language-file";
import { LANGUAGES, type ShippedLanguage } from "../src/i18n/language-list";
import { readSentText } from "../src/i18n/sent-as-text";
import type { SentTranslation } from "../src/i18n/sent-translation";
import { SYSTEM_TEXTS } from "../src/i18n/system-texts";
import type { TranslationRules } from "../src/i18n/translation-rules";

interface Text {
  key: string;
  part: string;
  from: "texts" | "systemTexts";
  english: Message;
  shipped?: Message;
}
interface Texts {
  language?: ShippedLanguage;
  texts: Text[];
  total: number;
}
type Work = Omit<LanguageFile, "texts" | "systemTexts"> & { texts: LanguageEntries; systemTexts: LanguageEntries; credit: string };
interface Box {
  form: string | null;
  value: string;
}
interface Way {
  how: "written" | "pasted" | "file";
  href: string;
}
interface Language {
  code: string;
  name: string;
  english: string;
  by?: string;
}
interface Page {
  SafelightTranslationRules: TranslationRules;
  SafelightTranslate: {
    MAIL_ADDRESS: string;
    PARTS: [string, string][];
    boxesOf(text: Text, work: Work): Box[];
    confirm(text: Text, work: Work): void;
    fileOf(work: Work, texts: Texts): { name: string; text: string };
    formLabel(form: string, code: string): string;
    judge(work: Work, texts: Texts): SentTranslation;
    load(code: string): Promise<Texts>;
    matches(query: string): (language: Language) => boolean;
    newWork(code: string): Work;
    pickable(shipped: readonly ShippedLanguage[]): { has: Language[]; others: Language[] };
    piecesOf(text: string): { text: string; kept: boolean }[];
    rarer(query: string, languages: { has: Language[]; others: Language[] }): Language[];
    stateOf(text: Text, work: Work): { state: string; problem?: { kind: string } };
    takeIn(file: LanguageFile, work: Work, texts: Text[]): { taken: number; lost: number };
    translatedBy(language: ShippedLanguage): string;
    waysToSend(work: Work, sent: SentTranslation): { corrections: string | null; mailText: string; form: Way; mail: Way };
    write(text: Text, work: Work, boxes: Box[]): void;
  };
}

const text = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const SOURCE = "https://raw.githubusercontent.com/anthonyreimche/SafeLight/main/";
const fetched = vi.fn(async (address: string) => {
  const path = new URL(`../${address.replace(SOURCE, "")}`, import.meta.url);
  return existsSync(path) ? new Response(readFileSync(path)) : new Response("", { status: 404 });
});
const page = { fetch: fetched, URLSearchParams, Intl } as unknown as Page;
runInNewContext(text("translation-rules.js"), page);
runInNewContext(text("translate-work.js"), page);
const translate = page.SafelightTranslate;

/** Upper Sorbian: unlikely to be in the repository, which these tests read. */
const NEW = "hsb";
let german: Texts;
let fresh: Texts;
beforeAll(async () => {
  [german, fresh] = await Promise.all([translate.load("de"), translate.load(NEW)]);
});
const find = (texts: Texts, key: string) => texts.texts.find((one) => one.key === key)!;
const writeAll = (texts: Texts, work: Work, share = 1) => {
  for (const one of texts.texts.slice(0, Math.ceil(texts.texts.length * share)))
    translate.write(one, work, translate.boxesOf(one, work).map(({ form }) => ({ form, value: typeof one.english === "string" ? `ż${one.english}` : `ż${Object.values(one.english).join(" ")}` })));
};

describe("the texts", () => {
  test("are all there, each in a part with a name", () => {
    const english = { ...CATALOGUES.en, ...SYSTEM_TEXTS.en };
    expect(fresh.total).toBe(Object.keys(english).length);
    expect([...page.SafelightTranslationRules.AREAS, "system"].sort()).toEqual(translate.PARTS.map(([part]) => part).sort());
    for (const { key, english: source } of fresh.texts) expect(source).toEqual(english[key as keyof typeof english]);
  });

  test("without words are counted, not shown", () => {
    const hidden = Object.entries(CATALOGUES.en).filter(([, source]) => typeof source === "string" && !source.trim());
    expect(hidden.length).toBeGreaterThan(0);
    expect(fresh.texts).toHaveLength(fresh.total - hidden.length);
  });

  test("come with the translation Safelight has", () => {
    expect(find(german, "common.cancel")).toMatchObject({ shipped: CATALOGUES.de["common.cancel"], part: "common", from: "texts" });
    expect(find(german, "crash.quit")).toMatchObject({ shipped: SYSTEM_TEXTS.de["crash.quit"], part: "system", from: "systemTexts" });
    expect(find(fresh, "common.cancel").shipped).toBeUndefined();
  });

  test("are asked for in Safelight's repository and nowhere else, and nothing is sent along", () => {
    expect(fetched.mock.calls.length).toBeGreaterThan(50);
    for (const call of fetched.mock.calls) {
      expect(call).toHaveLength(1);
      expect(call[0].startsWith(SOURCE)).toBe(true);
    }
  });
});

describe("the languages", () => {
  const languages = translate.pickable(LANGUAGES);

  test("on the page are those Safelight has", () => {
    const html = text("translate.html");
    for (const { code, name, english } of languages.has.filter(({ by }) => !by)) expect(html).toContain(`<a href="#${code}"><b lang="${code}">${name}</b><span>${english}</span></a>`);
    expect(languages.has.map(({ code }) => code)).not.toContain("en");
  });

  test("are found by their own name, the English one and the code, accents or not", () => {
    for (const query of ["francais", "FRENCH", "fr"]) expect(languages.has.filter(translate.matches(query)).map(({ code }) => code)).toContain("fr");
  });

  test("outside the list are found by code", () => {
    expect(translate.rarer("kab", languages)[0]).toMatchObject({ code: "kab" });
    expect(translate.rarer("de-ch", languages)).toMatchObject([{ code: "de-CH" }]);
    expect(translate.rarer("../x", languages)).toEqual([]);
  });

  test("say who translated them, and nothing else", () => {
    expect(translate.translatedBy({ code: "pl", name: "Polski", community: true, translators: ["Ola", "Jan"] })).toBe("Translated by the community: Ola and Jan");
    expect(translate.translatedBy({ code: "de", name: "Deutsch", translators: ["Ute"] })).toBe("Corrected by Ute");
    expect(translate.translatedBy({ code: "de", name: "Deutsch" })).toBe("");
    for (const file of ["translate.html", "translate.js", "translate-work.js"]) expect(text(file)).not.toMatch(/native speaker/i);
  });
});

describe("writing", () => {
  const boxed = (...values: string[]): Box[] => values.map((value) => ({ form: null, value }));

  test("has a box for each form the language counts with", () => {
    const work = translate.newWork("pl");
    expect(translate.boxesOf(find(fresh, "language.corrections"), work).map(({ form }) => form)).toEqual(countingForms("pl"));
    expect(translate.boxesOf(find(fresh, "common.cancel"), work)).toEqual(boxed(""));
    expect([translate.formLabel("one", "pl"), translate.formLabel("few", "pl"), translate.formLabel("other", "pl"), translate.formLabel("=2", "pl")]).toEqual([
      "For 1",
      "For 2, 3, 4, 22…",
      "For any other number",
      "For 2",
    ]);
  });

  test("keeps what differs from Safelight, and only that", () => {
    const work = translate.newWork("de");
    const cancel = find(german, "common.cancel");
    expect(translate.boxesOf(cancel, work)).toEqual(boxed("Abbrechen"));
    translate.write(cancel, work, boxed("Verwerfen"));
    expect(work.texts).toEqual({ "common.cancel": { english: "Cancel", translation: "Verwerfen" } });
    for (const same of ["Abbrechen", " ", ""]) {
      translate.write(cancel, work, boxed("x"));
      translate.write(cancel, work, boxed(same));
      expect(work.texts).toEqual({});
    }
  });

  test("is judged by the app's rules", () => {
    const work = translate.newWork(NEW);
    const system = find(fresh, "language.system");
    expect(translate.stateOf(system, work).state).toBe("missing");
    translate.write(system, work, boxed("System"));
    expect(translate.stateOf(system, work)).toMatchObject({ state: "refused", problem: { kind: "placeholders" } });
    translate.write(system, work, boxed("System ({language})"));
    expect(translate.stateOf(system, work).state).toBe("done");
  });

  test("shows the names to keep, and a space at an end", () => {
    const kept = (message: string) => translate.piecesOf(message).filter((piece) => piece.kept).map((piece) => piece.text);
    expect(kept("{count} of {total} in {{name}}")).toEqual(["{count}", "{total}", "{{name}}"]);
    expect(kept("; ")).toEqual([" "]);
    for (const { english } of fresh.texts) if (typeof english === "string") expect(translate.piecesOf(english).map((piece) => piece.text).join("")).toBe(english);
  });
});

describe("a file", () => {
  const entry = (english: Message, translation: unknown, was?: Message) => ({ english, translation, ...(was === undefined ? {} : { was }) });
  const file = (code: string, texts: Record<string, unknown>, over = {}) => parseLanguageFile(JSON.stringify({ safelightLanguage: 1, code, name: "x", texts, ...over }));

  test("goes on where it was left, over what was written", () => {
    const work = translate.newWork("de");
    translate.write(find(german, "common.close"), work, [{ form: null, value: "Zu" }]);
    const counts = translate.takeIn(
      file("de", { "common.cancel": entry("Cancel", "Verwerfen"), "common.save": entry("Save", CATALOGUES.de["common.save"]), "gone.key": entry("a", "b") }, { extensions: { "a.b": { Hi: entry("Hi", "Hallo") } } }),
      work,
      german.texts,
    );
    expect(counts).toEqual({ taken: 1, lost: 0 });
    expect(Object.keys(work.texts).sort()).toEqual(["common.cancel", "common.close"]);
    expect(work.extensions).toHaveProperty(["a.b", "Hi"]);
  });

  test("with texts from older English asks about them", () => {
    const work = translate.newWork("de");
    const cancel = find(german, "common.cancel");
    translate.takeIn(file("de", { "common.cancel": entry("Cancel", "Verwerfen", "Stop") }), work, german.texts);
    expect(translate.stateOf(cancel, work).state).toBe("changed");
    translate.confirm(cancel, work);
    expect(translate.stateOf(cancel, work).state).toBe("done");
  });

  test("with what no box can show loses that and nothing else", () => {
    const work = translate.newWork(NEW);
    const many = Object.fromEntries(Array.from({ length: 40 }, (_, n) => [`=${n}`, "x"]));
    const counts = translate.takeIn(
      file(NEW, { "common.cancel": entry("Cancel", ["x"]), "common.close": entry("Close", many), "common.save": entry("Save", "\uD800a"), "common.ok": entry("OK", "") }),
      work,
      fresh.texts,
    );
    expect(counts).toEqual({ taken: 1, lost: 2 });
    expect(work.texts["common.save"].translation).toBe("\uFFFDa");
    expect(() => translate.waysToSend(work, translate.judge(work, fresh))).not.toThrow();
  });

  test("saved here is one Safelight loads, with an empty place for what is missing", () => {
    const work = translate.newWork(NEW);
    translate.write(find(fresh, "common.cancel"), work, [{ form: null, value: "Přetorhnyć" }]);
    const { name, text: saved } = translate.fileOf(work, fresh);
    expect(name).toBe("safelight-hsb.json");
    const read = parseLanguageFile(saved);
    expect(Object.keys(read.texts)).toHaveLength(Object.keys(CATALOGUES.en).length);
    expect(read.texts["common.cancel"].translation).toBe("Přetorhnyć");
    expect(read.texts["common.close"].translation).toBe("");
    expect(read.madeWith).toBe(JSON.parse(text("../package.json")).version);
  });

  test("of corrections holds only those", () => {
    const work = translate.newWork("de");
    translate.write(find(german, "common.cancel"), work, [{ form: null, value: "Verwerfen" }]);
    const read = parseLanguageFile(translate.fileOf(work, german).text);
    expect(Object.keys({ ...read.texts, ...read.systemTexts })).toEqual(["common.cancel"]);
  });
});

describe("sending", () => {
  const corrected = (share: number | string) => {
    const work = { ...translate.newWork("de"), credit: "Ola & Jan" };
    if (typeof share === "string") translate.write(find(german, share), work, [{ form: null, value: "Ändern & mehr" }]);
    else writeAll(german, work, share);
    return { work, ways: translate.waysToSend(work, translate.judge(work, german)) };
  };
  const mailBody = (way: Way) => new URL(way.href).searchParams.get("body")!;

  test("one word goes in the link, and comes back out of it", () => {
    const { ways } = corrected("common.cancel");
    const form = new URL(ways.form.href);
    expect(form.origin + form.pathname).toBe("https://github.com/anthonyreimche/SafeLight/issues/new");
    const { corrections, ...fields } = Object.fromEntries(form.searchParams);
    expect(fields).toEqual({ template: "translation.yml", title: "Translation: German", language: "German (de)", credit: "Ola & Jan" });
    expect(readSentText(corrections).corrections?.texts["common.cancel"].translation).toBe("Ändern & mehr");
    for (const id of Object.keys({ ...fields, corrections }).filter((id) => !["template", "title"].includes(id))) expect(text("../.github/ISSUE_TEMPLATE/translation.yml")).toMatch(new RegExp(`^    id: ${id}\\r?$`, "m"));

    expect(ways.mail.how).toBe("written");
    expect(ways.mail.href).toMatch(/^mailto:anthonyreimche@gmail\.com\?subject=Translation%3A%20Deutsch&body=/);
    expect(ways.mail.href).not.toContain("+");
    expect(readSentText(mailBody(ways.mail))).toMatchObject({ credit: "Ola & Jan", licensed: true, corrections: { code: "de" } });
  });

  test("goes to no address the site didn't show already", () => {
    for (const shown of ["press.html", "registry.html"]) expect(text(shown)).toContain(`mailto:${translate.MAIL_ADDRESS}"`);
  });

  test("more than a link holds is pasted, and a great many go in a file", () => {
    const some = corrected(0.04).ways;
    expect([some.form.how, some.mail.how]).toEqual(["pasted", "pasted"]);
    expect(readSentText(some.corrections!).corrections?.code).toBe("de");
    expect(readSentText(mailBody(some.mail))).toMatchObject({ corrections: null, credit: "Ola & Jan", licensed: true });
    const many = corrected(1).ways;
    expect([many.form.how, many.mail.how, many.corrections]).toEqual(["file", "file", null]);
    for (const { href } of [some.form, many.form]) expect(new URL(href).searchParams.has("corrections")).toBe(false);
    for (const { href } of [some.mail, many.mail]) expect(href.length).toBeLessThanOrEqual(1900);
  });

  test("a new language needs 80% and goes in a file", () => {
    const work = translate.newWork(NEW);
    writeAll(fresh, work, 0.5);
    expect(translate.judge(work, fresh).needed).toBeGreaterThan(0);
    writeAll(fresh, work);
    const sent = translate.judge(work, fresh);
    expect(sent).toMatchObject({ needed: 0, language: undefined });
    expect(sent.review.done).toBeGreaterThan(fresh.total * 0.95);
    const { form, mail, mailText } = translate.waysToSend(work, sent);
    expect([form.how, mail.how]).toEqual(["file", "file"]);
    expect(mailText).toContain("safelight-hsb.json");
  });
});
