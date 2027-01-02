// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Who made the extensions listed below it, when the list is one developer's.

import { intlLocales, useLanguage, useT } from "@/i18n";
import type { ExtensionSearchResult } from "./types";

export function DeveloperHead({ login, work }: { login: string; work: readonly ExtensionSearchResult[] }) {
  const t = useT();
  const language = useLanguage();
  const installs = work.reduce((sum, r) => sum + (r.downloads ?? 0), 0);
  return (
    <div className="flex items-center gap-2.5">
      <img
        src={work.find((r) => r.avatarUrl)?.avatarUrl ?? `https://github.com/${login}.png?size=120`}
        alt=""
        referrerPolicy="no-referrer"
        className="h-10 w-10 rounded bg-surface-2 object-cover"
        onError={(e) => (e.currentTarget.style.visibility = "hidden")}
      />
      <div className="min-w-0">
        <h3 className="truncate text-[17px] font-semibold leading-snug text-text-primary">{login}</h3>
        <p className="text-text-secondary">
          {installs > 0
            ? t("store.author.work", {
                count: work.length,
                installs: new Intl.NumberFormat(intlLocales(language)).format(installs),
              })
            : t("store.results", { count: work.length })}
        </p>
      </div>
    </div>
  );
}
