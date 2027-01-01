// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Dedicated worker for an extension decoder's pixels (pixel-job.ts). One request
// per message, the reply and its buffers sent straight back; pixel-bridge.ts gives
// each worker one request at a time.

import { answerPixelRequest, type PixelRequest } from "./pixel-job";

self.onmessage = (e: MessageEvent<PixelRequest>) => {
  void answerPixelRequest(e.data).then(({ reply, transfer }) => self.postMessage(reply, { transfer }));
};
