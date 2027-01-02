// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Application-wide Extensions pop-up (the puzzle button in the top bar). Wraps
// the existing ExtensionManagerPanel in a modal styled like Preferences, so
// extensions are managed in a window instead of a dockable panel. It can be
// maximized to fill the app window like a module, which also switches the
// store to its expanded layout; the choice is remembered in settings.

import { useEffect } from "react";
import { ExtensionManagerPanel } from "@/extensions/ExtensionManagerPanel";
import { StoreExpanded } from "@/extensions/StoreCards";
import { StoreSearch } from "@/extensions/StoreSearch";
import { useExtStoreUI } from "@/extensions/store-ui";
import { useMarkUpdatesSeen } from "@/extensions/seen-updates";
import { getSettings, updateSettings, useSettings } from "@/state/settings-store";
import { useT } from "@/i18n";
import { ModalWindow } from "@/ui/components/ModalWindow";
import { pushEscapeHandler } from "@/ui/escape-stack";
import { closeExtensions, useExtensionsOpen } from "./extensions-dialog-store";

export {
  closeExtensions,
  openExtensions,
  openExtensionsOn,
  openExtensionsOnKit,
  toggleExtensions,
} from "./extensions-dialog-store";

const toggleMaximized = () =>
  updateSettings({ extensionsMaximized: !getSettings().extensionsMaximized });

export function ExtensionsDialog() {
  const open = useExtensionsOpen((s) => s.open);
  const maximized = useSettings((s) => s.extensionsMaximized);
  const t = useT();
  useMarkUpdatesSeen(open);
  // Esc empties the search, then closes the dialogue, via the shared modal stack
  // (topmost first).
  useEffect(() => {
    if (!open) return;
    return pushEscapeHandler(() => {
      const { query, setQuery } = useExtStoreUI.getState();
      if (query) setQuery("");
      else closeExtensions();
    });
  }, [open]);
  if (!open) return null;

  return (
    <ModalWindow
      title={t("shell.extensions")}
      sizeKey="extensions"
      onClose={closeExtensions}
      maximized={maximized}
      onToggleMaximize={toggleMaximized}
      titlebar={<StoreSearch />}
    >
      <div className="flex min-h-0 flex-1">
        <StoreExpanded.Provider value={maximized}>
          <ExtensionManagerPanel />
        </StoreExpanded.Provider>
      </div>
    </ModalWindow>
  );
}
