// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Taking an extension's data files out of every version of a project's history
// (git-rewrite.cjs): everything else stays as it was, byte for byte, nothing of
// the data is left in the repository, and a rewrite cut short at any write or
// delete loses nothing and is finished by the next open. Runs on real
// repositories in temp folders; the system git, when it is on PATH, checks them.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import git from "isomorphic-git";
import { createGitFs } from "./git-fs.cjs";
import { createGitStore } from "./git-store.cjs";

for (const key of Object.keys(process.env)) if (key.startsWith("GIT_")) delete process.env[key];

vi.setConfig({ testTimeout: 60_000 });

const FACES = "people.faces.bin";
const WARP = "warp.field.bin";
const author = { name: "Ana", email: "ana@example.com" };
const fs = createGitFs();

const systemGit = (() => {
  try {
    execFileSync("git", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();
const run = (gitdir: string, ...args: string[]) => execFileSync("git", ["--git-dir", gitdir, ...args], { stdio: "pipe" }).toString();

let root: string;
let gitdir: string;
let clock = 1_733_270_400_000;
const storeOver = (over: Parameters<typeof createGitStore>[0]["fs"] = fs) => createGitStore({ fs: over, now: () => (clock += 1000) });
type Store = ReturnType<typeof storeOver>;

beforeEach(async () => {
  root = await fsp.mkdtemp(path.join(os.tmpdir(), "sl-git-rewrite-"));
  gitdir = path.join(root, "git");
  await fsp.mkdir(path.join(root, "blobs"));
});

afterEach(async () => {
  await fsp.rm(root, { recursive: true, force: true });
});

/** Commit photo texts and data files as the page does; `null` removes a path. */
async function commit(store: Store, message: string, files: Record<string, string | null>, parents?: string[]): Promise<string> {
  const set: Record<string, string> = {};
  const removed: string[] = [];
  for (const [p, text] of Object.entries(files)) {
    if (text === null) removed.push(p);
    else if (p.startsWith("blobs/")) {
      const file = `blobs/${p.split("/").slice(2).join(".")}`;
      await fsp.writeFile(path.join(root, file), text);
      Object.assign(set, (await store.putFiles(gitdir, root, [{ path: p, file }])).oids);
    } else Object.assign(set, await store.putTexts(gitdir, [{ path: p, text }]));
  }
  const oid = await store.commit(gitdir, { set, removed, message, author, ...(parents ? { parents } : {}) });
  if (!oid) throw new Error(`nothing to commit for ${message}`);
  return oid;
}

const face = (n: number) => `PPL2 face number ${n} ${"x".repeat(40 + n)}`;

/** Two branches merged, a third, both kinds of tag and a carried branch, with
 *  faces from the third version on, beside data that stays. */
async function history(store: Store): Promise<void> {
  await store.open(gitdir, { create: true, catalog: "cat-1" });
  await commit(store, "Start of history", { "safelight.json": "{}\n", "photos/ab/p1.json": "p1\n", "photos/cd/p2.json": "p2\n" });
  await commit(store, "Warped", { [`blobs/ab/p1/${WARP}`]: "a warp field" });
  await store.createTag(gitdir, "before-faces");
  await store.createTag(gitdir, "first-look", { message: "Sent to the client", author });
  await commit(store, "Scanned", { [`blobs/ab/p1/${FACES}`]: face(1), [`blobs/cd/p2/${FACES}`]: face(2) });
  await store.createTag(gitdir, "scanned");
  await store.createTag(gitdir, "proofs", { message: "Proofs, étape 2", author });
  await store.createBranch(gitdir, "print");
  const ours = await commit(store, "Only a face changed", { [`blobs/ab/p1/${FACES}`]: face(3) });
  await store.switchBranch(gitdir, "print");
  const theirs = await commit(store, "Rated — für den Druck", { "photos/cd/p2.json": "p2 rated\n" });
  await store.switchBranch(gitdir, "main");
  await commit(store, "Merge print", { "photos/cd/p2.json": "p2 rated\n" }, [ours, theirs]);
  await commit(store, "Faces gone", { [`blobs/ab/p1/${FACES}`]: null, [`blobs/cd/p2/${FACES}`]: null, "photos/ab/p1.json": "p1 edited\n" });
  const { bytes, head } = await store.pack(gitdir, { ref: "print" });
  await store.unpack(gitdir, bytes, { head, as: "ben/print" });
  await store.close(gitdir);
}

interface Version {
  message: string;
  author: unknown;
  committer: unknown;
  files: Record<string, string>;
  parents: Version[];
  oid: string;
}

/** Every ref with all it reaches, files by content, read afresh from disk. */
async function everything(): Promise<Record<string, { tag: unknown; version: Version }>> {
  const cache = {};
  const at = { fs, gitdir, cache };
  const versions = new Map<string, Version>();
  const filesOf = async (tree: string, prefix = ""): Promise<Record<string, string>> => {
    const out: Record<string, string> = {};
    for (const entry of (await git.readTree({ ...at, oid: tree })).tree) {
      if (entry.type === "tree") Object.assign(out, await filesOf(entry.oid, `${prefix}${entry.path}/`));
      else out[prefix + entry.path] = Buffer.from((await git.readBlob({ ...at, oid: entry.oid })).blob).toString();
    }
    return out;
  };
  const versionOf = async (oid: string): Promise<Version> => {
    const known = versions.get(oid);
    if (known) return known;
    const { commit: c } = await git.readCommit({ ...at, oid });
    const version = { oid, message: c.message, author: c.author, committer: c.committer, files: await filesOf(c.tree), parents: [] as Version[] };
    versions.set(oid, version);
    for (const parent of c.parent) version.parents.push(await versionOf(parent));
    return version;
  };
  const out: Record<string, { tag: unknown; version: Version }> = {};
  for (const ref of ["HEAD", ...(await git.listRefs({ fs, gitdir, filepath: "refs" })).filter((r) => !r.endsWith("^{}")).map((r) => `refs/${r}`)]) {
    const oid = await git.resolveRef({ fs, gitdir, ref });
    const { type, object } = await git.readObject({ ...at, oid, format: "parsed" });
    const tag = type === "tag" ? { message: object.message, tagger: object.tagger, tag: object.tag } : null;
    out[ref] = { tag, version: await versionOf(type === "tag" ? object.object : oid) };
  }
  return out;
}

/** `all` with the faces' files left out, and ids only where asked. */
function comparable(all: Awaited<ReturnType<typeof everything>>) {
  const plain = (v: Version): unknown => ({
    message: v.message,
    author: v.author,
    committer: v.committer,
    files: Object.fromEntries(Object.entries(v.files).filter(([p]) => !p.endsWith(FACES)).sort()),
    parents: v.parents.map(plain),
  });
  return Object.fromEntries(Object.entries(all).map(([ref, { tag, version }]) => [ref, { tag, version: plain(version) }]));
}

const holdsFaces = (v: Version): boolean => Object.keys(v.files).some((p) => p.endsWith(FACES)) || v.parents.some(holdsFaces);

/** Every object in the repository, whatever reaches it. */
async function allObjects(): Promise<{ oid: string; content: string }[]> {
  const oids = new Set<string>();
  const objects = path.join(gitdir, "objects");
  for (const dir of await fsp.readdir(objects))
    if (/^[0-9a-f]{2}$/.test(dir)) for (const name of await fsp.readdir(path.join(objects, dir))) oids.add(dir + name);
  for (const name of await fsp.readdir(path.join(objects, "pack")).catch(() => [] as string[]))
    if (name.endsWith(".pack")) for (const oid of (await git.indexPack({ fs, dir: gitdir, gitdir, filepath: `objects/pack/${name}` })).oids) oids.add(oid);
  const cache = {};
  return Promise.all(
    [...oids].map(async (oid) => {
      const { object } = await git.readObject({ fs, gitdir, oid, format: "content", cache });
      return { oid, content: Buffer.from(object as Uint8Array).toString("latin1") };
    }),
  );
}

async function expectClean(before: Awaited<ReturnType<typeof everything>>): Promise<void> {
  const after = await everything();
  expect(comparable(after)).toEqual(comparable(before));
  for (const { version } of Object.values(after)) expect(holdsFaces(version)).toBe(false);
  expect((await allObjects()).filter((o) => o.content.includes("PPL2") || o.content.includes(FACES))).toEqual([]);
  expect(await fsp.stat(path.join(gitdir, "safelight/rewrite.json")).catch(() => null)).toBeNull();
  if (systemGit) expect(run(gitdir, "fsck", "--full", "--strict", "--unreachable")).toBe("");
}

describe("taking an extension's data out of a history", () => {
  it("leaves every version, branch, tag and other file as it was, and nothing of the data", async () => {
    const store = storeOver();
    await history(store);
    const before = await everything();
    expect(Object.keys(before).sort()).toEqual([
      "HEAD", "refs/heads/main", "refs/heads/print", "refs/remotes/ben/print",
      "refs/tags/before-faces", "refs/tags/first-look", "refs/tags/proofs", "refs/tags/scanned",
    ]);
    await store.open(gitdir);
    expect(await store.countData(gitdir, [FACES])).toBe(4);
    expect(await store.dropData(gitdir, [FACES])).toBe(4);
    await expectClean(before);
    const after = await everything();
    // A version from before the data keeps its id, and so does a tag on it.
    expect(after["refs/tags/before-faces"].version.oid).toBe(before["refs/tags/before-faces"].version.oid);
    expect(after["refs/heads/main"].version.oid).not.toBe(before["refs/heads/main"].version.oid);
    expect(await store.countData(gitdir, [FACES])).toBe(0);
    expect(await store.dropData(gitdir, [FACES])).toBe(0);
  });

  it("goes on: the next commit, and data stored before, are whole", async () => {
    const store = storeOver();
    await history(store);
    await store.open(gitdir);
    await store.dropData(gitdir, [FACES]);
    // Stored once already and then deleted with the versions that held it, so it
    // must be stored again rather than remembered by its size and time.
    const { oids } = await store.putFiles(gitdir, root, [{ path: `blobs/ab/p1/${FACES}`, file: `blobs/p1.${FACES}` }]);
    await store.commit(gitdir, { set: oids, message: "Again", author });
    expect(Buffer.from((await store.readBytes(gitdir, "HEAD", `blobs/ab/p1/${FACES}`))!).toString()).toBe(face(3));
    if (systemGit) expect(run(gitdir, "fsck", "--full", "--strict")).toBe("");
  });

  it("refuses what isn't a data file's name", async () => {
    const store = storeOver();
    await history(store);
    await store.open(gitdir);
    for (const names of [[], [""], ["../catalog.json"], ["photos"], ["a/b.bin"]])
      await expect(store.dropData(gitdir, names)).rejects.toMatchObject({ code: "bad-path" });
  });

  it("changes nothing when a version can't be read", async () => {
    const store = storeOver();
    await history(store);
    const version = (await everything())["refs/heads/main"].version.parents[0].parents[0];
    expect(version.message).toBe("Only a face changed\n");
    const file = path.join(gitdir, "objects", version.oid.slice(0, 2), version.oid.slice(2));
    const bytes = await fsp.readFile(file);
    await fsp.rm(file, { force: true });
    await store.open(gitdir);
    await expect(store.dropData(gitdir, [FACES])).rejects.toThrow();
    await fsp.writeFile(file, bytes);
    expect(holdsFaces((await everything()).HEAD.version)).toBe(true);
  });

  it.runIf(systemGit)("handles what git's own housekeeping makes: packed refs, deltas, signatures, a detached HEAD", async () => {
    const store = storeOver();
    await history(store);
    // A signed commit on top, as another git program could have made.
    const head = run(gitdir, "rev-parse", "HEAD").trim();
    const raw = execFileSync("git", ["--git-dir", gitdir, "cat-file", "commit", head]).toString();
    const signed = raw.replace(/\n\n/, "\ngpgsig -----BEGIN PGP SIGNATURE-----\n \n abc\n -----END PGP SIGNATURE-----\n\n").replace(/parent [0-9a-f]{40}/, `parent ${head}`);
    const oid = execFileSync("git", ["--git-dir", gitdir, "hash-object", "-t", "commit", "-w", "--stdin"], { input: signed }).toString().trim();
    run(gitdir, "update-ref", "refs/heads/signed", oid);
    run(gitdir, "pack-refs", "--all");
    run(gitdir, "-c", "pack.threads=1", "gc", "--prune=now", "-q");
    run(gitdir, "update-ref", "--no-deref", "HEAD", oid);
    const before = await everything();
    await store.open(gitdir);
    expect(await store.dropData(gitdir, [FACES])).toBe(4);
    await expectClean(before);
    expect(run(gitdir, "cat-file", "commit", "refs/heads/signed")).not.toContain("gpgsig");
    expect(run(gitdir, "rev-parse", "HEAD")).toBe(run(gitdir, "rev-parse", "refs/heads/signed"));
    expect(run(gitdir, "for-each-ref", "--format=%(refname)").trim().split("\n")).toHaveLength(8);
  });
});

describe("a rewrite cut short", () => {
  /** The app stopping at its `at`th write or delete: that one and all after fail. */
  function stopping(at: number) {
    const base = createGitFs();
    let done = 0;
    const counted = <A extends unknown[], R>(op: (...args: A) => Promise<R>) => async (...args: A): Promise<R> => {
      if (++done > at) throw Object.assign(new Error("the app stopped"), { code: "EIO" });
      return op(...args);
    };
    const promises = { ...base.promises, writeFile: counted(base.promises.writeFile), unlink: counted(base.promises.unlink) };
    return { fs: { ...base, promises } as ReturnType<typeof createGitFs>, count: () => done };
  }

  it("at any write or delete keeps a whole history, and the next open finishes it", async () => {
    await history(storeOver());
    const before = await everything();
    const pristine = path.join(root, "pristine");
    await fsp.cp(gitdir, pristine, { recursive: true });
    let finished = false;
    let changedOver = 0;
    for (let at = 0; !finished; at++) {
      await fsp.rm(gitdir, { recursive: true, force: true });
      await fsp.cp(pristine, gitdir, { recursive: true });
      const stop = stopping(Infinity);
      const warm = storeOver(stop.fs);
      await warm.open(gitdir);
      // Counted from the open on, so each round stops the rewrite itself one step later.
      const cut = stopping(at);
      const store = storeOver(cut.fs);
      finished = await store.dropData(gitdir, [FACES]).then(() => true, () => false);
      // As the app left it: every version readable, faces or not.
      expect(comparable(await everything())).toEqual(comparable(before));
      const again = storeOver();
      await again.open(gitdir);
      if (holdsFaces((await everything()).HEAD.version)) {
        expect(changedOver).toBe(0);
        await again.dropData(gitdir, [FACES]);
      } else changedOver++;
      await expectClean(before);
    }
    // Cut short both before the refs moved and, many times, after.
    expect(changedOver).toBeGreaterThan(5);
  });
});
