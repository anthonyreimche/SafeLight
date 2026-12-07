// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Developer Tools extension bridge. Lets the (opt-in, disabled-by-default)
// Developer Tools panel drive the window's Chrome DevTools and read main-process
// diagnostics. Gated by the renderer: the panel only exists when the user
// enables the extension. Report an issue reads the same diagnostics, plus the
// crash log, a window capture and the issue-link opener.

const {
  declaredConnectHosts,
  listDevManifests,
  pendingConnectHosts,
  writeDevFolder,
} = require("../extension-origins.cjs");
const { openIssueLink } = require("../issue-link.cjs");

const DEVTOOLS_MODES = new Set(["right", "bottom", "undocked", "detach"]);

/**
 * @param {{
 *   app: Pick<Electron.App, "getGPUFeatureStatus" | "getAppMetrics">,
 *   BrowserWindow: { fromWebContents(contents: Electron.WebContents): Electron.BrowserWindow | null },
 *   shell: Pick<Electron.Shell, "openExternal">,
 *   crashLog: { list(): unknown[] },
 *   devFolderFile: () => string,
 *   devExtensions?: { setFolder(folder: string | null): void },
 *   extensionConnectHosts: () => string[],
 *   gpuBackendState: () => unknown,
 *   setSoftwareRendering: (on: boolean) => unknown,
 *   setGraphicsBackend: (choice: string | null) => unknown,
 *   rendererFailed: (detail: string) => unknown,
 *   graphicsCardFound: (found: boolean) => { restart: boolean },
 *   keepChange: () => unknown,
 *   revertChange: () => unknown,
 *   restartApp: () => void,
 * }} deps
 */
function diagnosticsChannels({
  app,
  BrowserWindow,
  shell,
  crashLog,
  devFolderFile,
  devExtensions,
  extensionConnectHosts,
  gpuBackendState,
  setSoftwareRendering,
  setGraphicsBackend,
  rendererFailed,
  graphicsCardFound,
  keepChange,
  revertChange,
  restartApp,
}) {
  const senderWindow = (e) => BrowserWindow.fromWebContents(e.sender);

  return [
    {
      channel: "devtools:open",
      privileged: false,
      handler: (e, mode) => {
        const wc = senderWindow(e)?.webContents;
        if (wc) wc.openDevTools({ mode: DEVTOOLS_MODES.has(mode) ? mode : "detach" });
      },
    },
    {
      channel: "devtools:close",
      privileged: false,
      handler: (e) => senderWindow(e)?.webContents.closeDevTools(),
    },
    {
      channel: "devtools:toggle",
      privileged: false,
      handler: (e) => {
        const wc = senderWindow(e)?.webContents;
        if (!wc) return;
        if (wc.isDevToolsOpened()) wc.closeDevTools();
        else wc.openDevTools({ mode: "detach" });
      },
    },
    {
      channel: "devtools:isOpen",
      privileged: false,
      handler: (e) => !!senderWindow(e)?.webContents.isDevToolsOpened(),
    },
    {
      channel: "devtools:reload",
      privileged: false,
      handler: (e, hard) => {
        const wc = senderWindow(e)?.webContents;
        if (!wc) return;
        if (hard) wc.reloadIgnoringCache();
        else wc.reload();
      },
    },
    // Records the dev folder, so the next launch reads its manifests' declared
    // network origins the way it reads installed extensions' (see
    // extensionConnectHosts), and answers with the origins that folder declares
    // which this launch's policy does not allow yet.
    // Privileged: the folder widens the next launch's network policy.
    {
      channel: "devtools:sync-dev-folder",
      privileged: true,
      handler: async (_e, folder) => {
        if (folder !== null && typeof folder !== "string") throw new Error("Bad folder");
        const f = folder && folder.trim() ? folder : null;
        await writeDevFolder(devFolderFile(), f);
        devExtensions?.setFolder(f);
        return {
          pending: pendingConnectHosts(
            declaredConnectHosts(await listDevManifests(f)),
            extensionConnectHosts()
          ),
        };
      },
    },
    {
      channel: "diagnostics:gpuInfo",
      privileged: false,
      handler: () => app.getGPUFeatureStatus(),
    },
    // Preferences ▸ Rendering ▸ Graphics backend, and the graphics notice's
    // switch to software.
    // Privileged: it sets how every later launch draws.
    {
      channel: "gpu:backend",
      privileged: true,
      handler: () => gpuBackendState(),
    },
    {
      channel: "gpu:setSoftware",
      privileged: true,
      handler: (_e, on) => setSoftwareRendering(on === true),
    },
    {
      channel: "gpu:setBackend",
      privileged: true,
      handler: (_e, choice) => setGraphicsBackend(typeof choice === "string" ? choice : null),
    },
    {
      channel: "gpu:rendererFailed",
      privileged: true,
      handler: (_e, detail) => rendererFailed(String(detail).slice(0, 500)),
    },
    // An image model asked for the graphics card (WebGPU) and found one or not,
    // which decides whether later launches start Vulkan on Linux.
    {
      channel: "gpu:graphicsCardFound",
      privileged: true,
      handler: (_e, found) => graphicsCardFound(found === true),
    },
    // The bar on the first window of a changed backend: keep it, or go back now.
    {
      channel: "gpu:keepChange",
      privileged: true,
      handler: () => keepChange(),
    },
    {
      channel: "gpu:revertChange",
      privileged: true,
      handler: () => revertChange(),
    },
    // A graphics change waits on the next start; the user can restart now.
    {
      channel: "gpu:restart",
      privileged: true,
      handler: () => restartApp(),
    },
    {
      channel: "diagnostics:metrics",
      privileged: false,
      handler: () =>
        app.getAppMetrics().map((m) => ({
          type: m.type,
          pid: m.pid,
          cpuPercent: m.cpu ? m.cpu.percentCPUUsage : 0,
          // workingSetSize is reported in kilobytes.
          memoryMB: m.memory ? m.memory.workingSetSize / 1024 : 0,
        })),
    },
    {
      channel: "diagnostics:crashes",
      privileged: false,
      handler: () => crashLog.list(),
    },
    {
      channel: "report:openIssue",
      privileged: false,
      handler: (_e, url) => openIssueLink(url, { openExternal: (u) => shell.openExternal(u) }),
    },
    // Privileged: a public capture would let any extension take silent
    // screenshots of the whole window.
    {
      channel: "diagnostics:capturePage",
      privileged: true,
      handler: async (e) => {
        let image = await e.sender.capturePage();
        if (image.isEmpty()) return null;
        const { width, height } = image.getSize();
        if (Math.max(width, height) > 1920) {
          image = image.resize(width >= height ? { width: 1920 } : { height: 1920 });
        }
        return image.toPNG();
      },
    },
  ];
}

module.exports = { diagnosticsChannels };
