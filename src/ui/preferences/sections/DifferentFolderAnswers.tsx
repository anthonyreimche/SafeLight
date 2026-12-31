// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useEffect, useState } from "react";
import type { RefusedCatalog } from "@/project/kept-match";
import { differentFolderAnswers, takeKeptCatalogue, useProjectStore } from "@/project/project-store";
import { btnCls } from "@/ui/preferences/fields";
import { useT } from "@/i18n";

/** The catalogues kept on this computer that the person said aren't those of the
 *  open project's folder, once known. */
export function useDifferentFolderAnswers(): RefusedCatalog[] {
  const root = useProjectStore((p) => p.root);
  const kept = useProjectStore((p) => p.keptOnThisComputer);
  const opening = useProjectStore((p) => p.opening);
  const [answers, setAnswers] = useState<RefusedCatalog[]>([]);
  useEffect(() => {
    setAnswers([]);
    if (!root || kept || opening) return;
    let left = false;
    differentFolderAnswers().then(
      (found) => {
        if (!left) setAnswers(found);
      },
      (error: unknown) => console.warn("[project] the answers about this folder couldn't be read:", error),
    );
    return () => void (left = true);
  }, [root, kept, opening]);
  return answers;
}

/** Each answer, with the button that takes it back. */
export function DifferentFolderAnswers({ answers }: { answers: readonly RefusedCatalog[] }) {
  const t = useT();
  return answers.map((answer) => {
    const { kept, original } = answer;
    return (
      <div key={kept.dir} className="not-first:mt-2">
        <div className="text-[11px] text-text-secondary" title={t("prefs.previews.refused.tooltip")}>
          {t("prefs.previews.refused", { last: kept.path })}
        </div>
        <button
          className={`${btnCls} mt-1.5 disabled:cursor-default disabled:opacity-45`}
          disabled={original !== null}
          title={
            original === null
              ? t("prefs.previews.sameFolder.tooltip")
              : t("prefs.previews.sameFolder.original", { path: original })
          }
          onClick={() => void takeKeptCatalogue(answer)}
        >
          {t("prefs.previews.sameFolder")}
        </button>
      </div>
    );
  });
}
