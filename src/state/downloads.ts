// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What Safelight is downloading: a release of its own, an extension, or a file
// an extension asked for. Each place that starts a download reports it here, so
// the Extensions button can show that one is running.

import { create } from "zustand";

/** One entry per download under way, naming what it is for. */
export const useDownloads = create<{ running: readonly string[] }>(() => ({ running: [] }));

/** Count `work` as a download of `what` until it settles. Returns `work` itself. */
export function trackDownload<T>(what: string, work: Promise<T>): Promise<T> {
  useDownloads.setState(({ running }) => ({ running: [...running, what] }));
  const end = () =>
    useDownloads.setState(({ running }) => ({ running: running.toSpliced(running.indexOf(what), 1) }));
  work.then(end, end);
  return work;
}
