// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The main process's own words: every language has every message, the language is
// picked by the interface's rule and kept for the next launch, and a prompt, the
// macOS menu and an update's error are worded in it.

import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { placeholders } from "../src/i18n/format";
import type { ShippedLanguage } from "../src/i18n/language-list";
import { LANGUAGES, resolveLanguage as interfaceLanguage } from "../src/i18n/languages";

// Loaded as the main process loads them, so they share one language.cjs: an
// import here would make a second copy, with a language of its own.
const load = createRequire(import.meta.url);
const { createLanguageSetting, resolveLanguage, say, speak } = load("./language.cjs");
const { restartPrompt } = load("./crash-recovery.cjs");
const { limitMessage } = load("./github-limit.cjs");
const { macMenu } = load("./mac-menu.cjs");
const { oneAtATime } = load("./self-update.cjs");

const LOCALES = fileURLToPath(new URL("./locales", import.meta.url));
const table = (code: string): Record<string, string> =>
  JSON.parse(fs.readFileSync(path.join(LOCALES, `${code}.json`), "utf8"));
const english = table("en");

const speaking = (code: string) => speak(() => code);
afterEach(() => speaking("en"));

const LANGUAGE_LIST: readonly ShippedLanguage[] = LANGUAGES;

describe.each(LANGUAGE_LIST)("the $code messages", ({ code, community }) => {
  it("cover the English ones, with the same placeholders", () => {
    const messages = table(code);
    const keys = Object.keys(english).filter((key) => !community || key in messages);
    expect(Object.keys(messages)).toEqual(keys);
    for (const [key, message] of Object.entries(messages)) {
      expect(message, key).toMatch(/\S/);
      expect(placeholders(message), key).toEqual(placeholders(english[key]));
    }
  });
});

describe("the languages", () => {
  const tables = load("./locales/index.cjs");

  it("are those of the interface", () => {
    expect(Object.keys(tables)).toEqual(LANGUAGE_LIST.map((l) => l.code));
  });

  it("sent in from outside show the English beside what gives an extension more", () => {
    tables.pl = { "consent.allow": "Nie pozwalaj", "crash.quit": "Zakończ" };
    try {
      speaking("pl");
      expect(say("consent.allow")).toBe(`Nie pozwalaj (${english["consent.allow"]})`);
      expect(say("crash.quit")).toBe("Zakończ");
      for (const { code, community } of LANGUAGE_LIST) {
        speaking(code);
        expect(say("consent.allow").endsWith(`(${english["consent.allow"]})`), code).toBe(community === true);
      }
    } finally {
      delete tables.pl;
    }
  });
});

describe("the language", () => {
  it("is picked as the interface picks it", () => {
    const preferred = [["fr-CA", "en"], ["zh-TW"], ["zh-Hans-HK"], ["zh"], ["pt-BR", "de-AT"], ["pt"], []];
    for (const list of preferred) {
      expect(resolveLanguage("system", list), list.join()).toBe(interfaceLanguage("system", list));
      expect(resolveLanguage("de", list)).toBe("de");
    }
  });

  describe("setting", () => {
    let dir: string;
    beforeEach(() => {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), "sl-language-"));
    });
    afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));
    const open = (systemLanguages = () => ["fr-FR"]) =>
      createLanguageSetting({ file: path.join(dir, "language"), systemLanguages });

    it("follows the computer until one is chosen, and is kept for the next launch", () => {
      const setting = open();
      expect(setting.language()).toBe("fr");
      expect(setting.choose("zh-Hant")).toBe(true);
      expect(setting.choose("zh-Hant")).toBe(false);
      expect(setting.language()).toBe("zh-Hant");
      expect(open().language()).toBe("zh-Hant");
      expect(open().choose("system")).toBe(true);
      expect(open().language()).toBe("fr");
    });

    it("takes nothing that isn't a language", () => {
      fs.writeFileSync(path.join(dir, "language"), "klingon");
      const setting = open();
      expect(setting.language()).toBe("fr");
      for (const value of ["../x", "toString", 3, null]) expect(setting.choose(value)).toBe(false);
      expect(setting.language()).toBe("fr");
    });

    // The computer's languages can't be read before the app is ready.
    it("isn't resolved until something is said", () => {
      const systemLanguages = vi.fn(() => ["de"]);
      speak(open(systemLanguages).language);
      expect(systemLanguages).not.toHaveBeenCalled();
      expect(say("crash.quit")).toBe("Beenden");
    });
  });
});

describe("in the language in use", () => {
  it("the restart prompt", () => {
    speaking("fr");
    expect(restartPrompt("renderer")).toMatchObject({
      message: "La fenêtre de Safelight plante sans cesse.",
      buttons: ["Redémarrer", "Quitter"],
    });
  });

  it("an update's and GitHub's errors", async () => {
    speaking("de");
    const once = oneAtATime(() => new Promise(() => {}));
    void once("v1");
    await expect(once("v2")).rejects.toThrow("Eine andere Aktualisierung wird bereits heruntergeladen.");
    expect(limitMessage(429, new Headers(), 0)).toMatch(/^GitHub begrenzt gerade die Anfragen/);
  });

  it("the macOS menu, under the roles macOS knows", () => {
    speaking("fr");
    const [app, edit, win] = macMenu("Safelight");
    expect([app.role, edit.role, win.role]).toEqual(["appMenu", "editMenu", "windowMenu"]);
    expect(edit.label).toBe("Édition");
    expect(app.submenu.at(-1)).toEqual({ role: "quit", label: "Quitter Safelight" });
    expect(JSON.stringify([app, edit, win])).not.toMatch(/"menu\./);
  });
});
