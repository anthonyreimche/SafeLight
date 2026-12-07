// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The Versions list under a saved layout: whether it keeps its extensions'
// versions (Off / Record / Lock) and what it recorded, each with what that
// means on this computer. Explanations are tooltips.

import { useEffect, useState } from "react";
import type { ExtensionManifest, WorkspaceLockMode } from "@/extensions/types";
import { moduleEntry } from "@/extensions/registry";
import { setWorkspaceLockMode, useUserLayouts, workspaceLock } from "@/extensions/dock";
import { useSettings } from "@/state/settings-store";
import { SegmentedControl } from "@/extensions/ui-kit";
import { entryStatus, type EntryStatus } from "@/workspace/lock-status";
import { bannedReasonIn, useTrust } from "@/extensions/trust";

const MODES: { value: WorkspaceLockMode; label: string; title: string }[] = [
  { value: "off", label: "Off", title: "Don't keep this workspace's extension versions" },
  {
    value: "record",
    label: "Record",
    title: "Note the extension versions when you update this workspace, without changing them when you open it",
  },
  {
    value: "lock",
    label: "Lock",
    title:
      "Note the extension versions when you update this workspace, and use them while it is open. Edits made meanwhile are written by those versions.",
  },
];

function describe(status: EntryStatus, version: string, locking: boolean): { text: string; title: string } {
  switch (status.kind) {
    case "same":
      return { text: "installed", title: `${version} is the version installed` };
    case "differs":
      return {
        text: `you have ${status.installed}`,
        title: locking
          ? `Opening this workspace uses ${version} in place of ${status.installed} while it is open`
          : `${status.installed} is installed`,
      };
    case "missing":
      return {
        text: "not installed",
        title: locking ? `Opening this workspace fetches ${version} and uses it while it is open` : "Not installed",
      };
    case "outOfScope":
      return {
        text: "not kept",
        title: "It only adds to the interface. Preferences ▸ Extensions ▸ Workspaces keep versions of",
      };
    case "blocked":
      return { text: status.short, title: status.reason };
  }
}

export function WorkspaceLockEditor({ layoutId }: { layoutId: string }) {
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
        ariaLabel="Extension versions"
        value={lock.mode}
        options={MODES}
        onChange={(mode) => {
          const picked = MODES.find((m) => m.value === mode);
          if (picked) void setWorkspaceLockMode(layoutId, picked.value);
        }}
      />
      {lock.mode !== "off" &&
        (entries.length === 0 ? (
          <div
            className="px-1 py-1 text-[11px] text-text-muted"
            title="Filled in when you update this workspace while it is showing"
          >
            None recorded.
          </div>
        ) : (
          <div className="max-h-56 overflow-y-auto" role="list" aria-label="Recorded extension versions">
            {entries.map(([id, entry]) => {
              const status = entryStatus(entry, installedVersion(id), scope, __APP_VERSION__, (repo) =>
                bannedReasonIn(trust, repo),
              );
              const { text, title } = describe(status, entry.version, lock.mode === "lock");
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
