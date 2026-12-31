// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useState, type Dispatch, type SetStateAction } from "react";
import { updateSettings, useSettings, type PreviewSource } from "@/state/settings-store";
import { useCatalogStore } from "@/state/catalog-store";
import { clearRawCache } from "@/raw/raw-cache";
import { isSourceRoot } from "@/project/library-sources";
import { isNativeFS, nativeFs } from "@/project/native-fs";
import { projectPassSignal, useProjectStore } from "@/project/project-store";
import {
  EAGER_CACHE_LIMIT,
  preDecodeRawsForCache,
  rebuildThumbnails,
} from "@/modules/library/import-photos";
import { btnCls, Field, inputCls, labelCls, OptionRow, ToggleField } from "@/ui/preferences/fields";
import type { PrefSection } from "@/ui/preferences/section-model";
import { DifferentFolderAnswers, useDifferentFolderAnswers } from "./DifferentFolderAnswers";
import { EarlierCataloguesField } from "./EarlierCataloguesField";
import { OfflineCopiesField } from "./OfflineCopiesField";
import { StoredCatalogsField } from "./StoredCatalogsField";
import { t, useT, type Translate } from "@/i18n";

// Cache-mode tri-state derived from two booleans: caching off, or on with/without
// the eager full-catalogue prefetch. Stored as two flags so existing settings
// migrate for free (rawCacheEnabled stays meaningful; prefetch defaults on).
type CacheMode = "eager" | "ondemand" | "off";

// A Previews pass the user started: how far it got, and whether leaving the
// project (opening another, or closing it) stopped it before the end. It shows
// as stopped at once: the work already under way may take minutes to finish,
// and what it reports after the stop is ignored.
interface PassProgress {
  done: number;
  total: number;
  stopped?: boolean;
  /** Previews of a library source's photos forgotten, for the grid to download
   *  again as they come into view, instead of rebuilt. */
  refetched?: number;
}

// failed: how many cached previews could not be cleared; null when the cache
// could not be reached at all.
interface ClearOutcome {
  failed: number | null;
}

const clearFailureNote = (translate: Translate, failed: number | null): string =>
  failed === null
    ? translate("prefs.previews.clearFailed")
    : translate("prefs.previews.clearFailedSome", { count: failed });

const passRunning = (p: PassProgress | null): boolean =>
  p !== null && !p.stopped && p.done < p.total;

// A run that had already reached its end stays finished.
const stoppedEarly = (p: PassProgress | null): PassProgress | null =>
  p && p.done < p.total ? { ...p, stopped: true } : p;

/** The progress callback for a pass on the open project: it shows the pass as
 *  stopped as soon as `signal` aborts, and takes no report after that. */
function passProgress(
  show: Dispatch<SetStateAction<PassProgress | null>>,
  signal: AbortSignal | undefined,
): (done: number, total: number) => void {
  signal?.addEventListener("abort", () => show(stoppedEarly), { once: true });
  return (done, total) => {
    if (!signal?.aborted) show({ done, total });
  };
}

export function PreviewsSection() {
  const t = useT();
  const s = useSettings();
  const kept = useProjectStore((p) => p.keptOnThisComputer);
  const moveBack = useProjectStore((p) => p.moveCatalogueToFolder);
  const fromSource = useProjectStore((p) => isSourceRoot(p.root));
  const answers = useDifferentFolderAnswers();
  const cacheMode: CacheMode = !s.rawCacheEnabled
    ? "off"
    : s.rawCachePrefetch
      ? "eager"
      : "ondemand";

  const [cleared, setCleared] = useState<ClearOutcome | null>(null);
  const [rebuild, setRebuild] = useState<PassProgress | null>(null);
  const rebuilding = passRunning(rebuild);
  const handleRebuild = () => {
    const photos = useCatalogStore.getState().photos;
    if (photos.length === 0 || rebuilding) return;
    setRebuild({ done: 0, total: photos.length });
    const signal = projectPassSignal();
    void rebuildThumbnails(
      photos,
      passProgress(setRebuild, signal),
      (p, change) => useCatalogStore.getState().mergeRebuiltPhoto(p.id, change),
      signal,
    ).then(({ refetched }) => {
      if (refetched > 0 && !signal?.aborted) setRebuild((p) => (p ? { ...p, refetched } : p));
    });
  };

  const [cacheAll, setCacheAll] = useState<PassProgress | null>(null);
  const cachingAll = passRunning(cacheAll);
  const handleCacheAll = () => {
    const photos = useCatalogStore.getState().photos;
    if (photos.length === 0 || cachingAll || !s.rawCacheEnabled) return;
    setCacheAll({ done: 0, total: 1 }); // placeholder until the real count lands
    const signal = projectPassSignal();
    void preDecodeRawsForCache(photos, {
      force: true,
      onProgress: passProgress(setCacheAll, signal),
      signal,
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <Field
        label={t("prefs.previews.source")}
        hint={t("prefs.previews.source.hint")}
      >
        <OptionRow
          value={s.previewSource}
          options={[
            { value: "auto", label: t("prefs.previews.source.auto") },
            { value: "embedded", label: t("prefs.previews.source.embedded") },
            { value: "rendered", label: t("prefs.previews.source.rendered") },
          ]}
          onChange={(v) => updateSettings({ previewSource: v as PreviewSource })}
        />
      </Field>
      <Field
        label={t("prefs.previews.quality")}
        hint={t("prefs.previews.quality.hint")}
      >
        <OptionRow
          value={s.thumbMaxEdge}
          options={[
            { value: 320, label: t("prefs.previews.quality.fast") },
            { value: 640, label: t("prefs.previews.quality.balanced") },
            { value: 960, label: t("prefs.previews.quality.sharp") },
          ]}
          onChange={(v) =>
            updateSettings({ thumbMaxEdge: v as 320 | 640 | 960 })
          }
        />
      </Field>
      <ToggleField
        label={t("prefs.previews.storeOnDisk")}
        hint={t("prefs.previews.storeOnDisk.hint")}
        checked={s.persistPreviews}
        onChange={(v) => updateSettings({ persistPreviews: v })}
      />
      <Field
        label={t("prefs.previews.gridThumbnails")}
        hint={t("prefs.previews.gridThumbnails.hint")}
      >
        <button onClick={handleRebuild} disabled={rebuilding} className={btnCls}>
          {rebuilding ? t("prefs.previews.rebuilding") : t("prefs.previews.rebuild")}
        </button>
        {rebuild !== null && (
          <span className="ml-2 text-[10px] text-text-muted">
            {rebuild.stopped
              ? t("prefs.previews.stopped")
              : rebuilding
                ? `${rebuild.done} / ${rebuild.total}`
                : rebuild.refetched
                  ? t("prefs.previews.refetched", { count: rebuild.refetched })
                  : t("prefs.previews.rebuilt", { count: rebuild.total })}
          </span>
        )}
      </Field>

      <div className="border-t border-border-subtle pt-3">
        <div className={labelCls}>{t("prefs.previews.developCache")}</div>
      </div>
      <Field
        label={t("prefs.previews.rawCache")}
        hint={t("prefs.previews.rawCache.hint", { limit: EAGER_CACHE_LIMIT.toLocaleString() })}
      >
        <OptionRow
          value={cacheMode}
          options={[
            { value: "eager", label: t("prefs.previews.rawCache.all") },
            { value: "ondemand", label: t("prefs.previews.rawCache.asNeeded") },
            { value: "off", label: t("common.off") },
          ]}
          onChange={(v) => {
            if (v === "off") updateSettings({ rawCacheEnabled: false });
            else
              updateSettings({
                rawCacheEnabled: true,
                rawCachePrefetch: v === "eager",
              });
          }}
        />
      </Field>
      <Field
        label={t("prefs.previews.cacheResolution")}
        hint={t("prefs.previews.cacheResolution.hint")}
      >
        <OptionRow
          value={s.rawCacheMaxEdge}
          options={[
            { value: 2048, label: "2048 px" },
            { value: 3072, label: "3072 px" },
            { value: 4096, label: "4096 px" },
          ]}
          onChange={(v) =>
            updateSettings({ rawCacheMaxEdge: v as 2048 | 3072 | 4096 })
          }
        />
      </Field>
      <Field
        label={t("prefs.previews.cacheStorage")}
        hint={t("prefs.previews.cacheStorage.hint")}
      >
        <div className="flex items-center gap-1.5">
          <button
            onClick={handleCacheAll}
            disabled={cachingAll || !s.rawCacheEnabled}
            className={btnCls}
          >
            {cachingAll ? t("prefs.previews.caching") : t("prefs.previews.cacheAllNow")}
          </button>
          <button
            onClick={() => {
              setCleared(null);
              void clearRawCache().then(
                ({ failed }) => setCleared({ failed }),
                () => setCleared({ failed: null }),
              );
            }}
            className={btnCls}
          >
            {t("prefs.previews.clearCache")}
          </button>
        </div>
        {cacheAll !== null && (
          <span className="ml-2 text-[10px] text-text-muted">
            {cacheAll.stopped
              ? t("prefs.previews.stopped")
              : cachingAll
                ? `${cacheAll.done} / ${cacheAll.total}`
                : cacheAll.total === 0
                  ? t("prefs.previews.alreadyCached")
                  : t("prefs.previews.cached", { count: cacheAll.total })}
          </span>
        )}
        {cleared !== null &&
          (cleared.failed === 0 ? (
            <span className="ml-2 text-[10px] text-text-muted">{t("prefs.previews.cleared")}</span>
          ) : (
            <span className="ml-2 text-[10px] text-danger">{clearFailureNote(t, cleared.failed)}</span>
          ))}
      </Field>

      {isNativeFS() && <OfflineCopiesField />}

      {isNativeFS() && (
        <>
          <div className="border-t border-border-subtle pt-3">
            <div className={labelCls}>{t("prefs.previews.catalogueStorage")}</div>
          </div>
          {kept && (
            <Field label={t("prefs.previews.catalogueLocation")}>
              <div
                className="text-[11px] text-text-secondary"
                title={t("prefs.previews.keptHere.tooltip")}
              >
                {t("prefs.previews.keptHere")}
              </div>
              {!fromSource && (
                <button
                  className={`${btnCls} mt-1.5`}
                  title={t("prefs.previews.moveBack.tooltip")}
                  onClick={() => void moveBack()}
                >
                  {t("prefs.previews.moveBack")}
                </button>
              )}
            </Field>
          )}
          {answers.length > 0 && (
            <Field label={t("prefs.previews.catalogueLocation")}>
              <DifferentFolderAnswers answers={answers} />
            </Field>
          )}
          <Field
            label={kept || answers.length > 0 ? t("prefs.previews.catalogueLocation.newFolders") : t("prefs.previews.catalogueLocation")}
            hint={t("prefs.previews.catalogueLocation.hint")}
          >
            <OptionRow
              value={s.catalogLocation}
              options={[
                { value: "in-folder", label: t("prefs.previews.catalogueLocation.inFolder") },
                { value: "external", label: t("prefs.previews.catalogueLocation.separate") },
              ]}
              onChange={(v) =>
                updateSettings({ catalogLocation: v as "in-folder" | "external" })
              }
            />
          </Field>
          <Field
            label={t("prefs.previews.separateLocation")}
            hint={t("prefs.previews.separateLocation.hint")}
          >
            <div className="flex items-center gap-1.5">
              <span
                className="min-w-0 flex-1 truncate rounded bg-surface-2 px-2 py-1 text-[11px] text-text-secondary"
                title={s.externalCatalogDir || undefined}
              >
                {s.externalCatalogDir || t("prefs.previews.separateLocation.default")}
              </span>
              <button
                onClick={() => {
                  void nativeFs()
                    ?.pickDirectory()
                    .then((dir) => {
                      if (dir) updateSettings({ externalCatalogDir: dir });
                    });
                }}
                className={btnCls}
              >
                {t("prefs.previews.chooseFolder")}
              </button>
              {s.externalCatalogDir && (
                <button
                  onClick={() => updateSettings({ externalCatalogDir: "" })}
                  className={btnCls}
                >
                  {t("prefs.previews.useDefault")}
                </button>
              )}
            </div>
          </Field>
          <EarlierCataloguesField />
          <StoredCatalogsField />
          <ProjectHistoryFields />
        </>
      )}
    </div>
  );
}

/** Who a project's history says made its commits, and when it commits by itself. */
function ProjectHistoryFields() {
  const t = useT();
  const s = useSettings();
  return (
    <>
      <div className="border-t border-border-subtle pt-3">
        <div className={labelCls}>{t("prefs.previews.history")}</div>
      </div>
      <Field label={t("prefs.previews.history.name")}>
        <input
          type="text"
          aria-label={t("prefs.previews.history.name")}
          title={t("prefs.previews.history.name.tooltip")}
          value={s.personName}
          onChange={(e) => updateSettings({ personName: e.target.value })}
          onBlur={(e) => updateSettings({ personName: e.target.value.trim() })}
          spellCheck={false}
          className={inputCls}
        />
      </Field>
      <Field label={t("prefs.previews.history.email")}>
        <input
          type="email"
          aria-label={t("prefs.previews.history.email")}
          title={t("prefs.previews.history.email.tooltip")}
          value={s.personEmail}
          onChange={(e) => updateSettings({ personEmail: e.target.value })}
          onBlur={(e) => updateSettings({ personEmail: e.target.value.trim() })}
          spellCheck={false}
          className={inputCls}
        />
      </Field>
      <ToggleField
        label={t("prefs.previews.history.onClose")}
        hint={t("prefs.previews.history.onClose.hint")}
        checked={s.historyCommitOnClose}
        onChange={(v) => updateSettings({ historyCommitOnClose: v })}
      />
      <ToggleField
        label={t("prefs.previews.history.beforeBatch")}
        hint={t("prefs.previews.history.beforeBatch.hint")}
        checked={s.historyCommitBeforeBatch}
        onChange={(v) => updateSettings({ historyCommitBeforeBatch: v })}
      />
      <Field label={t("prefs.previews.history.dataFileLimit")} hint={t("prefs.previews.history.dataFileLimit.hint")}>
        <OptionRow
          value={s.historyDataFileLimitMB}
          options={[
            { value: 2, label: "2 MB" },
            { value: 8, label: "8 MB" },
            { value: 32, label: "32 MB" },
            { value: 128, label: "128 MB" },
          ]}
          onChange={(v) => updateSettings({ historyDataFileLimitMB: Number(v) })}
        />
      </Field>
    </>
  );
}

export const previewsSection: PrefSection = {
  id: "Previews",
  get label() {
    return t("prefs.section.previews");
  },
  group: "General",
  keywords: [
    "Embedded JPEG",
    "Rebuild thumbnails",
    "Clear preview cache",
    "catalogue storage",
    "read-only",
    "memory card",
    "sd card",
    "ssd",
    "reclaim disk",
    "orphaned catalogue",
    "catalog storage",
    "catalog location",
    "stored catalogs",
    "orphaned catalog",
    "restore catalogue",
    "restore catalog",
    "backup",
    "different folder",
    "same folder",
    "history",
    "git",
    "snapshot",
    "author",
    "your name",
  ],
  render: () => <PreviewsSection />,
};
