// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useT } from "@/i18n";
import { openUrl } from "./update-checker";

const SNAP_STORE_URL = "https://snapcraft.io/safelight";

export function SnapStoreButton({ className }: { className: string }) {
  const t = useT();
  return (
    <button
      onClick={() => openUrl(SNAP_STORE_URL)}
      className={`${className} rounded bg-slider-fill font-medium text-on-accent hover:opacity-90`}
    >
      {t("prefs.updates.openSnapStore")}
    </button>
  );
}
