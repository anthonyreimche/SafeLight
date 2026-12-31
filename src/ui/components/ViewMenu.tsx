// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// View menu: toggle the registered panels the module showing allows, and
// switch themes. Panels open as floating windows centred over the workspace
// (drag one into a rail to dock it). Everything listed here comes from the
// extension registry.

import { panelSource, panelTitle, useRegistry } from "@/extensions/registry";
import { allowsModule, toggleDockPanelFloating, useDockStore } from "@/extensions/dock";
import { applyTheme, useThemeStore } from "@/extensions/themes";
import { useT } from "@/i18n";
import { openPalette, type PaletteLead } from "@/palette/palette-store";
import { getBinding, useKeybindings } from "@/state/keybindings-store";
import { MenuItem, MenuLabel, MenuSeparator } from "./Menu";
import { prettyCombo } from "./ShortcutField";
import { TopBarMenu } from "./TopBarMenu";

function openFrom(close: () => void, lead: PaletteLead) {
  close();
  openPalette(lead);
}

export function ViewMenu() {
  const panels = useRegistry((s) => s.panels);
  const themes = useRegistry((s) => s.themes);
  const openPanels = useDockStore((s) => s.open);
  const module = useDockStore((s) => s.module);
  const activeTheme = useThemeStore((s) => s.activeId);
  const t = useT();
  useKeybindings((s) => s.overrides);
  const commandKeys = getBinding("app.commands");
  const goToKeys = getBinding("app.goTo");

  const panelList = Object.values(panels)
    .filter((p) => !module || allowsModule(p, module))
    .map((p) => ({ id: p.id, title: panelTitle(panels, p.id), source: panelSource(panels, p.id) }))
    .sort((a, b) => a.title.localeCompare(b.title));
  const themeList = Object.values(themes).sort((a, b) =>
    a.name.localeCompare(b.name),
  );

  return (
    <TopBarMenu label={t("shell.view")}>
      {(close) => (
        <>
          <MenuItem hint={commandKeys && prettyCombo(commandKeys)} onClick={() => openFrom(close, "commands")}>
            {t("action.app.commands")}
          </MenuItem>
          <MenuItem hint={goToKeys && prettyCombo(goToKeys)} onClick={() => openFrom(close, "places")}>
            {t("action.app.goTo")}
          </MenuItem>
          <MenuSeparator />
          <MenuLabel>{t("shell.view.panels")}</MenuLabel>
          {panelList.map((p) => (
            <MenuItem
              key={p.id}
              checked={openPanels.includes(p.id)}
              title={p.source ? t("shell.panelFromSource", { title: p.title, source: p.source }) : undefined}
              hint={p.source && <span aria-hidden="true">{p.source}</span>}
              onClick={() => toggleDockPanelFloating(p.id)}
            >
              {p.title}
            </MenuItem>
          ))}
          <MenuSeparator />
          <MenuLabel>{t("settings.theme")}</MenuLabel>
          {themeList.map((theme) => (
            <MenuItem
              key={theme.id}
              checked={activeTheme === theme.id}
              onClick={() => applyTheme(theme.id)}
            >
              {theme.name}
            </MenuItem>
          ))}
        </>
      )}
    </TopBarMenu>
  );
}
