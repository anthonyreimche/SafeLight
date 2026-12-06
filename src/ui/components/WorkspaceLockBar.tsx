// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The bar that asks whether a workspace's kept extension versions are used,
// and, while a history checkout's are in use, puts the installed ones back.
// The look of core's other bars (ExtensionNotices); the text stays selectable.

import { keepMineWhileOpen, useWorkspaceLock } from "@/workspace/apply";
import type { LockSwap } from "@/workspace/plan";
import { DismissButton } from "./DismissButton";

const buttonCls =
  "shrink-0 rounded border border-border px-2.5 py-1 text-[11px] text-text-primary hover:bg-surface-3";
const barCls =
  "sl-enter-rise flex flex-wrap items-center justify-center gap-3 border-t border-border bg-surface-2 px-4 py-2 text-[11px] text-text-secondary shadow-(--shadow-overlay)";

const describeSwap = ({ entry, installed }: LockSwap): string =>
  `${entry.name} ${entry.version} (${installed ? `you have ${installed}` : "not installed"})`;

export function WorkspaceLockBar() {
  const ask = useWorkspaceLock((s) => s.ask);
  const live = useWorkspaceLock((s) => s.live);

  if (ask)
    return (
      <div role="alertdialog" aria-label="Workspace extension versions" className={barCls}>
        <span className="min-w-0 select-text text-text-primary">
          “{ask.name}” was made with other extension versions: {ask.swaps.map(describeSwap).join(", ")}.
        </span>
        {ask.refusals.length > 0 && (
          <span className="min-w-0 select-text text-text-muted">{ask.refusals.map((r) => r.text).join(" ")}</span>
        )}
        <button
          type="button"
          className={buttonCls}
          title="Use these versions while this workspace is open. Your installed versions come back when you leave it, and edits made meanwhile are written by these versions."
          onClick={() => ask.answer(true)}
        >
          Use these
        </button>
        <button
          type="button"
          className={buttonCls}
          title="Keep the versions you have installed"
          onClick={() => ask.answer(false)}
        >
          Keep mine
        </button>
        <DismissButton onClick={() => ask.answer(false)} />
      </div>
    );

  const swapped = live ? Object.keys(live.swaps).length : 0;
  if (live && swapped > 0 && live.key.startsWith("checkout:"))
    return (
      <div role="status" className={barCls}>
        <span className="min-w-0 select-text text-text-primary">
          Using {swapped} extension {swapped === 1 ? "version" : "versions"} from “{live.name}”.
        </span>
        <button
          type="button"
          className={buttonCls}
          title="Stop using them and put your installed versions back"
          onClick={() => void keepMineWhileOpen()}
        >
          Put mine back
        </button>
      </div>
    );
  return null;
}
