// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The writer locks each window holds, so main can give them up when a window goes
// without doing it itself (a window closed as the app quits never runs its page
// hide, and an async release started there may not be dispatched). Pure: it
// only tracks and calls releaseLockSync.

"use strict";

const { releaseLockSync } = require("./file-lock.cjs");

function createLockRegistry() {
  /** @type {Map<number, Map<string, string>>} window id -> lock file -> token */
  const held = new Map();

  const releaseAll = (locks) => {
    for (const [file, token] of locks) {
      try {
        releaseLockSync(file, token);
      } catch (e) {
        console.warn("[lock] couldn't release", file, e instanceof Error ? e.message : e);
      }
    }
  };

  return {
    track(id, file, token) {
      let locks = held.get(id);
      if (!locks) held.set(id, (locks = new Map()));
      locks.set(file, token);
    },

    untrack(id, file, token) {
      const locks = held.get(id);
      if (!locks || locks.get(file) !== token) return;
      locks.delete(file);
      if (locks.size === 0) held.delete(id);
    },

    releaseAllFor(id) {
      const locks = held.get(id);
      if (!locks) return;
      held.delete(id);
      releaseAll(locks);
    },

    releaseAllSync() {
      const all = [...held.values()];
      held.clear();
      for (const locks of all) releaseAll(locks);
    },
  };
}

module.exports = { createLockRegistry };
