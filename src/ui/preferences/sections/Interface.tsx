// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useRegistry } from "@/extensions/registry";
import { applyTheme, useThemeStore } from "@/extensions/themes";
import { detachedModule } from "@/state/detach";
import { openSetup } from "@/modules/welcome/setup/setup-store";
import {
  DEFAULT_SETTINGS,
  updateSettings,
  useSettings,
  UI_FONT_PRESETS,
  type ChipStyle,
  type OffEffectControls,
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
import { LayoutField } from "./LayoutField";

export function InterfaceSection() {
  const themes = useRegistry((s) => s.themes);
  const activeTheme = useThemeStore((s) => s.activeId);
  const uiScale = useSettings((s) => s.uiScale);
  const assessBorderPct = useSettings((s) => s.assessBorderPct);
  const windowDim = useSettings((s) => s.windowDim);
  const sliderJumpToCursor = useSettings((s) => s.sliderJumpToCursor);
  const colourInControls = useSettings((s) => s.colourInControls);
  const dropdownWheelSelect = useSettings((s) => s.dropdownWheelSelect);
  const highlightTopSuggestion = useSettings((s) => s.highlightTopSuggestion);
  const restoreLastProject = useSettings((s) => s.restoreLastProject);
  const autoSaveCollapsedPanels = useSettings((s) => s.autoSaveCollapsedPanels);
  const soloPanels = useSettings((s) => s.soloPanels);
  const floatPanelHeight = useSettings((s) => s.floatPanelHeight);
  const panelEffectDots = useSettings((s) => s.panelEffectDots);

  return (
    <div className="flex flex-col gap-4">
      <Field label="Theme" hint="Themes from extensions appear here too.">
        <Select
          value={activeTheme}
          onChange={applyTheme}
          ariaLabel="Theme"
          className="w-full"
          options={Object.values(themes)
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((t) => ({ value: t.id, label: t.name }))}
        />
      </Field>
      <LayoutField />
      <ToggleField
        label="Save collapsed panels to the layout"
        hint="Collapsing or expanding a panel updates the saved layout you're using, so panels stay that way when you switch between Library and Develop. Off: collapsing a panel switches to Custom until you save the layout with ↻."
        checked={autoSaveCollapsedPanels}
        onChange={(v) => updateSettings({ autoSaveCollapsedPanels: v })}
      />
      <ToggleField
        label="Expand one panel at a time"
        hint="Expanding a panel collapses the others in its column, so a long panel doesn't push the rest out of view. Alt+click a panel to expand or collapse it on its own. Off keeps the default: a click expands or collapses one panel, and Alt+click expands only that panel."
        checked={soloPanels}
        onChange={(v) => updateSettings({ soloPanels: v })}
      />
      <ToggleField
        label="Resize floating panels' height"
        hint="A floating panel gets a bottom edge and a corner to drag, so it can be as tall as the workspace. Double-click either to fit the height to the panel again. Off keeps the default: a floating panel is as tall as what it shows."
        checked={floatPanelHeight}
        onChange={(v) => updateSettings({ floatPanelHeight: v })}
      />
      <ToggleField
        label="Mark panels that change the photo"
        hint="A dot in a panel's header while its effect changes the photo open in Develop, or at least one of the photos selected in the Library, so you see it with the panel collapsed. Off: no dots."
        checked={panelEffectDots}
        onChange={(v) => updateSettings({ panelEffectDots: v })}
      />
      <OffEffectControlsField />
      <Field label="Interface scale">
        <ScaleStepper
          value={uiScale}
          onChange={(v) => updateSettings({ uiScale: v })}
          label="Interface scale"
        />
      </Field>
      <CanvasSurroundField />
      <SliderField
        label="Colour assessment border"
        title="Percent"
        value={assessBorderPct}
        defaultValue={DEFAULT_SETTINGS.assessBorderPct}
        min={1}
        max={12}
        step={0.5}
        onChange={(v) => updateSettings({ assessBorderPct: v })}
      />
      <div>
        <SliderField
          label="Background dimming"
          title="Percent"
          value={Math.round(windowDim * 100)}
          defaultValue={Math.round(DEFAULT_SETTINGS.windowDim * 100)}
          min={0}
          max={80}
          step={5}
          onChange={(v) => updateSettings({ windowDim: v / 100 })}
        />
        {useFieldVisible("Background dimming") && (
          <p className="mt-1 text-[10px] leading-relaxed text-text-muted">
            How much the app dims behind the Preferences and Extensions windows.
            0% leaves the photo fully visible; higher values darken it to focus
            on the window.
          </p>
        )}
      </div>
      <ToggleField
        label="Sliders jump to cursor"
        hint="Clicking anywhere on a slider snaps its value to the cursor, then drags from there. Off keeps the default: a click grabs the current value and only dragging changes it. Hold Shift while dragging for fine control either way."
        checked={sliderJumpToCursor}
        onChange={(v) => updateSettings({ sliderJumpToCursor: v })}
      />
      <ToggleField
        label="Colour in controls"
        title="Controls for a hue, a saturation or another colour show that colour: along a slider's track, a curve's axis and a marker strip's band. Off keeps the default: they are plain grey, so colour in the panels doesn't pull the eye from the photo. Colour pickers always show colour, and colours that are the information, such as histograms and red, green and blue curves, stay."
        checked={colourInControls}
        onChange={(v) => updateSettings({ colourInControls: v })}
      />
      <ToggleField
        label="Scroll to change dropdowns"
        hint="Scrolling over a closed dropdown picks the previous or next option. Off keeps the default: the wheel scrolls the panel, and Shift+wheel changes the dropdown."
        checked={dropdownWheelSelect}
        onChange={(v) => updateSettings({ dropdownWheelSelect: v })}
      />
      <ToggleField
        label="Highlight the top suggestion"
        hint="In a field that suggests as you type, such as a keyword field, the first suggestion is ready and Enter takes it. Off: Enter keeps what you typed, and ↓ moves into the suggestions. Either way, a comma in a keyword field keeps what you typed."
        checked={highlightTopSuggestion}
        onChange={(v) => updateSettings({ highlightTopSuggestion: v })}
      />
      <ToggleField
        label="Restore last project on launch"
        hint="Reopen the most-recently-used project at startup instead of the welcome grid. Falls back to the grid if the folder can't be reopened."
        checked={restoreLastProject}
        onChange={(v) => updateSettings({ restoreLastProject: v })}
      />
      {window.safelightNative && !detachedModule() && (
        <Field
          label="Welcome setup"
          hint="Pick a look, workspace settings and starter kits again. Nothing installed is removed."
        >
          <button
            type="button"
            className={btnCls}
            onClick={() => {
              closePreferences();
              openSetup("rerun");
            }}
          >
            Run again
          </button>
        </Field>
      )}
      <FontField />
      <ChipStyleField />
      <SelectedRowField />
    </div>
  );
}

function CanvasSurroundField() {
  const override = useSettings((s) => s.canvasSurroundOverride);
  const surround = useSettings((s) => s.canvasSurround);
  if (!useFieldVisible("Canvas surround", "colour behind the image in Develop"))
    return null;
  return (
    <div>
      <Switch
        checked={override}
        onChange={(v) => updateSettings({ canvasSurroundOverride: v })}
        className="w-full justify-between gap-3 text-left"
      >
        <span className="text-[11px] text-text-primary">Canvas surround</span>
      </Switch>
      <p className="mt-1 text-[10px] leading-relaxed text-text-muted">
        A fixed shade behind the image in Develop, independent of the theme.
        A middle grey keeps brightness, contrast and saturation perception
        accurate while editing; black and white bracket the range. Off = follow the active theme. Also adjustable from
        the Develop toolbar.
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
  const uiFont = useSettings((s) => s.uiFont);
  const isPreset = UI_FONT_PRESETS.some((p) => p.value === uiFont);
  return (
    <Field
      label="Interface font"
      hint="Any installed font works in the custom field (CSS font-family syntax)."
    >
      <OptionRow
        value={isPreset ? uiFont : "custom"}
        options={UI_FONT_PRESETS}
        onChange={(v) => updateSettings({ uiFont: v as string })}
      />
      <input
        value={uiFont}
        onChange={(e) => updateSettings({ uiFont: e.target.value })}
        placeholder='Custom, e.g. "IBM Plex Sans", sans-serif'
        aria-label="Custom interface font family"
        spellCheck={false}
        className={`mt-1.5 ${inputCls}`}
      />
    </Field>
  );
}

const OFF_EFFECT_OPTIONS: { value: OffEffectControls; label: string; title: string }[] = [
  {
    value: "hide",
    label: "Hide controls",
    title: "An effect that's switched off shows only its header and switch, so its controls take no room until you switch it on.",
  },
  {
    value: "dim",
    label: "Grey out controls",
    title: "An effect that's switched off keeps its controls in view, greyed out and out of reach, until you switch it on.",
  },
];

function OffEffectControlsField() {
  const offEffectControls = useSettings((s) => s.offEffectControls);
  return (
    <Field
      label="Switched-off effects"
      hint="What a panel shows while its effect is switched off with the power switch in its header, such as Retinex's. An effect that's on looks the same either way."
    >
      <OptionRow
        value={offEffectControls}
        options={OFF_EFFECT_OPTIONS}
        onChange={(v) => updateSettings({ offEffectControls: v })}
      />
    </Field>
  );
}

const CHIP_STYLE_OPTIONS: { value: ChipStyle; label: string }[] = [
  { value: "chip", label: "Keyword chip" },
  { value: "pill", label: "Compact pill" },
];

function ChipStyleField() {
  const chipStyle = useSettings((s) => s.chipStyle);
  return (
    <Field
      label="Chip style"
      hint="How keywords, filters and other tags look in extensions' panels. Keyword chip is larger, with the accent behind a choice that's on, such as a keyword you filter by; Compact pill is smaller, rounder and grey."
    >
      <OptionRow
        value={chipStyle}
        options={CHIP_STYLE_OPTIONS}
        onChange={(v) => updateSettings({ chipStyle: v })}
      />
    </Field>
  );
}

const SELECTED_ROW_OPTIONS: { value: SelectedRowStyle; label: string }[] = [
  { value: "accent", label: "Accent tint" },
  { value: "neutral", label: "Neutral" },
];

function SelectedRowField() {
  const selectedRowStyle = useSettings((s) => s.selectedRowStyle);
  return (
    <Field
      label="Selected row"
      hint="What marks the selected row in a list, such as a mask, a keyword or the layout in use. Accent tint puts a faint wash of the accent behind it; Neutral uses a lighter grey."
    >
      <OptionRow
        value={selectedRowStyle}
        options={SELECTED_ROW_OPTIONS}
        onChange={(v) => updateSettings({ selectedRowStyle: v })}
      />
    </Field>
  );
}

export const interfaceSection: PrefSection = {
  id: "Interface",
  label: "Interface",
  group: "General",
  keywords: ["surround", "background", "grey", "gray", "neutral", "assessment", "proof", "mat", "border", "dim", "darken", "window", "preferences", "modal", "slider", "jump", "cursor", "click", "drag", "dropdown", "scroll", "wheel", "suggestion", "autocomplete", "complete", "enter", "solo", "accordion", "collapse", "expand", "panel", "chip", "pill", "tag", "keyword", "selected", "selection", "row", "list", "highlight", "effect", "switched", "off", "disabled", "hide", "grey", "gray", "dim"],
  render: () => <InterfaceSection />,
};
