// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Develop status-bar button that moves the open photo from the older processing
// to the current one, as one undoable step (develop-store's updateProcessing).
// It shows exactly when that action would act (usesOlderProcessing, and
// usesOlderFileReading for a TIFF, PNG or netpbm file), so a photo already on the current
// processing never sees it. No confirmation: Undo puts the photo back.

import { usesOlderFileReading } from "@/catalog/file-reading";
import { usesOlderProcessing } from "@/catalog/types";
import { photoById, useCatalogStore } from "@/state/catalog-store";
import { useDevelopStore } from "@/state/develop-store";
import { StatusButton } from "@/extensions/ui-kit";

const PROCESSING_TOOLTIP =
  "This photo uses the older processing, which clips bright, very saturated colours early. " +
  "Update it to keep them. Undo puts it back.";
const READING_TOOLTIP =
  "This photo was edited with its file read at 8 bits a channel, without the file's colour profile. " +
  "Update it to use all of the file. Its look can change. Undo puts it back.";
const BOTH_TOOLTIP =
  "This photo uses the older processing, which clips bright, very saturated colours early, " +
  "and was edited with its file read at 8 bits a channel, without the file's colour profile. " +
  "Update it to keep those colours and use all of the file. Its look can change. Undo twice puts it back.";

export function ProcessingUpdateControl() {
  const photoId = useDevelopStore((s) => s.photoId);
  const older = useDevelopStore((s) => usesOlderProcessing(s.params));
  const olderReading = useCatalogStore((s) => {
    const photo = photoId ? photoById(s.photos, photoId) : undefined;
    return photo !== undefined && usesOlderFileReading(photo);
  });
  const updateProcessing = useDevelopStore((s) => s.updateProcessing);
  if (!photoId || !(older || olderReading)) return null;
  const tooltip = older && olderReading ? BOTH_TOOLTIP : olderReading ? READING_TOOLTIP : PROCESSING_TOOLTIP;
  return (
    <StatusButton onClick={() => void updateProcessing()} title={tooltip}>
      Update processing
    </StatusButton>
  );
}
