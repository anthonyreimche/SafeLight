// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Notices when a project's folder that wasn't there (its drive was unplugged) is
// back. No system tells of it for every kind of drive and share, so it is asked for.

const ASK_EVERY_MS = 4000;

/** Whether a pointer button is held down: a slider or a brush stroke under way. */
const pressing = () => document.querySelector(":active") !== null;

/** Call `back` once, when `look` finds the folder and no drag is under way, with the
 *  path it is at: its drive may be back under another letter. Returns the stop. */
export function watchFolderReturn(look: () => Promise<string | null>, back: (path: string) => void): () => void {
  let asking = false;
  const timer = setInterval(() => {
    if (asking || pressing()) return;
    asking = true;
    void look()
      .catch(() => null)
      .then((path) => {
        asking = false;
        if (path === null || stopped || pressing()) return;
        stop();
        back(path);
      });
  }, ASK_EVERY_MS);
  let stopped = false;
  const stop = () => {
    stopped = true;
    clearInterval(timer);
  };
  return stop;
}
