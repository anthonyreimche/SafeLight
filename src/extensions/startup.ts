// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { create } from "zustand";
import { useRunningPlugins } from "./running-plugins";

// Whether the installed extensions are still starting. A leaf module, so an
// export can wait for them without importing the loader.

/** False until the first pass over installed plugins has finished (or was
 *  skipped: no bridge). A detached window shows a "waiting" placeholder for a
 *  registered module until then, and "unavailable" after. */
export const useExternalPluginsSettled = create<{ settled: boolean }>(() => ({
  settled: false,
}));

let start: Promise<unknown> | null = null;

/** The loader's: `pass` is this window's first pass over the installed extensions. */
export function noteExtensionsStarting(pass: Promise<unknown> | null): void {
  start = pass;
}

/** How long a render waits for the extensions: launch takes a second or two,
 *  and one that hangs as it starts would hold every render after it. */
export const EXTENSIONS_START_WAIT_MS = 30_000;

/** For a render whose result is kept, a file or a stored preview: drawn while
 *  extensions are still starting it would lack the effects of those yet to
 *  register. Null once they have started, in a window that starts none, and for
 *  a render begun by an extension (`startedBy`) still starting itself, whose
 *  start may be waiting for it; otherwise whether they started in time. */
export function extensionsStarting(startedBy?: string): Promise<boolean> | null {
  if (start === null || useExternalPluginsSettled.getState().settled) return null;
  if (startedBy !== undefined && !useRunningPlugins.getState().instances.some(({ id }) => id === startedBy)) return null;
  const started = start.then(
    () => true,
    () => true,
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), EXTENSIONS_START_WAIT_MS);
  });
  return Promise.race([started, late]).finally(() => clearTimeout(timer));
}
