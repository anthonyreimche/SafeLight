// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The server addresses extensions may reach once the person allows them
// (net-access.cjs), and the files they download once and keep
// (extension-files.cjs). Every channel is privileged: the page's core holds the
// bridge and names the asking extension itself (src/extensions/network.ts).

const { createNetAccess } = require("../net-access.cjs");
const { createExtensionFiles } = require("../extension-files.cjs");
const { createLoopbackAuth } = require("../oauth-loopback.cjs");
const { listDevManifests, readDevFolder } = require("../extension-origins.cjs");
const { parseLockedKey } = require("../plugin-locked.cjs");

/**
 * @param {{
 *   BrowserWindow: { fromWebContents(contents: Electron.WebContents): Electron.BrowserWindow | null },
 *   dialog: Pick<Electron.Dialog, "showMessageBox">,
 *   shell: Pick<Electron.Shell, "openExternal">,
 *   userData: () => string,
 *   fileWriter: { write: (p: string, bytes: Uint8Array) => Promise<void> },
 *   listPlugins: () => Promise<{ id: string, name: string, permissions?: { userOrigins?: boolean, network?: string[] } }[]>,
 *   devFolderFile: () => string,
 *   fetchImpl?: typeof fetch,
 *   onUninstalled?: (forget: (id: string) => Promise<void>) => void,
 * }} deps
 */
function netChannels({ BrowserWindow, dialog, shell, userData, fileWriter, listPlugins, devFolderFile, fetchImpl, onUninstalled, store }) {
  // A kept version's subject is its folder (id@version), so what it was
  // allowed is asked again for that version and kept apart.
  const findManifest = async (id) =>
    (parseLockedKey(id) ? ((await store?.locked?.manifestFor(id)) ?? null) : null) ??
    (await listPlugins()).find((m) => m.id === id) ??
    (await listDevManifests(await readDevFolder(devFolderFile()))).find((m) => m.id === id) ??
    null;

  const showConsent = async (event, { name, origin, plain }) => {
    const win = event && event.sender ? BrowserWindow.fromWebContents(event.sender) : null;
    const detail =
      `“${name}” asked to connect to this address. It can send and receive data there ` +
      `until you disconnect it in its settings.` +
      (plain
        ? `\n\nThis address uses plain HTTP: anyone on the same network can read what ` +
          `is sent, keys and photos included. Use it only on a network you trust.`
        : "");
    const options = {
      type: "question",
      buttons: ["Allow", "Don't allow"],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
      title: "Connect to a server",
      message: `Allow “${name}” to connect to ${origin}?`,
      detail,
    };
    const { response } = win ? await dialog.showMessageBox(win, options) : await dialog.showMessageBox(options);
    return response === 0;
  };

  const access = createNetAccess({ userData, fileWriter, findManifest, showConsent, fetchImpl });
  if (onUninstalled) onUninstalled((id) => access.forget(id));
  const files = createExtensionFiles({ userData, access });
  if (onUninstalled) onUninstalled((id) => files.forget(id));
  const auth = createLoopbackAuth({ openExternal: (url) => shell.openExternal(url) });

  return [
    {
      channel: "net:requestOrigin",
      privileged: true,
      handler: (e, id, url) => access.request(e, String(id), String(url)),
    },
    {
      channel: "net:hasOrigin",
      privileged: true,
      handler: (_e, id, url) => access.has(String(id), String(url)),
    },
    {
      channel: "net:revokeOrigin",
      privileged: true,
      handler: (_e, id, url) => access.revoke(String(id), String(url)),
    },
    {
      channel: "net:fetch",
      privileged: true,
      handler: (_e, id, requestId, url, init) =>
        access.fetch(String(id), requestId == null ? null : String(requestId), String(url), init ?? {}),
    },
    {
      channel: "net:abort",
      privileged: true,
      handler: (_e, requestId) => files.abort(String(requestId)),
    },
    {
      channel: "net:fileStatus",
      privileged: true,
      handler: (_e, id, sha256, bytes, url) =>
        files.status(String(id), String(sha256), bytes == null ? undefined : Number(bytes), url == null ? undefined : String(url)),
    },
    {
      channel: "net:fileDownload",
      privileged: true,
      handler: (e, id, downloadId, spec) =>
        files.download(String(id), String(downloadId), spec ?? {}, (received, total) => {
          const sender = e && e.sender;
          if (sender && typeof sender.send === "function" && !sender.isDestroyed?.())
            sender.send("net:fileProgress", { downloadId: String(downloadId), received, total });
        }),
    },
    {
      channel: "net:fileLoad",
      privileged: true,
      handler: (_e, id, sha256, url) => files.load(String(id), String(sha256), url == null ? undefined : String(url)),
    },
    {
      channel: "net:fileRemove",
      privileged: true,
      handler: (_e, id, sha256) => files.remove(String(id), String(sha256)),
    },
    {
      channel: "net:authorizeListen",
      privileged: true,
      handler: (_e, id, timeoutMs) => auth.listen(String(id), Number(timeoutMs) || undefined),
    },
    {
      channel: "net:authorizeOpen",
      privileged: true,
      handler: (_e, id, session, url) => auth.open(String(id), String(session), String(url)),
    },
    {
      channel: "net:authorizeCancel",
      privileged: true,
      handler: (_e, id, session) => auth.cancel(String(id), String(session)),
    },
  ];
}

module.exports = { netChannels };
