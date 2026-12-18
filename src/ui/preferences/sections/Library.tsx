// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { DEFAULT_SETTINGS, updateSettings, useSettings, type ThumbnailCrop } from "@/state/settings-store";
import { useCatalogStore } from "@/state/catalog-store";
import { refreshStoredThumbnails } from "@/state/edited-thumbnail";
import { useUIStore } from "@/state/ui-store";
import type { SortDirection, SortField } from "@/catalog/types";
import { Select } from "@/ui/components/Select";
import { Field, OptionRow, SliderField, ToggleField } from "@/ui/preferences/fields";
import type { PrefSection } from "@/ui/preferences/section-model";
import { t, useT, type CoreKey } from "@/i18n";

const SORT_FIELDS: { value: SortField; labelKey: CoreKey }[] = [
  { value: "dateImported", labelKey: "prefs.library.sort.dateImported" },
  { value: "dateCreated", labelKey: "prefs.library.sort.dateCreated" },
  { value: "dateEdited", labelKey: "prefs.library.sort.dateEdited" },
  { value: "filename", labelKey: "prefs.library.sort.filename" },
  { value: "rating", labelKey: "prefs.library.sort.rating" },
];

/** Switch how cropped photos' thumbnails read, and draw the edited photos'
 *  previews again: a photo with no edit has no crop. */
function setThumbnailCrop(next: ThumbnailCrop, current: ThumbnailCrop): void {
  if (next === current) return;
  updateSettings({ thumbnailCrop: next });
  const edited = useCatalogStore.getState().photos.filter((p) => p.previewEdit !== undefined);
  refreshStoredThumbnails(edited.map((p) => p.id));
}

export function LibrarySection() {
  const t = useT();
  const s = useSettings();
  return (
    <div className="flex flex-col gap-4">
      <SliderField
        label={t("prefs.library.gridSize")}
        title={t("prefs.library.gridSize.tooltip")}
        value={s.defaultGridSize}
        defaultValue={DEFAULT_SETTINGS.defaultGridSize}
        min={120}
        max={360}
        step={10}
        onChange={(v) => {
          updateSettings({ defaultGridSize: v });
          useUIStore.getState().setGridSize(v); // apply live
        }}
      />
      <Field label={t("prefs.library.sort")}>
        <div className="flex gap-1.5">
          <Select
            value={s.defaultSortField}
            onChange={(v) => {
              updateSettings({ defaultSortField: v as SortField });
              useUIStore.getState().setSort(v, s.defaultSortDirection); // apply live
            }}
            ariaLabel={t("prefs.library.sortField")}
            className="flex-1"
            options={SORT_FIELDS.map((f) => ({ value: f.value, label: t(f.labelKey) }))}
          />
          <Select
            value={s.defaultSortDirection}
            onChange={(v) => {
              updateSettings({ defaultSortDirection: v as SortDirection });
              useUIStore.getState().setSort(s.defaultSortField, v as SortDirection); // apply live
            }}
            ariaLabel={t("prefs.library.sortDirection")}
            className="flex-1"
            options={[
              { value: "desc", label: t("prefs.library.sort.descending") },
              { value: "asc", label: t("prefs.library.sort.ascending") },
            ]}
          />
        </div>
      </Field>
      <ToggleField
        label={t("prefs.library.subfolders")}
        hint={t("prefs.library.subfolders.hint")}
        checked={s.showSubfolderPhotos}
        onChange={(v) => updateSettings({ showSubfolderPhotos: v })}
      />
      <ToggleField
        label={t("prefs.library.markEdited")}
        hint={t("prefs.library.markEdited.hint")}
        checked={s.thumbnailEdited}
        onChange={(v) => updateSettings({ thumbnailEdited: v })}
      />
      <ToggleField
        label={t("prefs.library.fileType")}
        hint={t("prefs.library.fileType.hint")}
        checked={s.thumbnailFileType}
        onChange={(v) => updateSettings({ thumbnailFileType: v })}
      />
      <Field label={t("prefs.library.cropped")} hint={t("prefs.library.cropped.hint")}>
        <OptionRow
          value={s.thumbnailCrop}
          options={[
            { value: "result", label: t("prefs.library.cropped.result") },
            { value: "frame", label: t("prefs.library.cropped.frame") },
          ]}
          onChange={(v) => setThumbnailCrop(v, s.thumbnailCrop)}
        />
      </Field>
      <SliderField
        label={t("prefs.library.recentEdits")}
        title={t("prefs.library.recentEdits.hint")}
        value={s.recentEditsLimit}
        defaultValue={DEFAULT_SETTINGS.recentEditsLimit}
        min={10}
        max={200}
        step={10}
        onChange={(v) => updateSettings({ recentEditsLimit: v })}
      />
      <ToggleField
        label={t("prefs.library.confirmRemove")}
        hint={t("prefs.library.confirmRemove.hint")}
        checked={s.confirmRemovePhotos}
        onChange={(v) => updateSettings({ confirmRemovePhotos: v })}
      />
    </div>
  );
}

export const librarySection: PrefSection = {
  id: "Library",
  get label() {
    return t("prefs.section.library");
  },
  group: "General",
  keywords: [],
  render: () => <LibrarySection />,
};
