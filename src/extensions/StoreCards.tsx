// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The Extensions store's browse cards: a shelf (one labelled, sideways-
// scrolling row), the preview card itself, and the small section label. Shared
// by the Browse pages and the detail page's related shelves.

import { createContext, useContext, useEffect, useRef, useState, type MouseEvent } from "react";
import type { ExtensionSearchResult, ExtensionThumbnail, StoreVocabulary } from "./types";
import { useT } from "@/i18n";
import { reducedMotion } from "@/ui/reduced-motion";
import { LoadingDots } from "@/ui/components/LoadingDots";
import { useBannedReason, useIsVerified } from "./trust";
import { AiBadge } from "./AiBadge";
import { FlaggedBadge, VerifiedBadge } from "./TrustBadges";
import { useStoreVocabulary } from "./store-ui";
import { useRunningPlugins } from "./running-plugins";
import { categoriesOf, typeOf } from "./store-categories";
import { installBlock, runnableVersion } from "./release-picks";
import { useLatestRemote } from "./use-latest-remote";
import { Switch } from "@/ui/components/Switch";
import { ContextMenu, type ContextMenuEntry } from "@/ui/components/ContextMenu";
import { DiscontinuedBar } from "./DiscontinuedBar";
import type { Discontinued } from "./discontinued";
import { stageFailureNote, useStageFailuresOf } from "@/rendering/render-bridge/stage-failures";
import { callbackFailureText, useCallbackFailures } from "./guard";
import { startFailureText, useStartFailures } from "./start-failures";

/** True while the Extensions window is maximized: the store spreads out, with
 *  wrapping card grids in place of sideways-scrolling rows. */
export const StoreExpanded = createContext(false);

/** Card grid for the expanded store: as many columns as fit the window. */
export const EXPANDED_GRID = "grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-2";

/** Text cards in the same two cases. */
export const TEXT_GRID = "grid grid-cols-3 gap-2";
export const EXPANDED_TEXT_GRID = "grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-2";

/** A card that leads with its picture, or one that is all name and line: what
 *  it does reads in full, and twice as many fit. */
export type CardLayout = "picture" | "text";

/** How many text cards a home shelf shows: two rows. */
export const TEXT_SHELF_LIMIT = 6;

/** How many cards a shelf shows. */
export const SHELF_LIMIT = 12;

/** No Install button waiting on its review check. */
export const NOTHING_PENDING: ReadonlySet<string> = new Set();

/** "{first category} · {type}", either part left out when absent. */
export function cardTag(result: ExtensionSearchResult, vocab: StoreVocabulary): string {
  return [categoriesOf(result, vocab)[0]?.label, typeOf(result, vocab)?.label]
    .filter((part): part is string => !!part)
    .join(" · ");
}

// One App-Store-style "shelf": a labelled, horizontally-scrolling row of cards
// (Featured / New / Popular / Recently updated). Each card keeps a fixed width so
// the row scrolls sideways instead of wrapping; the expanded store has room to
// wrap them into a grid instead. Reuses ExtensionCard, so install /
// open / thumbnail behaviour matches the flat grid exactly.
export function Shelf({
  title,
  items,
  thumbs,
  busy,
  pending = NOTHING_PENDING,
  layout = "picture",
  more,
  onOpen,
  onInstall,
  isInstalled,
  manageFor,
}: {
  title: string;
  layout?: CardLayout;
  /** Where the rest are, when the shelf shows only some. */
  more?: { label: string; onOpen: () => void };
  items: ExtensionSearchResult[];
  thumbs: Record<string, ExtensionThumbnail>;
  busy: string | null;
  /** The spec whose review check is running. */
  /** Specs whose review check is running. */
  pending?: ReadonlySet<string>;
  onOpen: (repo: string) => void;
  onInstall: (repo: string, r: ExtensionSearchResult) => void;
  /** Cards of installed extensions show "Installed" in place of Install. */
  isInstalled?: (r: ExtensionSearchResult) => boolean;
  /** An installed extension's controls, which its card shows instead. */
  manageFor?: (r: ExtensionSearchResult) => CardManage | undefined;
}) {
  const expanded = useContext(StoreExpanded);
  const wrap = expanded || layout === "text";
  const grid = layout === "text" ? (expanded ? EXPANDED_TEXT_GRID : TEXT_GRID) : EXPANDED_GRID;
  return (
    <div>
      <div className="flex items-baseline gap-2">
        <SectionLabel>{title}</SectionLabel>
        {more && (
          <button onClick={more.onOpen} className="text-[10px] text-text-secondary hover:text-text-primary">
            {more.label}
          </button>
        )}
      </div>
      <div className={wrap ? `mt-1 ${grid}` : "mt-1 flex gap-2 overflow-x-auto pb-1"}>
        {items.map((r, i) => (
          <div key={r.fullName} className={wrap ? "grid" : "w-44 shrink-0"}>
            <ExtensionCard
              index={i}
              layout={layout}
              result={r}
              thumb={thumbs[r.fullName] ?? r.thumbnail ?? null}
              installing={busy === r.fullName}
              checking={pending.has(r.fullName)}
              installed={isInstalled?.(r) ?? false}
              manage={manageFor?.(r)}
              disabled={busy !== null}
              onOpen={() => onOpen(r.fullName)}
              onInstall={() => void onInstall(r.fullName, r)}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

/** An installed extension's controls on its card. */
export interface CardManage {
  id: string;
  version: string;
  enabled: boolean;
  /** Core: always on, never removed. */
  locked: boolean;
  /** No GitHub repo behind it, so no owner avatar to show. */
  local: boolean;
  discontinued: Discontinued | null;
  /** Present when a newer release can be installed. */
  onUpdate?: () => void;
  onToggle: () => void;
  /** The ⚙ menu, also shown on a right-click: settings, versions, uninstall. */
  menu: ContextMenuEntry[];
  onInstallReplacement: (repo: string) => void;
  onUninstall?: () => void;
}

/** Why an extension isn't running as it should: it didn't start, a stage
 *  wouldn't build, or a callback kept throwing. */
export function FailureNotes({ id }: { id: string }) {
  const t = useT();
  const stageFailures = useStageFailuresOf(id);
  const callbackFailure = useCallbackFailures((s) => s[id]);
  const startFailure = useStartFailures((s) => s[id]);
  return (
    <>
      {startFailure && (
        <div className="whitespace-normal break-words text-danger" title={startFailure.message}>
          {startFailureText(t, startFailure)}
        </div>
      )}
      {stageFailures.map((f) => (
        <div key={f.stageId} className="truncate text-danger" title={f.log}>
          {stageFailureNote(t, f)}
        </div>
      ))}
      {callbackFailure && (
        <div className="truncate text-danger" title={callbackFailure.error}>
          {callbackFailureText(t, callbackFailure)}
        </div>
      )}
    </>
  );
}

// A browse-result card. The picture layout has the repo thumbnail, name,
// description and category · type tag; the text layout the name and
// description. Clicking the body opens the detail page; Install stays inline. An
// installed extension's card has its controls in Install's place.
export function ExtensionCard({
  index,
  layout = "picture",
  result,
  thumb,
  installing,
  checking = false,
  installed = false,
  manage,
  disabled,
  onOpen,
  onInstall,
}: {
  index: number;
  layout?: CardLayout;
  result: ExtensionSearchResult;
  /** Resolved thumbnail (icon / social preview / avatar). Null until the parent's
   *  batched resolution lands — we then fall back to the owner avatar. */
  thumb: ExtensionThumbnail | null;
  installing: boolean;
  /** Its review check is running: the button says so and takes no second click. */
  checking?: boolean;
  /** Already installed: shows "Installed" in place of the Install button. */
  installed?: boolean;
  manage?: CardManage;
  disabled: boolean;
  onOpen: () => void;
  onInstall: () => void;
}) {
  const t = useT();
  const vocabulary = useStoreVocabulary();
  const tag = cardTag(result, vocabulary);
  const name = result.name ?? result.fullName.split("/")[1] ?? result.fullName;
  // A version a workspace keeps (#332) running in place of the installed one.
  const kept = useRunningPlugins(
    (s) => s.instances.find((i) => i.id === manage?.id && i.source === "locked")?.version ?? null,
  );
  const verified = useIsVerified(result.fullName);
  const banned = useBannedReason(result.fullName);
  // A latest this build can't run gives way to the newest version that does;
  // with none, the extension doesn't exist here and the card isn't drawn.
  const owned = installed || !!manage;
  const registryBlock = installBlock(t, result.versions, __APP_VERSION__);
  const remote = useLatestRemote(result.fullName, registryBlock !== null && !owned);
  const runsHere = owned || registryBlock === null || !!runnableVersion(remote, __APP_VERSION__);
  const cardRef = useRef<HTMLDivElement>(null);
  const owner = result.fullName.split("/")[0];
  const avatar = result.avatarUrl ?? `https://github.com/${owner}.png?size=120`;
  // Thumbnails are resolved once, batched, in the main process (manifest icon →
  // custom social preview → avatar) and cached, so the per-card iconUrl waterfall
  // that used to gate the grid is gone. Until that resolution lands we paint the
  // avatar (or whatever warm-cache thumbnail the search result carried). `custom`
  // is false only for the avatar fallback, so it sits contained/centred while a
  // deliberate icon/preview (sized for the card) fills the frame.
  const resolved: ExtensionThumbnail = thumb ?? { url: avatar, custom: false };
  const local = manage?.local ?? false;
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const openMenu = (e: MouseEvent) => {
    if (!manage || manage.menu.length === 0) return;
    e.preventDefault();
    setMenuAt({ x: e.clientX, y: e.clientY });
  };

  // The card paints the owner avatar instantly as an always-present base layer,
  // then overlays the resolved custom icon/preview ONLY once it has actually
  // loaded. This guarantees the card is never blank: a slow, hung, or failed
  // preview simply leaves the avatar showing instead of a grey frame (the bug
  // where re-opening the store showed empty cards, and the 17s "nothing then
  // everything" on first open). `showCustom` is the resolved thumbnail being a
  // real icon/preview (not the avatar fallback); it's cleared if that image
  // errors, so we fall back to the avatar.
  const [showCustom, setShowCustom] = useState(resolved.custom);
  const [customLoaded, setCustomLoaded] = useState(false);
  useEffect(() => {
    setShowCustom(resolved.custom);
    setCustomLoaded(false);
  }, [resolved.url, resolved.custom]);

  // Cascade the cards in instead of popping the whole grid at once: each card
  // fades/rises in, staggered by its position (capped so a full page of 25 still
  // finishes quickly). `fill: backwards` holds it hidden until its turn. Honour
  // reduced-motion (the app setting or the OS) by leaving the card at its natural
  // (visible) style.
  useEffect(() => {
    const el = cardRef.current;
    if (
      !el ||
      reducedMotion() ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const anim = el.animate(
      [
        { opacity: 0, transform: "translateY(6px)" },
        { opacity: 1, transform: "none" },
      ],
      {
        duration: 240,
        delay: Math.min(index * 35, 420),
        easing: "ease-out",
        fill: "backwards",
      },
    );
    return () => anim.cancel();
    // Mount-only: index is the position at first paint; re-filtering remounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!runsHere) return null;

  const controls = manage ? (
      <div className="flex shrink-0 items-center gap-1.5">
        {banned && <FlaggedBadge reason={banned} />}
        {manage.onUpdate && (
          <button
            disabled={disabled}
            onClick={manage.onUpdate}
            title={t("store.update.tooltip")}
            className="rounded px-1.5 py-0.5 text-[10px] font-medium text-black hover:opacity-90 disabled:opacity-40"
            style={{ background: "var(--color-rating)" }}
          >
            {t("store.update")}
          </button>
        )}
        {!manage.locked && (
          <Switch
            checked={manage.enabled}
            ariaLabel={t("store.enableNamed", { name })}
            disabled={disabled}
            onChange={manage.onToggle}
            title={t(manage.enabled ? "store.disable.tooltip" : "store.enable")}
          />
        )}
        {manage.menu.length > 0 && (
          <button
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setMenuAt({ x: r.left, y: r.bottom });
            }}
            aria-label={t("store.options", { name })}
            aria-haspopup="menu"
            title={t("store.options.tooltip")}
            className="rounded px-1 py-0.5 text-text-muted hover:bg-surface-4 hover:text-text-primary"
          >
            ⚙
          </button>
        )}
      </div>
    ) : banned ? (
      <FlaggedBadge reason={banned} />
    ) : installed ? (
      <span className="shrink-0 text-text-muted">{t("welcome.install.installed")}</span>
    ) : (
      <button
        disabled={disabled}
        onClick={onInstall}
        className="shrink-0 rounded bg-slider-fill px-2 py-0.5 font-medium text-on-accent hover:opacity-80 disabled:opacity-40"
      >
        {checking ? (
          <LoadingDots label={t("store.checking")} />
        ) : installing ? (
          "…"
        ) : (
          t("store.install")
        )}
      </button>
    );
  const badges = (
    <>
      {manage?.locked && (
        <span className="shrink-0 rounded bg-surface-3 px-1 py-px text-[9px] uppercase tracking-wider text-text-muted">
          {t("store.core")}
        </span>
      )}
      {manage && kept && (
        <span
          title={t("store.workspaceVersion.tooltip", { version: kept, installed: manage.version })}
          className="shrink-0 rounded bg-surface-3 px-1 py-px text-[9px] uppercase tracking-wider text-text-muted"
        >
          {t("store.workspaceVersion", { version: kept })}
        </span>
      )}
      {verified && <VerifiedBadge iconOnly />}
      {/* Last, so the review tick never reads as a check of the author's word. */}
      {result.ai && <AiBadge use={result.ai} />}
    </>
  );
  const contextMenu = menuAt && manage && (
    <ContextMenu x={menuAt.x} y={menuAt.y} items={manage.menu} onClose={() => setMenuAt(null)} />
  );
  const discontinuedBar = manage?.discontinued && (
    <div className="px-2 pb-2">
      <DiscontinuedBar
        discontinued={manage.discontinued}
        busy={disabled}
        onInstallReplacement={manage.onInstallReplacement}
        onUninstall={manage.onUninstall}
      />
    </div>
  );

  // The name's button covers the card; whatever has a tooltip or a click of its
  // own sits above it.
  const off = !!manage && !manage.enabled;
  if (layout === "text")
    return (
      <div
        ref={cardRef}
        onContextMenu={manage ? openMenu : undefined}
        className="relative flex flex-col rounded border border-border-subtle bg-surface-2 text-[11px] hover:bg-surface-3"
      >
        <div className="flex-1 p-2">
          <div className="flex h-5 items-center gap-1.5">
            <button
              onClick={onOpen}
              title={manage ? `${name} ${manage.version}` : name}
              className={`min-w-0 truncate text-left font-medium ${off ? "text-text-muted" : "text-text-primary"} after:absolute after:inset-0 after:content-['']`}
            >
              {name}
            </button>
            <div className="relative z-10 flex shrink-0 items-center gap-1.5">{badges}</div>
            <div className="flex-1" />
            <div className="relative z-10">{controls}</div>
          </div>
          {result.description && (
            <div className={`mt-0.5 line-clamp-2 ${off ? "text-text-muted" : "text-text-secondary"}`}>
              {result.description}
            </div>
          )}
          {manage && (
            <div className="relative z-10">
              <FailureNotes id={manage.id} />
            </div>
          )}
        </div>
        {discontinuedBar && <div className="relative z-10">{discontinuedBar}</div>}
        {contextMenu}
      </div>
    );

  return (
    <div
      ref={cardRef}
      onContextMenu={manage ? openMenu : undefined}
      className="flex flex-col overflow-hidden rounded border border-border-subtle bg-surface-2 text-[11px]"
    >
      <button
        onClick={onOpen}
        className={`block text-left ${manage && !manage.enabled ? "opacity-55" : ""}`}
      >
        <div className="relative aspect-[2/1] w-full overflow-hidden bg-surface-3">
          {local ? (
            <div
              aria-hidden
              className="absolute inset-0 flex items-center justify-center text-[28px] font-semibold text-text-muted"
            >
              {name.charAt(0).toUpperCase()}
            </div>
          ) : (
            <>
              {/* Always-present base: the owner avatar, contained + padded. Paints
                  instantly so the card is never blank while a preview resolves. */}
              <img
                src={avatar}
                alt=""
                aria-hidden
                referrerPolicy="no-referrer"
                className="absolute inset-0 h-full w-full"
                style={{ objectFit: "contain", padding: "0.75rem" }}
                onError={(e) => (e.currentTarget.style.visibility = "hidden")}
              />
              {/* Upgrade overlay: a custom icon/social preview, faded in only once it
                  has actually loaded (so it never replaces the avatar with a blank
                  frame). On error we drop it and the avatar shows through. */}
              {showCustom && (
                <img
                  src={resolved.url}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 h-full w-full"
                  style={{
                    objectFit: "cover",
                    opacity: customLoaded ? 1 : 0,
                    transition: "opacity 200ms ease-out",
                  }}
                  onLoad={() => setCustomLoaded(true)}
                  onError={() => setShowCustom(false)}
                />
              )}
            </>
          )}
        </div>
        <div className="p-2">
          <div className="flex items-center gap-1.5">
            <span className="min-w-0 truncate font-medium text-text-primary">
              {name}
            </span>
            {manage && (
              <>
                {" "}
                <span className="shrink-0 text-text-muted">v{manage.version}</span>
              </>
            )}
            {badges}
          </div>
          {result.description && (
            <div className="mt-0.5 line-clamp-2 text-text-muted">
              {result.description}
            </div>
          )}
          {manage && <FailureNotes id={manage.id} />}
        </div>
      </button>
      {discontinuedBar}
      <div className="mt-auto flex items-center justify-between gap-2 px-2 pb-2">
        {tag ? (
          <span
            title={tag}
            className="min-w-0 truncate rounded-full bg-surface-3 px-1.5 py-0.5 text-[9px] text-text-muted"
          >
            {tag}
          </span>
        ) : (
          <span />
        )}
        {controls}
      </div>
      {contextMenu}
    </div>
  );
}

export function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-[9px] uppercase tracking-widest text-text-muted">
      {children}
    </div>
  );
}
