// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The Versions list under a saved layout: whether it keeps its extensions'
// versions (Off / Record / Lock) and what it recorded, each with what that
// means on this computer. Explanations are tooltips.

import { useEffect, useState } from "react";
import type { ExtensionManifest, WorkspaceLockMode } from "@/extensions/types";
import { useT, type CoreKey, type Translate } from "@/i18n";
import { extensionsPlace } from "@/extensions/install-gate";
import { moduleEntry } from "@/extensions/registry";
import { setWorkspaceLockMode, useUserLayouts, workspaceLock } from "@/extensions/dock";
import { useSettings } from "@/state/settings-store";
import { SegmentedControl } from "@/extensions/ui-kit";
import { entryStatus, type EntryStatus } from "@/workspace/lock-status";
import { bannedReasonIn, useTrust } from "@/extensions/trust";

const MODES: { value: WorkspaceLockMode; label: CoreKey; title: CoreKey }[] = [
  { value: "off", label: "common.off", title: "workspace.versions.off.tooltip" },
  { value: "record", label: "workspace.versions.record", title: "workspace.versions.record.tooltip" },
  { value: "lock", label: "workspace.versions.lock", title: "workspace.versions.lock.tooltip" },
];

function describe(
  t: Translate,
  status: EntryStatus,
  version: string,
  locking: boolean,
): { text: string; title: string } {
  switch (status.kind) {
    case "same":
      return { text: t("workspace.status.same"), title: t("workspace.status.same.tooltip", { version }) };
    case "differs": {
      const { installed } = status;
      return {
        text: t("workspace.status.differs", { installed }),
        title: locking
          ? t("workspace.status.differs.locking", { version, installed })
          : t("workspace.status.differs.tooltip", { installed }),
      };
    }
    case "missing":
      return {
        text: t("workspace.status.missing"),
        title: locking ? t("workspace.status.missing.locking", { version }) : t("workspace.status.missing.tooltip"),
      };
    case "outOfScope":
      return {
        text: t("workspace.status.outOfScope"),
        title: t("workspace.status.outOfScope.tooltip", {
          place: extensionsPlace(t),
          setting: t("prefs.extensions.workspaceScope"),
        }),
      };
    case "blocked":
      return { text: status.short, title: status.reason };
  }
}

export function WorkspaceLockEditor({ layoutId }: { layoutId: string }) {
  const t = useT();
  const layout = useUserLayouts((s) => moduleEntry(s.layouts, layoutId));
  const scope = useSettings((s) => s.workspaceLockScope);
  const trust = useTrust((s) => s.list);
  const [installed, setInstalled] = useState<ExtensionManifest[]>([]);

  useEffect(() => {
    let live = true;
    window.safelightNative?.plugins
      .list()
      .then((list) => {
        if (live) setInstalled(list);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  if (!layout) return null;
  const lock = workspaceLock(layout);
  const entries = Object.entries(lock.extensions).sort((a, b) => a[1].name.localeCompare(b[1].name));
  const installedVersion = (id: string) => installed.find((m) => m.id === id)?.version ?? null;

  return (
    <div className="flex flex-col gap-1.5 bg-surface-1 px-2 py-2">
      <SegmentedControl
        size="sm"
        ariaLabel={t("workspace.versions")}
        value={lock.mode}
        options={MODES.map((m) => ({ value: m.value, label: t(m.label), title: t(m.title) }))}
        onChange={(mode) => {
          const picked = MODES.find((m) => m.value === mode);
          if (picked) void setWorkspaceLockMode(layoutId, picked.value);
        }}
      />
      {lock.mode !== "off" &&
        (entries.length === 0 ? (
          <div
            className="px-1 py-1 text-[11px] text-text-muted"
            title={t("workspace.versions.none.tooltip")}
          >
            {t("workspace.versions.none")}
          </div>
        ) : (
          <div className="max-h-56 overflow-y-auto" role="list" aria-label={t("workspace.versions.recorded")}>
            {entries.map(([id, entry]) => {
              const status = entryStatus(entry, installedVersion(id), scope, __APP_VERSION__, (repo) =>
                bannedReasonIn(trust, repo),
              );
              const { text, title } = describe(t, status, entry.version, lock.mode === "lock");
              return (
                <div
                  key={id}
                  role="listitem"
                  title={title}
                  className="flex items-center gap-2 px-1 py-1 text-[11px] text-text-secondary"
                >
                  <span className="min-w-0 flex-1 truncate">{entry.name}</span>
                  <span className="shrink-0 font-code text-[10px]">{entry.version}</span>
                  <span className="shrink-0 text-[10px] text-text-muted">{text}</span>
                </div>
              );
            })}
          </div>
        ))}
    </div>
  );
}
