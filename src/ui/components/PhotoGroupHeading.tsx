// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useT } from "@/i18n";
import type { PhotoGroup } from "@/modules/library/photo-groups";
import { useUIStore } from "@/state/ui-store";

/** The heading over a Library group's photos; clicking it closes or opens the
 *  group. Fills the box the grid gives it. */
export function PhotoGroupHeading({ group, open }: { group: PhotoGroup; open: boolean }) {
  const toggleGroup = useUIStore((s) => s.toggleGroup);
  const t = useT();
  const label = group.label ?? t("photoGroup.unknown");
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-label={t("photoGroup.name", { label, count: group.count })}
      title={t(open ? "photoGroup.close" : "photoGroup.open")}
      className="flex h-full w-full items-center gap-1.5 px-1 text-left text-[11px] text-text-secondary hover:text-text-primary"
      onClick={(e) => {
        e.stopPropagation();
        toggleGroup(group.key);
      }}
    >
      <span className="w-2 text-[9px] text-text-muted" aria-hidden="true">
        {open ? "▾" : "▸"}
      </span>
      <span className="truncate">{label}</span>
      <span className="text-text-muted">{group.count}</span>
    </button>
  );
}
