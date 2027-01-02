// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Takes extensions' data files out of every version a project's history holds,
// for data that is kept on this computer only (api.develop.putLocalPhotoData)
// and was committed before it was. Commits, trees and tags are changed as bytes:
// a version that never held the data keeps its id, and in one that did only the
// trees that named it, its parents' ids and any signature over them change.
//
// It can be cut short anywhere. The new versions are written first, where
// nothing names them yet; then a journal of what each branch, tag and carried
// ref is to name; then the refs; and only once none names an old version are the
// old ones deleted. A journal found at the next open is finished (resume).

"use strict";

const path = require("node:path");
const zlib = require("node:zlib");
const crypto = require("node:crypto");

const JOURNAL = "safelight/rewrite.json";
const BLOB_STAT = "safelight/blob-stat.json";
/** blobs/<hh>/<photo>/<file>: how deep the files of a mirror's blobs/ lie. */
const DATA_DEPTH = 3;
const TREE_MODE = "40000";
const SUBMODULE_MODE = "160000";
const PACK_TYPES = { commit: 1, tree: 2, blob: 3, tag: 4 };
/** A pack is written and indexed in memory, so a big history gets several. */
const PACK_BYTES = 64 * 1024 * 1024;
const REF_LINE = /^([0-9a-f]{40}) (refs\/\S+)$/;
const OID = /^[0-9a-f]{40}$/;

const oidOf = (type, body) => crypto.createHash("sha1").update(`${type} ${body.length}\0`).update(body).digest("hex");

/** A tree's entries, each with the bytes it takes. */
function treeEntries(body) {
  const entries = [];
  for (let at = 0; at < body.length; ) {
    const space = body.indexOf(0x20, at);
    const nul = body.indexOf(0, space);
    const end = nul + 21;
    if (space < 0 || nul < 0 || end > body.length) throw new Error("A folder of the history is damaged.");
    entries.push({
      mode: body.toString("latin1", at, space),
      name: body.toString("utf8", space + 1, nul),
      oid: body.toString("hex", nul + 1, end),
      named: body.subarray(at, nul + 1),
      bytes: body.subarray(at, end),
    });
    at = end;
  }
  return entries;
}

/** A commit's or tag's header lines, and what follows them. */
function headerOf(body) {
  const end = body.indexOf("\n\n");
  const head = end < 0 ? body : body.subarray(0, end);
  return { lines: head.toString("latin1").split("\n"), rest: end < 0 ? Buffer.alloc(0) : body.subarray(end) };
}

const withHeader = (lines, rest) => Buffer.concat([Buffer.from(lines.join("\n"), "latin1"), rest]);

/** Header lines without a signature, which signs what the object was. */
function unsigned(lines) {
  let signature = false;
  return lines.filter((line) => {
    if (!line.startsWith(" ")) signature = /^gpgsig(-sha256)? /.test(line);
    return !signature;
  });
}

/** The ids a pack's index lists (version 2, the only one isomorphic-git reads). */
function indexedOids(idx) {
  if (idx.length < 1032 || idx.readUInt32BE(0) !== 0xff744f63) throw new Error("An index of the history is damaged.");
  const count = idx.readUInt32BE(1028);
  return Array.from({ length: count }, (_, i) => idx.toString("hex", 1032 + i * 20, 1052 + i * 20));
}

/** An object as a pack holds it: its type and length, then its bytes deflated. */
function packedObject(type, body) {
  const head = [];
  let size = body.length;
  let byte = (PACK_TYPES[type] << 4) | (size & 15);
  for (size = Math.floor(size / 16); size > 0; size = Math.floor(size / 128)) {
    head.push(byte | 0x80);
    byte = size & 0x7f;
  }
  head.push(byte);
  return Buffer.concat([Buffer.from(head), zlib.deflateSync(body)]);
}

/**
 * @param {{ fs: { promises: typeof import("node:fs").promises }, git: typeof import("isomorphic-git") }} deps
 */
function createGitRewrite({ fs, git }) {
  const fsp = fs.promises;
  const list = (dir) => fsp.readdir(dir).catch(() => []);
  const text = (file) => fsp.readFile(file, "utf8").catch(() => null);
  const remove = async (file) => {
    await fsp.unlink(file).catch((e) => {
      if (e?.code !== "ENOENT") throw e;
    });
  };

  /** Reads objects of a history whole, its packs held in memory meanwhile. */
  function reader(gitdir) {
    const cache = {};
    return async (oid) => {
      const { type, object } = await git.readObject({ fs, gitdir, oid, format: "content", cache });
      return { type, body: Buffer.from(object.buffer, object.byteOffset, object.byteLength) };
    };
  }

  /** Every file under `dir`, by its path from there with "/". */
  async function filesUnder(dir, prefix = "") {
    const files = [];
    for (const name of await list(dir)) {
      const file = path.join(dir, name);
      if ((await fsp.stat(file)).isDirectory()) files.push(...(await filesUnder(file, `${prefix}${name}/`)));
      else files.push(prefix + name);
    }
    return files;
  }

  /** What each ref names, a detached HEAD included; a ref that names another
   *  (HEAD on a branch) follows it by itself. */
  async function refsOf(gitdir) {
    const refs = new Map();
    for (const line of ((await text(path.join(gitdir, "packed-refs"))) ?? "").split("\n")) {
      const packed = REF_LINE.exec(line.trim());
      if (packed) refs.set(packed[2], packed[1]);
    }
    for (const name of ["HEAD", ...(await filesUnder(path.join(gitdir, "refs"), "refs/"))]) {
      const value = ((await text(path.join(gitdir, name))) ?? "").trim();
      if (OID.test(value)) refs.set(name, value);
      else refs.delete(name);
    }
    return refs;
  }

  /** The history without the data files `names`, worked out and not written:
   *  what each ref would name, the objects that takes, and how many versions
   *  hold such a file now. */
  async function plan(gitdir, names) {
    const wanted = new Set(names);
    const read = reader(gitdir);
    const made = new Map();
    const make = (type, body) => {
      const oid = oidOf(type, body);
      made.set(oid, { type, body });
      return oid;
    };
    const isData = (name) => {
      try {
        return wanted.has(decodeURIComponent(name));
      } catch {
        return false;
      }
    };

    /** Each tree without the files, by depth and id; null for one left empty. */
    const trees = new Map();
    const withoutData = async (oid, depth) => {
      const key = `${depth}:${oid}`;
      if (trees.has(key)) return trees.get(key);
      const entries = treeEntries((await read(oid)).body);
      const kept = [];
      let changed = false;
      for (const entry of entries) {
        const folder = entry.mode === TREE_MODE;
        if (depth === DATA_DEPTH && !folder && isData(entry.name)) {
          changed = true;
          continue;
        }
        if (folder && depth < DATA_DEPTH && (depth > 0 || entry.name === "blobs")) {
          const inner = await withoutData(entry.oid, depth + 1);
          if (inner !== entry.oid) {
            changed = true;
            if (inner) kept.push(Buffer.concat([entry.named, Buffer.from(inner, "hex")]));
            continue;
          }
        }
        kept.push(entry.bytes);
      }
      const result = !changed ? oid : kept.length > 0 || depth === 0 ? make("tree", Buffer.concat(kept)) : null;
      trees.set(key, result);
      return result;
    };

    const commits = new Map();
    let versions = 0;
    const withParents = async (start) => {
      const parsed = new Map();
      const stack = [start];
      while (stack.length > 0) {
        const oid = stack.at(-1);
        if (commits.has(oid)) {
          stack.pop();
          continue;
        }
        if (!parsed.has(oid)) parsed.set(oid, headerOf((await read(oid)).body));
        const { lines, rest } = parsed.get(oid);
        const parents = lines.filter((line) => line.startsWith("parent ")).map((line) => line.slice(7));
        const waiting = parents.filter((parent) => !commits.has(parent));
        if (waiting.length > 0) {
          stack.push(...waiting);
          continue;
        }
        const tree = lines[0].slice(5);
        const without = await withoutData(tree, 0);
        if (without !== tree) versions++;
        if (without === tree && parents.every((parent) => commits.get(parent) === parent)) commits.set(oid, oid);
        else {
          const next = unsigned(lines).map((line) => (line.startsWith("parent ") ? `parent ${commits.get(line.slice(7))}` : line));
          next[0] = `tree ${without}`;
          commits.set(oid, make("commit", withHeader(next, rest)));
        }
        parsed.delete(oid);
        stack.pop();
      }
      return commits.get(start);
    };

    const renamed = async (oid) => {
      const { type, body } = await read(oid);
      if (type === "commit") return withParents(oid);
      if (type !== "tag") return oid;
      const { lines, rest } = headerOf(body);
      const object = lines[0].slice(7);
      const next = await renamed(object);
      if (next === object) return oid;
      const signature = rest.indexOf("\n-----BEGIN ");
      return make("tag", withHeader([`object ${next}`, ...unsigned(lines.slice(1))], signature < 0 ? rest : rest.subarray(0, signature + 1)));
    };

    const refs = [];
    for (const [ref, from] of await refsOf(gitdir)) {
      const to = await renamed(from);
      if (to !== from) refs.push({ ref, from, to });
    }
    return { refs, made, versions };
  }

  /** Every object the history's refs reach. */
  async function reached(gitdir) {
    const read = reader(gitdir);
    const seen = new Set();
    const stack = [...(await refsOf(gitdir)).values()];
    while (stack.length > 0) {
      const oid = stack.pop();
      if (seen.has(oid)) continue;
      seen.add(oid);
      const { type, body } = await read(oid);
      if (type === "tree") {
        for (const entry of treeEntries(body)) {
          if (entry.mode === TREE_MODE) stack.push(entry.oid);
          else if (entry.mode !== SUBMODULE_MODE) seen.add(entry.oid);
        }
      } else if (type !== "blob") {
        for (const line of headerOf(body).lines) {
          const named = /^(?:tree|parent|object) ([0-9a-f]{40})$/.exec(line);
          if (named) stack.push(named[1]);
        }
      }
    }
    return seen;
  }

  /** Write `objects` ([id, () => { type, body }]) as packs, each read back by its
   *  index before the next; the names of the files written. */
  async function writePacks(gitdir, objects) {
    const written = [];
    let parts = [];
    let oids = [];
    let bytes = 0;
    const flush = async () => {
      if (oids.length === 0) return;
      const head = Buffer.alloc(12);
      head.write("PACK");
      head.writeUInt32BE(2, 4);
      head.writeUInt32BE(oids.length, 8);
      const body = Buffer.concat([head, ...parts]);
      const sum = crypto.createHash("sha1").update(body).digest();
      const name = `pack-${sum.toString("hex")}`;
      await fsp.mkdir(path.join(gitdir, "objects/pack"), { recursive: true });
      await fsp.writeFile(path.join(gitdir, `objects/pack/${name}.pack`), Buffer.concat([body, sum]));
      const indexed = new Set((await git.indexPack({ fs, dir: gitdir, gitdir, filepath: `objects/pack/${name}.pack` })).oids);
      if (oids.some((oid) => !indexed.has(oid))) throw new Error("A pack of the history didn't read back as it was written.");
      written.push(`${name}.pack`, `${name}.idx`);
      [parts, oids, bytes] = [[], [], 0];
    };
    for (const [oid, object] of objects) {
      const { type, body } = await object();
      const packed = packedObject(type, body);
      if (bytes > 0 && bytes + packed.length > PACK_BYTES) await flush();
      parts.push(packed);
      oids.push(oid);
      bytes += packed.length;
    }
    await flush();
    return written;
  }

  async function looseOids(gitdir) {
    const oids = [];
    for (const dir of await list(path.join(gitdir, "objects"))) {
      if (!/^[0-9a-f]{2}$/.test(dir)) continue;
      for (const name of await list(path.join(gitdir, "objects", dir))) if (/^[0-9a-f]{38}$/.test(name)) oids.push(dir + name);
    }
    return oids;
  }

  /** Delete every object no ref reaches, and what still names one. */
  async function sweep(gitdir) {
    const keep = await reached(gitdir);
    // First: a data file whose object goes must be stored again when next committed.
    const statFile = path.join(gitdir, BLOB_STAT);
    const stats = await text(statFile);
    if (stats !== null) {
      let held = {};
      try {
        held = JSON.parse(stats) ?? {};
      } catch {
        // Unreadable: every file is stored again.
      }
      await fsp.writeFile(statFile, JSON.stringify(Object.fromEntries(Object.entries(held).filter(([, was]) => keep.has(was?.oid)))));
    }
    const packs = path.join(gitdir, "objects/pack");
    const before = await list(packs);
    const whole = new Set();
    for (const idx of before.filter((name) => name.endsWith(".idx"))) {
      const pack = idx.replace(/\.idx$/, ".pack");
      if (!before.includes(pack)) continue;
      const oids = indexedOids(await fsp.readFile(path.join(packs, idx)));
      const kept = oids.filter((oid) => keep.has(oid));
      if (kept.length === oids.length) {
        whole.add(idx).add(pack);
        continue;
      }
      const read = reader(gitdir);
      for (const name of await writePacks(gitdir, kept.map((oid) => [oid, () => read(oid)]))) whole.add(name);
    }
    // An index goes before its pack: a pack with none is never read.
    for (const name of before.filter((n) => !whole.has(n)).sort((a, b) => Number(b.endsWith(".idx")) - Number(a.endsWith(".idx"))))
      await remove(path.join(packs, name));
    for (const oid of await looseOids(gitdir)) if (!keep.has(oid)) await remove(path.join(gitdir, "objects", oid.slice(0, 2), oid.slice(2)));
    // What another git program may have left that names versions now gone.
    for (const name of ["ORIG_HEAD", "FETCH_HEAD", "objects/info/commit-graph"]) await remove(path.join(gitdir, name));
    for (const dir of ["logs", "objects/info/commit-graphs"])
      for (const file of await filesUnder(path.join(gitdir, dir))) await remove(path.join(gitdir, dir, file));
  }

  /** Point the journal's refs at their new versions. One that has moved on
   *  since the journal was written stays. */
  async function moveRefs(gitdir, refs) {
    const now = await refsOf(gitdir);
    for (const { ref, from, to } of refs) if (now.get(ref) === from) await git.writeRef({ fs, gitdir, ref, value: to, force: true });
    const packedFile = path.join(gitdir, "packed-refs");
    const packed = await text(packedFile);
    if (packed === null) return;
    const to = new Map(refs.map((r) => [`${r.from} ${r.ref}`, `${r.to} ${r.ref}`]));
    // Without its header and "^" lines, which say what each tag names, git works that out.
    const lines = packed.split("\n").map((line) => line.trim()).filter((line) => REF_LINE.test(line));
    if (lines.some((line) => to.has(line))) await fsp.writeFile(packedFile, lines.map((line) => `${to.get(line) ?? line}\n`).join(""));
  }

  async function finish(gitdir) {
    await sweep(gitdir);
    await remove(path.join(gitdir, JOURNAL));
  }

  /** Finish a rewrite that was cut short once its new versions were written. Old
   *  versions that can't be deleted yet wait for the next open. */
  async function resume(gitdir) {
    const journal = await text(path.join(gitdir, JOURNAL));
    if (journal === null) return;
    await moveRefs(gitdir, JSON.parse(journal).refs);
    await finish(gitdir).catch((e) => console.warn("[git] versions taken out of the history couldn't all be deleted yet:", e?.message ?? e));
  }

  /** Take the data files `names` out of every version; how many held one. */
  async function drop(gitdir, names) {
    const { refs, made, versions } = await plan(gitdir, names);
    if (versions === 0) return 0;
    await writePacks(gitdir, [...made].map(([oid, object]) => [oid, async () => object]));
    await fsp.mkdir(path.join(gitdir, path.dirname(JOURNAL)), { recursive: true });
    await fsp.writeFile(path.join(gitdir, JOURNAL), JSON.stringify({ version: 1, refs }));
    await moveRefs(gitdir, refs);
    await finish(gitdir);
    return versions;
  }

  return { count: async (gitdir, names) => (await plan(gitdir, names)).versions, drop, resume };
}

module.exports = { createGitRewrite };
