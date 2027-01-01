// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Develop status-bar button that moves the open photo from the older processing
// to the current one, as one undoable step (develop-store's updateProcessing).
// It shows exactly when that action would act (usesOlderProcessing, and
// usesOlderFileReading for a TIFF, PNG or netpbm file), so a photo already on the current
// processing never sees it. No confirmation: Undo puts the photo back.

import { useT } from "@/i18n";
import { usesOlderFileReading } from "@/catalog/file-reading";
import { usesOlderProcessing } from "@/catalog/types";
import { photoById, useCatalogStore } from "@/state/catalog-store";
import { useDevelopStore } from "@/state/develop-store";
import { StatusButton } from "@/extensions/ui-kit";

export function ProcessingUpdateControl() {
  const t = useT();
  const photoId = useDevelopStore((s) => s.photoId);
  const older = useDevelopStore((s) => usesOlderProcessing(s.params));
  const olderReading = useCatalogStore((s) => {
    const photo = photoId ? photoById(s.photos, photoId) : undefined;
    return photo !== undefined && usesOlderFileReading(photo);
  });
  const updateProcessing = useDevelopStore((s) => s.updateProcessing);
  if (!photoId || !(older || olderReading)) return null;
  const why = older && olderReading ? "both" : olderReading ? "reading" : "older";
  return (
    <StatusButton onClick={() => void updateProcessing()} title={t(`develop.updateProcessing.${why}`)}>
      {t("photos.menu.updateProcessing")}
    </StatusButton>
  );
}
