// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useEffect, useState } from "react";
import { tEnglish, useT } from "@/i18n";
import { mapLimit } from "@/project/fs";
import { installBlock, noVersionHere } from "./release-picks";
import type { ExtensionSearchResult, RemoteManifest } from "./types";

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

type Results = readonly ExtensionSearchResult[] | null;

/** noVersionHere for the extensions in `catalog` and `results`. Only those whose
 *  latest needs a newer Safelight are asked for an older version that runs here;
 *  until one is known, they count as having none. */
export function useNoVersionHere(
  catalog: Results,
  results: Results,
): (r: ExtensionSearchResult) => string | null {
  const t = useT();
  const [remotes, setRemotes] = useState<ReadonlyMap<string, RemoteManifest | null>>(new Map());
  useEffect(() => {
    const remoteManifest = window.safelightNative?.plugins?.remoteManifest;
    if (!remoteManifest) return;
    const blocked = [...(catalog ?? []), ...(results ?? [])]
      .filter((r) => installBlock(tEnglish, r.versions, __APP_VERSION__) !== null)
      .map((r) => r.fullName);
    let alive = true;
    void mapLimit([...new Set(blocked)], 4, async (repo) => {
      if (!alive) return;
      const remote = await remoteManifest(repo).catch(() => undefined);
      if (alive && remote !== undefined) setRemotes((known) => new Map(known).set(repo, remote));
    });
    return () => {
      alive = false;
    };
  }, [catalog, results]);
  return (r) => noVersionHere(t, r.versions, remotes.get(r.fullName), __APP_VERSION__);
}
