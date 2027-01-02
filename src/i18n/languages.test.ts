import { describe, expect, it } from "vitest";
import type { ShippedLanguage } from "./language-list";
import {
  isLanguageCode,
  LANGUAGES,
  languageChain,
  matchLanguage,
  resolveLanguage,
} from "./languages";

describe("LANGUAGES", () => {
  it("lists English, French, German and both Chinese scripts first, each named in itself", () => {
    const own = LANGUAGES.filter((l: ShippedLanguage) => !l.community);
    expect(LANGUAGES.slice(0, own.length)).toEqual(own);
    expect(own.map((l) => [l.code, l.name])).toEqual([
      ["en", "English"],
      ["fr", "Français"],
      ["de", "Deutsch"],
      ["zh-Hans", "简体中文"],
      ["zh-Hant", "繁體中文"],
    ]);
  });

  it("knows its own codes only", () => {
    expect(isLanguageCode("fr")).toBe(true);
    expect(isLanguageCode("zh-Hant")).toBe(true);
    expect(isLanguageCode("es")).toBe(false);
    expect(isLanguageCode("system")).toBe(false);
  });
});

describe("matchLanguage", () => {
  const offered = ["en", "fr", "de", "zh-Hans", "zh-Hant"];

  it("matches a tag with a region to its language", () => {
    expect(matchLanguage("fr-CA", offered)).toBe("fr");
    expect(matchLanguage("de-AT", offered)).toBe("de");
    expect(matchLanguage("en-GB", offered)).toBe("en");
  });

  it("matches tags case-insensitively", () => {
    expect(matchLanguage("FR-ca", offered)).toBe("fr");
    expect(matchLanguage("zh-hant", offered)).toBe("zh-Hant");
  });

  it("reads the script from a Chinese tag, or infers it from the region", () => {
    expect(matchLanguage("zh-Hant-HK", offered)).toBe("zh-Hant");
    expect(matchLanguage("zh-Hans-SG", offered)).toBe("zh-Hans");
    expect(matchLanguage("zh-TW", offered)).toBe("zh-Hant");
    expect(matchLanguage("zh-HK", offered)).toBe("zh-Hant");
    expect(matchLanguage("zh-MO", offered)).toBe("zh-Hant");
    expect(matchLanguage("zh-CN", offered)).toBe("zh-Hans");
    expect(matchLanguage("zh", offered)).toBe("zh-Hans");
  });

  it("prefers an exact offer over its language", () => {
    expect(matchLanguage("pt-BR", ["pt", "pt-BR"])).toBe("pt-BR");
    expect(matchLanguage("pt-PT", ["pt", "pt-BR"])).toBe("pt");
  });

  it("is null for a language not offered", () => {
    expect(matchLanguage("es-MX", offered)).toBeNull();
    expect(matchLanguage("", offered)).toBeNull();
  });
});

describe("resolveLanguage", () => {
  it("uses a chosen language whatever the system's", () => {
    expect(resolveLanguage("de", ["fr-CA"])).toBe("de");
  });

  it("follows the first system language Safelight has", () => {
    expect(resolveLanguage("system", ["es-ES", "fr-CA", "de"])).toBe("fr");
    expect(resolveLanguage("system", ["zh-TW"])).toBe("zh-Hant");
  });

  it("falls back to English when no system language is offered", () => {
    expect(resolveLanguage("system", ["es-ES", "it"])).toBe("en");
    expect(resolveLanguage("system", [])).toBe("en");
  });

  it("treats a stored language this build doesn't have as following the system", () => {
    expect(resolveLanguage("xx", ["de-DE"])).toBe("de");
  });
});

describe("languageChain", () => {
  it("tries the language, its base, the fallback, then English, once each", () => {
    expect(languageChain("pt-BR", "fr")).toEqual(["pt-BR", "pt", "fr", "en"]);
    expect(languageChain("fr", "fr")).toEqual(["fr", "en"]);
    expect(languageChain("en", "de")).toEqual(["en", "de"]);
    expect(languageChain("zh-Hant", undefined)).toEqual(["zh-Hant", "zh", "en"]);
  });
});
