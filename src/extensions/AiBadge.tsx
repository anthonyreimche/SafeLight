// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The Extensions store's AI chip: the author's own word on where the
// extension's model runs. Apart from TrustBadges, and neutral in colour,
// because nobody has checked it.

import { useT } from "@/i18n";
import type { AiUse } from "./types";

export function AiBadge({ use }: { use: AiUse }) {
  const t = useT();
  return (
    <span
      title={t(`extensions.ai.${use}.tooltip`)}
      className="shrink-0 rounded bg-surface-3 px-1 py-px text-[9px] text-text-muted"
    >
      {t(`extensions.ai.${use}`)}
    </span>
  );
}
