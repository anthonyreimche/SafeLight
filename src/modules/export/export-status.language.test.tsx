// What an export says when it ends, in each language, with every shortfall at once.

import { afterEach, describe, expect, it } from "vitest";
import { LANGUAGES, type LanguageCode } from "@/i18n";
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

  it.each(LANGUAGES.filter((l) => l.code !== "en").map((l) => l.code))("leaves no English in %s", (language) => {
    updateSettings({ language });
    expect(exportStatus(shortfalls)).not.toMatch(/exported|effect'|skipped|delivered|\{\w+\}/);
  });
});
