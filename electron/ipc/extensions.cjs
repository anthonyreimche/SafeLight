// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The Extensions store, extension install lifecycle and the in-app updater.
// Reading the store is public; installing, uninstalling and settling an
// extension, and installing a Safelight release, are privileged.

const { selfInstallMethod, updateSupport } = require("../self-update.cjs");
const state = require("../extension-state.cjs");

/** The fields of a recorded version main reads, as strings or null. */
const lockedEntry = (e) => {
  const v = e && typeof e === "object" ? e : {};
  const str = (x) => (typeof x === "string" ? x : null);
  return { id: str(v.id), version: str(v.version), repo: str(v.repo), sha256: str(v.sha256) };
};

/**
 * @param {{
 *   store: {
 *     fetchReleases(repo: string): Promise<unknown>,
 *     fetchRepoMeta(repo: string): Promise<unknown>,
 *     resolveThumbnails(items: unknown, onEach: (repo: string, thumb: unknown) => void, force: boolean): Promise<unknown>,
 *     fetchReadme(repo: string, ref: string): Promise<string | null>,
 *     installPlugin(spec: unknown, version: string | undefined): Promise<unknown>,
 *     searchExtensions(query: unknown, topic: unknown, force: unknown): Promise<unknown>,
 *     fetchRemoteManifest(repo: string, opts: { prerelease: boolean }): Promise<unknown>,
 *     fetchReleasesForStore(repo: string, force: boolean): Promise<unknown>,
 *     fetchReleaseManifest(repo: string, version: string): Promise<unknown>,
 *     settleUpdate(id: unknown, outcome: unknown): Promise<unknown>,
 *     fetchTrustList(force: boolean): Promise<unknown>,
 *     kits: { get(force: boolean): Promise<unknown> },
 *     storeVocabulary(): Promise<unknown>,
 *     uninstallPlugin(id: unknown): Promise<void>,
 *     locked: ReturnType<typeof import("../plugin-locked.cjs").createLockedStore>,
 *   },
 *   listPlugins: () => Promise<unknown[]>,
 *   installReleaseOnce: (repo: string, tag: string) => Promise<void>,
 *   updateHost: () => Parameters<typeof selfInstallMethod>[0],
 *   outdatedPackage?: string | null,
 *   forgetUninstalled?: (id: string) => Promise<void>,
 *   userData: () => string,
 *   fileWriter: { write(file: string, bytes: Uint8Array): Promise<void> },
 * }} deps
 */
function extensionChannels({ store, listPlugins, installReleaseOnce, updateHost, outdatedPackage = null, forgetUninstalled, userData, fileWriter }) {
  return [
    {
      channel: "releases:fetch",
      privileged: false,
      handler: (_e, repo, fresh) => store.fetchReleases(String(repo), { fresh: fresh === true }),
    },
    {
      channel: "github:repoMeta",
      privileged: false,
      handler: (_e, repo) => store.fetchRepoMeta(String(repo)),
    },
    {
      channel: "github:thumbnails",
      privileged: false,
      handler: (e, items, force) =>
        store.resolveThumbnails(
          items,
          (repo, thumb) => {
            if (!e.sender.isDestroyed())
              e.sender.send("github:thumbnail", { repo, thumb });
          },
          !!force,
        ),
    },
    {
      channel: "github:readme",
      privileged: false,
      handler: (_e, repo, ref) => store.fetchReadme(String(repo), String(ref ?? "HEAD")),
    },
    {
      channel: "updates:install",
      privileged: true,
      handler: (_e, repo, tag) => installReleaseOnce(String(repo), String(tag)),
    },
    {
      channel: "updates:support",
      privileged: true,
      handler: (_e, assetNames) =>
        updateSupport(
          selfInstallMethod(updateHost()),
          Array.isArray(assetNames) ? assetNames.map(String) : [],
        ),
    },
    {
      channel: "updates:outdated-package",
      privileged: true,
      handler: () => outdatedPackage,
    },
    {
      channel: "plugins:list",
      privileged: false,
      handler: () => listPlugins(),
    },
    {
      channel: "plugins:install",
      privileged: true,
      handler: (_e, spec, version) =>
        store.installPlugin(spec, version == null ? undefined : String(version)),
    },
    {
      channel: "plugins:search",
      privileged: false,
      handler: (_e, query, topic, force) => store.searchExtensions(query, topic, force),
    },
    {
      channel: "plugins:remote-manifest",
      privileged: false,
      handler: (_e, repo, opts) =>
        store.fetchRemoteManifest(String(repo), { prerelease: !!(opts && opts.prerelease) }),
    },
    {
      channel: "plugins:releases",
      privileged: false,
      handler: (_e, repo, force) => store.fetchReleasesForStore(String(repo), !!force),
    },
    {
      channel: "plugins:manifest-at",
      privileged: false,
      handler: (_e, repo, version) => store.fetchReleaseManifest(String(repo), String(version)),
    },
    {
      channel: "plugins:settle-update",
      privileged: true,
      handler: (_e, id, outcome) => store.settleUpdate(id, outcome),
    },
    {
      channel: "plugins:trust-list",
      privileged: false,
      handler: (_e, force) => store.fetchTrustList(!!force),
    },
    {
      channel: "plugins:kits",
      privileged: false,
      handler: (_e, force) => store.kits.get(!!force),
    },
    {
      channel: "plugins:store-vocabulary",
      privileged: false,
      handler: () => store.storeVocabulary(),
    },
    {
      channel: "plugins:uninstall",
      privileged: true,
      handler: async (_e, id) => {
        await store.uninstallPlugin(id);
        if (forgetUninstalled) await forgetUninstalled(String(id));
      },
    },
    // Versions a workspace keeps (plugin-locked.cjs). Privileged: they put
    // code on disk and decide which copy of an extension a URL serves.
    {
      channel: "plugins:locked-install",
      privileged: true,
      handler: (_e, entry) => store.locked.install(lockedEntry(entry)),
    },
    {
      channel: "plugins:locked-list",
      privileged: true,
      handler: () => store.locked.list(),
    },
    {
      channel: "plugins:locked-prune",
      privileged: true,
      handler: (_e, keep, keepZips) =>
        store.locked.prune(Array.isArray(keep) ? keep.map(String) : [], Array.isArray(keepZips) ? keepZips.map(String) : []),
    },
    {
      channel: "plugins:locked-accept",
      privileged: true,
      handler: (_e, folder) => store.locked.accept(String(folder)),
    },
    {
      channel: "plugins:locked-discard",
      privileged: true,
      handler: (_e, folder) => store.locked.discard(String(folder)),
    },
    {
      channel: "plugins:locked-live",
      privileged: true,
      handler: (_e, map, key) => store.locked.setLive(map, String(key ?? "")),
    },
    {
      channel: "plugins:locked-zip",
      privileged: true,
      handler: async (_e, entry) => new Uint8Array(await store.locked.zipFor(lockedEntry(entry))),
    },
    {
      channel: "plugins:locked-store-zip",
      privileged: true,
      handler: (_e, sha256, data) => store.locked.storeZip({ sha256: String(sha256), data }),
    },
    {
      channel: "plugins:readDisabled",
      privileged: true,
      handler: () => state.readDisabled(userData()),
    },
    {
      channel: "plugins:writeDisabled",
      privileged: true,
      handler: (_e, ids) => state.writeDisabled(userData(), ids, fileWriter),
    },
    {
      channel: "mirror:writeSharedSettings",
      privileged: true,
      handler: (_e, doc) => state.writeSharedSettings(userData(), doc, fileWriter),
    },
    {
      channel: "mirror:writeDescriptors",
      privileged: true,
      handler: (_e, doc) => state.writeDescriptors(userData(), doc, fileWriter),
    },
  ];
}

module.exports = { extensionChannels };
