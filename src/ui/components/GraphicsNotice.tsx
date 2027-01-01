// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The main window's word that this computer can't start the image engine, and
// what still works. Shown once per session: dismissed, it stays away until the
// next launch. Software rendering is offered only where Safelight picks the
// graphics backend itself, and only while the next launch would still use the
// graphics card.

import { useEffect, useState } from "react";
import { sentences, useT } from "@/i18n";
import { detachedModule } from "@/state/detach";
import {
  dismissGraphicsNotice,
  graphicsUnavailableDetail,
  probeGraphics,
  readGpuBackend,
  restartSafelight,
  trySoftwareRendering,
  useGraphics,
} from "@/state/graphics-store";
import { openReportIssue } from "./report-issue-store";
import { DismissButton } from "./DismissButton";

export function GraphicsNotice() {
  const t = useT();
  const main = detachedModule() === null;
  const webgl2 = useGraphics((s) => s.webgl2);
  const reason = useGraphics((s) => s.reason);
  const software = useGraphics((s) => s.software);
  const nextSoftware = useGraphics((s) => s.nextSoftware);
  const dismissed = useGraphics((s) => s.noticeDismissed);
  const [problem, setProblem] = useState(false);

  useEffect(() => {
    if (main && probeGraphics().webgl2 === "no") void readGpuBackend();
  }, [main]);

  if (!main || webgl2 !== "no" || dismissed) return null;

  const restartNow = () => {
    setProblem(false);
    restartSafelight().catch((err: unknown) => {
      console.warn("[safelight] couldn't restart", err);
      setProblem(true);
    });
  };
  // Software turned on for the next launch, which this one doesn't use yet.
  const restartPending = nextSoftware === true && software === false;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="sl-enter-rise mx-4 mb-2 flex max-w-xl self-center items-start gap-3 rounded border border-danger/40 bg-surface-2 px-4 py-3 text-[11px] text-text-secondary shadow-(--shadow-overlay)"
    >
      <span className="text-danger" aria-hidden="true">
        ⚠
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="break-words text-text-primary" title={graphicsUnavailableDetail(t, reason)}>
          {sentences([t("graphics.unavailable"), t("graphics.stillWorks")])}
        </p>
        {restartPending && <p>{t("graphics.softwarePending")}</p>}
        {problem && <p>{t("graphics.restartFailed")}</p>}
        <div className="flex flex-wrap gap-2">
          {nextSoftware === false && (
            <button
              onClick={() => void trySoftwareRendering()}
              className="rounded border border-border px-2.5 py-1 text-[11px] text-text-primary hover:bg-surface-3"
            >
              {t("graphics.trySoftware")}
            </button>
          )}
          {restartPending && (
            <button
              onClick={restartNow}
              className="rounded border border-border px-2.5 py-1 text-[11px] text-text-primary hover:bg-surface-3"
            >
              {t("prefs.rendering.graphicsBackend.restart")}
            </button>
          )}
          <button
            onClick={() => void openReportIssue({ title: "The image engine (WebGL2) can't start" })}
            className="rounded border border-border px-2.5 py-1 text-[11px] text-text-primary hover:bg-surface-3"
          >
            {t("shell.reportIssue")}
          </button>
        </div>
      </div>
      <DismissButton onClick={dismissGraphicsNotice} />
    </div>
  );
}
