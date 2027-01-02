// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { t, useT, type CoreKey } from "@/i18n";
import { useRegistry } from "@/extensions/registry";
import { applyTheme, useThemeStore } from "@/extensions/themes";
import { detachedModule } from "@/state/detach";
import { openSetup } from "@/modules/welcome/setup/setup-store";
import {
  DEFAULT_SETTINGS,
  PANEL_DIM_MAX,
  updateSettings,
  useSettings,
  UI_FONT_PRESETS,
  type ChipStyle,
  type OffEffectControls,
  type PanelSwitchLook,
  type SelectedRowStyle,
} from "@/state/settings-store";
import { CanvasSurroundSwatches } from "@/ui/components/CanvasSurroundSwatches";
import { ScaleStepper } from "@/ui/components/ScaleStepper";
import { Select } from "@/ui/components/Select";
import { Switch } from "@/ui/components/Switch";
import {
  btnCls,
  Field,
  inputCls,
  OptionRow,
  SliderField,
  ToggleField,
  useFieldVisible,
} from "@/ui/preferences/fields";
import { closePreferences } from "@/ui/preferences/preferences-store";
import type { PrefSection } from "@/ui/preferences/section-model";
import { LanguageField } from "./LanguageField";
import { LayoutField } from "./LayoutField";

export function InterfaceSection() {
  const t = useT();
  const themes = useRegistry((s) => s.themes);
  const activeTheme = useThemeStore((s) => s.activeId);
  const uiScale = useSettings((s) => s.uiScale);
  const assessBorderPct = useSettings((s) => s.assessBorderPct);
  const windowDim = useSettings((s) => s.windowDim);
  const sliderJumpToCursor = useSettings((s) => s.sliderJumpToCursor);
  const colourInControls = useSettings((s) => s.colourInControls);
  const dropdownWheelSelect = useSettings((s) => s.dropdownWheelSelect);
  const penPressureOpacity = useSettings((s) => s.penPressureOpacity);
  const penPressureFlow = useSettings((s) => s.penPressureFlow);
  const penPressureSize = useSettings((s) => s.penPressureSize);
  const highlightTopSuggestion = useSettings((s) => s.highlightTopSuggestion);
  const restoreLastProject = useSettings((s) => s.restoreLastProject);
  const autoSaveCollapsedPanels = useSettings((s) => s.autoSaveCollapsedPanels);
  const soloPanels = useSettings((s) => s.soloPanels);
  const floatPanelHeight = useSettings((s) => s.floatPanelHeight);
  const panelEffectDots = useSettings((s) => s.panelEffectDots);

  return (
    <div className="flex flex-col gap-4">
      <LanguageField />
      <Field label={t("settings.theme")} hint={t("prefs.interface.theme.hint")}>
        <Select
          value={activeTheme}
          onChange={applyTheme}
          ariaLabel={t("settings.theme")}
          className="w-full"
          options={Object.values(themes)
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((theme) => ({ value: theme.id, label: theme.name }))}
        />
      </Field>
      <LayoutField />
      <ToggleField
        label={t("prefs.interface.saveCollapsed")}
        hint={t("prefs.interface.saveCollapsed.hint")}
        checked={autoSaveCollapsedPanels}
        onChange={(v) => updateSettings({ autoSaveCollapsedPanels: v })}
      />
      <ToggleField
        label={t("prefs.interface.soloPanels")}
        hint={t("prefs.interface.soloPanels.hint")}
        checked={soloPanels}
        onChange={(v) => updateSettings({ soloPanels: v })}
      />
      <ToggleField
        label={t("prefs.interface.floatPanelHeight")}
        hint={t("prefs.interface.floatPanelHeight.hint")}
        checked={floatPanelHeight}
        onChange={(v) => updateSettings({ floatPanelHeight: v })}
      />
      <PanelDimField />
      <ToggleField
        label={t("prefs.interface.panelEffectDots")}
        hint={t("prefs.interface.panelEffectDots.hint")}
        checked={panelEffectDots}
        onChange={(v) => updateSettings({ panelEffectDots: v })}
      />
      <OffEffectControlsField />
      <PanelSwitchLookField />
      <Field label={t("settings.uiScale")}>
        <ScaleStepper
          value={uiScale}
          onChange={(v) => updateSettings({ uiScale: v })}
          label={t("settings.uiScale")}
          decreaseLabel={t("settings.uiScale.decrease")}
          increaseLabel={t("settings.uiScale.increase")}
        />
      </Field>
      <CanvasSurroundField />
      <SliderField
        label={t("prefs.interface.assessBorder")}
        title={t("prefs.interface.percent")}
        value={assessBorderPct}
        defaultValue={DEFAULT_SETTINGS.assessBorderPct}
        min={1}
        max={12}
        step={0.5}
        onChange={(v) => updateSettings({ assessBorderPct: v })}
      />
      <div>
        <SliderField
          label={t("prefs.interface.windowDim")}
          title={t("prefs.interface.percent")}
          value={Math.round(windowDim * 100)}
          defaultValue={Math.round(DEFAULT_SETTINGS.windowDim * 100)}
          min={0}
          max={80}
          step={5}
          onChange={(v) => updateSettings({ windowDim: v / 100 })}
        />
        {useFieldVisible(t("prefs.interface.windowDim")) && (
          <p className="mt-1 text-[10px] leading-relaxed text-text-muted">
            {t("prefs.interface.windowDim.hint")}
          </p>
        )}
      </div>
      <ToggleField
        label={t("settings.sliderJumpToCursor")}
        hint={t("prefs.interface.sliderJumpToCursor.hint")}
        checked={sliderJumpToCursor}
        onChange={(v) => updateSettings({ sliderJumpToCursor: v })}
      />
      <ToggleField
        label={t("prefs.interface.colourInControls")}
        title={t("prefs.interface.colourInControls.title")}
        checked={colourInControls}
        onChange={(v) => updateSettings({ colourInControls: v })}
      />
      <ToggleField
        label={t("prefs.interface.dropdownWheel")}
        hint={t("prefs.interface.dropdownWheel.hint")}
        checked={dropdownWheelSelect}
        onChange={(v) => updateSettings({ dropdownWheelSelect: v })}
      />
      <ToggleField
        label={t("prefs.interface.penOpacity")}
        hint={t("prefs.interface.penOpacity.hint")}
        checked={penPressureOpacity}
        onChange={(v) => updateSettings({ penPressureOpacity: v })}
      />
      <ToggleField
        label={t("prefs.interface.penFlow")}
        title={t("prefs.interface.penFlow.title")}
        checked={penPressureFlow}
        onChange={(v) => updateSettings({ penPressureFlow: v })}
      />
      <ToggleField
        label={t("prefs.interface.penSize")}
        title={t("prefs.interface.penSize.title")}
        checked={penPressureSize}
        onChange={(v) => updateSettings({ penPressureSize: v })}
      />
      <ToggleField
        label={t("prefs.interface.topSuggestion")}
        hint={t("prefs.interface.topSuggestion.hint")}
        checked={highlightTopSuggestion}
        onChange={(v) => updateSettings({ highlightTopSuggestion: v })}
      />
      <ToggleField
        label={t("settings.restoreLastProject")}
        hint={t("prefs.interface.restoreLastProject.hint")}
        checked={restoreLastProject}
        onChange={(v) => updateSettings({ restoreLastProject: v })}
      />
      {window.safelightNative && !detachedModule() && (
        <Field
          label={t("prefs.interface.welcomeSetup")}
          hint={t("prefs.interface.welcomeSetup.hint")}
        >
          <button
            type="button"
            className={btnCls}
            onClick={() => {
              closePreferences();
              openSetup("rerun");
            }}
          >
            {t("prefs.interface.welcomeSetup.run")}
          </button>
        </Field>
      )}
      <FontField />
      <ChipStyleField />
      <SelectedRowField />
    </div>
  );
}

function PanelDimField() {
  const t = useT();
  const panelDim = useSettings((s) => s.panelDim);
  const label = t("prefs.interface.panelDim");
  if (!useFieldVisible(label)) return null;
  return (
    <div>
      <SliderField
        label={label}
        title={t("prefs.interface.percent")}
        value={Math.round(panelDim * 100)}
        defaultValue={DEFAULT_SETTINGS.panelDim * 100}
        min={0}
        max={PANEL_DIM_MAX * 100}
        step={5}
        onChange={(v) => updateSettings({ panelDim: v / 100 })}
      />
      <p className="mt-1 text-[10px] leading-relaxed text-text-muted">
        {t("prefs.interface.panelDim.hint")}
      </p>
    </div>
  );
}

function CanvasSurroundField() {
  const t = useT();
  const override = useSettings((s) => s.canvasSurroundOverride);
  const surround = useSettings((s) => s.canvasSurround);
  if (!useFieldVisible(t("settings.canvasSurround"), t("prefs.interface.canvasSurround.search")))
    return null;
  return (
    <div>
      <Switch
        checked={override}
        onChange={(v) => updateSettings({ canvasSurroundOverride: v })}
        className="w-full justify-between gap-3 text-left"
      >
        <span className="text-[11px] text-text-primary">{t("settings.canvasSurround")}</span>
      </Switch>
      <p className="mt-1 text-[10px] leading-relaxed text-text-muted">
        {t("prefs.interface.canvasSurround.hint")}
      </p>
      <div className="mt-2">
        <CanvasSurroundSwatches
          value={surround}
          enabled={override}
          onChange={(shade) => updateSettings({ canvasSurround: shade })}
        />
      </div>
    </div>
  );
}

function FontField() {
  const t = useT();
  const uiFont = useSettings((s) => s.uiFont);
  const isPreset = UI_FONT_PRESETS.some((p) => p.value === uiFont);
  return (
    <Field
      label={t("settings.uiFont")}
      hint={t("prefs.interface.font.hint")}
    >
      <OptionRow
        value={isPreset ? uiFont : "custom"}
        options={UI_FONT_PRESETS.map((p) => ({ value: p.value, label: t(p.labelKey) }))}
        onChange={(v) => updateSettings({ uiFont: v as string })}
      />
      <input
        value={uiFont}
        onChange={(e) => updateSettings({ uiFont: e.target.value })}
        placeholder={t("prefs.interface.font.placeholder")}
        aria-label={t("prefs.interface.font.custom")}
        spellCheck={false}
        className={`mt-1.5 ${inputCls}`}
      />
    </Field>
  );
}

const OFF_EFFECT_OPTIONS: { value: OffEffectControls; label: CoreKey; title: CoreKey }[] = [
  {
    value: "hide",
    label: "prefs.interface.offEffects.hide",
    title: "prefs.interface.offEffects.hide.title",
  },
  {
    value: "dim",
    label: "prefs.interface.offEffects.dim",
    title: "prefs.interface.offEffects.dim.title",
  },
];

function OffEffectControlsField() {
  const t = useT();
  const offEffectControls = useSettings((s) => s.offEffectControls);
  return (
    <Field
      label={t("prefs.interface.offEffects")}
      hint={t("prefs.interface.offEffects.hint")}
    >
      <OptionRow
        value={offEffectControls}
        options={OFF_EFFECT_OPTIONS.map((o) => ({ value: o.value, label: t(o.label), title: t(o.title) }))}
        onChange={(v) => updateSettings({ offEffectControls: v })}
      />
    </Field>
  );
}

const PANEL_SWITCH_LOOK_OPTIONS: { value: PanelSwitchLook; label: CoreKey; title: CoreKey }[] = [
  {
    value: "crossed",
    label: "prefs.interface.panelSwitchLook.crossed",
    title: "prefs.interface.panelSwitchLook.crossed.title",
  },
  {
    value: "dim",
    label: "prefs.interface.panelSwitchLook.dim",
    title: "prefs.interface.panelSwitchLook.dim.title",
  },
];

function PanelSwitchLookField() {
  const t = useT();
  const panelSwitchLook = useSettings((s) => s.panelSwitchLook);
  return (
    <Field
      label={t("prefs.interface.panelSwitchLook")}
      hint={t("prefs.interface.panelSwitchLook.hint")}
    >
      <OptionRow
        value={panelSwitchLook}
        options={PANEL_SWITCH_LOOK_OPTIONS.map((o) => ({ value: o.value, label: t(o.label), title: t(o.title) }))}
        onChange={(v) => updateSettings({ panelSwitchLook: v })}
      />
    </Field>
  );
}

const CHIP_STYLE_OPTIONS: { value: ChipStyle; label: CoreKey }[] = [
  { value: "chip", label: "prefs.interface.chipStyle.chip" },
  { value: "pill", label: "prefs.interface.chipStyle.pill" },
];

function ChipStyleField() {
  const t = useT();
  const chipStyle = useSettings((s) => s.chipStyle);
  return (
    <Field
      label={t("prefs.interface.chipStyle")}
      hint={t("prefs.interface.chipStyle.hint")}
    >
      <OptionRow
        value={chipStyle}
        options={CHIP_STYLE_OPTIONS.map((o) => ({ value: o.value, label: t(o.label) }))}
        onChange={(v) => updateSettings({ chipStyle: v })}
      />
    </Field>
  );
}

const SELECTED_ROW_OPTIONS: { value: SelectedRowStyle; label: CoreKey }[] = [
  { value: "accent", label: "prefs.interface.selectedRow.accent" },
  { value: "neutral", label: "prefs.interface.selectedRow.neutral" },
];

function SelectedRowField() {
  const t = useT();
  const selectedRowStyle = useSettings((s) => s.selectedRowStyle);
  return (
    <Field
      label={t("prefs.interface.selectedRow")}
      hint={t("prefs.interface.selectedRow.hint")}
    >
      <OptionRow
        value={selectedRowStyle}
        options={SELECTED_ROW_OPTIONS.map((o) => ({ value: o.value, label: t(o.label) }))}
        onChange={(v) => updateSettings({ selectedRowStyle: v })}
      />
    </Field>
  );
}

export const interfaceSection: PrefSection = {
  id: "Interface",
  get label() {
    return t("prefs.section.interface");
  },
  group: "General",
  keywords: ["surround", "background", "grey", "gray", "neutral", "assessment", "proof", "mat", "border", "dim", "darken", "fade", "focus", "window", "preferences", "modal", "slider", "jump", "cursor", "click", "drag", "dropdown", "scroll", "wheel", "suggestion", "autocomplete", "complete", "enter", "solo", "accordion", "collapse", "expand", "panel", "chip", "pill", "tag", "keyword", "selected", "selection", "row", "list", "highlight", "effect", "switched", "off", "disabled", "hide", "grey", "gray", "dim", "power", "cross", "crossed", "strike", "bright"],
  render: () => <InterfaceSection />,
};
