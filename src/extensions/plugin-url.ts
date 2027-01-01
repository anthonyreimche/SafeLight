// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Where an extension's files are served from: /__plugins__/<id>/ is its folder,
// installed or in the Developer Tools dev folder (electron/app-protocol.cjs), and
// /bundled-extensions/<id>/ the copy that comes with Safelight, among the app's
// own files.
// The version is a cache-buster: the renderer caches a dynamic import() by
// URL, so without it an updated extension keeps the module imported at
// launch.

const BUNDLED = "bundled:";

/** The folder of the copy of `id` that comes with Safelight, as pluginFileUrl
 *  takes it. An extension's id holds no colon, so it is never one's own. */
export const bundledFolder = (id: string): string => BUNDLED + id;

export function pluginFileUrl(origin: string, folder: string, path: string, version?: string): string {
  const file = path
    .replace(/^\/+/, "")
    .split("/")
    .map(encodeURIComponent)
    .join("/");
  const query = version ? `?v=${encodeURIComponent(version)}` : "";
  const base = folder.startsWith(BUNDLED)
    ? `bundled-extensions/${folder.slice(BUNDLED.length)}`
    : `__plugins__/${folder}`;
  return `${origin}/${base}/${file}${query}`;
}
