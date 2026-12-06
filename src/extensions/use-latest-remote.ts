// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useEffect, useState } from "react";
import type { RemoteManifest } from "./types";

/** The repo's latest version as the update check reads it, with the newest
 *  version that runs here when the latest can't; fetched while `wanted`.
 *  Undefined until it lands, or when it can't be read; null when the repo has
 *  none or this build has no way to ask. */
export function useLatestRemote(repo: string | null, wanted: boolean): RemoteManifest | null | undefined {
  const [latest, setLatest] = useState<{ repo: string; remote: RemoteManifest | null } | null>(null);
  useEffect(() => {
    const remoteManifest = window.safelightNative?.plugins?.remoteManifest;
    if (!repo || !wanted || !remoteManifest) return;
    let alive = true;
    remoteManifest(repo)
      .then((remote) => {
        if (alive) setLatest({ repo, remote });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [repo, wanted]);
  if (repo && wanted && !window.safelightNative?.plugins?.remoteManifest) return null;
  return latest && latest.repo === repo ? latest.remote : undefined;
}
