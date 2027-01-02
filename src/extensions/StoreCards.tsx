// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The Extensions store's cards: an extension's picture, the card itself, and the
// small section label.

import { createContext, useEffect, useRef, useState, type MouseEvent } from "react";
import type { ExtensionSearchResult, ExtensionThumbnail, StoreVocabulary } from "./types";
import { useT } from "@/i18n";
import { reducedMotion } from "@/ui/reduced-motion";
import { LoadingDots } from "@/ui/components/LoadingDots";
import { useBannedReason, useIsVerified } from "./trust";
import { AiBadge } from "./AiBadge";
import { FlaggedBadge, VerifiedBadge } from "./TrustBadges";
import { useStoreVocabulary } from "./store-ui";
import { useRunningPlugins } from "./running-plugins";
import { CORE_EXTENSION_ID } from "./core-extension";
import coreIcon from "./safelight-icon.webp";
import { categoriesOf, typeOf } from "./store-categories";
import { Switch } from "@/ui/components/Switch";
import { ContextMenu, type ContextMenuEntry } from "@/ui/components/ContextMenu";
import { DiscontinuedBar } from "./DiscontinuedBar";
import type { Discontinued } from "./discontinued";
import { stageFailureNote, useStageFailuresOf } from "@/rendering/render-bridge/stage-failures";
import { callbackFailureText, useCallbackFailures } from "./guard";
import { startFailureText, useStartFailures } from "./start-failures";

/** True while the Extensions window is maximized: the store spreads out, with as
 *  many cards in a row as fit. */
export const StoreExpanded = createContext(false);

/** Card grid for the expanded store: as many columns as fit the window. */
export const EXPANDED_GRID = "grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-2";

/** No Install button waiting on its review check. */
export const NOTHING_PENDING: ReadonlySet<string> = new Set();

/** The name an extension goes by: its own, else its repo's. */
export const shownNameOf = (r: Pick<ExtensionSearchResult, "name" | "fullName">): string =>
  r.name ?? r.fullName.split("/")[1] ?? r.fullName;

/** "{first category} · {type}", either part left out when absent. */
export function cardTag(result: ExtensionSearchResult, vocab: StoreVocabulary): string {
  return [categoriesOf(result, vocab)[0]?.label, typeOf(result, vocab)?.label]
    .filter((part): part is string => !!part)
    .join(" · ");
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
  /** The Update button's tooltip, in place of the usual one. */
  updateTip?: string;
  /** Its update is downloading: the card says so in the button's place. */
  updating?: boolean;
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

/** An extension's picture, filling its parent: its thumbnail over its
 *  developer's avatar. An image paints nothing until it has loaded, so the
 *  avatar stands in while the thumbnail is on its way and stays when it fails.
 *  A `thumb` that isn't custom is that avatar already. */
export function ExtensionPicture({
  result,
  thumb,
  local = false,
  padding,
}: {
  result: ExtensionSearchResult;
  thumb: ExtensionThumbnail | null;
  /** No GitHub repo behind it, so no avatar: its first letter stands in. */
  local?: boolean;
  /** Room round the avatar. */
  padding: string;
}) {
  const custom = thumb?.custom ? thumb.url : null;
  const [failed, setFailed] = useState<string | null>(null);
  if (result.fullName === CORE_EXTENSION_ID)
    return <img src={coreIcon} alt="" className="absolute inset-0 h-full w-full object-cover" />;
  if (local)
    return (
      <div
        aria-hidden
        className="absolute inset-0 flex items-center justify-center text-[28px] font-semibold text-text-muted"
      >
        {shownNameOf(result).charAt(0).toUpperCase()}
      </div>
    );
  return (
    <>
      <img
        src={result.avatarUrl ?? `https://github.com/${result.fullName.split("/")[0]}.png?size=120`}
        alt=""
        aria-hidden
        referrerPolicy="no-referrer"
        className="absolute inset-0 h-full w-full object-contain"
        style={{ padding }}
        onError={(e) => (e.currentTarget.style.visibility = "hidden")}
      />
      {custom && custom !== failed && (
        <img
          src={custom}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover"
          onError={() => setFailed(custom)}
        />
      )}
    </>
  );
}

// A browse-result card: the thumbnail, name, description and category · type
// tag. Clicking the body opens the detail page; Install stays inline. An
// installed extension's card has its controls in Install's place.
export function ExtensionCard({
  index,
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
  const name = shownNameOf(result);
  // A version a workspace keeps (#332) running in place of the installed one.
  const kept = useRunningPlugins(
    (s) => s.instances.find((i) => i.id === manage?.id && i.source === "locked")?.version ?? null,
  );
  const verified = useIsVerified(result.fullName);
  const banned = useBannedReason(result.fullName);
  const cardRef = useRef<HTMLDivElement>(null);
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const openMenu = (e: MouseEvent) => {
    if (!manage || manage.menu.length === 0) return;
    e.preventDefault();
    setMenuAt({ x: e.clientX, y: e.clientY });
  };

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

  const controls = manage ? (
      <div className="flex shrink-0 items-center gap-1.5">
        {banned && <FlaggedBadge reason={banned} />}
        {manage.updating && <span className="text-[10px] text-text-muted">{t("prefs.updates.downloading")}</span>}
        {manage.onUpdate && !manage.updating && (
          <button
            disabled={disabled}
            onClick={manage.onUpdate}
            title={manage.updateTip ?? t("store.update.tooltip")}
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
            title={t(manage.onUninstall ? "store.options.tooltip" : "store.options.tooltip.noUninstall")}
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

  const off = !!manage && !manage.enabled;

  // The name's button covers the card; whatever has a tooltip or a click of its
  // own sits above it.
  return (
    <div
      ref={cardRef}
      onContextMenu={manage ? openMenu : undefined}
      className="relative flex flex-col overflow-hidden rounded border border-border-subtle bg-surface-2 text-[11px] hover:bg-surface-3"
    >
      <div className={`relative aspect-[2/1] w-full overflow-hidden bg-surface-3 ${off ? "opacity-55" : ""}`}>
        <ExtensionPicture result={result} thumb={thumb} local={manage?.local} padding="0.75rem" />
      </div>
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
      <div className="flex items-center justify-between gap-2 px-2 pb-2">
        {tag ? (
          <span
            title={tag}
            className="relative z-10 min-w-0 truncate rounded-full bg-surface-3 px-1.5 py-0.5 text-[9px] text-text-muted"
          >
            {tag}
          </span>
        ) : (
          <span />
        )}
        <div className="relative z-10">{controls}</div>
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
