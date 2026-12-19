// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The name-template tokens as a palette shows them: core keeps NAME_TOKENS in
// English (the CLI and saved templates use it), and hands extensions the group
// names and labels in the app's language.

import { NAME_TOKENS } from "@/catalog/naming";
import type { CoreKey, Translate } from ".";

export const NAME_TOKEN_GROUP_KEYS: Readonly<Record<string, CoreKey>> = {
  Naming: "naming.group.naming",
  "Capture date": "naming.group.capture",
  "Camera & EXIF": "naming.group.camera",
};

/** Keyed by the token's text, which never changes with the language. */
export const NAME_TOKEN_LABEL_KEYS: Readonly<Record<string, CoreKey>> = {
  "{name}": "naming.name",
  "{seq}": "naming.seq",
  "{seq:4}": "naming.seq4",
  "{letter}": "naming.letter",
  "{LETTER}": "naming.letterCaps",
  "{folder}": "naming.folder",
  "{ext}": "naming.ext",
  "{yyyy}": "naming.year4",
  "{yy}": "naming.year2",
  "{mon}": "naming.month",
  "{day}": "naming.day",
  "{hour}": "naming.hour",
  "{min}": "naming.minute",
  "{sec}": "naming.second",
  "{subsec}": "naming.subsec",
  "{date}": "naming.date",
  "{time}": "naming.time",
  "{make}": "naming.make",
  "{model}": "naming.model",
  "{lens}": "naming.lens",
  "{iso}": "naming.iso",
  "{fnum}": "naming.aperture",
  "{shutter}": "naming.shutter",
  "{focal}": "naming.focal",
};

/** NAME_TOKENS with each group name and label as `t` shows it; a group or
 *  token without a key keeps its English. */
export function nameTokensIn(t: Translate): typeof NAME_TOKENS {
  const shown = (key: CoreKey | undefined, english: string) => (key ? t(key) : english);
  return NAME_TOKENS.map((g) => ({
    group: shown(NAME_TOKEN_GROUP_KEYS[g.group], g.group),
    tokens: g.tokens.map((token) => ({ ...token, label: shown(NAME_TOKEN_LABEL_KEYS[token.insert], token.label) })),
  }));
}
