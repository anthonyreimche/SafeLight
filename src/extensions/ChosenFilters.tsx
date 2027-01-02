// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The row over the Extensions store's results: how many there are, what was
// chosen to get them (a click takes one off), and their order.

import { useT, type CoreKey } from "@/i18n";
import { OTHER, shownCategory } from "./store-categories";
import { chosenFilters, NO_FILTERS, withoutFilter, type ChosenFilter, type StoreShow } from "./store-filters";
import { useExtStoreUI, useStoreVocabulary } from "./store-ui";
import { Select } from "@/ui/components/Select";

const SHOW_LABEL: Record<StoreShow, CoreKey> = {
  all: "store.show.all",
  installed: "store.show.installed",
  available: "store.show.available",
  updates: "store.nav.updates",
};

export function ChosenFilters({
  count,
  sort,
  sorts,
  onSort,
}: {
  /** Null while the results are still loading. */
  count: number | null;
  sort: string;
  sorts: { value: string; label: string }[];
  onSort: (sort: string) => void;
}) {
  const t = useT();
  const vocabulary = useStoreVocabulary();
  const filters = useExtStoreUI((s) => s.filters);
  const setFilters = useExtStoreUI((s) => s.setFilters);
  const chosen = chosenFilters(filters);

  const labelOf = (c: ChosenFilter): string => {
    const among = (list: readonly { slug: string; label: string }[]) =>
      list.find((e) => e.slug === c.value)?.label ?? c.value;
    switch (c.section) {
      case "author":
        return t("store.filters.by", { author: c.value });
      case "show":
        return t(SHOW_LABEL[c.value]);
      case "category":
        return among([...vocabulary.categories, shownCategory(t, OTHER)]);
      case "group":
        return among(vocabulary.groups ?? []);
      case "type":
        return among(vocabulary.types);
      case "ai":
        return t("store.filters.withoutAi");
    }
  };

  return (
    <div className="flex min-h-[26px] items-center gap-2">
      <h2 aria-live="polite" className="shrink-0 text-[13px] font-semibold text-text-primary">
        {count !== null && t("store.results", { count })}
      </h2>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
        {chosen.map((c) => {
          const label = labelOf(c);
          return (
            <button
              key={`${c.section}:${c.value}`}
              onClick={() => setFilters((f) => withoutFilter(f, c))}
              title={t("store.filters.remove", { name: label })}
              aria-label={t("store.filters.remove", { name: label })}
              className="max-w-full truncate rounded-full bg-slider-fill px-2 py-0.5 text-on-accent hover:opacity-80"
            >
              {label} ×
            </button>
          );
        })}
        {chosen.length > 1 && (
          <button
            onClick={() => setFilters(NO_FILTERS)}
            className="px-1 text-text-secondary underline underline-offset-2 hover:text-text-primary"
          >
            {t("store.filters.clear")}
          </button>
        )}
      </div>
      <Select value={sort} onChange={onSort} options={sorts} title={t("store.sort")} />
    </div>
  );
}
