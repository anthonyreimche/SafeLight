// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { ColorLabel } from "@/catalog/types";
import { useT, type CoreKey } from "@/i18n";
import { useColourLabelNames } from "@/state/accessibility";

interface LabelLook {
  nameKey: CoreKey;
  shortKey: CoreKey;
  strip: string;
  tint: string;
}

const LABELS: Record<Exclude<ColorLabel, "none">, LabelLook> = {
  red: { nameKey: "label.red", shortKey: "label.red.short", strip: "bg-label-red", tint: "bg-label-red/20" },
  yellow: { nameKey: "label.yellow", shortKey: "label.yellow.short", strip: "bg-label-yellow", tint: "bg-label-yellow/20" },
  green: { nameKey: "label.green", shortKey: "label.green.short", strip: "bg-label-green", tint: "bg-label-green/20" },
  blue: { nameKey: "label.blue", shortKey: "label.blue.short", strip: "bg-label-blue", tint: "bg-label-blue/20" },
  purple: { nameKey: "label.purple", shortKey: "label.purple.short", strip: "bg-label-purple", tint: "bg-label-purple/20" },
};

/** How the Library's grid and list show a photo's colour label: the colour
 *  classes of its strip and of the faint wash behind the photo, and its title,
 *  which names the label for a tooltip and a screen reader, since red and green
 *  look alike to many people. `name` is the word to write on the photo, and its
 *  short form for a narrow thumbnail, null unless Preferences ▸ Accessibility ▸
 *  Colour label names is on. Null for a photo with no label, or with one a
 *  catalogue file holds that Safelight doesn't have. */
export function useColourLabel(
  label: ColorLabel,
): { strip: string; tint: string; title: string; name: { full: string; short: string } | null } | null {
  const t = useT();
  const showName = useColourLabelNames();
  const shown = label === "none" ? undefined : LABELS[label];
  if (!shown) return null;
  const full = t(shown.nameKey);
  return {
    strip: shown.strip,
    tint: shown.tint,
    title: t("label.title", { name: full }),
    name: showName ? { full, short: t(shown.shortKey) } : null,
  };
}
