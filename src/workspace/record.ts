// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What a workspace's lock records on Update: every installed extension running
// in this window, at the version running, with where Safelight installed it
// from. The repo and hash come only from what the installer wrote beside the
// files (`installedFrom`), never from the manifest or from storage any
// extension can write.

import type { ExtensionManifest, InstallOrigin, LockedExtension } from "@/extensions/types";
import type { ExtensionKind } from "@/extensions/extension-kinds";
import type { RunningInstance } from "@/extensions/running-plugins";

/** A running copy and the manifest it started from. A locked copy's manifest
 *  carries the origin Safelight recorded for its folder. */
export interface RunningCopy {
  instance: Pick<RunningInstance, "id" | "source" | "version" | "name">;
  manifest: Pick<ExtensionManifest, "name" | "minAppVersion" | "installedFrom"> | null;
}

function fromOf(source: string, origin: InstallOrigin | undefined): LockedExtension["from"] {
  if (source === "dev") return "dev";
  if (!origin) return "release";
  if (origin.ref) return "branch";
  return origin.asset && origin.sha256 ? "release" : "source";
}

const kindOf = (kinds: Record<string, ExtensionKind>, id: string): LockedExtension["kind"] =>
  Object.hasOwn(kinds, id) ? kinds[id] : "unknown";

/** The lock entries for what is running. Built-ins are Safelight's own and
 *  travel with its version, so they are left out. */
export function versionsFrom(
  running: readonly RunningCopy[],
  kinds: Record<string, ExtensionKind>,
): Record<string, LockedExtension> {
  const out: Record<string, LockedExtension> = {};
  for (const { instance, manifest } of running) {
    if (instance.source === "builtin") continue;
    const origin = instance.source === "dev" ? undefined : manifest?.installedFrom;
    out[instance.id] = {
      version: instance.version,
      repo: origin?.repo ?? null,
      sha256: origin?.sha256 ?? null,
      from: fromOf(instance.source, origin),
      name: manifest?.name ?? instance.name,
      ...(manifest?.minAppVersion ? { minAppVersion: manifest.minAppVersion } : {}),
      kind: kindOf(kinds, instance.id),
    };
  }
  return out;
}

/** Whether a recorded entry can be fetched again: a release zip with a known
 *  repo and hash. */
export const canBringBack = (e: LockedExtension): boolean =>
  e.from === "release" && e.repo !== null && e.sha256 !== null;
