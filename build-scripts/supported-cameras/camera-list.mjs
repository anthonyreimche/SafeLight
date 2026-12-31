// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// LibRaw's camera list as the bundled decoder has it. LibRaw keeps the list in
// its source (src/tables/cameralist.cpp) and leaves some cameras out unless a
// build option is on; nothing in the app asks for the list, so the linker drops
// it from libraw.wasm. The options are read from the .wasm, and the list from
// the source of the same release.

import { createHash } from "node:crypto";

export const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

const holds = (wasm, text) => wasm.includes(Buffer.from(`${text}\0`, "latin1"));

// A string only the code behind the option uses. USE_GPRSDK isn't here: it needs
// Adobe's DNG SDK, which the decoder isn't built with.
const OPTION_MARKS = {
  USE_X3FTOOLS: "CAMMODEL",
  USE_6BY9RPI: "RP_imx477",
};

/** The LibRaw build options `wasm` was compiled with, of those the list asks about. */
export function buildOptions(wasm) {
  return Object.keys(OPTION_MARKS).filter((option) => holds(wasm, OPTION_MARKS[option]));
}

/** The lines of a C++ `source` that a build with `options` compiles. */
function compiledLines(source, options) {
  const open = [];
  return source.split(/\r?\n/).filter((line) => {
    const [, directive, name] = /^\s*#\s*(ifdef|ifndef|if|else|elif|endif)\b\s*(\w*)/.exec(line) ?? [];
    if (directive === "ifdef") open.push(options.includes(name));
    else if (directive === "ifndef") open.push(!options.includes(name));
    else if (directive === "else" && open.length) open.push(!open.pop());
    else if (directive === "endif") open.pop();
    else if (directive) throw new Error(`can't tell whether this is compiled: ${line.trim()}`);
    return !directive && open.every(Boolean);
  });
}

const unquote = (literal) => literal.replace(/\\(.)/g, "$1");

/** The names in LibRaw's cameralist.cpp for a build with `options`. */
export function cameraNames(source, options) {
  return compiledLines(source, options).flatMap((line) => {
    const name = /^\s*"((?:[^"\\]|\\.)+)"\s*,/.exec(line)?.[1];
    return name ? [unquote(name)] : [];
  });
}

/** The models in LibRaw's colour table (colordata.cpp) that `wasm` doesn't hold:
 *  none when it was built from that release's source. */
export function modelsMissing(wasm, source, options) {
  return compiledLines(source, options).flatMap((line) => {
    const model = /^\s*\{\s*LIBRAW_CAMERAMAKER_\w+\s*,\s*"((?:[^"\\]|\\.)+)"/.exec(line)?.[1];
    return model && !holds(wasm, unquote(model)) ? [unquote(model)] : [];
  });
}
