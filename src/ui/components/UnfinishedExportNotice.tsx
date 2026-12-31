// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// An export the window's reload cut short (unfinished-export.ts): without a word
// the person would take it for finished.

import { dismissUnfinishedExport, useUnfinishedExport } from "@/modules/export/unfinished-export";
import { useT } from "@/i18n";
import { detachedModule } from "@/state/detach";
import { DismissButton } from "./DismissButton";

export function UnfinishedExportNotice() {
  const t = useT();
  const cut = useUnfinishedExport((s) => s.cut);
  // A pop-out window starts with a copy of what the main one keeps.
  if (!cut || detachedModule() !== null) return null;
  const { filename: name, at, total } = cut;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="sl-enter-rise mx-4 mb-2 flex max-w-xl self-center items-start gap-3 rounded border border-danger/40 bg-surface-2 px-4 py-3 text-[11px] text-text-secondary shadow-(--shadow-overlay)"
    >
      <span className="text-danger" aria-hidden="true">
        ⚠
      </span>
      <p className="min-w-0 flex-1 break-words text-text-primary">
        {total > 1 ? t("export.cut.many", { name, at, total }) : t("export.cut.one", { name })} {t("export.cut.why")}
      </p>
      <DismissButton onClick={dismissUnfinishedExport} />
    </div>
  );
}
