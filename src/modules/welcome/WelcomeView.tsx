// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Startup welcome grid: recently opened project folders shown as cover cards.
// Clicking a card opens it through the same path as "Open Folder" (no
// re-import), which is why launch lands here instead of auto-reopening the last
// project.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSlot } from "@/extensions/registry";
import { Slot } from "@/extensions/Slot";
import { useT, type Translate } from "@/i18n";
import { useProjectStore } from "@/project/project-store";
import {
  listRecentProjects,
  removeRecentProject,
  type RecentProject,
} from "@/project/recent";
import { dragBarStyle, noDragStyle, useTitleBarOverlay } from "@/ui/window-chrome";
import { ReportIssueButton } from "@/ui/components/ReportIssueButton";
import { Skeleton } from "@/ui/components/Skeleton";
import { useDelayedFlag } from "@/ui/use-delayed-flag";
import { reducedMotion } from "@/ui/reduced-motion";
import { EASE_OUT, MOTION_MS } from "@/ui/motion";
import { keepCardsClear } from "./clip";
import { useSetupStore } from "./setup/setup-store";
import { createWelcomeStage, type WelcomeStageHandle } from "./stage";
import { WelcomeStageProvider } from "./stage-context";

function timeAgo(ts: number, t: Translate): string {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return t("welcome.recent.justNow");
  const m = Math.floor(s / 60);
  if (m < 60) return t("welcome.recent.minutesAgo", { count: m });
  const h = Math.floor(m / 60);
  if (h < 24) return t("welcome.recent.hoursAgo", { count: h });
  const d = Math.floor(h / 24);
  if (d < 30) return t("welcome.recent.daysAgo", { count: d });
  return new Date(ts).toLocaleDateString();
}

function FolderIcon() {
  return (
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
    </svg>
  );
}

interface Card extends RecentProject {
  coverUrl: string | null;
}

const GRID = "grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4";

/** Cards in the shape of the recents, standing in while the list is read. */
function SkeletonCards() {
  return (
    <div className={`sl-enter-fade ${GRID}`} aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="overflow-hidden rounded-lg border border-border bg-surface-1">
          <Skeleton className="aspect-[4/3] w-full rounded-none" />
          <div className="flex flex-col gap-1.5 px-3 py-2.5">
            <Skeleton className="h-3 w-2/3" />
            <Skeleton className="h-2.5 w-full" />
            <Skeleton className="h-2 w-1/4" />
          </div>
        </div>
      ))}
    </div>
  );
}

function RecentCard({
  card: c,
  index,
  opening,
  staged,
  onOpen,
  onRemove,
}: {
  card: Card;
  index: number;
  opening: boolean;
  /** An extension draws behind the cards and needs to know where they are. */
  staged: boolean;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const [coverLoaded, setCoverLoaded] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);

  // Cascade in like the store's cards. Script-driven, so it asks for Reduce motion itself.
  useEffect(() => {
    const el = ref.current;
    if (
      !el ||
      typeof el.animate !== "function" ||
      reducedMotion() ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const anim = el.animate(
      [
        { opacity: 0, transform: "translateY(6px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 240, delay: Math.min(index * 35, 420), easing: "ease-out", fill: "backwards" },
    );
    return () => anim.cancel();
    // Mount-only: index is the position the card arrives at.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div ref={ref} className="group relative">
      <button
        data-welcome-card={staged ? c.id : undefined}
        onClick={onOpen}
        disabled={opening}
        title={c.path ?? c.name}
        className="flex w-full flex-col overflow-hidden rounded-lg border border-border bg-surface-1 text-left transition hover:border-text-muted disabled:opacity-60"
      >
        <div className="aspect-[4/3] w-full overflow-hidden bg-surface-2">
          {c.coverUrl && !coverFailed ? (
            <div className="relative h-full w-full">
              {!coverLoaded && <Skeleton className="absolute inset-0 rounded-none" />}
              <img
                src={c.coverUrl}
                alt=""
                draggable={false}
                className="h-full w-full object-cover"
                style={{
                  opacity: coverLoaded ? 1 : 0,
                  transition: `opacity ${MOTION_MS}ms ${EASE_OUT}`,
                }}
                onLoad={() => setCoverLoaded(true)}
                onError={() => setCoverFailed(true)}
              />
            </div>
          ) : (
            <div className="flex h-full w-full items-center justify-center text-text-muted">
              <FolderIcon />
            </div>
          )}
        </div>
        <div className="flex flex-col gap-0.5 px-3 py-2">
          <span className="truncate text-sm font-medium text-text-primary">
            {c.name}
          </span>
          <span className="truncate text-[11px] text-text-muted">
            {c.path ??
              t(c.source ? "welcome.recent.webFolder" : "welcome.recent.browserFolder")}
          </span>
          <span className="text-[10px] text-text-muted">
            {timeAgo(c.openedAt, t)}
          </span>
        </div>
      </button>
      <button
        onClick={onRemove}
        title={t("welcome.recent.remove")}
        aria-label={t("welcome.recent.removeNamed", { name: c.name })}
        className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded bg-black/60 text-sm text-on-media-muted opacity-50 hover:text-on-media focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100"
      >
        <span aria-hidden="true">×</span>
      </button>
    </div>
  );
}

export function WelcomeView() {
  const covered = useSetupStore((s) => s.phase === "open");
  const hasBackground = useSlot("welcome-background").length > 0 && !covered;
  const hasTools = useSlot("welcome-toolbar").length > 0 && !covered;
  const staged = hasBackground || hasTools;
  useTitleBarOverlay("--color-surface-0", { clear: hasBackground }); // welcome view sits on surface-0
  const rootRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const [handle, setHandle] = useState<WelcomeStageHandle | null>(null);
  const t = useT();
  const openProjectPicker = useProjectStore((s) => s.openProjectPicker);
  const openRecent = useProjectStore((s) => s.openRecent);
  const opening = useProjectStore((s) => s.opening);
  const recentsRevision = useProjectStore((s) => s.recentsRevision);
  const [cards, setCards] = useState<Card[] | null>(null);
  const showSkeletons = useDelayedFlag(cards === null);

  useEffect(() => {
    let alive = true;
    void listRecentProjects().then((list) => {
      if (alive) setCards(list.map((p) => ({ ...p, coverUrl: p.cover ? URL.createObjectURL(p.cover) : null })));
    });
    return () => {
      alive = false;
    };
  }, [recentsRevision]);

  // A cover's URL lasts as long as its card is listed: an extension may be reading it (api.welcome).
  const coverUrls = useRef<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const listed = new Set((cards ?? []).flatMap((c) => c.coverUrl ?? []));
    for (const url of coverUrls.current) if (!listed.has(url)) URL.revokeObjectURL(url);
    coverUrls.current = listed;
  }, [cards]);
  useEffect(
    () => () => {
      for (const url of coverUrls.current) URL.revokeObjectURL(url);
    },
    [],
  );

  useLayoutEffect(() => {
    const root = rootRef.current;
    const header = headerRef.current;
    if (!staged || !root) return;
    const made = createWelcomeStage({ root, header });
    setHandle(made);
    return () => {
      made.dispose();
      setHandle(null);
    };
  }, [staged]);

  useLayoutEffect(() => {
    handle?.setCovers(new Map((cards ?? []).map((c) => [c.id, c.coverUrl])));
  }, [handle, cards, hasBackground]);

  useLayoutEffect(() => {
    if (handle && layerRef.current) return keepCardsClear(layerRef.current, handle.stage);
  }, [handle, hasBackground]);

  const remove = async (id: string) => {
    await removeRecentProject(id);
    setCards((cs) => (cs ? cs.filter((c) => c.id !== id) : cs));
  };

  const emptyList = (
    <>
      <p className="text-sm">{t("welcome.recent.empty")}</p>
      <button
        onClick={() => void openProjectPicker()}
        className="rounded bg-surface-3 px-3 py-1.5 text-xs text-text-secondary hover:bg-surface-4 hover:text-text-primary"
      >
        {t("welcome.recent.getStarted")}
      </button>
    </>
  );

  return (
    <WelcomeStageProvider value={handle?.stage ?? null}>
      <div ref={rootRef} className={`${staged ? "relative " : ""}flex h-full flex-col bg-surface-0 text-text-primary`}>
        {hasBackground && handle && (
          <div ref={layerRef} aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <Slot name="welcome-background" />
          </div>
        )}
        <header
          ref={headerRef}
          className={`${staged ? "relative " : ""}flex h-[38px] shrink-0 items-center justify-between px-8`}
          style={dragBarStyle}
        >
          <div className="flex items-baseline gap-3">
            <span className="text-sm font-semibold tracking-[0.3em] text-text-secondary">
              SAFELIGHT
            </span>
            <span className="text-xs text-text-muted">{t("welcome.recent.title")}</span>
          </div>
          <div className="flex items-center gap-2" style={noDragStyle}>
            {hasTools && <Slot name="welcome-toolbar" />}
            <ReportIssueButton className="rounded px-2 py-1 text-text-secondary transition-colors hover:text-text-primary" />
            <button
              onClick={() => void openProjectPicker()}
              disabled={opening}
              className="rounded bg-slider-fill px-4 py-1.5 text-xs font-medium text-on-accent hover:opacity-90 disabled:opacity-60"
            >
              {t("welcome.openFolder")}
            </button>
          </div>
        </header>

        <div className={`${staged ? "relative " : ""}min-h-0 flex-1 overflow-y-auto px-8 pb-10`}>
          {cards === null ? (
            showSkeletons ? <SkeletonCards /> : null
          ) : cards.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-text-muted">
              {hasBackground ? (
                <div data-welcome-card="" className="flex flex-col items-center gap-3 rounded-lg border border-border bg-surface-0 px-8 py-6">
                  {emptyList}
                </div>
              ) : (
                emptyList
              )}
            </div>
          ) : (
            <div className={GRID}>
              {cards.map((c, i) => (
                <RecentCard
                  key={c.id}
                  card={c}
                  index={i}
                  opening={opening}
                  staged={staged}
                  onOpen={() => void openRecent(c)}
                  onRemove={() => void remove(c.id)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </WelcomeStageProvider>
  );
}
