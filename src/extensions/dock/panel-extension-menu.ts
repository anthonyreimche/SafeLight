// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useT } from "@/i18n";
import type { ContextMenuItem } from "@/ui/components/ContextMenu";
import { openExtensionsOn } from "@/ui/components/extensions-dialog-store";
import { openPreferences } from "@/ui/preferences/preferences-store";
import { CORE_EXTENSION_ID } from "../core-extension";
import { useInstalledPlugins } from "../loader";
import { officialExtension } from "../official-extensions";
import { useRegistry } from "../registry";
import { useRunningPlugins } from "../running-plugins";

/** What openExtensionsOn takes to show `extensionId`'s page, or null when the
 *  Extensions window has none: a dev-folder copy isn't listed there unless it
 *  is installed too, or is an official extension's. */
export function extensionPage(extensionId: string): string | null {
  if (extensionId === CORE_EXTENSION_ID) return null;
  const listed = useRunningPlugins
    .getState()
    .instances.some((i) => i.id === extensionId && ["builtin", "installed", "bundled"].includes(i.source));
  const installed = !!useInstalledPlugins.getState().ids?.includes(extensionId);
  return listed || installed ? extensionId : (officialExtension(extensionId)?.repo ?? null);
}

function useExtensionPage(extensionId: string): string | null {
  useRunningPlugins((s) => s.instances);
  useInstalledPlugins((s) => s.ids);
  return extensionPage(extensionId);
}

/** The header menu's items for the extension a panel comes from: its page in
 *  the Extensions window, and its section in Preferences when it has one.
 *  None for Safelight's own panels. */
export function usePanelExtensionItems(extensionId: string): ContextMenuItem[] {
  const t = useT();
  const page = useExtensionPage(extensionId);
  const hasSettings = useRegistry((s) => extensionId !== CORE_EXTENSION_ID && !!s.settings[extensionId]);
  return [
    ...(page
      ? [
          {
            label: t("dock.viewInExtensions", { extensions: t("shell.extensions") }),
            onClick: () => openExtensionsOn(page),
          },
        ]
      : []),
    ...(hasSettings
      ? [
          {
            label: t("dock.openInPreferences", { preferences: t("prefs.title") }),
            onClick: () => openPreferences(extensionId),
          },
        ]
      : []),
  ];
}
