// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useEffect } from "react";
import { useCatalogStore } from "@/state/catalog-store";
import { detachedModule, reattachSelf } from "@/state/detach";
import { moduleLabel, useTopBarButtons } from "@/extensions/registry";
import { LoadingDots } from "./LoadingDots";
import { ModuleTabs } from "./ModuleTabs";
import { ViewMenu } from "./ViewMenu";
import { LayoutMenu } from "./LayoutMenu";
import { openPreferences } from "@/ui/preferences/preferences-store";
import { openExtensions } from "./extensions-dialog-store";
import { leaveProject } from "./leave-project";
import { ReportIssueButton } from "./ReportIssueButton";
import { EssentialsNotice } from "./EssentialsNotice";
import { SupersededNotice } from "./SupersededNotice";
import { ShortcutClashNotice } from "./ShortcutClashNotice";
import { usePluginRunning } from "@/extensions/loader";
import { useNewUpdates } from "@/extensions/seen-updates";
import { useDownloads } from "@/state/downloads";
import { DEVTOOLS_EXTENSION_ID } from "@/extensions/official-extensions";
import { detachDevtools } from "@/extensions/devtools/detach";
import { dragBarStyle, noDragStyle, useTitleBarOverlay } from "@/ui/window-chrome";
import { guardCallback } from "@/extensions/guard";
import { imageToUrl } from "@/state/cursor-store";
import { useT } from "@/i18n";

const iconBtnCls =
  "rounded px-2 py-1 text-text-secondary transition-colors hover:text-text-primary";

function GearIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function BugIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m8 2 1.88 1.88" />
      <path d="M14.12 3.88 16 2" />
      <path d="M9 7.13v-1a3.003 3.003 0 1 1 6 0v1" />
      <path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6" />
      <path d="M12 20v-9" />
      <path d="M6.53 9C4.6 8.8 3 7.1 3 5" />
      <path d="M6 13H2" />
      <path d="M3 21c0-2.1 1.7-3.9 3.8-4" />
      <path d="M20.97 5c0 2.1-1.6 3.8-3.5 4" />
      <path d="M22 13h-4" />
      <path d="M17.2 17c2.1.1 3.8 1.9 3.8 4" />
    </svg>
  );
}

function BlocksIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect width="7" height="7" x="14" y="3" rx="1" />
      <path d="M10 21V8a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5a1 1 0 0 0-1-1H3" />
    </svg>
  );
}

/** An extension's svg drawn as a mask in the text colour, the size of the
 *  built-in icons. The markup only ever reaches a data URL, never the page. */
function ExtensionIcon({ svg }: { svg: string }) {
  const mask = `url("${imageToUrl(svg)}") center / contain no-repeat`;
  return (
    <span
      aria-hidden="true"
      className="inline-block h-[15px] w-[15px]"
      style={{ backgroundColor: "currentColor", mask, WebkitMask: mask }}
    />
  );
}

function ExtensionButtons() {
  const buttons = useTopBarButtons();
  return buttons.map((b) => {
    const click = guardCallback(b.extensionId, "top-bar button", b.onClick, undefined, b);
    return (
      <button key={b.id} onClick={() => click()} title={b.label} aria-label={b.label} className={iconBtnCls}>
        <ExtensionIcon svg={b.svg} />
      </button>
    );
  });
}

function PreferencesButton() {
  const t = useT();
  const name = t("prefs.title");
  return (
    <button
      onClick={() => openPreferences()}
      title={t("shell.preferences.tooltip", { preferences: name })}
      aria-label={name}
      className={iconBtnCls}
    >
      <GearIcon />
    </button>
  );
}

// The tags on the corner of the Extensions icon, in the theme's accent. Neutral's
// accent is close to the bar's own grey, so each has an outline in the colour the
// theme pairs with its accent.
const tagCls = "pointer-events-none absolute";

function UpdatesTag() {
  return (
    <span
      aria-hidden="true"
      data-tag="updates"
      className={`${tagCls} top-px right-[3px] h-[7px] w-[7px] rounded-full bg-accent ring-1 ring-on-accent`}
    />
  );
}

function DownloadingTag() {
  return (
    <svg
      aria-hidden="true"
      data-tag="downloading"
      viewBox="0 0 12 12"
      width="11"
      height="11"
      strokeWidth="2"
      strokeLinejoin="round"
      paintOrder="stroke"
      className={`${tagCls} sl-breathe -top-px right-px fill-accent stroke-on-accent`}
    >
      <path d="M4.5 1.5h3v4h3L6 10.5 1.5 5.5h3z" />
    </svg>
  );
}

function ExtensionsButton() {
  const t = useT();
  const downloading = useDownloads((s) => s.running.length > 0);
  const updates = useNewUpdates();
  const name = t("shell.extensions");
  const news = downloading
    ? t("prefs.updates.downloading")
    : updates > 0 && t("store.updates.available", { count: updates });
  return (
    <button
      onClick={openExtensions}
      title={news ? `${name} · ${news}` : name}
      aria-label={name}
      className={`relative ${iconBtnCls}`}
    >
      <BlocksIcon />
      {downloading ? <DownloadingTag /> : updates > 0 && <UpdatesTag />}
    </button>
  );
}

export function TopBar() {
  useTitleBarOverlay("--color-surface-1"); // bar bg in both the app and detached branches
  const t = useT();
  const dm = detachedModule();
  const needsReconnect = useCatalogStore((s) => s.needsReconnect);
  const reconnecting = useCatalogStore((s) => s.reconnecting);
  const reconnectFiles = useCatalogStore((s) => s.reconnectFiles);
  // The bug button only appears while the Developer Tools extension is running.
  const devtoolsEnabled = usePluginRunning(DEVTOOLS_EXTENSION_ID);

  // Browsers only allow re-requesting file permission inside a user gesture, so
  // we arm a one-time listener: the first click anywhere triggers the reconnect.
  useEffect(() => {
    if (!needsReconnect) return;
    const onGesture = () => void reconnectFiles();
    window.addEventListener("pointerdown", onGesture, { once: true, capture: true });
    return () => window.removeEventListener("pointerdown", onGesture, true);
  }, [needsReconnect, reconnectFiles]);

  const reconnectButton =
    needsReconnect || reconnecting ? (
      <button
        onClick={() => void reconnectFiles()}
        disabled={reconnecting}
        title={t("shell.reconnect.tooltip")}
        className="flex items-center gap-1.5 rounded bg-slider-fill px-3 py-1 text-[11px] font-medium text-on-accent hover:opacity-90 disabled:opacity-70"
      >
        {reconnecting && (
          <span className="h-2.5 w-2.5 animate-spin rounded-full border border-white/40 border-t-white" />
        )}
        {reconnecting ? <LoadingDots label={t("shell.reconnecting")} /> : t("shell.reconnect")}
      </button>
    ) : null;

  // Detached window: just the brand + the module name + a re-attach control.
  if (dm) {
    return (
      <div
        data-focus-area=""
        className="flex h-[38px] items-center justify-between border-b border-border bg-surface-1 px-3"
        style={dragBarStyle}
      >
        <div className="flex items-center gap-3" style={noDragStyle}>
          <span className="text-xs font-semibold tracking-widest text-text-secondary">
            SAFELIGHT
          </span>
          <span className="text-[11px] uppercase tracking-wider text-text-primary">
            {moduleLabel(dm)}
          </span>
        </div>
        <div className="flex items-center gap-2" style={noDragStyle}>
          {reconnectButton}
          <PreferencesButton />
          <ReportIssueButton className={iconBtnCls} />
          <button
            onClick={() => reattachSelf(dm)}
            title={t("shell.reattach.tooltip")}
            className="rounded bg-surface-3 px-3 py-1 text-[11px] text-text-secondary hover:bg-surface-4 hover:text-text-primary"
          >
            {"⧈"} {t("shell.reattach")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      role="banner"
      data-focus-area=""
      className="flex h-[38px] items-center justify-between border-b border-border bg-surface-1 px-3"
      style={dragBarStyle}
    >
      <div className="flex items-center gap-1" style={noDragStyle}>
        <button
          onClick={() => void leaveProject()}
          title={t("shell.home.tooltip")}
          className="mr-3 text-xs font-semibold tracking-widest text-text-secondary transition-colors hover:text-text-primary"
        >
          SAFELIGHT
        </button>
        <ModuleTabs />
        <div className="mx-1 h-4 w-px bg-border" />
        <ViewMenu />
        <LayoutMenu />
        <div className="mx-1 h-4 w-px bg-border" />
        <PreferencesButton />
        <ExtensionsButton />
        <ReportIssueButton className={iconBtnCls} />
        {devtoolsEnabled && (
          <button
            onClick={detachDevtools}
            title={t("shell.developerTools.tooltip")}
            aria-label={t("shell.developerTools")}
            className={iconBtnCls}
          >
            <BugIcon />
          </button>
        )}
        <ExtensionButtons />
      </div>
      <div className="flex items-center gap-2" style={noDragStyle}>
        <EssentialsNotice />
        <SupersededNotice />
        <ShortcutClashNotice />
        {reconnectButton}
      </div>
    </div>
  );
}
