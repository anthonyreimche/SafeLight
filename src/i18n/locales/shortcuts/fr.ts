// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "shortcuts.space": "Espace",
  "shortcuts.none": "Aucun",
  "shortcuts.field": "Raccourci pour {action}",
  "shortcuts.ofExtension": "{action} ({extension})",
  "shortcuts.conflict": "En conflit avec {actions}. Cliquez pour choisir d'autres touches.",
  "shortcuts.conflict.holder": "En conflit avec {actions}. Ces touches vont à {holder}. Cliquez pour choisir d'autres touches.",
  "shortcuts.rollWheel": "Tournez la molette…",
  "shortcuts.pressKeys": "Appuyez sur les touches…",
  "shortcuts.resetTo": "Rétablir {keys}",
  "shortcuts.choose": "Choisir les touches",
  "shortcuts.clash.core": { one: "{extensions} utilise {keys}, un raccourci de Safelight ; Safelight le garde.", other: "{extensions} utilisent {keys}, un raccourci de Safelight ; Safelight le garde." },
  "shortcuts.clash.twice": "{extension} utilise {keys} deux fois ; la combinaison va à {action}.",
  "shortcuts.clash.extensions": { "=2": "{extensions} utilisent tous deux {keys} ; la combinaison va à {holder}.", other: "{extensions} utilisent tous {keys} ; la combinaison va à {holder}." },
  "shortcuts.clash.many": "{count} raccourcis d'extensions partagent leurs touches avec d'autres actions.",
  "cursors.pick": "Pipette de couleur",
  "cursors.pan": "Défilement",
  "cursors.panning": "Défilement (glissement)",
  "cursors.crosshair": "Réticule",
  "cursors.crop-move": "Déplacer",
  "cursors.crop-resize-nwse": "Redimensionner (↖↘)",
  "cursors.crop-resize-nesw": "Redimensionner (↗↙)",
  "cursors.crop-resize-ns": "Redimensionner (↕)",
  "cursors.crop-resize-ew": "Redimensionner (↔)",
  "cursors.crop-rotate": "Faire pivoter",
  "shortcuts.wheel": "Molette",
  "shortcuts.click": "Clic",
  "shortcuts.drag": "Glisser",
} satisfies Translation<typeof en>;
