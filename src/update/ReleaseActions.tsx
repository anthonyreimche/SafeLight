// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What can be done with one of Safelight's releases, in Preferences ▸ Updates
// and on Safelight's own page in the Extensions window.

import { useEffect, useState } from "react";
import type { UpdateSupport } from "@/extensions/types";
import { useT } from "@/i18n";
import { SnapStoreButton } from "./SnapStoreButton";
import {
  installVersion,
  openUrl,
  updateSupportFor,
  useReleaseDownloading,
  type ReleaseEntry,
} from "./update-checker";

type ButtonSize = "small" | "large";

const SIZES: Record<ButtonSize, string> = {
  small: "px-2 py-0.5 text-[10px]",
  large: "px-3 py-1 text-[11px]",
};

function ViewReleaseButton({ url, size }: { url: string; size: ButtonSize }) {
  const t = useT();
  return (
    <button
      onClick={() => openUrl(url)}
      className={`${SIZES[size]} shrink-0 rounded border border-border text-text-primary hover:bg-surface-3`}
    >
      {t("prefs.updates.viewRelease")}
    </button>
  );
}

interface ReleaseActionsProps {
  release: Pick<ReleaseEntry, "tag" | "releasesUrl" | "assetNames">;
  /** The earlier version an install would go back to. */
  goBackTo?: string;
  /** Leaves out the store, which only has the newest version. */
  inHistory?: boolean;
  size?: ButtonSize;
  className?: string;
}

/** View release + Download where this copy can install the release (Update &
 *  restart where it replaces itself), or one Open release page button where
 *  it can't. */
export function ReleaseActions({
  release,
  goBackTo,
  inHistory = false,
  size = "small",
  className = "",
}: ReleaseActionsProps) {
  const t = useT();
  const [support, setSupport] = useState<UpdateSupport | null>(null);
  const [state, setState] = useState<"idle" | "opened" | "error">("idle");
  const [errMsg, setErrMsg] = useState("");
  const downloading = useReleaseDownloading(release.tag);

  const assetKey = release.assetNames.join("\n");
  useEffect(() => {
    let alive = true;
    void updateSupportFor({ assetNames: assetKey ? assetKey.split("\n") : [] }).then((s) => {
      if (alive) setSupport(s);
    });
    return () => {
      alive = false;
    };
  }, [release.tag, assetKey]);

  if (support === "release-page") {
    return (
      <button
        onClick={() => openUrl(release.releasesUrl)}
        className={`${className} ${SIZES[size]} shrink-0 rounded bg-slider-fill font-medium text-on-accent hover:opacity-90`}
      >
        {t("prefs.updates.openReleasePage")}
      </button>
    );
  }

  const status = downloading
    ? t("prefs.updates.downloading")
    : state === "opened"
      ? t(support === "restart" ? "prefs.updates.restarting" : "prefs.updates.openedInInstaller")
      : null;

  return (
    <div className={`${className} flex shrink-0 items-center gap-2`}>
      <ViewReleaseButton url={release.releasesUrl} size={size} />
      {support === "store" && !inHistory && <SnapStoreButton className={`${SIZES[size]} shrink-0`} />}
      {(support === "install" || support === "restart") &&
        (status ? (
          <span className="shrink-0 text-[10px] text-text-muted">{status}</span>
        ) : (
          <div className="flex shrink-0 flex-col items-end gap-0.5">
            <button
              onClick={() => {
                setState("idle");
                setErrMsg("");
                // An installer or disk image quits the app, an AppImage restarts
                // it, and a Linux package resolves with Safelight still open.
                installVersion(release.tag).then(
                  () => setState("opened"),
                  (e: unknown) => {
                    setState("error");
                    setErrMsg(e instanceof Error ? e.message : String(e));
                  },
                );
              }}
              title={goBackTo && t("prefs.updates.goBack.tip")}
              className={`${SIZES[size]} rounded bg-slider-fill font-medium text-on-accent hover:opacity-90`}
            >
              {goBackTo
                ? t("prefs.updates.goBack", { version: goBackTo })
                : support === "restart" ? t("prefs.updates.updateAndRestart") : t("prefs.updates.download")}
            </button>
            {state === "error" && (
              <span className="max-w-[180px] truncate text-[9px] text-danger" title={errMsg}>
                {errMsg}
              </span>
            )}
          </div>
        ))}
    </div>
  );
}

/** A listed release's actions, or that it can't open what this version saved. */
export function ReleaseChoice({
  release,
  size = "small",
  className = "",
  ...actions
}: Omit<ReleaseActionsProps, "release"> & { release: ReleaseEntry }) {
  const t = useT();
  if (release.opensSavedWork)
    return <ReleaseActions release={release} size={size} className={className} {...actions} />;
  return (
    <div className={`${className} flex shrink-0 items-center gap-2`}>
      <span className="text-[10px] text-text-muted" title={t("prefs.updates.cantOpen", { release: release.version })}>
        {t("prefs.updates.cantOpen.short")}
      </span>
      <ViewReleaseButton url={release.releasesUrl} size={size} />
    </div>
  );
}
