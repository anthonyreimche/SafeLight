// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What LibRaw has released since the version Safelight bundles.

import { cameraNames } from "./camera-list.mjs";

/** The file in LibRaw's repository at a release. */
export const libRawFile = (release, file) => `https://raw.githubusercontent.com/LibRaw/LibRaw/${release}/${file}`;
export const CAMERA_LIST = "src/tables/cameralist.cpp";
export const COLOUR_TABLE = "src/tables/colordata.cpp";

/** 0.21.5b is a second issue of 0.21.5. */
function compareReleases(a, b) {
  const parts = (release) => {
    const [, major, minor, patch, issue] = /^(\d+)\.(\d+)\.(\d+)([a-z]?)$/.exec(release) ?? [];
    return major === undefined ? null : [Number(major), Number(minor), Number(patch), issue ? issue.charCodeAt(0) : 0];
  };
  const [left, right] = [parts(a), parts(b)];
  if (!left || !right) return null;
  const i = left.findIndex((n, at) => n !== right[at]);
  return i < 0 ? 0 : left[i] - right[i];
}

/** GitHub's `releases` of LibRaw that came after `bundled`, newest first. */
export function newerReleases(releases, bundled) {
  return releases
    .filter((r) => !r.draft && !r.prerelease && compareReleases(r.tag_name, bundled) > 0)
    .map((r) => ({ release: r.tag_name, date: r.published_at.slice(0, 10) }))
    .sort((a, b) => compareReleases(b.release, a.release));
}

/** The LibRaw release LibRaw-Wasm's build script takes, or null. */
export function wrapperRelease(buildScript) {
  return /git clone --branch (\S+)[^\n]*\/LibRaw\.git/.exec(buildScript)?.[1] ?? null;
}

/** The report for a person: what is newer, what it adds, and what to do. */
export function report({ libraw, cameras }, newer, { source, options, wrapper }) {
  if (newer.length === 0) return `Safelight's LibRaw ${libraw} is the latest release.`;
  const known = new Set(cameras);
  const added = cameraNames(source, options).filter((camera) => !known.has(camera));
  const latest = newer[0].release;
  return [
    `Safelight bundles LibRaw ${libraw}. Released since:`,
    ...newer.map((r) => `  ${r.release}  ${r.date}  https://github.com/LibRaw/LibRaw/releases/tag/${r.release}`),
    added.length ? `New names in ${latest}'s camera list (${added.length}):` : `${latest} lists no new cameras. Its changelog says what it fixes.`,
    ...added.map((camera) => `  ${camera}`),
    wrapper === null
      ? "LibRaw-Wasm's build script no longer says which LibRaw it takes: look at it."
      : `LibRaw-Wasm builds LibRaw ${wrapper}.`,
    "How to take one in: docs/dev/libraw-updates.md",
  ].join("\n");
}
