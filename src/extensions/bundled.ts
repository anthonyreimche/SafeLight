// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The extensions that come with Safelight, so a photo opens on a computer that
// never went online: a published release of each, unpacked under
// public/bundled-extensions/<id>/ by build-scripts/bundle-extension.mjs, which
// writes the list too. Such a copy runs only while no version of the extension is
// installed, or when the installed one can't start (loader.ts).

import list from "./bundled-extensions.json";
import type { ExtensionManifest } from "./types";

export interface BundledExtension {
  manifest: ExtensionManifest;
  /** The release its files are from. */
  release?: { tag: string; asset: string; sha256: string };
}

// Recorded as installed from its release, so a workspace that keeps versions can
// fetch the same one on another computer.
const BUNDLED: readonly ExtensionManifest[] = (list.extensions as readonly BundledExtension[]).map(
  ({ manifest, release }) =>
    release && manifest.repository
      ? { ...manifest, installedFrom: { repo: manifest.repository.toLowerCase(), ...release, ref: null } }
      : manifest,
);

export const bundledManifest = (id: string): ExtensionManifest | undefined => BUNDLED.find((m) => m.id === id);

/** Whether `manifest` is a bundled copy's own record, not an installed version's. */
export const isBundledCopy = (manifest: Pick<ExtensionManifest, "id">): boolean => BUNDLED.some((m) => m === manifest);

/** `installed` after the bundled copies of extensions not among them. */
export function withBundled(installed: readonly ExtensionManifest[]): ExtensionManifest[] {
  const ids = new Set(installed.map((m) => m.id));
  return [...BUNDLED.filter((m) => !ids.has(m.id)), ...installed];
}

/** The extensions this computer has: the installed ones, and the bundled copy of
 *  any other. Rejects when the installed ones can't be listed. */
export async function listExtensions(): Promise<ExtensionManifest[]> {
  return withBundled((await window.safelightNative?.plugins.list()) ?? []);
}
