// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { type CSSProperties, type ReactNode } from "react";
import { TopBar } from "./TopBar";
import { DockHost, spotlitPanel, useDockStore } from "@/extensions/dock";
import { useSettings } from "@/state/settings-store";
import type { AppModule } from "@/catalog/types";

interface AppShellProps {
  module: AppModule;
  children: ReactNode;
  statusBar?: ReactNode;
}

/** Preferences ▸ Interface ▸ Dim around an expanded panel: index.css fades the
 *  bars and the other panels while the shell carries `data-dimmed`. */
function useDimAround() {
  const panelDim = useSettings((s) => s.panelDim);
  const dimmed = useDockStore((s) => panelDim > 0 && spotlitPanel(s) !== null);
  const style: CSSProperties & { "--sl-dim-around": number } = { "--sl-dim-around": 1 - panelDim };
  return {
    className: "sl-dim-around flex h-full flex-col",
    "data-dimmed": dimmed ? "" : undefined,
    style,
  };
}

// The shell is just top bar + dock + status bar. There are no fixed sidebars —
// every panel (folders, filters, edit stack, …) is a dockview panel placed by
// the module's layout, movable and floatable by the user.
export function AppShell({ module, children, statusBar }: AppShellProps) {
  return (
    <div {...useDimAround()}>
      <TopBar />
      <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface-0">
        <DockHost module={module}>{children}</DockHost>
      </main>
      {statusBar && (
        <div data-focus-area="" className="flex h-6 items-center border-t border-border bg-surface-1 px-3 text-[10px] text-text-muted empty:hidden">
          {statusBar}
        </div>
      )}
    </div>
  );
}
