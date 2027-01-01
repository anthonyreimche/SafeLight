// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A project's history: a bare git repository in its working dir's git/ folder
// (the catalogue is the work tree, so nothing is ever checked out). The page
// builds the mirror's text (src/git/mirror.ts); this writes it as git objects,
// builds trees and commits by plumbing, and moves refs, always in that order,
// the ref last. Each repository runs one call at a time.
//
// A write lands whole (git-fs.cjs), and a marker under safelight/ says the
// history is open: one found at the next open means the app stopped without
// closing it, and the loose objects written since are checked against their
// names and dropped when they don't match, so a later commit writes them anew.

"use strict";

const path = require("node:path");
const zlib = require("node:zlib");
const crypto = require("node:crypto");
const nodeFs = require("node:fs");
const { isMirrorPath, refNameProblem, sameRefName } = require("./git-paths.cjs");
const { createGitRewrite } = require("./git-rewrite.cjs");

const MARKER = "safelight/open";
/** The largest per-photo data file read back: above the largest the
 *  Preferences let into a history (128 MB). */
const MAX_BYTES_READ = 256 * 1024 * 1024;
/** Config sections a history keeps. Anything else in a folder's config (a
 *  remote, a proxy, a credential helper, a branch's upstream, a URL rewrite)
 *  could steer where data goes or which refs move, so it is dropped: remotes
 *  live in Safelight's own record (git-remotes.cjs). */
const KEPT_CONFIG = new Set(["core", "safelight"]);
const BLOB_STAT = "safelight/blob-stat.json";
/** After a commit that wrote this many loose objects they go into one pack:
 *  a project folder synced by Dropbox or OneDrive copes badly with thousands
 *  of small files. */
const PACK_AFTER = 500;
/** What a pack from another machine may hold before it is refused. */
const MAX_PACK_OBJECTS = 400_000;
const MAX_TEXT_BYTES = 8 * 1024 * 1024;
const FILE_MODE = "100644";
const TREE_MODE = "040000";

class GitStoreError extends Error {
  constructor(code, message, detail = null) {
    super(message);
    this.code = code;
    this.detail = detail;
  }
}

const OID = /^[0-9a-f]{40}$/;

/** Git's tree order: names compared as bytes, a tree's as if it ended in "/". */
function treeOrder(a, b) {
  const ka = a.type === "tree" ? `${a.path}/` : a.path;
  const kb = b.type === "tree" ? `${b.path}/` : b.path;
  return Buffer.compare(Buffer.from(ka), Buffer.from(kb));
}

/**
 * @param {{
 *   fs: { promises: typeof import("node:fs").promises },
 *   git?: typeof import("isomorphic-git"),
 *   http?: import("isomorphic-git").HttpClient,
 *   now?: () => number,
 * }} deps
 */
function createGitStore({ fs, git = require("isomorphic-git"), now = Date.now }) {
  const fsp = fs.promises;
  const rewrite = createGitRewrite({ fs, git });
  const queues = new Map();
  /** gitdir → { oid, files: Map<path, oid>, dirs: Map<dir, oid> } for the last tree read. */
  const trees = new Map();
  /** gitdir → the open marker this app wrote, so a close leaves one another app
   *  wrote since (it took the project over) alone. */
  const markers = new Map();
  const markerKey = (gitdir) => path.resolve(gitdir).toLowerCase();

  function inTurn(gitdir, run) {
    const key = path.resolve(gitdir).toLowerCase();
    const before = queues.get(key) ?? Promise.resolve();
    const next = before.catch(() => {}).then(run);
    queues.set(key, next);
    const forget = () => {
      if (queues.get(key) === next) queues.delete(key);
    };
    next.then(forget, forget);
    return next;
  }

  const exists = (p) => fsp.stat(p).then(() => true, () => false);
  const opts = (gitdir) => ({ fs, gitdir });

  async function headInfo(gitdir) {
    const branch = (await git.currentBranch({ ...opts(gitdir), fullname: false }).catch(() => undefined)) ?? null;
    const head = await git.resolveRef({ ...opts(gitdir), ref: "HEAD" }).catch(() => null);
    return { initialized: true, branch, head };
  }

  /** Loose objects written since `since` (ms) whose bytes don't hash to their
   *  name: a write cut short before files landed whole. Removed, so the next
   *  commit that needs one writes it again. */
  async function dropDamagedObjects(gitdir, since) {
    let removed = 0;
    const objects = path.join(gitdir, "objects");
    for (const dir of await fsp.readdir(objects).catch(() => [])) {
      if (!/^[0-9a-f]{2}$/.test(dir)) continue;
      for (const name of await fsp.readdir(path.join(objects, dir)).catch(() => [])) {
        const file = path.join(objects, dir, name);
        if (!/^[0-9a-f]{38}$/.test(name)) continue;
        try {
          if ((await fsp.stat(file)).mtimeMs < since) continue;
          const raw = zlib.inflateSync(await fsp.readFile(file));
          if (crypto.createHash("sha1").update(raw).digest("hex") === dir + name) continue;
        } catch {
          // Unreadable or not zlib: damaged as surely as a wrong hash.
        }
        await fsp.unlink(file).catch(() => {});
        removed++;
      }
    }
    return removed;
  }

  /** The folder's config with only `core` and `safelight` kept (KEPT_CONFIG). */
  async function sanitizeConfig(gitdir) {
    const file = path.join(gitdir, "config");
    let text;
    try {
      text = await fsp.readFile(file, "utf8");
    } catch {
      return;
    }
    const kept = [];
    let keep = true;
    for (const line of text.split(/\r?\n/)) {
      const section = /^\s*\[\s*([A-Za-z0-9.-]+)/.exec(line);
      if (section) keep = KEPT_CONFIG.has(section[1].toLowerCase());
      if (keep) kept.push(line);
    }
    const clean = kept.join("\n").replace(/\n*$/, "\n");
    if (clean !== text) await fsp.writeFile(file, clean);
  }

  /** Open a history: made first with `create`. A `readOnly` open (a folder opened
   *  read-only, a card) writes nothing: no marker, no repair, no config change. */
  async function open(gitdir, { create = false, catalog = null, readOnly = false } = {}) {
    return inTurn(gitdir, async () => {
      const initialized = await exists(path.join(gitdir, "HEAD"));
      if (!initialized && (!create || readOnly)) return { initialized: false, branch: null, head: null, recovered: 0 };
      if (!initialized) {
        await git.init({ ...opts(gitdir), bare: true, defaultBranch: "main" });
        if (catalog) await git.setConfig({ ...opts(gitdir), path: "safelight.catalog", value: String(catalog) });
      }
      if (readOnly) return { ...(await headInfo(gitdir)), recovered: 0 };
      await sanitizeConfig(gitdir);
      const marker = path.join(gitdir, MARKER);
      let recovered = 0;
      const left = await fsp.stat(marker).catch(() => null);
      if (left) recovered = await dropDamagedObjects(gitdir, left.mtimeMs - 2000);
      const mark = `${now()} ${crypto.randomBytes(8).toString("hex")}`;
      await fsp
        .mkdir(path.dirname(marker), { recursive: true })
        .then(() => fsp.writeFile(marker, mark))
        .then(() => markers.set(markerKey(gitdir), mark))
        .catch(() => {});
      await rewrite.resume(gitdir);
      return { ...(await headInfo(gitdir)), recovered };
    });
  }

  /** The history was left cleanly: the next open checks nothing. */
  async function close(gitdir) {
    return inTurn(gitdir, async () => closeNow(gitdir));
  }

  /** close, at once and synchronously, for the app's quit, which can't wait. */
  function closeNow(gitdir) {
    trees.delete(gitdir);
    const mark = markers.get(markerKey(gitdir));
    markers.delete(markerKey(gitdir));
    if (mark === undefined) return;
    const marker = path.join(gitdir, MARKER);
    try {
      if (nodeFs.readFileSync(marker, "utf8") === mark) nodeFs.unlinkSync(marker);
    } catch {
      // Not there, or read-only: nothing to leave.
    }
  }

  async function commitOid(gitdir, ref) {
    try {
      const oid = await git.resolveRef({ ...opts(gitdir), ref });
      const { type, object } = await git.readObject({ ...opts(gitdir), oid, format: "parsed" });
      if (type === "commit") return oid;
      if (type === "tag") return object.object;
      throw new GitStoreError("not-found", `${ref} is not a commit`, ref);
    } catch (e) {
      if (e instanceof GitStoreError) throw e;
      if (OID.test(ref)) return ref;
      try {
        return await git.expandOid({ ...opts(gitdir), oid: ref });
      } catch {
        throw new GitStoreError("not-found", `There is no ${ref} in this history.`, ref);
      }
    }
  }

  /** Every file and folder of a commit's tree, by path. */
  async function readWholeTree(gitdir, commit) {
    const held = trees.get(gitdir);
    if (held && held.oid === commit) return held;
    const files = new Map();
    const dirs = new Map();
    const { commit: parsed } = await git.readCommit({ ...opts(gitdir), oid: commit });
    const walk = async (oid, prefix) => {
      dirs.set(prefix, oid);
      const { tree } = await git.readTree({ ...opts(gitdir), oid });
      for (const entry of tree) {
        const p = prefix ? `${prefix}/${entry.path}` : entry.path;
        if (entry.type === "tree") await walk(entry.oid, p);
        else files.set(p, entry.oid);
      }
    };
    await walk(parsed.tree, "");
    const whole = { oid: commit, files, dirs };
    trees.set(gitdir, whole);
    return whole;
  }

  async function tree(gitdir, ref) {
    return inTurn(gitdir, async () => {
      const commit = await commitOid(gitdir, ref);
      return { commit, files: Object.fromEntries((await readWholeTree(gitdir, commit)).files) };
    });
  }

  function checkPath(p) {
    if (!isMirrorPath(p)) throw new GitStoreError("bad-path", `${p} is not a path a history holds.`, String(p));
  }

  /** Store the mirror's text files as blobs; their ids by path. */
  async function putTexts(gitdir, files) {
    return inTurn(gitdir, async () => {
      const out = {};
      let n = 0;
      for (const { path: p, text } of files) {
        checkPath(p);
        if (typeof text !== "string") throw new GitStoreError("bad-path", `${p} has no text.`, p);
        out[p] = await git.writeBlob({ ...opts(gitdir), blob: Buffer.from(text, "utf8") });
        if (++n % 200 === 0) await new Promise((resolve) => setImmediate(resolve));
      }
      return out;
    });
  }

  /** Store files from the working dir (extension per-photo data) as blobs, read
   *  again only when their size or time moved. Resolves with each path's blob id
   *  (null: no such file) and the paths whose file is larger than `limit` bytes,
   *  which are left out. Each must lie in `root`'s blobs/: nothing else of a
   *  working dir, such as the data kept on this computer only, goes into a history. */
  async function putFiles(gitdir, root, files, { limit = Infinity } = {}) {
    return inTurn(gitdir, async () => {
      const statFile = path.join(gitdir, BLOB_STAT);
      let held = {};
      try {
        held = JSON.parse(await fsp.readFile(statFile, "utf8")) ?? {};
      } catch {
        held = {};
      }
      const out = {};
      const leftOut = [];
      let changed = false;
      const base = path.resolve(root);
      for (const { path: p, file } of files) {
        checkPath(p);
        const abs = path.resolve(base, String(file));
        const rel = path.relative(base, abs);
        if (rel.split(path.sep)[0] !== "blobs") throw new GitStoreError("bad-path", `${file} is outside the project's data.`, String(file));
        const st = await fsp.stat(abs).catch(() => null);
        if (!st || !st.isFile()) {
          out[p] = null;
          continue;
        }
        if (st.size > limit) {
          out[p] = null;
          leftOut.push(p);
          continue;
        }
        const was = held[rel];
        if (was && was.size === st.size && was.mtimeMs === st.mtimeMs && OID.test(was.oid)) {
          out[p] = was.oid;
          continue;
        }
        const oid = await git.writeBlob({ ...opts(gitdir), blob: await fsp.readFile(abs) });
        held[rel] = { size: st.size, mtimeMs: st.mtimeMs, oid };
        changed = true;
        out[p] = oid;
      }
      if (changed) await fs.promises.writeFile(statFile, JSON.stringify(held));
      return { oids: out, leftOut };
    });
  }

  /** The branch HEAD names, as refs/heads/<name>, or null when HEAD is detached. */
  async function headRef(gitdir) {
    const name = await git.currentBranch({ ...opts(gitdir), fullname: true }).catch(() => undefined);
    return name ?? null;
  }

  /**
   * Commit the tree `base` holds with `set` and `removed` applied, as a child
   * of `parents` (default: HEAD's commit), and move HEAD's branch to it, but
   * only while it still points where `expect` says (null: unborn). Resolves
   * with the new commit, or null when the tree is the parent's.
   */
  async function commit(gitdir, { set = {}, removed = [], message, author, parents, expect }) {
    return inTurn(gitdir, async () => {
      const ref = (await headRef(gitdir)) ?? "HEAD";
      const current = await git.resolveRef({ ...opts(gitdir), ref }).catch(() => null);
      if (expect !== undefined && expect !== current)
        throw new GitStoreError("moved", "The history moved on while this commit was being made.", current);
      const base = current ? await readWholeTree(gitdir, current) : { oid: null, files: new Map(), dirs: new Map() };
      const files = new Map(base.files);
      const touched = new Set();
      const touch = (p) => {
        for (let dir = path.posix.dirname(p); ; dir = path.posix.dirname(dir)) {
          touched.add(dir === "." ? "" : dir);
          if (dir === "." || dir === "") break;
        }
      };
      for (const [p, oid] of Object.entries(set)) {
        checkPath(p);
        if (!OID.test(oid)) throw new GitStoreError("bad-path", `${p} names no stored object.`, p);
        if (files.get(p) === oid) continue;
        files.set(p, oid);
        touch(p);
      }
      for (const p of removed) {
        if (!files.delete(p)) continue;
        touch(p);
      }
      if (touched.size === 0 && current && !parents) return null;
      const children = new Map();
      const childOf = (dir) => {
        let entries = children.get(dir);
        if (!entries) children.set(dir, (entries = new Map()));
        return entries;
      };
      for (const [p, oid] of files) {
        const dir = path.posix.dirname(p) === "." ? "" : path.posix.dirname(p);
        childOf(dir).set(path.posix.basename(p), { mode: FILE_MODE, path: path.posix.basename(p), oid, type: "blob" });
        for (let d = dir; d !== ""; ) {
          const parent = path.posix.dirname(d) === "." ? "" : path.posix.dirname(d);
          childOf(parent).set(path.posix.basename(d), { mode: TREE_MODE, path: path.posix.basename(d), oid: null, type: "tree" });
          d = parent;
        }
      }
      const dirOids = new Map();
      const writeDir = async (dir) => {
        const entries = [...(children.get(dir) ?? new Map()).values()];
        for (const entry of entries) {
          if (entry.type !== "tree") continue;
          const sub = dir ? `${dir}/${entry.path}` : entry.path;
          entry.oid = touched.has(sub) || !base.dirs.has(sub) ? await writeDir(sub) : base.dirs.get(sub);
        }
        const oid = await git.writeTree({ ...opts(gitdir), tree: entries.filter((e) => e.oid).sort(treeOrder) });
        dirOids.set(dir, oid);
        return oid;
      };
      const rootTree = await writeDir("");
      for (const [dir, oid] of base.dirs) if (!dirOids.has(dir) && children.has(dir)) dirOids.set(dir, oid);
      const parentList = parents ?? (current ? [current] : []);
      if (!parents && current && rootTree === base.dirs.get("")) return null;
      const seconds = Math.floor(now() / 1000);
      const who = {
        name: String(author?.name ?? ""),
        email: String(author?.email ?? ""),
        timestamp: seconds,
        timezoneOffset: new Date(now()).getTimezoneOffset(),
      };
      const text = String(message ?? "").trim() || "Snapshot";
      const oid = await git.writeCommit({
        ...opts(gitdir),
        commit: { message: `${text}\n`, tree: rootTree, parent: parentList, author: who, committer: who },
      });
      await git.writeRef({ ...opts(gitdir), ref: ref === "HEAD" ? "refs/heads/main" : ref, value: oid, force: true });
      trees.set(gitdir, { oid, files, dirs: dirOids });
      return oid;
    });
  }

  async function read(gitdir, ref, paths) {
    return inTurn(gitdir, async () => {
      const commit = await commitOid(gitdir, ref);
      const whole = await readWholeTree(gitdir, commit);
      const out = {};
      for (const p of paths) {
        const oid = whole.files.get(p);
        if (!oid) {
          out[p] = null;
          continue;
        }
        const { blob } = await git.readBlob({ ...opts(gitdir), oid });
        if (blob.byteLength > MAX_TEXT_BYTES) throw new GitStoreError("damaged", `${p} is too large to read.`, p);
        out[p] = Buffer.from(blob).toString("utf8");
      }
      return out;
    });
  }

  async function readBytes(gitdir, ref, p, { limit = MAX_BYTES_READ } = {}) {
    return inTurn(gitdir, async () => {
      const commit = await commitOid(gitdir, ref);
      const oid = (await readWholeTree(gitdir, commit)).files.get(p);
      if (!oid) return null;
      const { blob } = await git.readBlob({ ...opts(gitdir), oid });
      if (blob.byteLength > limit) throw new GitStoreError("damaged", `${p} is too large to read.`, p);
      return new Uint8Array(blob);
    });
  }

  async function log(gitdir, { ref = "HEAD", limit = 50, filepath } = {}) {
    return inTurn(gitdir, async () => {
      const head = await git.resolveRef({ ...opts(gitdir), ref }).catch(() => null);
      if (!head && ref === "HEAD") return [];
      const start = await commitOid(gitdir, ref);
      const entries = await git.log({ ...opts(gitdir), ref: start, depth: limit, ...(filepath ? { filepath } : {}) });
      return entries.map(({ oid, commit }) => ({
        oid,
        message: commit.message.replace(/\n$/, ""),
        author: commit.author,
        parents: commit.parent,
      }));
    });
  }

  async function mergeBase(gitdir, a, b) {
    return inTurn(gitdir, async () => {
      const [ours, theirs] = [await commitOid(gitdir, a), await commitOid(gitdir, b)];
      const [base] = await git.findMergeBase({ ...opts(gitdir), oids: [ours, theirs] });
      return { ours, theirs, base: base ?? null };
    });
  }

  // ── refs ───────────────────────────────────────────────────────────────────

  function checkName(name) {
    const problem = refNameProblem(name);
    if (problem) throw new GitStoreError("bad-name", problem, String(name));
  }

  async function branches(gitdir) {
    return inTurn(gitdir, async () => {
      const current = await git.currentBranch({ ...opts(gitdir), fullname: false }).catch(() => undefined);
      const names = await git.listBranches(opts(gitdir));
      const out = [];
      for (const name of names) out.push({ name, head: await git.resolveRef({ ...opts(gitdir), ref: `refs/heads/${name}` }), current: name === current });
      return out;
    });
  }

  /** Why `name` can't start a branch, or null: what createBranch refuses. */
  async function newBranchProblem(gitdir, name) {
    const problem = refNameProblem(name);
    if (problem) return { code: "bad-name", message: problem, detail: String(name) };
    const taken = (await git.listBranches(opts(gitdir))).find((b) => sameRefName(b, name));
    return taken ? { code: "name-taken", message: `There is a branch called ${taken} already.`, detail: taken } : null;
  }

  async function branchNameProblem(gitdir, name) {
    return inTurn(gitdir, async () => {
      const problem = await newBranchProblem(gitdir, name);
      return problem && { code: problem.code, message: problem.message };
    });
  }

  async function createBranch(gitdir, name, from = "HEAD") {
    return inTurn(gitdir, async () => {
      const problem = await newBranchProblem(gitdir, name);
      if (problem) throw new GitStoreError(problem.code, problem.message, problem.detail);
      const oid = await commitOid(gitdir, from);
      await git.writeRef({ ...opts(gitdir), ref: `refs/heads/${name}`, value: oid });
    });
  }

  /** Point HEAD at branch `name`. The page writes its state back first. */
  async function switchBranch(gitdir, name) {
    return inTurn(gitdir, async () => {
      if (!(await git.listBranches(opts(gitdir))).includes(name)) throw new GitStoreError("not-found", `There is no branch ${name}.`, name);
      await git.writeRef({ ...opts(gitdir), ref: "HEAD", value: `refs/heads/${name}`, symbolic: true, force: true });
      return headInfo(gitdir);
    });
  }

  /** Move branch `name` to `oid` (a fast-forward), only while it holds `expect`. */
  async function moveBranch(gitdir, name, oid, expect) {
    return inTurn(gitdir, async () => {
      const ref = `refs/heads/${name}`;
      const current = await git.resolveRef({ ...opts(gitdir), ref }).catch(() => null);
      if (current !== expect) throw new GitStoreError("moved", "The history moved on meanwhile.", current);
      await git.writeRef({ ...opts(gitdir), ref, value: await commitOid(gitdir, oid), force: true });
    });
  }

  async function renameBranch(gitdir, from, to) {
    return inTurn(gitdir, async () => {
      checkName(to);
      const names = await git.listBranches(opts(gitdir));
      if (!names.includes(from)) throw new GitStoreError("not-found", `There is no branch ${from}.`, from);
      const taken = names.find((b) => b !== from && sameRefName(b, to));
      if (taken) throw new GitStoreError("name-taken", `There is a branch called ${taken} already.`, taken);
      await git.renameBranch({ ...opts(gitdir), oldref: from, ref: to, checkout: false });
      const current = await git.currentBranch({ ...opts(gitdir), fullname: false }).catch(() => undefined);
      if (current === from) await git.writeRef({ ...opts(gitdir), ref: "HEAD", value: `refs/heads/${to}`, symbolic: true, force: true });
    });
  }

  async function deleteBranch(gitdir, name) {
    return inTurn(gitdir, async () => {
      const current = await git.currentBranch({ ...opts(gitdir), fullname: false }).catch(() => undefined);
      if (current === name) throw new GitStoreError("bad-name", "The branch in use can't be removed.", name);
      await git.deleteBranch({ ...opts(gitdir), ref: name });
    });
  }

  async function tags(gitdir) {
    return inTurn(gitdir, async () => {
      const out = [];
      for (const name of await git.listTags(opts(gitdir))) {
        const oid = await git.resolveRef({ ...opts(gitdir), ref: `refs/tags/${name}` });
        const { type, object } = await git.readObject({ ...opts(gitdir), oid, format: "parsed" });
        out.push(type === "tag" ? { name, target: object.object, message: object.message.replace(/\n$/, "") } : { name, target: oid, message: null });
      }
      return out;
    });
  }

  async function createTag(gitdir, name, { ref = "HEAD", message, author } = {}) {
    return inTurn(gitdir, async () => {
      checkName(name);
      const taken = (await git.listTags(opts(gitdir))).find((t) => sameRefName(t, name));
      if (taken) throw new GitStoreError("name-taken", `There is a tag called ${taken} already.`, taken);
      const object = await commitOid(gitdir, ref);
      if (!message) {
        await git.writeRef({ ...opts(gitdir), ref: `refs/tags/${name}`, value: object });
        return;
      }
      const tagger = { name: String(author?.name ?? ""), email: String(author?.email ?? ""), timestamp: Math.floor(now() / 1000), timezoneOffset: new Date(now()).getTimezoneOffset() };
      await git.annotatedTag({ ...opts(gitdir), ref: name, object, message, tagger });
    });
  }

  async function deleteTag(gitdir, name) {
    return inTurn(gitdir, () => git.deleteTag({ ...opts(gitdir), ref: name }));
  }

  // ── packs: carrying commits without a remote, and keeping loose files few ──

  /** Every object `tips` need that `haves` don't already reach. */
  async function reachable(gitdir, tips, haves = []) {
    const seen = new Set();
    const have = new Set();
    const walkCommits = async (starts, into, stop) => {
      const stack = [...starts];
      while (stack.length) {
        const oid = stack.pop();
        if (into.has(oid) || stop.has(oid)) continue;
        into.add(oid);
        if (into.size > MAX_PACK_OBJECTS) throw new GitStoreError("too-large", "That history is too large to carry at once.");
        const { commit } = await git.readCommit({ ...opts(gitdir), oid });
        stack.push(...commit.parent);
      }
    };
    const haveCommits = new Set();
    // A peer's commits this history lacks (two people diverged) are simply not
    // known here: only the ones it has narrow the pack.
    const known = [];
    for (const h of haves) {
      if (!OID.test(h)) continue;
      const ok = await git.readCommit({ ...opts(gitdir), oid: h }).then(() => true, () => false);
      if (ok) known.push(h);
    }
    await walkCommits(known, haveCommits, new Set());
    const commits = new Set();
    await walkCommits(tips, commits, haveCommits);
    const walkTree = async (oid, into) => {
      if (into.has(oid)) return;
      into.add(oid);
      const { tree } = await git.readTree({ ...opts(gitdir), oid });
      for (const entry of tree) {
        if (entry.type === "tree") await walkTree(entry.oid, into);
        else into.add(entry.oid);
      }
    };
    for (const oid of haveCommits) await walkTree((await git.readCommit({ ...opts(gitdir), oid })).commit.tree, have);
    for (const oid of commits) {
      seen.add(oid);
      await walkTree((await git.readCommit({ ...opts(gitdir), oid })).commit.tree, seen);
    }
    for (const oid of have) seen.delete(oid);
    return [...seen];
  }

  async function pack(gitdir, { ref, have = [] }) {
    return inTurn(gitdir, async () => {
      const head = await commitOid(gitdir, ref);
      const oids = await reachable(gitdir, [head], have);
      const { packfile } = await git.packObjects({ ...opts(gitdir), oids });
      return { bytes: packfile, head };
    });
  }

  /** Take a pack from another machine in, check that everything `head` reaches
   *  is a Safelight history, and point refs/remotes/<as> at it. */
  async function unpack(gitdir, bytes, { head, as }) {
    return inTurn(gitdir, async () => {
      checkName(as);
      if (!as.includes("/")) throw new GitStoreError("bad-name", "Name it <who>/<branch>.", as);
      const clash = (await git.listRefs({ ...opts(gitdir), filepath: "refs/remotes" }).catch(() => [])).find(
        (r) => r !== as && sameRefName(r, as),
      );
      if (clash) throw new GitStoreError("name-taken", `There are commits carried as ${clash} already.`, clash);
      if (!OID.test(String(head))) throw new GitStoreError("damaged", "The pack names no commit.");
      const buf = Buffer.from(bytes);
      if (buf.length < 32 || buf.subarray(0, 4).toString() !== "PACK") throw new GitStoreError("damaged", "That isn't a pack.");
      const sum = crypto.createHash("sha1").update(buf.subarray(0, buf.length - 20)).digest("hex");
      if (sum !== buf.subarray(buf.length - 20).toString("hex")) throw new GitStoreError("damaged", "The pack is damaged.");
      if (buf.readUInt32BE(8) > MAX_PACK_OBJECTS) throw new GitStoreError("too-large", "That pack holds too many objects.");
      const rel = `objects/pack/pack-${sum}.pack`;
      await fs.promises.writeFile(path.join(gitdir, rel), buf);
      try {
        await git.indexPack({ fs, dir: gitdir, gitdir, filepath: rel });
        await checkHistory(gitdir, head);
      } catch (e) {
        await fsp.unlink(path.join(gitdir, rel)).catch(() => {});
        await fsp.unlink(path.join(gitdir, rel.replace(/\.pack$/, ".idx"))).catch(() => {});
        if (e instanceof GitStoreError) throw e;
        throw new GitStoreError("damaged", `The pack can't be read: ${e.message}`);
      }
      const ref = `refs/remotes/${as}`;
      await git.writeRef({ ...opts(gitdir), ref, value: head, force: true });
      return { ref, head };
    });
  }

  /** Every commit `head` reaches holds only mirror paths. */
  async function checkHistory(gitdir, head) {
    const seen = new Set();
    const stack = [head];
    while (stack.length) {
      const oid = stack.pop();
      if (seen.has(oid)) continue;
      seen.add(oid);
      if (seen.size > MAX_PACK_OBJECTS) throw new GitStoreError("too-large", "That history is too long.");
      const { commit } = await git.readCommit({ ...opts(gitdir), oid });
      stack.push(...commit.parent);
      const walk = async (tree, prefix) => {
        for (const entry of (await git.readTree({ ...opts(gitdir), oid: tree })).tree) {
          const p = prefix ? `${prefix}/${entry.path}` : entry.path;
          if (entry.type === "tree") await walk(entry.oid, p);
          else if (entry.type !== "blob" || !isMirrorPath(p)) throw new GitStoreError("damaged", `The pack holds ${p}, which no Safelight history has.`, p);
        }
      };
      await walk(commit.tree, "");
    }
  }

  /** After a fetch from `remote`: every branch it brought holds only a
   *  Safelight history, or the ones that don't are taken out again and the
   *  fetch counts as failed. */
  async function checkRemote(gitdir, remote) {
    return inTurn(gitdir, async () => {
      const refs = await git.listRefs({ ...opts(gitdir), filepath: `refs/remotes/${remote}` }).catch(() => []);
      const bad = [];
      for (const name of refs) {
        const ref = `refs/remotes/${remote}/${name}`;
        try {
          const oid = await git.resolveRef({ ...opts(gitdir), ref });
          await checkHistory(gitdir, oid);
        } catch (e) {
          bad.push(name);
          await git.deleteRef({ ...opts(gitdir), ref }).catch(() => {});
        }
      }
      if (bad.length) throw new GitStoreError("damaged", `${remote} sent ${bad.join(", ")}, which isn't a Safelight history; it was left out.`, remote);
      return refs;
    });
  }

  /** Put the loose objects `oids` into one pack and remove them. Safe to cut
   *  short: the loose files go only once the pack and its index are whole. */
  async function packLoose(gitdir, oids) {
    if (oids.length < PACK_AFTER) return false;
    return inTurn(gitdir, async () => {
      const { filename } = await git.packObjects({ ...opts(gitdir), oids, write: true });
      await git.indexPack({ fs, dir: gitdir, gitdir, filepath: `objects/pack/${filename}` });
      for (const oid of oids) await fsp.unlink(path.join(gitdir, "objects", oid.slice(0, 2), oid.slice(2))).catch(() => {});
      return true;
    });
  }

  // ── data files that are to be in no version ──────────────────────────────

  function checkDataNames(names) {
    if (names.length === 0 || names.some((name) => !/^[A-Za-z0-9._-]{1,200}\.bin$/.test(name)))
      throw new GitStoreError("bad-path", "That isn't the name of extension data.", names.join(", "));
  }

  /** How many versions hold extension data files called `names` (git-rewrite.cjs). */
  async function countData(gitdir, names) {
    checkDataNames(names);
    return inTurn(gitdir, () => rewrite.count(gitdir, names));
  }

  /** Take the extension data files called `names` out of every version, and
   *  delete them; how many held one. */
  async function dropData(gitdir, names) {
    checkDataNames(names);
    return inTurn(gitdir, async () => {
      trees.delete(gitdir);
      const versions = await rewrite.drop(gitdir, names);
      if ((await rewrite.count(gitdir, names)) > 0)
        throw new GitStoreError("moved", "The history moved on while its versions were being changed: try again.");
      return versions;
    });
  }

  /** Loose objects on disk, for packLoose after a big commit. */
  async function looseObjects(gitdir) {
    const out = [];
    const objects = path.join(gitdir, "objects");
    for (const dir of await fsp.readdir(objects).catch(() => [])) {
      if (!/^[0-9a-f]{2}$/.test(dir)) continue;
      for (const name of await fsp.readdir(path.join(objects, dir)).catch(() => [])) if (/^[0-9a-f]{38}$/.test(name)) out.push(dir + name);
    }
    return out;
  }

  return {
    open,
    close,
    closeNow,
    checkRemote,
    info: (gitdir) => inTurn(gitdir, async () => ((await exists(path.join(gitdir, "HEAD"))) ? headInfo(gitdir) : { initialized: false, branch: null, head: null })),
    tree,
    putTexts,
    putFiles,
    commit,
    read,
    readBytes,
    log,
    mergeBase,
    resolve: (gitdir, ref) => inTurn(gitdir, () => commitOid(gitdir, ref)),
    isAncestor: (gitdir, ancestor, oid) => inTurn(gitdir, () => (ancestor === oid ? true : git.isDescendent({ ...opts(gitdir), oid, ancestor, depth: -1 }))),
    branches,
    branchNameProblem,
    createBranch,
    switchBranch,
    moveBranch,
    renameBranch,
    deleteBranch,
    tags,
    createTag,
    deleteTag,
    pack,
    unpack,
    countData,
    dropData,
    packLoose,
    looseObjects,
    inTurn,
  };
}

module.exports = { createGitStore, GitStoreError, PACK_AFTER };
