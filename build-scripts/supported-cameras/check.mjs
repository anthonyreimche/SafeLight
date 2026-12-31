// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Says whether LibRaw has a release newer than the one Safelight bundles:
//   node build-scripts/supported-cameras/check.mjs
// Exit code 0: up to date. 1: a newer release. 2: couldn't find out.

import { readFileSync } from "node:fs";
import process from "node:process";
import { buildOptions } from "./camera-list.mjs";
import { CAMERAS, WASM, download } from "./files.mjs";
import { CAMERA_LIST, libRawFile, newerReleases, report, wrapperRelease } from "./releases.mjs";

const RELEASES = "https://api.github.com/repos/LibRaw/LibRaw/releases?per_page=30";
const WRAPPER_BUILD = "https://raw.githubusercontent.com/ybouane/LibRaw-Wasm/main/compileLibraw.sh";

try {
  const bundled = JSON.parse(readFileSync(CAMERAS, "utf8"));
  const newer = newerReleases(JSON.parse(await download(RELEASES)), bundled.libraw);
  const latest = newer[0] && {
    source: await download(libRawFile(newer[0].release, CAMERA_LIST)),
    options: buildOptions(readFileSync(WASM)),
    wrapper: wrapperRelease(await download(WRAPPER_BUILD)),
  };
  console.log(report(bundled, newer, latest ?? {}));
  process.exitCode = newer.length ? 1 : 0;
} catch (error) {
  console.error(`Couldn't find out: ${error.message}`);
  process.exitCode = 2;
}
