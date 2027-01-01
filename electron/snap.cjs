// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What differs when Safelight runs as a snap.

"use strict";

const path = require("node:path");

/** Whether this copy is a snap. $SNAP alone isn't enough: what another snap
 *  starts, such as an editor's terminal, inherits that snap's. */
function inOwnSnap(execPath, env) {
  return !!env.SNAP && String(execPath).startsWith(`${env.SNAP}/`);
}

/**
 * Where a snap keeps Safelight's data, or null for any other copy. Electron's
 * own choice is in a folder numbered for the version, which snapd copies at
 * every update with all its caches, and a path saved into it would go on
 * naming the old copy.
 */
function snapUserData(execPath, env) {
  if (!inOwnSnap(execPath, env) || !env.SNAP_USER_COMMON) return null;
  return path.posix.join(env.SNAP_USER_COMMON, "safelight");
}

module.exports = { inOwnSnap, snapUserData };
