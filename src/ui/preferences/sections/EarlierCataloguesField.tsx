// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useEffect, useRef, useState } from "react";
import { fsErrorText, unended } from "@/project/fs-errors";
import { nativeFs } from "@/project/native-fs";
import { earlierCatalogues, restoreEarlierCatalogue, useProjectStore } from "@/project/project-store";
import { deleteSavedCopy, type SavedCopy } from "@/project/saved-catalogs";
import { btnCls, Field, useFieldVisible } from "@/ui/preferences/fields";
import { dateTimeText, useLanguage, useT } from "@/i18n";
import { formatBytes } from "./StoredCatalogsField";

const disabledCls = `${btnCls} disabled:cursor-default disabled:opacity-45`;

/** The catalogues Safelight saved for the open project (saved-catalogs.ts), to go
 *  back to one or delete it. Each is a whole catalogue to read, so they are listed
 *  when asked for. Renders nothing with no project open. */
export function EarlierCataloguesField() {
  const t = useT();
  const language = useLanguage();
  const root = useProjectStore((p) => p.root);
  const label = t("prefs.previews.earlier");
  const tooltip = t("prefs.previews.earlier.show.tooltip");
  const visible = useFieldVisible(label, tooltip);
  const [list, setList] = useState<SavedCopy[] | "reading" | { failed: string } | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notDeleted, setNotDeleted] = useState<string | null>(null);
  // The latest reading of the list; one of another project, or begun before it, is stale.
  const reading = useRef(0);

  useEffect(() => {
    setList(null);
    setConfirming(null);
    return () => void reading.current++;
  }, [root]);

  if (!visible || !root) return null;

  const read = async () => {
    const mine = ++reading.current;
    const answer = await earlierCatalogues().catch((error: unknown) => ({
      failed: unended(fsErrorText(error, { op: "read" })),
    }));
    if (mine === reading.current) setList(answer);
  };
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setNotDeleted(null);
    try {
      await work();
    } finally {
      setBusy(false);
      setConfirming(null);
      await read();
    }
  };
  const remove = async (copy: SavedCopy) => {
    const fs = nativeFs();
    if (fs) await deleteSavedCopy(fs, copy).catch((error: unknown) => setNotDeleted(unended(fsErrorText(error))));
  };
  const about = (copy: SavedCopy) =>
    [
      formatBytes(copy.bytes),
      copy.photos !== null && t("prefs.previews.storedCatalogues.photos", { count: copy.photos }),
      copy.state === "damaged" && t("prefs.previews.earlier.unusable"),
      copy.state === "tooNew" && t("prefs.previews.earlier.tooNew"),
    ]
      .filter(Boolean)
      .join(" · ");

  return (
    <Field label={label}>
      {list === null ? (
        <button
          className={btnCls}
          title={tooltip}
          onClick={() => {
            setList("reading");
            void read();
          }}
        >
          {t("prefs.previews.earlier.show")}
        </button>
      ) : (
        <div className="flex flex-col gap-1">
          {list === "reading" ? (
            <span className="text-[10px] text-text-muted">{t("prefs.previews.earlier.reading")}</span>
          ) : "failed" in list ? (
            <span className="text-[10px] text-danger">{t("prefs.previews.earlier.failed", { reason: list.failed })}</span>
          ) : list.length === 0 ? (
            <span className="text-[10px] text-text-muted">{t("prefs.previews.earlier.none")}</span>
          ) : (
            list.map((copy) => (
              <div key={copy.path} className="flex items-center gap-1.5 rounded bg-surface-2 px-2 py-1">
                <div className="min-w-0 flex-1" title={t(`prefs.previews.earlier.${copy.why}.tooltip`)}>
                  <div className="truncate text-[11px] text-text-secondary">{dateTimeText(copy.at, language)}</div>
                  <div className="text-[10px] text-text-muted">{t(`prefs.previews.earlier.${copy.why}`)}</div>
                  <div className="text-[10px] text-text-muted">{about(copy)}</div>
                </div>
                {copy.state === "ok" && (
                  <button
                    className={disabledCls}
                    disabled={busy}
                    title={t("prefs.previews.earlier.restoreIt.tooltip")}
                    onClick={() => void run(() => restoreEarlierCatalogue(copy))}
                  >
                    {t("prefs.previews.earlier.restoreIt")}
                  </button>
                )}
                {copy.deletable &&
                  (confirming === copy.path ? (
                    <>
                      <button className={disabledCls} disabled={busy} onClick={() => void run(() => remove(copy))}>
                        {t("prefs.previews.storedCatalogues.confirmDelete")}
                      </button>
                      <button className={btnCls} onClick={() => setConfirming(null)}>
                        {t("common.cancel")}
                      </button>
                    </>
                  ) : (
                    <button
                      className={disabledCls}
                      disabled={busy}
                      title={t("prefs.previews.earlier.delete.tooltip")}
                      onClick={() => setConfirming(copy.path)}
                    >
                      {t("common.delete")}
                    </button>
                  ))}
              </div>
            ))
          )}
          {notDeleted !== null && (
            <span className="text-[10px] text-danger">
              {t("prefs.previews.earlier.deleteFailed", { reason: notDeleted })}
            </span>
          )}
        </div>
      )}
    </Field>
  );
}
