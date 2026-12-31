// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Safelight moves itself to software rendering when the graphics card fails,
// and stays there for several launches. Without a word in the window that only
// shows as a slow editor, so this says so, why, and how to try the graphics card
// again. Software the user picked in Preferences needs no notice.

import { useEffect, useState } from "react";
import { sentences, useT, type CoreKey } from "@/i18n";
import { detachedModule } from "@/state/detach";
import {
  chooseGraphicsBackend,
  dismissSoftwareNotice,
  readGpuBackend,
  restartSafelight,
  softwareReason,
  useGraphics,
} from "@/state/graphics-store";
import { openReportIssue } from "./report-issue-store";
import { DismissButton } from "./DismissButton";

export function SoftwareRenderingNotice() {
  const t = useT();
  const main = detachedModule() === null;
  const webgl2 = useGraphics((s) => s.webgl2);
  const software = useGraphics((s) => s.software);
  const reason = useGraphics((s) => s.softwareReason);
  const dismissed = useGraphics((s) => s.softwareNoticeDismissed);
  const [problem, setProblem] = useState<CoreKey | null>(null);

  useEffect(() => {
    if (main) void readGpuBackend();
  }, [main]);

  // A missing WebGL2 has its own notice, which says what still works.
  if (!main || software !== true || reason === "chosen" || webgl2 === "no" || dismissed) return null;

  const tryGraphicsCard = () => {
    setProblem(null);
    chooseGraphicsBackend(null).catch((err: unknown) => {
      console.warn("[safelight] couldn't change the graphics backend setting", err);
      setProblem("graphics.changeFailed");
    });
  };

  const restartNow = () => {
    setProblem(null);
    restartSafelight().catch((err: unknown) => {
      console.warn("[safelight] couldn't restart", err);
      setProblem("graphics.restartFailed");
    });
  };

  // `reason` is null once the next launch goes back to the graphics card.
  const text =
    reason === null
      ? t("graphics.software")
      : sentences([softwareReason(t, reason), t("graphics.software.slower")]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="sl-enter-rise mx-4 mb-2 flex max-w-xl self-center items-start gap-3 rounded border border-border bg-surface-2 px-4 py-3 text-[11px] text-text-secondary shadow-(--shadow-overlay)"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="break-words text-text-primary">{text}</p>
        {problem && <p>{t(problem)}</p>}
        <div className="flex flex-wrap gap-2">
          {reason !== null && (
            <button
              onClick={tryGraphicsCard}
              className="rounded border border-border px-2.5 py-1 text-[11px] text-text-primary hover:bg-surface-3"
            >
              {t("graphics.tryCard")}
            </button>
          )}
          {reason === null && (
            <button
              onClick={restartNow}
              className="rounded border border-border px-2.5 py-1 text-[11px] text-text-primary hover:bg-surface-3"
            >
              {t("prefs.rendering.graphicsBackend.restart")}
            </button>
          )}
          <button
            onClick={() => void openReportIssue({ title: "Safelight switched to software rendering" })}
            className="rounded border border-border px-2.5 py-1 text-[11px] text-text-primary hover:bg-surface-3"
          >
            {t("shell.reportIssue")}
          </button>
        </div>
      </div>
      <DismissButton onClick={dismissSoftwareNotice} />
    </div>
  );
}
