// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Help on whatever the pointer is over (the app.help shortcut). The pointer's
// last target is resolved up to the dock panel holding it, then to a help page:
// the one the panel declares, else the README of the repository its extension
// came from, else the user guide.

import { useRegistry, type RegisteredPanel } from "@/extensions/registry";
import { officialExtension } from "@/extensions/official-extensions";
import { repoFor, updateRepoFor } from "@/extensions/sources";
import type { ExtensionManifest } from "@/extensions/types";
import { openUrl } from "@/update/update-checker";

export const USER_GUIDE_URL =
  "https://github.com/anthonyreimche/SafeLight/blob/main/docs/user/user-guide.md";

const HTTP_URL = /^https?:\/\//i;

let pointerTarget: EventTarget | null = null;

/** Remembers what the pointer is over, since a key press carries no position.
 *  Returns the function that stops listening. */
export function trackPointer(): () => void {
  const over = (e: Event) => {
    pointerTarget = e.target;
  };
  window.addEventListener("pointerover", over, true);
  return () => window.removeEventListener("pointerover", over, true);
}

function readmeUrl(extensionId: string, installed: readonly ExtensionManifest[]): string | null {
  const manifest = installed.find((m) => m.id === extensionId);
  const repo = (manifest && (updateRepoFor(manifest) ?? repoFor(manifest))) ?? officialExtension(extensionId)?.repo;
  return repo ? `https://github.com/${repo.toLowerCase()}#readme` : null;
}

/** `installed` is the extensions on disk, which is where a dev-folder or
 *  imported extension declares its repository. */
export function helpUrlFor(
  target: EventTarget | null,
  panels: Record<string, RegisteredPanel>,
  installed: readonly ExtensionManifest[] = [],
): string {
  const host = target instanceof Element ? target.closest("[data-dock-panel]") : null;
  const panel = host instanceof HTMLElement ? panels[host.dataset.dockPanel ?? ""] : undefined;
  if (!panel) return USER_GUIDE_URL;
  if (panel.help && HTTP_URL.test(panel.help)) return panel.help;
  return readmeUrl(panel.extensionId, installed) ?? USER_GUIDE_URL;
}

export async function openHelp(panels: Record<string, RegisteredPanel> = useRegistry.getState().panels): Promise<void> {
  const target = pointerTarget;
  let installed: ExtensionManifest[] = [];
  try {
    installed = (await window.safelightNative?.plugins.list()) ?? [];
  } catch {}
  openUrl(helpUrlFor(target, panels, installed));
}
