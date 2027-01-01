// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Preferences ▸ Interface ▸ Language: adding a language from a file, how far
// along it is, what can't be used, taking it out, and the file to translate in.

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setLanguageFiles } from "@/i18n/added-languages";
import { LANGUAGES, type ShippedLanguage } from "@/i18n/language-list";
import { resetSettings, updateSettings, useSettings } from "@/state/settings-store";
import { ConfirmDialogHost } from "@/ui/components/ConfirmDialog";
import { LanguageField } from "./LanguageField";

const kept = vi.hoisted(() => new Map<string, string>());
const disk = vi.hoisted(() => ({ picked: null as string | null, saved: [] as [string, string][] }));
vi.mock("@/native/privileged", async (original) => {
  const window = {
    languageFiles: async () => [...kept.values()],
    keepLanguage: async (code: string, text: string) => void kept.set(code, text),
    forgetLanguage: async (code: string) => void kept.delete(code),
  };
  const fs = {
    pickFile: async () => (disk.picked === null ? null : "C:\\pl.json"),
    read: async (_path: string, range?: { start: number; end: number }) => {
      const data = new TextEncoder().encode(disk.picked ?? "");
      return { data: range ? data.slice(range.start, range.end) : data, size: data.length, mtimeMs: 0 };
    },
    saveFile: async (name: string, data: Uint8Array) => disk.saved.push([name, new TextDecoder().decode(data)]) > 0,
  };
  return {
    ...(await original<typeof import("@/native/privileged")>()),
    privilegedWindow: () => window,
    privilegedFs: () => fs,
  };
});

// Without the languages people sent in: Polish may be one of them by now.
vi.mock("@/i18n/language-list", async (original) => {
  const list = await original<typeof import("@/i18n/language-list")>();
  return { ...list, LANGUAGES: list.LANGUAGES.filter((l: ShippedLanguage) => !l.community) };
});

beforeEach(() => {
  kept.clear();
  disk.picked = null;
  disk.saved = [];
});
afterEach(() => {
  setLanguageFiles([]);
  resetSettings();
});

const pick = async (file: unknown) => {
  disk.picked = typeof file === "string" ? file : JSON.stringify(file);
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Add from a file…" })));
};
const POLISH = {
  safelightLanguage: 1,
  code: "pl",
  name: "Polski",
  madeWith: "3.4.0",
  texts: {
    "language.label": { english: "Language", translation: "Język" },
    "common.close": { english: "Shut", translation: "Zamknij" },
    "language.system": { english: "System ({language})", translation: "<b>System</b>" },
  },
};

it("adds a language, says how far along it is and names what can't be used", async () => {
  render(<LanguageField />);
  await pick(POLISH);
  const row = within(await screen.findByRole("list", { name: "Added languages" }));
  expect(row.getByText("Polski")).toBeTruthy();
  expect(row.getByText(/^2 of \d+ texts · 1 to check$/)).toBeTruthy();
  expect(row.getByText("Polski").parentElement?.title).toMatch(/Made with the texts of Safelight 3\.4\.0\./);
  fireEvent.click(row.getByRole("button", { name: "1 not used" }));
  expect(row.getByText("language.system").parentElement?.textContent).toBe(
    "language.system: must have exactly these names in braces: {language}",
  );
  fireEvent.click(screen.getByRole("combobox", { name: "Language" }));
  expect(screen.getByRole("option", { name: "Polski" })).toBeTruthy();
});

it("says why a file can't be used, and adds nothing", async () => {
  render(<LanguageField />);
  await pick('{\n"a": 1\n"b": 2 }');
  expect(screen.getByRole("alert").textContent).toMatch(/isn't valid JSON.*line 3/);
  await pick({ name: "photo" });
  expect(screen.getByRole("alert").textContent).toBe("This isn't a Safelight language file.");
  expect(kept.size).toBe(0);
});

it("asks before it takes a language out", async () => {
  render(
    <>
      <LanguageField />
      <ConfirmDialogHost />
    </>,
  );
  await pick(POLISH);
  act(() => updateSettings({ language: "pl" }));
  fireEvent.click(screen.getByRole("button", { name: "Remove Polski" }));
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Remove" })));
  await waitFor(() => expect(kept.size).toBe(0));
  expect(useSettings.getState().language).toBe("system");
  expect(screen.queryByText("Polski")).toBeNull();
});

it("saves the texts of the language a person picks", async () => {
  updateSettings({ language: "de" });
  render(<LanguageField />);
  fireEvent.click(screen.getByRole("button", { name: "Texte zum Übersetzen sichern…" }));
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Speichern" })));
  await waitFor(() => expect(disk.saved).toHaveLength(1));
  const [name, text] = disk.saved[0];
  expect(name).toBe("safelight-de.json");
  expect(JSON.parse(text).texts["common.cancel"]).toEqual({ english: "Cancel", translation: "Abbrechen" });
});

it("says which languages no native speaker has read, and leads to the page that takes a translation", () => {
  const { unmount } = render(<LanguageField />);
  const link = screen.getByRole("link", { name: "Send a translation…" });
  expect(link.getAttribute("href")).toMatch(/\/site\/translate\.html$/);
  for (const { name, needsReader } of LANGUAGES as readonly ShippedLanguage[]) expect(link.title.includes(name)).toBe(needsReader === true);
  expect(screen.getByRole("combobox", { name: "Language" }).title).not.toMatch(/native speaker/);
  unmount();

  updateSettings({ language: "de" });
  render(<LanguageField />);
  expect(screen.getByRole("combobox", { name: "Sprache" }).title).toMatch(/aufgewachsen/);
});
