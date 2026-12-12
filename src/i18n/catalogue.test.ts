import { describe, expect, it } from "vitest";
import { CATALOGUES } from "./catalogue";
import { isMessage, placeholders } from "./format";
import { LANGUAGES } from "./languages";

const english = CATALOGUES.en;
const englishKeys = Object.keys(english).sort();

describe("the core catalogue", () => {
  it("has a table for every language Safelight offers", () => {
    expect(Object.keys(CATALOGUES).sort()).toEqual(LANGUAGES.map((l) => l.code).sort());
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

  for (const { code } of LANGUAGES.filter((l) => l.code !== "en")) {
    describe(code, () => {
      const table: Record<string, unknown> = CATALOGUES[code];

      it("translates every English key and no other", () => {
        const keys = Object.keys(table).sort();
        expect(englishKeys.filter((k) => !keys.includes(k)), "missing").toEqual([]);
        expect(keys.filter((k) => !englishKeys.includes(k)), "unknown").toEqual([]);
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
