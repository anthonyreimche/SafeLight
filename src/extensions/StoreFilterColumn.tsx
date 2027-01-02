// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The Extensions store's filter column: Home, then every way to narrow the
// list, always in the same place. A name shows only what it says; its box adds
// it to what is already chosen. Each count is what choosing that option would
// list, so an option that would list nothing is dimmed but never moves.

import { useId, type ReactNode } from "react";
import { useT, type CoreKey } from "@/i18n";
import type { StarterKit } from "@/modules/welcome/setup/kits";
import { Checkbox } from "./ui-kit";
import { groupsUnder, OTHER, shownCategory } from "./store-categories";
import {
  categoryState,
  onlyCategory,
  onlyGroup,
  toggleCategory,
  toggleGroup,
  toggleType,
  type OptionCounts,
  type StoreShow,
} from "./store-filters";
import { useExtStoreUI, useStoreVocabulary } from "./store-ui";

const SHOWS: { value: StoreShow; label: CoreKey }[] = [
  { value: "all", label: "store.show.all" },
  { value: "installed", label: "store.show.installed" },
  { value: "available", label: "store.show.available" },
];

const ROW = "flex h-[22px] items-center gap-2 pr-3 hover:bg-surface-3/40 hover:text-text-primary";

function Count({ n }: { n: number }) {
  return (
    <span aria-hidden="true" className="text-[9px] text-text-muted">
      {n}
    </span>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="mt-3">
      <h3 id={id} className="px-3 pb-0.5 font-semibold text-text-primary">
        {title}
      </h3>
      {children}
    </div>
  );
}

/** One option of several. */
function Pick({
  group,
  label,
  checked,
  onPick,
  children,
}: {
  group: string;
  label: string;
  checked: boolean;
  onPick: () => void;
  children?: ReactNode;
}) {
  return (
    <label className={`${ROW} cursor-pointer pl-3 ${checked ? "text-text-primary" : "text-text-secondary"}`}>
      <input type="radio" name={group} checked={checked} onChange={onPick} aria-label={label} />
      <span title={label} className="min-w-0 flex-1 truncate">
        {label}
      </span>
      {children}
    </label>
  );
}

/** An option that adds to the others; its name can show it alone. */
function Tick({
  label,
  checked,
  count,
  nested = false,
  onToggle,
  onOnly,
}: {
  label: string;
  checked: boolean | "mixed";
  count: number;
  nested?: boolean;
  onToggle: () => void;
  onOnly?: () => void;
}) {
  const t = useT();
  const on = checked !== false;
  return (
    <div
      className={`${ROW} ${nested ? "pl-7" : "pl-3"} ${on ? "text-text-primary" : "text-text-secondary"} ${
        count === 0 && !on ? "opacity-45" : ""
      }`}
    >
      <Checkbox checked={checked} onChange={onToggle} ariaLabel={label} />
      <button
        onClick={onOnly ?? onToggle}
        title={onOnly ? t("store.filters.only", { name: label }) : label}
        className="h-full min-w-0 flex-1 truncate text-left"
      >
        {label}
      </button>
      <Count n={count} />
    </div>
  );
}

export function StoreFilterColumn({
  listing,
  counts,
  kits,
  updates,
  showOther,
  devPage,
  expanded,
}: {
  /** There is a library to filter: false in the plain browser build. */
  listing: boolean;
  counts: OptionCounts;
  kits: readonly StarterKit[];
  /** How many updates are waiting to be taken. */
  updates: number;
  /** Something has no category, so Other has members. */
  showOther: boolean;
  /** Developer Tools is running, and adds its page. */
  devPage: boolean;
  expanded: boolean;
}) {
  const t = useT();
  const vocabulary = useStoreVocabulary();
  const { home, query, dev, kit, filters, setFilters, goHome, openDev, openKit } = useExtStoreUI();
  const name = useId();
  const listed = !home && !dev && kit === null;
  const atHome = home && !query.trim();

  return (
    <nav
      aria-label={t("store.filters")}
      className={`${expanded ? "w-56" : "w-[13.25rem]"} sl-quiet-boxes shrink-0 overflow-y-auto border-r border-border bg-surface-0/40 py-2 text-[11px]`}
    >
      <button
        onClick={goHome}
        aria-current={atHome ? "page" : undefined}
        className={`w-full px-3 py-1.5 text-left font-semibold hover:text-text-primary ${
          atHome ? "bg-surface-3 text-text-primary" : "text-text-secondary"
        }`}
      >
        {t("store.nav.home")}
      </button>
      {listing && (
        <>
          <Section title={t("store.show")}>
            {SHOWS.map(({ value, label }) => (
              <Pick
                key={value}
                group={`${name}-show`}
                label={t(label)}
                checked={listed && filters.show === value}
                onPick={() => setFilters((f) => ({ ...f, show: value }))}
              >
                <Count n={counts.show(value)} />
              </Pick>
            ))}
            <Pick
              group={`${name}-show`}
              label={t("store.nav.updates")}
              checked={listed && filters.show === "updates"}
              onPick={() => setFilters((f) => ({ ...f, show: "updates" }))}
            >
              {updates > 0 && (
                <span className="rounded-full bg-slider-fill px-1.5 text-[9px] font-medium leading-[14px] text-on-accent">
                  {updates}
                </span>
              )}
            </Pick>
          </Section>

          <Section title={t("store.filters.purpose")}>
            {[...vocabulary.categories, ...(showOther ? [shownCategory(t, OTHER)] : [])].map((c) => {
              const state = categoryState(filters, c.slug, vocabulary);
              return (
                <div key={c.slug}>
                  <Tick
                    label={c.label}
                    checked={state === "some" ? "mixed" : state === "all"}
                    count={counts.category(c.slug)}
                    onToggle={() => setFilters((f) => toggleCategory(f, c.slug, vocabulary))}
                    onOnly={() => setFilters((f) => onlyCategory(f, c.slug))}
                  />
                  {state !== "none" &&
                    groupsUnder(c.slug, vocabulary).map((g) => (
                      <Tick
                        key={g.slug}
                        nested
                        label={g.label}
                        checked={filters.groups.includes(g.slug)}
                        count={counts.group(g.slug)}
                        onToggle={() => setFilters((f) => toggleGroup(f, g.slug, vocabulary))}
                        onOnly={() => setFilters((f) => onlyGroup(f, g.slug))}
                      />
                    ))}
                </div>
              );
            })}
          </Section>

          <Section title={t("store.filters.kind")}>
            {vocabulary.types.map((type) => (
              <Tick
                key={type.slug}
                label={type.label}
                checked={filters.types.includes(type.slug)}
                count={counts.type(type.slug)}
                onToggle={() => setFilters((f) => toggleType(f, type.slug))}
              />
            ))}
            <Tick
              label={t("store.filters.withoutAi")}
              checked={filters.withoutAi}
              count={counts.withoutAi}
              onToggle={() => setFilters((f) => ({ ...f, withoutAi: !f.withoutAi }))}
            />
          </Section>

          {kits.length > 0 && (
            <Section title={t("store.shelf.kits")}>
              {kits.map((k) => (
                <Pick
                  key={k.id}
                  group={`${name}-kit`}
                  label={k.name}
                  checked={kit === k.id}
                  onPick={() => openKit(k.id)}
                >
                  <Count n={k.extensions.length} />
                </Pick>
              ))}
            </Section>
          )}
        </>
      )}
      {devPage && (
        <button
          onClick={openDev}
          aria-current={dev ? "page" : undefined}
          className={`mt-3 w-full px-3 py-1.5 text-left hover:text-text-primary ${
            dev ? "bg-surface-3 text-text-primary" : "text-text-secondary"
          }`}
        >
          {t("store.nav.dev")}
        </button>
      )}
    </nav>
  );
}
