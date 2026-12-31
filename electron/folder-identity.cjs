// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Which folder a path is, whatever its drive is called today. An external drive
// comes back under another letter or mount name, and a copy of a folder on another
// drive holds the same files, so neither a path nor the contents say. The volume's
// own id with the folder's file id on it do: the volume serial number on Windows,
// the volume UUID on macOS and Linux. A volume that gives none (a network share on
// Linux, say) leaves `volume` null, and the caller asks the person.

"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { createCardScanner } = require("./memory-cards.cjs");

const TIMEOUT_MS = 1000;
const SKIP_MS = 60_000;

/** @typedef {{ volume: string | null, file: string, path: string }} FolderIdentity
 *  `path` is the folder's place on its volume, "/"-separated, "" for its root. */

const slashed = (p) => p.replace(/[\\/]+/g, "/").replace(/^\/|\/$/g, "");

/** The volume serial number `st_dev` carries. Node before 24 gives 0 for a path on
 *  Windows, but not for an open handle. */
async function windowsSerial(dir, dev) {
  let serial = dev;
  if (serial === 0n) {
    const handle = await fs.promises.open(dir, "r");
    try {
      serial = (await handle.stat({ bigint: true })).dev;
    } finally {
      await handle.close();
    }
  }
  return serial === 0n ? null : serial.toString(16);
}

const unescapeMount = (text) => text.replace(/\\([0-7]{3})/g, (_, octal) => String.fromCharCode(parseInt(octal, 8)));

/** The mount `real` is on, from /proc/self/mountinfo: the longest mount point it
 *  lies under, the last such line being the one on top. */
function mountIn(mountinfo, real) {
  let best = null;
  for (const line of mountinfo.split("\n")) {
    const [left, right] = line.split(" - ");
    if (!right) continue;
    const point = unescapeMount(left.split(" ")[4]);
    const source = unescapeMount(right.split(" ")[1]);
    const inside = point === "/" || real === point || real.startsWith(`${point}/`);
    if (inside && (!best || point.length >= best.point.length)) best = { point, source };
  }
  return best;
}

async function linuxVolume(real) {
  const mount = mountIn(await fs.promises.readFile("/proc/self/mountinfo", "utf8"), real);
  if (!mount) return null;
  const byUuid = "/dev/disk/by-uuid";
  const device = await fs.promises.realpath(mount.source).catch(() => mount.source);
  for (const uuid of await fs.promises.readdir(byUuid).catch(() => []))
    if ((await fs.promises.realpath(path.join(byUuid, uuid)).catch(() => null)) === device)
      return { id: uuid, root: mount.point };
  return { id: null, root: mount.point };
}

async function macVolume(real) {
  const root = /^\/Volumes\/[^/]+/.exec(real)?.[0] ?? "/";
  const plist = await new Promise((resolve) => {
    execFile("/usr/sbin/diskutil", ["info", "-plist", root], { timeout: 5000 }, (error, stdout) =>
      resolve(error ? "" : String(stdout)),
    );
  });
  const id = /<key>VolumeUUID<\/key>\s*<string>([^<]+)<\/string>/.exec(plist)?.[1] ?? null;
  return { id, root };
}

/** The volume `dir` is on: its id, or null when it gives none, and where it is
 *  mounted. */
async function volumeOf(platform, dir, dev) {
  if (platform === "win32") return { id: await windowsSerial(dir, dev).catch(() => null), root: path.parse(path.resolve(dir)).root };
  const real = await fs.promises.realpath(dir);
  if (platform === "linux") return { ...((await linuxVolume(real).catch(() => null)) ?? { id: null, root: "/" }), real };
  if (platform === "darwin") return { ...(await macVolume(real)), real };
  return { id: null, root: "/", real };
}

/**
 * @param {{
 *   platform?: NodeJS.Platform,
 *   identify?: (dir: string) => Promise<FolderIdentity | null>,
 *   mounts?: () => Promise<string[]>,
 *   now?: () => number,
 *   timeoutMs?: number,
 * }} [deps]
 */
function createFolderFinder(deps = {}) {
  const platform = deps.platform ?? process.platform;
  const now = deps.now ?? Date.now;
  const timeoutMs = deps.timeoutMs ?? TIMEOUT_MS;
  const scanner = createCardScanner({ platform });
  const mounts = deps.mounts ?? scanner.mounts;
  const identify = deps.identify ?? identifyFolder;
  /** When a drive that didn't answer in time may be looked at again. */
  const skipUntil = new Map();
  const paths = platform === "win32" ? path.win32 : path.posix;

  /** The folder `dir` is now, or null when there is none. */
  async function identifyFolder(dir) {
    const st = await fs.promises.stat(dir, { bigint: true }).catch(() => null);
    if (!st || !st.isDirectory()) return null;
    const { id, root, real = path.resolve(dir) } = await volumeOf(platform, dir, st.dev);
    return { volume: id, file: st.ino.toString(), path: slashed(path.relative(root, real)) };
  }

  async function timed(mount, look) {
    let timer;
    const late = new Promise((resolve) => {
      timer = setTimeout(() => {
        skipUntil.set(mount, now() + SKIP_MS);
        resolve(null);
      }, timeoutMs);
    });
    return Promise.race([look().catch(() => null), late]).finally(() => clearTimeout(timer));
  }

  return {
    identify,

    /** Where the folder `wanted` is mounted now, or null when no drive holds it at
     *  its place, or its volume gave no id to know it by. The drives are asked one
     *  after another, as each that stalls holds a thread of the file system's few;
     *  one that doesn't answer within a second is passed over for a minute. */
    async find(wanted) {
      if (!wanted || typeof wanted.volume !== "string" || typeof wanted.path !== "string") return null;
      for (const mount of await mounts()) {
        if ((skipUntil.get(mount) ?? 0) > now()) continue;
        const found = await timed(mount, async () => {
          const dir = wanted.path === "" ? mount : paths.join(mount, ...wanted.path.split("/"));
          const here = await identify(dir);
          return here && here.volume === wanted.volume && here.file === wanted.file ? dir : null;
        });
        if (found !== null) return found;
      }
      return null;
    },
  };
}

module.exports = { createFolderFinder, mountIn };
