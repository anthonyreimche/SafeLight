// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Running out of memory over a large photo, told apart from a file that can't be
// read: the photo is fine, so nothing lesser is made of it in silence.

/** Thrown in place of an engine's own error, so that it is known by its type. */
export class OutOfMemoryError extends Error {
  constructor() {
    super("out of memory");
    this.name = "OutOfMemoryError";
  }
}

/** Whether `e` is a refused allocation: this module's error, or how the engine words
 *  one for a buffer, an ImageData, an
 *  ImageBitmap, a texture (webgl/renderer.ts) or an answer from another process. The RangeErrors a damaged
 *  file's lengths and offsets cause are worded otherwise. A worker that answers
 *  with the words alone (libraw's) is known by them too. */
export function isOutOfMemory(e: unknown): boolean {
  if (e instanceof OutOfMemoryError) return true;
  const message = e instanceof Error ? e.message : e;
  return typeof message === "string" && /allocation failed|out of (GPU )?memory|could not be allocated|unable to deserialize cloned data/i.test(message);
}
