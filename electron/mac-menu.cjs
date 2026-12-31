// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The macOS menu bar: the App, Edit and Window menus Electron builds for a role,
// with their items spelled out because it names them in English only. The page
// sees each key first, so the app's own Cmd+Z / Cmd+A handlers win where they
// claim the key and the Edit items serve text fields otherwise.

const { say } = require("./language.cjs");

const separator = { type: "separator" };

/** @param {string} app */
function macMenu(app) {
  const item = (role) => ({ role, label: say(`menu.${role}`, { app }) });
  return [
    {
      role: "appMenu",
      submenu: [
        item("about"),
        separator,
        item("services"),
        separator,
        item("hide"),
        item("hideOthers"),
        item("unhide"),
        separator,
        item("quit"),
      ],
    },
    {
      role: "editMenu",
      label: say("menu.edit"),
      submenu: [
        item("undo"),
        item("redo"),
        separator,
        item("cut"),
        item("copy"),
        item("paste"),
        item("pasteAndMatchStyle"),
        item("delete"),
        item("selectAll"),
        separator,
        {
          label: say("menu.substitutions"),
          submenu: [
            item("showSubstitutions"),
            separator,
            item("toggleSmartQuotes"),
            item("toggleSmartDashes"),
            item("toggleTextReplacement"),
          ],
        },
        { label: say("menu.speech"), submenu: [item("startSpeaking"), item("stopSpeaking")] },
      ],
    },
    {
      role: "windowMenu",
      label: say("menu.window"),
      submenu: [item("minimize"), item("zoom"), separator, item("front")],
    },
  ];
}

module.exports = { macMenu };
