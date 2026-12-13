// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { DEFAULT_SETTINGS, updateSettings, useSettings } from "@/state/settings-store";
import { COLOR_SPACES } from "@/rendering/color-space";
import { ResolutionControl } from "@/modules/export/ResolutionControl";
import { Select } from "@/ui/components/Select";
import { Field, OptionRow, SliderField, ToggleField } from "@/ui/preferences/fields";
import type { PrefSection } from "@/ui/preferences/section-model";
import { t, useT } from "@/i18n";

export function ExportSection() {
  const t = useT();
  const s = useSettings();
  return (
    <div className="flex flex-col gap-4">
      <Field label={t("prefs.export.format")}>
        <OptionRow
          value={s.exportFormat}
          options={[
            { value: "image/jpeg", label: "JPEG" },
            { value: "image/png", label: "PNG" },
            { value: "image/webp", label: "WebP" },
            { value: "image/tiff", label: "TIFF" },
          ]}
          onChange={(v) =>
            updateSettings({
              exportFormat: v as typeof s.exportFormat,
            })
          }
        />
      </Field>
      <Field
        label={t("prefs.export.tiffBitDepth")}
        hint={t("prefs.export.tiffBitDepth.hint")}
      >
        <OptionRow
          value={s.exportTiffBitDepth}
          options={[
            { value: 8, label: t("prefs.export.bitDepth", { bits: 8 }) },
            { value: 16, label: t("prefs.export.bitDepth", { bits: 16 }) },
          ]}
          onChange={(v) =>
            updateSettings({ exportTiffBitDepth: v as 8 | 16 })
          }
        />
      </Field>
      <Field
        label={t("prefs.export.pngBitDepth")}
        hint={t("prefs.export.pngBitDepth.hint")}
      >
        <OptionRow
          value={s.exportPngBitDepth}
          options={[
            { value: 8, label: t("prefs.export.bitDepth", { bits: 8 }) },
            { value: 16, label: t("prefs.export.bitDepth", { bits: 16 }) },
          ]}
          onChange={(v) =>
            updateSettings({ exportPngBitDepth: v as 8 | 16 })
          }
        />
      </Field>

      <SliderField
        label={t("prefs.export.quality")}
        value={s.exportQuality}
        defaultValue={DEFAULT_SETTINGS.exportQuality}
        min={10}
        max={100}
        step={1}
        onChange={(v) => updateSettings({ exportQuality: v })}
      />
      <Field label={t("prefs.export.resolution")}>
        <ResolutionControl
          variant="preferences"
          value={s.exportLongEdge}
          onChange={(v) => updateSettings({ exportLongEdge: v })}
        />
      </Field>
      <Field
        label={t("prefs.export.colourSpace")}
        hint={t("prefs.export.colourSpace.hint")}
      >
        <Select
          value={s.exportColorSpace}
          onChange={(v) =>
            updateSettings({ exportColorSpace: v as typeof s.exportColorSpace })
          }
          ariaLabel={t("prefs.export.colourSpace")}
          className="w-full"
          options={COLOR_SPACES.map((c) => ({ value: c.value, label: c.label }))}
        />
      </Field>
      <ToggleField
        label={t("prefs.export.metadata")}
        hint={t("prefs.export.metadata.hint")}
        checked={s.exportIncludeMetadata}
        onChange={(v) => updateSettings({ exportIncludeMetadata: v })}
      />
      {s.exportIncludeMetadata && (
        <ToggleField
          label={t("prefs.export.location")}
          hint={t("prefs.export.location.hint")}
          checked={s.exportIncludeLocation}
          onChange={(v) => updateSettings({ exportIncludeLocation: v })}
        />
      )}
      <ToggleField
        label={t("prefs.export.zip")}
        checked={s.exportBundle}
        onChange={(v) => updateSettings({ exportBundle: v })}
      />
      <Field
        label={t("prefs.export.ifExists")}
        hint={t("prefs.export.ifExists.hint")}
      >
        <OptionRow
          value={s.exportIfExists}
          options={[
            { value: "number", label: t("prefs.export.ifExists.number") },
            { value: "replace", label: t("prefs.export.ifExists.replace") },
          ]}
          onChange={(v) => updateSettings({ exportIfExists: v as typeof s.exportIfExists })}
        />
      </Field>
      <p className="text-[10px] leading-relaxed text-text-muted">
        {t("prefs.export.note")}
      </p>
    </div>
  );
}

export const exportSection: PrefSection = {
  id: "Export",
  get label() {
    return t("prefs.section.export");
  },
  group: "General",
  keywords: ["tiff", "png", "overwrite"],
  render: () => <ExportSection />,
};
