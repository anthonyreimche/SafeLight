// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What a built-in keyboard shortcut's action is called, in the language in use.

import type { KeyAction } from "@/state/keybindings-store";
import { isCoreKey, type Translate } from "./index";

/** `action`'s name as `t` shows it, its own English when the catalogue has none. */
export function actionName(action: Pick<KeyAction, "id" | "label">, t: Translate): string {
  const key = `action.${action.id}`;
  return isCoreKey(key) ? t(key) : action.label;
}
