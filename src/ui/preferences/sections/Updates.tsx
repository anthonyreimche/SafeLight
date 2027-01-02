// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useEffect, useState } from "react";
import { updateSettings, useSettings } from "@/state/settings-store";
import {
  checkForUpdateNow,
  fetchAllReleases,
  dismissVersion,
  resolveCurrentVersion,
  updatedByMicrosoftStore,
  useCoreUpdate,
  type CheckResult,
  type ReleaseEntry,
  type UpdateChannel,
} from "@/update/update-checker";
import { ReleaseActions, ReleaseChoice } from "@/update/ReleaseActions";
import { btnCls, Field, OptionRow, ToggleField } from "@/ui/preferences/fields";
import type { PrefSection } from "@/ui/preferences/section-model";
import { isPrerelease } from "@/update/semver";
import { t, useT } from "@/i18n";

function CheckResultBadge({
  result,
  onDismiss,
}: {
  result: CheckResult;
  onDismiss: () => void;
}) {
  const t = useT();
  switch (result.kind) {
    case "network-error":
      return (
        <p className="text-[10px] text-danger">
          {t("prefs.updates.networkError", { detail: result.detail })}
        </p>
      );
    case "parse-error":
      return (
        <p className="text-[10px] text-danger">
          {t("prefs.updates.parseError", { detail: result.detail })}
        </p>
      );
    case "no-releases":
      return (
        <p className="text-[10px] text-text-muted">
          {t("prefs.updates.noReleases")}
        </p>
      );
    case "current-version-unknown":
      return (
        <p className="text-[10px] text-danger">
          {t("prefs.updates.versionUnknown", { version: result.rawVersion })}
        </p>
      );
    case "up-to-date":
      return (
        <p className="text-[10px] text-text-muted">
          {t("prefs.updates.upToDate", { version: result.currentVersion })}
        </p>
      );
    case "on-prerelease":
      return (
        <div className="flex items-center gap-2 rounded border border-border bg-surface-2 px-3 py-2 text-[11px]">
          <span className="text-text-primary">
            {t("prefs.updates.onPrerelease", { version: result.currentVersion })}{" "}
            <span className="text-text-muted">
              {result.opensSavedWork
                ? t("prefs.updates.latestFull", { version: result.release.version })
                : t("prefs.updates.cantOpen", { release: result.release.version })}
            </span>
          </span>
          {result.opensSavedWork && (
            <ReleaseActions release={result.release} goBackTo={result.release.version} className="ml-auto" />
          )}
        </div>
      );
    case "update-available":
      return (
        <div className="flex items-center gap-2 rounded border border-border bg-surface-2 px-3 py-2 text-[11px]">
          <span className="font-medium text-text-primary">
            {t("prefs.updates.available", { version: result.info.version })}
            <span className="ml-1 font-normal text-text-muted">
              {t("prefs.updates.youHave", { version: result.currentVersion })}
            </span>
          </span>
          <ReleaseActions release={result.info} />
          <button
            onClick={() => {
              dismissVersion(result.info.version);
              onDismiss();
            }}
            className="ml-auto text-text-muted hover:text-text-primary"
            title={t("prefs.updates.dismiss")}
            aria-label={t("prefs.updates.dismiss")}
          >
            ×
          </button>
        </div>
      );
  }
}

export function UpdatesSection() {
  const t = useT();
  const checkForUpdates = useSettings((s) => s.checkForUpdates);
  const channel = useSettings((s) => s.updateChannel);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<CheckResult | null>(null);
  const [releases, setReleases] = useState<ReleaseEntry[] | null>(null);
  const [loadingReleases, setLoadingReleases] = useState(false);
  const [releasesError, setReleasesError] = useState<string | null>(null);
  const [byStore, setByStore] = useState(false);

  useEffect(() => {
    let alive = true;
    void updatedByMicrosoftStore().then((is) => {
      if (alive) setByStore(is);
    });
    return () => {
      alive = false;
    };
  }, []);

  const checkNow = async (on: UpdateChannel) => {
    setChecking(true);
    setResult(null);
    const r = await checkForUpdateNow(__APP_VERSION__, on);
    setResult(r);
    setChecking(false);
  };

  const pickChannel = async (picked: UpdateChannel) => {
    updateSettings({ updateChannel: picked });
    setResult(null);
    useCoreUpdate.setState({ update: null }); // found on the other channel
    // Leaving pre-releases while on one: the check offers the way back.
    if (picked === "stable" && isPrerelease(await resolveCurrentVersion())) await checkNow(picked);
  };

  const loadReleases = async () => {
    setLoadingReleases(true);
    setReleasesError(null);
    try {
      setReleases(await fetchAllReleases());
    } catch (e) {
      setReleasesError(e instanceof Error ? e.message : String(e));
    }
    setLoadingReleases(false);
  };

  return (
    <div className="flex flex-col gap-4">
      {byStore ? (
        <p className="text-[11px] text-text-secondary">{t("prefs.updates.byMicrosoftStore")}</p>
      ) : (
        <>
          <ToggleField
            label={t("prefs.updates.checkOnStartup")}
            hint={t("prefs.updates.checkOnStartup.hint")}
            checked={checkForUpdates}
            onChange={(v) => updateSettings({ checkForUpdates: v })}
          />

          <Field
            label={t("prefs.updates.channel")}
            hint={t("prefs.updates.channel.hint")}
          >
            <OptionRow<UpdateChannel>
              value={channel}
              options={[
                { value: "all", label: t("prefs.updates.channel.all") },
                { value: "stable", label: t("prefs.updates.channel.stable") },
              ]}
              onChange={(v) => void pickChannel(v)}
            />
          </Field>

          <div className="border-t border-border-subtle pt-3" />

          <Field label={t("prefs.updates.manualCheck")}>
            <button
              onClick={() => void checkNow(channel)}
              disabled={checking}
              className={btnCls}
            >
              {checking ? t("prefs.updates.checking") : t("prefs.updates.checkNow")}
            </button>
            {result && (
              <div className="mt-2">
                <CheckResultBadge result={result} onDismiss={() => setResult(null)} />
              </div>
            )}
          </Field>
        </>
      )}

      <div className="border-t border-border-subtle pt-3" />

      <Field label={t("prefs.updates.history")}>
        {releases === null && !loadingReleases && (
          <button
            onClick={() => void loadReleases()}
            className={btnCls}
          >
            {t("prefs.updates.loadReleases")}
          </button>
        )}
        {loadingReleases && (
          <span className="text-[10px] text-text-muted">{t("common.loading")}</span>
        )}
        {releasesError && (
          <span className="text-[10px] text-danger">
            {t("prefs.updates.loadFailed", { detail: releasesError })}
          </span>
        )}
        {releases && releases.length > 0 && (
          <div className="mt-1 flex flex-col gap-1">
            {releases.map((r) => (
              <div
                key={r.version}
                className="flex items-center gap-2 rounded border border-border-subtle bg-surface-2 px-3 py-1.5 text-[11px]"
              >
                <span className="font-medium text-text-primary tabular-nums">
                  v{r.version}
                </span>
                {r.prerelease && (
                  <span className="shrink-0 rounded border border-border-subtle px-1.5 py-px text-[9px] uppercase tracking-wider text-text-muted">
                    {t("prefs.updates.prerelease")}
                  </span>
                )}
                {r.body && (
                  <span className="flex-1 truncate text-text-muted" title={r.body}>
                    {r.body.split("\n")[0].replace(/^[#\s*-]+/, "").trim()}
                  </span>
                )}
                <ReleaseChoice release={r} inHistory className="ml-auto" />
              </div>
            ))}
          </div>
        )}
      </Field>

      <p className="text-[10px] leading-relaxed text-text-muted">
        {t("prefs.updates.note")}
      </p>
    </div>
  );
}

export const updatesSection: PrefSection = {
  id: "Updates",
  get label() {
    return t("prefs.section.updates");
  },
  group: "General",
  keywords: [],
  render: () => <UpdatesSection />,
};
