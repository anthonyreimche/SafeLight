// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The file operations behind the renderer's native fs bridge, as plain methods
// with the NativeFsBridge shape. The Electron channels in ipc/fs.cjs wrap them,
// and `slu` calls them directly, so the app and the command line decide paths,
// listings and locks the same way. Native dialogs, trash and reveal need Electron
// and stay in ipc/fs.cjs.

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { readFileRange } = require("./file-range.cjs");
const { acquireLock, refreshLock, releaseLock } = require("./file-lock.cjs");
const { createFolderFinder } = require("./folder-identity.cjs");

// Base directory for "separate" catalogues: the user's override if set, else a
// stable folder under the app's userData. Shared by the resolve + list handlers
// so they always agree on where catalogues live.
function externalCatalogBase(userDataDir, baseOverride) {
  return baseOverride && String(baseOverride).trim()
    ? path.resolve(String(baseOverride))
    : path.join(userDataDir, "external-catalogs");
}

// Where the per-source "spillover pointer" lives: a tiny file recording which
// separate catalogue a read-only source spilled into. Kept under the app-data
// DEFAULT (never the user's chosen base) and keyed by a hash of the source path,
// so a later writeable open finds the spillover to fold back regardless of which
// "Separate catalogue location" is configured at that time. One file per source →
// no shared-index contention; writes are atomic (temp + rename).
function spilloverPointerPath(userDataDir, rootPath) {
  const src = path.resolve(String(rootPath));
  const tag = crypto.createHash("sha1").update(src).digest("hex");
  return path.join(userDataDir, "external-catalogs", ".pointers", `${tag}.json`);
}

// The "<leaf>-<tag>" a source's separate catalogues are named by (see
// fs:externalCatalogDir).
function catalogStem(src) {
  const tag = crypto.createHash("sha1").update(src).digest("hex").slice(0, 8);
  const leaf = path.basename(src).replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 40) || "folder";
  return `${leaf}-${tag}`;
}

// Whether a scan walking into the folder `link` resolves to would find what it
// finds anyway: the folder is `dir` or one above it (it would come back round
// forever), or lies inside the project folder `root` (its photos twice), by real
// path. A link out of the project, to a NAS share or another drive, is followed.
async function walkedAnyway(dir, link, root) {
  const target = await fs.promises.realpath(link).catch(() => null);
  if (target === null) return false;
  if (root) {
    const inside = await fs.promises.realpath(root).catch(() => null);
    if (inside !== null && target.startsWith(inside.endsWith(path.sep) ? inside : inside + path.sep))
      return true;
  }
  for (let at = path.resolve(dir); ; at = path.dirname(at)) {
    if ((await fs.promises.realpath(at).catch(() => null)) === target) return true;
    if (path.dirname(at) === at) return false;
  }
}

// One listing entry. A link (a symlink, or a junction on Windows) is listed as what
// it points to; a broken one as a folder, whose own listing then fails, so the scan
// marks it unreadable instead of dropping what it held. A folder link the walk
// would find anyway is left out (walkedAnyway). With `withSizes`, files carry their
// size and modification time, for telling a photo's file from another of the same
// name or from what it held before; it costs a stat per file, a round trip each on
// a network share, so only the scan asks.
async function listEntry(dir, d, root, withSizes) {
  const full = path.join(dir, d.name);
  if (d.isDirectory()) return { name: d.name, kind: "directory" };
  if (d.isFile() && !withSizes) return { name: d.name, kind: "file" };
  let st;
  try {
    st = await fs.promises.stat(full);
  } catch {
    return d.isSymbolicLink() ? { name: d.name, kind: "directory" } : { name: d.name, kind: "file" };
  }
  if (!st.isDirectory())
    return withSizes
      ? { name: d.name, kind: "file", size: st.size, mtimeMs: st.mtimeMs }
      : { name: d.name, kind: "file" };
  return (await walkedAnyway(dir, full, root)) ? null : { name: d.name, kind: "directory" };
}

// How many entries of one listing are looked at a time: a folder of thousands of
// photos on a network share would otherwise open thousands of stats at once.
const LIST_CONCURRENCY = 16;

// `fn` over `items`, at most `limit` at a time, the results in the items' order.
async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

// Recursive size of a directory in bytes. Best-effort: symlinks aren't followed
// (lstat) so it can't loop, and any unreadable entry is skipped. Used on demand
// by the Stored-catalogues manager, never on a hot path.
async function dirSizeBytes(dir) {
  let total = 0;
  let entries;
  try {
    entries = await fs.promises.readdir(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    try {
      if (e.isDirectory()) total += await dirSizeBytes(p);
      else if (e.isFile()) total += (await fs.promises.lstat(p)).size;
    } catch {
      /* skip unreadable entry */
    }
  }
  return total;
}

// The preload stringifies every path, so a renderer bug that passes undefined
// arrives as "undefined": relative, it would resolve against the main process's
// working directory. Mutating channels take absolute paths only.
function absolutePath(p) {
  if (typeof p !== "string" || p === "" || !path.isAbsolute(p))
    throw new Error(`Refused a path that isn't absolute: ${JSON.stringify(p)}`);
  return p;
}

// A drive, filesystem or network-share root, which no remove or move may take.
function notRoot(p) {
  const at = path.resolve(absolutePath(p));
  if (at === path.parse(at).root) throw new Error(`Refused a filesystem root: ${p}`);
  return p;
}

// The leaf of a separate catalogue's folder: "<slug>-<8 hex>[-<n>]" (catalogStem).
const CATALOG_LEAF = /-[0-9a-f]{8}(-\d+)?$/;

const LOCK_OWNERS = new Set(["safelight", "slu"]);

const lockFile = (workingDir) => path.join(absolutePath(workingDir), "writer.lock");

/**
 * @param {{
 *   userData: string | (() => string),
 *   baseOverride?: () => string,
 *   writer: { write(file: string, data: Uint8Array): Promise<void> },
 * }} deps `baseOverride` is the separate-catalogue folder to use when a call names none.
 */
function createFsBridge({ userData, baseOverride, writer }) {
  const dataDir = () => (typeof userData === "function" ? userData() : userData);
  const baseFor = (given) => externalCatalogBase(dataDir(), given || (baseOverride ? baseOverride() : ""));
  const folders = createFolderFinder();

  return {
    // With a range, only those bytes cross (file-range.cjs): the import reads a
    // RAW's head and camera preview, not the whole file.
    async read(p, range) {
      if (range) return readFileRange(p, range.start, range.end);
      const st = await fs.promises.stat(p);
      const data = await fs.promises.readFile(p); // Buffer → Uint8Array in renderer
      return { data, mtimeMs: st.mtimeMs, size: st.size };
    },

    readFileSlice: readFileRange,

    // Atomic, ordered per file (atomic-write.cjs). The write is queued before the
    // call returns, so a window's last flush is already pending at will-quit.
    async write(p, data) {
      return writer.write(absolutePath(p), data instanceof Uint8Array ? data : Buffer.from(data));
    },

    // `root` is the project folder the listing is for, if any (walkedAnyway).
    // `withSizes` asks for each file's size and time (listEntry).
    async list(p, root, withSizes) {
      let ents;
      try {
        ents = await fs.promises.readdir(p, { withFileTypes: true });
      } catch (e) {
        // A missing dir lists empty, like FSA; a broken link fails (listEntry).
        if (e && e.code === "ENOENT") {
          const link = await fs.promises.lstat(p).then((st) => st.isSymbolicLink(), () => false);
          if (!link) return [];
        }
        // Only the message crosses IPC; lead it with the errno so the renderer
        // can tell a folder it may not list (EACCES/EPERM) from any other failure.
        if (e && typeof e.code === "string" && !String(e.message).startsWith(`${e.code}:`))
          throw Object.assign(new Error(`${e.code}: ${e.message}`), { code: e.code });
        throw e;
      }
      const listed = await mapLimit(ents, LIST_CONCURRENCY, (d) => listEntry(p, d, root, withSizes === true));
      return listed.filter((entry) => entry !== null);
    },

    async mkdir(p) {
      await fs.promises.mkdir(absolutePath(p), { recursive: true });
    },

    // Resolve a "separate" .safelight working directory for a project folder — used
    // when the source can't host its own (a read-only memory card) or when the user
    // picked "Separate folder" in Preferences. The catalog/previews/RAW cache live
    // here instead, under `baseOverride` if set, otherwise under the app's userData.
    // Keyed by a hash of the source path so every folder keeps its own stable
    // catalogue and two folders at different paths never collide.
    //   create === false → existence probe: returns the dir iff a catalogue already
    //     lives here (so a redirected source keeps its catalogue instead of being
    //     orphaned when it later becomes writeable), else null. Creates nothing.
    //   create !== false → creates the directory (so a write failure surfaces, e.g.
    //     an unwriteable override) and returns its absolute path. Idempotent: an
    //     existing catalogue is left untouched.
    //   variant > 1 → the source's further catalogues, "<leaf>-<tag>-<n>": what
    //     another card mounted at the same path keeps (see working-dir.ts).
    async externalCatalogDir(rootPath, override, create, variant) {
      const src = path.resolve(String(rootPath));
      const suffix = Number.isSafeInteger(variant) && variant > 1 ? `-${variant}` : "";
      const parent = path.join(baseFor(override), `${catalogStem(src)}${suffix}`);
      const dir = path.join(parent, ".safelight");
      if (create === false) {
        try {
          await fs.promises.access(path.join(dir, "catalog.json"));
          return dir;
        } catch {
          return null;
        }
      }
      await fs.promises.mkdir(dir, { recursive: true });
      // Record the source path (once) so the "Stored catalogues" manager can show
      // which folder an orphaned catalogue belonged to — the tag is a one-way hash.
      const meta = path.join(parent, "source.json");
      try {
        await fs.promises.access(meta);
      } catch {
        await fs.promises
          .writeFile(meta, JSON.stringify({ source: src, createdAt: Date.now() }))
          .catch(() => {});
      }
      return dir;
    },

    // The variants (see externalCatalogDir) of a source's separate catalogues that
    // hold a catalogue, in order: every one, so a variant deleted in the Stored-catalogs
    // manager doesn't hide the ones after it.
    async externalCatalogVariants(rootPath, override) {
      const base = baseFor(override);
      const stem = catalogStem(path.resolve(String(rootPath)));
      let names;
      try {
        names = await fs.promises.readdir(base);
      } catch {
        return [];
      }
      const variants = [];
      for (const name of names) {
        if (!name.startsWith(stem)) continue;
        const rest = name.slice(stem.length);
        const variant = rest === "" ? 1 : /^-\d+$/.test(rest) ? Number(rest.slice(1)) : 0;
        if (variant < 1) continue;
        try {
          await fs.promises.access(path.join(base, name, ".safelight", "catalog.json"));
          variants.push(variant);
        } catch {
          /* made, never saved */
        }
      }
      return variants.sort((a, b) => a - b);
    },

    // The catalogues this computer keeps for a folder (src/project/kept-here.ts)
    // under `baseOverride` or the app data dir, each with the folder's path its
    // mark holds, what it recorded of the folder, and when it was marked. One moved
    // back to its folder is no longer kept; with `movedBack`, those are the ones
    // listed instead, with the folder's path and the time from the mark of the move.
    async keptCatalogs(override, movedBack) {
      const base = baseFor(override);
      const names = await fs.promises.readdir(base).catch(() => []);
      const found = await mapLimit(
        names.filter((name) => CATALOG_LEAF.test(name)),
        LIST_CONCURRENCY,
        async (name) => {
          const dir = path.join(base, name, ".safelight");
          const there = (file) => fs.promises.access(path.join(dir, file)).then(() => true, () => false);
          const mark = path.join(dir, movedBack === true ? ".moved-back" : ".kept-here");
          const st = await fs.promises.stat(mark).catch(() => null);
          if (!st || !(await there("catalog.json"))) return null;
          if (movedBack !== true && (await there(".moved-back"))) return null;
          const folder = await fs.promises
            .readFile(path.join(dir, ".kept-folder.json"), "utf8")
            .then((text) => JSON.parse(text))
            .catch(() => null);
          return { dir, path: (await fs.promises.readFile(mark, "utf8")).trim(), folder, markedAt: st.mtimeMs };
        },
      );
      return found.filter((entry) => entry !== null);
    },

    // Which folder a path is, and where that folder is mounted now
    // (folder-identity.cjs).
    folderIdentity: (p) => folders.identify(absolutePath(p)),
    findFolder: (identity) => folders.find(identity),

    // A library source's .safelight (src/project/library-sources.ts): it has no
    // folder of its own, so its catalogue, previews, listing and originals always
    // live under the app data, one folder per `key` (the extension, its source and
    // the library it shows), named after the source for whoever looks in the folder.
    async sourceCatalogDir(key, name) {
      const tag = crypto.createHash("sha1").update(String(key)).digest("hex").slice(0, 8);
      const leaf = String(name).replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 40) || "source";
      const dir = path.join(dataDir(), "source-catalogs", `${leaf}-${tag}`, ".safelight");
      await fs.promises.mkdir(dir, { recursive: true });
      return dir;
    },

    // Enumerate the "separate" catalogues under `baseOverride` (or the app data dir)
    // for the Preferences manager: each entry is a per-source folder the user can
    // reveal or delete to reclaim disk. Best-effort — unreadable entries are skipped.
    async listExternalCatalogs(override) {
      const base = baseFor(override);
      let entries;
      try {
        entries = await fs.promises.readdir(base, { withFileTypes: true });
      } catch {
        return []; // base doesn't exist yet → nothing stored
      }
      const out = [];
      for (const e of entries) {
        if (!e.isDirectory()) continue;
        // Only ever list folders Safelight itself created — a "<slug>-<8 hex>[-<n>]"
        // leaf (see the keying above) that holds a .safelight working dir. Without
        // this, a user who points the base at one of their own directories would see
        // its unrelated subfolders listed as deletable "catalogues", and the delete
        // button (fs:remove → rm -rf) would wipe them. The filter makes that impossible.
        if (!CATALOG_LEAF.test(e.name)) continue;
        const dir = path.join(base, e.name);
        try {
          if (!(await fs.promises.stat(path.join(dir, ".safelight"))).isDirectory()) continue;
        } catch {
          continue; // no .safelight subdir → not one of ours
        }
        let sourcePath = null;
        let createdAt = null;
        // What the source held when last opened (volume-print.ts), so the catalogues
        // of two cards at one path can be told apart.
        let photoCount = null;
        let lastOpenedAt = null;
        let sampleNames = [];
        try {
          const meta = JSON.parse(
            await fs.promises.readFile(path.join(dir, "source.json"), "utf8"),
          );
          sourcePath = typeof meta.source === "string" ? meta.source : null;
          createdAt = typeof meta.createdAt === "number" ? meta.createdAt : null;
          photoCount = typeof meta.photos === "number" ? meta.photos : null;
          lastOpenedAt = typeof meta.openedAt === "number" ? meta.openedAt : null;
          if (Array.isArray(meta.volume))
            sampleNames = meta.volume
              .filter((v) => v && typeof v.relPath === "string")
              .slice(0, 3)
              .map((v) => v.relPath.slice(v.relPath.lastIndexOf("/") + 1));
        } catch {
          /* pre-source.json catalogue, or unreadable meta — leave nulls */
        }
        let mtimeMs = 0;
        try {
          mtimeMs = (await fs.promises.stat(dir)).mtimeMs;
        } catch {
          /* ignore */
        }
        const bytes = await dirSizeBytes(dir).catch(() => 0);
        out.push({
          path: dir,
          name: e.name,
          sourcePath,
          createdAt,
          bytes,
          mtimeMs,
          photoCount,
          lastOpenedAt,
          sampleNames,
        });
      }
      return out;
    },

    // Record where a source's read-only spillover catalogue lives, through the
    // shared atomic writer so it is queued per file and drained at quit.
    async setSpilloverPointer(rootPath, spilloverDir) {
      const body = JSON.stringify({
        source: path.resolve(String(rootPath)),
        spillover: String(spilloverDir),
      });
      await writer.write(spilloverPointerPath(dataDir(), rootPath), Buffer.from(body));
    },

    // Look up a source's spillover dir, or null. Verifies the recorded source path
    // matches so a (truncated-hash) collision can't return another source's catalogue.
    async getSpilloverPointer(rootPath) {
      try {
        const meta = JSON.parse(
          await fs.promises.readFile(spilloverPointerPath(dataDir(), rootPath), "utf8"),
        );
        if (
          meta &&
          meta.source === path.resolve(String(rootPath)) &&
          typeof meta.spillover === "string"
        )
          return meta.spillover;
      } catch {
        /* no pointer */
      }
      return null;
    },

    async clearSpilloverPointer(rootPath) {
      await fs.promises.rm(spilloverPointerPath(dataDir(), rootPath), { force: true });
    },

    async remove(p) {
      await fs.promises.rm(notRoot(p), { recursive: true, force: true });
    },

    // Move/rename a file or directory. Used by folder-ops for drag-to-reorganize
    // and folder rename; one rename handles a whole subtree atomically.
    async move(src, dest) {
      notRoot(src);
      notRoot(dest);
      await fs.promises.mkdir(path.dirname(dest), { recursive: true });
      await fs.promises.rename(src, dest);
    },

    async exists(p) {
      try {
        await fs.promises.access(p);
        return true;
      } catch {
        return false;
      }
    },

    // The writer lock of a project's working directory (file-lock.cjs): who holds
    // it, or a token for the caller to refresh and release it with.
    async lockProject(workingDir, owner) {
      if (!LOCK_OWNERS.has(owner)) throw new Error(`Unknown lock owner: ${JSON.stringify(owner)}`);
      return acquireLock(lockFile(workingDir), owner);
    },

    async refreshProjectLock(workingDir, token) {
      return refreshLock(lockFile(workingDir), String(token));
    },

    async releaseProjectLock(workingDir, token) {
      await releaseLock(lockFile(workingDir), String(token));
    },
  };
}

module.exports = { createFsBridge, absolutePath, notRoot };
