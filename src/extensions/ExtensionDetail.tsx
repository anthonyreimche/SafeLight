// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Detail "store page" for one extension, shown beside the list in the Extensions
// window when a card or row is clicked, or over all of it. Beside the list it
// has no picture of its own: the README brings the extension's. For a repo-backed extension it pulls the
// GitHub README + metadata (stars, license, last-updated, issues/discussions
// links) through the native bridge and renders the README with the dependency-
// free Markdown component. Built-in extensions have no repo, so they show a
// local-only page (no README fetch, no install/uninstall).

import { useEffect, useState, type ReactNode } from "react";
import type { ExtensionManifest, ExtensionSearchResult, RemoteManifest } from "./types";
import { intlLocales, useLanguage, useT, type LanguageCode, type Translate } from "@/i18n";
import { useExtStoreUI, useStoreVocabulary, loadRepoMeta, loadReadme, loadReleases, updateNote } from "./store-ui";
import {
  LATEST,
  latestFull,
  noVersionHere,
  releaseBlock,
  releasesBetween,
  runnableReleases,
  sameVersion,
  versionChoices,
} from "./release-picks";
import { usePins } from "./pins";
import { useRunningPlugins } from "./running-plugins";
import { useLatestRemote } from "./use-latest-remote";
import { Select } from "@/ui/components/Select";
import { ReleaseNotes } from "./ReleaseNotes";
import { resolveUrl } from "./markdown-url";
import { useSettings } from "@/state/settings-store";
import { useVerificationStatus, useReviewedFor, useBannedReason, useTrust, isVerifiedIn } from "./trust";
import { AiBadge } from "./AiBadge";
import { aiUseOf } from "./ai-use";
import { VerifiedBadge, FlaggedBadge } from "./TrustBadges";
import { categoriesOf, moreFromAuthor, moreInCategory, moreInGroup, typeOf, worksWithOf } from "./store-categories";
import { NOTHING_PENDING } from "./StoreCards";
import { StoreRow } from "./StoreRow";
import { hasPictures, withoutTitle } from "./readme-text";
import { Screenshots } from "./Screenshots";
import { CORE_EXTENSION_ID } from "./core-extension";
import coreIcon from "./safelight-icon.webp";
import { TextSkeleton } from "./StoreSkeletons";
import { LoadingDots } from "@/ui/components/LoadingDots";
import { Markdown } from "./Markdown";
import { AllowedSockets } from "./AllowedSockets";
import { AllowedPrograms } from "./AllowedPrograms";
import { fetchAllReleases, openUrl, type ReleaseEntry } from "@/update/update-checker";
import { ReleaseChoice } from "@/update/ReleaseActions";
import { isNewer, meetsMinimum } from "@/update/semver";
import { DiscontinuedBar } from "./DiscontinuedBar";
import { isDiscontinued, type Discontinued } from "./discontinued";

/** Everything the detail page needs about the selected extension, resolved by
 *  the panel from its installed list / search results / built-ins. */
export interface DetailTarget {
  /** "owner/repo" when the extension has a GitHub repo, else null. */
  repo: string | null;
  /** Extension id (manifest id or built-in id). Absent only for a not-yet-
   *  installed repo result. Gates the enable/disable + settings actions. */
  id?: string;
  /** A built-in's version, which has no manifest to say it. */
  version?: string;
  name: string;
  description?: string;
  author?: string;
  installed: boolean;
  /** It is the copy that comes with Safelight, with nothing to uninstall. */
  bundled?: boolean;
  /** Present iff installed. */
  manifest?: ExtensionManifest;
  enabled: boolean;
  locked: boolean;
  hasSettings: boolean;
  /** Search-result fallback (stars/topics before repo metadata loads). */
  search?: ExtensionSearchResult;
  /** Present when the registry lists the extension as discontinued. */
  discontinued?: Discontinued | null;
}

/** The store's loaded results and the panel's handlers, for the detail page's
 *  category chips, Works with and More shelves. */
export interface RelatedLists {
  /** Every loaded result, installed ones included. */
  results: ExtensionSearchResult[];
  isInstalled: (r: ExtensionSearchResult) => boolean;
  onOpen: (repo: string) => void;
  /** List a category alone. */
  onCategory: (slug: string) => void;
  /** List a group alone. */
  onGroup: (slug: string) => void;
  /** List one developer's work alone. */
  onAuthor: (login: string) => void;
}

interface Props {
  target: DetailTarget;
  busy: string | null;
  /** The spec whose review check is running before its install. */
  pending?: ReadonlySet<string>;
  /** Install `spec`: its latest release, or `version` when one was chosen. */
  onInstall: (spec: string, version?: string) => void;
  onUpdate: (id: string, repo: string) => void;
  onUninstall: (id: string) => void;
  onToggle: (id: string, enable: boolean) => void;
  onSettings: (id: string) => void;
  /** Install a discontinued extension's replacement, by "owner/repo". */
  onInstallReplacement?: (repo: string) => void;
  /** Absent outside the store (and in tests): no chips, Works with or More shelves. */
  related?: RelatedLists;
  /** In the narrow panel beside the list, in place of the whole window. */
  beside?: boolean;
}

/** Centres the page's content over the whole window. */
const PAGE = "mx-auto w-full max-w-[62rem]";

/** How many a list of related extensions shows. */
const RELATED_LIMIT = 4;

function relTime(t: Translate, language: LanguageCode, iso: string): string {
  const then = iso ? new Date(iso).getTime() : 0;
  if (!then) return "";
  const s = Math.max(0, (Date.now() - then) / 1000);
  const units: [number, Intl.RelativeTimeFormatUnit][] = [
    [31536000, "year"],
    [2592000, "month"],
    [86400, "day"],
    [3600, "hour"],
    [60, "minute"],
  ];
  for (const [secs, unit] of units) {
    const v = Math.floor(s / secs);
    if (v >= 1) return new Intl.RelativeTimeFormat(intlLocales(language)).format(-v, unit);
  }
  return t("welcome.recent.justNow");
}

function LinkBtn({ label, url }: { label: string; url: string }) {
  return (
    <button
      onClick={() => openUrl(url)}
      className="rounded bg-surface-2 px-2 py-0.5 text-[10px] text-text-secondary hover:bg-surface-3 hover:text-text-primary"
    >
      {label} ↗
    </button>
  );
}

/** Updating Safelight itself to `version`, or going back to it. */
function CoreVersionActions({ version, installed }: { version: string; installed: string }) {
  const [releases, setReleases] = useState<ReleaseEntry[]>([]);
  useEffect(() => {
    let alive = true;
    fetchAllReleases().then(
      (list) => {
        if (alive) setReleases(list);
      },
      (e) => console.warn("[update] couldn't read Safelight's releases:", e),
    );
    return () => {
      alive = false;
    };
  }, []);
  const release = releases.find((r) => sameVersion(r.version, version));
  const earlier = isNewer(version, installed);
  return (
    release && (
      <ReleaseChoice
        key={release.tag}
        release={release}
        goBackTo={earlier ? release.version : undefined}
        inHistory={earlier}
        size="large"
      />
    )
  );
}

export function ExtensionDetail({
  target,
  busy,
  pending = NOTHING_PENDING,
  onInstall,
  onUpdate,
  onUninstall,
  onToggle,
  onSettings,
  onInstallReplacement,
  related,
  beside = false,
}: Props) {
  const t = useT();
  const language = useLanguage();
  const { repo } = target;
  const isCore = target.id === CORE_EXTENSION_ID;
  // Compare the installed version against the reviewed version: a verified repo
  // whose installed code is newer than what was reviewed shows as "stale".
  const vstatus = useVerificationStatus(repo, target.manifest?.version ?? null);
  const reviewed = useReviewedFor(repo);
  const verified = vstatus !== "unverified";
  const banned = useBannedReason(repo);
  const meta = useExtStoreUI((s) => (repo ? s.meta[repo] : undefined));
  const readme = useExtStoreUI((s) => (repo ? s.readme[repo] : undefined));
  const update = useExtStoreUI((s) =>
    target.manifest ? s.updates[target.manifest.id] : undefined,
  );
  const releases = useExtStoreUI((s) => (repo ? s.releases[repo] : undefined));

  const repoMeta = meta?.status === "ready" ? meta.data : null;
  const branch = repoMeta?.defaultBranch;

  // Load metadata on open, then the README once we know the default branch.
  useEffect(() => {
    if (repo) void loadRepoMeta(repo);
  }, [repo]);
  useEffect(() => {
    if (repo && branch && !isCore) void loadReadme(repo, branch);
  }, [repo, branch, isCore]);
  useEffect(() => {
    if (repo) void loadReleases(repo);
  }, [repo]);

  // Prefer manifest-declared assets, then GitHub-derived ones. The manifest icon
  // may be repo-relative (ExtensionManifest.icon), so resolve it like a README
  // image instead of pointing an <img> at the app origin.
  const manifestIcon = target.manifest?.icon;
  // Safelight's own icon comes with the app.
  const iconCandidates = [
    isCore ? coreIcon : null,
    manifestIcon ? resolveUrl(manifestIcon, "img", repo ?? undefined, branch) : null,
    target.search?.thumbnail?.custom ? target.search.thumbnail.url : null,
    repoMeta?.ogImageUrl ?? null,
    repoMeta?.ownerAvatarUrl ?? null,
  ].filter((u): u is string => !!u);
  // On a broken icon, fall through to the next candidate rather than blanking the
  // tile. Reset when the candidate set changes (repo metadata loads in later).
  const iconKey = iconCandidates.join("|");
  const [iconIdx, setIconIdx] = useState(0);
  useEffect(() => setIconIdx(0), [iconKey]);
  const icon = iconCandidates[iconIdx];
  const stars = repoMeta?.stars ?? target.search?.stars ?? 0;
  const license = target.manifest?.license ?? repoMeta?.license ?? null;
  const author =
    target.author ?? target.manifest?.author ?? repoMeta?.ownerLogin ?? "";
  const description =
    target.description ??
    target.manifest?.description ??
    repoMeta?.description ??
    "";
  const homepage = target.manifest?.homepage ?? repoMeta?.homepage ?? null;

  const vocabulary = useStoreVocabulary();
  const onlyVerified = useSettings((s) => s.onlyVerifiedExtensions);
  const trust = useTrust((s) => s.list);
  const listing = target.search ?? null;
  const categories = listing ? categoriesOf(listing, vocabulary) : [];
  const badge = listing ? typeOf(listing, vocabulary) : null;
  const ai = aiUseOf(target.manifest?.ai) ?? listing?.ai;
  const shots = listing?.screenshots?.length
    ? listing.screenshots
    : (target.manifest?.screenshots ?? [])
        .map((s) => resolveUrl(s, "img", repo ?? undefined, branch))
        .filter((u): u is string => !!u);
  const offerable = (r: ExtensionSearchResult) =>
    !isDiscontinued(r) && (!onlyVerified || isVerifiedIn(trust, r.fullName));
  const offered = related ? related.results.filter((r) => related.isInstalled(r) || offerable(r)) : [];
  const companions = related && listing ? worksWithOf(listing, related.results).filter(offerable) : [];
  const primary = categories[0] ?? null;
  // The others that do the same job, to compare it with; an index without
  // groups falls back to the whole category.
  const jobs = (listing?.groups ?? []).flatMap((slug) => vocabulary.groups?.find((g) => g.slug === slug) ?? []);
  const job = jobs[0] ?? null;
  const alike = related && repo && job ? moreInGroup(offered, repo, job.slug, RELATED_LIMIT) : [];
  const inPrimary =
    related && repo && primary && alike.length === 0
      ? moreInCategory(offered, repo, primary.slug, vocabulary, RELATED_LIMIT)
      : [];
  // What they don't have yet first, and nothing listed above already.
  const owner = repo?.split("/")[0] ?? null;
  const byOwner = related && repo ? moreFromAuthor(offered, repo, offered.length) : [];
  const listedAbove = new Set([...companions, ...alike, ...inPrimary].map((r) => r.fullName));
  const fromAuthor = byOwner
    .filter((r) => !listedAbove.has(r.fullName))
    .sort((a, b) => Number(related?.isInstalled(a)) - Number(related?.isInstalled(b)))
    .slice(0, RELATED_LIMIT);

  // README/metadata come through the native github bridge; absent in the plain
  // browser build and older Electron, where the fetches no-op (no perpetual spin).
  const hasGithubBridge = !!window.safelightNative?.github;

  const id = target.manifest?.id;
  const installedVersion = target.manifest?.version ?? target.version ?? null;
  // A newer version that runs here exists in the repo.
  const pendingUpdate =
    update?.hasUpdate && update.latestTag && repo && installedVersion ? update : null;
  const updateNoteText =
    pendingUpdate && installedVersion && pendingUpdate.failed ? updateNote(t, installedVersion, pendingUpdate) : null;

  // The repo's latest, with the newest version that runs here when it can't.
  // Releases made for a newer Safelight don't exist on this build, so every
  // list below waits for it and leaves them out. Any release of Safelight itself
  // runs, so its page waits for nothing.
  const latestRemote = useLatestRemote(repo, !isCore);
  const allReleases = releases?.status === "ready" ? releases.data : null;
  const releaseList =
    allReleases && (isCore || latestRemote !== undefined) ? runnableReleases(allReleases, latestRemote, __APP_VERSION__) : null;

  const latest = releaseList ? latestFull(releaseList) : null;
  const kept = usePins((s) => (id ? (s.pins[id] ?? null) : null));
  // A version a workspace keeps (#332), running in place of the installed one.
  const workspaceVersion = useRunningPlugins(
    (s) => s.instances.find((i) => i.id === id && i.source === "locked")?.version ?? null,
  );

  // What Install fetches for an extension not yet installed: the newest
  // version that runs here. When none does, the page says why in the button's
  // place (the registry's record knows before the repo's latest lands).
  const installBlocked = noVersionHere(t, target.search?.versions, latestRemote, __APP_VERSION__);

  // The version picker: LATEST follows new releases, any other value is a
  // version to install.
  const [choice, setChoice] = useState(LATEST);
  useEffect(() => setChoice(LATEST), [repo]);
  const chosen = choice === LATEST ? null : choice;
  // Latest on an installed extension the update check has nothing to offer
  // (a pre-release past the latest full release, or a kept version whose
  // re-check failed) is a switch to that release; with an update pending, the
  // Update button already covers it.
  const switchTo = chosen
    ? sameVersion(chosen, installedVersion)
      ? null
      : chosen
    : target.installed && !pendingUpdate && latest && !sameVersion(latest.version, installedVersion)
      ? latest.version
      : null;
  // What an update brings, or the latest release before install.
  const pendingTag = pendingUpdate?.latestTag ?? (isCore ? switchTo : null);
  const whatsNew = !releaseList
    ? []
    : pendingTag && installedVersion
      ? releasesBetween(releaseList, installedVersion, pendingTag)
      : !target.installed && latest
        ? [latest]
        : [];
  // The release a switch installs is read at its tag first, so one this build
  // can't run (or a broken one) is explained, not tried.
  const [switchRelease, setSwitchRelease] = useState<{
    repo: string;
    version: string;
    manifest: RemoteManifest | null;
  } | null>(null);
  useEffect(() => {
    const manifestAt = window.safelightNative?.plugins?.manifestAt;
    if (!repo || !switchTo || !manifestAt || isCore) return;
    let alive = true;
    manifestAt(repo, switchTo)
      .then((m) => {
        if (alive) setSwitchRelease({ repo, version: switchTo, manifest: m });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [repo, switchTo, isCore]);
  const blockedBy =
    switchTo && switchRelease?.repo === repo && switchRelease.version === switchTo
      ? releaseBlock(t, switchTo, switchRelease.manifest, __APP_VERSION__)
      : null;

  // The extension declares a newer SafeLight than this build — warn (the running
  // version comes from the Vite build-time constant).
  const minApp = target.manifest?.minAppVersion;
  const appTooOld = !!minApp && !meetsMinimum(__APP_VERSION__, minApp);

  const refreshVersions = repo && (
    <button
      disabled={busy !== null}
      onClick={() => void loadReleases(repo, true)}
      aria-label={t("store.versions.refresh")}
      title={t("store.versions.refresh.tooltip")}
      className="rounded px-1.5 text-[12px] leading-none text-text-muted hover:text-text-primary disabled:opacity-40"
    >
      ↻
    </button>
  );

  const body =
    // Safelight's README presents the whole app, and is written for GitHub's page.
    !repo || isCore ? (
      <div className="text-[11px] text-text-muted">
        {t(target.locked ? "store.detail.builtIn" : "store.detail.noRepo")}
      </div>
    ) : !hasGithubBridge ? (
      <div className="text-[11px] text-text-muted">
        {t("store.detail.noDetails")}
      </div>
    ) : meta?.status === "error" ? (
      <div className="text-[11px] text-text-muted">
        {t("store.detail.detailsFailed", { error: meta.error })}
      </div>
    ) : !readme || readme.status === "loading" || meta?.status === "loading" ? (
      <TextSkeleton lines={8} />
    ) : readme.status === "error" ? (
      <div className="text-[11px] text-text-muted">
        {t("store.detail.readmeFailed", { error: readme.error })}
      </div>
    ) : readme.data ? (
      <Markdown source={withoutTitle(readme.data)} repo={repo} branch={branch} />
    ) : (
      <div className="text-[11px] text-text-muted">
        {t("store.detail.noReadme")}
      </div>
    );
  const relatedList = (title: string, items: ExtensionSearchResult[], more?: ReactNode) =>
    related &&
    items.length > 0 && (
      <section>
        <div className="mb-1 flex items-baseline gap-2">
          <h3 className="text-[13px] font-semibold text-text-primary">{title}</h3>
          {more}
        </div>
        {items.map((r) => (
          <StoreRow
            key={r.fullName}
            result={r}
            installed={related.isInstalled(r)}
            onOpen={() => related.onOpen(r.fullName)}
          />
        ))}
      </section>
    );
  const lists = (
    <>
      {job && relatedList(t("store.detail.moreFor", { job: job.label }), alike)}
      {primary && relatedList(t("store.detail.moreIn", { category: primary.label }), inPrimary)}
      {relatedList(t("store.detail.worksWith"), companions)}
      {owner &&
        related &&
        relatedList(
          t("store.detail.moreFrom", { author: owner }),
          fromAuthor,
          <button
            onClick={() => related.onAuthor(owner)}
            className="text-text-secondary underline underline-offset-2 hover:text-text-primary"
          >
            {t("store.updates.seeAll", { count: byOwner.length + (offered.some((r) => r.fullName.toLowerCase() === repo?.toLowerCase()) ? 1 : 0) })}
          </button>,
        )}
    </>
  );
  const hasLists = [alike, inPrimary, companions, fromAuthor].some((l) => l.length > 0);
  // The README's own pictures make the strip of screenshots say things twice.
  // Until the README is in there is no telling, so the strip waits for it.
  const readmeDue = !!repo && !isCore && hasGithubBridge && meta?.status !== "error" && (!readme || readme.status === "loading");
  const readmePictures = readme?.status === "ready" && !!readme.data && hasPictures(readme.data);

  const canRefresh = (!banned && !!releaseList?.length) || allReleases?.length === 0;
  const canToggle = target.installed && !!target.id && !target.locked;
  const canSet = target.installed && !!target.id && target.hasSettings && target.enabled;
  const canUninstall = target.installed && !!id && !target.locked && !target.bundled && !target.discontinued;

  // Before the README when it is what an update brings, else after it.
  const releaseNews = repo && whatsNew.some((r) => r.notes.trim()) && (
    <div className="my-3 max-h-64 overflow-y-auto rounded bg-surface-2/50 px-2.5 py-2 [overflow-wrap:anywhere]">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-text-secondary">{t("store.detail.whatsNew")}</span>
        <LinkBtn label={t("store.detail.link.releases")} url={`https://github.com/${repo}/releases`} />
      </div>
      <ReleaseNotes releases={whatsNew} repo={repo} />
    </div>
  );

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {/* Header */}
      <div className={`flex items-start gap-3 px-3.5 pt-2.5 ${beside ? "" : PAGE}`}>
        {!beside && <div
          className={`h-12 shrink-0 overflow-hidden rounded bg-surface-2 ${
            icon && icon !== repoMeta?.ownerAvatarUrl ? "aspect-[2/1]" : "w-12"
          }`}
        >
          {icon && (
            <img
              key={icon}
              src={icon}
              alt=""
              className="h-full w-full object-cover"
              onError={() => setIconIdx((i) => i + 1)}
            />
          )}
        </div>}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <h2 className="min-w-0 truncate text-[17px] font-semibold leading-snug text-text-primary">
              {target.name}
            </h2>
            {badge && (
              <span className="rounded bg-surface-3 px-1 py-px text-[9px] uppercase tracking-wider text-text-muted">
                {badge.label}
              </span>
            )}
            {ai && <AiBadge use={ai} />}
            {target.locked && (
              <span className="rounded bg-surface-3 px-1 py-px text-[9px] uppercase tracking-wider text-text-muted">
                {t("store.core")}
              </span>
            )}
            {target.installed && installedVersion && (
              <span className="text-[10px] text-text-muted">
                v{installedVersion}
              </span>
            )}
            {target.bundled && (
              <span
                title={t("store.included.tooltip")}
                className="rounded bg-surface-3 px-1 py-px text-[9px] text-text-muted"
              >
                {t("store.included")}
              </span>
            )}
            {target.installed && target.manifest && workspaceVersion && (
              <span
                title={t("store.workspaceVersion.tooltip", { version: workspaceVersion, installed: target.manifest.version })}
                className="rounded bg-surface-3 px-1 py-px text-[9px] text-text-muted"
              >
                {t("store.workspaceVersion", { version: workspaceVersion })}
              </span>
            )}
            {target.installed && kept && (
              <span className="rounded bg-surface-3 px-1 py-px text-[9px] text-text-muted">
                {t("store.versions.kept", { version: kept })}
              </span>
            )}
            {repo && banned ? (
              <FlaggedBadge reason={banned} large />
            ) : (
              verified && (
                <VerifiedBadge
                  large
                  reviewedVersion={reviewed?.version}
                  stale={vstatus === "stale"}
                />
              )
            )}
          </div>
          {author &&
            (owner && related ? (
              <button
                onClick={() => related.onAuthor(owner)}
                title={t("store.detail.allBy", { author: owner })}
                className="text-[11px] text-text-secondary underline underline-offset-2 hover:text-text-primary"
              >
                {author}
              </button>
            ) : (
              <span className="text-[11px] text-text-secondary">{t("store.detail.by", { author })}</span>
            ))}
        </div>
      </div>

      {/* Stays in view with the name while the page below scrolls: getting a
          version on one line, managing the extension on the next. */}
      <div className={`flex flex-col gap-2 border-b border-border-subtle px-3.5 py-2 ${beside ? "" : PAGE}`}>
        <div className="flex flex-wrap items-center gap-2 empty:hidden">
          {!target.installed && repo && banned && (
            <span
              title={banned}
              className="rounded bg-danger px-3 py-1 text-[11px] font-medium text-on-danger"
            >
              {t("store.detail.blocked", { reason: banned })}
            </span>
          )}
          {!target.installed && repo && !banned && !chosen && installBlocked && (
            <span className="text-[11px] text-text-muted">{installBlocked}</span>
          )}
          {!target.installed && repo && !banned && !chosen && !installBlocked && (
            <button
              disabled={busy !== null || pending.has(repo)}
              onClick={() => onInstall(repo)}
              title={
                vstatus === "verified"
                  ? t("store.install.verified.tooltip")
                  : vstatus === "stale"
                    ? t("store.install.stale.tooltip")
                    : t("store.install.unverified.tooltip")
              }
              className="rounded bg-slider-fill px-3 py-1 text-[11px] font-medium text-on-accent hover:opacity-90 disabled:opacity-40"
            >
              {pending.has(repo) ? (
                <LoadingDots label={t("store.checking")} />
              ) : busy === repo
                ? t("welcome.install.installing")
                : vstatus === "verified"
                  ? t("store.install")
                  : vstatus === "stale"
                    ? t("store.installUnreviewed")
                    : t("store.installUnverified")}
            </button>
          )}
          {target.installed && pendingUpdate && id && repo && !chosen && (
            <>
              {updateNoteText && (
                <span className="text-[11px] text-text-muted">{updateNoteText}</span>
              )}
              <button
                disabled={busy !== null}
                onClick={() => onUpdate(id, repo)}
                className="rounded bg-slider-fill px-3 py-1 text-[11px] font-medium text-on-accent hover:opacity-90 disabled:opacity-40"
              >
                {busy === id ? t("store.updating") : t("store.updateTo", { version: pendingUpdate.latestTag ?? "" })}
              </button>
            </>
          )}
          {repo && !banned && releaseList && releaseList.length > 0 && (
            <>
              <Select
                value={choice}
                onChange={setChoice}
                options={versionChoices(t, releaseList, installedVersion)}
                ariaLabel={t("store.versions")}
                disabled={busy !== null}
              />
              {switchTo && isCore && installedVersion && (
                <CoreVersionActions version={switchTo} installed={installedVersion} />
              )}
              {switchTo &&
                !isCore &&
                (blockedBy ? (
                  <span className="text-[11px] text-text-muted">{blockedBy}</span>
                ) : (
                  <button
                    disabled={busy !== null}
                    onClick={() => onInstall(repo, switchTo)}
                    className="rounded bg-slider-fill px-3 py-1 text-[11px] font-medium text-on-accent hover:opacity-90 disabled:opacity-40"
                  >
                    {busy === repo
                      ? t("welcome.install.installing")
                      : target.installed
                        ? t("store.versions.switchTo", { version: switchTo })
                        : t("store.installNamed", { name: switchTo })}
                  </button>
                ))}
            </>
          )}
          {repo && allReleases && allReleases.length === 0 && (
            <span className="text-[11px] text-text-muted">{t("store.versions.none")}</span>
          )}
          {repo && releases?.status === "error" && (
            <span className="text-[11px] text-text-muted">{t("store.versions.unavailable", { error: releases.error })}</span>
          )}
          {canRefresh && refreshVersions}
        </div>
        {(canToggle || canSet || canUninstall) && (
          <div data-manage="" className="flex flex-wrap items-center gap-2">
            {canToggle && (
              <button
                disabled={busy !== null}
                onClick={() => onToggle(target.id!, !target.enabled)}
                className="rounded bg-surface-3 px-2.5 py-1 text-[11px] text-text-secondary hover:bg-surface-4 hover:text-text-primary disabled:opacity-40"
              >
                {t(target.enabled ? "store.disable" : "store.enable")}
              </button>
            )}
            {canSet && (
              <button
                onClick={() => onSettings(target.id!)}
                className="rounded bg-surface-3 px-2.5 py-1 text-[11px] text-text-secondary hover:bg-surface-4 hover:text-text-primary"
              >
                {t("store.settings")}
              </button>
            )}
            {canUninstall && (
              <button
                disabled={busy !== null}
                onClick={() => onUninstall(id!)}
                title={t("store.uninstall.tooltip")}
                className="rounded bg-surface-3 px-2.5 py-1 text-[11px] text-text-secondary hover:bg-danger hover:text-on-danger disabled:opacity-40"
              >
                {t("store.uninstall")}
              </button>
            )}
          </div>
        )}
      </div>

      {/* It takes no position class: an enlarged screenshot (absolute inset-0)
          resolves to the root and covers the page. */}
      <div className={`min-h-0 flex-1 overflow-y-auto px-3.5 pb-5 pt-2.5 ${beside ? "" : PAGE}`}>
        <div className={beside || !hasLists ? "" : "grid grid-cols-[minmax(0,1fr)_15rem] gap-7"}>
          <div className={`min-w-0 ${beside ? "" : "max-w-[42rem]"}`}>
            {description && <p className="mb-1.5 text-[11px] font-medium text-text-primary">{description}</p>}
            <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-text-muted">
              {listing?.downloads !== undefined && listing.downloads > 0 && (
                <span>{t("store.detail.installs", { count: listing.downloads })}</span>
              )}
              {stars > 0 && <span>★ {stars}</span>}
              {repoMeta?.updatedAt && <span>{t("store.detail.updated", { when: relTime(t, language, repoMeta.updatedAt) })}</span>}
              {license && <span>{license}</span>}
              {repoMeta && repoMeta.openIssues > 0 && (
                <span>{t("store.detail.openIssues", { count: repoMeta.openIssues })}</span>
              )}
              {related &&
                (jobs.length > 0 ? jobs : categories).map((c) => (
                  <button
                    key={c.slug}
                    onClick={() => (jobs.length > 0 ? related.onGroup(c.slug) : related.onCategory(c.slug))}
                    className="rounded-full bg-surface-2 px-2 py-0.5 text-text-secondary hover:bg-surface-3 hover:text-text-primary"
                  >
                    {c.label}
                  </button>
                ))}
            </div>
            {appTooOld && (
              <div className="mb-3 text-[10px]" style={{ color: "var(--color-rating)" }}>
                {t("store.versions.needsAppUpdate", { version: minApp })}
              </div>
            )}
            {target.discontinued && (
              <div className="mb-3">
                <DiscontinuedBar
                  discontinued={target.discontinued}
                  busy={busy !== null}
                  onInstallReplacement={onInstallReplacement}
                  onUninstall={target.installed && id && !target.locked && !target.bundled ? () => onUninstall(id) : undefined}
                />
              </div>
            )}

            {target.manifest?.permissions &&
              (target.manifest.permissions.network?.length ||
                target.manifest.permissions.userOrigins ||
                target.manifest.permissions.userSockets ||
                target.manifest.permissions.programs ||
                target.manifest.permissions.commands ||
                target.manifest.permissions.reason) && (
                <div className="mb-3 rounded bg-surface-2/50 px-2.5 py-2 text-[11px]">
                  <div className="mb-0.5 font-medium text-text-secondary">{t("store.permissions")}</div>
                  {target.manifest.permissions.network?.length ? (
                    <div className="text-text-muted">
                      {t("store.permissions.network")}{" "}
                      <span className="text-text-primary">
                        {target.manifest.permissions.network.join(", ")}
                      </span>
                    </div>
                  ) : null}
                  {target.manifest.permissions.userOrigins && (
                    <div className="text-text-muted">
                      {t("store.permissions.userOrigins")}
                    </div>
                  )}
                  {target.manifest.permissions.userSockets && (
                    <AllowedSockets extensionId={id} installed={!!target.installed} />
                  )}
                  {target.manifest.permissions.programs && (
                    <AllowedPrograms extensionId={id} installed={!!target.installed} />
                  )}
                  {target.manifest.permissions.commands && (
                    <div className="text-text-muted">
                      {t("store.permissions.commands")}
                    </div>
                  )}
                  {target.manifest.permissions.reason && (
                    <div className="mt-0.5 text-text-muted">
                      {target.manifest.permissions.reason}
                    </div>
                  )}
                  <div className="mt-1 text-[10px] text-text-muted">
                    {t("store.permissions.note")}
                  </div>
                </div>
              )}

            {shots.length > 0 && !readmeDue && !readmePictures && <Screenshots urls={shots} />}
            {pendingTag && releaseNews}
            {body}
            {!pendingTag && releaseNews}
            <div className="mt-4 flex flex-wrap gap-1.5">
              {repoMeta && <LinkBtn label={t("store.detail.link.repo")} url={repoMeta.htmlUrl} />}
              {repoMeta?.hasIssues && (
                <LinkBtn label={t("store.detail.link.issues")} url={`${repoMeta.htmlUrl}/issues`} />
              )}
              {repoMeta?.hasDiscussions && (
                <LinkBtn label={t("store.detail.link.discussions")} url={`${repoMeta.htmlUrl}/discussions`} />
              )}
              {homepage && <LinkBtn label={t("store.detail.link.homepage")} url={homepage} />}
            </div>
          </div>
          {hasLists && <div className={`flex flex-col gap-4 text-[11px] ${beside ? "mt-5" : ""}`}>{lists}</div>}
        </div>
      </div>
    </div>
  );
}
