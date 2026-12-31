// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Every command the palette offers in this window now: the built-in actions,
// the photo menu, modules, panels, layouts, themes, settings, extensions, and
// what the extensions register. Extensions do nothing to be listed; how to add
// more is in docs/dev/api/contributions.md#in-the-command-palette.

import type { ExtensionManifest } from "@/extensions/types";
import { CORE_EXTENSION_ID } from "@/extensions/core-extension";
import {
  allowsModule,
  applyDockLayout,
  CUSTOM_LAYOUT,
  showDockPanel,
  useDockStore,
  useLayoutStore,
  useUserLayouts,
} from "@/extensions/dock";
import { extensionPage } from "@/extensions/dock/panel-extension-menu";
import { detachDevtools } from "@/extensions/devtools/detach";
import { guardCallback } from "@/extensions/guard";
import { isPluginRunning } from "@/extensions/loader";
import { DEVTOOLS_EXTENSION_ID } from "@/extensions/official-extensions";
import { getExtensionName, manifestExtensionName } from "@/extensions/param-registry";
import {
  moduleLabel,
  moduleTabs,
  panelSource,
  panelTitle,
  registeredSettings,
  registeredSource,
  useRegistry,
} from "@/extensions/registry";
import { useRunningPlugins } from "@/extensions/running-plugins";
import { applyTheme, useThemeStore } from "@/extensions/themes";
import { appAction } from "@/hooks/app-actions";
import { t, tEnglish, type CoreKey, type MessageValues, type Translate } from "@/i18n";
import { actionName } from "@/i18n/action-names";
import { coreModuleNameKey } from "@/i18n/module-names";
import { actionClaimed, claimAction, TOOL_ACTIONS } from "@/modules/develop/action-claim";
import { canvasToolAction, canvasToolWants, useCanvasToolStore } from "@/modules/develop/canvas-tool";
import { photoMenuItems } from "@/modules/library/photo-actions";
import { cullingAction } from "@/modules/library/use-culling-shortcuts";
import { privilegedWindow } from "@/native/privileged";
import { useProjectStore } from "@/project/project-store";
import { useCatalogStore } from "@/state/catalog-store";
import { attachModule, detachedModule, detachModule, goToModule, shownModule } from "@/state/detach";
import { useDevelopStore } from "@/state/develop-store";
import {
  extensionKeysHolder,
  KEY_ACTIONS,
  useExtensionActions,
  useKeybindings,
  type ActionCategory,
  type KeyAction,
} from "@/state/keybindings-store";
import { canRedoMetadata, canUndoMetadata } from "@/state/metadata-undo";
import { targetPhotoIds } from "@/state/target-photos";
import { useUIStore } from "@/state/ui-store";
import { openExtensionsOn } from "@/ui/components/extensions-dialog-store";
import { leaveProject } from "@/ui/components/leave-project";
import { USER_GUIDE_URL } from "@/ui/help-target";
import { openPreferences } from "@/ui/preferences/preferences-store";
import { CORE_SECTIONS } from "@/ui/preferences/sections";
import { openUrl } from "@/update/update-checker";
import { openWhatsNew } from "@/whats-new/whats-new-store";
import { CORE_SETTINGS } from "./core-settings";
import type { Searchable } from "./match";
import { pickConsoleCommand } from "./console-command";

export interface PaletteItem extends Searchable {
  /** Stable across sessions and languages, for what was used last. */
  id: string;
  /** Its live shortcut, "" or left out for none. */
  combo?: string;
  /** Open, or the one in use. */
  checked?: boolean;
  disabled?: boolean;
  tooltip?: string;
  /** What picking it does; a console command that takes words asks for them
   *  first (see console-command.ts). */
  run(): void;
}

const WHERE: Readonly<Record<ActionCategory, CoreKey>> = {
  General: "prefs.group.general",
  Develop: "module.develop",
  Library: "module.library",
};

/** A core text in the language in use, with its English beside it when that
 *  reads differently. */
function named(text: (t: Translate) => string): Pick<PaletteItem, "title" | "alias"> {
  return aliased(text(t), text(tEnglish));
}

const said = (key: CoreKey, values?: MessageValues) => named((tr) => tr(key, values));

const aliased = (title: string, english: string | undefined): Pick<PaletteItem, "title" | "alias"> =>
  english === undefined || english === title ? { title } : { title, alias: english };

const inGroup = (group: string, name: string) => t("palette.section", { group, name });

/** Every command, the ones that act on the work first and the settings and
 *  extensions last. `installed` is the extensions on disk, the ones turned off
 *  among them. */
export function commandItems(installed: readonly ExtensionManifest[] = []): PaletteItem[] {
  return [
    ...actionItems(),
    ...photoItems(),
    ...extensionActionItems(),
    ...consoleItems(),
    ...moduleItems(),
    ...panelItems(),
    ...layoutItems(),
    ...themeItems(),
    ...appItems(),
    ...settingItems(),
    ...extensionItems(installed),
  ];
}

// ─── Built-in actions ────────────────────────────────────────────────────────

// The palette itself, and help on what the pointer is over, which is the
// palette by the time it is picked: the user guide is listed instead.
const LEFT_OUT: ReadonlySet<string> = new Set(["app.commands", "app.help"]);

const isPhotoAction = (id: string) => /^(rate|label|flag|photo)\./.test(id);

/** Whether the module showing has action `a`. */
function belongsHere(a: KeyAction): boolean {
  if (a.kind === "wheel" || LEFT_OUT.has(a.id)) return false;
  const here = shownModule();
  if (a.category === "Develop") return here === "develop";
  if (a.category === "General") return true;
  if (!useProjectStore.getState().root) return false;
  // Develop's own Undo and Redo take the metadata steps too.
  if (a.id === "library.undo" || a.id === "library.redo") return here !== "develop";
  return here === "library" || (here === "develop" && isPhotoAction(a.id));
}

// Actions whose keys are taken even when there is nothing for them to do.
const NOTHING_TO_DO: Readonly<Record<string, () => boolean>> = {
  "develop.undo": () => !useDevelopStore.getState().canUndo() && !canUndoMetadata(),
  "develop.redo": () => !useDevelopStore.getState().canRedo() && !canRedoMetadata(),
  "develop.reset": () => useDevelopStore.getState().photoId === null,
  "library.undo": () => !canUndoMetadata(),
  "library.redo": () => !canRedoMetadata(),
  "panels.reopenClosed": () => {
    const { closed, module } = useDockStore.getState();
    return !closed.some((c) => c.module === module);
  },
};

/** What a brush or mask action does, or null with no tool to take it. */
function toolAction(id: string): (() => void) | null {
  const wanted = id === "mask.delete" ? canvasToolWants(id) : useCanvasToolStore.getState().held !== null;
  return wanted || actionClaimed(id) ? () => void (canvasToolAction(id) || claimAction(id)) : null;
}

function actionItems(): PaletteItem[] {
  const { overrides } = useKeybindings.getState();
  return KEY_ACTIONS.filter(belongsHere).map((a) => {
    const act = TOOL_ACTIONS.has(a.id) ? toolAction(a.id) : (appAction(a.id) ?? cullingAction(a.id));
    return {
      id: `action:${a.id}`,
      ...named((tr) => actionName(a, tr)),
      where: t(isPhotoAction(a.id) ? "palette.photo" : WHERE[a.category]),
      combo: overrides[a.id] ?? a.def,
      disabled: !act || (NOTHING_TO_DO[a.id]?.() ?? false),
      run: () => act?.(),
    };
  });
}

// ─── The photo menu ──────────────────────────────────────────────────────────

/** The photo menu's items on the target photos that no action above does. */
function photoItems(): PaletteItem[] {
  const catalog = useCatalogStore.getState();
  const ids = targetPhotoIds(catalog);
  const target = catalog.activePhotoId && ids.includes(catalog.activePhotoId) ? catalog.activePhotoId : ids[0];
  if (target === undefined) return [];
  const english = new Map(photoMenuItems(ids, target, tEnglish).map((item) => [item.id, item.label]));
  const actions = new Set(KEY_ACTIONS.map((a) => a.id));
  return photoMenuItems(ids, target, t)
    .filter((item) => !actions.has(item.id) && !(item.extensionId && hasSameAction(item.extensionId, item.label)))
    .map((item) => ({
      id: `menu:${item.id}`,
      ...aliased(item.label, item.extensionId ? registeredLabel("gridMenuItems", item.id) : english.get(item.id)),
      where: item.extensionId ? getExtensionName(item.extensionId) : t("palette.photo"),
      disabled: item.disabled,
      tooltip: item.title,
      run: item.onClick,
    }));
}

/** Whether the extension also has a keyboard action by this name, which is
 *  listed with its keys. */
const hasSameAction = (extensionId: string, label: string): boolean =>
  [...useExtensionActions.getState().actions.values()].some(
    (a) => a.extensionId === extensionId && a.kind === "press" && a.label === label,
  );

function registeredLabel(kind: "gridMenuItems" | "topBarButtons", id: string): string | undefined {
  const label = registeredSource(kind, id)?.label;
  return typeof label === "string" ? label : undefined;
}

// ─── What extensions register ────────────────────────────────────────────────

function extensionActionItems(): PaletteItem[] {
  const { overrides } = useKeybindings.getState();
  return [...useExtensionActions.getState().actions.values()]
    .filter((a) => a.kind === "press")
    .map((a) => ({
      id: `action:${a.id}`,
      ...aliased(a.label, a.source),
      where: getExtensionName(a.extensionId),
      // Another action may have its keys instead.
      combo: extensionKeysHolder(a.id, overrides) ? "" : (overrides[a.id] ?? a.def),
      disabled: a.enabled ? !guardCallback(a.extensionId, "keyboard shortcut enabled", a.enabled, false)() : false,
      run: guardCallback(a.extensionId, "keyboard shortcut", a.handler, undefined),
    }));
}

function consoleItems(): PaletteItem[] {
  return Object.values(useRegistry.getState().commands).map((c) => ({
    id: `console:${c.name}`,
    title: c.summary,
    alias: c.name,
    where: getExtensionName(c.extensionId),
    terms: (c.subcommands ?? []).map((s) => `${s.name} ${s.summary}`).join(" "),
    run: () => pickConsoleCommand(c),
  }));
}

// ─── Places in the app ───────────────────────────────────────────────────────

function moduleItems(): PaletteItem[] {
  const own = detachedModule();
  const { detached } = useUIStore.getState();
  const actions = new Set(KEY_ACTIONS.map((a) => a.id));
  const modules = moduleTabs();
  const english = (id: string) => {
    const core = coreModuleNameKey(id);
    return core ? tEnglish(core) : (registeredSource("modules", id)?.label ?? id);
  };
  const goTo = modules
    .filter((m) => m.id !== own && !actions.has(`module.${m.id}`))
    .map((m) => ({
      id: `module:${m.id}`,
      ...aliased(
        t("palette.goToModule", { module: moduleLabel(m.id) }),
        tEnglish("palette.goToModule", { module: english(m.id) }),
      ),
      where: t("prefs.group.general"),
      run: () => goToModule(m.id),
    }));
  if (own || !privilegedWindow()) return goTo;
  const popOuts = modules.map((m) => {
    const out = detached.has(m.id);
    const key = out ? "shell.module.reattach" : "shell.module.popOut";
    return {
      id: `window:${m.id}`,
      ...aliased(t(key, { module: moduleLabel(m.id) }), tEnglish(key, { module: english(m.id) })),
      where: t("prefs.group.general"),
      run: () => (out ? attachModule(m.id) : detachModule(m.id)),
    };
  });
  return [...goTo, ...popOuts];
}

function panelItems(): PaletteItem[] {
  const { panels } = useRegistry.getState();
  const { module, open } = useDockStore.getState();
  if (!module) return [];
  return Object.values(panels)
    .filter((p) => allowsModule(p, module))
    .map((p) => {
      const title = panelTitle(panels, p.id);
      const source = panelSource(panels, p.id) ?? undefined;
      return {
        id: `panel:${p.id}`,
        ...aliased(title, registeredSource("panels", p.id)?.title.trim() || undefined),
        where: t("shell.view.panels"),
        terms: source,
        checked: open.includes(p.id),
        tooltip: source && t("shell.panelFromSource", { title, source }),
        run: () => showDockPanel(p.id),
      };
    })
    .sort((a, b) => a.title.localeCompare(b.title));
}

function layoutItems(): PaletteItem[] {
  const { activeId } = useLayoutStore.getState();
  if (!useDockStore.getState().module) return [];
  const where = t("shell.layout");
  const pick = (id: string) => () => void applyDockLayout(id);
  return [
    {
      id: `layout:${CUSTOM_LAYOUT}`,
      ...said("shell.layout.custom"),
      where,
      checked: activeId === CUSTOM_LAYOUT,
      tooltip: t("shell.layout.custom.tooltip"),
      run: pick(CUSTOM_LAYOUT),
    },
    ...Object.values(useUserLayouts.getState().layouts).map((l) => ({
      id: `layout:${l.id}`,
      title: l.name,
      where,
      checked: activeId === l.id,
      run: pick(l.id),
    })),
    ...Object.values(useRegistry.getState().layouts).map((l) => ({
      id: `layout:${l.id}`,
      ...aliased(l.name, registeredSource("layouts", l.id)?.name),
      where,
      checked: activeId === l.id,
      tooltip: l.description,
      run: pick(l.id),
    })),
    {
      id: "layout.manage",
      ...said("shell.layout.manage"),
      where,
      run: () => openPreferences("Interface", t("prefs.interface.layout")),
    },
  ];
}

function themeItems(): PaletteItem[] {
  const { activeId } = useThemeStore.getState();
  return Object.values(useRegistry.getState().themes)
    .map((theme) => ({
      id: `theme:${theme.id}`,
      ...aliased(theme.name, registeredSource("themes", theme.id)?.name),
      where: t("settings.theme"),
      terms: tEnglish("settings.theme"),
      checked: activeId === theme.id,
      run: () => applyTheme(theme.id),
    }))
    .sort((a, b) => a.title.localeCompare(b.title));
}

function appItems(): PaletteItem[] {
  const where = t("prefs.group.general");
  const main = detachedModule() === null;
  const items: PaletteItem[] = [
    { id: "app.userGuide", ...said("palette.userGuide"), where, run: () => openUrl(USER_GUIDE_URL) },
  ];
  if (main) items.push({ id: "app.whatsNew", ...said("palette.whatsNew"), where, run: () => openWhatsNew() });
  if (main && useProjectStore.getState().root) {
    items.push({ id: "app.closeProject", ...said("shell.closeProject.title"), where, run: () => void leaveProject() });
  }
  if (main && isPluginRunning(DEVTOOLS_EXTENSION_ID)) {
    items.push({ id: "app.devtools", ...said("shell.developerTools"), where, run: detachDevtools });
  }
  if (!main) return items;
  return [
    ...items,
    ...Object.values(useRegistry.getState().topBarButtons).map((b) => ({
      id: `button:${b.id}`,
      ...aliased(b.label, registeredLabel("topBarButtons", b.id)),
      where: getExtensionName(b.extensionId),
      run: () => guardCallback(b.extensionId, "top-bar button", b.onClick, undefined, b)(),
    })),
  ];
}

// ─── Settings and extensions ─────────────────────────────────────────────────

function settingItems(): PaletteItem[] {
  const preferences = t("prefs.title");
  const core = CORE_SECTIONS.flatMap((section): PaletteItem[] => [
    {
      id: `section:${section.id}`,
      // A core section's id is its English name.
      ...aliased(section.label, section.id),
      where: preferences,
      terms: `${tEnglish("prefs.title")} ${section.keywords.join(" ")}`,
      run: () => openPreferences(section.id),
    },
    ...(CORE_SETTINGS[section.id] ?? []).map((key) => ({
      id: `setting:${key}`,
      ...said(key),
      where: inGroup(preferences, section.label),
      terms: section.id,
      run: () => openPreferences(section.id, t(key)),
    })),
  ]);
  const extensions = Object.entries(useRegistry.getState().settings).flatMap(([id, settings]): PaletteItem[] => {
    const title = settings.title ?? getExtensionName(id);
    const source = registeredSettings(id);
    return [
      {
        id: `section:${id}`,
        ...aliased(title, source?.title ?? manifestExtensionName(id)),
        where: preferences,
        terms: `${tEnglish("prefs.title")} ${(settings.keywords ?? []).join(" ")}`,
        run: () => openPreferences(id),
      },
      ...settings.fields.map((field, i) => ({
        id: `setting:${id}:${field.key}`,
        ...aliased(field.label, source?.fields[i]?.label),
        where: inGroup(preferences, title),
        run: () => openPreferences(id, field.label),
      })),
    ];
  });
  return [...core, ...extensions];
}

function extensionItems(installed: readonly ExtensionManifest[]): PaletteItem[] {
  const names = new Map([
    ...installed.map((m): [string, string] => [m.id, m.name]),
    ...useRunningPlugins.getState().instances.map((i): [string, string] => [i.id, i.name]),
  ]);
  names.delete(CORE_EXTENSION_ID);
  return [...names]
    .flatMap(([id, name]): PaletteItem[] => {
      const page = extensionPage(id);
      if (page === null) return [];
      return [
        {
          id: `extension:${id}`,
          ...aliased(getExtensionName(id, name), name),
          where: t("shell.extensions"),
          terms: tEnglish("shell.extensions"),
          run: () => openExtensionsOn(page),
        },
      ];
    })
    .sort((a, b) => a.title.localeCompare(b.title));
}
