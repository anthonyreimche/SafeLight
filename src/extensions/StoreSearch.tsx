// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The Extensions window's search field and Reload, for its title bar. Typing
// lists results in place of the home page; emptying the field brings it back.

import { useT } from "@/i18n";
import { useExtStoreUI } from "./store-ui";

export function StoreSearch() {
  const t = useT();
  const query = useExtStoreUI((s) => s.query);
  const setQuery = useExtStoreUI((s) => s.setQuery);
  const reload = useExtStoreUI((s) => s.reload);
  const native = window.safelightNative;
  return (
    <>
      <div className="relative flex items-center">
        <svg
          viewBox="0 0 16 16"
          aria-hidden="true"
          className="pointer-events-none absolute left-2 h-3 w-3 text-text-muted"
        >
          <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <line x1="10.5" y1="10.5" x2="14" y2="14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t(native ? "store.search.placeholder" : "store.search.placeholderBuiltIn")}
          aria-label={t("store.search.label")}
          spellCheck={false}
          autoFocus
          className="w-[26rem] rounded bg-surface-1 py-0.5 pl-7 pr-6 text-[11px] text-text-primary outline-none placeholder:text-text-muted focus:bg-surface-3"
        />
        {query && (
          <button
            onClick={() => setQuery("")}
            title={t("prefs.search.clear")}
            aria-label={t("prefs.search.clear")}
            className="absolute right-1 rounded px-1 text-[12px] leading-none text-text-muted hover:text-text-primary"
          >
            ×
          </button>
        )}
      </div>
      {native && (
        <button
          onClick={reload}
          title={t("store.reload")}
          aria-label={t("window.reload")}
          className="rounded px-1 text-[12px] leading-none text-text-muted hover:text-text-primary"
        >
          ↻
        </button>
      )}
    </>
  );
}
