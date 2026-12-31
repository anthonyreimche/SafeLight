// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What the person is asked and told as a catalogue kept on this computer moves back
// to its folder (move-back.ts).

import { t } from "@/i18n";
import { workerKept } from "@/raw/cache-bridge";
import { alertDialog, choiceDialog } from "@/ui/components/ConfirmDialog";
import type { MergeSide, SideChanges } from "./catalog-merge";
import { failureReason } from "./catalog-errors";
import { fsErrorText, unended } from "./fs-errors";
import { MoveBackError, type MoveBackPlan } from "./move-back";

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

function failureText(error: unknown): string {
  if (error instanceof MoveBackError && error.reason === "held")
    return t("dialogs.moveBack.failed.held", { host: error.heldBy?.host || "?" });
  if (error instanceof MoveBackError && error.reason === "changed") return t("dialogs.moveBack.failed.changed");
  if (error instanceof MoveBackError && error.reason === "gone") return t("dialogs.moveBack.failed.gone");
  if (error instanceof MoveBackError && error.reason === "unreadable")
    return t("dialogs.moveBack.failed.reason", { reason: t("project.error.moveUnreadable") });
  const reason = failureReason(error);
  if (reason === "ENOSPC") return t("dialogs.moveBack.failed.full");
  if (["EROFS", "EACCES", "EPERM", "EBUSY"].includes(reason)) return t("dialogs.moveBack.failed.unwritable");
  if (["ENOENT", "ENODEV", "EIO", "ENOTCONN", "ESTALE"].includes(reason)) return t("dialogs.moveBack.failed.gone");
  return t("dialogs.moveBack.failed.reason", { reason: unended(fsErrorText(error)) });
}
