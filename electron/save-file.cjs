// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The save dialogue behind api.files.saveText/saveBytes (fs:saveFile). The name
// comes from an extension and only seeds the dialogue: the file goes where the
// person points it, so all the name must be is one segment every system takes.

const { say } = require("./language.cjs");

// In UTF-8 bytes, which ext4 and APFS cap at 255; the rest leaves room for the
// atomic writer's temporary suffix.
const MAX_NAME = 200;
// Windows refuses these as a name, with or without an extension.
const RESERVED = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i;
const EXTENSION = /\.([A-Za-z0-9]{1,16})$/;

/** @param {unknown} name */
function saveFileName(name) {
  const segment = String(name ?? "")
    .split(/[/\\]/)
    .filter((s) => s.trim() !== "")
    .pop() ?? "";
  let clean = segment
    .replace(/[<>:"|?*\u0000-\u001f\u007f]/g, "_")
    .replace(/^[\s.]+|[\s.]+$/g, "");
  if (clean === "") return "Untitled";
  if (RESERVED.test(clean)) clean = `_${clean}`;
  return Buffer.byteLength(clean) > MAX_NAME ? shortened(clean) : clean;
}

/** Cut the stem, whole characters only, until the name fits in MAX_NAME bytes.
 *  @param {string} name */
function shortened(name) {
  const ext = EXTENSION.exec(name)?.[0] ?? "";
  let room = MAX_NAME - ext.length;
  let stem = "";
  for (const ch of name.slice(0, name.length - ext.length)) {
    room -= Buffer.byteLength(ch);
    if (room < 0) break;
    stem += ch;
  }
  return stem + ext;
}

/** The dialogue's type list: the name's own extension, then every file.
 *  @param {string} name */
function saveFilters(name) {
  const ext = EXTENSION.exec(name)?.[1];
  if (!ext) return [];
  return [
    { name: say("files.ofType", { type: ext.toUpperCase() }), extensions: [ext.toLowerCase()] },
    { name: say("files.all"), extensions: ["*"] },
  ];
}

module.exports = { saveFileName, saveFilters };
