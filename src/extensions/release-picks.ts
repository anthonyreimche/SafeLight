// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The store's rules for an extension's releases: what the version picker
// lists, which releases "What's new" covers, why a release can't be installed
// here, and when installing a version keeps the user on it.

import type { ExtensionRelease, RegistryVersions, RemoteManifest } from "./types";
import type { Translate } from "@/i18n";
import type { SelectOption } from "@/ui/components/Select";
import { compareSemver, isNewer, isPrerelease, meetsMinimum } from "@/update/semver";

/** The picker's value for "follow the latest release". */
export const LATEST = "latest";

export const sameVersion = (a: string, b: string | null): boolean =>
  b !== null && compareSemver(a, b) === 0;

const newestFirst = (a: ExtensionRelease, b: ExtensionRelease) => compareSemver(b.version, a.version);

/** The highest full (non-pre-release) release. */
export function latestFull(releases: ExtensionRelease[]): ExtensionRelease | null {
  let best: ExtensionRelease | null = null;
  for (const r of releases)
    if (!r.prerelease && (!best || isNewer(best.version, r.version))) best = r;
  return best;
}

/** Picker entries: pre-releases newer than the latest full release, then
 *  Latest, then everything older, each newest first. */
export function versionChoices(
  t: Translate,
  releases: ExtensionRelease[],
  installed: string | null,
): SelectOption[] {
  const latest = latestFull(releases);
  const sorted = [...releases].sort(newestFirst);
  const marked = (r: ExtensionRelease, version: string) =>
    sameVersion(r.version, installed) ? t("store.versions.installed", { version }) : version;
  const entry = (r: ExtensionRelease): SelectOption => ({
    value: r.version,
    label: marked(r, r.prerelease ? t("store.versions.prerelease", { version: r.version }) : r.version),
  });
  const newer = sorted.filter(
    (r) => r.prerelease && (!latest || isNewer(latest.version, r.version)),
  );
  const older = sorted.filter((r) => r !== latest && !newer.includes(r));
  return [
    ...newer.map(entry),
    ...(latest ? [{ value: LATEST, label: marked(latest, t("store.versions.latest", { version: latest.version })) }] : []),
    ...older.map(entry),
  ];
}

/** The releases after `installed` up to and including `target`, newest first,
 *  at most `cap`. Pre-releases count only on the way to a pre-release; with
 *  nothing installed it is just `target`. */
export function releasesBetween(
  releases: ExtensionRelease[],
  installed: string | null,
  target: string,
  cap = 5,
): ExtensionRelease[] {
  const toPrerelease = isPrerelease(target);
  return releases
    .filter(
      (r) =>
        compareSemver(r.version, target) <= 0 &&
        (installed === null ? sameVersion(r.version, target) : isNewer(installed, r.version)) &&
        (toPrerelease || !r.prerelease),
    )
    .sort(newestFirst)
    .slice(0, cap);
}

/** Why the release `version` can't be installed here, read from its manifest
 *  at the tag; null when it can, or when the manifest is unknown. */
export function releaseBlock(
  t: Translate,
  version: string,
  manifest: RemoteManifest | null,
  appVersion: string,
): string | null {
  if (!manifest) return null;
  if (!sameVersion(manifest.version, version))
    return t("store.versions.mismatch", { version: manifest.version });
  return appBlock(t, manifest.minAppVersion, appVersion);
}

/** Why the version an install would fetch can't be installed here, from what
 *  the registry read; null when it can, or when the registry doesn't say. */
export function installBlock(
  t: Translate,
  versions: RegistryVersions | null | undefined,
  appVersion: string,
): string | null {
  if (!versions) return null;
  if ("releaseError" in versions) return t("store.versions.cantInstall", { error: versions.releaseError });
  return appBlock(t, versions.latest.minAppVersion, appVersion);
}

/** `minAppVersion` when `appVersion` is older than it, else null. */
export const neededApp = (minAppVersion: string | undefined, appVersion: string): string | null =>
  minAppVersion && !meetsMinimum(appVersion, minAppVersion) ? minAppVersion : null;

/** The block for a version that needs `minAppVersion`, or null. */
export function appBlock(t: Translate, minAppVersion: string | undefined, appVersion: string): string | null {
  const version = neededApp(minAppVersion, appVersion);
  return version && t("store.versions.needsApp", { version });
}

/** The newest version of `remote` that runs on `appVersion`: its latest, or
 *  the version the main process found when the latest needs a newer Safelight.
 *  Null when none does, or nothing is known. */
export function runnableVersion(remote: RemoteManifest | null | undefined, appVersion: string): string | null {
  if (!remote) return null;
  return neededApp(remote.minAppVersion, appVersion) ? (remote.compatible ?? null) : remote.version;
}

/** Why no version of an extension can be installed here, or null when one can,
 *  or when nothing is known of it. The one rule for whether the store offers an
 *  install: `versions` is the registry's record, `remote` the repo's own answer
 *  once it has landed. */
export function noVersionHere(
  t: Translate,
  versions: RegistryVersions | null | undefined,
  remote: RemoteManifest | null | undefined,
  appVersion: string,
): string | null {
  if (runnableVersion(remote, appVersion)) return null;
  return installBlock(t, versions, appVersion) ?? appBlock(t, remote?.minAppVersion, appVersion);
}

/** The releases this build can know of: none newer than the newest version
 *  that runs here. A release made for a newer Safelight doesn't exist on an
 *  older one, so no list of releases names it. */
export function runnableReleases(
  releases: ExtensionRelease[],
  remote: RemoteManifest | null | undefined,
  appVersion: string,
): ExtensionRelease[] {
  if (!remote || !neededApp(remote.minAppVersion, appVersion)) return releases;
  const ceiling = remote.compatible ?? null;
  return ceiling === null ? [] : releases.filter((r) => compareSemver(r.version, ceiling) <= 0);
}

/** Only a version older than the latest full release is kept. */
export const keepsVersion = (chosen: string, latest: string | null): boolean =>
  latest !== null && compareSemver(chosen, latest) < 0;

/** The version to keep after installing `version` (undefined for latest),
 *  given the repo's releases as the store last loaded them. */
export function keepAfterInstall(
  version: string | undefined,
  releases: ExtensionRelease[] | null,
): string | null {
  if (!version || !releases) return null;
  return keepsVersion(version, latestFull(releases)?.version ?? null) ? version : null;
}
