// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useProjectStore } from "@/project/project-store";
import { t } from "@/i18n";
import { confirmDialog } from "./ConfirmDialog";

/** Close the project for the welcome screen. Closing keeps every edit; only an
 *  import still running is cut short, so that asks first. */
export async function leaveProject(): Promise<void> {
  const { opening, importDone, importTotal } = useProjectStore.getState();
  if (opening || importDone < importTotal) {
    const confirmed = await confirmDialog({
      title: t("shell.closeProject.title"),
      message: t("shell.closeProject.message"),
      confirmLabel: t("shell.closeProject.title"),
      cancelLabel: t("shell.closeProject.keepWorking"),
    });
    if (!confirmed) return;
  }
  useProjectStore.getState().closeProject();
}
