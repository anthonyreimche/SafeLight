// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Develop's word that the open photo's original is missing (CatalogPhoto.missing):
// it shows from what was kept of it, with its edits, and Locate… points it at the
// file. A dismissed notice stays away for the session.

import { create } from "zustand";
import { useT } from "@/i18n";
import { canLocate, locateMissingPhoto } from "@/project/locate-missing";
import { useProjectStore } from "@/project/project-store";
import { useActivePhoto } from "@/state/use-active-photo";
import { CanvasNotice } from "@/ui/components/CanvasNotice";

const useDismissed = create<{ ids: string[] }>(() => ({ ids: [] }));

/** Show dismissed notices again (tests). */
export const resetDismissedMissingOriginals = () => useDismissed.setState({ ids: [] });

export function MissingOriginalNotice() {
  const t = useT();
  const photo = useActivePhoto();
  const dismissed = useDismissed((s) => s.ids);
  // The project's folder being away is said once, for the project (storageNotice).
  const folderAway = useProjectStore((s) => s.folderAway);
  if (!photo?.missing || folderAway || dismissed.includes(photo.id)) return null;
  const { id } = photo;
  return (
    <CanvasNotice
      actions={canLocate() ? [{ label: t("project.locate"), run: () => void locateMissingPhoto(id) }] : undefined}
      onDismiss={() => useDismissed.setState((s) => ({ ids: [...s.ids, id] }))}
    >
      {t("project.missingOriginal", { path: photo.relPath })}
    </CanvasNotice>
  );
}
