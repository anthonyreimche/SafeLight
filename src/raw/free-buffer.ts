// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

/** From here a buffer nothing needs is worth giving back rather than leaving to
 *  the garbage collector. */
export const LARGE_BUFFER_BYTES = 16 * 2 ** 20;

/** Give a buffer's memory back now; every view of it is empty from here on. The
 *  garbage collector would, but not before the thread allocates again, and a
 *  worker that goes idle after a scan holds on to more than a gigabyte. It is
 *  sent to a port already closed, which drops it: ArrayBuffer.transfer(0) empties
 *  it as well, but Chromium keeps the memory of one that a File, a texture upload
 *  or a message has touched. */
export function freeBuffer(buffer: ArrayBufferLike): void {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength === 0) return;
  const { port1, port2 } = new MessageChannel();
  port2.close();
  port1.postMessage(null, [buffer]);
  port1.close();
}
