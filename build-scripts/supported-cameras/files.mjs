// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "../..");

const DECODER = path.join(REPO, "public/bundled-extensions/safelight.libraw/dist");
/** The LibRaw in the decoder that comes with Safelight, in a folder named by its version. */
const LIBRAW = path.join(DECODER, readdirSync(DECODER).find((name) => name.startsWith("libraw-")) ?? "libraw");
export const WASM = path.join(LIBRAW, "libraw.wasm");
export const CAMERAS = path.join(HERE, "cameras.json");
export const TRIED = path.join(HERE, "tried.json");
export const DOCS_PAGE = path.join(REPO, "docs/user/supported-cameras.md");
export const SITE_PAGE = path.join(REPO, "site/cameras.html");
/** The same list as data, for the search on the website's first page. */
export const SITE_DATA = path.join(REPO, "site/cameras.js");
/** Where the LibRaw that comes with Safelight says its version. */
export const BUILD = path.join(LIBRAW, "build.json");

export async function download(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.text();
}
