// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Tells the main process the language setting: it words its own prompts, menu and
// errors (electron/language.cjs) and keeps the setting for the next launch.

import { privilegedWindow } from "@/native/privileged";
import { getSettings, useSettings } from "@/state/settings-store";

/** Report the setting now and as it changes. Returns the unsubscribe. */
export function initNativeLanguage(): () => void {
  const bridge = privilegedWindow();
  if (!bridge?.setLanguage) return () => {};
  const tell = (setting: string) =>
    void bridge.setLanguage(setting).catch((e: unknown) => console.warn("[i18n] couldn't pass on the language:", e));
  tell(getSettings().language);
  return useSettings.subscribe((s, before) => {
    if (s.language !== before.language) tell(s.language);
  });
}
