// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Puts a published release of an extension in the copies that come with Safelight:
//   node build-scripts/bundled-extensions/update.mjs anthonyreimche/<Repo> <version>
// or, to try a build that isn't published, the zip on disk (never commit that):
//   node build-scripts/bundled-extensions/update.mjs <file.zip>

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "./bundled.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

async function published(repo, version) {
  const tag = `v${version.replace(/^v/, "")}`;
  const get = async (url, accept) => {
    const response = await fetch(url, { headers: { Accept: accept }, signal: AbortSignal.timeout(120_000) });
    if (!response.ok) throw new Error(`${url} answered ${response.status}`);
    return response;
  };
  const release = await (await get(`https://api.github.com/repos/${repo}/releases/tags/${tag}`, "application/vnd.github+json")).json();
  const zips = release.assets.filter((a) => a.name.endsWith(".zip"));
  if (zips.length !== 1) throw new Error(`${repo} ${tag} has ${zips.length} zips; one was expected`);
  const zip = await (await get(zips[0].browser_download_url, "application/octet-stream")).arrayBuffer();
  return { zip: Buffer.from(zip), tag, asset: zips[0].name };
}

const [from, version] = process.argv.slice(2);
if (!from || (!from.endsWith(".zip") && !version)) {
  console.error("Usage: update.mjs <owner/repo> <version>, or update.mjs <file.zip>");
  process.exit(1);
}
const { zip, tag, asset } = from.endsWith(".zip")
  ? { zip: readFileSync(from), tag: "unpublished", asset: path.basename(from) }
  : await published(from, version);
const { manifest, files } = bundle(ROOT, zip, { tag, asset });
console.log(`${manifest.name} ${manifest.version} (${tag}) now comes with Safelight: ${Object.keys(files).length} files.`);
