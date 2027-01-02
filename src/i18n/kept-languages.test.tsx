// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Languages added from a file, end to end in the window: kept by the main
// process, spoken, listed, followed in another window, and written out again.

import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initSettings, updateSettings, useSettings } from "@/state/settings-store";
import { setLanguageFiles, useAddedLanguages } from "./added-languages";
import { currentLanguage, listed, t, tEnglish, useT } from ".";
import {
  addLanguageFile,
  expectsAddedLanguages,
  languageTexts,
  loadAddedLanguages,
  removeLanguage,
  watchAddedLanguages,
} from "./kept-languages";
import { parseLanguageFile } from "./language-file";
import type { ShippedLanguage } from "./language-list";
import { useLanguageChoice } from "./language-options";

const kept = vi.hoisted(() => new Map<string, string>());
const bridge = vi.hoisted(() => ({
  languageFiles: vi.fn(async () => [...kept.values()]),
  keepLanguage: vi.fn(async (code: string, text: string) => void kept.set(code, text)),
  forgetLanguage: vi.fn(async (code: string) => void kept.delete(code)),
}));
vi.mock("@/native/privileged", async (original) => ({
  ...(await original<typeof import("@/native/privileged")>()),
  privilegedWindow: () => bridge,
}));

// Without the languages people sent in: Polish may be one of them by now.
vi.mock("@/i18n/language-list", async (original) => {
  const list = await original<typeof import("@/i18n/language-list")>();
  return { ...list, LANGUAGES: list.LANGUAGES.filter((l: ShippedLanguage) => !l.community) };
});

const polish = (texts: Record<string, unknown> = {}, over: Record<string, unknown> = {}) =>
  JSON.stringify({
    safelightLanguage: 1,
    code: "pl",
    name: "Polski",
    madeWith: "3.4.0",
    texts: { "language.label": { english: "Language", translation: "Język" }, ...texts },
    ...over,
  });

beforeEach(() => {
  kept.clear();
  localStorage.clear();
  initSettings();
});
afterEach(() => {
  setLanguageFiles([]);
  updateSettings({ language: "system" });
  vi.restoreAllMocks();
});

describe("an added language", () => {
  it("is spoken once chosen, English where it has nothing", async () => {
    await addLanguageFile(polish());
    updateSettings({ language: "pl" });
    expect(currentLanguage()).toBe("pl");
    expect(document.documentElement.lang).toBe("pl");
    expect(t("language.label")).toBe("Język");
    expect(t("common.cancel")).toBe("Cancel");
    expect(tEnglish("language.label")).toBe("Language");
    expect(listed(["a", "b"])).toBe("a i b");
  });

  it("counts as its language does", async () => {
    const english = { one: "{count} corrected text", other: "{count} corrected texts" };
    await addLanguageFile(
      polish({ "language.corrections": { english, translation: { one: "{count} a", few: "{count} b", many: "{count} c", other: "{count} d" } } }),
    );
    updateSettings({ language: "pl" });
    expect([1, 3, 5].map((count) => t("language.corrections", { count }))).toEqual(["1 a", "3 b", "5 c"]);
  });

  it("is in the lists, and re-renders what shows when its texts change", async () => {
    function Probe() {
      const t = useT();
      return <p>{[t("language.label"), ...useLanguageChoice().options.map((o) => o.label)].join("|")}</p>;
    }
    updateSettings({ language: "pl" });
    render(<Probe />);
    await act(() => addLanguageFile(polish()));
    expect(screen.getByText(/^Język\|.*\|Polski$/)).toBeTruthy();
    await act(() => addLanguageFile(polish({ "language.label": { english: "Language", translation: "Mowa" } })));
    expect(screen.getByText(/^Mowa\|/)).toBeTruthy();
  });

  it("is followed by System when the computer speaks it", async () => {
    vi.spyOn(navigator, "languages", "get").mockReturnValue(["pl-PL", "en"]);
    await addLanguageFile(polish());
    expect(t("language.label")).toBe("Język");
  });

  it("comes back at the next start, and is waited for only when there is one", async () => {
    expect(expectsAddedLanguages()).toBe(false);
    await addLanguageFile(polish());
    updateSettings({ language: "pl" });
    expect(expectsAddedLanguages()).toBe(true);
    setLanguageFiles([]);
    expect(t("language.label")).toBe("Language");
    expect(useSettings.getState().language).toBe("pl");
    await loadAddedLanguages();
    expect(t("language.label")).toBe("Język");
  });

  it("leaves with its setting, and another window sees it go", async () => {
    await addLanguageFile(polish());
    updateSettings({ language: "pl" });
    await removeLanguage("pl");
    expect(useSettings.getState().language).toBe("system");
    expect(useAddedLanguages.getState().languages).toEqual([]);
    expect(expectsAddedLanguages()).toBe(false);

    const stop = watchAddedLanguages();
    kept.set("pl", polish());
    window.dispatchEvent(new StorageEvent("storage", { key: "sl_added_languages", newValue: "{}" }));
    await waitFor(() => expect(useAddedLanguages.getState().languages).toHaveLength(1));
    stop();
  });

  it("names the texts it can't use and shows their English", async () => {
    await addLanguageFile(polish({ "language.system": { english: "System ({language})", translation: "System" } }));
    updateSettings({ language: "pl" });
    expect(t("language.system", { language: "x" })).toBe("System (x)");
    expect(useAddedLanguages.getState().languages[0].refused).toEqual([
      { extension: null, key: "language.system", problem: { kind: "placeholders", names: "{language}" } },
    ]);
  });

  it("runs its texts from right to left where it is written so, and back", async () => {
    const marked = () => document.documentElement.classList.contains("sl-rtl-text");
    await addLanguageFile(polish({}, { code: "he", name: "עברית" }));
    updateSettings({ language: "he" });
    expect(marked()).toBe(true);
    updateSettings({ language: "fr" });
    expect(marked()).toBe(false);
  });

  it("doesn't stop a start when a kept file is broken", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    kept.set("xx", "{ broken");
    kept.set("pl", polish());
    await loadAddedLanguages();
    expect(useAddedLanguages.getState().languages.map((l) => l.code)).toEqual(["pl"]);
    bridge.languageFiles.mockRejectedValueOnce(new Error("gone"));
    await expect(loadAddedLanguages()).resolves.toBeUndefined();
  });
});

describe("corrections to a language Safelight has", () => {
  const german = (texts: Record<string, unknown>) => polish(texts, { code: "de", name: "Mein Deutsch" });

  it("show over its own, which shows again for a text whose English has changed", async () => {
    await addLanguageFile(
      german({
        "language.label": { english: "Language", translation: "Zunge" },
        "common.cancel": { english: "Cancel it", translation: "Lass es" },
      }),
    );
    updateSettings({ language: "de" });
    expect(t("language.label")).toBe("Zunge");
    expect(t("common.cancel")).toBe("Abbrechen");
    expect(t("common.close")).toBe("Schließen");
    expect(useAddedLanguages.getState().languages[0]).toMatchObject({ corrects: true, done: 1, changed: 1 });
  });

  it("keep only what differs, and leave the setting alone when they go", async () => {
    await addLanguageFile(await languageTexts("de"));
    expect(Object.keys(parseLanguageFile(kept.get("de")!).texts)).toEqual([]);
    updateSettings({ language: "de" });
    await removeLanguage("de");
    expect(useSettings.getState().language).toBe("de");
  });
});

describe("the file to translate in", () => {
  it("holds every text, what is left to do first, and can be added again", async () => {
    await addLanguageFile(polish());
    const text = await languageTexts("pl");
    const { texts, systemTexts, about, madeWith } = JSON.parse(text);
    expect(Object.keys(texts).slice(-2)).toEqual(["language.label", "common.sentenceGap"]);
    expect(texts["language.corrections"].translation).toEqual({ one: "", few: "", many: "", other: "" });
    expect(systemTexts["crash.quit"]).toEqual({ english: "Quit", translation: "" });
    expect(about.length).toBeGreaterThan(3);
    expect(madeWith).toBe(__APP_VERSION__);
    await addLanguageFile(text);
    expect(useAddedLanguages.getState().languages[0]).toMatchObject({ name: "Polski", done: 2, changed: 0, refused: [] });
  });
});
