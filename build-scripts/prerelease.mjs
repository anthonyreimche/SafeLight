// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Steps of a pre-release build of the week branch (.github/workflows/prerelease.yml):
//   node build-scripts/prerelease.mjs next <branch>       prints the version to build, such as
//                                                         3.4.0-beta.2; git tags are read from stdin
//   node build-scripts/prerelease.mjs set <version>       writes it into package.json, for the build only
//   node build-scripts/prerelease.mjs notes <version>     prints the release page's text

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { unreleasedNotes } from "./changelog.mjs";

const WEEK = /^week\/v(\d+)\.(\d+)\.(\d+)$/;
const FULL = /^v(\d+)\.(\d+)\.(\d+)$/;

const newerOrSame = (a, b) => {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return true;
};

/** The version of the next pre-release of the week `branch` works on, given every
 *  tag there is. */
export function nextPrerelease(branch, tags) {
  const week = WEEK.exec(branch)?.slice(1).map(Number);
  if (!week) throw new Error(`Run this on a week branch (week/vX.Y.Z), not ${branch}.`);
  const shipped = tags.find((tag) => {
    const full = FULL.exec(tag)?.slice(1).map(Number);
    return full && newerOrSame(full, week);
  });
  if (shipped) throw new Error(`${shipped} is already released, so nobody would be offered a pre-release of v${week.join(".")}.`);
  const prefix = `v${week.join(".")}-beta.`;
  const numbers = tags.filter((tag) => tag.startsWith(prefix)).map((tag) => Number(tag.slice(prefix.length)) || 0);
  return `${week.join(".")}-beta.${Math.max(0, ...numbers) + 1}`;
}

/** package.json with its own version changed and nothing else. */
export const withVersion = (source, version) =>
  source.replace(/^( {2}"version": )"[^"]*"/m, (_line, key) => `${key}"${version}"`);

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const notes = (version) =>
  [
    `A test build of the coming Safelight ${version.replace(/-.*/, "")}. It may have bugs. Safelight offers it only to people who chose **All releases** in **Preferences ▸ Updates**; choose **Stable only** there to go back to the latest full release.`,
    unreleasedNotes(readFileSync(path.join(ROOT, "docs", "user", "changelog.md"), "utf8")),
  ].join("\n\n");

const run = () => {
  const [command, value] = process.argv.slice(2);
  if (command === "next" && value) {
    console.log(nextPrerelease(value, readFileSync(0, "utf8").split(/\s+/).filter(Boolean)));
  } else if (command === "set" && value) {
    const file = path.join(ROOT, "package.json");
    writeFileSync(file, withVersion(readFileSync(file, "utf8"), value));
  } else if (command === "notes" && value) {
    console.log(notes(value));
  } else {
    throw new Error("Usage: prerelease.mjs next <branch> | set <version> | notes <version>");
  }
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    run();
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(1);
  }
}
