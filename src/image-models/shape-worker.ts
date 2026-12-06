// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Edge and Feather off the window's thread (shape-client.ts).

import { shapeMask, type Raster } from "./shape";
import type { MaskShape } from "@/extensions/api/image-models";

export interface ShapeJob extends Raster {
  id: number;
  shape: MaskShape;
}

export type ShapeReply = { id: number; coverage: Uint8Array } | { id: number; error: string };

onmessage = ({ data }: MessageEvent<ShapeJob>) => {
  const { id, width, height, data: mask, shape } = data;
  try {
    const coverage = shapeMask({ width, height, data: mask }, shape);
    postMessage({ id, coverage } satisfies ShapeReply, { transfer: [coverage.buffer] });
  } catch (e) {
    postMessage({ id, error: e instanceof Error ? e.message : String(e) } satisfies ShapeReply);
  }
};
