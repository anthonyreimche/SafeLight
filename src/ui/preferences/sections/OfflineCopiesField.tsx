// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useEffect, useState } from "react";
import { offlineCopies, removeEveryOfflineCopy } from "@/modules/library/offline-copies";
import { btnCls, Field } from "@/ui/preferences/fields";
import { useT } from "@/i18n";
import { formatBytes } from "./StoredCatalogsField";

/** The space the offline copies of every project take, and their removal: Clear
 *  preview cache leaves them, and the extension that made them may be gone.
 *  Renders nothing while there are none. */
export function OfflineCopiesField() {
  const t = useT();
  const [kept, setKept] = useState({ count: 0, bytes: 0 });
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    let left = false;
    offlineCopies().then(
      ({ count, bytes, elsewhere }) => {
        if (!left) setKept({ count: count + elsewhere.count, bytes: bytes + elsewhere.bytes });
      },
      () => {},
    );
    return () => void (left = true);
  }, []);

  if (kept.count === 0) return null;

  const remove = async () => {
    await removeEveryOfflineCopy();
    setKept({ count: 0, bytes: 0 });
  };

  return (
    <Field label={t("prefs.previews.offlineCopies")} hint={t("prefs.previews.offlineCopies.hint")}>
      <div className="flex items-center gap-1.5">
        <span className="min-w-0 flex-1 text-[11px] text-text-secondary">
          {t("prefs.previews.offlineCopies.size", { count: kept.count, size: formatBytes(kept.bytes) })}
        </span>
        <button className={btnCls} onClick={() => (confirming ? void remove() : setConfirming(true))}>
          {t(confirming ? "prefs.previews.offlineCopies.confirm" : "prefs.previews.offlineCopies.remove")}
        </button>
      </div>
    </Field>
  );
}
