// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The languages added from a file, as the main process keeps and speaks them. It
// must judge a text as the window does, or a prompt and the list of texts that
// aren't used would disagree.

import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reviewText, type LanguageEntry } from "../src/i18n/language-file";
import { LANGUAGES, type ShippedLanguage } from "../src/i18n/language-list";
import { offerLanguages, resolveLanguage as interfaceLanguage } from "../src/i18n/languages";

const load = createRequire(import.meta.url);
const { createLanguageSetting, keepLanguagesIn, resolveLanguage, say, speak } = load("./language.cjs");
const { macMenu } = load("./mac-menu.cjs");

// Without the languages people sent in: Polish may be one of them by now.
const tables = load("./locales/index.cjs");
for (const code of Object.keys(tables)) if (!LANGUAGES.some((l) => l.code === code)) delete tables[code];
vi.mock("../src/i18n/language-list", async (original) => {
  const list = await original<typeof import("../src/i18n/language-list")>();
  return { ...list, LANGUAGES: list.LANGUAGES.filter((l: ShippedLanguage) => !l.community) };
});

let dir: string;
let files: {
  codes(): string[];
  texts(): Promise<string[]>;
  keep(code: unknown, text: unknown): void;
  forget(code: unknown): void;
  table(code: string): Record<string, string>;
};
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "sl-languages-"));
  files = keepLanguagesIn(path.join(dir, "languages"));
});
afterEach(() => {
  speak(() => "en");
  offerLanguages([]);
  fs.rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

const polish = (systemTexts: Record<string, unknown>, code = "pl") =>
  JSON.stringify({ safelightLanguage: 1, code, name: "Polski", systemTexts });
const quit = { "crash.quit": { english: "Quit", translation: "Zakończ" } };

describe("a kept language", () => {
  it("is spoken, in English where it has nothing, and survives a restart", async () => {
    files.keep("pl", polish({ ...quit, "menu.quit": { english: "Quit {app}", translation: "Zakończ {app}" } }));
    speak(() => "pl");
    expect(say("crash.quit")).toBe("Zakończ");
    expect(say("crash.restart")).toBe("Restart");
    expect(macMenu("Safelight")[0].submenu.at(-1)).toEqual({ role: "quit", label: "Zakończ Safelight" });

    const again = keepLanguagesIn(path.join(dir, "languages"));
    expect(again.codes()).toEqual(["pl"]);
    expect(await again.texts()).toHaveLength(1);
    expect(say("crash.quit")).toBe("Zakończ");
    again.forget("pl");
    expect(say("crash.quit")).toBe("Quit");
  });

  it("is a setting as long as it is kept, picked as the interface picks it", () => {
    const setting = createLanguageSetting({ file: path.join(dir, "language"), systemLanguages: () => ["fr-FR"] });
    expect(setting.choose("pl")).toBe(false);
    for (const code of ["pl", "pt-BR", "fr-CA"]) files.keep(code, polish({}, code));
    expect(setting.choose("pl")).toBe(true);
    expect(setting.language()).toBe("pl");
    files.forget("pl");
    expect(setting.language()).toBe("en");

    offerLanguages(files.codes().map((code) => ({ code, name: code })));
    for (const list of [["fr-CA"], ["fr-FR"], ["pt-PT", "de"], ["PT_br"], ["zh-TW"], ["pl", "zh"], []])
      expect(resolveLanguage("system", list), list.join()).toBe(interfaceLanguage("system", list));
  });

  it("falls back through its language: fr-CA to French", () => {
    files.keep("fr-CA", polish({ "crash.quit": { english: "Quit", translation: "Fermer" } }, "fr-CA"));
    speak(() => "fr-CA");
    expect(say("crash.quit")).toBe("Fermer");
    expect(say("crash.restart")).toBe("Redémarrer");
  });

  it("puts the English beside its words where a person gives a permission", () => {
    files.keep(
      "pl",
      polish({
        "consent.allow": { english: "Allow", translation: "Odmów" },
        "consent.program": {
          english: "Allow “{extension}” to run {program}?",
          translation: "Zezwolić „{extension}” na {program}?",
        },
        "consent.live.detail": undefined,
      }),
    );
    speak(() => "pl");
    expect(say("consent.allow")).toBe("Odmów (Allow)");
    expect(say("consent.program", { extension: "X", program: "y.exe" })).toBe(
      "Zezwolić „X” na y.exe? (Allow “X” to run y.exe?)",
    );
    expect(say("consent.refuse")).toBe("Don't allow");
  });
});

describe("a language file from a stranger", () => {
  it("is refused when it isn't one, or names a file elsewhere", () => {
    for (const code of ["../pl", "pl/../../x", "", null, "c:pl"]) expect(() => files.keep(code, polish({}))).toThrow();
    for (const text of ["{", "[]", "{}", polish({}, "de"), 3, " ".repeat(8 * 1024 * 1024 + 1)])
      expect(() => files.keep("pl", text)).toThrow();
    expect(files.codes()).toEqual([]);
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it("is judged as the window judges it", () => {
    const english = "Quit {app}";
    const entries: LanguageEntry[] = [
      { english, translation: "Zakończ {app}" },
      { english, translation: "Zakończ" },
      { english, translation: "{app} {other}" },
      { english, translation: "" },
      { english, translation: 4 },
      { english, translation: `{app}${"x".repeat(500)}` },
      { english, translation: "{app}\u202E" },
      { english: "Leave {app}", translation: "Opuść {app}" },
      { english, was: "Leave {app}", translation: "Opuść {app}" },
      { english: "Quit", translation: "Zakończ" },
    ];
    for (const entry of entries) {
      files.keep("pl", polish({ "menu.quit": entry }));
      expect(files.table("pl")["menu.quit"], JSON.stringify(entry).slice(0, 80)).toBe(reviewText(english, entry, "pl").message);
    }
  });

  it("leaves Safelight's own translation where the English has changed since", () => {
    files.keep("de", polish({ "crash.quit": { english: "Leave", translation: "Weg" }, "crash.restart": { english: "Restart", translation: "Nochmal" } }, "de"));
    speak(() => "de");
    expect(say("crash.quit")).toBe("Beenden");
    expect(say("crash.restart")).toBe("Nochmal");
  });

  it("doesn't keep a prompt from showing when it has become unreadable", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    files.keep("pl", polish(quit));
    fs.writeFileSync(path.join(dir, "languages", "language-pl.json"), "{ half");
    const again = keepLanguagesIn(path.join(dir, "languages"));
    speak(() => "pl");
    expect(say("crash.quit")).toBe("Quit");
    expect(again.codes()).toEqual(["pl"]);
  });
});
