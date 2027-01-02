// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Changes to a project's catalogue made outside this process: another
// `safelight` command, or the app. The folder is watched rather than the file,
// since a save may replace the file and a watch on it would end there.

import { statSync, watch as watchFolder } from "node:fs";
import path from "node:path";

const CATALOG_FILE = "catalog.json";
const DEBOUNCE_MS = 150;
// macOS starts a watch on a thread of its own and says nothing of what changed before
// it ran, nor when it does run: the catalogue is looked at once more by then.
const WATCH_STARTED_MS = 1_000;

/** Calls `onEvent` with the name of each file that changed in `dir` (null when the platform doesn't say). */
export type Watch = (dir: string, onEvent: (file: string | null) => void) => { close(): void };

const nodeWatch: Watch = (dir, onEvent) => {
  const watcher = watchFolder(dir, (_event, file) => onEvent(file === null ? null : String(file)));
  // A folder that goes away, or a platform that can't watch, leaves the view as it is.
  watcher.on("error", () => {});
  return watcher;
};

/** The catalogue's time and size, taken before anything else can run. */
function stampOf(workingDir: string): string | null {
  try {
    const info = statSync(path.join(workingDir, CATALOG_FILE));
    return `${info.mtimeMs}:${info.size}`;
  } catch {
    return null;
  }
}

/** Calls `onChange` once a burst of changes to the catalogue in `workingDir` has settled. Returns the stop. */
export function watchCatalogue(
  workingDir: string,
  onChange: () => void,
  options: { debounceMs?: number; watch?: Watch } = {},
): () => void {
  const debounceMs = options.debounceMs ?? DEBOUNCE_MS;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;
  let told = stampOf(workingDir);
  const tell = () => {
    told = stampOf(workingDir);
    onChange();
  };
  let watcher: { close(): void } | null = null;
  try {
    watcher = (options.watch ?? nodeWatch)(workingDir, (file) => {
      if (stopped || (file !== null && file !== CATALOG_FILE)) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        if (!stopped) tell();
      }, debounceMs);
    });
  } catch {
    // No watch: in-process changes still show.
  }
  const late = setTimeout(() => {
    if (!timer && stampOf(workingDir) !== told) tell();
  }, WATCH_STARTED_MS);
  return () => {
    stopped = true;
    clearTimeout(late);
    if (timer) clearTimeout(timer);
    watcher?.close();
  };
}
