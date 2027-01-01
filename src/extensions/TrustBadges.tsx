// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Shared trust chips for the Extensions store — a green "Verified" mark for
// allowlisted repos and a red "Flagged unsafe" mark for banned ones. Kept in
// their own module so the browse list (ExtensionManagerPanel) and the detail
// page (ExtensionDetail) can both use them without a circular import.

import { useT } from "@/i18n";

/** Check chip for extensions on the human-reviewed allowlist. Green when the code
 *  in play matches what was reviewed; amber ("stale") when the current version is
 *  newer than the reviewed version, so the running code is past the review point.
 *  `iconOnly` drops the label (just the ✓/✓*) for tight spots like browse cards. */
export function VerifiedBadge({
  large,
  iconOnly,
  reviewedVersion,
  stale,
}: {
  large?: boolean;
  iconOnly?: boolean;
  reviewedVersion?: string;
  stale?: boolean;
}) {
  const t = useT();
  const color = stale ? "var(--color-label-yellow)" : "var(--color-label-green)";
  const title = stale
    ? reviewedVersion
      ? t("store.verified.stale.tooltipAt", { version: reviewedVersion })
      : t("store.verified.stale.tooltip")
    : reviewedVersion
      ? t("store.verified.tooltipAt", { version: reviewedVersion })
      : t("store.verified.tooltip");
  return (
    <span
      title={title}
      className={`inline-flex shrink-0 items-center gap-0.5 rounded font-medium text-text-primary ${
        iconOnly ? "px-1 py-px text-[10px]" : large ? "px-1.5 py-0.5 text-[10px]" : "px-1 py-px text-[9px]"
      }`}
      style={{ background: `color-mix(in srgb, ${color} 16%, transparent)` }}
    >
      <span style={{ color }}>{iconOnly && stale ? "✓*" : "✓"}</span>
      {!iconOnly && t(stale ? "store.verified.stale" : "store.verified")}
    </span>
  );
}

/** Red chip for banned extensions; `reason` is shown on hover. */
export function FlaggedBadge({ reason, large }: { reason: string; large?: boolean }) {
  const t = useT();
  return (
    <span
      title={reason}
      className={`inline-flex shrink-0 items-center rounded bg-danger font-medium text-on-danger ${
        large ? "px-1.5 py-0.5 text-[10px]" : "px-1 py-px text-[9px]"
      }`}
    >
      {t("store.flagged")}
    </span>
  );
}
