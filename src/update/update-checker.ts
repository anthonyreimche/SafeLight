// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Lightweight GitHub release checker. Compares the current build version
// against the latest tag on the GitHub releases API and stores whether the
// user has dismissed a particular version so the banner doesn't reappear.

import { create } from "zustand";
import { t } from "@/i18n";
import { opensSavedWork } from "@/project/saved-formats";
import { isSemver, isNewer, isPrerelease, compareSemver } from "./semver";
import { privilegedUpdates } from "@/native/privileged";
import { trackDownload, useDownloads } from "@/state/downloads";
import type { UpdateSupport } from "@/extensions/types";

export const REPO = "anthonyreimche/SafeLight";
const API_URL = `https://api.github.com/repos/${REPO}/releases?per_page=20`;
const SNAP_STORE_URL = "https://snapcraft.io/safelight";
const DISMISS_KEY = "sl_update_dismissed_v1";

/**
 * "stable" — notify only for full releases (GitHub releases not marked
 *            pre-release).
 * "all"    — notify for every release, including pre-releases (betas).
 */
export type UpdateChannel = "stable" | "all";

export interface UpdateInfo {
  version: string;
  /** Raw tag as returned by GitHub, e.g. "v1.0.4" — used for the install IPC call. */
  tag: string;
  /** URL to the specific release page on GitHub. */
  releasesUrl: string;
  /** The release's asset file names, for deciding what install to offer. */
  assetNames: string[];
  /** The installed package's version, when it is the older copy this update is for. */
  outdatedPackage?: string;
}

/** A single release entry for display in the release history list. */
export interface ReleaseEntry {
  version: string;
  /** Raw tag as returned by GitHub, e.g. "v1.0.4" — used for the install IPC call. */
  tag: string;
  releasesUrl: string;
  body: string;
  prerelease: boolean;
  /** The release's asset file names, for deciding what install to offer. */
  assetNames: string[];
  /** False for an earlier release that can't open what this version saves. */
  opensSavedWork: boolean;
}

/**
 * Discriminated result from checkForUpdateNow — every outcome is named so
 * the UI can show exactly what happened at each step.
 *
 * | kind              | meaning                                              |
 * |-------------------|------------------------------------------------------|
 * | network-error     | Could not reach GitHub at all                        |
 * | parse-error       | GitHub responded but the payload was unexpected      |
 * | no-releases       | Repo exists but has zero matching releases           |
 * | current-version-unknown | Could not determine what version is running   |
 * | up-to-date        | Fetched a version; it is not newer than current      |
 * | update-available  | A newer release was found                            |
 * | on-prerelease     | A pre-release is running, ahead of the channel's     |
 * |                   | latest full release, which is the way back           |
 */
export type CheckResult =
  | { kind: "network-error"; detail: string }
  | { kind: "parse-error"; detail: string }
  | { kind: "no-releases" }
  | { kind: "current-version-unknown"; rawVersion: string }
  | { kind: "up-to-date"; currentVersion: string; latestVersion: string }
  | { kind: "update-available"; currentVersion: string; info: UpdateInfo }
  | { kind: "on-prerelease"; currentVersion: string; release: UpdateInfo; opensSavedWork: boolean };

interface GHRelease {
  tag_name: string;
  html_url: string;
  body: string | null;
  draft: boolean;
  prerelease: boolean;
  assets?: { name?: unknown }[];
}

/**
 * Returns true when the release passes the channel filter.
 * "stable" accepts only full releases; "all" also accepts pre-releases.
 */
function matchesChannel(release: GHRelease, channel: UpdateChannel): boolean {
  return channel === "all" || !(release.prerelease || isPrerelease(release.tag_name));
}

const assetNames = (release: GHRelease): string[] =>
  (release.assets ?? []).flatMap((a) => (typeof a?.name === "string" ? [a.name] : []));

type FetchOutcome =
  | { ok: true; releases: GHRelease[] }
  | { ok: false; reason: "network" | "parse"; detail: string };

/** Why a payload that isn't a release list was sent: GitHub's own `message`
 *  (a rate limit, a missing repo) when it has one. */
function notAListDetail(data: unknown): string {
  const message = (data as { message?: unknown } | null)?.message;
  return typeof message === "string" && message
    ? message
    : t("update.notAList");
}

function isRelease(v: unknown): v is GHRelease {
  if (typeof v !== "object" || v === null) return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.tag_name === "string" &&
    typeof r.html_url === "string" &&
    typeof r.draft === "boolean" &&
    typeof r.prerelease === "boolean" &&
    (r.body === null || typeof r.body === "string")
  );
}

/** Fetch recent releases from GitHub.
 *  Routes through the Electron main-process IPC bridge when available so the
 *  renderer CSP (connect-src 'self') does not block the request. */
async function fetchReleases(fresh: boolean): Promise<FetchOutcome> {
  try {
    const native = window.safelightNative;
    let data: unknown;
    if (native?.releases) {
      data = await native.releases.fetch(REPO, fresh);
    } else {
      const resp = await fetch(API_URL, {
        headers: { Accept: "application/vnd.github+json" },
        signal: AbortSignal.timeout(8000),
      });
      if (!resp.ok) return { ok: false, reason: "network", detail: t("update.http", { status: resp.status }) };
      data = await resp.json();
    }
    if (!Array.isArray(data)) return { ok: false, reason: "parse", detail: notAListDetail(data) };
    const releases = data.filter(isRelease);
    if (data.length > 0 && releases.length === 0) {
      return { ok: false, reason: "parse", detail: t("update.unreadableList") };
    }
    return { ok: true, releases };
  } catch (e) {
    return { ok: false, reason: "network", detail: e instanceof Error ? e.message : String(e) };
  }
}

/** The version the user last dismissed, or null. */
export function getDismissedVersion(): string | null {
  try {
    return localStorage.getItem(DISMISS_KEY);
  } catch {
    return null;
  }
}

/** Persist the dismissed version so the banner won't reappear for it. */
export function dismissVersion(version: string): void {
  useCoreUpdate.setState({ skipped: version });
  try {
    localStorage.setItem(DISMISS_KEY, version);
  } catch {}
}

interface CoreUpdate {
  /** The newer release the last check found, or null. */
  update: UpdateInfo | null;
  /** The version the user skipped, or null. */
  skipped: string | null;
}

/** What is known of an update for Safelight itself, whichever check found it.
 *  The Extensions window offers it beside the extensions' own. */
export const useCoreUpdate = create<CoreUpdate>(() => ({ update: null, skipped: getDismissedVersion() }));

/** The update to point out: none once the user skipped that version. */
export const offeredCoreUpdate = ({ update, skipped }: CoreUpdate): UpdateInfo | null =>
  update && update.version !== skipped ? update : null;

/** Resolve the running app version.
 *  In Electron, reads live from package.json via IPC so version changes in
 *  package.json are reflected without a Vite rebuild.
 *  Falls back to the Vite build-time constant in browser builds. */
export async function resolveCurrentVersion(): Promise<string> {
  try {
    const native = window.safelightNative;
    if (native?.appVersion) return await native.appVersion();
  } catch {}
  return __APP_VERSION__;
}

/** The version of the installed package that started this copy from the temp
 *  folder, when that package is older, or null. */
async function outdatedPackageVersion(): Promise<string | null> {
  try {
    return (await privilegedUpdates()?.outdatedPackage?.()) ?? null;
  } catch {
    return null;
  }
}

/** Whether installing `version` over `current` leaves every project openable. A
 *  newer version reads whatever this one saved. */
const keepsWorkOpenable = (version: string, current: string): boolean =>
  !isNewer(version, current) || opensSavedWork(version);

/** Core check — returns a full `CheckResult` describing every step. */
export async function checkForUpdateFull(
  channel: UpdateChannel = "stable",
  fresh = false,
): Promise<CheckResult> {
  const result = await compareWithLatest(channel, fresh);
  // A check that couldn't read GitHub's answer leaves what an earlier one found.
  if (result.kind !== "network-error" && result.kind !== "parse-error")
    useCoreUpdate.setState({ update: result.kind === "update-available" ? result.info : null });
  return result;
}

async function compareWithLatest(channel: UpdateChannel, fresh: boolean): Promise<CheckResult> {
  const [outcome, runningVersion, outdatedPackage] = await Promise.all([
    fetchReleases(fresh),
    resolveCurrentVersion(),
    outdatedPackageVersion(),
  ]);
  const currentVersion = outdatedPackage ?? runningVersion;

  if (!outcome.ok) {
    return outcome.reason === "parse"
      ? { kind: "parse-error", detail: outcome.detail }
      : { kind: "network-error", detail: outcome.detail };
  }

  // GitHub orders releases by publish date, not version, so a later-published
  // pre-release of an older line must not shadow a newer release.
  const best = outcome.releases
    .filter((r) => !r.draft && matchesChannel(r, channel))
    .reduce<GHRelease | null>(
      (max, r) =>
        max === null || compareSemver(r.tag_name, max.tag_name) > 0 ? r : max,
      null,
    );
  if (!best) return { kind: "no-releases" };

  if (!isSemver(currentVersion)) {
    return { kind: "current-version-unknown", rawVersion: currentVersion };
  }

  const latestVersion = best.tag_name.replace(/^v/, "");
  const info: UpdateInfo = {
    version: latestVersion,
    tag: best.tag_name,
    releasesUrl: best.html_url,
    assetNames: assetNames(best),
    outdatedPackage: outdatedPackage ?? undefined,
  };
  if (isNewer(currentVersion, best.tag_name)) return { kind: "update-available", currentVersion, info };
  if (channel === "stable" && isPrerelease(currentVersion)) {
    return {
      kind: "on-prerelease",
      currentVersion,
      release: info,
      opensSavedWork: keepsWorkOpenable(latestVersion, runningVersion),
    };
  }
  return { kind: "up-to-date", currentVersion, latestVersion };
}

/**
 * Returns all non-draft releases with a version tag, sorted newest-first, for the release history
 * / downgrade UI. Rejects with why when the list can't be fetched or read.
 */
export async function fetchAllReleases(): Promise<ReleaseEntry[]> {
  const [outcome, current] = await Promise.all([fetchReleases(false), resolveCurrentVersion()]);
  if (!outcome.ok) throw new Error(outcome.detail);
  return outcome.releases
    .filter((r) => !r.draft && isSemver(r.tag_name))
    .map((r) => ({
      version: r.tag_name.replace(/^v/, ""),
      tag: r.tag_name,
      releasesUrl: r.html_url,
      body: r.body ?? "",
      prerelease: r.prerelease,
      assetNames: assetNames(r),
      opensSavedWork: keepsWorkOpenable(r.tag_name, current),
    }));
}

/**
 * Trigger an in-app install of the given release tag.
 * Downloads the platform asset via the Electron main-process IPC bridge,
 * runs the installer, then quits. Throws if not in Electron, on error, or for an
 * earlier release that can't open what this version saves.
 */
export const installVersion = (tag: string): Promise<void> => trackDownload(downloadOf(tag), install(tag));

async function install(tag: string): Promise<void> {
  const updates = privilegedUpdates();
  if (!updates) throw new Error("In-app install is only available in the desktop app.");
  if (!keepsWorkOpenable(tag, await resolveCurrentVersion()))
    throw new Error(t("prefs.updates.cantOpen", { release: tag.replace(/^v/, "") }));
  await updates.install(REPO, tag);
}

const downloadOf = (tag: string): string => `${REPO}@${tag}`;

/** Whether the release `tag` is downloading, wherever that was started. */
export const useReleaseDownloading = (tag: string | undefined): boolean =>
  useDownloads((s) => tag !== undefined && s.running.includes(downloadOf(tag)));

/**
 * What the banner can offer for `info` here: an in-app install or its release
 * page. Anything that can't answer falls back to the release page.
 */
export async function updateSupportFor(info: Pick<UpdateInfo, "assetNames">): Promise<UpdateSupport> {
  const support = privilegedUpdates()?.support;
  if (!support) return "release-page";
  try {
    return await support(info.assetNames);
  } catch {
    return "release-page";
  }
}

/**
 * Take `update` the way this copy can: install it, which closes or restarts
 * Safelight on most systems, or open the page that has it. Rejects with why the
 * install failed.
 */
export async function takeUpdate(
  update: Pick<UpdateInfo, "tag" | "releasesUrl" | "assetNames">,
): Promise<"installed" | "opened"> {
  const support = await updateSupportFor(update);
  if (support === "install" || support === "restart") {
    await installVersion(update.tag);
    return "installed";
  }
  if (support === "store") openSnapStore();
  else openUrl(update.releasesUrl);
  return "opened";
}

/** Whether the Microsoft Store updates this copy, which then never looks for a release itself. */
export async function updatedByMicrosoftStore(): Promise<boolean> {
  return (await updateSupportFor({ assetNames: [] })) === "microsoft-store";
}

/**
 * Startup check: returns UpdateInfo only when a newer, un-dismissed release
 * exists. Returns null for every other outcome (silently). `fresh` asks GitHub
 * again rather than the release list kept from an earlier check.
 */
export async function checkForUpdate(
  channel: UpdateChannel = "stable",
  fresh = false,
): Promise<UpdateInfo | null> {
  if (await updatedByMicrosoftStore()) return null;
  const result = await checkForUpdateFull(channel, fresh);
  if (result.kind !== "update-available") return null;
  const { info } = result;
  if (getDismissedVersion() === info.version) return null;
  return info;
}

/** Open a URL in the system browser (works in Electron and plain browser). */
export function openUrl(url: string): void {
  window.open(url, "_blank", "noopener,noreferrer");
}

export const openSnapStore = (): void => openUrl(SNAP_STORE_URL);

/**
 * Manual check: returns the full `CheckResult` so the UI can surface
 * exactly what happened at every step.
 */
export async function checkForUpdateNow(
  _ignored: string,
  channel: UpdateChannel = "stable",
): Promise<CheckResult> {
  return checkForUpdateFull(channel, true);
}
