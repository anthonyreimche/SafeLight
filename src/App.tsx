// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useEffect } from "react";
import type { AppModule } from "@/catalog/types";
import { useT } from "@/i18n";
import { useUIStore } from "@/state/ui-store";
import { useCatalogStore } from "@/state/catalog-store";
import { useProjectStore } from "@/project/project-store";
import { startRenderBridgeWarmup } from "@/rendering/render-bridge-warm";
import { getSettings } from "@/state/settings-store";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { useWindowSync } from "@/hooks/use-window-sync";
import { attachModule, detachedModule } from "@/state/detach";
import { moduleLabel } from "@/extensions/registry";
import { isDevtoolsWindow } from "@/extensions/devtools/detach";
import { DevToolsWindowHost } from "@/extensions/devtools/DevToolsWindowHost";
import { AppShell } from "@/ui/components/AppShell";
import { PreferencesDialog } from "@/ui/components/PreferencesDialog";
import { ExtensionsDialog } from "@/ui/components/ExtensionsDialog";
import { ExtensionWindowHost } from "@/extensions/ExtensionWindowHost";
import { ExtensionDialogHost } from "@/extensions/dialog-host";
import { CommandPalette } from "@/palette/CommandPalette";
import { ReportIssueDialog } from "@/ui/components/ReportIssueDialog";
import { ConfirmDialogHost } from "@/ui/components/ConfirmDialog";
import { ModuleView } from "@/ui/components/ModuleView";
import { WelcomeView } from "@/modules/welcome/WelcomeView";
import { SetupFlow } from "@/modules/welcome/setup/SetupFlow";
import {
  initFirstRun,
  useSetupStore,
} from "@/modules/welcome/setup/setup-store";
import { OpeningVeil } from "@/ui/components/OpeningVeil";
import { BottomBanners } from "@/ui/components/BottomBanners";
import { WhatsNewDialog } from "@/whats-new/WhatsNewDialog";
import { initWhatsNew } from "@/whats-new/whats-new-store";

function renderModule(module: AppModule) {
  return <ModuleView id={module} />;
}

export function App() {
  const t = useT();
  const activeModule = useUIStore((s) => s.activeModule);
  const detached = useUIStore((s) => s.detached);
  const loadCatalog = useCatalogStore((s) => s.loadCatalog);
  const root = useProjectStore((s) => s.root);
  const opening = useProjectStore((s) => s.opening);
  const setupPhase = useSetupStore((s) => s.phase);

  useKeyboardShortcuts();
  useWindowSync();

  // A detached window is dedicated to a single module, or to the Developer
  // Tools panel.
  const dm = detachedModule();
  const devtoolsWindow = isDevtoolsWindow();

  // Detached windows reopen the shared project automatically so they have data;
  // the main window instead lands on the welcome grid and opens on a click.
  useEffect(() => {
    if (dm) loadCatalog();
  }, [dm, loadCatalog]);

  // Main window only: optionally reopen the most-recent project on launch.
  // openLast() verifies permission silently and, if it can't reconnect (e.g. a
  // browser handle whose permission lapsed), leaves the welcome grid in place
  // rather than blocking startup. Runs once on mount.
  useEffect(() => {
    if (dm || devtoolsWindow) return;
    if (!getSettings().restoreLastProject) return;
    void useProjectStore.getState().openLast();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Main window only: start the render worker while idle once a project is open, so
  // the first Develop open doesn't pay for it. Runs once on mount.
  useEffect(() => {
    if (dm || devtoolsWindow) return;
    return startRenderBridgeWarmup();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Main window only: decide whether the welcome setup opens by itself, then
  // whether What's new does (never both: a first run gets the setup). Detached
  // windows share localStorage and must never decide or show either.
  useEffect(() => {
    if (dm || devtoolsWindow) return;
    void initFirstRun().then(() => {
      const { phase, mode } = useSetupStore.getState();
      initWhatsNew({
        store: localStorage,
        current: __APP_VERSION__,
        newInstall: phase === "open" && mode === "first-run",
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The Developer Tools window renders only the panel — no module, no project.
  if (devtoolsWindow) return <DevToolsWindowHost />;

  if (dm)
    return (
      <>
        {renderModule(dm)}
        <PreferencesDialog />
        <ExtensionsDialog />
        <ExtensionWindowHost />
        <ExtensionDialogHost />
        <ReportIssueDialog />
        <CommandPalette />
        <ConfirmDialogHost />
        <BottomBanners />
      </>
    );

  // In the main window, a module that's popped out lives in its own window.
  if (detached.has(activeModule)) {
    return (
      <>
        <AppShell module={activeModule}>
          <div className="flex flex-1 flex-col items-center justify-center text-center text-text-muted">
            <p className="text-sm">
              {t("window.openElsewhere", { module: moduleLabel(activeModule) })}
            </p>
            <button
              onClick={() => attachModule(activeModule)}
              className="mt-3 rounded bg-surface-3 px-3 py-1 text-[11px] text-text-secondary hover:bg-surface-4 hover:text-text-primary"
            >
              {t("window.bringBack")}
            </button>
          </div>
        </AppShell>
        <SetupFlow />
        <WhatsNewDialog />
        <PreferencesDialog />
        <ExtensionsDialog />
        <ExtensionWindowHost />
        <ExtensionDialogHost />
        <ReportIssueDialog />
        <CommandPalette />
        <ConfirmDialogHost />
        <BottomBanners />
      </>
    );
  }

  // Main window, no project open yet: the startup welcome grid.
  if (!root && !opening) {
    return (
      <>
        {/* A plain fill while the first-run decision is pending (only on a
            launch with no setup record), so the grid doesn't flash before
            setup covers it. */}
        {setupPhase === "checking" ? (
          <div className="h-full bg-surface-0" />
        ) : (
          <WelcomeView />
        )}
        <SetupFlow />
        <WhatsNewDialog />
        <PreferencesDialog />
        <ExtensionsDialog />
        <ExtensionWindowHost />
        <ExtensionDialogHost />
        <ReportIssueDialog />
        <CommandPalette />
        <ConfirmDialogHost />
        <BottomBanners />
      </>
    );
  }

  return (
    <>
      {opening && !root ? <OpeningVeil /> : renderModule(activeModule)}
      <SetupFlow />
      <WhatsNewDialog />
      <PreferencesDialog />
      <ExtensionsDialog />
      <ExtensionWindowHost />
      <ExtensionDialogHost />
      <ReportIssueDialog />
      <CommandPalette />
      <ConfirmDialogHost />
      <BottomBanners />
    </>
  );
}
