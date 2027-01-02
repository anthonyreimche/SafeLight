// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What an extension's page needs to know about its README before showing it.

/** The README without the heading it starts with, which repeats the name. */
export const withoutTitle = (readme: string): string => readme.replace(/^\s*# [^\n]*\n*/, "");

/** Whether the README has a picture of its own. Badges are drawn as SVG. */
export const hasPictures = (readme: string): boolean =>
  /!\[[^\]]*\]\([^)\s]+\.(?:png|jpe?g|gif|webp|avif)\b[^)]*\)/i.test(readme.replace(/^(```|~~~)[\s\S]*?^\1/gm, ""));
