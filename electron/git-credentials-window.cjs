// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The question for a remote's user name and password or token, in a small
// window of the main process's own: the answer goes from it to the remotes
// (git-remotes.cjs) and never through the page, where every extension runs.
// The window has no preload and no script of its own: main reads the form by
// running one function in it and waiting for its answer.

"use strict";

const { say } = require("./language.cjs");

const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const words = (key, values) => escapeHtml(say(key, values));

function pageFor({ extension, host, failed, canRemember }) {
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${words("signIn.title", { host })}</title>
<style>
body{font:13px system-ui,sans-serif;margin:16px;background:#1e1e1e;color:#ddd}
h1{font-size:14px;margin:0 0 6px}p{margin:0 0 12px;color:#aaa}
label{display:block;margin:8px 0 4px}input[type=text],input[type=password]{width:100%;box-sizing:border-box;padding:6px;background:#2a2a2a;color:#eee;border:1px solid #444;border-radius:4px}
.row{display:flex;gap:8px;justify-content:flex-end;margin-top:14px}button{padding:6px 14px;border-radius:4px;border:1px solid #555;background:#333;color:#eee}
button[type=submit]{background:#3a6ea5;border-color:#3a6ea5}.check{display:flex;gap:6px;align-items:center;margin-top:10px}
</style></head><body>
<form id="f">
<h1>${words("signIn.title", { host })}</h1>
${failed ? `<p>${words("signIn.refused")}</p>` : ""}<p>${words("signIn.ask", { extension })}</p>
<label for="u">${words("signIn.userName")}</label><input id="u" type="text" autocomplete="username" autofocus>
<label for="p">${words("signIn.password")}</label><input id="p" type="password" autocomplete="current-password">
${canRemember ? `<label class="check"><input id="r" type="checkbox"> ${words("signIn.remember")}</label>` : ""}
<div class="row"><button type="button" id="c">${words("signIn.cancel")}</button><button type="submit">${words("signIn.confirm")}</button></div>
</form></body></html>`;
}

const READ_FORM = `new Promise((resolve) => {
  const f = document.getElementById("f");
  document.getElementById("c").addEventListener("click", () => resolve(null));
  f.addEventListener("submit", (e) => {
    e.preventDefault();
    const r = document.getElementById("r");
    resolve({ username: document.getElementById("u").value, password: document.getElementById("p").value, remember: !!(r && r.checked) });
  });
})`;

/**
 * @param {{ BrowserWindow: typeof Electron.BrowserWindow, parent: Electron.BrowserWindow | null,
 *   extension: string, host: string, failed: boolean, canRemember: boolean }} ask
 */
async function askCredentialsInWindow({ BrowserWindow, parent, ...ask }) {
  const win = new BrowserWindow({
    parent: parent ?? undefined,
    modal: !!parent,
    width: 420,
    height: 330,
    resizable: false,
    minimizable: false,
    maximizable: false,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: "#1e1e1e",
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  const closed = new Promise((resolve) => win.once("closed", () => resolve(null)));
  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(pageFor(ask))}`);
    // The form is listened to before the window shows, so an early Enter is
    // read rather than submitting the page.
    const read = win.webContents.executeJavaScript(READ_FORM);
    win.show();
    const answer = await Promise.race([read, closed]);
    if (!answer || typeof answer.username !== "string" || typeof answer.password !== "string") return null;
    return { username: answer.username, password: answer.password, remember: answer.remember === true };
  } finally {
    if (!win.isDestroyed()) win.close();
  }
}

module.exports = { askCredentialsInWindow, pageFor };
