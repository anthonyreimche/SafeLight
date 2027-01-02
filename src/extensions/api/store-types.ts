// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Extension store and trust metadata: manifests, registry results, releases.

/** A repo found by the official-extension search (GitHub topic). */
export interface ExtensionSearchResult {
  /** "owner/repo" — also the install spec. */
  fullName: string;
  /** The extension's manifest name, from the registry index. Absent on live
   *  search results, where the store shows the repo name instead. */
  name?: string;
  description: string | null;
  stars: number;
  /** Repo creation time (ISO). Drives the store's "New" shelf. Present from the
   *  prebuilt registry index; null on the live-search fallback for repos GitHub's
   *  search payload didn't carry it for. */
  createdAt?: string | null;
  updatedAt: string;
  /** Where this result came from: the prebuilt registry index ("registry") or a
   *  live GitHub search ("live"). The browse grid skips per-card thumbnail
   *  re-resolution for "registry" results — their thumbnail is already baked by
   *  the index build, so a runtime icon/og round-trip would add nothing. */
  source?: "registry" | "live";
  /** GitHub repo topics — the store's category source when `categories` is absent. */
  topics?: string[];
  /** Store category slugs the registry build resolved. Absent on live-search
   *  results and older indexes, where the store reads the topics instead;
   *  [] means the registry found none (shown under Other). */
  categories?: string[];
  /** Slugs of the groups inside the categories (Noise, Sharpness) the registry
   *  put it in. Absent on live-search results and older indexes. */
  groups?: string[];
  /** How often its releases were downloaded. Absent on live-search results. */
  downloads?: number;
  /** Type badge slug from the registry build (module, pipeline, panel), or
   *  null when it found none. */
  type?: string | null;
  /** Search keywords from the extension's manifest. */
  keywords?: string[];
  /** Screenshot URLs (https) from the extension's manifest. */
  screenshots?: string[];
  /** The first moving picture in the extension's description (https), from the
   *  registry build. */
  clip?: string;
  /** The first still picture in the extension's description (https), from the
   *  registry build. Badges don't count. */
  shot?: string;
  /** "owner/repo" extensions it pairs well with, linked both ways by the
   *  registry build. */
  worksWith?: string[];
  /** Where the extension's manifest says its AI model runs. */
  ai?: AiUse;
  /** Present when the registry lists the extension as discontinued. The store
   *  keeps it off Browse, lists it last in searches, and offers its replacement
   *  where it is installed. */
  deprecated?: ExtensionDeprecation;
  /** Owner avatar on the direct avatars CDN — the instant fallback thumbnail and
   *  the card's first paint (no github.com/owner.png redirect). */
  avatarUrl?: string | null;
  /** Best store thumbnail resolved in the main process (manifest icon → custom
   *  social preview → avatar). `custom` is false only for the avatar fallback, so
   *  the card can letterbox it instead of filling the frame. Present when served
   *  from a warm cache; the grid refreshes it via github.thumbnails on open. */
  thumbnail?: ExtensionThumbnail | null;
  /** The versions the registry build read for it. Absent on live-search
   *  results and older indexes; null when the registry row has none. */
  versions?: RegistryVersions | null;
}

/** One version the registry build read: a release, or the default branch's
 *  safelight.json when the extension publishes no releases. */
export interface RegistryVersion {
  version: string;
  from: "release" | "branch";
  tag?: string;
  minAppVersion?: string;
}

/** An extension's latest version (and a newer pre-release), or why the
 *  registry build couldn't read its releases. */
export type RegistryVersions =
  | { latest: RegistryVersion; prerelease?: RegistryVersion }
  | { releaseError: string };

/** A resolved browse-card thumbnail. `custom` distinguishes a purpose-made
 *  icon/social-preview (fills the card) from the avatar fallback (letterboxed). */
export interface ExtensionThumbnail {
  url: string;
  custom: boolean;
}

/** One Extensions-store category, as registry.json publishes it. */
export interface StoreCategory {
  slug: string;
  label: string;
  description: string;
}

/** A job inside a category, such as Noise in Detail and repair: small enough
 *  to read all of. */
export interface StoreGroup {
  slug: string;
  label: string;
  /** The category its page is under. */
  category: string;
}

/** A type badge: what an extension adds (Module, Processing, Panel). */
export interface StoreType {
  slug: string;
  label: string;
}

/** The store's categories and their groups in display order, and type badges in
 *  precedence order. */
export interface StoreVocabulary {
  categories: StoreCategory[];
  types: StoreType[];
  /** Absent in an index from before groups. */
  groups?: StoreGroup[];
}

/** Curation lists from the trust registry repo, fetched + normalized (lowercased)
 *  in the Electron main process. `verified` is the human-reviewed allowlist;
 *  `repos`/`owners` are the banned kill-switch; `reason` maps a banned
 *  "owner/repo" or "owner" to a short explanation shown to the user. */
export interface TrustList {
  verified: string[];
  /** For pinned verified entries, the reviewed point per "owner/repo": the
   *  version (and/or commit) a maintainer actually reviewed. Absent for legacy
   *  bare-string entries (verification not pinned to a version). A repo whose
   *  current version is newer than the reviewed version is "stale-verified" — the
   *  code in play is past the review, so the badge/install treat it as unreviewed. */
  reviewed: Record<string, { version?: string; commit?: string }>;
  repos: string[];
  owners: string[];
  reason: Record<string, string>;
}

/** Normalized GitHub repo metadata for the Extensions store detail view.
 *  A subset of the GitHub repos API, shaped in the Electron main process. */
export interface ExtensionRepoMeta {
  fullName: string;
  description: string | null;
  stars: number;
  openIssues: number;
  updatedAt: string;
  license: string | null;
  topics: string[];
  homepage: string | null;
  htmlUrl: string;
  /** Branch to fetch the README and resolve relative asset links against. */
  defaultBranch: string;
  ownerLogin: string;
  ownerAvatarUrl: string | null;
  hasIssues: boolean;
  hasDiscussions: boolean;
  /** GitHub's social-preview card — a usable thumbnail with no manifest icon. */
  ogImageUrl: string;
}

/** safelight.json at the root of an extension repo. All fields beyond the core
 *  five (id/name/version/main) are optional and additive — older manifests load
 *  unchanged; the store simply shows richer detail when they're present. */
export interface ExtensionManifest {
  /** A letter or digit, then letters, digits, `.`, `_` and `-`. `core` and anything
   *  under `core.`, in any case, belong to Safelight's built-ins and are refused. */
  id: string;
  name: string;
  version: string;
  description?: string;
  author?: string;
  /** Entry ESM bundle, relative to the extension folder, e.g. "dist/index.js". */
  main: string;
  /** Icon URL (absolute, or relative to the repo's default branch). */
  icon?: string;
  /** Store categories, e.g. ["Panels", "Colour"]. Preferred over repo topics. */
  categories?: string[];
  /** Free-form search keywords. */
  keywords?: string[];
  /** Project homepage / docs URL. */
  homepage?: string;
  /** Source repo as "owner/repo" — lets a custom-imported extension self-declare
   *  its repo so the detail view can show its README without a remembered source. */
  repository?: string;
  /** Screenshot URLs (absolute, or relative to the repo's default branch). */
  screenshots?: string[];
  /** "owner/repo" extensions this one pairs well with. The store lists them on
   *  this extension's page, and this one on theirs when it is verified. */
  worksWith?: string[];
  /** SPDX license id, e.g. "MIT". */
  license?: string;
  /** Minimum SafeLight version required, e.g. "1.2.0". Below it the extension
   *  is neither installed nor started. */
  minAppVersion?: string;
  /** Capabilities the extension requests (shown to the user in the store). Only
   *  `network` is *enforced* — declared HTTPS origins are added to the app's
   *  content-security policy, and anything not declared by an installed or
   *  dev-folder extension is blocked. Extensions otherwise run in-app with
   *  ambient access (your catalogue, files); that is NOT confined by this field,
   *  so install only extensions you trust. See EXTENSIONS.md. */
  permissions?: ExtensionPermissions;
  /** The console commands the extension registers (api.commands) that the
   *  `safelight` CLI offers: it reads them here, without starting the
   *  extension, for its help, completion and verbs. One the extension doesn't
   *  register when it runs fails with a message. Needs Safelight 3.2.6. */
  commands?: ManifestCommand[];
  /** Ids of the extensions this one replaces. While it is installed and on,
   *  Safelight turns each of them off once, if installed and on, and says so;
   *  they stay installed, and one the person turns back on stays on. At most
   *  16. Ids under `core` or `safelight` are ignored unless this is an official
   *  extension. Needs Safelight 3.2.6. */
  supersedes?: string[];
  /** The languages the extension's own text comes in: one flat JSON file per
   *  language at locales/<code>.json (BCP 47 codes such as "en", "fr",
   *  "zh-Hant"), read through api.i18n. When the app's language isn't among
   *  them, `fallback` is used, then English. Needs Safelight 3.2.11. */
  languages?: ExtensionLanguages;
  /** Set when the extension runs an AI model on photos: "local" when the model
   *  runs on the person's computer, "server" when photos are sent to one. The
   *  store shows it as the author's own statement; Safelight doesn't check it.
   *  Any other value is ignored. Needs Safelight 3.3.1; older versions ignore
   *  the field. */
  ai?: AiUse;
  /** The file extensions its decoders read, such as [".cr3", ".heic"]: how
   *  Safelight knows, while it is turned off, that it could read a photo nothing
   *  else can. Needs Safelight 3.4.0; older versions ignore it. */
  decodes?: string[];
  /** Where Safelight installed it from, as Safelight wrote it beside the files
   *  (never read from the manifest itself). Missing for a dev-folder copy and
   *  for installs made before Safelight 3.2.10. */
  installedFrom?: InstallOrigin;
}

/** safelight.json's `ai`: where the extension's AI model runs. */
export type AiUse = "local" | "server";

/** safelight.json's `languages`: the codes of the files in locales/, and the
 *  one to use when the app's language isn't among them. */
export interface ExtensionLanguages {
  /** One of `available`. Without it, a language the extension lacks falls
   *  back to English. */
  fallback?: string;
  available: string[];
}

/** Where Safelight installed an extension from. */
export interface InstallOrigin {
  /** "owner/repo", lower-case. */
  repo: string;
  /** The release's tag; null for a branch install. */
  tag: string | null;
  /** The release zip's file name; null when the files came from the release's
   *  source archive or a branch. */
  asset: string | null;
  /** Hex SHA-256 of that zip; null when there was none. */
  sha256: string | null;
  /** The branch it was installed from; null for a release. */
  ref: string | null;
}

/** An extension the registry lists as discontinued: its manifest's
 *  `deprecated` field, as the registry build last read it. */
export interface ExtensionDeprecation {
  /** "owner/repo" of the extension that replaces it, or null when it names none. */
  replacedBy: string | null;
  /** The author's word to the person, at most 140 characters, or null. */
  message: string | null;
}

/** A console command as a manifest declares it (see CommandContribution). */
export interface ManifestCommand {
  name: string;
  summary: string;
  usage: string[];
  examples?: string[];
  subcommands?: { name: string; summary: string }[];
}

/** The update-relevant fields of the safelight.json a repo currently publishes. */
export interface RemoteManifest {
  version: string;
  minAppVersion?: string;
  /** Present when `version` needs a newer Safelight than the one asking: the
   *  newest version that runs on it, or null when none does. */
  compatible?: string | null;
}

/** One GitHub release of an extension. Lists are newest version first. */
export interface ExtensionRelease {
  version: string;
  tag: string;
  prerelease: boolean;
  /** ISO date, or "" when GitHub gave none. */
  publishedAt: string;
  /** Release notes as Markdown, capped at 20 KB. */
  notes: string;
  htmlUrl: string;
}

/** Declared extension capabilities. See ExtensionManifest.permissions. */
export interface ExtensionPermissions {
  /** HTTPS origins the extension needs to reach, e.g. ["https://api.example.com"]
   *  (a single leading-label wildcard like "https://*.example.com" is allowed).
   *  Only declared origins pass the content-security policy; undeclared hosts are
   *  blocked. A new declaration takes effect after the next app launch. */
  network?: string[];
  /** The extension connects to a server address the person types in (api.network),
   *  which no manifest can name ahead of time. Each address is allowed by the
   *  person in a dialogue naming the extension before any request reaches it.
   *  Needs Safelight 3.2.4. */
  userOrigins?: boolean;
  /** The extension opens live connections (WebSockets, api.sockets) to a
   *  `wss://` address the person types in. Each address is allowed by the
   *  person in a dialogue naming the extension, and joins the network policy at
   *  the next launch. Needs Safelight 3.2.5. */
  userSockets?: boolean;
  /** The extension runs one native program the person picks (api.programs),
   *  such as the `gmic` command-line program. The person allows each program
   *  in a dialogue that names the extension and the full path, and can forget
   *  it on the extension's page. Needs Safelight 3.2.6. */
  programs?: boolean;
  /** The extension runs other extensions' console commands (api.commands.run),
   *  as the Terminal does. Needs Safelight 3.2.6. */
  commands?: boolean;
  /** The extension reads and writes the open project's history (api.git).
   *  Each remote it uses is allowed by the person in a dialogue naming the
   *  extension and the host. Needs Safelight 3.2.10. */
  git?: boolean;
  /** Optional human-readable rationale shown to the user beside the request. */
  reason?: string;
}
