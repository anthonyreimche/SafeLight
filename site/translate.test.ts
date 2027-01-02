// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The Translate page (site/translate.html and translate.js) with the bundled rules,
// loaded as the page loads them: the form it leads to, what it says of a file, and
// that it asks GitHub for Safelight's texts and sends the file nowhere.

import { existsSync, readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, test, vi } from "vitest";
import { CATALOGUES } from "../src/i18n/catalogue";
import { LANGUAGES, type ShippedLanguage } from "../src/i18n/language-list";

interface Report {
  code: string;
  title: string;
  verdict: string;
  share: number | null;
  ready: boolean;
  notes: string[];
  refused: { key: string; reason: string; english: string }[];
}
interface Page {
  SafelightTranslate: {
    formLink(code: string): string;
    judge(text: string): Promise<Report>;
    standing(language: ShippedLanguage): string;
  };
}

const text = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const fetched = vi.fn(async (address: string) => {
  const path = new URL(`../${address.replace("https://raw.githubusercontent.com/anthonyreimche/SafeLight/main/", "")}`, import.meta.url);
  return existsSync(path) ? new Response(readFileSync(path)) : new Response("", { status: 404 });
});
const page = { fetch: fetched, URLSearchParams, Intl, TextDecoder } as unknown as Page;
runInNewContext(text("translation-rules.js"), page);
runInNewContext(text("translate.js"), page);
const { formLink, judge, standing } = page.SafelightTranslate;

const file = (code: string, name: string, texts: Record<string, unknown>) => JSON.stringify({ safelightLanguage: 1, code, name, texts });
const entry = (english: string, translation: string) => ({ english, translation });

test("leads to the form with what a link can carry", () => {
  const url = new URL(formLink("pl"));
  expect(url.origin + url.pathname).toBe("https://github.com/anthonyreimche/SafeLight/issues/new");
  expect(Object.fromEntries(url.searchParams)).toEqual({ template: "translation.yml", title: "Translation: Polish", language: "Polish (pl)" });
  const form = text("../.github/ISSUE_TEMPLATE/translation.yml");
  expect(form).toContain("    id: language\n".replace("\n", form.includes("\r\n") ? "\r\n" : "\n"));
});

describe("a file", () => {
  test("for a new language is counted against Safelight's texts of today", async () => {
    const report = await judge(file("hsb", "Hornjoserbsce", { "common.cancel": entry("Cancel", "Anuluj"), "language.system": entry("System ({language})", "System") }));
    expect(report).toMatchObject({ code: "hsb", title: "Hornjoserbsce (Upper Sorbian)", ready: false });
    expect(report.verdict).toMatch(/^\d of [\d,]+ texts\. With [\d,]+ more it can come with Safelight/);
    expect(report.refused).toEqual([
      { key: "language.system", reason: "must have exactly these names in braces: {language}", english: "System ({language})" },
    ]);
  });

  test("of corrections counts what differs", async () => {
    const report = await judge(
      file("fr", "Français", { "common.cancel": entry("Cancel", "Renoncer"), "common.close": entry("Close", String(CATALOGUES.fr["common.close"])) }),
    );
    expect(report).toMatchObject({ title: "Français (French)", share: null, ready: true, verdict: "1 text to change or add. Ready to send in." });
  });

  test("is asked about nowhere: only the repository's own files are fetched", () => {
    expect(fetched.mock.calls.length).toBeGreaterThan(25);
    for (const call of fetched.mock.calls) {
      expect(call).toHaveLength(1);
      expect(call[0]).toMatch(/^https:\/\/raw\.githubusercontent\.com\/anthonyreimche\/SafeLight\/main\/(src\/i18n|electron)\/[\w/.-]+$/);
    }
  });

  test("with a mistake is told where", async () => {
    await expect(judge('{\n"a": 1\n"b": 2}')).rejects.toThrow(/line 3/);
  });
});

test("the list says who translated a language and which need a reader", () => {
  const html = text("translate.html");
  for (const language of LANGUAGES as readonly ShippedLanguage[]) {
    if (language.community || language.translators) continue;
    expect(html).toContain(`<b lang="${language.code}">${language.name}</b><span>${standing(language)}</span>`);
  }
  expect(standing({ code: "pl", name: "Polski", community: true, needsReader: true, translators: ["Ola", "Jan"] })).toBe(
    "Translated by the community: Ola and Jan. Not read by a native speaker yet",
  );
  expect(standing({ code: "de", name: "Deutsch", translators: ["Ute"] })).toBe("Corrected by Ute");
});
