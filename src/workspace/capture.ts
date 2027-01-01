// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The versions this window runs, as a workspace's lock records them.

import type { ExtensionManifest, LockedExtension } from "@/extensions/types";
import { extensionKinds } from "@/extensions/extension-kinds";
import { useRunningPlugins } from "@/extensions/running-plugins";
import { listExtensions } from "@/extensions/bundled";
import { lockedManifests } from "./locked-copies";
import { versionsFrom } from "./record";

export async function captureWorkspaceVersions(): Promise<Record<string, LockedExtension>> {
  let installed: ExtensionManifest[] = [];
  try {
    installed = await listExtensions();
  } catch {}
  const locked = lockedManifests();
  const running = useRunningPlugins.getState().instances.map((instance) => ({
    instance,
    manifest:
      (instance.source === "locked" ? locked[instance.id] : undefined) ??
      installed.find((m) => m.id === instance.id) ??
      null,
  }));
  return versionsFrom(running, extensionKinds());
}
