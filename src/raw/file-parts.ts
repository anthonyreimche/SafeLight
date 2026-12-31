// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

/** A file whose parts are read when they are asked for, as a Blob's are: what a
 *  reader of metadata takes that may lie anywhere in the file. */
export interface FileParts {
  readonly size: number;
  slice(start: number, end: number): Pick<Blob, "arrayBuffer">;
}

/** A file whose first bytes, `head.data`, are read already; `read` gives bytes
 *  `[start, end)` of the rest. */
export function filePartsOf(
  head: { data: Uint8Array<ArrayBuffer>; size: number },
  read: (start: number, end: number) => Promise<Uint8Array>,
): FileParts {
  const { data, size } = head;
  return {
    size,
    slice: (start, end) => ({
      arrayBuffer: async () => {
        const to = Math.min(end, size);
        return (to <= data.length ? data.slice(start, to) : new Uint8Array(await read(start, to))).buffer;
      },
    }),
  };
}
