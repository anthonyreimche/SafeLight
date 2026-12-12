import { describe, expect, it, vi } from "vitest";
import { lookupMessage, translateWith } from "./lookup";

const tables = {
  en: { hello: "Hello {name}", photos: { one: "{count} photo", other: "{count} photos" }, onlyEn: "Only English" },
  fr: { hello: "Bonjour {name}", photos: { one: "{count} photo", other: "{count} photos" } },
  de: { hello: "Hallo {name}", onlyDe: "Nur Deutsch" },
};

describe("lookupMessage", () => {
  it("finds the key in the first language of the chain that has it", () => {
    expect(lookupMessage(tables, ["fr", "en"], "hello")).toEqual({ message: "Bonjour {name}", language: "fr" });
    expect(lookupMessage(tables, ["fr", "en"], "onlyEn")).toEqual({ message: "Only English", language: "en" });
    expect(lookupMessage(tables, ["es", "de", "en"], "onlyDe")).toEqual({ message: "Nur Deutsch", language: "de" });
  });

  it("is null when no language has the key", () => {
    expect(lookupMessage(tables, ["fr", "en"], "missing")).toBeNull();
  });

  it("never reads inherited properties as messages", () => {
    expect(lookupMessage(tables, ["en"], "toString")).toBeNull();
    expect(lookupMessage(tables, ["constructor"], "hello")).toBeNull();
  });
});

describe("translateWith", () => {
  it("formats the message found with the plural rules of the language it came from", () => {
    expect(translateWith(tables, ["fr", "en"], "photos", { count: 0 })).toBe("0 photo");
    expect(translateWith(tables, ["de", "en"], "photos", { count: 0 })).toBe("0 photos");
  });

  it("shows the key itself when nothing has it, and says so once", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(translateWith(tables, ["fr", "en"], "no.such.key")).toBe("no.such.key");
    expect(translateWith(tables, ["fr", "en"], "no.such.key")).toBe("no.such.key");
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});
