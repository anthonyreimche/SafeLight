// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A project history's remotes: https only, through isomorphic-git, over
// Electron's own network stack (the system proxy and certificate store), so
// nothing here runs a program or reads a config the folder brought with it.
//
// A remote is somewhere the catalogue leaves the computer for, past the page's
// network policy. So each extension asks the person once for each remote of
// each project, in a native dialogue naming the extension and the host, before
// any request; a remote already in the folder's config counts for nothing. The
// person's user name and password or token are asked here too, never by the
// page, and kept in the OS keychain when they tick Remember, per extension,
// project and address. A redirect to another host is refused.

"use strict";

const path = require("node:path");
const crypto = require("node:crypto");
const { createExtensionSecrets } = require("./extension-secrets.cjs");
const { GitStoreError } = require("./git-store.cjs");
const { refNameProblem } = require("./git-paths.cjs");

const MAX_REDIRECTS = 5;
/** The largest answer a remote may send for one request. */
const MAX_RESPONSE_BYTES = 512 * 1024 * 1024;

/** A path as a key: without case where the file system ignores it. */
const pathKey = (p, platform = process.platform) => {
  const abs = path.resolve(p);
  return platform === "win32" || platform === "darwin" ? abs.toLowerCase() : abs;
};

/** The https address `url` names, or null: no other scheme, no user name or
 *  password in it (a "user@" can make one host read as another), no query. */
function remoteAddress(url) {
  let u;
  try {
    u = new URL(String(url));
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password || !u.hostname || u.search || u.hash) return null;
  return { url: `${u.origin}${u.pathname.replace(/\/+$/, "")}`, host: u.host };
}

async function* once(bytes) {
  if (bytes && bytes.byteLength) yield bytes;
}

async function collect(body) {
  if (!body) return undefined;
  const parts = [];
  for await (const part of body) parts.push(Buffer.from(part));
  return Buffer.concat(parts);
}

/** isomorphic-git's http client on `fetchImpl` (Electron's net.fetch): one
 *  host only, redirects followed by hand within it. */
function makeHttp(fetchImpl) {
  return {
    async request({ url, method = "GET", headers = {}, body, signal }) {
      const first = new URL(url);
      const sent = await collect(body);
      let at = url;
      for (let hop = 0; ; hop++) {
        const res = await fetchImpl(at, { method, headers, body: sent, redirect: "manual", signal });
        if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
          const next = new URL(res.headers.get("location"), at);
          if (next.host !== first.host || next.protocol !== "https:")
            throw new GitStoreError("remote-refused", `The remote sent the request on to ${next.host}, which wasn't allowed.`, next.host);
          if (hop >= MAX_REDIRECTS) throw new GitStoreError("network", "The remote redirected too many times.");
          at = next.href;
          continue;
        }
        const out = {};
        res.headers.forEach((value, key) => {
          out[key] = value;
        });
        if (Number(res.headers.get("content-length")) > MAX_RESPONSE_BYTES)
          throw new GitStoreError("too-large", "The remote's answer is too large.");
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (bytes.byteLength > MAX_RESPONSE_BYTES) throw new GitStoreError("too-large", "The remote's answer is too large.");
        return {
          url: at,
          method,
          statusCode: res.status,
          statusMessage: res.statusText,
          headers: out,
          body: once(bytes),
        };
      }
    },
  };
}

/**
 * @param {{
 *   git?: typeof import("isomorphic-git"),
 *   fs: object,
 *   fetchImpl: typeof fetch,
 *   userData: () => string,
 *   fileWriter: { write: (p: string, bytes: Uint8Array) => Promise<void> },
 *   safeStorage: Pick<Electron.SafeStorage, "isEncryptionAvailable" | "encryptString" | "decryptString">,
 *   readFile?: (p: string) => Promise<string>,
 *   askConsent: (event: unknown, ask: { extension: string, host: string, url: string, project: string }) => Promise<boolean>,
 *   askCredentials: (event: unknown, ask: { extension: string, host: string, failed: boolean, canRemember: boolean }) => Promise<{ username: string, password: string, remember: boolean } | null>,
 *   extensionName: (id: string) => Promise<string>,
 * }} deps
 */
function createGitRemotes({
  git = require("isomorphic-git"),
  fs,
  fetchImpl,
  userData,
  fileWriter,
  safeStorage,
  readFile = (p) => require("node:fs").promises.readFile(p, "utf8"),
  askConsent,
  askCredentials,
  extensionName,
}) {
  const http = makeHttp(fetchImpl);
  const secrets = createExtensionSecrets({ userData: () => path.join(userData(), "git"), fileWriter, safeStorage });
  const consentFile = () => path.join(userData(), "git", "remote-consent.json");
  const remotesFile = () => path.join(userData(), "git", "remotes.json");
  let consent = null;
  /** project key → its remotes, name → https address. Kept by Safelight, never
   *  in the folder's own config, which travels with a copied folder. */
  let remotes = null;
  /** Credentials kept for this session only, when the keychain is missing or Remember is off. */
  const session = new Map();

  const projectKey = (gitdir) => pathKey(gitdir);
  const consentKey = (id, gitdir, url) => `${id}\n${projectKey(gitdir)}\n${url}`;
  const secretKey = (gitdir, url) => crypto.createHash("sha256").update(`${projectKey(gitdir)}\n${url}`).digest("hex").slice(0, 40);

  async function consents() {
    if (consent) return consent;
    try {
      const parsed = JSON.parse(await readFile(consentFile()));
      consent = new Set(Array.isArray(parsed?.allowed) ? parsed.allowed.filter((k) => typeof k === "string") : []);
    } catch {
      consent = new Set();
    }
    return consent;
  }

  async function saveConsents() {
    await fileWriter.write(consentFile(), new TextEncoder().encode(JSON.stringify({ version: 1, allowed: [...(await consents())] })));
  }

  async function remoteTable() {
    if (remotes) return remotes;
    remotes = new Map();
    try {
      const parsed = JSON.parse(await readFile(remotesFile()));
      for (const [key, list] of Object.entries(parsed?.projects ?? {}))
        if (list && typeof list === "object")
          remotes.set(key, new Map(Object.entries(list).filter(([n, u]) => typeof u === "string" && remoteAddress(u))));
    } catch {
      /* none yet */
    }
    return remotes;
  }

  async function saveRemotes() {
    const projects = Object.fromEntries([...(await remoteTable())].map(([key, list]) => [key, Object.fromEntries(list)]));
    await fileWriter.write(remotesFile(), new TextEncoder().encode(JSON.stringify({ version: 1, projects })));
  }

  async function remotesOf(gitdir) {
    const table = await remoteTable();
    const key = projectKey(gitdir);
    if (!table.has(key)) table.set(key, new Map());
    return table.get(key);
  }

  async function allow(event, id, gitdir, address) {
    const key = consentKey(id, gitdir, address.url);
    if ((await consents()).has(key)) return;
    const project = path.basename(path.dirname(path.dirname(path.resolve(gitdir)))) || path.resolve(gitdir);
    const ok = await askConsent(event, { extension: await extensionName(id), host: address.host, url: address.url, project });
    if (!ok) throw new GitStoreError("remote-refused", `Sending this history to ${address.host} wasn't allowed.`, address.host);
    (await consents()).add(key);
    await saveConsents();
  }

  async function remoteUrl(gitdir, name) {
    const url = (await remotesOf(gitdir)).get(name);
    if (!url) throw new GitStoreError("not-found", `There is no remote ${name}.`, name);
    const address = remoteAddress(url);
    if (!address) throw new GitStoreError("remote-unsupported", `${url} isn't an https address; only those can be used.`, url);
    return address;
  }


  /** onAuth/onAuthFailure for one request: what this extension kept for this
   *  remote, else the person, asked natively. */
  function auth(event, id, gitdir, address) {
    const key = secretKey(gitdir, address.url);
    const sessionKey = `${id}\n${key}`;
    let asked = false;
    const ask = async (failed) => {
      if (asked && !failed) return { cancel: true };
      asked = true;
      const answer = await askCredentials(event, { extension: await extensionName(id), host: address.host, failed, canRemember: secrets.available() });
      if (!answer) return { cancel: true };
      const creds = { username: String(answer.username), password: String(answer.password) };
      session.set(sessionKey, creds);
      if (answer.remember && secrets.available()) await secrets.set(id, key, JSON.stringify(creds)).catch(() => {});
      return creds;
    };
    return {
      onAuth: async () => {
        const held = session.get(sessionKey);
        if (held) return held;
        const kept = await secrets.get(id, key);
        if (kept) {
          try {
            return JSON.parse(kept);
          } catch {
            /* asked below */
          }
        }
        return ask(false);
      },
      onAuthFailure: async () => {
        session.delete(sessionKey);
        await secrets.delete(id, key).catch(() => {});
        return ask(true);
      },
    };
  }

  function failure(e, address) {
    if (e instanceof GitStoreError) return e;
    const code = e?.code ?? e?.name;
    if (code === "UserCanceledError") return new GitStoreError("auth-required", `${address.host} needs a user name and password or token.`, address.url);
    if (code === "HttpError" && /401|403/.test(String(e.message))) return new GitStoreError("auth-required", `${address.host} refused the user name and password.`, address.url);
    if (code === "PushRejectedError") return new GitStoreError("remote-rejected", "The remote has commits this history lacks: fetch and merge first.", address.url);
    if (code === "AbortError" || e?.name === "AbortError") return new GitStoreError("cancelled", "Stopped.");
    return new GitStoreError("network", `${address.host}: ${e?.message ?? e}`, address.url);
  }

  return {
    remoteAddress,
    async list(gitdir) {
      return [...(await remotesOf(gitdir))].map(([name, url]) => ({ name, url, usable: remoteAddress(url) !== null }));
    },
    async add(event, id, gitdir, name, url) {
      const problem = refNameProblem(name);
      if (problem || name.includes("/")) throw new GitStoreError("bad-name", problem ?? "A remote's name has no '/'.", name);
      const address = remoteAddress(url);
      if (!address) throw new GitStoreError("remote-unsupported", "Only https addresses can be used, without a user name in them.", String(url));
      const list = await remotesOf(gitdir);
      if ([...list.keys()].some((n) => n.toLowerCase() === name.toLowerCase()))
        throw new GitStoreError("name-taken", `There is a remote called ${name} already.`, name);
      await allow(event, id, gitdir, address);
      list.set(name, address.url);
      await saveRemotes();
    },
    async remove(gitdir, name) {
      if ((await remotesOf(gitdir)).delete(name)) await saveRemotes();
    },
    async fetch(event, id, gitdir, name, { signal, onProgress } = {}) {
      const address = await remoteUrl(gitdir, name);
      await allow(event, id, gitdir, address);
      try {
        // The address and where its branches go are given here, every time, and
        // the folder's config holds no remote (git-store.cjs sanitizeConfig): its
        // proxy, refspecs and upstreams decide nothing.
        const result = await git.fetch({
          fs, http, gitdir, url: address.url, remote: name, corsProxy: "", tags: false, singleBranch: false,
          signal, onProgress, ...auth(event, id, gitdir, address),
        });
        return { fetchHead: result.fetchHead ?? null };
      } catch (e) {
        throw failure(e, address);
      }
    },
    async push(event, id, gitdir, name, { branch, signal, onProgress } = {}) {
      const address = await remoteUrl(gitdir, name);
      await allow(event, id, gitdir, address);
      try {
        if (!branch) throw new GitStoreError("not-found", "Name the branch to push.");
        const result = await git.push({
          fs, http, gitdir, url: address.url, remote: name, corsProxy: "", ref: `refs/heads/${branch}`,
          remoteRef: `refs/heads/${branch}`, force: false, signal, onProgress, ...auth(event, id, gitdir, address),
        });
        if (result && result.ok === false) throw new GitStoreError("remote-rejected", result.error ?? "The remote refused the push.", address.url);
      } catch (e) {
        throw failure(e, address);
      }
    },
    /** Forget what extension `id` was allowed and kept: it was uninstalled. */
    async forgetExtension(id) {
      const all = await consents();
      let changed = false;
      for (const key of [...all]) if (key.startsWith(`${id}\n`)) changed = all.delete(key) || changed;
      if (changed) await saveConsents();
      for (const key of [...session.keys()]) if (key.startsWith(`${id}\n`)) session.delete(key);
      await secrets.forget(id);
    },
  };
}

module.exports = { createGitRemotes, remoteAddress, makeHttp, pathKey };
