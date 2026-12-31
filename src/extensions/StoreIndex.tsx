// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The top of the Browse home page: every category with its groups under it, so
// someone who knows the job but not an extension's name is one click from the
// few that do it.

import { useContext } from "react";
import { useT } from "@/i18n";
import { StoreExpanded } from "./StoreCards";
import { groupsUnder } from "./store-categories";
import { useExtStoreUI, useStoreVocabulary } from "./store-ui";

export function StoreIndex({ counts }: { counts: ReadonlyMap<string, number> }) {
  const t = useT();
  const vocabulary = useStoreVocabulary();
  const openCategory = useExtStoreUI((s) => s.openCategory);
  const wide = useContext(StoreExpanded);
  const has = (slug: string) => (counts.get(slug) ?? 0) > 0;
  if (!vocabulary.groups?.some((g) => has(g.slug))) return null;
  // In the pop-up the columns sit over the picture cards below: four of w-44, 8 px apart.
  return (
    <nav
      aria-label={t("store.nav.byJob")}
      className={wide ? "columns-5 gap-4" : "max-w-[45.5rem] columns-4 gap-2"}
    >
      {vocabulary.categories
        .filter((c) => has(c.slug))
        .map((c) => (
          <section key={c.slug} className="mb-2.5 break-inside-avoid">
            <button
              onClick={() => openCategory(c.slug)}
              title={c.description}
              className="block w-full truncate py-0.5 text-left font-medium text-text-primary hover:underline"
            >
              {c.label}
            </button>
            <ul>
              {groupsUnder(c.slug, vocabulary)
                .filter((g) => has(g.slug))
                .map((g) => (
                  <li key={g.slug}>
                    <button
                      onClick={() => openCategory(c.slug, g.slug)}
                      title={g.label}
                      className="flex w-full items-baseline gap-1.5 py-0.5 text-left text-text-secondary hover:text-text-primary"
                    >
                      <span className="truncate">{g.label}</span>
                      <span aria-hidden="true" className="text-[9px] text-text-muted">
                        {counts.get(g.slug)}
                      </span>
                    </button>
                  </li>
                ))}
            </ul>
          </section>
        ))}
    </nav>
  );
}
