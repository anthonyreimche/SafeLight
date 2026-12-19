// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Safelight 3.1 and earlier updated an AppImage by saving the new one to the
// temp folder and starting it there, so the copy the user launches never
// changed: every launch ran the old version again, which then failed on the
// catalogue the new one had saved and offered the same update (#400). A copy
// started that way finds the AppImage it was meant to replace and takes its
// place, so the next launch runs this version.

"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const APPIMAGE_NAME = /\.appimage$/i;
const SAFELIGHT_NAME = /safelight/i;
// The old updater starts this copy and quits; a launcher script between it and
// this process adds a level or two.
const ANCESTOR_DEPTH = 3;

/** Whether `appImage` sits directly in `tmpDir`, where the old updater saved it. */
function inTempFolder(appImage, tmpDir) {
  if (!appImage) return false;
  return path.posix.dirname(appImage) === (tmpDir.replace(/\/+$/, "") || "/");
}

/** The words of a desktop entry's Exec value, quotes and escapes resolved. */
function execWords(value) {
  const words = [];
  const re = /"((?:[^"\\]|\\.)*)"|(\S+)/g;
  let m;
  while ((m = re.exec(value))) words.push(m[1] !== undefined ? m[1].replace(/\\(.)/g, "$1") : m[2]);
  return words;
}

/** The AppImage a desktop entry starts, or null when it starts something else. */
function desktopEntryAppImage(text) {
  let inEntry = false;
  for (const line of String(text).split(/\r?\n/)) {
    const group = /^\s*\[(.*)\]\s*$/.exec(line);
    if (group) {
      inEntry = group[1] === "Desktop Entry";
      continue;
    }
    const exec = inEntry && /^\s*Exec\s*=\s*(.*)$/.exec(line);
    if (!exec) continue;
    const words = execWords(exec[1]);
    if (words[0] === "env") words.shift();
    while (words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[0])) words.shift();
    return words[0] && APPIMAGE_NAME.test(words[0]) ? words[0] : null;
  }
  return null;
}

/** The parent of `pid` from /proc/<pid>/stat, or 0 when it can't be read. */
function parentPid(pid, readText) {
  try {
    const stat = readText(`/proc/${pid}/stat`);
    // The command name in brackets may itself hold spaces and brackets.
    return Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[1]) || 0;
  } catch {
    return 0;
  }
}

/**
 * $APPIMAGE of the nearest ancestor of `pid` that runs the same program as
 * `ownExe`: the Safelight that started this one, while it is still running.
 * @param {number} pid
 * @param {string} ownExe
 * @param {{ readText: (file: string) => string, readLink: (file: string) => string }} proc
 * @returns {string | null}
 */
function ancestorAppImage(pid, ownExe, { readText, readLink }) {
  const program = path.posix.basename(ownExe);
  let current = pid;
  for (let level = 0; level < ANCESTOR_DEPTH; level++) {
    current = parentPid(current, readText);
    if (current <= 1) return null;
    let exe;
    try {
      exe = readLink(`/proc/${current}/exe`);
    } catch {
      continue;
    }
    if (path.posix.basename(exe) !== program) continue;
    try {
      const entry = readText(`/proc/${current}/environ`)
        .split("\0")
        .find((pair) => pair.startsWith("APPIMAGE="));
      if (entry) return entry.slice("APPIMAGE=".length);
    } catch {}
  }
  return null;
}

/**
 * The AppImage this copy takes the place of, or null. Only a copy running from
 * the temp folder looks. The Safelight that started it is certain; once that
 * has quit, the launcher it was started from, the one desktop entry that
 * starts a Safelight AppImage, or the one Safelight AppImage in the folder it
 * was started from is taken, provided that file is older than this copy, so a
 * newer copy is never replaced by an older one.
 * @param {{
 *   appImage: string | undefined,
 *   tmpDir: string,
 *   env: Record<string, string | undefined>,
 *   ancestor: string | null,
 *   desktopEntries: string[],
 *   startFolderAppImages: string[],
 *   readDesktopFile: (file: string) => string | null,
 *   mtime: (file: string) => number | null,
 *   canWrite: (dir: string) => boolean,
 * }} host
 * @returns {string | null}
 */
function launcherAppImage({
  appImage,
  tmpDir,
  env,
  ancestor,
  desktopEntries,
  startFolderAppImages,
  readDesktopFile,
  mtime,
  canWrite,
}) {
  if (!inTempFolder(appImage, tmpDir)) return null;
  const own = mtime(appImage);
  const replaceable = (file) =>
    !!file &&
    APPIMAGE_NAME.test(file) &&
    file !== appImage &&
    !inTempFolder(file, tmpDir) &&
    mtime(file) !== null &&
    canWrite(path.posix.dirname(file));
  const olderSafelight = (file) =>
    replaceable(file) && SAFELIGHT_NAME.test(path.posix.basename(file)) && own !== null && mtime(file) < own;

  if (replaceable(ancestor)) return ancestor;

  const launchedFrom = env.GIO_LAUNCHED_DESKTOP_FILE || env.BAMF_DESKTOP_FILE_HINT;
  const launched = launchedFrom ? desktopEntryAppImage(readDesktopFile(launchedFrom) ?? "") : null;
  if (olderSafelight(launched)) return launched;

  const only = (files) => {
    const found = new Set(files.filter(olderSafelight));
    return found.size === 1 ? [...found][0] : null;
  };
  return only(desktopEntries.map(desktopEntryAppImage)) ?? only(startFolderAppImages);
}

const readOrNull = (file) => {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
};

/** The desktop entries in the user's own applications folder, where AppImage launchers are added. */
function userDesktopEntries(env) {
  const dir = path.posix.join(env.XDG_DATA_HOME || path.posix.join(os.homedir(), ".local/share"), "applications");
  let names;
  try {
    names = fs.readdirSync(dir);
  } catch {
    return [];
  }
  return names
    .filter((name) => name.endsWith(".desktop"))
    .map((name) => readOrNull(path.posix.join(dir, name)))
    .filter((text) => text !== null);
}

/** The AppImages in `dir`. The runtime sets $OWD to the folder this copy was
 *  started in, which is the one the old copy was started in. */
function folderAppImages(dir) {
  if (!dir) return [];
  try {
    return fs
      .readdirSync(dir)
      .filter((name) => APPIMAGE_NAME.test(name))
      .map((name) => path.posix.join(dir, name));
  } catch {
    return [];
  }
}

/**
 * The AppImage this running copy takes the place of, read from this machine.
 * Run as early as possible: the Safelight that started this copy quits about
 * half a second after starting it.
 */
function findLauncherAppImage(env = process.env) {
  if (process.platform !== "linux" || !inTempFolder(env.APPIMAGE, os.tmpdir())) return null;
  return launcherAppImage({
    appImage: env.APPIMAGE,
    tmpDir: os.tmpdir(),
    env,
    ancestor: ancestorAppImage(process.pid, process.execPath, {
      readText: (file) => fs.readFileSync(file, "utf8"),
      readLink: (file) => fs.readlinkSync(file),
    }),
    desktopEntries: userDesktopEntries(env),
    startFolderAppImages: folderAppImages(env.OWD),
    readDesktopFile: readOrNull,
    mtime: (file) => {
      try {
        const stat = fs.statSync(file);
        return stat.isFile() ? stat.mtimeMs : null;
      } catch {
        return null;
      }
    },
    canWrite: (dir) => {
      try {
        fs.accessSync(dir, fs.constants.W_OK);
        return true;
      } catch {
        return false;
      }
    },
  });
}

/**
 * Put a runnable copy of `source` in `target`'s place. It is written beside
 * the target first, so the old copy stays whole until the rename.
 */
async function replaceWith(source, target) {
  const staged = path.join(path.dirname(target), `.${path.basename(target)}.update`);
  try {
    await fs.promises.copyFile(source, staged);
    await fs.promises.chmod(staged, 0o755);
    await fs.promises.rename(staged, target);
  } catch (e) {
    await fs.promises.rm(staged, { force: true });
    throw e;
  }
}

module.exports = {
  ancestorAppImage,
  desktopEntryAppImage,
  findLauncherAppImage,
  inTempFolder,
  launcherAppImage,
  replaceWith,
};
