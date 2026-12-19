// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useUIStore } from "@/state/ui-store";
import { recentPlaceOf, useRecentEdit, type RecentPlace } from "@/project/recent-edits";

/** Where photo `id` is, while the Recent scope shows photos from every folder;
 *  null outside it. */
export function useRecentPlace(id: string): RecentPlace | null {
  const inRecent = useUIStore((s) => s.filter.recent);
  const entry = useRecentEdit(inRecent ? id : null);
  return entry ? recentPlaceOf(entry) : null;
}
