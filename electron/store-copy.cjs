// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A copy of Safelight from the Microsoft Store. Windows sends what such an app writes to
// AppData to a private folder and deletes it with the app. Settings, presets and the
// catalogues kept on this computer would go too, which removing the installer's Safelight
// never does, so this copy keeps its data in the user's own folder instead.

"use strict";

const fs = require("node:fs");
const path = require("node:path");

const FOLDER = ".safelight-app";

/** Point a Store copy at its data folder. Runs before anything asks for userData. */
function useStoreDataFolder(app, { windowsStore, argv }) {
  if (!windowsStore || argv.some((arg) => arg.startsWith("--user-data-dir"))) return;
  const dir = path.join(app.getPath("home"), FOLDER);
  fs.mkdirSync(dir, { recursive: true });
  app.setPath("userData", dir);
  app.setPath("sessionData", dir);
}

module.exports = { useStoreDataFolder };
