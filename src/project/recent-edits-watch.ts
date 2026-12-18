// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A stand-in for another folder's photo in the Recent scope opens that folder
// once Develop is to show it: chosen there, or chosen in the Library and taken
// to Develop. Selecting one in the Library alone leaves the open folder be.

import { useCatalogStore } from "@/state/catalog-store";
import { useUIStore } from "@/state/ui-store";
import { useProjectStore } from "./project-store";
import { isRecentStandIn, recentEditOf } from "./recent-edits";

/** Watch for a stand-in to open. Returns the stop. */
export function watchRecentEdits(): () => void {
  // The stand-in last tried: a folder that fails to open isn't tried again
  // with every change to the stores, only once the photo is chosen anew.
  let tried: string | null = null;
  const check = () => {
    const id = useCatalogStore.getState().activePhotoId;
    if (id === null || !isRecentStandIn(id)) {
      tried = null;
      return;
    }
    const { activeModule, detached } = useUIStore.getState();
    if (id === tried || (activeModule !== "develop" && !detached.has("develop"))) return;
    const entry = recentEditOf(id);
    if (!entry) return;
    tried = id;
    useProjectStore
      .getState()
      .openRecentEdit(entry)
      .catch((e: unknown) => console.error("[recent edits] couldn't open the photo's folder:", e));
  };
  const stops = [useCatalogStore.subscribe(check), useUIStore.subscribe(check)];
  check();
  return () => stops.forEach((stop) => stop());
}
