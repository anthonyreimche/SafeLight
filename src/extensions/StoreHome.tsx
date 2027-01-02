// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The Extensions store's home page: featured extensions on large tiles, the
// categories as pictures, the most installed and the newest. It offers what
// isn't installed. What was installed is read once, as the page opens, so a
// tile stays put when its Install is pressed.

import { useMemo, useState, type ReactNode } from "react";
import { useT } from "@/i18n";
import { LoadingDots } from "@/ui/components/LoadingDots";
import { reducedMotion } from "@/ui/reduced-motion";
import { ChevronButton } from "./ChevronButton";
import { LargeTile } from "./LargeTile";
import { EXPANDED_GRID, ExtensionCard, type CardManage } from "./StoreCards";
import { StoreRow } from "./StoreRow";
import { byPopularity } from "./store-categories";
import { NO_FILTERS, onlyCategory } from "./store-filters";
import { categoryPictures, featuredPages } from "./store-home";
import { tilePictures } from "./tile-media";
import { useExtStoreUI, useStoreVocabulary } from "./store-ui";
import type { ExtensionSearchResult, ExtensionThumbnail } from "./types";

function Heading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-1.5 flex min-h-5 items-center gap-2">
      <h2 className="text-[13px] font-semibold text-text-primary">{title}</h2>
      {children}
    </div>
  );
}

export function StoreHome({
  results,
  isFeaturable,
  isInstalled,
  manageFor,
  thumbs,
  busy,
  pending,
  expanded,
  onOpen,
  onInstall,
}: {
  /** The whole library, as far as it is offered here. */
  results: readonly ExtensionSearchResult[];
  isFeaturable: (r: ExtensionSearchResult) => boolean;
  isInstalled: (r: ExtensionSearchResult) => boolean;
  manageFor: (r: ExtensionSearchResult) => CardManage | undefined;
  thumbs: Record<string, ExtensionThumbnail>;
  busy: string | null;
  pending: ReadonlySet<string>;
  expanded: boolean;
  /** Open `repo`; `among` is the list it was picked from, to step through. */
  onOpen: (repo: string, among: string[]) => void;
  onInstall: (repo: string, r: ExtensionSearchResult) => void;
}) {
  const t = useT();
  const vocabulary = useStoreVocabulary();
  const setFilters = useExtStoreUI((s) => s.setFilters);
  const [owned] = useState(() => new Set(results.filter(isInstalled).map((r) => r.fullName)));
  const [now] = useState(Date.now);
  const [pageAt, setPageAt] = useState(0);
  const [playing, setPlaying] = useState(true);

  const fresh = results.filter((r) => !owned.has(r.fullName));
  const pages = featuredPages(fresh.filter(isFeaturable), now);
  const page = pages[Math.min(pageAt, pages.length - 1)] ?? [];
  const popular = [...fresh].sort(byPopularity).slice(0, expanded ? 12 : 9);
  const newest = [...fresh]
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))
    .slice(0, expanded ? 6 : 8);
  const pictures = useMemo(() => categoryPictures(results, vocabulary), [results, vocabulary]);
  const purposes = vocabulary.categories.filter((c) => pictures.has(c.slug));
  const moves = page.length > 0 && tilePictures(page[0])[0].kind === "clip" && !reducedMotion();
  const turn = (by: number) => setPageAt((at) => (Math.min(at, pages.length - 1) + by + pages.length) % pages.length);
  const open = (r: ExtensionSearchResult, among: ExtensionSearchResult[]) =>
    onOpen(r.fullName, among.map((a) => a.fullName));

  return (
    <div className="flex flex-col gap-4">
      {page.length > 0 && (
        <section>
          <Heading title={t("store.shelf.featured")}>
            <div className="flex-1" />
            {moves && (
              <button
                onClick={() => setPlaying((p) => !p)}
                className="text-text-secondary underline underline-offset-2 hover:text-text-primary"
              >
                {t(playing ? "store.home.pause" : "store.home.play")}
              </button>
            )}
            {pages.length > 1 && (
              <>
                <ChevronButton direction="left" label={t("store.home.previous")} onClick={() => turn(-1)} />
                <ChevronButton direction="right" label={t("store.home.next")} onClick={() => turn(1)} />
              </>
            )}
          </Heading>
          <div className={`grid grid-cols-[2fr_1fr] gap-2 ${expanded ? "grid-rows-[150px_150px]" : "grid-rows-[101px_101px]"}`}>
            {page.map((r, i) => (
              <LargeTile
                key={r.fullName}
                result={r}
                lead={i === 0}
                playing={playing}
                onOpen={() => open(r, page)}
                action={
                  isInstalled(r) ? (
                    <span className="text-on-media-muted">{t("welcome.install.installed")}</span>
                  ) : (
                    <button
                      disabled={busy !== null}
                      onClick={() => onInstall(r.fullName, r)}
                      className="rounded bg-white px-2 py-0.5 font-medium text-black hover:opacity-80 disabled:opacity-40"
                    >
                      {pending.has(r.fullName) ? (
                        <LoadingDots label={t("store.checking")} />
                      ) : busy === r.fullName ? (
                        "…"
                      ) : (
                        t("store.install")
                      )}
                    </button>
                  )
                }
              />
            ))}
          </div>
        </section>
      )}

      {purposes.length > 0 && (
        <section>
          <Heading title={t("store.home.purpose")} />
          <div className="grid grid-cols-5 gap-2">
            {purposes.map((c) => (
              <button
                key={c.slug}
                onClick={() => setFilters(onlyCategory(NO_FILTERS, c.slug))}
                title={c.description}
                className="flex flex-col overflow-hidden rounded border border-border-subtle bg-surface-2 text-left hover:bg-surface-3"
              >
                <span
                  aria-hidden="true"
                  className={`grid min-h-0 w-full gap-px bg-black ${expanded ? "aspect-[8/1] grid-cols-4" : "aspect-[2/1] grid-cols-2 grid-rows-2"}`}
                >
                  {pictures.get(c.slug)!.map((url) => (
                    <img
                      key={url}
                      src={url}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                      onError={(e) => (e.currentTarget.style.visibility = "hidden")}
                    />
                  ))}
                </span>
                <span className="w-full truncate px-2 py-1 font-medium text-text-primary">{c.label}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {popular.length > 0 && (
        <section>
          <Heading title={t("store.home.popular")}>
            <button
              onClick={() => setFilters({ ...NO_FILTERS, show: "available" })}
              className="text-text-secondary hover:text-text-primary hover:underline"
            >
              {t("store.updates.seeAll", { count: fresh.length })}
            </button>
          </Heading>
          <ol className={`grid grid-flow-col grid-rows-3 gap-x-3 gap-y-0.5 ${expanded ? "grid-cols-4" : "grid-cols-3"}`}>
            {popular.map((r, i) => (
              <li key={r.fullName} className="min-w-0">
                <StoreRow result={r} thumb={thumbs[r.fullName]} place={i + 1} onOpen={() => open(r, popular)} />
              </li>
            ))}
          </ol>
        </section>
      )}

      {newest.length > 0 && (
        <section>
          <Heading title={t("store.shelf.new")} />
          <div className={expanded ? EXPANDED_GRID : "grid grid-cols-4 gap-2"}>
            {newest.map((r, i) => (
              <ExtensionCard
                key={r.fullName}
                index={i}
                result={r}
                thumb={thumbs[r.fullName] ?? r.thumbnail ?? null}
                installing={busy === r.fullName}
                checking={pending.has(r.fullName)}
                installed={isInstalled(r)}
                manage={manageFor(r)}
                disabled={busy !== null}
                onOpen={() => open(r, newest)}
                onInstall={() => onInstall(r.fullName, r)}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
