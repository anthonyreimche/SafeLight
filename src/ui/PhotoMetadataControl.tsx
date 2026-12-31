// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The open photo's catalogue metadata in the Develop status bar: its flag,
// rating, colour label and keyword count, set with a click, so a photo can be
// culled without going back to the Library (discussion #294). Keyword editing
// belongs to the extensions that offer it, which draw it in the
// "develop-photo-metadata" slot after the count. Handed to the Develop module
// as api.components.PhotoMetadataControl; nothing at all with no photo open.

import { useT, type CoreKey } from "@/i18n";
import type { ColorLabel, FlagStatus } from "@/catalog/types";
import { Slot } from "@/extensions/Slot";
import { useCatalogStore } from "@/state/catalog-store";
import { useActivePhoto } from "@/state/use-active-photo";
import { Rating } from "@/ui/components/Rating";
import { ColourMark } from "@/ui/components/ColourMark";
import { TagIcon } from "@/ui/components/TagIcon";
import { STATUS_HIT } from "@/ui/status-button";

const LABELS: { value: Exclude<ColorLabel, "none">; name: CoreKey; colour: string }[] = [
  { value: "red", name: "develop.label.red", colour: "var(--color-label-red)" },
  { value: "yellow", name: "develop.label.yellow", colour: "var(--color-label-yellow)" },
  { value: "green", name: "develop.label.green", colour: "var(--color-label-green)" },
  { value: "blue", name: "develop.label.blue", colour: "var(--color-label-blue)" },
  { value: "purple", name: "develop.label.purple", colour: "var(--color-label-purple)" },
];

const toggleCls = (on: boolean, onColour: string) =>
  `${STATUS_HIT} text-[10px] ${on ? onColour : "text-text-muted hover:text-text-primary"}`;

export function PhotoMetadataControl() {
  const t = useT();
  const photo = useActivePhoto();
  const setRating = useCatalogStore((s) => s.setRating);
  const setFlag = useCatalogStore((s) => s.setFlag);
  const setColorLabel = useCatalogStore((s) => s.setColorLabel);
  if (!photo) return null;

  const flag = (f: Exclude<FlagStatus, "none">) => void setFlag(photo.id, photo.flag === f ? "none" : f);
  const count = photo.keywords.length;

  return (
    <div className="flex items-center gap-2">
      <div className="flex items-center gap-1">
        <button
          onClick={() => flag("pick")}
          title={t(photo.flag === "pick" ? "develop.flag.picked.tooltip" : "develop.flag.pick.tooltip")}
          aria-label={t("photos.flag.pick")}
          aria-pressed={photo.flag === "pick"}
          className={toggleCls(photo.flag === "pick", "text-flag-pick")}
        >
          <span aria-hidden="true">⚑</span>
        </button>
        <button
          onClick={() => flag("reject")}
          title={t(photo.flag === "reject" ? "develop.flag.rejected.tooltip" : "develop.flag.reject")}
          aria-label={t("develop.flag.reject")}
          aria-pressed={photo.flag === "reject"}
          className={toggleCls(photo.flag === "reject", "text-label-red")}
        >
          <span aria-hidden="true">✕</span>
        </button>
      </div>
      <Rating value={photo.rating} onChange={(r) => void setRating(photo.id, r)} size="sm" />
      <div className="flex items-center gap-1">
        {LABELS.map(({ value, name, colour }) => {
          const on = photo.colorLabel === value;
          return (
            <button
              key={value}
              onClick={() => void setColorLabel(photo.id, on ? "none" : value)}
              title={on ? t("develop.label.remove", { label: t(name) }) : t(name)}
              aria-label={t(name)}
              aria-pressed={on}
              className={`${STATUS_HIT} flex items-center`}
            >
              <ColourMark colour={colour} filled={on} />
            </button>
          );
        })}
      </div>
      {count > 0 && (
        <span
          role="img"
          aria-label={t("develop.keywords", { count })}
          title={photo.keywords.join(", ")}
          className="flex items-center gap-0.5 text-[10px] text-text-muted"
        >
          <TagIcon />
          <span aria-hidden="true">{count}</span>
        </span>
      )}
      <Slot name="develop-photo-metadata" />
    </div>
  );
}
