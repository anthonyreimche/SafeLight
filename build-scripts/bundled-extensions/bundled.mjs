// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The extensions that come with Safelight (src/extensions/bundled.ts): each is a
// release's zip unpacked under public/bundled-extensions/<id>/, and recorded in
// src/extensions/bundled-extensions.json with the zip's checksum and each file's.
// Used by update.mjs beside it, and by the test that holds the folder to its record.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const { unzip } = require("../../electron/unzip.cjs");
const { validManifest } = require("../../electron/extension-origins.cjs");

const recordFile = (root) => path.join(root, "src/extensions/bundled-extensions.json");
const foldersIn = (root) => path.join(root, "public/bundled-extensions");
const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const byName = ([a], [b]) => (a < b ? -1 : 1);

export const readRecord = (root) =>
  existsSync(recordFile(root)) ? JSON.parse(readFileSync(recordFile(root), "utf8")).extensions : [];

/** The files of a release zip, with a single folder around them left out. */
function filesOf(zip) {
  const files = unzip(zip);
  const manifests = files.map((f) => f.name).filter((name) => /^(?:[^/]+\/)?safelight\.json$/.test(name));
  if (manifests.length !== 1) throw new Error("the zip holds no safelight.json at its top");
  const around = manifests[0].slice(0, -"safelight.json".length);
  return files
    .filter((f) => f.name.startsWith(around))
    .map((f) => ({ name: f.name.slice(around.length), data: f.data }));
}

/** Replace the bundled copy of the extension in `zip`, the asset named `asset` of
 *  release `tag`, under `root`. Answers its record. */
export function bundle(root, zip, { tag, asset }) {
  const files = filesOf(zip);
  const manifest = JSON.parse(files.find((f) => f.name === "safelight.json").data.toString("utf8"));
  if (!validManifest(manifest)) throw new Error("its safelight.json isn't one Safelight takes");
  if (!files.some((f) => f.name === manifest.main)) throw new Error(`the zip holds no ${manifest.main}`);
  const folder = path.join(foldersIn(root), manifest.id);
  for (const { name } of files) {
    const inside = path.relative(folder, path.join(folder, name));
    if (inside.startsWith("..") || path.isAbsolute(inside)) throw new Error(`the zip writes outside its folder: ${name}`);
  }
  rmSync(folder, { recursive: true, force: true });
  for (const { name, data } of files) {
    mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
    writeFileSync(path.join(folder, name), data);
  }
  const entry = {
    manifest,
    release: { tag, asset, sha256: sha256(zip) },
    files: Object.fromEntries(files.map((f) => [f.name, sha256(f.data)]).sort(byName)),
  };
  const others = readRecord(root).filter((e) => e.manifest.id !== manifest.id);
  const extensions = [...others, entry].sort((a, b) => (a.manifest.id < b.manifest.id ? -1 : 1));
  writeFileSync(recordFile(root), `${JSON.stringify({ extensions }, null, 2)}\n`);
  return entry;
}

function filesUnder(folder) {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => path.relative(folder, path.join(e.parentPath, e.name)).replaceAll("\\", "/"));
}

/** What differs between the bundled copies under `root` and their record. */
export function problems(root) {
  const record = readRecord(root);
  const folders = existsSync(foldersIn(root)) ? readdirSync(foldersIn(root)) : [];
  const found = folders.filter((id) => !record.some((e) => e.manifest.id === id)).map((id) => `${id} isn't recorded`);
  for (const { manifest, files } of record) {
    const folder = path.join(foldersIn(root), manifest.id);
    const present = filesUnder(folder);
    for (const name of present) if (!Object.hasOwn(files, name)) found.push(`${manifest.id}/${name} isn't in its release`);
    for (const [name, sum] of Object.entries(files)) {
      if (!present.includes(name)) found.push(`${manifest.id}/${name} is missing`);
      else if (sha256(readFileSync(path.join(folder, name))) !== sum) found.push(`${manifest.id}/${name} isn't the release's`);
    }
  }
  return found;
}
