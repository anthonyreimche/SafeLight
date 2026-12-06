// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The top bar's word, once the extensions have loaded, that extensions default
// to keys another action has: two extensions' (keybindings-store's ladder
// decides which has them) or Safelight's own (Safelight keeps them). Choose keys opens
// Preferences ▸ Shortcuts, where the clash is marked; a dismissed clash stays
// away for the session.

import { create } from "zustand";
import { useExternalPluginsSettled } from "@/extensions/loader";
import { getExtensionName } from "@/extensions/param-registry";
import { useTrust } from "@/extensions/trust";
import {
  extensionShortcutClashes,
  useExtensionActions,
  useKeybindings,
  type ShortcutClash,
} from "@/state/keybindings-store";
import { openPreferences } from "@/ui/preferences/preferences-store";
import { DismissButton } from "./DismissButton";
import { prettyCombo } from "./ShortcutField";

/** The clashes dismissed this session, by clashKey. */
export const useDismissedShortcutClashes = create<{ keys: ReadonlySet<string> }>(() => ({ keys: new Set() }));

const clashKey = (c: ShortcutClash): string =>
  [c.combo, c.holder.id, ...c.others.map((o) => o.id).sort()].join("\n");

const listed = (names: string[]): string =>
  names.length <= 1
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

function sentence(c: ShortcutClash): string {
  const keys = prettyCombo(c.combo);
  const losers = [...new Set(c.others.map((o) => getExtensionName(o.extensionId ?? "")))];
  if (c.holder.extensionId === undefined) {
    return `${listed(losers)} ${losers.length === 1 ? "uses" : "use"} ${keys}, one of Safelight's own shortcuts; Safelight keeps it.`;
  }
  const holder = getExtensionName(c.holder.extensionId);
  const names = [...new Set([holder, ...losers])].sort((a, b) => a.localeCompare(b));
  if (names.length === 1) return `${holder} uses ${keys} twice; ${c.holder.label} has it.`;
  return `${listed(names)} ${names.length === 2 ? "both" : "all"} use ${keys}; ${holder} has it.`;
}

export function ShortcutClashNotice() {
  const settled = useExternalPluginsSettled((s) => s.settled);
  const overrides = useKeybindings((s) => s.overrides);
  // Re-render as extensions register their actions, and as the verified
  // list, which ranks their defaults, arrives.
  useExtensionActions((s) => s.actions);
  useTrust((s) => s.list);
  const dismissed = useDismissedShortcutClashes((s) => s.keys);
  if (!settled) return null;
  const clashes = extensionShortcutClashes(overrides).filter((c) => !dismissed.has(clashKey(c)));
  if (clashes.length === 0) return null;

  const dismiss = () =>
    useDismissedShortcutClashes.setState((s) => ({ keys: new Set([...s.keys, ...clashes.map(clashKey)]) }));
  const choose = () => {
    dismiss();
    openPreferences("Shortcuts");
  };
  // More than one clash would crowd the top bar: count them, and name each
  // in the tooltip.
  const sentences = clashes.map(sentence);
  const message =
    sentences.length === 1 ? sentences[0] : `${sentences.length} extension shortcuts share keys with other actions.`;
  return (
    <div role="status" className="flex min-w-0 items-center gap-2 text-[11px] text-text-secondary">
      <span className="truncate text-text-primary" title={sentences.join("\n")}>
        {message}
      </span>
      <button
        onClick={choose}
        className="shrink-0 whitespace-nowrap rounded border border-border px-2.5 py-1 text-[11px] text-text-primary hover:bg-surface-3"
      >
        Choose keys
      </button>
      <DismissButton onClick={dismiss} />
    </div>
  );
}
