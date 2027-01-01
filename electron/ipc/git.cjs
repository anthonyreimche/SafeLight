// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A project's history (git-store.cjs) and its remotes (git-remotes.cjs). Every
// channel is privileged: core holds the bridge (src/git/git-bridge.ts) and names
// the asking extension itself. A window reaches only the histories it opened
// (git:open), each in a working dir that holds a catalogue. Answers come back
// as { ok } or { error: { code, message, detail } }, since an Error thrown
// across IPC keeps only its message.

"use strict";

const path = require("node:path");
const fs = require("node:fs");
const { createGitFs } = require("../git-fs.cjs");
const { createGitStore, GitStoreError, PACK_AFTER } = require("../git-store.cjs");
const { createGitRemotes } = require("../git-remotes.cjs");
const { askCredentialsInWindow } = require("../git-credentials-window.cjs");
const { listDevManifests, readDevFolder } = require("../extension-origins.cjs");
const { say } = require("../language.cjs");

/**
 * @param {{
 *   BrowserWindow: typeof Electron.BrowserWindow,
 *   dialog: Pick<Electron.Dialog, "showMessageBox">,
 *   net: Pick<Electron.Net, "fetch">,
 *   safeStorage: Electron.SafeStorage,
 *   userData: () => string,
 *   fileWriter: { write: (p: string, bytes: Uint8Array) => Promise<void> },
 *   listPlugins: () => Promise<{ id: string, name?: string }[]>,
 *   devFolderFile: () => string,
 *   onUninstalled?: (forget: (id: string) => Promise<void>) => void,
 *   onShutdown?: (stop: () => void | Promise<void>) => void,
 * }} deps
 */
function gitChannels({ BrowserWindow, dialog, net, safeStorage, userData, fileWriter, listPlugins, devFolderFile, onUninstalled, onShutdown }) {
  let store = null;
  let remotes = null;
  const fsClient = createGitFs();
  const open = () => (store ??= createGitStore({ fs: fsClient }));
  /** webContents id → git dirs that window opened. */
  const opened = new Map();
  /** request id → AbortController, for git:cancel. */
  const requests = new Map();

  const windowOf = (e) => (e && e.sender ? BrowserWindow.fromWebContents(e.sender) : null);

  const extensionName = async (id) => {
    const manifest =
      (await listPlugins()).find((m) => m.id === id) ??
      (await listDevManifests(await readDevFolder(devFolderFile()))).find((m) => m.id === id);
    return manifest?.name || id;
  };

  const askConsent = async (e, { extension, host, url, project }) => {
    const win = windowOf(e);
    const options = {
      type: "question",
      buttons: [say("consent.allow"), say("consent.refuse")],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
      title: say("consent.history.title"),
      message: say("consent.history", { extension, project, host }),
      detail: say("consent.history.detail", { url }),
    };
    const { response } = win ? await dialog.showMessageBox(win, options) : await dialog.showMessageBox(options);
    return response === 0;
  };

  const askCredentials = (e, ask) => askCredentialsInWindow({ BrowserWindow, parent: windowOf(e), ...ask });

  const remotesOf = () =>
    (remotes ??= createGitRemotes({
      fs: fsClient,
      fetchImpl: (url, init) => net.fetch(url, init),
      userData,
      fileWriter,
      safeStorage,
      askConsent,
      askCredentials,
      extensionName,
    }));
  if (onUninstalled) onUninstalled((id) => remotesOf().forgetExtension(id));
  /** Every history open in some window, written to (not read-only): closed
   *  cleanly when the last window holding it goes, or at quit. */
  const writable = new Set();
  const closeIfUnused = (gitdir) => {
    if ([...opened.values()].some((dirs) => dirs.has(gitdir))) return;
    if (writable.delete(gitdir)) open().closeNow(gitdir);
  };
  /** webContents ids already followed to their end. */
  const followed = new Set();
  const follow = (sender) => {
    if (followed.has(sender.id)) return;
    followed.add(sender.id);
    const id = sender.id;
    sender.once("destroyed", () => {
      followed.delete(id);
      const dirs = opened.get(id) ?? new Set();
      opened.delete(id);
      for (const gitdir of dirs) closeIfUnused(gitdir);
    });
  };
  // At quit every window is gone already and nothing can be awaited: each
  // history still marked open is closed synchronously.
  if (onShutdown)
    onShutdown(() => {
      for (const gitdir of writable) open().closeNow(gitdir);
      writable.clear();
    });

  const notify = (gitdir) => {
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) win.webContents.send("git:changed", { gitdir });
    }
  };

  /** The git dir of working dir `dir`, which this window opened. */
  const gitdirOf = (e, dir) => {
    const gitdir = path.resolve(String(dir), "git");
    if (!opened.get(e.sender.id)?.has(gitdir)) throw new GitStoreError("not-open", "That history isn't open in this window.");
    return gitdir;
  };

  const answer = (run) => async (e, ...args) => {
    try {
      return { ok: await run(e, ...args) };
    } catch (err) {
      if (err instanceof GitStoreError) return { error: { code: err.code, message: err.message, detail: err.detail } };
      return { error: { code: "damaged", message: String(err?.message ?? err), detail: null } };
    }
  };

  const channel = (name, run) => ({ channel: `git:${name}`, privileged: true, handler: answer(run) });

  const progress = (e, requestId) => (p) => {
    if (!e.sender.isDestroyed()) e.sender.send("git:progress", { requestId, phase: String(p.phase ?? ""), loaded: p.loaded ?? 0, total: p.total ?? null });
  };

  const request = (requestId) => {
    const controller = new AbortController();
    requests.set(String(requestId), controller);
    return { signal: controller.signal, done: () => requests.delete(String(requestId)) };
  };

  return [
    channel("open", async (e, dir, options) => {
      const resolved = path.resolve(String(dir));
      if (!fs.existsSync(path.join(resolved, "catalog.json"))) throw new GitStoreError("no-project", "That folder holds no catalogue.");
      const gitdir = path.join(resolved, "git");
      const readOnly = options?.readOnly === true;
      const info = await open().open(gitdir, { create: options?.create === true, catalog: options?.catalog ?? null, readOnly });
      if (info.initialized || options?.create) {
        const dirs = opened.get(e.sender.id) ?? new Set();
        dirs.add(gitdir);
        opened.set(e.sender.id, dirs);
        if (!readOnly) writable.add(gitdir);
        follow(e.sender);
      }
      return info;
    }),
    channel("close", async (e, dir) => {
      const gitdir = gitdirOf(e, dir);
      opened.get(e.sender.id)?.delete(gitdir);
      closeIfUnused(gitdir);
    }),
    channel("info", (e, dir) => open().info(gitdirOf(e, dir))),
    channel("tree", (e, dir, ref) => open().tree(gitdirOf(e, dir), String(ref))),
    channel("putTexts", (e, dir, files) => open().putTexts(gitdirOf(e, dir), Array.isArray(files) ? files : [])),
    channel("putFiles", (e, dir, files, options) =>
      open().putFiles(gitdirOf(e, dir), path.resolve(String(dir)), Array.isArray(files) ? files : [], {
        limit: Number.isFinite(options?.limit) ? Number(options.limit) : Infinity,
      }),
    ),
    channel("commit", async (e, dir, args) => {
      const gitdir = gitdirOf(e, dir);
      const oid = await open().commit(gitdir, args ?? {});
      if (oid) {
        notify(gitdir);
        void open()
          .looseObjects(gitdir)
          .then((loose) => (loose.length >= PACK_AFTER ? open().packLoose(gitdir, loose) : false))
          .catch((err) => console.warn("[git] packing loose objects failed:", err?.message ?? err));
      }
      return oid;
    }),
    channel("read", (e, dir, ref, paths) => open().read(gitdirOf(e, dir), String(ref), Array.isArray(paths) ? paths.map(String) : [])),
    channel("readBytes", (e, dir, ref, p) => open().readBytes(gitdirOf(e, dir), String(ref), String(p))),
    channel("log", (e, dir, options) => open().log(gitdirOf(e, dir), options ?? {})),
    channel("mergeBase", (e, dir, a, b) => open().mergeBase(gitdirOf(e, dir), String(a), String(b))),
    channel("resolve", (e, dir, ref) => open().resolve(gitdirOf(e, dir), String(ref))),
    channel("isAncestor", (e, dir, a, b) => open().isAncestor(gitdirOf(e, dir), String(a), String(b))),
    channel("branches", (e, dir) => open().branches(gitdirOf(e, dir))),
    channel("branchNameProblem", (e, dir, name) => open().branchNameProblem(gitdirOf(e, dir), String(name))),
    channel("createBranch", async (e, dir, name, from) => {
      const gitdir = gitdirOf(e, dir);
      await open().createBranch(gitdir, String(name), from == null ? "HEAD" : String(from));
      notify(gitdir);
    }),
    channel("switchBranch", async (e, dir, name) => {
      const gitdir = gitdirOf(e, dir);
      const info = await open().switchBranch(gitdir, String(name));
      notify(gitdir);
      return info;
    }),
    channel("moveBranch", async (e, dir, name, oid, expect) => {
      const gitdir = gitdirOf(e, dir);
      await open().moveBranch(gitdir, String(name), String(oid), expect == null ? null : String(expect));
      notify(gitdir);
    }),
    channel("renameBranch", async (e, dir, from, to) => {
      const gitdir = gitdirOf(e, dir);
      await open().renameBranch(gitdir, String(from), String(to));
      notify(gitdir);
    }),
    channel("deleteBranch", async (e, dir, name) => {
      const gitdir = gitdirOf(e, dir);
      await open().deleteBranch(gitdir, String(name));
      notify(gitdir);
    }),
    channel("tags", (e, dir) => open().tags(gitdirOf(e, dir))),
    channel("createTag", async (e, dir, name, options) => {
      const gitdir = gitdirOf(e, dir);
      await open().createTag(gitdir, String(name), options ?? {});
      notify(gitdir);
    }),
    channel("deleteTag", async (e, dir, name) => {
      const gitdir = gitdirOf(e, dir);
      await open().deleteTag(gitdir, String(name));
      notify(gitdir);
    }),
    channel("remotes", (e, dir) => remotesOf().list(gitdirOf(e, dir))),
    channel("addRemote", async (e, dir, id, name, url) => {
      const gitdir = gitdirOf(e, dir);
      await remotesOf().add(e, String(id), gitdir, String(name), String(url));
      notify(gitdir);
    }),
    channel("removeRemote", async (e, dir, name) => {
      const gitdir = gitdirOf(e, dir);
      await remotesOf().remove(gitdir, String(name));
      notify(gitdir);
    }),
    channel("fetch", async (e, dir, id, name, requestId) => {
      const gitdir = gitdirOf(e, dir);
      const { signal, done } = request(requestId);
      try {
        const result = await open().inTurn(gitdir, () =>
          remotesOf().fetch(e, String(id), gitdir, String(name), { signal, onProgress: progress(e, requestId) }),
        );
        await open().checkRemote(gitdir, String(name));
        notify(gitdir);
        return result;
      } finally {
        done();
      }
    }),
    channel("push", async (e, dir, id, name, options, requestId) => {
      const gitdir = gitdirOf(e, dir);
      const { signal, done } = request(requestId);
      try {
        await open().inTurn(gitdir, () =>
          remotesOf().push(e, String(id), gitdir, String(name), {
            branch: options?.branch == null ? undefined : String(options.branch),
            signal,
            onProgress: progress(e, requestId),
          }),
        );
      } finally {
        done();
      }
    }),
    channel("countData", (e, dir, names) => open().countData(gitdirOf(e, dir), Array.isArray(names) ? names.map(String) : [])),
    channel("dropData", async (e, dir, names) => {
      const gitdir = gitdirOf(e, dir);
      const versions = await open().dropData(gitdir, Array.isArray(names) ? names.map(String) : []);
      notify(gitdir);
      return versions;
    }),
    channel("cancel", (_e, requestId) => {
      requests.get(String(requestId))?.abort();
    }),
    channel("pack", (e, dir, options) => open().pack(gitdirOf(e, dir), { ref: String(options?.ref ?? "HEAD"), have: Array.isArray(options?.have) ? options.have.map(String) : [] })),
    channel("unpack", async (e, dir, bytes, options) => {
      const gitdir = gitdirOf(e, dir);
      const result = await open().unpack(gitdir, bytes, { head: String(options?.head ?? ""), as: String(options?.as ?? "") });
      notify(gitdir);
      return result;
    }),
  ];
}

module.exports = { gitChannels };
