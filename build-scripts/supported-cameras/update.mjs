// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Writes the supported cameras pages:
//   node build-scripts/supported-cameras/update.mjs            after a change to tried.json or a page
//   node build-scripts/supported-cameras/update.mjs <release>  after libraw.wasm was replaced: the
//                                                              LibRaw release it was built from
// See docs/dev/libraw-updates.md.

import { readFileSync, writeFileSync } from "node:fs";
import process from "node:process";
import { buildOptions, cameraNames, modelsMissing, sha256 } from "./camera-list.mjs";
import { CAMERAS, DOCS_PAGE, SITE_DATA, SITE_PAGE, TRIED, WASM, download } from "./files.mjs";
import { docsPage, siteData, sitePage } from "./pages.mjs";
import { CAMERA_LIST, COLOUR_TABLE, libRawFile } from "./releases.mjs";

const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));

async function camerasOf(release, wasm) {
  const options = buildOptions(wasm);
  const missing = modelsMissing(wasm, await download(libRawFile(release, COLOUR_TABLE)), options);
  if (missing.length) {
    throw new Error(`libraw.wasm wasn't built from LibRaw ${release}: it doesn't know ${missing.slice(0, 5).join(", ")}`);
  }
  const cameras = cameraNames(await download(libRawFile(release, CAMERA_LIST)), options);
  return { libraw: release, wasm: sha256(wasm), cameras };
}

const [release] = process.argv.slice(2);
const wasm = readFileSync(WASM);
if (release) {
  writeFileSync(CAMERAS, `${JSON.stringify(await camerasOf(release, wasm), null, 2)}\n`);
} else if (readJson(CAMERAS).wasm !== sha256(wasm)) {
  throw new Error("libraw.wasm was replaced: say which LibRaw release it was built from");
}

const data = readJson(CAMERAS);
const tried = readJson(TRIED);
writeFileSync(DOCS_PAGE, docsPage(data, tried));
writeFileSync(SITE_PAGE, sitePage(readFileSync(SITE_PAGE, "utf8").replace(/\r\n/g, "\n"), data, tried));
writeFileSync(SITE_DATA, siteData(data, tried));
