// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

export default {
  "export.done": { one: "Exported {count} photo.", other: "Exported {count} photos." },
  "export.someFailed": "Exported {exported}; {failed} could not be exported.",
  "export.stopped.none": "Stopped: {reason}, before exporting any photos.",
  "export.stopped.after": { one: "Stopped: {reason}, after exporting {count} photo.", other: "Stopped: {reason}, after exporting {count} photos." },
  "export.cancelled.none": "Cancelled before exporting any photos.",
  "export.cancelled.after": { one: "Cancelled after exporting {count} photo.", other: "Cancelled after exporting {count} photos." },
  "export.as8Bit": "{count} exported as 8-bit (device can't render 16-bit).",
  "export.reducedPrecision": "{count} exported at reduced 16-bit precision (device can't render full precision).",
  "export.missing": { "=1": "{count} skipped: its original is missing.", other: "{count} skipped: their originals are missing." },
  "export.zipTooLarge": "ZIP exceeded 4 GiB; delivered as individual files.",
  "export.without.unnamed": "{count} exported without an extension's effect (it couldn't run on this graphics card).",
  "export.without.one.card": "{count} exported without {effect}'s effect (it couldn't run on this graphics card).",
  "export.without.one.crowded": "{count} exported without {effect}'s effect (it couldn't run with so many effects at once).",
  "export.without.one.size": "{count} exported without {effect}'s effect (it couldn't run at this export size).",
  "export.without.many.card": "{count} exported without the effects of {effects} (they couldn't run on this graphics card).",
  "export.without.many.crowded": "{count} exported without the effects of {effects} (they couldn't run with so many effects at once).",
  "export.without.many.size": "{count} exported without the effects of {effects} (they couldn't run at this export size).",
  "export.without.mixed": "{count} exported without the effects of {effects} ({why}).",
  "export.without.why.card": { one: "{effects} couldn't run on this graphics card", other: "{effects} couldn't run on this graphics card" },
  "export.without.why.crowded": { one: "{effects} couldn't run with so many effects at once", other: "{effects} couldn't run with so many effects at once" },
  "export.without.why.size": { one: "{effects} couldn't run at this export size", other: "{effects} couldn't run at this export size" },
  "export.without.whyGap": "; ",
  "export.starting": "Safelight's extensions are still starting. Try again in a moment.",
  "export.noGraphics": "This computer can't run Safelight's image engine.",
  "export.reason.graphicsReset": "the graphics driver reset",
  "export.reason.memory": "There isn't enough memory to export it at this size. Close other apps, or export it smaller.",
  "export.cut.one": "The export stopped at {name}, because Safelight had to reload.",
  "export.cut.many": "The export stopped at {name}, photo {at} of {total}, because Safelight had to reload.",
  "export.cut.why": "The computer may have run out of memory: close other apps, or export smaller, and try again.",
  "export.reason.render": "render failed",
} as const;
