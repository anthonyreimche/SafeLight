// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A project's history as the main process keeps it: a bare repository written
// by plumbing, one call at a time, every file landing whole, refs last. Runs
// against temp folders; the system git, when it is on PATH, checks the result.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { createGitFs } from "./git-fs.cjs";
import { createGitStore, PACK_AFTER } from "./git-store.cjs";
import { refNameProblem } from "./git-paths.cjs";

// A git hook (the pre-push check) runs these tests with GIT_DIR and friends
// set, which would point every git command below at the hook's repository.
for (const key of Object.keys(process.env)) if (key.startsWith("GIT_")) delete process.env[key];

// Real repositories of many small files, which a virus scanner reads one by one: on a
// busy disk that is seconds of work, not a hang.
vi.setConfig({ testTimeout: 30_000 });

let root: string;
let gitdir: string;
const fs = createGitFs();
const store = createGitStore({ fs, now: () => 1_733_270_400_000 });
const author = { name: "Ana", email: "" };

const systemGit = (() => {
  try {
    execFileSync("git", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

beforeEach(async () => {
  root = await fsp.mkdtemp(path.join(os.tmpdir(), "sl-git-store-"));
  gitdir = path.join(root, "git");
});

afterEach(async () => {
  await store.close(gitdir).catch(() => {});
  await fsp.rm(root, { recursive: true, force: true });
});

async function commitTexts(files: Record<string, string>, message = "Snapshot", extra: { removed?: string[] } = {}) {
  const oids = await store.putTexts(gitdir, Object.entries(files).map(([p, text]) => ({ path: p, text })));
  return store.commit(gitdir, { set: oids, removed: extra.removed ?? [], message, author });
}

describe("a project's history", () => {
  it("is a bare repository, made on request only", async () => {
    expect(await store.open(gitdir)).toMatchObject({ initialized: false });
    const opened = await store.open(gitdir, { create: true, catalog: "cat-1" });
    expect(opened).toMatchObject({ initialized: true, branch: "main", head: null });
    expect(await fsp.readFile(path.join(gitdir, "config"), "utf8")).toMatch(/bare = true/);
  });

  it("commits the mirror's files and reads them back", async () => {
    await store.open(gitdir, { create: true });
    const oid = await commitTexts({ "safelight.json": "{}\n", "photos/ab/p1.json": "one\n", "photos/cd/p2.json": "two\n" }, "Start");
    expect(oid).toMatch(/^[0-9a-f]{40}$/);
    const { files } = await store.tree(gitdir, "HEAD");
    expect(Object.keys(files).sort()).toEqual(["photos/ab/p1.json", "photos/cd/p2.json", "safelight.json"]);
    expect(await store.read(gitdir, "HEAD", ["photos/ab/p1.json", "photos/zz/none.json"])).toEqual({
      "photos/ab/p1.json": "one\n",
      "photos/zz/none.json": null,
    });
    const [entry] = await store.log(gitdir);
    expect(entry).toMatchObject({ oid, message: "Start", parents: [] });
    expect(entry.author.name).toBe("Ana");
    if (systemGit) {
      execFileSync("git", ["--git-dir", gitdir, "fsck", "--strict"], { stdio: "pipe" });
      expect(execFileSync("git", ["--git-dir", gitdir, "show", "HEAD:photos/cd/p2.json"]).toString()).toBe("two\n");
    }
  });

  it("writes only the trees a change touches, and nothing for no change", async () => {
    await store.open(gitdir, { create: true });
    const first = await commitTexts({ "photos/ab/p1.json": "one\n", "photos/cd/p2.json": "two\n" });
    const before = await store.looseObjects(gitdir);
    const second = await commitTexts({ "photos/ab/p1.json": "one changed\n" });
    const added = (await store.looseObjects(gitdir)).filter((o) => !before.includes(o));
    // the blob, photos/ab, photos/, the root and the commit
    expect(added).toHaveLength(5);
    expect(await store.log(gitdir)).toMatchObject([{ oid: second, parents: [first] }, { oid: first }]);
    expect(await commitTexts({ "photos/ab/p1.json": "one changed\n" })).toBeNull();
    expect(await store.commit(gitdir, { removed: ["photos/zz/none.json"], author })).toBeNull();
    await commitTexts({}, "Removed", { removed: ["photos/cd/p2.json"] });
    expect(Object.keys((await store.tree(gitdir, "HEAD")).files)).toEqual(["photos/ab/p1.json"]);
  });

  it("refuses a commit when the branch moved since the caller looked", async () => {
    await store.open(gitdir, { create: true });
    const first = await commitTexts({ "photos/ab/p1.json": "one\n" });
    await commitTexts({ "photos/ab/p1.json": "two\n" });
    const oids = await store.putTexts(gitdir, [{ path: "photos/ab/p1.json", text: "three\n" }]);
    await expect(store.commit(gitdir, { set: oids, author, expect: first })).rejects.toMatchObject({ code: "moved" });
  });

  it("refuses any path that isn't the mirror's", async () => {
    await store.open(gitdir, { create: true });
    for (const p of ["../catalog.json", "photos/ab/../../x.json", "raw/a.bin", ".git/config", "photos/AB/p.json"])
      await expect(store.putTexts(gitdir, [{ path: p, text: "x" }])).rejects.toMatchObject({ code: "bad-path" });
  });

  it("makes two-parent commits and finds the merge base", async () => {
    await store.open(gitdir, { create: true });
    const base = await commitTexts({ "photos/ab/p1.json": "base\n" });
    await store.createBranch(gitdir, "other");
    const ours = await commitTexts({ "photos/ab/p1.json": "ours\n" });
    await store.switchBranch(gitdir, "other");
    const theirs = await commitTexts({ "photos/cd/p2.json": "theirs\n" });
    await store.switchBranch(gitdir, "main");
    expect(await store.mergeBase(gitdir, "main", "other")).toEqual({ ours, theirs, base });
    const oids = await store.putTexts(gitdir, [{ path: "photos/cd/p2.json", text: "theirs\n" }]);
    const merged = await store.commit(gitdir, { set: oids, author, parents: [ours!, theirs!], message: "Merge other" });
    expect((await store.log(gitdir, { limit: 1 }))[0]).toMatchObject({ oid: merged, parents: [ours, theirs] });
    expect(await store.isAncestor(gitdir, theirs!, merged!)).toBe(true);
  });

  it("drops loose objects a crash left damaged, once, at the next open", async () => {
    await store.open(gitdir, { create: true });
    await commitTexts({ "photos/ab/p1.json": "one\n" });
    // The app stopped without closing the history: the marker stays.
    const blob = Buffer.from("blob 4\0two\n");
    const oid = (await import("node:crypto")).createHash("sha1").update(blob).digest("hex");
    const file = path.join(gitdir, "objects", oid.slice(0, 2), oid.slice(2));
    await fsp.mkdir(path.dirname(file), { recursive: true });
    await fsp.writeFile(file, zlib.deflateSync(blob).subarray(0, 5));
    const reopened = await store.open(gitdir);
    expect(reopened.recovered).toBe(1);
    await expect(fsp.stat(file)).rejects.toThrow();
    // The next commit that needs it writes it whole again.
    await commitTexts({ "photos/cd/p2.json": "two\n" });
    expect(await store.read(gitdir, "HEAD", ["photos/cd/p2.json"])).toEqual({ "photos/cd/p2.json": "two\n" });
  });

  it("checks nothing after a clean close", async () => {
    await store.open(gitdir, { create: true });
    await commitTexts({ "photos/ab/p1.json": "one\n" });
    await store.close(gitdir);
    const file = path.join(gitdir, "objects", "aa", "b".repeat(38));
    await fsp.mkdir(path.dirname(file), { recursive: true });
    await fsp.writeFile(file, "junk");
    expect((await store.open(gitdir)).recovered).toBe(0);
  });
});

describe("branches and tags", () => {
  it("compares names without case and refuses names a file system can't hold", async () => {
    await store.open(gitdir, { create: true });
    await commitTexts({ "photos/ab/p1.json": "one\n" });
    await store.createBranch(gitdir, "Trip");
    await expect(store.createBranch(gitdir, "trip")).rejects.toMatchObject({ code: "name-taken" });
    for (const bad of ["con", "a:b", "x/../y", "end.", "a b", "-x", "aux.txt", "a.lock"])
      await expect(store.createBranch(gitdir, bad)).rejects.toMatchObject({ code: "bad-name" });
    await store.renameBranch(gitdir, "Trip", "trip-2");
    expect((await store.branches(gitdir)).map((b) => b.name).sort()).toEqual(["main", "trip-2"]);
    await expect(store.deleteBranch(gitdir, "main")).rejects.toMatchObject({ code: "bad-name" });
    await store.deleteBranch(gitdir, "trip-2");
  });

  it("says why a name can't start a branch, by the rules a create keeps, without making one", async () => {
    await store.open(gitdir, { create: true });
    await commitTexts({ "photos/ab/p1.json": "one\n" });
    await store.createBranch(gitdir, "Trip");
    expect(await store.branchNameProblem(gitdir, "trip-2")).toBeNull();
    expect(await store.branchNameProblem(gitdir, "trip")).toEqual({ code: "name-taken", message: "There is a branch called Trip already." });
    for (const bad of ["con", "a b", "x/../y", ""])
      expect(await store.branchNameProblem(gitdir, bad)).toEqual({ code: "bad-name", message: refNameProblem(bad) });
    expect((await store.branches(gitdir)).map((b) => b.name).sort()).toEqual(["Trip", "main"]);
  });

  it("follows a renamed current branch", async () => {
    await store.open(gitdir, { create: true });
    await commitTexts({ "photos/ab/p1.json": "one\n" });
    await store.renameBranch(gitdir, "main", "master-copy");
    expect(await store.info(gitdir)).toMatchObject({ branch: "master-copy" });
  });

  it("keeps light and annotated tags", async () => {
    await store.open(gitdir, { create: true });
    const head = await commitTexts({ "photos/ab/p1.json": "one\n" });
    await store.createTag(gitdir, "light");
    await store.createTag(gitdir, "delivered", { message: "Sent to the client", author });
    await expect(store.createTag(gitdir, "Light")).rejects.toMatchObject({ code: "name-taken" });
    expect(await store.tags(gitdir)).toEqual([
      { name: "delivered", target: head, message: "Sent to the client" },
      { name: "light", target: head, message: null },
    ]);
    expect(await store.resolve(gitdir, "delivered")).toBe(head);
  });

  it("validates names as git and Windows both would", () => {
    expect(refNameProblem("feature/sky")).toBeNull();
    expect(refNameProblem("lpt1")).not.toBeNull();
    expect(refNameProblem("x@{1}")).not.toBeNull();
  });
});

describe("files from the working dir", () => {
  it("hashes a file again only when it changed, and leaves out large ones", async () => {
    await store.open(gitdir, { create: true });
    const blobs = path.join(root, "blobs");
    await fsp.mkdir(blobs);
    await fsp.writeFile(path.join(blobs, "p1.warp.bin"), Buffer.from([1, 2, 3]));
    await fsp.writeFile(path.join(blobs, "p1.big.bin"), Buffer.alloc(100));
    const ask = [
      { path: "blobs/ab/p1/warp.bin", file: "blobs/p1.warp.bin" },
      { path: "blobs/ab/p1/big.bin", file: "blobs/p1.big.bin" },
      { path: "blobs/ab/p1/gone.bin", file: "blobs/p1.gone.bin" },
    ];
    const { oids: first, leftOut } = await store.putFiles(gitdir, root, ask, { limit: 50 });
    expect(leftOut).toEqual(["blobs/ab/p1/big.bin"]);
    expect(first["blobs/ab/p1/warp.bin"]).toMatch(/^[0-9a-f]{40}$/);
    expect(first["blobs/ab/p1/big.bin"]).toBeNull();
    expect(first["blobs/ab/p1/gone.bin"]).toBeNull();
    const stat = JSON.parse(await fsp.readFile(path.join(gitdir, "safelight", "blob-stat.json"), "utf8"));
    expect(Object.keys(stat)).toHaveLength(1);
    await expect(
      store.putFiles(gitdir, root, [{ path: "blobs/ab/p1/x.bin", file: "../outside.bin" }]),
    ).rejects.toMatchObject({ code: "bad-path" });
    const oid = first["blobs/ab/p1/warp.bin"]!;
    await store.commit(gitdir, { set: { "blobs/ab/p1/warp.bin": oid }, author });
    expect(Array.from((await store.readBytes(gitdir, "HEAD", "blobs/ab/p1/warp.bin"))!)).toEqual([1, 2, 3]);
  });
});

describe("packs", () => {
  it("carries a branch to another repository and checks what it holds", async () => {
    await store.open(gitdir, { create: true });
    const first = await commitTexts({ "photos/ab/p1.json": "one\n" });
    const second = await commitTexts({ "photos/cd/p2.json": "two\n" });
    const other = path.join(root, "other-git");
    await store.open(other, { create: true });
    const whole = await store.pack(gitdir, { ref: "main" });
    expect(whole.head).toBe(second);
    expect(await store.unpack(other, whole.bytes, { head: whole.head, as: "ana/main" })).toEqual({ ref: "refs/remotes/ana/main", head: second });
    expect(await store.read(other, "refs/remotes/ana/main", ["photos/cd/p2.json"])).toEqual({ "photos/cd/p2.json": "two\n" });
    // only what the other side lacks
    const third = await commitTexts({ "photos/cd/p2.json": "two again\n" });
    const since = await store.pack(gitdir, { ref: "main", have: [second!] });
    expect(since.bytes.byteLength).toBeLessThan(whole.bytes.byteLength);
    await store.unpack(other, since.bytes, { head: third!, as: "ana/main" });
    expect(await store.log(other, { ref: "refs/remotes/ana/main" })).toHaveLength(3);
    await store.close(other);
    expect(first).toBeTruthy();
  });

  it("refuses a pack whose history holds anything but the mirror", async () => {
    // A pack built by the system git from a repo with a stray file.
    if (!systemGit) return;
    const evil = path.join(root, "evil");
    execFileSync("git", ["init", "-q", "--initial-branch=main", evil]);
    await fsp.writeFile(path.join(evil, "run.sh"), "echo hi\n");
    execFileSync("git", ["-C", evil, "add", "."]);
    execFileSync("git", ["-C", evil, "-c", "user.name=x", "-c", "user.email=x", "commit", "-qm", "x"]);
    const head = execFileSync("git", ["-C", evil, "rev-parse", "HEAD"]).toString().trim();
    const bytes = execFileSync("git", ["-C", evil, "pack-objects", "--stdout", "--revs"], { input: "HEAD\n" });
    await store.open(gitdir, { create: true });
    await expect(store.unpack(gitdir, bytes, { head, as: "eve/main" })).rejects.toMatchObject({ code: "damaged" });
    await expect(store.resolve(gitdir, "refs/remotes/eve/main")).rejects.toMatchObject({ code: "not-found" });
    expect((await fsp.readdir(path.join(gitdir, "objects", "pack"))).filter((n) => n.endsWith(".pack"))).toEqual([]);
  });

  it("refuses bytes that aren't a pack", async () => {
    await store.open(gitdir, { create: true });
    await expect(store.unpack(gitdir, new Uint8Array(40), { head: "a".repeat(40), as: "x/y" })).rejects.toMatchObject({ code: "damaged" });
    await expect(store.unpack(gitdir, new Uint8Array(40), { head: "a".repeat(40), as: "nouser" })).rejects.toMatchObject({ code: "bad-name" });
  });

  it("puts a big commit's loose objects into one pack", async () => {
    await store.open(gitdir, { create: true });
    const files: Record<string, string> = {};
    for (let i = 0; i < PACK_AFTER; i++) files[`photos/${(i % 256).toString(16).padStart(2, "0")}/p${i}.json`] = `photo ${i}\n`;
    await commitTexts(files, "Start");
    const loose = await store.looseObjects(gitdir);
    expect(loose.length).toBeGreaterThan(PACK_AFTER);
    expect(await store.packLoose(gitdir, loose)).toBe(true);
    expect(await store.looseObjects(gitdir)).toEqual([]);
    expect(await store.read(gitdir, "HEAD", ["photos/07/p7.json"])).toEqual({ "photos/07/p7.json": "photo 7\n" });
    await commitTexts({ "photos/07/p7.json": "changed\n" });
    expect(await store.read(gitdir, "HEAD", ["photos/07/p7.json"])).toEqual({ "photos/07/p7.json": "changed\n" });
    if (systemGit) execFileSync("git", ["--git-dir", gitdir, "fsck", "--strict"], { stdio: "pipe" });
  }, 60_000);
});

describe("opening and closing", () => {
  it("writes nothing in a history opened read-only", async () => {
    await store.open(gitdir, { create: true });
    await commitTexts({ "photos/ab/p1.json": "one\n" });
    await store.close(gitdir);
    await fsp.appendFile(path.join(gitdir, "config"), '[remote "x"]\n\turl = https://e.example/r\n');
    const before = await fsp.readFile(path.join(gitdir, "config"), "utf8");
    expect(await store.open(gitdir, { readOnly: true })).toMatchObject({ initialized: true, recovered: 0 });
    await expect(fsp.stat(path.join(gitdir, "safelight", "open"))).rejects.toThrow();
    expect(await fsp.readFile(path.join(gitdir, "config"), "utf8")).toBe(before);
    expect(await store.open(path.join(root, "none", "git"), { create: true, readOnly: true })).toMatchObject({ initialized: false });
  });

  it("closes at once, for the app's quit", async () => {
    await store.open(gitdir, { create: true });
    expect((await fsp.stat(path.join(gitdir, "safelight", "open"))).isFile()).toBe(true);
    store.closeNow(gitdir);
    await expect(fsp.stat(path.join(gitdir, "safelight", "open"))).rejects.toThrow();
  });

  describe("when another app has opened the history since", () => {
    const marker = () => path.join(gitdir, "safelight", "open");
    const other = createGitStore({ fs, now: () => 1_733_270_400_000 });

    afterEach(() => other.closeNow(gitdir));

    it("leaves that app's marker on close and closeNow", async () => {
      await store.open(gitdir, { create: true });
      await other.open(gitdir);
      await store.close(gitdir);
      expect((await fsp.stat(marker())).isFile()).toBe(true);
      store.closeNow(gitdir);
      expect((await fsp.stat(marker())).isFile()).toBe(true);
    });

    it("still removes its own marker once the other app has closed", async () => {
      await other.open(gitdir, { create: true });
      await store.open(gitdir);
      await other.close(gitdir);
      expect((await fsp.stat(marker())).isFile()).toBe(true);
      await store.close(gitdir);
      await expect(fsp.stat(marker())).rejects.toThrow();
    });
  });
});

describe("packs for a peer that diverged", () => {
  it("leave out what the peer has and ignore the commits it names that this history lacks", async () => {
    await store.open(gitdir, { create: true });
    const first = await commitTexts({ "photos/ab/p1.json": "one\n" });
    await commitTexts({ "photos/cd/p2.json": "two\n" });
    const pack = await store.pack(gitdir, { ref: "main", have: ["b".repeat(40), first!] });
    const whole = await store.pack(gitdir, { ref: "main" });
    expect(pack.bytes.byteLength).toBeLessThan(whole.bytes.byteLength);
    expect((await store.pack(gitdir, { ref: "main", have: ["c".repeat(40)] })).bytes.byteLength).toBe(whole.bytes.byteLength);
  });

  it("refuses a carried branch whose name differs only by case from one already there", async () => {
    await store.open(gitdir, { create: true });
    await commitTexts({ "photos/ab/p1.json": "one\n" });
    const pack = await store.pack(gitdir, { ref: "main" });
    const other = path.join(root, "other-git");
    await store.open(other, { create: true });
    await store.unpack(other, pack.bytes, { head: pack.head, as: "Ana/main" });
    await expect(store.unpack(other, pack.bytes, { head: pack.head, as: "ana/main" })).rejects.toMatchObject({ code: "name-taken" });
    await store.close(other);
  });
});

describe("what a fetch brought", () => {
  it("keeps branches that hold a Safelight history and takes out any that don't", async () => {
    await store.open(gitdir, { create: true });
    const good = await commitTexts({ "photos/ab/p1.json": "one\n" });
    // A branch whose tree holds a file no Safelight history has, as a remote could send.
    const git = await import("isomorphic-git");
    const blob = await git.writeBlob({ fs, gitdir, blob: Buffer.from("x") });
    const tree = await git.writeTree({ fs, gitdir, tree: [{ mode: "100644", path: "run.sh", oid: blob, type: "blob" }] });
    const who = { name: "e", email: "", timestamp: 1, timezoneOffset: 0 };
    const bad = await git.writeCommit({ fs, gitdir, commit: { message: "x\n", tree, parent: [], author: who, committer: who } });
    await git.writeRef({ fs, gitdir, ref: "refs/remotes/origin/main", value: good! });
    await git.writeRef({ fs, gitdir, ref: "refs/remotes/origin/evil", value: bad });
    await expect(store.checkRemote(gitdir, "origin")).rejects.toMatchObject({ code: "damaged" });
    expect(await store.resolve(gitdir, "refs/remotes/origin/main")).toBe(good);
    await expect(store.resolve(gitdir, "refs/remotes/origin/evil")).rejects.toMatchObject({ code: "not-found" });
    expect(await store.checkRemote(gitdir, "origin")).toEqual(["main"]);
  });
});
