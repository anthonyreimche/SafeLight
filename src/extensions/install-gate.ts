// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What an extension install checks before it downloads: the one-time
// acknowledgement that extensions are third-party code, and whether a pinned
// verified repo has moved past the version a maintainer reviewed. Shared by the
// Extensions store and the welcome setup so the two can never disagree.

import { isVerified, reviewedFor } from "./trust";
import { isNewer } from "@/update/semver";
import { runnableVersion } from "./release-picks";
import { confirmDialog } from "@/ui/components/ConfirmDialog";

// Persisted in localStorage: it's a safety gate, not a tunable preference.
export const RISK_ACK_KEY = "sl_ext_risk_ack_v1";

export const EXTENSION_RISK_NOTICE =
  "Safelight extensions are third-party software — not made, controlled, or " +
  "guaranteed by Safelight. They install from GitHub and run with full access " +
  "to your photos, metadata, edits and files.\n\n" +
  "A “Verified” badge means a maintainer reviewed the code at a point in time. " +
  "It is not a guarantee of safety, and later updates may not be reviewed.\n\n" +
  "Install extensions at your own risk.";

export function hasAckedExtensionRisk(): boolean {
  try {
    return localStorage.getItem(RISK_ACK_KEY) === "1";
  } catch {
    return false;
  }
}

export function setAckedExtensionRisk(): void {
  try {
    localStorage.setItem(RISK_ACK_KEY, "1");
  } catch {}
}

/** The one-time acknowledgement before a first install: true when it was
 *  already given or the person gives it now, which records it. */
export async function confirmExtensionRisk(): Promise<boolean> {
  if (hasAckedExtensionRisk()) return true;
  const ok = await confirmDialog({
    title: "Before installing extensions",
    message: EXTENSION_RISK_NOTICE,
    confirmLabel: "I understand",
  });
  if (ok) setAckedExtensionRisk();
  return ok;
}

/** What an install asks once its review is known: blocked under "Only
 *  verified extensions" (the message), the one-time acknowledgement, and an
 *  explicit yes for code no review covers. True to go ahead, false when the
 *  person said no. `fromFile` is a version whose bytes came from a file rather
 *  than its repo: never covered by a review. Shared by the store and the
 *  versions a workspace keeps, so the two ask alike. */
export async function gateReviewed(
  review: ReviewCheck,
  { label, version, onlyVerified, fromFile = false }: {
    label: string;
    version?: string;
    onlyVerified: boolean;
    fromFile?: boolean;
  },
): Promise<true | false | string> {
  const { verified, reviewedVersion, stale } = review;
  const trusted = verified && !stale && !fromFile;
  if (onlyVerified && !trusted) {
    if (fromFile)
      return `Blocked — “Only verified extensions” is on, and ${label}${version ? ` ${version}` : ""} comes from a file, not its release.`;
    return stale
      ? `Blocked — “Only verified extensions” is on, and the current version is newer than the reviewed version${
          reviewedVersion ? ` (${reviewedVersion})` : ""
        }, so it isn't covered by verification.`
      : "Blocked — “Only verified extensions” is on and this one isn't on the verified allowlist (Preferences ▸ Extensions).";
  }
  // First install ever (verified or not): a one-time acknowledgment that
  // extensions are third-party code Safelight neither controls nor guarantees,
  // and that "verified" is a point-in-time review, not a safety warranty.
  if (!(await confirmExtensionRisk())) return false;
  // Unreviewed (never verified, verified but past the reviewed version, or
  // bytes from a file): it runs with full access, so the person opts in.
  if (trusted) return true;
  return confirmDialog({
    title: "Unreviewed extension",
    message: fromFile
      ? `${label}${version ? ` ${version}` : ""} comes from a file, not from its release, so no review covers it.

` +
        "It runs with full access to your photos, metadata and edits. Only use it if you trust where the file came from."
      : stale
        ? `${label} is verified only up to version ${reviewedVersion}. ` +
          (version
            ? `Version ${version} is newer and has NOT been reviewed. `
            : "The current version is newer and has NOT been reviewed. ") +
          "It runs with full access to your photos, metadata and files."
        : `${label} hasn't been reviewed by Safelight.

` +
          "Installed extensions run with full access to your photos, metadata and " +
          "edits. Only install extensions you trust.",
    confirmLabel: fromFile ? "Use anyway" : "Install anyway",
  });
}

export interface ReviewCheck {
  verified: boolean;
  /** The pinned reviewed version; null for unverified or unpinned repos. */
  reviewedVersion: string | null;
  /** The repo's current version is newer than the reviewed one, so the code an
   *  install would fetch is past the review point. */
  stale: boolean;
  /** False when a pinned repo's current version couldn't be looked up, so
   *  `stale` is unknown rather than false. */
  confirmed: boolean;
}

/** Only pinned entries need the network: their repo's current version is
 *  compared with the reviewed one. A failed lookup leaves `confirmed` false:
 *  the store still installs (best-effort, as it always was), while the welcome
 *  setup, which installs unattended, skips. With `targetVersion` (a version
 *  chosen in the store) that version is judged directly, without a lookup. */
export async function checkReview(
  repo: string | null,
  targetVersion?: string,
): Promise<ReviewCheck> {
  const verified = !!repo && isVerified(repo);
  const reviewedVersion = verified ? (reviewedFor(repo)?.version ?? null) : null;
  let stale = false;
  let confirmed = true;
  if (repo && reviewedVersion && targetVersion) {
    stale = isNewer(reviewedVersion, targetVersion);
  } else if (repo && reviewedVersion) {
    try {
      const remote = await window.safelightNative?.plugins?.remoteManifest?.(repo);
      const latest = remote ? (runnableVersion(remote, __APP_VERSION__) ?? remote.version) : undefined;
      if (!latest) confirmed = false;
      else if (isNewer(reviewedVersion, latest)) stale = true;
    } catch {
      confirmed = false;
    }
  }
  return { verified, reviewedVersion, stale, confirmed };
}
