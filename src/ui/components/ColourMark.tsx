// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A coloured marker: a colour label, a mixer's colour, a status. It is a thin
// ring in its colour, so a row of them puts little colour beside the photo,
// and fills only for the one that is chosen or on (#369). Handed to
// extensions as ui.ColourMark.

import type { ColourMarkProps } from "@/extensions/api/components";

export function ColourMark({ colour, filled = false, size = 10, title }: ColourMarkProps) {
  return (
    <span
      aria-hidden="true"
      title={title}
      className="inline-block shrink-0 rounded-full"
      style={{
        width: size,
        height: size,
        boxSizing: "border-box",
        borderWidth: 1.5,
        borderStyle: "solid",
        borderColor: colour,
        backgroundColor: filled ? colour : "transparent",
      }}
    />
  );
}
