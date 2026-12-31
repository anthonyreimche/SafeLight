// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The in-app updater's decisions, kept apart from Electron so they can be
// tested: whether this copy can install a release itself, which release asset
// that takes, whether the download is the file GitHub published, and when the
// app may quit for the installer. Everything else (Flatpak, Nix, Arch, an
// AppImage in a folder it can't write, a copy not installed from a .deb or
// .rpm) is sent to the release page, a snap to its store, and a copy from the
// Microsoft Store is left to it.

"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { Readable, Transform } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const { say } = require("./language.cjs");

const SAFELIGHT_REPO = "anthonyreimche/SafeLight";

/** The package format a distro's own package manager opens, from /etc/os-release. */
function linuxPackageExt(osRelease) {
  const field = (key) => {
    const m = new RegExp(`^${key}=(.*)$`, "m").exec(osRelease || "");
    return m ? m[1].replace(/^["']|["']$/g, "").toLowerCase().split(/\s+/) : [];
  };
  const ids = [...field("ID"), ...field("ID_LIKE")];
  const isA = (...names) => ids.some((id) => names.some((n) => id === n || id.startsWith(`${n}-`)));
  if (isA("debian", "ubuntu")) return ".deb";
  if (isA("fedora", "rhel", "centos", "suse", "opensuse")) return ".rpm";
  return null;
}

/**
 * How this copy takes an update: `installer` opens the setup or disk image
 * and quits, `package` hands the distro package to the system and stays open,
 * `replace` puts the new AppImage in `target`'s place and restarts, `store`
 * leaves it to the store the copy came from. Null when it can't install
 * itself. `startedByPackage` marks an AppImage running from
 * the temp folder for an installed package, which is then the copy to update.
 * @param {{ platform: string, arch: string, execPath: string, env: Record<string, string | undefined>, osRelease: string, canWrite: (dir: string) => boolean, startedByPackage?: boolean, windowsStore?: boolean }} host
 * @returns {{ kind: "installer" | "package" | "replace", ext: string, arch: string, target?: string } | { kind: "store" | "microsoft-store" } | null}
 */
function selfInstallMethod({ platform, arch, execPath, env, osRelease, canWrite, startedByPackage = false, windowsStore = false }) {
  // Windows updates it, and a release reaches GitHub before the Store has it.
  if (windowsStore) return { kind: "microsoft-store" };
  if (platform === "win32") return { kind: "installer", ext: ".exe", arch };
  // Safelight quits once the disk image is open, so its copy in Applications
  // can be replaced by the one inside.
  if (platform === "darwin") return { kind: "installer", ext: ".dmg", arch };
  if (platform !== "linux") return null;
  if (env.FLATPAK_ID) return null;
  // snapd updates a snap from its store. $SNAP alone isn't enough: what another
  // snap starts, such as an editor's terminal, inherits that snap's.
  if (env.SNAP && String(execPath).startsWith(`${env.SNAP}/`)) return { kind: "store" };
  // The next launch runs $APPIMAGE itself, so the new one has to take its
  // place, which needs its folder to be writable.
  if (env.APPIMAGE && !startedByPackage) {
    return canWrite(path.posix.dirname(env.APPIMAGE))
      ? { kind: "replace", ext: ".AppImage", arch, target: env.APPIMAGE }
      : null;
  }
  // The Nix store is read-only; the flake is updated through Nix.
  if (String(execPath).startsWith("/nix/store/")) return null;
  // electron-builder's .deb and .rpm install under /opt; a tarball or dev run
  // wasn't installed from a package and shouldn't be handed one.
  if (!startedByPackage && !String(execPath).startsWith("/opt/")) return null;
  const ext = linuxPackageExt(osRelease);
  return ext ? { kind: "package", ext, arch } : null;
}

const ARM_NAME = /(arm64|aarch64)/i;

/** Whether an asset named `name` runs on `arch`. Releases name only their
 *  ARM builds, so a name without an ARM marker is the x64 build. */
function runsOn(name, arch) {
  if (arch === "arm64") return ARM_NAME.test(name);
  return arch === "x64" && !ARM_NAME.test(name);
}

/** The release asset `method` installs, or null. */
function pickAsset(assets, method) {
  if (!method?.ext) return null;
  const ext = method.ext.toLowerCase();
  return (
    assets.find(
      (a) =>
        a && typeof a.name === "string" && a.name.toLowerCase().endsWith(ext) && runsOn(a.name, method.arch),
    ) ?? null
  );
}

/**
 * What the update banner can offer for a release with these asset names.
 * @returns {"install" | "restart" | "store" | "microsoft-store" | "release-page"}
 */
function updateSupport(method, assetNames) {
  if (method?.kind === "store" || method?.kind === "microsoft-store") return method.kind;
  if (!pickAsset(assetNames.map((name) => ({ name })), method)) return "release-page";
  return method.kind === "replace" ? "restart" : "install";
}

/**
 * Where the download for `method` is saved. An installer or package gets its
 * own folder in Downloads, emptied first. A replacement AppImage is saved
 * beside the one it replaces, as a rename only replaces a file on the same
 * drive; that folder is the user's, so nothing else in it is touched.
 */
function downloadPath(method, downloadsDir, assetName) {
  if (method.kind === "replace") {
    const dir = path.posix.dirname(method.target);
    return { dir, file: path.posix.join(dir, `.${path.posix.basename(method.target)}.update`), clear: false };
  }
  // Downloads rather than temp: Ubuntu's App Center is a snap with its own
  // private /tmp, so it can't open a package saved there.
  const dir = path.join(downloadsDir, "Safelight updates");
  return { dir, file: path.join(dir, path.basename(assetName)), clear: true };
}

/** The hex sha256 in GitHub's `sha256:<hex>` asset digest, or null. */
function sha256Digest(digest) {
  const m = /^sha256:([0-9a-f]{64})$/i.exec(typeof digest === "string" ? digest : "");
  return m ? m[1].toLowerCase() : null;
}

/**
 * Stream a download body to `file`, hashing as it goes. Rejects, and removes
 * the file, when no bytes arrive for `stallMs` or the bytes don't hash to
 * `expectedSha256`.
 */
async function downloadVerified(body, file, expectedSha256, { stallMs = 60_000 } = {}) {
  const hash = crypto.createHash("sha256");
  const source = Readable.fromWeb(body);
  let timer;
  const arm = () => {
    clearTimeout(timer);
    timer = setTimeout(
      () => source.destroy(new Error(say("update.stalled"))),
      stallMs,
    );
  };
  const meter = new Transform({
    transform(chunk, _encoding, done) {
      arm();
      hash.update(chunk);
      done(null, chunk);
    },
  });
  try {
    arm();
    await pipeline(source, meter, fs.createWriteStream(file));
    if (hash.digest("hex") !== expectedSha256) {
      throw new Error(say("update.checksum"));
    }
  } catch (e) {
    await fs.promises.rm(file, { force: true });
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * `fetchFn(url, init)`, rejected and aborted when no response arrives within
 * `ms`. The download's stall timer only starts once a body exists, so a server
 * that never answers would otherwise hold the install open for good.
 */
async function fetchWithin(fetchFn, url, init, ms) {
  const controller = new AbortController();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error(say("update.noAnswer")));
    }, ms);
  });
  try {
    return await Promise.race([fetchFn(url, { ...init, signal: controller.signal }), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Wrap `fn` so a call while one is under way shares it when the arguments
 * match and is refused when they don't.
 */
function oneAtATime(fn) {
  let current = null;
  return (...args) => {
    const key = JSON.stringify(args);
    if (current) {
      return current.key === key
        ? current.promise
        : Promise.reject(new Error(say("update.busy")));
    }
    const promise = (async () => fn(...args))().finally(() => {
      current = null;
    });
    current = { key, promise };
    return promise;
  };
}

/** Remove everything in `dir`; a missing folder is already empty. */
async function emptyDir(dir) {
  let names;
  try {
    names = await fs.promises.readdir(dir);
  } catch (e) {
    if (e && e.code === "ENOENT") return;
    throw e;
  }
  // An installer still running from an earlier attempt holds its file open on
  // Windows; leaving that one behind mustn't block the new download.
  await Promise.all(
    names.map((name) => fs.promises.rm(path.join(dir, name), { recursive: true, force: true }).catch(() => {})),
  );
}

/**
 * Open the downloaded file with the system, and quit for an installer only
 * once it has started. `openPath` resolves with an error message, or "" on
 * success, as shell.openPath does. A replacement AppImage is made runnable
 * and renamed over the running one, which keeps working from its mount, and
 * `restart` starts the new one.
 */
async function launchDownloaded(file, method, { openPath, quit, restart }) {
  if (method.kind === "replace") {
    try {
      await fs.promises.chmod(file, 0o755);
      await fs.promises.rename(file, method.target);
    } catch (e) {
      await fs.promises.rm(file, { force: true });
      throw e;
    }
    restart();
    return;
  }
  const failure = await openPath(file);
  if (failure) throw new Error(say("update.installer", { reason: failure }));
  if (method.kind === "installer") quit();
}

module.exports = {
  SAFELIGHT_REPO,
  downloadPath,
  downloadVerified,
  emptyDir,
  fetchWithin,
  launchDownloaded,
  oneAtATime,
  pickAsset,
  selfInstallMethod,
  sha256Digest,
  updateSupport,
};
