// What an export says when it ends, in each language, with every shortfall at once.

import { afterEach, describe, expect, it } from "vitest";
import type { LanguageCode } from "@/i18n";
import { LANGUAGES, type ShippedLanguage } from "@/i18n/language-list";
import { updateSettings } from "@/state/settings-store";
import { exportStatus, type ExportResult } from "./export-image";

afterEach(() => updateSettings({ language: "system" }));

const result = (over: Partial<ExportResult>): ExportResult => ({
  exported: 3,
  failed: [],
  degradedTo8Bit: 0,
  reducedPrecision: 0,
  zipFellBack: false,
  ...over,
});

const shortfalls = result({
  stopped: "x",
  degradedTo8Bit: 1,
  reducedPrecision: 1,
  withoutStages: 3,
  withoutEffects: ["Glow", "Relight", "Grain"],
  withoutEffectsAtSize: ["Grain"],
  withoutEffectsTooMany: ["Relight"],
  missing: ["a.dng", "b.dng"],
  masksLeftOut: ["1", "2", "3", "4", "5", "6"].map((n) => ({ filename: `${n}.dng`, effects: ["AI Select"] })),
  standIns: [
    { filename: "7.dng", used: "preview" },
    { filename: "8.dng", used: "smaller" },
    { filename: "9.dng", used: "decoder" },
    { filename: "10.dng", used: "incomplete" },
  ],
  zipFellBack: true,
});

describe("exportStatus", () => {
  it.each<[LanguageCode, string]>([
    ["en", "Exported 2; 1 could not be exported."],
    ["fr", "Exportées : 2 ; échecs : 1."],
    ["de", "2 exportiert, 1 fehlgeschlagen."],
    ["zh-Hans", "已导出 2 张；1 张无法导出。"],
    ["zh-Hant", "已匯出 2 張；1 張無法匯出。"],
  ])("counts what failed in %s", (language, text) => {
    updateSettings({ language });
    expect(exportStatus(result({ exported: 2, failed: ["c.dng"] }))).toBe(text);
  });

  it("names each effect with why it is missing", () => {
    updateSettings({ language: "en" });
    expect(exportStatus(shortfalls)).toContain(
      "3 exported without the effects of Glow, Relight and Grain (Glow couldn't run on this graphics card; " +
        "Relight couldn't run with so many effects at once; Grain couldn't run at this export size).",
    );
    updateSettings({ language: "fr" });
    expect(exportStatus(shortfalls)).toContain(
      "Exportées sans les effets de Glow, Relight et Grain : 3 (Glow n'a pas pu s'exécuter sur cette carte graphique ; ",
    );
  });

  it("names the photos exported without a mask, and whose mask it was", () => {
    updateSettings({ language: "en" });
    expect(exportStatus(result({ masksLeftOut: [{ filename: "a.dng", effects: ["AI Select"] }] }))).toBe(
      "Exported 3 photos. Exported without AI Select's mask (its size didn't match the photo): a.dng.",
    );
    const two = [
      { filename: "a.dng", effects: ["AI Select", "Fuzzy Select"] },
      { filename: "b.dng", effects: ["AI Select"] },
    ];
    expect(exportStatus(result({ masksLeftOut: two }))).toContain(
      "Exported without the masks of AI Select and Fuzzy Select (their sizes didn't match the photo): a.dng and b.dng.",
    );
    expect(exportStatus(shortfalls)).toContain("(its size didn't match the photo): 1.dng, 2.dng, 3.dng, 4.dng and 2 more.");
  });

  it("names the photos made from less than their full RAW, with why", () => {
    updateSettings({ language: "en" });
    expect(exportStatus(shortfalls)).toContain(
      "Exported from the camera's preview (Safelight can't open the RAW yet): 7.dng. " +
        "Exported smaller than asked (too large for this computer to read or draw in full): 8.dng. " +
        "Exported with a backup decoder (the usual one failed, so colours and detail may differ): 9.dng. " +
        "Exported from what could be read (the file is cut short on disk, so part of the photo may be missing): 10.dng.",
    );
  });

  it.each(LANGUAGES.filter((l: ShippedLanguage) => l.code !== "en" && !l.community).map((l) => l.code))("leaves no English in %s", (language) => {
    updateSettings({ language });
    expect(exportStatus(shortfalls)).not.toMatch(/exported|Exported|effect'|mask |camera's|backup|skipped|delivered|\{\w+\}/);
  });
});
