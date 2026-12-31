// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What the person is asked and told as they go back to an earlier catalogue
// (restore-catalog.ts), or take back having said a folder is a different one
// (kept-match.ts refuseKept).

import { dateTimeText, t } from "@/i18n";
import { alertDialog, confirmDialog } from "@/ui/components/ConfirmDialog";
import { failureText, type FailureTexts } from "./move-back-dialogs";
import type { RestorePlan } from "./restore-catalog";

/** Show what restoring the catalogue of `at` does and ask. */
export function askRestore(name: string, at: number, plan: RestorePlan): Promise<boolean> {
  const { goBack, comeBack, stay, skipped } = plan;
  const what = [
    goBack > 0 && t("dialogs.restore.goBack", { count: goBack }),
    comeBack > 0 && t("dialogs.restore.comeBack", { count: comeBack }),
    stay > 0 && t("dialogs.restore.stay", { count: stay }),
    skipped > 0 && t("dialogs.restore.skipped", { count: skipped }),
  ];
  return confirmDialog({
    title: t("dialogs.restore.title"),
    message: [
      t("dialogs.restore.message", { name, date: dateTimeText(at) }),
      what.filter(Boolean).join("\n"),
      t("dialogs.restore.savedFirst"),
    ].join("\n\n"),
    confirmLabel: t("dialogs.restore.confirm"),
  });
}

/** Say the catalogue holds what the project has now. */
export const tellNothingToRestore = () =>
  alertDialog({ title: t("dialogs.restore.same"), message: t("dialogs.restore.same.message") });

const RESTORE_FAILED: FailureTexts = {
  held: "dialogs.restore.failed.held",
  changed: "dialogs.restore.failed.changed",
  gone: "dialogs.restore.failed.gone",
  unreadable: "dialogs.restore.failed.unreadable",
  saving: "dialogs.restore.failed.saving",
  full: "dialogs.restore.failed.full",
  unwritable: "dialogs.restore.failed.unwritable",
  other: "dialogs.restore.failed.reason",
};

/** Say why the catalogue can't be restored now; false, for the caller to answer. */
export async function tellRestoreRefused(why: "windows" | "saving"): Promise<false> {
  await alertDialog({ title: t("dialogs.restore.failed"), message: t(`dialogs.restore.failed.${why}`) });
  return false;
}

/** Say why a restore failed; false, for the caller to answer. */
export async function tellRestoreFailed(error: unknown): Promise<false> {
  console.error("[project] the earlier catalogue couldn't be restored:", error);
  await alertDialog({ title: t("dialogs.restore.failed"), message: failureText(error, RESTORE_FAILED) });
  return false;
}

export interface SameFolderQuestion {
  /** The folder open now, and where the one the catalogue is for was last opened. */
  path: string;
  last: string;
  /** How many photos the kept catalogue holds, and when it last changed. */
  photos: number;
  changedAt: number;
  /** Whether the open project's catalogue is in its folder, where a move back brings
   *  the two together. */
  inFolder: boolean;
}

/** Ask whether the open folder is the one a catalogue is kept for here after all. */
export function askSameFolder({ path, last, photos, changedAt, inFolder }: SameFolderQuestion): Promise<boolean> {
  return confirmDialog({
    title: t("dialogs.keptFolder.title"),
    message: [
      t("dialogs.sameFolder.message", { path, last, count: photos, date: dateTimeText(changedAt) }),
      t("dialogs.sameFolder.own"),
      ...(inFolder ? [t("dialogs.sameFolder.together")] : []),
    ].join("\n\n"),
    confirmLabel: t("dialogs.keptFolder.same"),
  });
}

/** Say why the answer couldn't be changed; false, for the caller to answer. */
export async function tellSameFolderFailed(error: unknown | "windows"): Promise<false> {
  if (error !== "windows") console.error("[project] the kept catalogue couldn't be taken for this folder:", error);
  const message =
    error === "windows"
      ? t("dialogs.restore.failed.windows")
      : failureText(error, { ...RESTORE_FAILED, unreadable: "dialogs.sameFolder.failed.unreadable" });
  await alertDialog({ title: t("dialogs.sameFolder.failed"), message });
  return false;
}
