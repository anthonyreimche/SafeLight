// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Extension versions a workspace keeps (#332), beside the installed ones and
// never in place of them on disk:
//
//   <userData>/plugins-locked/<id>@<version>/     one version's files
//     .safelight-origin.json                      written here, never by the zip
//   <userData>/plugins-locked/.zips/<sha256>.zip  release zips, by their hash
//   <userData>/plugins-locked/.zips/<sha256>.json where each zip came from
//   <userData>/plugins-locked/live.json           the folders in use, for the
//                                                 next launch's network policy
//
// A folder is believed only through its origin record: the zip's hash, the
// repo it was downloaded from ("release") or that it came from a file
// ("archive"), and a hash of the files as written. A folder without a record
// that matches is removed rather than loaded. plugins/ and plugins-update/ are
// never touched.

const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { validRepo } = require("./window-policy.cjs");
const { isOfficialRepo, validManifest } = require("./extension-origins.cjs");
const { retry, contains } = require("./plugin-files.cjs");
const { checkInstallFiles, compareSemver, findRelease, isSemver, meetsMinimum, sha256Hex, zipFiles } = require("./plugin-releases.cjs");
const { bannedReason } = require("./extension-store/trust.cjs");

const ORIGIN_FILE = ".safelight-origin.json";
const ZIPS = ".zips";
const LIVE_FILE = "live.json";
const KEY = /^([a-z0-9][a-z0-9._-]*)@(\d+\.\d+\.\d+(?:-[0-9a-z.-]+)?(?:\+[0-9a-z.-]+)?)$/i;
const SHA256 = /^[0-9a-f]{64}$/;
/** One zip from a file is at most this big, as one crosses IPC whole. */
const MAX_ZIP_BYTES = 64 * 1024 * 1024;
const RM = { recursive: true, force: true, maxRetries: 5, retryDelay: 100 };

/** The folder name for `id` at `version`, or null when either isn't valid. */
function lockedKey(id, version) {
  const key = `${id}@${version}`;
  return typeof id === "string" && typeof version === "string" && KEY.test(key) && isSemver(version) ? key : null;
}

/** `{ id, version }` of a folder name, or null. */
function parseLockedKey(name) {
  const m = KEY.exec(String(name));
  return m && isSemver(m[2]) ? { id: m[1], version: m[2] } : null;
}

async function walk(dir, base = dir) {
  const out = [];
  for (const entry of await fsp.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(full, base)));
    else if (entry.isFile()) out.push(path.relative(base, full).split(path.sep).join("/"));
  }
  return out;
}

/** A hash of every file in `dir` but the origin record, by name and content. */
async function filesHash(dir) {
  const names = (await walk(dir)).filter((n) => n !== ORIGIN_FILE).sort();
  const hash = crypto.createHash("sha256");
  for (const name of names) hash.update(`${name}\0${sha256Hex(await fsp.readFile(path.join(dir, name)))}\n`);
  return hash.digest("hex");
}

/**
 * @param {{
 *   lockedDir: () => string,
 *   appVersion: () => string,
 *   fetchTrustList: () => Promise<{ repos: string[], owners: string[], reason: Record<string, string>, unchecked?: boolean }>,
 *   releaseLists: { get(repo: string, opts?: object): Promise<object[]> },
 *   fetchBuffer: (url: string) => Promise<Buffer>,
 *   unzip: (buf: Buffer) => Array<{ name: string, data: Buffer }>,
 * }} deps
 */
function createLockedStore({ lockedDir, appVersion, fetchTrustList, releaseLists, fetchBuffer, unzip }) {
  const dirOf = (key) => path.join(lockedDir(), key);
  const zipsDir = () => path.join(lockedDir(), ZIPS);
  const queues = new Map();
  const serialized = (key, op) => {
    const run = (queues.get(key) ?? Promise.resolve()).catch(() => {}).then(op);
    queues.set(key, run);
    run.catch(() => {}).finally(() => {
      if (queues.get(key) === run) queues.delete(key);
    });
    return run;
  };

  /** The repo gate every install passes, as the installer's own. */
  async function gateRepo(repo) {
    if (!validRepo(repo)) throw new Error("Bad repository");
    const trust = await fetchTrustList();
    if (trust.unchecked && !isOfficialRepo(repo))
      throw new Error(
        "Safelight couldn't download its list of blocked extensions, so only official extensions can be used for now. Check your internet connection and try again.",
      );
    const [owner, name] = repo.split("/");
    const banned = bannedReason(trust, owner, name);
    if (banned) throw new Error(`"${repo}" is blocked by Safelight — ${banned}.`);
  }

  /** A read that a moment's lock (Defender, an indexer) doesn't fail. */
  const readText = (file) => retry(() => fsp.readFile(file, "utf8"));

  /** The origin record in `dir`: the record, null when it is missing or isn't
   *  one (a definite mismatch), or a thrown error when it can't be read now. */
  async function readOrigin(dir) {
    let text;
    try {
      text = await readText(path.join(dir, ORIGIN_FILE));
    } catch (e) {
      if (e && e.code === "ENOENT") return null;
      throw e;
    }
    let o;
    try {
      o = JSON.parse(text);
    } catch {
      return null;
    }
    const ok =
      o &&
      typeof o.id === "string" &&
      typeof o.version === "string" &&
      typeof o.sha256 === "string" &&
      SHA256.test(o.sha256) &&
      typeof o.files === "string" &&
      (o.source === "release" || o.source === "archive") &&
      (o.repo === null || (typeof o.repo === "string" && validRepo(o.repo)));
    return ok ? o : null;
  }

  async function readManifest(dir) {
    try {
      return JSON.parse(await readText(path.join(dir, "safelight.json")));
    } catch (e) {
      if (e && e.code && e.code !== "ENOENT") throw e;
      return null;
    }
  }

  /** The folder `key` as Safelight wrote it, or null. A folder whose record is
   *  missing or doesn't match what is there is removed; one that can't be read
   *  right now is left for the next look. Call it inside `serialized(key)`. */
  async function verifiedNow(key) {
    const parsed = parseLockedKey(key);
    const dir = dirOf(key);
    if (!parsed || !contains(lockedDir(), dir) || !fs.existsSync(dir)) return null;
    let good = false;
    let origin = null;
    let manifest = null;
    try {
      origin = await readOrigin(dir);
      manifest = await readManifest(dir);
      good =
        !!origin &&
        !!manifest &&
        origin.id === parsed.id &&
        compareSemver(origin.version, parsed.version) === 0 &&
        validManifest({ ...manifest, repository: origin.source === "release" ? origin.repo : undefined }) &&
        manifest.id === parsed.id &&
        compareSemver(manifest.version, parsed.version) === 0 &&
        (await filesHash(dir)) === origin.files;
    } catch (e) {
      console.warn(`[extensions] couldn't read the kept ${key} just now:`, e instanceof Error ? e.message : e);
      return null;
    }
    if (good) return { folder: key, manifest, origin };
    await fsp.rm(dir, RM).catch(() => {});
    return null;
  }

  const verified = (key) => serialized(String(key).toLowerCase(), () => verifiedNow(key));

  /** A cached zip and where it came from. It counts as `repo`'s release only
   *  when Safelight downloaded it from that repo at that version; any other
   *  use of the same bytes is "archive". */
  async function readZipCache(sha256, repo, version) {
    try {
      const data = await fsp.readFile(path.join(zipsDir(), `${sha256}.zip`));
      if (sha256Hex(data) !== sha256) return null;
      let meta = {};
      try {
        meta = JSON.parse(await fsp.readFile(path.join(zipsDir(), `${sha256}.json`), "utf8"));
      } catch {}
      const releases = Array.isArray(meta.releases) ? meta.releases : [];
      const isRelease = releases.some((r) => r && r.repo === repo && r.version === version);
      return { data, source: isRelease ? "release" : "archive", releases };
    } catch {
      return null;
    }
  }

  async function zipsBytes() {
    let total = 0;
    for (const file of await fsp.readdir(zipsDir()).catch(() => []))
      if (file.endsWith(".zip")) total += (await fsp.stat(path.join(zipsDir(), file)).catch(() => ({ size: 0 }))).size;
    return total;
  }

  /** Keep `data` by its hash; `release` names the repo and version Safelight
   *  downloaded it from, or is null for a file's zip. Returns whether the
   *  bytes are new here. */
  async function writeZipCache(sha256, data, release) {
    await fsp.mkdir(zipsDir(), { recursive: true });
    const known = await readZipCache(sha256, null, null);
    if (!known) await fsp.writeFile(path.join(zipsDir(), `${sha256}.zip`), data);
    const releases = known?.releases ?? [];
    if (release && !releases.some((r) => r.repo === release.repo && r.version === release.version))
      releases.push(release);
    await fsp.writeFile(path.join(zipsDir(), `${sha256}.json`), JSON.stringify({ releases }));
    return !known;
  }

  /** The release zip of `repo` at `version` whose bytes hash to `sha256`, or
   *  null when none does (or the network isn't there). */
  async function download(repo, version, sha256) {
    let release;
    try {
      release = findRelease(await releaseLists.get(repo), version);
    } catch {
      return null;
    }
    for (const zip of release?.zips ?? []) {
      try {
        const data = await fetchBuffer(zip.url);
        if (sha256Hex(data) === sha256) return { data, release, asset: zip.name };
      } catch {}
    }
    return null;
  }

  /** Put `id` at `version` under plugins-locked from its release zip, or
   *  reuse the folder already there for the same zip. A zip a layouts file
   *  carried is used only when the release can't be downloaded, and is then
   *  marked "archive": never official, never verified. */
  function install({ id, version, repo, sha256 }) {
    const key = lockedKey(id, version);
    if (!key) return Promise.reject(new Error("Bad extension version"));
    if (typeof sha256 !== "string" || !SHA256.test(sha256))
      return Promise.reject(new Error(`${id} ${version} has no recorded file to check, so it can't be brought back.`));
    const full = typeof repo === "string" ? repo.toLowerCase() : "";
    return serialized(key.toLowerCase(), async () => {
      await gateRepo(full);
      // Windows and macOS fold case: checked first, so the folder of an id that
      // differs only in case is never read (and removed) as this one's.
      const lookalike = (await fsp.readdir(lockedDir()).catch(() => [])).find(
        (name) => name !== key && name.toLowerCase() === key.toLowerCase(),
      );
      if (lookalike) throw new Error(`"${key}" can't be kept next to "${lookalike}": the two differ only in letter case.`);
      const here = await verifiedNow(key);
      const same = here && here.origin.sha256 === sha256;
      if (same && here.origin.source === "release") return here;
      const downloaded = await download(full, version, sha256);
      if (same && !downloaded) return here;
      let data = downloaded?.data;
      let source = "release";
      if (!data) {
        const cached = await readZipCache(sha256, full, version);
        if (!cached) throw new Error(`Couldn't get ${id} ${version}: its release isn't there, or its file isn't the one this workspace was made with.`);
        ({ data, source } = cached);
      }
      if (data.length > MAX_ZIP_BYTES) throw new Error(`${id} ${version}'s file is too large.`);
      const files = zipFiles(data, unzip);
      const manifest = checkInstallFiles(files, {
        repo: full,
        release: { version, tag: downloaded?.release.tag ?? version },
        origin: downloaded?.asset ?? "the file",
        appOlderThan: (min) => !meetsMinimum(appVersion(), min),
        appVersion: appVersion(),
      });
      if (manifest.id !== id) throw new Error(`The file for ${id} ${version} holds ${manifest.id}.`);
      // What it may run as follows where its bytes came from, not what its
      // manifest says: an official id only from its own downloaded release.
      if (!validManifest({ ...manifest, repository: source === "release" ? full : undefined }))
        throw new Error(`${manifest.name} ${version} can only come from its own release, not from a file.`);
      await writeZipCache(sha256, data, source === "release" ? { repo: full, version } : null);
      const tmp = path.join(lockedDir(), `.tmp-${crypto.randomBytes(6).toString("hex")}`);
      await fsp.mkdir(tmp, { recursive: true });
      try {
        for (const f of files) {
          const dest = path.join(tmp, f.name);
          if (f.name === ORIGIN_FILE || !contains(tmp, dest)) continue;
          await fsp.mkdir(path.dirname(dest), { recursive: true });
          await fsp.writeFile(dest, f.data);
        }
        // `claimed` is the repo the layouts file named: kept so the version
        // can be recorded again, never used to decide what it may do.
        const origin = {
          id,
          version,
          repo: source === "release" ? full : null,
          ...(source === "archive" ? { claimed: full } : {}),
          sha256,
          files: await filesHash(tmp),
          source,
        };
        await fsp.writeFile(path.join(tmp, ORIGIN_FILE), JSON.stringify(origin));
        await retry(() => fsp.rm(dirOf(key), RM));
        await retry(() => fsp.rename(tmp, dirOf(key)));
      } catch (e) {
        await fsp.rm(tmp, RM).catch(() => {});
        throw e;
      }
      const result = await verifiedNow(key);
      if (!result) throw new Error(`${id} ${version} couldn't be kept.`);
      return result;
    });
  }

  /** Every kept version Safelight wrote, checked; anything else is removed. */
  async function list() {
    const names = await fsp.readdir(lockedDir()).catch(() => []);
    const found = await Promise.all(names.filter((n) => parseLockedKey(n)).map((n) => verified(n)));
    return found.filter(Boolean);
  }

  /** Remove the kept versions not in `keep` (folder names), the zips neither
   *  they nor `keepZips` (hashes a locked workspace records, kept for its first
   *  switch) name, and leftovers of interrupted writes. */
  async function prune(keep, keepZips = []) {
    const keepSet = new Set(Array.isArray(keep) ? keep.map(String) : []);
    const names = await fsp.readdir(lockedDir()).catch(() => []);
    const removed = [];
    for (const name of names) {
      if (name.startsWith(".tmp-")) await fsp.rm(path.join(lockedDir(), name), RM).catch(() => {});
      else if (parseLockedKey(name) && !keepSet.has(name)) {
        await serialized(name.toLowerCase(), () => fsp.rm(dirOf(name), RM)).catch(() => {});
        removed.push(name);
      }
    }
    const kept = new Set([
      ...(await list()).map((c) => c.origin.sha256),
      ...(Array.isArray(keepZips) ? keepZips.map(String) : []),
    ]);
    for (const file of await fsp.readdir(zipsDir()).catch(() => [])) {
      const sha = file.replace(/\.(zip|json)$/, "");
      if (!kept.has(sha)) await fsp.rm(path.join(zipsDir(), file), RM).catch(() => {});
    }
    return removed;
  }

  /** Startup only: what an interrupted write left. */
  function sweep() {
    try {
      for (const name of fs.readdirSync(lockedDir()))
        if (name.startsWith(".tmp-")) fs.rmSync(path.join(lockedDir(), name), { recursive: true, force: true });
    } catch {}
  }

  /** Note that the person agreed to run the kept version in `folder`: only such
   *  a folder starts when another window follows, or at launch. */
  function accept(folder) {
    const key = String(folder);
    if (!parseLockedKey(key)) return Promise.reject(new Error("Bad extension version"));
    return serialized(key.toLowerCase(), async () => {
      const copy = await verifiedNow(key);
      if (!copy) throw new Error(`${key} isn't kept here.`);
      if (copy.origin.accepted) return;
      await fsp.writeFile(path.join(dirOf(key), ORIGIN_FILE), JSON.stringify({ ...copy.origin, accepted: true }));
    });
  }

  /** Remove a kept version the person said no to. */
  function discard(folder) {
    const key = String(folder);
    if (!parseLockedKey(key)) return Promise.reject(new Error("Bad extension version"));
    return serialized(key.toLowerCase(), () => fsp.rm(dirOf(key), RM));
  }

  // ── In use: which folder serves an id's bare /__plugins__/<id>/ URLs ─────────

  let live = new Map();

  /** `key` is the workspace's (or `checkout:<commit>`); a checkout's folders
   *  never reach the next launch's network policy. */
  async function setLive(map, key = "") {
    const next = new Map();
    for (const [id, folder] of Object.entries(map && typeof map === "object" ? map : {})) {
      const parsed = parseLockedKey(folder);
      if (parsed && parsed.id === id) next.set(id, folder);
    }
    live = next;
    await fsp.mkdir(lockedDir(), { recursive: true });
    await fsp.writeFile(
      path.join(lockedDir(), LIVE_FILE),
      JSON.stringify({ key: String(key), swaps: Object.fromEntries(next) }),
    );
  }

  const liveFolder = (id) => live.get(id) ?? null;

  /** The folders the last session had in use, verified and agreed to, for the
   *  launch's network policy and grants. */
  async function lastLive() {
    let saved = {};
    try {
      saved = JSON.parse(await fsp.readFile(path.join(lockedDir(), LIVE_FILE), "utf8"));
    } catch {}
    if (!saved || typeof saved !== "object" || typeof saved.key !== "string" || saved.key.startsWith("checkout:"))
      return [];
    const out = [];
    for (const folder of Object.values(saved.swaps && typeof saved.swaps === "object" ? saved.swaps : {})) {
      const copy = parseLockedKey(folder) ? await verified(String(folder)) : null;
      if (copy && copy.origin.accepted) out.push(copy);
    }
    return out;
  }

  /** The manifest of a kept version by its folder name, for the grant
   *  dialogues: its id is the folder name, so grants are its own. */
  async function manifestFor(folder) {
    if (!parseLockedKey(folder)) return null;
    const copy = await verified(folder);
    return copy ? { ...copy.manifest, id: folder, name: `${copy.manifest.name} ${copy.manifest.version}` } : null;
  }

  // ── Layouts files that carry release zips ───────────────────────────────────

  /** The zip of a recorded version, from the cache or its release. */
  async function zipFor({ id, version, repo, sha256 }) {
    if (!lockedKey(id, version) || typeof sha256 !== "string" || !SHA256.test(sha256)) throw new Error("Bad extension version");
    const full = typeof repo === "string" ? repo.toLowerCase() : "";
    const cached = await readZipCache(sha256, full, version);
    if (cached) return cached.data;
    await gateRepo(full);
    const downloaded = await download(full, version, sha256);
    if (!downloaded) throw new Error(`Couldn't get ${id} ${version}'s file.`);
    await writeZipCache(sha256, downloaded.data, { repo: full, version });
    return downloaded.data;
  }

  /** All the zips files may leave here at once, until the next prune. */
  const MAX_FILE_ZIPS_BYTES = 1024 * 1024 * 1024;

  /** Keep a zip a layouts file carried, if its bytes hash to `sha256`.
   *  Resolves whether it was new here. */
  async function storeZip({ sha256, data }) {
    const bytes = Buffer.from(data instanceof Uint8Array ? data : []);
    if (typeof sha256 !== "string" || !SHA256.test(sha256) || bytes.length === 0) throw new Error("Bad file");
    if (bytes.length > MAX_ZIP_BYTES) throw new Error("The file is too large.");
    if (sha256Hex(bytes) !== sha256) throw new Error("The file isn't the one the workspace was made with.");
    if ((await readZipCache(sha256, null, null)) === null && (await zipsBytes()) + bytes.length > MAX_FILE_ZIPS_BYTES)
      throw new Error("There's no more room for extension files from layouts files.");
    return { added: await writeZipCache(sha256, bytes, null) };
  }

  return { install, list, prune, sweep, accept, discard, setLive, liveFolder, lastLive, manifestFor, zipFor, storeZip };
}

module.exports = { createLockedStore, lockedKey, parseLockedKey, LOCKED_ORIGIN_FILE: ORIGIN_FILE, MAX_ZIP_BYTES };
