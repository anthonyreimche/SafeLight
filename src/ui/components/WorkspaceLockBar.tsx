// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The bar that asks whether a workspace's kept extension versions are used,
// and, while a history checkout's are in use, puts the installed ones back.
// The look of core's other bars (ExtensionNotices); the text stays selectable.

import { sentences, useT, type Translate } from "@/i18n";
import { keepMineWhileOpen, useWorkspaceLock } from "@/workspace/apply";
import type { LockSwap } from "@/workspace/plan";
import { DismissButton } from "./DismissButton";

const buttonCls =
  "shrink-0 rounded border border-border px-2.5 py-1 text-[11px] text-text-primary hover:bg-surface-3";
const barCls =
  "sl-enter-rise flex flex-wrap items-center justify-center gap-3 border-t border-border bg-surface-2 px-4 py-2 text-[11px] text-text-secondary shadow-(--shadow-overlay)";

function describeSwap(t: Translate, { entry, installed }: LockSwap): string {
  const extension = `${entry.name} ${entry.version}`;
  return installed ? t("workspace.ask.swap", { extension, installed }) : t("workspace.ask.swapMissing", { extension });
}

export function WorkspaceLockBar() {
  const t = useT();
  const ask = useWorkspaceLock((s) => s.ask);
  const live = useWorkspaceLock((s) => s.live);

  if (ask)
    return (
      <div role="alertdialog" aria-label={t("workspace.ask.label")} className={barCls}>
        <span className="min-w-0 select-text text-text-primary">
          {t("workspace.ask", { name: ask.name, versions: ask.swaps.map((s) => describeSwap(t, s)).join(", ") })}
        </span>
        {ask.refusals.length > 0 && (
          <span className="min-w-0 select-text text-text-muted">{sentences(ask.refusals.map((r) => r.text))}</span>
        )}
        <button
          type="button"
          className={buttonCls}
          title={t("workspace.ask.use.tooltip")}
          onClick={() => ask.answer(true)}
        >
          {t("workspace.ask.use")}
        </button>
        <button
          type="button"
          className={buttonCls}
          title={t("workspace.ask.keep.tooltip")}
          onClick={() => ask.answer(false)}
        >
          {t("workspace.ask.keep")}
        </button>
        <DismissButton onClick={() => ask.answer(false)} />
      </div>
    );

  const swapped = live ? Object.keys(live.swaps).length : 0;
  if (live && swapped > 0 && live.key.startsWith("checkout:"))
    return (
      <div role="status" className={barCls}>
        <span className="min-w-0 select-text text-text-primary">
          {t("workspace.live", { count: swapped, name: live.name })}
        </span>
        <button
          type="button"
          className={buttonCls}
          title={t("workspace.live.putBack.tooltip")}
          onClick={() => void keepMineWhileOpen()}
        >
          {t("workspace.live.putBack")}
        </button>
      </div>
    );
  return null;
}
