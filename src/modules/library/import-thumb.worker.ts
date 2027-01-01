// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Import worker shell: one thumbnail task per message, one result back. The
// pool sends a single task at a time per worker, so responses need no ids.

import {
  runCodesTask,
  runThumbTask,
  type CodesTaskInput,
  type CodesTaskResult,
  type ThumbTaskInput,
  type ThumbTaskResult,
} from "./import-thumb-task";

const workerScope = self as unknown as {
  postMessage(msg: ThumbTaskResult | CodesTaskResult, transfer: Transferable[]): void;
};

self.onmessage = ({ data }: MessageEvent<ThumbTaskInput | CodesTaskInput>) => {
  const answer: Promise<ThumbTaskResult | CodesTaskResult> = "codes" in data ? runCodesTask(data) : runThumbTask(data);
  void answer
    .catch(() => ({ ok: false }) as const)
    .then((result) => workerScope.postMessage(result, "preview" in result ? [result.preview.bitmap] : []));
};
