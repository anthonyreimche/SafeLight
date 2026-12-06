// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The file system isomorphic-git writes a project's history through. It skips
// a loose object that is already on disk and writes refs in place, so a quit
// in the middle of a plain write would leave a truncated object every later
// commit trusts, or a HEAD nothing can read. Here every write lands whole: a
// temp sibling, synced, then renamed over (atomic-write.cjs), with Windows'
// brief locks waited out (plugin-files.cjs retry). Reads go straight to disk.

"use strict";

const nodeFs = require("node:fs");
const crypto = require("node:crypto");
const { createAtomicWriter } = require("./atomic-write.cjs");
const { retry } = require("./plugin-files.cjs");

/**
 * @param {{ fsp?: typeof import("node:fs").promises }} [deps]
 */
function createGitFs({ fsp = nodeFs.promises } = {}) {
  const writer = createAtomicWriter({
    fsp,
    randomId: () => crypto.randomBytes(8).toString("hex"),
    retry,
  });
  const bytesOf = (data, options) => {
    if (typeof data === "string") {
      const encoding = typeof options === "string" ? options : options?.encoding;
      return Buffer.from(data, encoding ?? "utf8");
    }
    return data;
  };
  const promises = {
    readFile: (p, options) => fsp.readFile(p, options),
    writeFile: (p, data, options) => writer.write(String(p), bytesOf(data, options)),
    unlink: (p) => retry(() => fsp.unlink(p)),
    readdir: (p, options) => fsp.readdir(p, options),
    mkdir: (p, options) => fsp.mkdir(p, options),
    rmdir: (p, options) => retry(() => fsp.rmdir(p, options)),
    stat: (p, options) => fsp.stat(p, options),
    lstat: (p, options) => fsp.lstat(p, options),
    readlink: (p, options) => fsp.readlink(p, options),
    symlink: () => Promise.reject(Object.assign(new Error("A history holds no links"), { code: "EPERM" })),
    chmod: () => Promise.resolve(),
  };
  return { promises, drain: () => writer.drain() };
}

module.exports = { createGitFs };
