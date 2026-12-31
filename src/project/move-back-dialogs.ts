// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What the person is asked and told as a catalogue kept on this computer moves back
// to its folder (move-back.ts).

import { t } from "@/i18n";
import type { CoreKey } from "@/i18n/catalogue";
import { workerKept } from "@/raw/cache-bridge";
import { alertDialog, choiceDialog } from "@/ui/components/ConfirmDialog";
import type { MergeSide, SideChanges } from "./catalog-merge";
import { CatalogSwapError } from "./catalog-swap";
import { failureReason } from "./catalog-errors";
import { fsErrorText, unended } from "./fs-errors";
import type { MoveBackPlan } from "./move-back";

/** How many of the photos both sides changed are named. */
const NAMED = 5;

const separator = () => t("dialogs.report.listSeparator");

/** "3 photos edited, 1 photo added", or null for no change. */
function changesText({ edited, added, removed }: SideChanges): string | null {
  const parts = [
    edited > 0 && t("dialogs.moveBack.edited", { count: edited }),
    added > 0 && t("dialogs.moveBack.added", { count: added }),
    removed > 0 && t("dialogs.moveBack.removed", { count: removed }),
  ].filter((part) => part !== false);
  return parts.length > 0 ? parts.join(separator()) : null;
}

/** Show what the move brings together and ask. Whose change stays where both
 *  changed the same thing, or null when they said no. */
export async function askMoveBack(
  name: string,
  { merge, folderDamaged }: MoveBackPlan,
): Promise<MergeSide | null> {
  const here = changesText(merge.here);
  const folder = changesText(merge.folder);
  const { clashes } = merge;
  const copies = await workerKept().then((kept) => kept.here.length, () => 0);
  const names = clashes.slice(0, NAMED);
  if (clashes.length > NAMED) names.push(t("dialogs.moveBack.more", { count: clashes.length - NAMED }));

  const paragraphs = [
    t("dialogs.moveBack.message", { name }),
    here ? t("dialogs.moveBack.here", { changes: here }) : t("dialogs.moveBack.hereNone"),
    folder && t("dialogs.moveBack.folder", { changes: folder }),
    folderDamaged && t("dialogs.moveBack.damaged"),
    clashes.length > 0
      ? t("dialogs.moveBack.clash", { count: clashes.length, names: names.join(separator()) })
      : folder && t("dialogs.moveBack.noClash"),
    copies > 0 && t("dialogs.moveBack.copies", { count: copies }),
    t("dialogs.moveBack.backups"),
  ];
  return choiceDialog<MergeSide>({
    title: t("dialogs.moveBack.title"),
    message: paragraphs.filter(Boolean).join("\n\n"),
    choices:
      clashes.length > 0
        ? [
            { value: "folder", label: t("dialogs.moveBack.preferFolder") },
            { value: "here", label: t("dialogs.moveBack.preferHere") },
          ]
        : [{ value: "here", label: t("dialogs.moveBack.confirm") }],
  });
}

/** Say why the catalogue can't be moved now; false, for the caller to answer. */
export async function tellMoveBackRefused(why: "away" | "windows"): Promise<false> {
  await alertDialog({ title: t("dialogs.moveBack.failed"), message: t(`dialogs.moveBack.failed.${why}`) });
  return false;
}

/** Say why a move failed; false, for the caller to answer. */
export async function tellMoveBackFailed(error: unknown): Promise<false> {
  console.error("[project] the catalogue couldn't be moved back to its folder:", error);
  await alertDialog({ title: t("dialogs.moveBack.failed"), message: failureText(error) });
  return false;
}

/** What a failed change of the project's catalogue is worded as, by why it failed.
 *  `other` takes the {reason}, and `held` the {host}. */
export type FailureTexts = Record<CatalogSwapError["reason"] | "full" | "unwritable" | "other", CoreKey>;

const MOVE_FAILED: FailureTexts = {
  held: "dialogs.moveBack.failed.held",
  changed: "dialogs.moveBack.failed.changed",
  gone: "dialogs.moveBack.failed.gone",
  unreadable: "dialogs.moveBack.failed.reason",
  saving: "dialogs.moveBack.failed.reason",
  full: "dialogs.moveBack.failed.full",
  unwritable: "dialogs.moveBack.failed.unwritable",
  other: "dialogs.moveBack.failed.reason",
};

/** Why `error` stopped a change of the project's catalogue, in the words of `texts`. */
export function failureText(error: unknown, texts: FailureTexts = MOVE_FAILED): string {
  if (error instanceof CatalogSwapError) {
    const { reason, heldBy } = error;
    return t(texts[reason], { host: heldBy?.host || "?", reason: t("project.error.moveUnreadable") });
  }
  const reason = failureReason(error);
  if (reason === "ENOSPC") return t(texts.full);
  if (["EROFS", "EACCES", "EPERM", "EBUSY"].includes(reason)) return t(texts.unwritable);
  if (["ENOENT", "ENODEV", "EIO", "ENOTCONN", "ESTALE"].includes(reason)) return t(texts.gone);
  return t(texts.other, { reason: unended(fsErrorText(error)) });
}
