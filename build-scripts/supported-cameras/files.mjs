// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "../..");

export const WASM = path.join(REPO, "src/raw/vendor/libraw-wasm/libraw.wasm");
export const CAMERAS = path.join(HERE, "cameras.json");
export const TRIED = path.join(HERE, "tried.json");
export const DOCS_PAGE = path.join(REPO, "docs/user/supported-cameras.md");
export const SITE_PAGE = path.join(REPO, "site/cameras.html");
/** The other places the bundled LibRaw's version is written, and how. */
export const versionNotes = (libraw) =>
  [
    ["docs/dev/architecture.md", `LibRaw ${libraw}`],
    ["src/raw/vendor/libraw-wasm/PATCHES.md", `LibRaw ${libraw}`],
    ["src/catalog/official-decoders.ts", `unnamedVersion: "${libraw}+`],
    ["vite.config.ts", `libraw ${libraw}`],
  ].map(([file, note]) => ({ file: path.join(REPO, file), note }));

export async function download(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.text();
}
