import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { getSettings, initSettings, updateSettings } from "@/state/settings-store";
import { currentLanguage, t, useLanguage, useT } from ".";

afterEach(() => updateSettings({ language: "system" }));

describe("t", () => {
  it("speaks English by default (the test runner's system language)", () => {
    expect(getSettings().language).toBe("system");
    expect(currentLanguage()).toBe("en");
    expect(t("language.label")).toBe("Language");
  });

  it("speaks the chosen language at once", () => {
    updateSettings({ language: "fr" });
    expect(t("language.label")).toBe("Langue");
    updateSettings({ language: "zh-Hant" });
    expect(t("language.label")).toBe("語言");
  });

  it("fills placeholders", () => {
    expect(t("language.system", { language: "English" })).toBe("System (English)");
  });
});

describe("useT", () => {
  function Probe() {
    const tr = useT();
    const language = useLanguage();
    return <p data-language={language}>{tr("language.label")}</p>;
  }

  it("re-renders in a newly chosen language without a restart", () => {
    render(<Probe />);
    expect(screen.getByText("Language").getAttribute("data-language")).toBe("en");
    act(() => updateSettings({ language: "de" }));
    expect(screen.getByText("Sprache").getAttribute("data-language")).toBe("de");
  });
});

describe("the document language", () => {
  it("follows the language in use", () => {
    initSettings();
    expect(document.documentElement.lang).toBe("en");
    updateSettings({ language: "zh-Hans" });
    expect(document.documentElement.lang).toBe("zh-Hans");
  });
});
