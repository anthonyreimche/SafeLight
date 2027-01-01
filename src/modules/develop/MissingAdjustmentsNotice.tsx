// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Develop's word that the open photo uses adjustments from an essential that
// isn't running, so the photo renders without them. The edit keeps them; the
// notice offers the way back (the extension's page, or turning it on), and a
// dismissed one stays away for the session.

import { create } from "zustand";
import { useT, type CoreKey } from "@/i18n";
import { missingAdjustments } from "@/extensions/essential-params";
import {
  setExtensionEnabled,
  useDisabledExtensions,
  useExternalPluginsSettled,
  useRunningPlugins,
} from "@/extensions/loader";
import { officialExtension } from "@/extensions/official-extensions";
import { useStartFailures, type StartFailure } from "@/extensions/start-failures";
import { useDevelopStore } from "@/state/develop-store";
import { openExtensionsOn } from "@/ui/components/extensions-dialog-store";
import { CanvasNotice, type CanvasNoticeAction } from "@/ui/components/CanvasNotice";

const useDismissed = create<{ ids: string[] }>(() => ({ ids: [] }));

const dismiss = (id: string) => useDismissed.setState((s) => ({ ids: [...s.ids, id] }));

/** Show dismissed notices again (tests). */
export const resetDismissedAdjustments = () => useDismissed.setState({ ids: [] });

export function MissingAdjustmentsNotice() {
  const t = useT();
  const params = useDevelopStore((s) => s.params);
  const asShotTemperature = useDevelopStore((s) => s.asShotTemperature);
  const settled = useExternalPluginsSettled((s) => s.settled);
  const running = useRunningPlugins((s) => s.ids);
  const disabled = useDisabledExtensions((s) => s.ids);
  const dismissed = useDismissed((s) => s.ids);
  const failures = useStartFailures();
  if (!settled) return null;
  const missing = missingAdjustments(params, (id) => running.includes(id), asShotTemperature).filter(
    (e) => !dismissed.includes(e.id),
  );
  return missing.map((e) => {
    const off = disabled.includes(e.id);
    const repo = officialExtension(e.id)?.repo;
    const action: CanvasNoticeAction | undefined = off
      ? {
          label: t("develop.missing.turnOn"),
          // A refused start is recorded as a start failure, which this notice then names.
          run: () =>
            void setExtensionEnabled(e.id, true).catch((error: unknown) =>
              console.warn(`[extensions] ${e.name} didn't start:`, error),
            ),
        }
      : repo
        ? { label: t("dock.viewInExtensions", { extensions: t("shell.extensions") }), run: () => openExtensionsOn(repo) }
        : undefined;
    return (
      <CanvasNotice key={e.id} actions={action ? [action] : undefined} onDismiss={() => dismiss(e.id)}>
        {t(off ? "develop.missing.off" : notRunning(failures[e.id]), { name: e.name })}
      </CanvasNotice>
    );
  });
}

/** Why an essential that is turned on isn't running: an installed one that was
 *  refused or failed to start, else it isn't installed. */
function notRunning(failure: StartFailure | undefined): CoreKey {
  if (!failure) return "develop.missing.notInstalled";
  return failure.reason === "needs app" ? "develop.missing.needsApp" : "develop.missing.notStarted";
}
