import { describe, expect, it } from "vitest";
import { CATALOGUES } from "./catalogue";
import { isMessage, placeholders } from "./format";
import { LANGUAGES, type ShippedLanguage } from "./language-list";
import { SYSTEM_TEXTS } from "./system-texts";

const LANGUAGE_LIST: readonly ShippedLanguage[] = LANGUAGES;

const english = CATALOGUES.en;
const englishKeys = Object.keys(english).sort();

describe("the core catalogue", () => {
  it("has a table for every language Safelight offers", () => {
    const codes = LANGUAGES.map((l) => l.code).sort();
    expect(Object.keys(CATALOGUES).sort()).toEqual(codes);
    expect(Object.keys(SYSTEM_TEXTS).sort()).toEqual(codes);
  });

  it("defines each key in one area only", () => {
    const areas = import.meta.glob<{ default: Record<string, unknown> }>("./locales/*/en.ts", { eager: true });
    const seen = new Map<string, string>();
    const twice: string[] = [];
    for (const [file, area] of Object.entries(areas))
      for (const key of Object.keys(area.default)) {
        if (seen.has(key)) twice.push(`${key} (${seen.get(key)}, ${file})`);
        seen.set(key, file);
      }
    expect(twice).toEqual([]);
    expect(seen.size).toBe(englishKeys.length);
  });

  it("holds only well-formed messages", () => {
    for (const [code, table] of Object.entries(CATALOGUES))
      for (const [key, message] of Object.entries(table))
        expect(isMessage(message), `${code} ${key}`).toBe(true);
  });

  for (const { code, community, translators } of LANGUAGE_LIST.filter((l) => l.code !== "en")) {
    describe(code, () => {
      const table: Record<string, unknown> = CATALOGUES[code as keyof typeof CATALOGUES];

      // One sent in comes with most texts (SHIPS_FROM), and shows English for those
      // Safelight gains after it.
      it(`translates ${community ? "only" : "every"} English key${community ? "s" : " and no other"}`, () => {
        const keys = Object.keys(table).sort();
        if (!community) expect(englishKeys.filter((k) => !keys.includes(k)), "missing").toEqual([]);
        expect(keys.filter((k) => !englishKeys.includes(k)), "unknown").toEqual([]);
      });

      if (community)
        it("names who translated it", () => {
          expect(translators?.length).toBeGreaterThan(0);
        });

      it("keeps the English placeholders", () => {
        for (const key of englishKeys) {
          const message = table[key];
          if (!isMessage(message)) continue;
          expect(placeholders(message), key).toEqual(placeholders(english[key as keyof typeof english]));
        }
      });
    });
  }
});
