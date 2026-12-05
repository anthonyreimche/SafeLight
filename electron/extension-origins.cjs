// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Which network origins extensions may reach. The renderer CSP's connect-src is
// widened only by the origins a manifest declares in permissions.network, read
// from disk when the app starts: the installed extensions under
// <userData>/plugins, and the Developer Tools dev folder, laid out the way the
// renderer's dev-folder scanner (src/extensions/devtools/dev-folder.ts) reads
// it. Both are read the same way, so a build loaded from the dev folder gets
// exactly the policy its installed release will. main.cjs owns the real paths
// and the IPC; this module only reads and writes files, so it runs against temp
// folders in tests.

const fs = require("node:fs");
const path = require("node:path");
const OFFICIAL_EXTENSIONS = require("./official-extensions.json").extensions;

// A well-formed HTTPS or secure WebSocket origin, optionally with a single leading-label wildcard
// and a port. Nothing else may reach the policy, so a manifest can't inject
// 'unsafe-eval', a data: source, or a bare * into it.
const VALID_CONNECT_ORIGIN = /^(?:https|wss):\/\/(\*\.)?[a-z0-9.-]+(:\d+)?$/i;
const VALID_ID = /^[a-z0-9][a-z0-9._-]*$/i;

const CORE_EXTENSION_ID = "core";

/** An id only Safelight's own extensions may hold: "core" and everything under
 *  "core.", compared without case because the plugins folder may sit on a
 *  filesystem that ignores it. An installed extension sharing one would share
 *  the registry id of a built-in, so stopping it would sweep Safelight's own
 *  contributions. The renderer states the same rule in
 *  src/extensions/core-extension.ts. */
function isReservedExtensionId(id) {
  const lower = id.toLowerCase();
  return lower === CORE_EXTENSION_ID || lower.startsWith(`${CORE_EXTENSION_ID}.`);
}

const OFFICIAL_ID_PREFIX = "safelight";

/** An id only the official extensions may hold: "safelight" and everything
 *  under "safelight.", compared without case like the reserved ids. The
 *  renderer states the same rule in src/extensions/official-extensions.ts. */
function isOfficialOnlyId(id) {
  const lower = id.toLowerCase();
  return lower === OFFICIAL_ID_PREFIX || lower.startsWith(`${OFFICIAL_ID_PREFIX}.`);
}

/** Whether "owner/repo" is an official extension's repository or one of its
 *  aliases, compared without case. */
function isOfficialRepo(repo) {
  const named = String(repo).toLowerCase();
  return OFFICIAL_EXTENSIONS.some((e) =>
    [e.repo, ...(e.aliases || [])].some((r) => r.toLowerCase() === named)
  );
}

/** Whether `m` is an official extension: official-extensions.json lists its id
 *  and it names that row's repository or one of its aliases. */
function isOfficialManifest(m) {
  const row = OFFICIAL_EXTENSIONS.find((e) => e.id === m.id);
  if (!row || typeof m.repository !== "string") return false;
  const named = m.repository.toLowerCase();
  return [row.repo, ...(row.aliases || [])].some((r) => r.toLowerCase() === named);
}

/** Whether `m` is a manifest an extension may be installed, listed or read from:
 *  well formed, not under a reserved id, and official when its id says so. */
function validManifest(m) {
  return (
    m &&
    typeof m.id === "string" &&
    VALID_ID.test(m.id) &&
    !isReservedExtensionId(m.id) &&
    (!isOfficialOnlyId(m.id) || isOfficialManifest(m)) &&
    typeof m.name === "string" &&
    typeof m.version === "string" &&
    typeof m.main === "string" &&
    !m.main.includes("..")
  );
}

/** The valid manifest in `dir`, or null. */
function readManifest(dir) {
  try {
    const m = JSON.parse(fs.readFileSync(path.join(dir, "safelight.json"), "utf8"));
    return validManifest(m) ? m : null;
  } catch {
    return null;
  }
}

function subfolders(dir) {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name);
  } catch {
    return [];
  }
}

/** Installed extensions: plugins/<id>/safelight.json, the id naming its folder. */
function listInstalledManifests(pluginsDir) {
  const out = [];
  for (const name of subfolders(pluginsDir)) {
    const m = readManifest(path.join(pluginsDir, name));
    if (m && m.id === name) out.push(m);
  }
  return out;
}

async function readManifestAsync(dir) {
  try {
    const m = JSON.parse(await fs.promises.readFile(path.join(dir, "safelight.json"), "utf8"));
    return validManifest(m) ? m : null;
  } catch {
    return null;
  }
}

/** Where Safelight installed an extension from, written beside its files by
 *  the installer (extension-store/install.cjs). */
const INSTALL_ORIGIN_FILE = ".safelight-origin.json";
const SHA256 = /^[0-9a-f]{64}$/;
const REPO = /^[\w.-]+\/[\w.-]+$/;

const stringOrNull = (v, test) => (typeof v === "string" && (!test || test.test(v)) ? v : null);

/** The install origin in `dir`, or null when there is none or it is malformed. */
async function readInstallOriginAsync(dir) {
  let raw;
  try {
    raw = JSON.parse(await fs.promises.readFile(path.join(dir, INSTALL_ORIGIN_FILE), "utf8"));
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object" || typeof raw.repo !== "string" || !REPO.test(raw.repo)) return null;
  return {
    repo: raw.repo.toLowerCase(),
    tag: stringOrNull(raw.tag),
    asset: stringOrNull(raw.asset),
    sha256: stringOrNull(raw.sha256, SHA256),
    ref: stringOrNull(raw.ref),
  };
}

async function subfoldersAsync(dir) {
  try {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    return entries.filter((e) => e.isDirectory()).map((e) => e.name);
  } catch {
    return [];
  }
}

/** listInstalledManifests without blocking the main process. */
async function listInstalledManifestsAsync(pluginsDir) {
  const found = await Promise.all(
    (await subfoldersAsync(pluginsDir)).map(async (name) => {
      const dir = path.join(pluginsDir, name);
      const m = await readManifestAsync(dir);
      if (!m || m.id !== name) return null;
      // Only Safelight's own record says where it came from, never the manifest.
      const { installedFrom: _claimed, ...own } = m;
      const installedFrom = await readInstallOriginAsync(dir);
      return installedFrom ? { ...own, installedFrom } : own;
    })
  );
  return found.filter(Boolean);
}

/** Dev-folder extensions, each with the folder it is in. A folder with its own
 *  safelight.json is that one extension (the renderer loads just that one,
 *  valid or not); otherwise each immediate subfolder with a manifest is one,
 *  whatever the folder is called. Read without blocking: the folder may sit on
 *  a slow or network drive. */
async function listDevExtensions(folder) {
  if (!folder) return [];
  const rootManifest = path.join(folder, "safelight.json");
  const hasRoot = await fs.promises.access(rootManifest).then(() => true, () => false);
  if (hasRoot) {
    const root = await readManifestAsync(folder);
    return root ? [{ dir: folder, manifest: root }] : [];
  }
  const found = await Promise.all(
    (await subfoldersAsync(folder)).map(async (name) => {
      const dir = path.join(folder, name);
      const manifest = await readManifestAsync(dir);
      return manifest ? { dir, manifest } : null;
    })
  );
  return found.filter(Boolean);
}

async function listDevManifests(folder) {
  return (await listDevExtensions(folder)).map((e) => e.manifest);
}

/** The folder each dev-folder extension is in, by id, so app:// serves its
 *  files under /__plugins__/<id>/ as it serves an installed one's. The folder
 *  is read once each time it is set: every scan and reload in the Dev tab
 *  records it again. */
function devExtensionDirs() {
  let folder = null;
  let dirs = null;
  return {
    setFolder(next) {
      folder = next;
      dirs = null;
    },
    async dirFor(id) {
      if (!folder) return null;
      dirs ??= listDevExtensions(folder).then((found) => new Map(found.map((e) => [e.manifest.id, e.dir])));
      return (await dirs).get(id) ?? null;
    },
  };
}

/** Every well-formed HTTPS or wss origin the manifests declare, once each, in
 *  order. */
function declaredConnectHosts(manifests) {
  const hosts = new Set();
  for (const m of manifests) {
    const net =
      m && m.permissions && Array.isArray(m.permissions.network) ? m.permissions.network : [];
    for (const h of net) {
      const v = String(h || "").trim();
      if (VALID_CONNECT_ORIGIN.test(v)) hosts.add(v);
    }
  }
  return [...hosts];
}

/** The declared origins a launch's policy does not allow: what a restart adds. */
function pendingConnectHosts(declared, allowed) {
  const have = new Set(allowed);
  return declared.filter((h) => !have.has(h));
}

const isFolderPath = (v) => typeof v === "string" && v !== "" && path.isAbsolute(v);

/** The dev folder the renderer last recorded in `file`, or null. */
async function readDevFolder(file) {
  try {
    const v = JSON.parse(await fs.promises.readFile(file, "utf8")).folder;
    return isFolderPath(v) ? v : null;
  } catch {
    return null;
  }
}

/** Record the dev folder in `file`; null removes the record. Only an absolute
 *  path is recorded: the next launch reads it before the first window. */
async function writeDevFolder(file, folder) {
  if (folder === null) return fs.promises.rm(file, { force: true });
  if (!isFolderPath(folder)) throw new Error("Bad folder");
  await fs.promises.writeFile(file, JSON.stringify({ folder }));
}

module.exports = {
  VALID_ID,
  INSTALL_ORIGIN_FILE,
  VALID_CONNECT_ORIGIN,
  isReservedExtensionId,
  isOfficialOnlyId,
  isOfficialRepo,
  validManifest,
  listInstalledManifests,
  listInstalledManifestsAsync,
  readInstallOriginAsync,
  listDevManifests,
  devExtensionDirs,
  declaredConnectHosts,
  pendingConnectHosts,
  readDevFolder,
  writeDevFolder,
};
