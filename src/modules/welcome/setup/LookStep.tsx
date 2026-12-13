// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Step 1 of the welcome setup: the language first, so the rest reads in it;
// then theme, interface font and scale, and the accessibility switches people most often need before they could find
// Preferences. Every control writes the setting Preferences reads, under
// Preferences' label. Reduce motion always shows (the core applies it even
// with the accessibility extension off); the other switches need that
// extension, so they show only while it is on.

import { useT, type CoreKey } from "@/i18n";
import { useLanguageOptions } from "@/i18n/language-options";
import { useDisabledExtensions } from "@/extensions/loader";
import { ACCESSIBILITY_EXTENSION_ID } from "@/extensions/official-extensions";
import { useRegistry } from "@/extensions/registry";
import { applyTheme, useThemeStore } from "@/extensions/themes";
import type { ThemeContribution } from "@/extensions/types";
import {
  DEFAULT_UI_FONT_STACK,
  UI_FONT_PRESETS,
  updateSettings,
  useSettings,
} from "@/state/settings-store";
import { ScaleStepper } from "@/ui/components/ScaleStepper";
import { setSetupStep } from "./setup-store";
import {
  cardCls,
  PickedMark,
  primaryBtn,
  SettingSwitch,
  StepFooter,
  StepHeading,
  type BooleanSetting,
  type StepProps,
} from "./SetupParts";

const ACCESSIBILITY: { label: CoreKey; setting: BooleanSetting }[] = [
  { label: "settings.highContrast", setting: "highContrast" },
  { label: "settings.largerText", setting: "largerText" },
  { label: "settings.largerControls", setting: "largerControls" },
  { label: "settings.strongFocus", setting: "strongFocus" },
  { label: "settings.lowercaseHeadings", setting: "lowercaseHeadings" },
  { label: "settings.reduceTransparency", setting: "reduceTransparency" },
];

function LanguageCards() {
  const t = useT();
  const language = useSettings((s) => s.language);
  return (
    <fieldset className="mb-6">
      <legend className="mb-2 text-sm font-medium text-text-primary">
        {t("language.label")}
      </legend>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-3">
        {useLanguageOptions().map((o) => (
          <label key={o.value} className={cardCls(o.value === language)}>
            <input
              type="radio"
              name="sl-setup-language"
              value={o.value}
              checked={o.value === language}
              onChange={() => updateSettings({ language: o.value })}
              className="sr-only"
            />
            <span className="text-sm text-text-primary">{o.label}</span>
            {o.value === language && <PickedMark />}
          </label>
        ))}
      </div>
    </fieldset>
  );
}


function ThemeSwatch({ vars }: { vars: ThemeContribution["vars"] }) {
  const v = (name: string) => vars[name] ?? `var(${name})`;
  return (
    <div
      aria-hidden="true"
      className="flex h-14 w-full flex-col justify-end gap-1 rounded p-2"
      style={{ background: v("--color-surface-0") }}
    >
      <div
        className="h-1.5 w-3/4 rounded-full"
        style={{ background: v("--color-text-primary") }}
      />
      <div
        className="h-1.5 w-1/2 rounded-full"
        style={{ background: v("--color-text-secondary") }}
      />
      <div
        className="mt-1 h-3 w-full rounded-sm"
        style={{ background: v("--color-surface-2") }}
      >
        <div
          className="h-full w-2/5 rounded-sm"
          style={{ background: v("--color-slider-fill") }}
        />
      </div>
    </div>
  );
}

export function LookStep({ headingId }: StepProps) {
  const t = useT();
  const themes = useRegistry((s) => s.themes);
  const activeTheme = useThemeStore((s) => s.activeId);
  const uiFont = useSettings((s) => s.uiFont);
  const uiScale = useSettings((s) => s.uiScale);
  const accessibilityOn = useDisabledExtensions(
    (s) => !s.ids.includes(ACCESSIBILITY_EXTENSION_ID),
  );
  const sorted = Object.values(themes).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const customFont = !UI_FONT_PRESETS.some((f) => f.value === uiFont);

  return (
    <>
      <StepHeading
        id={headingId}
        title={t("welcome.look.title")}
        subtitle={t("welcome.look.subtitle")}
      />
      <LanguageCards />
      {/* CSS zoom grows the window from the top-left, so each + click moves
          the stepper away from a still cursor. Right under the heading, a
          missed click lands on text, not on a card. */}
      <div className="mb-6 flex max-w-[420px] items-center justify-between gap-4">
        <span className="text-sm font-medium text-text-primary">
          {t("settings.uiScale")}
        </span>
        <ScaleStepper
          value={uiScale}
          onChange={(v) => updateSettings({ uiScale: v })}
          label={t("settings.uiScale")}
          decreaseLabel={t("settings.uiScale.decrease")}
          increaseLabel={t("settings.uiScale.increase")}
        />
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-text-primary">
          {t("settings.theme")}
        </legend>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3">
          {sorted.map((t) => (
            <label key={t.id} className={cardCls(t.id === activeTheme)}>
              <input
                type="radio"
                name="sl-setup-theme"
                value={t.id}
                checked={t.id === activeTheme}
                onChange={() => applyTheme(t.id)}
                className="sr-only"
              />
              <ThemeSwatch vars={t.vars} />
              <span className="text-sm text-text-primary">{t.name}</span>
              {t.id === activeTheme && <PickedMark />}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="mt-6">
        <legend className="mb-2 text-sm font-medium text-text-primary">
          {t("settings.uiFont")}
        </legend>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-3">
          {UI_FONT_PRESETS.map((f) => (
            <label key={f.labelKey} className={cardCls(f.value === uiFont)}>
              <input
                type="radio"
                name="sl-setup-font"
                value={f.value}
                checked={f.value === uiFont}
                onChange={() => updateSettings({ uiFont: f.value })}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                className="text-2xl leading-none text-text-primary"
                style={{ fontFamily: f.value || DEFAULT_UI_FONT_STACK }}
              >
                Aa
              </span>
              <span className="text-sm text-text-primary">{t(f.labelKey)}</span>
              {f.value === uiFont && <PickedMark />}
            </label>
          ))}
        </div>
        {customFont && (
          <p className="mt-2 text-sm text-text-secondary">
            {t("welcome.look.customFont", {
              place: t("prefs.place", { window: t("prefs.title"), section: t("prefs.section.interface") }),
            })}
          </p>
        )}
      </fieldset>

      <fieldset className="mt-6 max-w-[560px]">
        <legend className="mb-1 text-sm font-medium text-text-primary">
          {t("settings.accessibility")}
        </legend>
        {accessibilityOn && (
          <p className="mb-3 text-sm text-text-secondary">
            {t("welcome.look.moreAccessibility", {
              place: t("prefs.place", { window: t("prefs.title"), section: t("prefs.section.accessibility") }),
            })}
          </p>
        )}
        <div className="grid grid-cols-1 gap-x-8 gap-y-3 sm:grid-cols-2">
          {accessibilityOn &&
            ACCESSIBILITY.map((a) => (
              <SettingSwitch
                key={a.setting}
                label={t(a.label)}
                setting={a.setting}
              />
            ))}
          <SettingSwitch label={t("settings.reduceMotion")} setting="reduceMotion" />
        </div>
      </fieldset>

      <StepFooter>
        <button
          type="button"
          className={primaryBtn}
          onClick={() => setSetupStep("workspace")}
        >
          {t("common.continue")}
        </button>
      </StepFooter>
    </>
  );
}
