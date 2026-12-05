// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What a project's history may hold: the paths of its mirror (src/git/mirror-
// format.ts writes them) and the names its branches, tags and carried refs may
// take. Both are checked in the main process, on what the page sends and on
// what a pack from another machine brings.

"use strict";

/** The mirror's files. A tree with any other path is not a Safelight history. */
const MIRROR_PATHS = [
  /^safelight\.json$/,
  /^workspace\.json$/,
  /^photos\/[0-9a-f]{2}\/[A-Za-z0-9._-]{1,120}\.json$/,
  /^blobs\/[0-9a-f]{2}\/[A-Za-z0-9._-]{1,120}\/[A-Za-z0-9._%-]{1,200}$/,
  /^sections\/[A-Za-z0-9._-]{1,120}\/[A-Za-z0-9._-]{1,80}\.json$/,
];

const isMirrorPath = (p) =>
  typeof p === "string" && !p.split("/").some((part) => part === "." || part === "..") && MIRROR_PATHS.some((re) => re.test(p));

const WINDOWS_DEVICE = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;
const REF_FORBIDDEN = /[\x00-\x20\x7f~^:?*[\\"<>|]/;

/** Why `name` can't name a branch, tag or carried ref, or null when it can:
 *  git's own rules (check-ref-format), plus what Windows and macOS refuse in a
 *  file name, since each ref is a file under refs/. */
function refNameProblem(name) {
  if (typeof name !== "string" || name.length === 0) return "A name is needed.";
  if (name.length > 100) return "Use a name of 100 characters or fewer.";
  if (REF_FORBIDDEN.test(name)) return 'A name can\'t hold spaces or any of ~ ^ : ? * [ \\ " < > |.';
  if (name.includes("..") || name.includes("@{") || name === "@") return "A name can't hold '..' or '@{'.";
  if (name.startsWith("/") || name.endsWith("/") || name.includes("//")) return "A name can't start or end with '/' or hold '//'.";
  for (const part of name.split("/")) {
    if (part.startsWith(".") || part.endsWith(".") || part.endsWith(".lock")) return "No part of a name may start or end with '.' or end with '.lock'.";
    if (WINDOWS_DEVICE.test(part)) return `"${part}" is a name Windows keeps for itself.`;
  }
  if (name.startsWith("-")) return "A name can't start with '-'.";
  return null;
}

/** Names compared as a case-folding file system compares them: two refs that
 *  differ only by case are one file on Windows and macOS. */
const sameRefName = (a, b) => a.toLowerCase() === b.toLowerCase();

module.exports = { isMirrorPath, refNameProblem, sameRefName };
