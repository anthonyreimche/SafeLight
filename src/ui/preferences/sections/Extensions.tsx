// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { DEFAULT_SETTINGS, updateSettings, useSettings } from "@/state/settings-store";
import { openExtensions } from "@/ui/components/extensions-dialog-store";
import { btnCls, Field, inputCls, OptionRow, ToggleField } from "@/ui/preferences/fields";
import { closePreferences } from "@/ui/preferences/preferences-store";
import type { PrefSection } from "@/ui/preferences/section-model";
import { t, useT } from "@/i18n";

export function ExtensionsSection() {
  const t = useT();
  const topic = useSettings((s) => s.extensionTopic);
  const checkExtensionUpdates = useSettings((s) => s.checkExtensionUpdates);
  const autoUpdateExtensions = useSettings((s) => s.autoUpdateExtensions);
  const onlyVerifiedExtensions = useSettings((s) => s.onlyVerifiedExtensions);
  const workspaceLockSwap = useSettings((s) => s.workspaceLockSwap);
  const workspaceLockScope = useSettings((s) => s.workspaceLockScope);
  return (
    <div className="flex flex-col gap-4">
      <Field
        label={t("prefs.extensions.topic")}
        hint={t("prefs.extensions.topic.hint")}
      >
        <input
          aria-label={t("prefs.extensions.topic")}
          value={topic}
          onChange={(e) => updateSettings({ extensionTopic: e.target.value })}
          onBlur={(e) => {
            if (!e.target.value.trim())
              updateSettings({
                extensionTopic: DEFAULT_SETTINGS.extensionTopic,
              });
          }}
          spellCheck={false}
          className={inputCls}
        />
      </Field>
      <ToggleField
        label={t("prefs.extensions.checkUpdates")}
        hint={t("prefs.extensions.checkUpdates.hint")}
        checked={checkExtensionUpdates}
        onChange={(v) => updateSettings({ checkExtensionUpdates: v })}
      />
      <ToggleField
        label={t("prefs.extensions.autoUpdate")}
        hint={t("prefs.extensions.autoUpdate.hint")}
        checked={autoUpdateExtensions}
        onChange={(v) => updateSettings({ autoUpdateExtensions: v })}
      />
      <ToggleField
        label={t("prefs.extensions.onlyVerified")}
        hint={t("prefs.extensions.onlyVerified.hint")}
        checked={onlyVerifiedExtensions}
        onChange={(v) => updateSettings({ onlyVerifiedExtensions: v })}
      />
      <Field
        label={t("prefs.extensions.workspaceSwap")}
        hint={t("prefs.extensions.workspaceSwap.hint")}
      >
        <OptionRow
          value={workspaceLockSwap}
          options={[
            { value: "ask", label: t("prefs.extensions.workspaceSwap.ask") },
            { value: "always", label: t("prefs.extensions.workspaceSwap.always") },
            { value: "never", label: t("prefs.extensions.workspaceSwap.never") },
          ]}
          onChange={(v) => updateSettings({ workspaceLockSwap: v })}
        />
      </Field>
      <Field
        label={t("prefs.extensions.workspaceScope")}
        hint={t("prefs.extensions.workspaceScope.hint")}
      >
        <OptionRow
          value={workspaceLockScope}
          options={[
            { value: "pixels", label: t("prefs.extensions.workspaceScope.pixels") },
            { value: "all", label: t("prefs.extensions.workspaceScope.all") },
          ]}
          onChange={(v) => updateSettings({ workspaceLockScope: v })}
        />
      </Field>
      <Field label={t("prefs.extensions.manage")}>
        <button
          onClick={() => {
            closePreferences();
            openExtensions();
          }}
          className={btnCls}
        >
          {t("prefs.extensions.open")}
        </button>
      </Field>
    </div>
  );
}

export const extensionsSection: PrefSection = {
  id: "Extensions",
  get label() {
    return t("prefs.section.extensions");
  },
  group: "General",
  keywords: ["Manage", "plugins", "workspace", "versions", "lock"],
  render: () => <ExtensionsSection />,
};
