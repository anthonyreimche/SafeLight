// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

const AT_ONCE = 4 * 1024 * 1024;
const ID = /"([0-9a-f]{32})"/g;
/** What a piece may end with of an id the next one holds the rest of. */
const CUT = 33;

/** Which of `ids` (32 hex digits each) JSON file `file` holds as strings. Read a
 *  piece at a time, as a catalogue can take hundreds of MB, damaged or not. */
export async function idsInFile(file: Blob, ids: ReadonlySet<string>, atOnce = AT_ONCE): Promise<Set<string>> {
  const found = new Set<string>();
  const ascii = new TextDecoder("latin1");
  let before = "";
  for (let at = 0; at < file.size && found.size < ids.size; at += atOnce) {
    const text = before + ascii.decode(await file.slice(at, at + atOnce).arrayBuffer());
    for (const [, id] of text.matchAll(ID)) if (ids.has(id)) found.add(id);
    before = text.slice(-CUT);
  }
  return found;
}
