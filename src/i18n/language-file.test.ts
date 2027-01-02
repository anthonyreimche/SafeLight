// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A language file: the texts a native speaker writes, what Safelight takes from
// one that comes from a stranger, and how one made for earlier texts is judged.

import { describe, expect, it } from "vitest";
import { MessageError } from "./message-error";
import {
  keptFileText,
  languageFileText,
  languageTemplate,
  MAX_FILE_BYTES,
  parseLanguageFile,
  reviewText,
  type LanguageEntry,
} from "./language-file";

const entry = (english: LanguageEntry["english"], translation: unknown, was?: LanguageEntry["english"]): LanguageEntry =>
  ({ english, translation, ...(was === undefined ? {} : { was }) }) as LanguageEntry;

const file = (over: Record<string, unknown> = {}) =>
  JSON.stringify({ safelightLanguage: 1, code: "pl", name: "Polski", madeWith: "3.4.0", texts: {}, ...over });

const refusal = (text: string): string => {
  try {
    parseLanguageFile(text);
  } catch (e) {
    expect(e).toBeInstanceOf(MessageError);
    return (e as Error).message;
  }
  throw new Error("the file was taken");
};

describe("parseLanguageFile", () => {
  it("reads the language and its texts", () => {
    const read = parseLanguageFile(
      file({
        texts: { "common.cancel": { english: "Cancel", translation: "Anuluj" } },
        systemTexts: { "crash.quit": { english: "Quit", translation: "Zakończ" } },
        extensions: { "acme.words": { Hello: { english: "Hello", translation: "Cześć" } } },
      }),
    );
    expect(read).toMatchObject({ code: "pl", name: "Polski", madeWith: "3.4.0" });
    expect(read.texts["common.cancel"].translation).toBe("Anuluj");
    expect(read.systemTexts["crash.quit"].translation).toBe("Zakończ");
    expect(read.extensions["acme.words"].Hello.translation).toBe("Cześć");
  });

  it("takes a byte-order mark, which some editors write", () => {
    expect(parseLanguageFile(`\uFEFF${file()}`).code).toBe("pl");
  });

  it("writes the code the way it is written everywhere", () => {
    expect(parseLanguageFile(file({ code: "PT-br" })).code).toBe("pt-BR");
    expect(parseLanguageFile(file({ code: "zh-HK" })).code).toBe("zh-Hant-HK");
  });

  it("refuses what isn't a language file, saying why", () => {
    expect(refusal("{ not json")).toMatch(/isn't valid JSON/);
    expect(refusal("[]")).toMatch(/isn't a Safelight language file/);
    expect(refusal('{"name":"Polski"}')).toMatch(/isn't a Safelight language file/);
    expect(refusal(file({ safelightLanguage: 2 }))).toMatch(/newer/);
    for (const code of ["", "../../x", "system", "a", 3, null, "__proto__"])
      expect(refusal(file({ code })), String(code)).toMatch(/code/);
    expect(refusal(file({ code: "en" }))).toMatch(/English/);
    expect(refusal(" ".repeat(MAX_FILE_BYTES + 1))).toMatch(/too large/);
  });

  it("keeps a name to one short line of plain text, or names the language itself", () => {
    expect(parseLanguageFile(file({ name: " A\u202Eb\nc " })).name).toBe("Ab c");
    expect(parseLanguageFile(file({ name: "x".repeat(500) })).name).toHaveLength(40);
    expect(parseLanguageFile(file({ name: "" })).name).toBe("Polski");
    expect(parseLanguageFile(file({ name: { a: 1 } })).name).toBe("Polski");
  });

  it("is not fooled by keys every object has", () => {
    const read = parseLanguageFile(file().replace('"texts":{}', '"texts":{"__proto__":{"english":"a","translation":"b"},"constructor":{"english":"a","translation":"b"}},"extensions":{"__proto__":{"x":{"english":"a","translation":"b"}}}'));
    expect(Object.keys(read.texts)).toEqual(["__proto__", "constructor"]);
    expect(({} as Record<string, unknown>).english).toBeUndefined();
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });

  it("leaves out entries that aren't entries", () => {
    const read = parseLanguageFile(file({ texts: { a: "text", b: null, c: { translation: "x" }, d: { english: "D", translation: "x" } } }));
    expect(Object.keys(read.texts)).toEqual(["d"]);
  });
});

describe("reviewText", () => {
  const photos = { one: "{count} photo", other: "{count} photos" };

  it("takes a translation of today's English", () => {
    expect(reviewText("Cancel", entry("Cancel", "Anuluj"), "pl")).toEqual({ message: "Anuluj", state: "done" });
  });

  it("counts an empty one as missing", () => {
    for (const blank of ["", "  ", { one: "", other: "" }, undefined])
      expect(reviewText("Cancel", entry("Cancel", blank), "pl").state).toBe("missing");
    expect(reviewText("Cancel", undefined, "pl").state).toBe("missing");
  });

  it("names one that drops, adds or translates a placeholder", () => {
    for (const bad of ["Anuluj", "Anuluj {nazwa}", "{name} {other}", "{ name }"])
      expect(reviewText("Cancel {name}", entry("Cancel {name}", bad), "pl"), bad).toEqual({
        state: "refused",
        problem: { kind: "placeholders", names: "{name}" },
      });
    expect(reviewText("Cancel", entry("Cancel", "Anuluj {x}"), "pl").problem).toEqual({ kind: "placeholders", names: "" });
  });

  it("names one that is no text, far too long, or hides characters", () => {
    expect(reviewText("Crop", entry("Crop", 3), "pl").problem?.kind).toBe("shape");
    expect(reviewText("Crop", entry("Crop", { other: "x", several: "y" }), "pl").problem?.kind).toBe("shape");
    expect(reviewText("Crop", entry("Crop", "x".repeat(2000)), "pl").problem?.kind).toBe("long");
    expect(reviewText("Crop", entry("Crop", "a\u202Eb"), "pl").problem?.kind).toBe("characters");
    expect(reviewText("Crop", entry("Crop", "a\u0000b"), "pl").problem?.kind).toBe("characters");
  });

  it("asks for the forms the language counts with", () => {
    const all = { one: "{count} zdjęcie", few: "{count} zdjęcia", many: "{count} zdjęć", other: "{count} zdjęcia" };
    expect(reviewText(photos, entry(photos, all), "pl")).toEqual({ message: all, state: "done" });
    const { few: _, ...some } = all;
    expect(reviewText(photos, entry(photos, { ...some, few: "" }), "pl")).toEqual({ message: some, state: "missing" });
    expect(reviewText(photos, entry(photos, { one: "{count} zdjęcie" }), "pl").problem).toEqual({ kind: "other" });
    expect(reviewText(photos, entry(photos, { other: "{count}枚" }), "ja").state).toBe("done");
    expect(reviewText(photos, entry(photos, "{count}枚"), "ja").state).toBe("done");
  });

  it("still uses a translation of an earlier English that fits today's", () => {
    expect(reviewText("Cancel it", entry("Cancel", "Anuluj"), "pl")).toEqual({ message: "Anuluj", state: "changed" });
    expect(reviewText("Cancel it", entry("Cancel it", "Anuluj", "Cancel"), "pl").state).toBe("changed");
    expect(reviewText("Cancel {name}", entry("Cancel", "Anuluj"), "pl").state).toBe("changed");
    expect(reviewText("Cancel {name}", entry("Cancel", "Anuluj"), "pl").message).toBeUndefined();
  });

  it("takes an empty text where English has only a space", () => {
    expect(reviewText(" ", entry(" ", ""), "ja")).toEqual({ message: "", state: "done" });
    expect(reviewText(" ", undefined, "ja").state).toBe("done");
  });
});

describe("languageTemplate", () => {
  it("has an empty place for each form the language counts with", () => {
    expect(languageTemplate("Cancel", "pl")).toBe("");
    expect(languageTemplate({ "=0": "No photos", one: "{count} photo", other: "{count} photos" }, "pl")).toEqual({
      "=0": "",
      one: "",
      few: "",
      many: "",
      other: "",
    });
    expect(languageTemplate({ one: "a", other: "b" }, "ja")).toEqual({ other: "" });
  });
});

describe("languageFileText", () => {
  const write = (texts: Parameters<typeof languageFileText>[0]["texts"]) =>
    languageFileText({
      code: "pl",
      name: "Polski",
      about: ["How to."],
      madeWith: "3.5.0",
      texts,
      systemTexts: [],
      extensions: {},
      explain: (p) => `problem: ${p.kind}`,
    });

  it("puts what is left to do first, and marks why", () => {
    const text = write([
      { key: "done", english: "Done", entry: entry("Done", "Gotowe") },
      { key: "missing", english: "Missing" },
      { key: "changed", english: "New", entry: entry("Old", "Stare") },
      { key: "bad", english: "Hi {name}", entry: entry("Hi {name}", "Hej") },
    ]);
    const { texts } = JSON.parse(text);
    expect(Object.keys(texts)).toEqual(["bad", "missing", "changed", "done"]);
    expect(texts).toEqual({
      bad: { english: "Hi {name}", translation: "Hej", problem: "problem: placeholders" },
      missing: { english: "Missing", translation: "" },
      changed: { english: "New", translation: "Stare", was: "Old" },
      done: { english: "Done", translation: "Gotowe" },
    });
  });

  it("reads back as it was written, still marked as changed until `was` is taken out", () => {
    const text = write([{ key: "changed", english: "New", entry: entry("Old", "Stare") }]);
    const back = parseLanguageFile(text).texts.changed;
    expect(reviewText("New", back, "pl").state).toBe("changed");
    const { was: _, ...checked } = back;
    expect(reviewText("New", checked, "pl").state).toBe("done");
  });
});

describe("keptFileText", () => {
  it("leaves out empty texts and those that say what Safelight says already", () => {
    const read = parseLanguageFile(
      file({
        code: "de",
        texts: {
          "common.cancel": { english: "Cancel", translation: "Abbrechen" },
          "common.close": { english: "Close", translation: "Zumachen" },
          "common.save": { english: "Save", translation: "" },
          "common.sentenceGap": { english: " ", translation: "" },
        },
        extensions: { "acme.words": { Hello: { english: "Hello", translation: "Hallo" }, Bye: { english: "Bye", translation: "Servus" } } },
      }),
    );
    const kept = parseLanguageFile(
      keptFileText(read, {
        texts: { "common.cancel": "Abbrechen", "common.close": "Schließen" },
        systemTexts: {},
        extensions: { "acme.words": { Hello: "Hallo" } },
      }),
    );
    expect(Object.keys(kept.texts)).toEqual(["common.close", "common.sentenceGap"]);
    expect(Object.keys(kept.extensions["acme.words"])).toEqual(["Bye"]);
  });
});
