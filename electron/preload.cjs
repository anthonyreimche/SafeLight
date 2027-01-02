// Locked-down preload. `safelightNative` is the only bridge: platform info
// plus the extension install/list/uninstall IPC (the renderer-side extension
// API itself lives in the bundle as `window.safelight`).
const { contextBridge, ipcRenderer } = require("electron");

/** A recorded extension version, as plain strings for the main process. */
const lockedEntry = (e) => {
  const v = e && typeof e === "object" ? e : {};
  const str = (x) => (typeof x === "string" ? x : null);
  return { id: str(v.id), version: str(v.version), repo: str(v.repo), sha256: str(v.sha256) };
};

const LARGE_FILE_BYTES = 16 * 2 ** 20;

/** Lets go of a large read's bytes once the page has its copy, made as the read
 *  resolves. Nothing else here allocates, so a collection could be long in
 *  coming, and an export would run with the whole file held for nothing. */
const letGoOf = (bytes) => {
  if (!(bytes?.byteLength >= LARGE_FILE_BYTES)) return;
  setTimeout(() => {
    // A closed port drops what it is sent, memory and all (src/raw/free-buffer.ts).
    const { port1, port2 } = new MessageChannel();
    port2.close();
    port1.postMessage(null, [bytes.buffer]);
    port1.close();
  }, 0);
};

// Privileged surface — raw filesystem by absolute path, running an update
// installer (which fetches + executes a release asset), installing and removing
// extensions (which puts code on disk that later runs), capturing the
// window for Report an issue, switching how the next launch draws (software
// rendering), opening the folder the OS asked for, and recording the Developer
// Tools dev folder (which widens the next launch's network policy). Extension code shares
// the renderer realm, so anything left on window.safelightNative is reachable by
// a malicious extension. These are handed out exactly once, at renderer boot, to
// core code that captures them privately (src/native/privileged.ts); every later
// claim returns null, so an extension (which loads after boot) can never reach
// them. The gating lives here in the preload closure because contextBridge
// freezes the exposed object — the renderer can't re-add or delete properties.
let privilegedClaimed = false;
const privileged = {
  updates: {
    install: (repo, tag) =>
      ipcRenderer.invoke("updates:install", String(repo), String(tag)),
    // What this copy can offer for a release with these assets.
    support: (assetNames) =>
      ipcRenderer.invoke(
        "updates:support",
        Array.isArray(assetNames) ? assetNames.map(String) : [],
      ),
    // The version of the installed package that started this newer copy.
    outdatedPackage: () => ipcRenderer.invoke("updates:outdated-package"),
  },
  fs: {
    // The main process answers a missing file with { notFound } instead of
    // throwing (ipc/fs.cjs); this rejects with the message a throw would carry.
    read: async (p, range) => {
      const answer = await ipcRenderer.invoke(
        "fs:read",
        String(p),
        range ? { start: Number(range.start), end: Number(range.end) } : undefined,
      );
      if (answer && typeof answer.notFound === "string")
        throw new Error(`Error invoking remote method 'fs:read': Error: ${answer.notFound}`);
      letGoOf(answer?.data);
      return answer;
    },
    write: (p, data) => ipcRenderer.invoke("fs:write", String(p), data),
    list: (p, root, withSizes) =>
      ipcRenderer.invoke("fs:list", String(p), root ? String(root) : undefined, withSizes === true),
    mkdir: (p) => ipcRenderer.invoke("fs:mkdir", String(p)),
    externalCatalogDir: (p, base, create, variant) =>
      ipcRenderer.invoke(
        "fs:externalCatalogDir",
        String(p),
        base ? String(base) : null,
        create !== false,
        Number(variant) || 1,
      ),
    externalCatalogVariants: (p, base) =>
      ipcRenderer.invoke("fs:externalCatalogVariants", String(p), base ? String(base) : null),
    // The catalogues this computer keeps for project folders, which folder a path
    // is, and where that folder is mounted now.
    keptCatalogs: (base, movedBack) =>
      ipcRenderer.invoke("fs:keptCatalogs", base ? String(base) : null, movedBack === true),
    folderIdentity: (p) => ipcRenderer.invoke("fs:folderIdentity", String(p)),
    findFolder: (identity) => ipcRenderer.invoke("fs:findFolder", identity),
    sourceCatalogDir: (key, name) =>
      ipcRenderer.invoke("fs:sourceCatalogDir", String(key), String(name)),
    listExternalCatalogs: (base) =>
      ipcRenderer.invoke("fs:listExternalCatalogs", base ? String(base) : null),
    setSpilloverPointer: (rp, dir) =>
      ipcRenderer.invoke("fs:setSpilloverPointer", String(rp), String(dir)),
    getSpilloverPointer: (rp) =>
      ipcRenderer.invoke("fs:getSpilloverPointer", String(rp)),
    clearSpilloverPointer: (rp) =>
      ipcRenderer.invoke("fs:clearSpilloverPointer", String(rp)),
    remove: (p) => ipcRenderer.invoke("fs:remove", String(p)),
    trash: (p) => ipcRenderer.invoke("fs:trash", String(p)),
    move: (src, dest) => ipcRenderer.invoke("fs:move", String(src), String(dest)),
    exists: (p) => ipcRenderer.invoke("fs:exists", String(p)),
    pickDirectory: () => ipcRenderer.invoke("fs:pickDirectory"),
    pickKeptFolder: (id, replacing) =>
      ipcRenderer.invoke("fs:pickKeptFolder", String(id), replacing == null ? null : String(replacing)),
    keptFolder: (id, token, toRead) =>
      ipcRenderer.invoke("fs:keptFolder", String(id), String(token), toRead === true),
    forgetKeptFolder: (id, token) => ipcRenderer.invoke("fs:forgetKeptFolder", String(id), String(token)),
    pickFile: (filters) =>
      ipcRenderer.invoke("fs:pickFile", Array.isArray(filters) ? filters : []),
    saveFile: (name, data) => ipcRenderer.invoke("fs:saveFile", String(name), data),
    reveal: (p) => ipcRenderer.invoke("fs:reveal", String(p)),
    listCards: () => ipcRenderer.invoke("fs:listCards"),
    // The writer lock a project's catalogue is held under, so the app and the
    // command-line tool don't write one at once.
    lockProject: (workingDir, owner) =>
      ipcRenderer.invoke("fs:lockProject", String(workingDir), String(owner)),
    refreshProjectLock: (workingDir, token) =>
      ipcRenderer.invoke("fs:refreshProjectLock", String(workingDir), String(token)),
    releaseProjectLock: (workingDir, token) =>
      ipcRenderer.invoke("fs:releaseProjectLock", String(workingDir), String(token)),
  },
  // Putting extension code on disk and taking it off again.
  plugins: {
    // Which extensions are turned off, in a file the command-line tool reads too.
    readDisabled: () => ipcRenderer.invoke("plugins:readDisabled"),
    writeDisabled: (ids) =>
      ipcRenderer.invoke("plugins:writeDisabled", Array.isArray(ids) ? ids.map(String) : []),
    install: (spec, version) =>
      version == null
        ? ipcRenderer.invoke("plugins:install", String(spec))
        : ipcRenderer.invoke("plugins:install", String(spec), String(version)),
    uninstall: (id) => ipcRenderer.invoke("plugins:uninstall", String(id)),
    // Finish an install/update: "keep" drops the previous copy, "rollback"
    // restores it (and returns its manifest).
    settleUpdate: (id, outcome) =>
      ipcRenderer.invoke("plugins:settle-update", String(id), String(outcome)),
    // Versions a workspace keeps, under plugins-locked/ (never plugins/).
    locked: {
      install: (entry) => ipcRenderer.invoke("plugins:locked-install", lockedEntry(entry)),
      list: () => ipcRenderer.invoke("plugins:locked-list"),
      prune: (keep, keepZips) =>
        ipcRenderer.invoke(
          "plugins:locked-prune",
          Array.isArray(keep) ? keep.map(String) : [],
          Array.isArray(keepZips) ? keepZips.map(String) : [],
        ),
      accept: (folder) => ipcRenderer.invoke("plugins:locked-accept", String(folder)),
      discard: (folder) => ipcRenderer.invoke("plugins:locked-discard", String(folder)),
      setLive: (map, key) =>
        ipcRenderer.invoke(
          "plugins:locked-live",
          Object.fromEntries(Object.entries(map && typeof map === "object" ? map : {}).map(([k, v]) => [String(k), String(v)])),
          String(key ?? ""),
        ),
      zip: (entry) => ipcRenderer.invoke("plugins:locked-zip", lockedEntry(entry)),
      storeZip: (sha256, data) =>
        ipcRenderer.invoke("plugins:locked-store-zip", String(sha256), data instanceof Uint8Array ? data : new Uint8Array()),
    },
  },
  // Copies of the app's settings and of what each extension declares, written
  // to userData for the command-line tool.
  mirror: {
    writeSharedSettings: (doc) => ipcRenderer.invoke("mirror:writeSharedSettings", doc),
    writeDescriptors: (doc) => ipcRenderer.invoke("mirror:writeDescriptors", doc),
  },
  capture: {
    page: () => ipcRenderer.invoke("diagnostics:capturePage"),
  },
  // Software rendering for the next launch.
  gpu: {
    backend: () => ipcRenderer.invoke("gpu:backend"),
    setSoftware: (on) => ipcRenderer.invoke("gpu:setSoftware", !!on),
    setBackend: (choice) => ipcRenderer.invoke("gpu:setBackend", typeof choice === "string" ? choice : null),
    rendererFailed: (detail) => ipcRenderer.invoke("gpu:rendererFailed", String(detail)),
    graphicsCardFound: (found) => ipcRenderer.invoke("gpu:graphicsCardFound", found === true),
    keepChange: () => ipcRenderer.invoke("gpu:keepChange"),
    revertChange: () => ipcRenderer.invoke("gpu:revertChange"),
    restart: () => ipcRenderer.invoke("gpu:restart"),
  },
  // The window's material (acrylic, mica): a theme asks for it, the system
  // draws it. Privileged so an extension can't change how the window paints.
  window: {
    setMaterial: (material) =>
      ipcRenderer.invoke("window:setMaterial", typeof material === "string" ? material : null),
    setLanguage: (setting) => ipcRenderer.invoke("window:setLanguage", String(setting)),
    languageFiles: () => ipcRenderer.invoke("window:languageFiles"),
    keepLanguage: (code, text) => ipcRenderer.invoke("window:keepLanguage", String(code), String(text)),
    forgetLanguage: (code) => ipcRenderer.invoke("window:forgetLanguage", String(code)),
    // The app's pop-outs, opened by the main process: a page that opens a
    // window holds its object and could claim this bridge there first.
    openApp: (kind, module) =>
      ipcRenderer.invoke("window:openApp", String(kind), module == null ? null : String(module)),
    closeApp: (kind, module) =>
      ipcRenderer.invoke("window:closeApp", String(kind), module == null ? null : String(module)),
    focusMain: () => ipcRenderer.invoke("window:focusMain"),
    // Sent to the main window when a module's pop-out has closed.
    onAppClosed: (cb) => {
      const handler = (_e, kind, module) => cb(String(kind), String(module));
      ipcRenderer.on("window:appClosed", handler);
      return () => ipcRenderer.removeListener("window:appClosed", handler);
    },
  },
  // Records the dev folder so the next launch reads its manifests' declared
  // network origins like an installed extension's; resolves with the origins
  // this launch's policy does not allow yet.
  devtools: {
    syncDevFolder: (folder) =>
      ipcRenderer.invoke("devtools:sync-dev-folder", folder == null ? null : String(folder)),
  },
  // Server addresses the person allowed an extension to reach (net-access.cjs).
  // Privileged so core names the asking extension, not the page.
  net: {
    requestOrigin: (id, url) => ipcRenderer.invoke("net:requestOrigin", String(id), String(url)),
    hasOrigin: (id, url) => ipcRenderer.invoke("net:hasOrigin", String(id), String(url)),
    revokeOrigin: (id, url) => ipcRenderer.invoke("net:revokeOrigin", String(id), String(url)),
    fetch: (id, requestId, url, init) =>
      ipcRenderer.invoke("net:fetch", String(id), String(requestId), String(url), {
        method: init && typeof init.method === "string" ? init.method : undefined,
        headers: init && init.headers && typeof init.headers === "object" ? { ...init.headers } : undefined,
        body: init && (typeof init.body === "string" || init.body instanceof Uint8Array) ? init.body : undefined,
        timeoutMs: init && Number.isFinite(init.timeoutMs) ? Number(init.timeoutMs) : undefined,
      }),
    abort: (requestId) => ipcRenderer.invoke("net:abort", String(requestId)),
    // Files an extension downloads once and keeps (extension-files.cjs); a
    // download is aborted with `abort(downloadId)`.
    fileStatus: (id, sha256, bytes, url) =>
      ipcRenderer.invoke(
        "net:fileStatus",
        String(id),
        String(sha256),
        Number.isFinite(bytes) ? Number(bytes) : undefined,
        typeof url === "string" ? url : undefined,
      ),
    fileDownload: (id, downloadId, spec) =>
      ipcRenderer.invoke("net:fileDownload", String(id), String(downloadId), {
        url: String(spec && spec.url),
        sha256: String(spec && spec.sha256),
        bytes: spec && Number.isFinite(spec.bytes) ? Number(spec.bytes) : undefined,
      }),
    fileLoad: (id, sha256, url) =>
      ipcRenderer.invoke("net:fileLoad", String(id), String(sha256), typeof url === "string" ? url : undefined),
    fileRemove: (id, sha256) => ipcRenderer.invoke("net:fileRemove", String(id), String(sha256)),
    onFileProgress: (cb) => {
      const handler = (_e, payload) => cb(payload);
      ipcRenderer.on("net:fileProgress", handler);
      return () => ipcRenderer.removeListener("net:fileProgress", handler);
    },
    // Signing in to a web service: a one-time listener on 127.0.0.1 for the
    // browser's redirect (oauth-loopback.cjs).
    authorizeListen: (id, timeoutMs) =>
      ipcRenderer.invoke("net:authorizeListen", String(id), Number.isFinite(timeoutMs) ? Number(timeoutMs) : undefined),
    authorizeOpen: (id, session, url) =>
      ipcRenderer.invoke("net:authorizeOpen", String(id), String(session), String(url)),
    authorizeCancel: (id, session) => ipcRenderer.invoke("net:authorizeCancel", String(id), String(session)),
  },
  // Values an extension keeps encrypted by the OS keychain
  // (extension-secrets.cjs). Privileged so core names the asking extension.
  secrets: {
    available: () => ipcRenderer.invoke("secrets:available"),
    get: (id, key) => ipcRenderer.invoke("secrets:get", String(id), String(key)),
    set: (id, key, value) => ipcRenderer.invoke("secrets:set", String(id), String(key), String(value)),
    delete: (id, key) => ipcRenderer.invoke("secrets:delete", String(id), String(key)),
  },
  // Live connections the person allowed an extension to open (socket-access.cjs).
  // Privileged so core names the asking extension, not the page.
  sockets: {
    request: (id, url) => ipcRenderer.invoke("sockets:request", String(id), String(url)),
    status: (id, url) => ipcRenderer.invoke("sockets:status", String(id), String(url)),
    list: (id) => ipcRenderer.invoke("sockets:list", String(id)),
    revoke: (id, url) => ipcRenderer.invoke("sockets:revoke", String(id), String(url)),
  },
  // Native programs the person allowed an extension to run (program-access.cjs),
  // with what a running one prints. Privileged so core names the asking
  // extension, and so only core hears the output.
  programs: {
    pick: (id, options) =>
      ipcRenderer.invoke("programs:pick", String(id), {
        title: options && typeof options.title === "string" ? options.title : undefined,
        replacing: options && options.replacing != null ? String(options.replacing) : null,
        toOpen: !!(options && options.toOpen),
      }),
    locate: (id, name) => ipcRenderer.invoke("programs:locate", String(id), String(name)),
    list: (id) => ipcRenderer.invoke("programs:list", String(id)),
    forget: (id, token) => ipcRenderer.invoke("programs:forget", String(id), String(token)),
    run: (id, runId, token, args, options) =>
      ipcRenderer.invoke("programs:run", String(id), String(runId), String(token), Array.isArray(args) ? args : [], {
        files: options && options.files && typeof options.files === "object" ? options.files : undefined,
        outputs: options && Array.isArray(options.outputs) ? options.outputs.map(String) : undefined,
        timeoutMs: options && Number.isFinite(options.timeoutMs) ? Number(options.timeoutMs) : undefined,
        stream: !!(options && options.stream),
      }),
    open: (id, token, files) =>
      ipcRenderer.invoke("programs:open", String(id), String(token), Array.isArray(files) ? files.map(String) : []),
    cancel: (runId) => ipcRenderer.invoke("programs:cancel", String(runId)),
    onOutput: (cb) => {
      const handler = (_e, payload) => cb(payload);
      ipcRenderer.on("programs:output", handler);
      return () => ipcRenderer.removeListener("programs:output", handler);
    },
  },
  // A project's history (electron/ipc/git.cjs). Privileged so core names the
  // asking extension, and so only core can write a history or reach a remote.
  // Each call answers { ok } or { error }; src/git/git-bridge.ts reads them,
  // and checks what it sends: main checks it again.
  git: {
    open: (...args) => ipcRenderer.invoke("git:open", ...args),
    close: (...args) => ipcRenderer.invoke("git:close", ...args),
    info: (...args) => ipcRenderer.invoke("git:info", ...args),
    tree: (...args) => ipcRenderer.invoke("git:tree", ...args),
    putTexts: (...args) => ipcRenderer.invoke("git:putTexts", ...args),
    putFiles: (...args) => ipcRenderer.invoke("git:putFiles", ...args),
    commit: (...args) => ipcRenderer.invoke("git:commit", ...args),
    read: (...args) => ipcRenderer.invoke("git:read", ...args),
    readBytes: (...args) => ipcRenderer.invoke("git:readBytes", ...args),
    log: (...args) => ipcRenderer.invoke("git:log", ...args),
    mergeBase: (...args) => ipcRenderer.invoke("git:mergeBase", ...args),
    resolve: (...args) => ipcRenderer.invoke("git:resolve", ...args),
    isAncestor: (...args) => ipcRenderer.invoke("git:isAncestor", ...args),
    branches: (...args) => ipcRenderer.invoke("git:branches", ...args),
    branchNameProblem: (...args) => ipcRenderer.invoke("git:branchNameProblem", ...args),
    createBranch: (...args) => ipcRenderer.invoke("git:createBranch", ...args),
    switchBranch: (...args) => ipcRenderer.invoke("git:switchBranch", ...args),
    moveBranch: (...args) => ipcRenderer.invoke("git:moveBranch", ...args),
    renameBranch: (...args) => ipcRenderer.invoke("git:renameBranch", ...args),
    deleteBranch: (...args) => ipcRenderer.invoke("git:deleteBranch", ...args),
    tags: (...args) => ipcRenderer.invoke("git:tags", ...args),
    createTag: (...args) => ipcRenderer.invoke("git:createTag", ...args),
    deleteTag: (...args) => ipcRenderer.invoke("git:deleteTag", ...args),
    remotes: (...args) => ipcRenderer.invoke("git:remotes", ...args),
    addRemote: (...args) => ipcRenderer.invoke("git:addRemote", ...args),
    removeRemote: (...args) => ipcRenderer.invoke("git:removeRemote", ...args),
    fetch: (...args) => ipcRenderer.invoke("git:fetch", ...args),
    push: (...args) => ipcRenderer.invoke("git:push", ...args),
    cancel: (...args) => ipcRenderer.invoke("git:cancel", ...args),
    pack: (...args) => ipcRenderer.invoke("git:pack", ...args),
    unpack: (...args) => ipcRenderer.invoke("git:unpack", ...args),
    countData: (...args) => ipcRenderer.invoke("git:countData", ...args),
    dropData: (...args) => ipcRenderer.invoke("git:dropData", ...args),
    onChanged: (cb) => {
      const handler = (_e, payload) => cb(payload);
      ipcRenderer.on("git:changed", handler);
      return () => ipcRenderer.removeListener("git:changed", handler);
    },
    onProgress: (cb) => {
      const handler = (_e, payload) => cb(payload);
      ipcRenderer.on("git:progress", handler);
      return () => ipcRenderer.removeListener("git:progress", handler);
    },
  },
  // A photo or folder the OS asked Safelight to open. Privileged: the target
  // is opened as the project, a folder on disk the page chose nothing about.
  osOpen: {
    take: () => ipcRenderer.invoke("os-open:take"),
    onRequest: (cb) => {
      const handler = () => cb();
      ipcRenderer.on("os-open:request", handler);
      return () => ipcRenderer.removeListener("os-open:request", handler);
    },
  },
};

// The `slu` engine's hidden page (electron/engine-mode.cjs) talks to the main
// process over a MessagePort, which can't cross the context bridge, so the page
// gets a stand-in for it: postMessage, addEventListener("message") and close.
// Messages wait until the first listener is added. One taker: the engine's own
// boot code, which asks before any extension loads.
const onEnginePage =
  location.protocol === "app:" && location.host === "bundle" && location.pathname === "/engine.html";
let enginePort = null;
let enginePortTaker = null;
let enginePortTaken = false;

function handOverEnginePort() {
  if (!enginePort || !enginePortTaker) return;
  const port = enginePort;
  const take = enginePortTaker;
  enginePort = null;
  enginePortTaker = null;
  const listeners = [];
  port.addEventListener("message", (e) => {
    for (const listener of listeners) listener({ data: e.data });
  });
  take({
    postMessage: (message) => port.postMessage(message),
    addEventListener: (type, listener) => {
      if (type !== "message" || typeof listener !== "function") return;
      listeners.push(listener);
      port.start();
    },
    close: () => port.close(),
  });
}

if (onEnginePage) {
  ipcRenderer.on("engine:port", (event) => {
    enginePort = event.ports[0] ?? null;
    handOverEnginePort();
  });
}

contextBridge.exposeInMainWorld("safelightNative", {
  ...(onEnginePage
    ? {
        engine: {
          onPort: (cb) => {
            if (enginePortTaken) throw new Error("The engine port is already taken.");
            enginePortTaken = true;
            enginePortTaker = cb;
            handOverEnginePort();
          },
        },
      }
    : {}),
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
  },
  system: {
    arch: process.arch,
    osVersion: process.getSystemVersion(),
  },
  appVersion: () => ipcRenderer.invoke("app:version"),
  // One-shot handover of the privileged fs + update-installer surface (above).
  claimPrivileged: () => {
    if (privilegedClaimed) return null;
    privilegedClaimed = true;
    return privileged;
  },
  releases: {
    fetch: (repo, fresh) => ipcRenderer.invoke("releases:fetch", String(repo), fresh === true),
  },
  // GitHub repo metadata + README for the Extensions store detail view.
  github: {
    repoMeta: (repo) => ipcRenderer.invoke("github:repoMeta", String(repo)),
    readme: (repo, ref) =>
      ipcRenderer.invoke("github:readme", String(repo), String(ref ?? "HEAD")),
    thumbnails: (items, force) =>
      ipcRenderer.invoke(
        "github:thumbnails",
        Array.isArray(items) ? items : [],
        !!force,
      ),
    // Per-repo thumbnails pushed by the main process as each resolves, so the
    // grid upgrades cards progressively. Returns an unsubscribe fn.
    onThumbnail: (cb) => {
      const handler = (_e, payload) => cb(payload);
      ipcRenderer.on("github:thumbnail", handler);
      return () => ipcRenderer.removeListener("github:thumbnail", handler);
    },
  },
  plugins: {
    list: () => ipcRenderer.invoke("plugins:list"),
    search: (query, topic, force) =>
      ipcRenderer.invoke(
        "plugins:search",
        String(query ?? ""),
        String(topic ?? ""),
        !!force,
      ),
    remoteManifest: (repo, opts) =>
      ipcRenderer.invoke("plugins:remote-manifest", String(repo), {
        prerelease: !!(opts && opts.prerelease),
      }),
    // A repo's GitHub releases, for the store's version picker and notes.
    releases: (repo, force) =>
      ipcRenderer.invoke("plugins:releases", String(repo), !!force),
    // safelight.json at one release's tag (its version and minAppVersion).
    manifestAt: (repo, version) =>
      ipcRenderer.invoke("plugins:manifest-at", String(repo), String(version)),
    // Verified-allowlist + banned-kill-switch lists from the trust registry.
    trustList: (force) => ipcRenderer.invoke("plugins:trust-list", !!force),
    // The welcome setup's starter kits (kits.json in the trust registry).
    kits: (force) => ipcRenderer.invoke("plugins:kits", !!force),
    // The store's category vocabulary from the registry index, or null.
    vocabulary: () => ipcRenderer.invoke("plugins:store-vocabulary"),
  },
  // Chrome DevTools control + main-process diagnostics for the opt-in
  // Developer Tools extension (src/extensions/devtools/).
  devtools: {
    open: (mode) => ipcRenderer.invoke("devtools:open", String(mode ?? "detach")),
    close: () => ipcRenderer.invoke("devtools:close"),
    toggle: () => ipcRenderer.invoke("devtools:toggle"),
    isOpen: () => ipcRenderer.invoke("devtools:isOpen"),
    reload: (hard) => ipcRenderer.invoke("devtools:reload", !!hard),
  },
  diagnostics: {
    gpuInfo: () => ipcRenderer.invoke("diagnostics:gpuInfo"),
    metrics: () => ipcRenderer.invoke("diagnostics:metrics"),
    crashes: () => ipcRenderer.invoke("diagnostics:crashes"),
  },
  report: {
    openIssue: (url) => ipcRenderer.invoke("report:openIssue", String(url)),
  },
  // Recolor the native window-controls overlay (Windows/Linux) to match the
  // active theme; no-op on macOS.
  titlebar: {
    setOverlay: (color, symbolColor, uiScale) =>
      ipcRenderer.invoke(
        "window:setTitleBarOverlay",
        String(color),
        String(symbolColor),
        Number(uiScale),
      ),
  },
});
