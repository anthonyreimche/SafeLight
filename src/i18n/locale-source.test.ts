// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The locale files read and changed as text, by the website and the translations
// workflow: what they read is what the app runs, and a change touches only its text.

import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Message } from "./format";
import { LANGUAGES } from "./language-list";
import { newLocale, readLocale, withLanguage, withTexts } from "./locale-source";

const HERE = new URL("./", import.meta.url);
const text = (path: string) => readFileSync(new URL(path, HERE), "utf8").replace(/\r\n/g, "\n");
const LIST = text("language-list.ts");
const tables = import.meta.glob<Record<string, Message>>("./locales/*/*.ts", { eager: true, import: "default" });

describe("readLocale", () => {
  it("reads every locale file as the app does", () => {
    expect(Object.keys(tables).length).toBeGreaterThan(100);
    for (const [path, table] of Object.entries(tables)) expect(readLocale(text(path)), path).toEqual(table);
  });

  it("reads the list of languages and the main process's words", () => {
    expect(readLocale(LIST)).toEqual(LANGUAGES);
    const electron = new URL("../../electron/locales/", HERE);
    for (const file of readdirSync(electron).filter((f) => f.endsWith(".json"))) {
      const json = readFileSync(new URL(file, electron), "utf8");
      expect(readLocale(json), file).toEqual(JSON.parse(json));
    }
  });

  it("refuses anything that isn't a plain value, saying where", () => {
    for (const code of ["process.exit()", "`a`", "{ a: b }", "{ a: 1 }", "{ ...a }", "{ [a]: \"b\" }", "{ a: \"b\" + \"c\" }", "'a'"])
      expect(() => readLocale(`export default ${code};`), code).toThrow(/line 1: expected/);
    expect(() => readLocale('export default {\n  "a": "b"\n  "c": "d",\n};')).toThrow(/line 3: expected ","/);
  });

  it("isn't fooled by keys every object has", () => {
    const read = readLocale('{ "__proto__": "a", "constructor": "b" }') as object;
    expect(Object.keys(read)).toEqual(["__proto__", "constructor"]);
    expect(Object.getPrototypeOf(read)).toBe(Object.prototype);
  });
});

describe("withTexts", () => {
  const source = `import type en from "./en";

export default {
  "a": "A, {name}",
  // Kept.
  "c": {
    one: "{count} c",
    other: "{count} cs",
  },
} satisfies Translation<typeof en>;
`;
  const order = ["first", "a", "b", "b2", "c", "d"];
  const put = (texts: Record<string, Message>, into = source) => withTexts(into, new Map(Object.entries(texts)), order);

  it("replaces a text where it stands and leaves every other line", () => {
    expect(put({ a: "Ä" })).toBe(source.replace('"A, {name}"', '"Ä"'));
    expect(put({ c: { one: "x", other: "y", "=0": "z" } })).toContain('\n  "c": { one: "x", other: "y", "=0": "z" },\n} satisfies');
    expect(put({})).toBe(source);
  });

  it("puts a new text after the one before it in English", () => {
    const changed = put({ first: "1", b: "2", b2: "3", d: "4" });
    expect(Object.keys(readLocale(changed) as object)).toEqual(order);
    expect(changed).toContain('export default {\n  "first": "1",\n  "a": "A, {name}",\n  "b": "2",\n  "b2": "3",\n  // Kept.\n');
  });

  it("writes into JSON that stays JSON", () => {
    expect(JSON.parse(put({ b: "é\n\"", d: "D" }, '{\n  "a": "A"\n}\n'))).toEqual({ a: "A", b: "é\n\"", d: "D" });
  });
});

describe("what a stranger writes", () => {
  const hostile = [
    '"; process.exit(1); "',
    '\\"; process.exit(1); //',
    "${process.exit(1)} `",
    "*/ process.exit(1) /*",
    "\n} satisfies never; process.exit(1);",
    "a\u2028process.exit(1)\u2029",
    "</script><script>alert(1)</script>",
    "\\u0022, evil: 1",
    "\ud800",
  ];

  it("stays one string, in a new file and in an old one", () => {
    const order = hostile.map((_, n) => `k${n}`);
    const texts = new Map(order.map((key, n) => [key, hostile[n]]));
    const made = newLocale("// Notice", texts);
    expect(readLocale(made)).toEqual(Object.fromEntries(texts));
    expect(made.split("\n")).toHaveLength(hostile.length + 7);
    expect(made).not.toMatch(/[\u2028\u2029]/);
    const old = newLocale("// Notice", new Map(order.map((key) => [key, "old"])));
    expect(withTexts(old, texts, order)).toBe(made);
  });

  it("stays one string as a name or a credit", () => {
    const changed = withLanguage(LIST, { code: "pl", name: hostile[0], translators: [hostile[1], hostile[3]] } as { code: string });
    expect((readLocale(changed) as unknown[]).at(-1)).toEqual({ code: "pl", name: hostile[0], translators: [hostile[1], hostile[3]] });
  });
});

describe("withLanguage", () => {
  it("writes each line as it is written by hand", () => {
    for (const language of LANGUAGES) expect(withLanguage(LIST, language), language.code).toBe(LIST);
  });

  it("changes one line, or adds one at the end", () => {
    const changed = withLanguage(LIST, { code: "de", name: "Deutsch", translators: ["Ute"] } as { code: string });
    expect(changed).toBe(LIST.replace(/ {2}\{ code: "de".*/, '  { code: "de", name: "Deutsch", translators: ["Ute"] },'));
    const added = withLanguage(LIST, { code: "hsb", name: "Hornjoserbsce", community: true } as { code: string });
    expect(added).toBe(LIST.replace("\n] as const", '\n  { code: "hsb", name: "Hornjoserbsce", community: true },\n] as const'));
  });
});
