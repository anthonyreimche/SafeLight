// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The release zips a layouts file carries, so a locked workspace opens on a
// computer without those releases. One zip per call, each checked by main
// against the hash its lock recorded. A zip from a file is never trusted as
// its repo's: the workspace lock treats it as unreviewed (plugin-locked.cjs).

import type { ExtensionFile } from "@/extensions/types";
import { useUserLayouts, workspaceLock } from "@/extensions/dock";
import { moduleEntry } from "@/extensions/registry";
import { privilegedPlugins } from "@/native/privileged";
import { trackDownload } from "@/state/downloads";

const CHUNK = 0x8000;

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += CHUNK) binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** The release zip of the version a saved layout's lock recorded for
 *  `extensionId`, from Safelight's cache or the release itself. */
export async function workspaceExtensionFile(layoutId: string, extensionId: string): Promise<ExtensionFile> {
  const lock = workspaceLock(moduleEntry(useUserLayouts.getState().layouts, layoutId));
  const entry = Object.hasOwn(lock.extensions, extensionId) ? lock.extensions[extensionId] : undefined;
  if (!entry) throw new Error(`"${layoutId}" records no version of ${extensionId}`);
  if (!entry.sha256) throw new Error(`${entry.name} ${entry.version} has no fixed file to carry.`);
  const bridge = privilegedPlugins()?.locked;
  if (!bridge) throw new Error("Requires the desktop app.");
  const zip = await trackDownload(
    extensionId,
    bridge.zip({ id: extensionId, version: entry.version, repo: entry.repo, sha256: entry.sha256 }),
  );
  return { id: extensionId, version: entry.version, sha256: entry.sha256, zip: toBase64(zip) };
}

/** Keep a zip a layouts file carried, for the first switch to its workspace.
 *  Refused unless its bytes hash to `sha256`. Nothing is installed or run. */
export async function storeWorkspaceExtensionFile(
  file: Pick<ExtensionFile, "sha256" | "zip">,
): Promise<{ added: boolean }> {
  const bridge = privilegedPlugins()?.locked;
  if (!bridge) throw new Error("Requires the desktop app.");
  if (typeof file?.sha256 !== "string" || typeof file.zip !== "string") throw new Error("Bad extension file");
  return bridge.storeZip(file.sha256.toLowerCase(), fromBase64(file.zip));
}
