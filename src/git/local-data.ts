// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Taking data an extension keeps on this computer out of the versions a
// project's history saved before it was kept so
// (api.develop.removeLocalPhotoDataFromHistory). Core asks the person itself:
// the saved versions are changed for good.

import { catalogStorage } from "@/catalog/storage";
import { getExtensionName } from "@/extensions/param-registry";
import { t } from "@/i18n";
import { confirmDialog } from "@/ui/components/ConfirmDialog";
import { gitBridge } from "./git-bridge";
import { history, refreshHistoryStatus } from "./history";

export interface LocalDataRemoval {
  /** How many saved versions hold the data, or held it once it is removed. */
  versions: number;
  /** False when no version holds any, and when the person said no. */
  removed: boolean;
}

export async function removeLocalPhotoDataFromHistory(extensionId: string, key: string): Promise<LocalDataRemoval> {
  const fullKey = `${extensionId}.${key}`;
  // Else the next version would take the data in again.
  await catalogStorage().keepPhotoDataLocal?.(fullKey);
  const versions = gitBridge() ? await history.versionsHolding(fullKey) : 0;
  if (versions === 0) return { versions, removed: false };
  const agreed = await confirmDialog({
    title: t("project.historyData.title"),
    message: [
      t("project.historyData.what", { count: versions, extension: getExtensionName(extensionId) }),
      t("project.historyData.undo"),
      t("project.historyData.shared"),
    ].join("\n\n"),
    confirmLabel: t("project.historyData.confirm"),
    variant: "danger",
  });
  if (!agreed) return { versions, removed: false };
  try {
    return { versions: await history.takeOutOfHistory(fullKey), removed: true };
  } finally {
    refreshHistoryStatus();
  }
}
