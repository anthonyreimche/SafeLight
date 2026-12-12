// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// An extension's own locale files (#326): read for the app's language before it
// activates, falling back to the extension's declared language, then English.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSettings, type AppSettings } from "@/state/settings-store";
import {
  declareExtensionLanguages,
  extensionLanguages,
  extensionTranslate,
  forgetExtensionMessages,
  loadExtensionMessages,
  onExtensionLanguageChange,
  sanitizeLanguages,
} from "./extension-messages";

const FILES: Record<string, unknown> = {
  "locales/en.json": { hello: "Hello {name}", onlyEn: "Only English", photos: { one: "{count} photo", other: "{count} photos" } },
  "locales/fr.json": { hello: "Bonjour {name}", photos: { one: "{count} photo", other: "{count} photos" } },
  "locales/de.json": { hello: "Hallo {name}", onlyDe: "Nur Deutsch" },
};

function reader(files: Record<string, unknown> = FILES) {
  return vi.fn(async (path: string) => {
    if (!(path in files)) throw new Error(`404 ${path}`);
    return files[path];
  });
}

// Node has no document for updateSettings to touch; the store is what's read.
const setLanguage = (language: AppSettings["language"]) => useSettings.setState({ language });

beforeEach(() => setLanguage("system"));
afterEach(() => {
  forgetExtensionMessages("acme.words");
  setLanguage("system");
  vi.restoreAllMocks();
});

describe("sanitizeLanguages", () => {
  it("keeps well-formed codes and a fallback", () => {
    expect(sanitizeLanguages({ fallback: "de", available: ["en", "de", "pt-BR"] })).toEqual({
      fallback: "de",
      available: ["en", "de", "pt-BR"],
    });
  });

  it("drops codes that couldn't name a file safely, and a fallback that isn't one of them", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(sanitizeLanguages({ fallback: "../x", available: ["en", "../../etc", "", 3, "fr"] })).toEqual({
      available: ["en", "fr"],
    });
    expect(sanitizeLanguages({ fallback: "es", available: ["en"] })).toEqual({ available: ["en"] });
    expect(warn).toHaveBeenCalled();
  });

  it("is null for anything but a declaration with languages", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const junk of [undefined, null, "en", [], {}, { available: [] }, { available: "en" }])
      expect(sanitizeLanguages(junk)).toBeNull();
  });
});

describe("an extension's messages", () => {
  it("reads only the files the app's language needs: it, then the fallback, then English", async () => {
    const read = reader();
    setLanguage("fr");
    declareExtensionLanguages("acme.words", { fallback: "de", available: ["en", "fr", "de"] }, read);
    await loadExtensionMessages("acme.words");
    expect(read.mock.calls.map(([p]) => p).sort()).toEqual(["locales/de.json", "locales/en.json", "locales/fr.json"]);
    expect(extensionTranslate("acme.words", "hello", { name: "Ana" })).toBe("Bonjour Ana");
    expect(extensionTranslate("acme.words", "onlyDe")).toBe("Nur Deutsch");
    expect(extensionTranslate("acme.words", "onlyEn")).toBe("Only English");
  });

  it("speaks its fallback for a language it doesn't have", async () => {
    setLanguage("zh-Hans");
    declareExtensionLanguages("acme.words", { fallback: "de", available: ["en", "de"] }, reader());
    await loadExtensionMessages("acme.words");
    expect(extensionTranslate("acme.words", "hello", { name: "Li" })).toBe("Hallo Li");
  });

  it("uses each language's plural rules", async () => {
    setLanguage("fr");
    declareExtensionLanguages("acme.words", { available: ["en", "fr"] }, reader());
    await loadExtensionMessages("acme.words");
    expect(extensionTranslate("acme.words", "photos", { count: 0 })).toBe("0 photo");
  });

  it("shows the key for a message no file has", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    declareExtensionLanguages("acme.words", { available: ["en"] }, reader());
    await loadExtensionMessages("acme.words");
    expect(extensionTranslate("acme.words", "nowhere.at.all")).toBe("nowhere.at.all");
  });

  it("takes a key no file has as English text: its placeholders filled, nothing warned", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    setLanguage("fr");
    declareExtensionLanguages("acme.words", { available: ["fr"] }, reader({ "locales/fr.json": { "Reading {name}…": "Lecture de {name}…" } }));
    await loadExtensionMessages("acme.words");
    expect(extensionTranslate("acme.words", "Reading {name}…", { name: "a.nef" })).toBe("Lecture de a.nef…");
    expect(extensionTranslate("acme.words", "Skipped {count} photos", { count: 3 })).toBe("Skipped 3 photos");
    expect(warn).not.toHaveBeenCalled();
  });

  it("keeps going without a file that can't be read, or messages that aren't", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    setLanguage("fr");
    const read = reader({ "locales/en.json": { hello: "Hello", bad: 3, worse: { one: "x" } } });
    declareExtensionLanguages("acme.words", { available: ["en", "fr"] }, read);
    await loadExtensionMessages("acme.words");
    expect(extensionTranslate("acme.words", "hello")).toBe("Hello");
    expect(extensionTranslate("acme.words", "bad")).toBe("bad");
    expect(warn).toHaveBeenCalled();
  });

  it("never reads a file outside its locales", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const read = reader();
    declareExtensionLanguages("acme.words", { available: ["en", "../secret"] }, read);
    await loadExtensionMessages("acme.words");
    expect(read.mock.calls.map(([p]) => p)).toEqual(["locales/en.json"]);
  });

  it("reads the new language's file when the language changes, then says so", async () => {
    const read = reader();
    declareExtensionLanguages("acme.words", { available: ["en", "fr", "de"] }, read);
    await loadExtensionMessages("acme.words");
    expect(extensionTranslate("acme.words", "hello", { name: "A" })).toBe("Hello A");

    const heard = new Promise<string>((resolve) => onExtensionLanguageChange("acme.words", resolve));
    setLanguage("de");
    expect(await heard).toBe("de");
    expect(extensionTranslate("acme.words", "hello", { name: "A" })).toBe("Hallo A");
    expect(read.mock.calls.filter(([p]) => p === "locales/en.json")).toHaveLength(1);
  });

  it("forgets everything when the extension stops", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    declareExtensionLanguages("acme.words", { available: ["en"] }, reader());
    await loadExtensionMessages("acme.words");
    forgetExtensionMessages("acme.words");
    expect(extensionLanguages("acme.words")).toBeNull();
    expect(extensionTranslate("acme.words", "hello")).toBe("hello");
  });
});
