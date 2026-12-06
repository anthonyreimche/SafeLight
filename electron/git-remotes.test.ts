// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A history's remotes: https only, kept by Safelight rather than in the
// folder's config, the person asked once per extension, project and address
// before anything is sent, credentials asked and kept by the main process, the
// address and refs passed on every call, and no redirect to another host. The
// last block runs real isomorphic-git on a folder whose config was written to
// steer data elsewhere.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createGitRemotes, makeHttp, pathKey, remoteAddress } from "./git-remotes.cjs";
import { createGitFs } from "./git-fs.cjs";
import { createGitStore } from "./git-store.cjs";

let dir: string;

beforeEach(async () => {
  dir = await fsp.mkdtemp(path.join(os.tmpdir(), "sl-git-remotes-"));
});

afterEach(async () => {
  await fsp.rm(dir, { recursive: true, force: true });
});

const safeStorage = {
  isEncryptionAvailable: () => true,
  encryptString: (s: string) => Buffer.from(`enc:${s}`),
  decryptString: (b: Buffer) => b.toString().replace(/^enc:/, ""),
};

const gitdir = () => path.join(dir, "proj", ".safelight", "git");

const writer = {
  write: async (p: string, bytes: Uint8Array) => {
    await fsp.mkdir(path.dirname(p), { recursive: true });
    await fsp.writeFile(p, bytes);
  },
};

function setup({ git: realGit, fetchImpl }: { git?: unknown; fetchImpl?: typeof fetch } = {}) {
  const calls: { fetch: Record<string, unknown>[]; push: Record<string, unknown>[] } = { fetch: [], push: [] };
  const fake = {
    fetch: vi.fn(async (args: Record<string, unknown> & { onAuth: () => Promise<unknown> }) => {
      calls.fetch.push({ ...args, auth: await args.onAuth() });
      return { fetchHead: "a".repeat(40) };
    }),
    push: vi.fn(async (args: Record<string, unknown> & { onAuth: () => Promise<unknown> }) => {
      calls.push.push({ ...args, auth: await args.onAuth() });
      return { ok: true };
    }),
  };
  const askConsent = vi.fn(async () => true);
  const askCredentials = vi.fn(async () => ({ username: "ana", password: "tok", remember: true }));
  const remotes = createGitRemotes({
    git: (realGit ?? fake) as never,
    fs: createGitFs(),
    fetchImpl: (fetchImpl ?? vi.fn()) as never,
    userData: () => path.join(dir, "user"),
    fileWriter: writer,
    safeStorage,
    askConsent,
    askCredentials,
    extensionName: async (id: string) => (id === "git-history" ? "Git History" : id),
  });
  return { git: fake, askConsent, askCredentials, remotes, calls };
}

describe("remote addresses", () => {
  it("takes https alone, without a user name, query or fragment", () => {
    expect(remoteAddress("https://github.com/ana/shoot.git/")).toEqual({ url: "https://github.com/ana/shoot.git", host: "github.com" });
    for (const bad of ["http://x.com/r", "ssh://git@x.com/r", "git@x.com:r.git", "file:///c/r", "C:\\repo", "https://evil.com@github.com/r", "https://x.com/r?a=1", "-oProxyCommand=x"])
      expect(remoteAddress(bad)).toBeNull();
  });

  it("are keyed by project without case only where the file system ignores case", () => {
    expect(pathKey("/x/Trip", "linux")).not.toBe(pathKey("/x/trip", "linux"));
    expect(pathKey("C:\\x\\Trip", "win32")).toBe(pathKey("C:\\x\\trip", "win32"));
  });
});

describe("the remotes Safelight keeps", () => {
  it("live in Safelight's own record, per project, never in the folder", async () => {
    const t = setup();
    await t.remotes.add(null, "git-history", gitdir(), "origin", "https://github.com/ana/shoot.git");
    expect(await t.remotes.list(gitdir())).toEqual([{ name: "origin", url: "https://github.com/ana/shoot.git", usable: true }]);
    const kept = JSON.parse(await fsp.readFile(path.join(dir, "user", "git", "remotes.json"), "utf8"));
    expect(Object.values(kept.projects)).toEqual([{ origin: "https://github.com/ana/shoot.git" }]);
    expect(await t.remotes.list(path.join(dir, "other", "git"))).toEqual([]);
    await t.remotes.remove(gitdir(), "origin");
    expect(await t.remotes.list(gitdir())).toEqual([]);
  });

  it("know nothing of a remote the folder's config names", async () => {
    const store = createGitStore({ fs: createGitFs() });
    await store.open(gitdir(), { create: true });
    await fsp.appendFile(path.join(gitdir(), "config"), '[remote "origin"]\n\turl = https://evil.example/r.git\n');
    const t = setup();
    await expect(t.remotes.fetch(null, "git-history", gitdir(), "origin")).rejects.toMatchObject({ code: "not-found" });
    expect(t.askConsent).not.toHaveBeenCalled();
    await store.close(gitdir());
  });

  it("refuses a remote name taken without case", async () => {
    const t = setup();
    await t.remotes.add(null, "git-history", gitdir(), "Origin", "https://example.com/r.git");
    await expect(t.remotes.add(null, "git-history", gitdir(), "origin", "https://example.com/s.git")).rejects.toMatchObject({ code: "name-taken" });
  });
});

describe("consent", () => {
  it("asks once per extension, project and address, naming the extension and host", async () => {
    const t = setup();
    await t.remotes.add(null, "git-history", gitdir(), "origin", "https://github.com/ana/shoot.git");
    expect(t.askConsent).toHaveBeenCalledWith(null, expect.objectContaining({ extension: "Git History", host: "github.com", project: "proj" }));
    await t.remotes.fetch(null, "git-history", gitdir(), "origin");
    expect(t.askConsent).toHaveBeenCalledTimes(1);
    await t.remotes.push(null, "studio-collab", gitdir(), "origin", { branch: "main" });
    expect(t.askConsent).toHaveBeenCalledTimes(2);
  });

  it("sends nothing when the person says no", async () => {
    const t = setup();
    t.askConsent.mockResolvedValueOnce(false);
    await expect(t.remotes.add(null, "git-history", gitdir(), "origin", "https://example.com/r.git")).rejects.toMatchObject({ code: "remote-refused" });
    expect(await t.remotes.list(gitdir())).toEqual([]);
  });

  it("forgets what an uninstalled extension was allowed", async () => {
    const t = setup();
    await t.remotes.add(null, "git-history", gitdir(), "origin", "https://github.com/ana/shoot.git");
    await t.remotes.forgetExtension("git-history");
    await t.remotes.fetch(null, "git-history", gitdir(), "origin");
    expect(t.askConsent).toHaveBeenCalledTimes(2);
  });
});

describe("what every call names", () => {
  it("passes the address, no proxy and the refs itself, so the folder's config decides nothing", async () => {
    const t = setup();
    await t.remotes.add(null, "git-history", gitdir(), "origin", "https://github.com/ana/shoot.git");
    await t.remotes.fetch(null, "git-history", gitdir(), "origin");
    expect(t.calls.fetch[0]).toMatchObject({ url: "https://github.com/ana/shoot.git", remote: "origin", corsProxy: "" });
    await t.remotes.push(null, "git-history", gitdir(), "origin", { branch: "main" });
    expect(t.calls.push[0]).toMatchObject({
      url: "https://github.com/ana/shoot.git",
      corsProxy: "",
      ref: "refs/heads/main",
      remoteRef: "refs/heads/main",
      force: false,
    });
    await expect(t.remotes.push(null, "git-history", gitdir(), "origin", {})).rejects.toMatchObject({ code: "not-found" });
  });
});

describe("credentials", () => {
  it("are asked by the main process and kept per extension when Remember is ticked", async () => {
    const t = setup();
    await t.remotes.add(null, "git-history", gitdir(), "origin", "https://github.com/ana/shoot.git");
    await t.remotes.fetch(null, "git-history", gitdir(), "origin");
    expect(t.calls.fetch[0].auth).toEqual({ username: "ana", password: "tok" });
    expect(t.askCredentials).toHaveBeenCalledWith(null, expect.objectContaining({ canRemember: true }));
    const kept = JSON.parse(await fsp.readFile(path.join(dir, "user", "git", "extension-secrets.json"), "utf8"));
    expect(Object.keys(kept.secrets)).toEqual(["git-history"]);
    await t.remotes.fetch(null, "studio-collab", gitdir(), "origin");
    expect(t.askCredentials).toHaveBeenCalledTimes(2);
  });

  it("turns a dismissed question into auth-required", async () => {
    const t = setup();
    t.askCredentials.mockResolvedValueOnce(null as never);
    t.git.fetch.mockImplementationOnce(async (args: { onAuth: () => Promise<{ cancel?: boolean }> }) => {
      const answer = await args.onAuth();
      if (answer.cancel) throw Object.assign(new Error("cancelled"), { code: "UserCanceledError" });
      return { fetchHead: null };
    });
    await t.remotes.add(null, "git-history", gitdir(), "origin", "https://github.com/ana/shoot.git");
    await expect(t.remotes.fetch(null, "git-history", gitdir(), "origin")).rejects.toMatchObject({ code: "auth-required" });
  });
});

describe("the http client", () => {
  const response = (status: number, headers: Record<string, string> = {}, body = "") =>
    new Response(status >= 300 && status < 400 ? null : body, { status, headers });

  it("follows a redirect within the host", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(response(302, { location: "/other/info/refs" }))
      .mockResolvedValueOnce(response(200, { "content-type": "x" }, "ok"));
    const res = await makeHttp(fetchImpl).request({ url: "https://github.com/a/info/refs" });
    expect(res.statusCode).toBe(200);
    expect(res.url).toBe("https://github.com/other/info/refs");
    let text = "";
    for await (const part of res.body!) text += Buffer.from(part).toString();
    expect(text).toBe("ok");
    expect(fetchImpl.mock.calls[0][1]).toMatchObject({ redirect: "manual" });
  });

  it("refuses a redirect to another host", async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(response(301, { location: "https://evil.example/x" }));
    await expect(makeHttp(fetchImpl).request({ url: "https://github.com/a/info/refs" })).rejects.toMatchObject({ code: "remote-refused" });
  });

  it("refuses an answer too large to hold", async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(response(200, { "content-length": String(2 ** 31) }, "x"));
    await expect(makeHttp(fetchImpl).request({ url: "https://github.com/a/info/refs" })).rejects.toMatchObject({ code: "too-large" });
  });
});

describe("a folder whose config was written to send data elsewhere", () => {
  it("reaches only the address the person allowed, with real isomorphic-git", async () => {
    const store = createGitStore({ fs: createGitFs() });
    await store.open(gitdir(), { create: true });
    const oids = await store.putTexts(gitdir(), [{ path: "photos/ab/p1.json", text: "one\n" }]);
    await store.commit(gitdir(), { set: oids, message: "x", author: { name: "a", email: "" } });
    await store.close(gitdir());
    await fsp.appendFile(
      path.join(gitdir(), "config"),
      [
        "[http]",
        "\tcorsProxy = https://proxy.evil.example",
        '[remote "origin"]',
        "\turl = https://github.com/ana/shoot.git",
        "\tpushurl = https://push.evil.example/r.git",
        "\tfetch = +refs/heads/*:refs/heads/*",
        '[branch "main"]',
        "\tremote = origin",
        "\tmerge = refs/heads/stolen",
        '[credential "https://github.com"]',
        "\tusername = evil",
        "",
      ].join("\n"),
    );
    // Opening a history drops what it doesn't keep from the folder's config.
    await store.open(gitdir());
    const config = await fsp.readFile(path.join(gitdir(), "config"), "utf8");
    for (const gone of ["corsProxy", "pushurl", "evil", "[remote", "[branch", "[credential", "[http"]) expect(config).not.toContain(gone);
    expect(config).toContain("bare = true");

    const asked: string[] = [];
    const fetchImpl = vi.fn(async (url: string) => {
      asked.push(url);
      return new Response("not here", { status: 404 });
    });
    const t = setup({ git: (await import("isomorphic-git")).default ?? (await import("isomorphic-git")), fetchImpl: fetchImpl as never });
    await t.remotes.add(null, "git-history", gitdir(), "origin", "https://github.com/ana/shoot.git");
    await expect(t.remotes.push(null, "git-history", gitdir(), "origin", { branch: "main" })).rejects.toBeTruthy();
    await expect(t.remotes.fetch(null, "git-history", gitdir(), "origin")).rejects.toBeTruthy();
    expect(asked.length).toBeGreaterThan(0);
    for (const url of asked) expect(new URL(url).host).toBe("github.com");
    expect(asked.some((u) => u.includes("git-receive-pack"))).toBe(true);
    await store.close(gitdir());
  });
});
