// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The Extensions store's left rail: Updates, Browse and Dev, with
// the registry's categories listed under Browse. The list starts open; the
// chevron only shows or hides it, while the Browse label opens the home page and
// shows it.

import { useContext } from "react";
import { useT, type CoreKey } from "@/i18n";
import { useExtStoreUI, useStoreVocabulary } from "./store-ui";
import { ALL, OTHER, shownCategory } from "./store-categories";
import { StoreExpanded } from "./StoreCards";

export type StoreSection = "Updates" | "Browse" | "Dev";

const SECTION_NAMES: Record<StoreSection, CoreKey> = {
  Updates: "store.nav.updates",
  Browse: "store.nav.browse",
  Dev: "store.nav.dev",
};

const CATEGORY_LIST_ID = "store-rail-categories";

const rowText = (active: boolean) =>
  active ? "text-text-primary" : "text-text-secondary hover:text-text-primary";

export function StoreRail({
  sections,
  section,
  onSection,
  badges = {},
  categories,
  counts,
  showOther,
}: {
  sections: StoreSection[];
  section: StoreSection;
  onSection: (s: StoreSection) => void;
  badges?: Partial<Record<StoreSection, number>>;
  /** List the categories under Browse (Browse needs the desktop bridge). */
  categories: boolean;
  /** How many extensions each category lists, by slug. */
  counts: ReadonlyMap<string, number>;
  /** Something not installed has no category, so Other has members. */
  showOther: boolean;
}) {
  const browse = useExtStoreUI((s) => s.browse);
  const wide = useContext(StoreExpanded);
  const expanded = useExtStoreUI((s) => s.railExpanded);
  const t = useT();
  const vocabulary = useStoreVocabulary();
  const onBrowse = section === "Browse";
  const listed = categories && expanded;
  const browseActive = onBrowse && (browse === "home" || !listed);

  const open = (key: string) => {
    onSection("Browse");
    useExtStoreUI.getState().openCategory(key);
  };
  const categoryRow = (slug: string, label: string) => {
    const active = onBrowse && browse === slug;
    return (
      <li key={slug}>
        <button
          onClick={() => open(slug)}
          title={label}
          aria-current={active ? "page" : undefined}
          className={`flex w-full items-baseline gap-2 py-1 pl-5 pr-3 text-left text-[11px] tracking-wider ${
            active ? "bg-surface-3" : ""
          } ${rowText(active)}`}
        >
          <span className="min-w-0 flex-1 truncate">{label}</span>
          <span aria-hidden="true" className="text-[9px] tracking-normal text-text-muted">
            {counts.get(slug) || null}
          </span>
        </button>
      </li>
    );
  };

  return (
    <nav
      aria-label={t("shell.extensions")}
      className={`${wide ? "w-52" : "w-48"} shrink-0 overflow-y-auto border-r border-border bg-surface-0/40 py-2`}
    >
      {sections.map((s) =>
        s === "Browse" ? (
          <div key={s}>
            <div className={`flex items-center ${browseActive ? "bg-surface-3" : ""}`}>
              <button
                onClick={() => {
                  onSection("Browse");
                  useExtStoreUI.getState().goHome();
                }}
                aria-current={browseActive ? "page" : undefined}
                className={`min-w-0 flex-1 px-3 py-1.5 text-left text-[11px] tracking-wider ${rowText(browseActive)}`}
              >
                {t(SECTION_NAMES.Browse)}
              </button>
              {categories && (
                <button
                  onClick={() => useExtStoreUI.getState().toggleRail()}
                  aria-expanded={expanded}
                  aria-controls={CATEGORY_LIST_ID}
                  aria-label={t(expanded ? "store.nav.hideCategories" : "store.nav.showCategories")}
                  className="px-2 py-1.5 text-[10px] text-text-muted hover:text-text-primary"
                >
                  {expanded ? "▾" : "▸"}
                </button>
              )}
            </div>
            {categories && (
              <ul id={CATEGORY_LIST_ID} aria-label={t("store.nav.categories")} hidden={!listed}>
                {listed && categoryRow(ALL.slug, shownCategory(t, ALL).label)}
                {listed && vocabulary.categories.map((c) => categoryRow(c.slug, c.label))}
                {listed && showOther && categoryRow(OTHER.slug, shownCategory(t, OTHER).label)}
              </ul>
            )}
          </div>
        ) : (
          <button
            key={s}
            onClick={() => onSection(s)}
            aria-current={section === s ? "page" : undefined}
            className={`flex w-full items-center gap-1.5 px-3 py-1.5 text-left text-[11px] tracking-wider ${
              section === s ? "bg-surface-3" : ""
            } ${rowText(section === s)}`}
          >
            <span>{t(SECTION_NAMES[s])}</span>
            {(badges[s] ?? 0) > 0 && (
              <span className="rounded-full bg-slider-fill px-1.5 text-[9px] font-medium leading-[14px] text-on-accent">
                {badges[s]}
              </span>
            )}
          </button>
        ),
      )}
    </nav>
  );
}
