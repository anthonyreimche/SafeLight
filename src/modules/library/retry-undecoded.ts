// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Photos imported while their decoder was off have no preview, or no frame size and
// white balance; once it is on, they are read again without waiting for the next
// time the project opens.

import { useCatalogStore } from "@/state/catalog-store";
import { projectPassSignal } from "@/project/project-store";
import { useUndecoded } from "@/catalog/undecoded";
import { readPendingMetadata, repairMissingPreviews } from "./import-passes";

export function retryUndecoded(): void {
  useUndecoded.setState((s) => ({ photos: s.photos.filter((p) => p.cause !== "off") }));
  const { photos, mergeRebuiltPhoto } = useCatalogStore.getState();
  const signal = projectPassSignal();
  if (signal?.aborted) return;
  void repairMissingPreviews(photos, (photo, change) => mergeRebuiltPhoto(photo.id, change), signal).then(() =>
    readPendingMetadata(useCatalogStore.getState().photos, (photo, change) => mergeRebuiltPhoto(photo.id, change), signal),
  );
}
