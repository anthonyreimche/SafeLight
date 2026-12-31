// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import {
  KEY_ACTIONS,
  resetAllBindings,
  useExtensionActions,
  type ActionCategory,
} from "@/state/keybindings-store";
import { ShortcutField } from "@/ui/components/ShortcutField";
import { updateSettings, useSettings } from "@/state/settings-store";
import { btnCls, labelCls, ToggleField, usePrefFilter, usePrefHit } from "@/ui/preferences/fields";
import type { PrefSection } from "@/ui/preferences/section-model";
import { t, useT, type CoreKey, type Translate } from "@/i18n";
import { actionName } from "@/i18n/action-names";

// Fixed viewport gestures shown (read-only) at the bottom of the Shortcuts
// section. [combo, description].
const VIEWPORT_FIXED: [string, CoreKey][] = [
  ["Esc", "prefs.shortcuts.fixed.exit"],
  ["Space", "prefs.shortcuts.fixed.toggleZoom"],
  ["Space + Drag", "prefs.shortcuts.fixed.pan"],
  ["Ctrl/⌘ + Click", "prefs.shortcuts.fixed.zoomClick"],
  ["Ctrl/⌘ + Drag", "prefs.shortcuts.fixed.pan"],
  ["Ctrl/⌘ + Wheel", "prefs.shortcuts.fixed.zoomWheel"],
];

/** The parts of those combos that are words. */
const GESTURES: Record<string, CoreKey> = {
  Space: "shortcuts.space",
  Drag: "shortcuts.drag",
  Click: "shortcuts.click",
  Wheel: "shortcuts.wheel",
};

const shownGesture = (t: Translate, combo: string): string =>
  combo
    .split(" + ")
    .map((part) => (GESTURES[part] ? t(GESTURES[part]) : part))
    .join(" + ");

const CATEGORIES: { category: ActionCategory; label: CoreKey }[] = [
  { category: "General", label: "prefs.group.general" },
  { category: "Develop", label: "prefs.shortcuts.develop" },
  { category: "Library", label: "prefs.section.library" },
];

export function ShortcutsSection() {
  const t = useT();
  const singleKeys = useSettings((s) => s.singleKeyShortcuts);
  const extActionsMap = useExtensionActions((s) => s.actions);
  const extActions = Array.from(extActionsMap.values());

  // When the Preferences search is active, show only the bindings whose label
  // matches — otherwise the whole key list buries the one you searched for. The
  // explanatory text and reset button are chrome, so they hide while searching.
  const filter = usePrefFilter();
  const matches = (label: string) => !filter || filter(label);

  // One editable binding row, shared by the built-in categories and extensions.
  const bindingRow = (a: { id: string; label: string }) => (
    <tr key={a.id} className="border-b border-border-subtle">
      <td className="py-1 pr-3 text-text-secondary">{a.label}</td>
      <td colSpan={2} className="py-1 text-right">
        <ShortcutField actionId={a.id} />
      </td>
    </tr>
  );

  const extVisible = extActions.filter((a) => matches(a.label));
  const fixedVisible = VIEWPORT_FIXED.map(([combo, key]): [string, string] => [shownGesture(t, combo), t(key)]).filter(([, label]) =>
    matches(label),
  );
  usePrefHit(
    !!filter &&
      (KEY_ACTIONS.some((a) => matches(actionName(a, t))) || extVisible.length > 0 || fixedVisible.length > 0),
  );

  return (
    <div className="flex flex-col gap-4">
      <ToggleField
        label={t("settings.singleKeyShortcuts")}
        hint={t("prefs.shortcuts.singleKey.hint")}
        checked={singleKeys}
        onChange={(v) => updateSettings({ singleKeyShortcuts: v })}
      />
      {!filter && (
        <p className="text-[10px] leading-relaxed text-text-muted">
          {t("prefs.shortcuts.intro")}
        </p>
      )}
      {CATEGORIES.map(({ category, label }) => {
        const acts = KEY_ACTIONS.filter(
          (a) => a.category === category && matches(actionName(a, t)),
        );
        if (acts.length === 0) return null;
        return (
          <div key={category}>
            <div className={labelCls}>{t(label)}</div>
            <table className="mt-1 w-full text-[11px]">
              <tbody>{acts.map((a) => bindingRow({ id: a.id, label: actionName(a, t) }))}</tbody>
            </table>
          </div>
        );
      })}
      {extVisible.length > 0 && (
        <div>
          <div className={labelCls}>{t("prefs.group.extensions")}</div>
          <table className="mt-1 w-full text-[11px]">
            <tbody>{extVisible.map(bindingRow)}</tbody>
          </table>
        </div>
      )}
      {fixedVisible.length > 0 && (
        <div>
          <div className={labelCls}>{t("prefs.shortcuts.viewport")}</div>
          <table className="mt-1 w-full text-[11px]">
            <tbody>
              {fixedVisible.map(([combo, label]) => (
                <tr key={combo} className="border-b border-border-subtle">
                  <td className="py-1 pr-3 text-text-secondary">{label}</td>
                  <td className="w-28 py-1 text-right">
                    <span className="rounded bg-surface-2 px-2 py-0.5 font-medium text-text-muted">
                      {combo}
                    </span>
                  </td>
                  <td className="w-6" />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!filter && (
        <div>
          <button onClick={resetAllBindings} className={btnCls}>
            {t("prefs.shortcuts.resetAll")}
          </button>
        </div>
      )}
    </div>
  );
}

export const shortcutsSection: PrefSection = {
  id: "Shortcuts",
  get label() {
    return t("prefs.section.shortcuts");
  },
  group: "General",
  keywords: ["keybindings", "keyboard"],
  render: () => <ShortcutsSection />,
};
