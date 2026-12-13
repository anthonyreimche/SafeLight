// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "settings.theme": "Thème",
  "settings.uiFont": "Police de l'interface",
  "settings.uiFont.afacad": "Afacad (par défaut)",
  "settings.uiFont.jetbrainsMono": "JetBrains Mono",
  "settings.uiFont.systemSans": "Sans-serif du système",
  "settings.uiFont.inter": "Inter",
  "settings.uiFont.serif": "Avec empattements",
  "settings.uiScale": "Échelle de l'interface",
  "settings.uiScale.decrease": "Réduire l'échelle de l'interface",
  "settings.uiScale.increase": "Agrandir l'échelle de l'interface",
  "settings.accessibility": "Accessibilité",
  "settings.highContrast": "Contraste élevé",
  "settings.largerText": "Texte plus grand",
  "settings.largerControls": "Commandes plus grandes",
  "settings.strongFocus": "Indicateur de focus renforcé",
  "settings.lowercaseHeadings": "Titres en minuscules",
  "settings.reduceTransparency": "Réduire la transparence",
  "settings.reduceMotion": "Réduire les animations",
  "settings.canvasSurround": "Fond du canevas",
  "settings.canvasSurround.shade": "Teinte du fond du canevas",
  "settings.shade.black": "Noir",
  "settings.shade.darkGrey": "Gris foncé",
  "settings.shade.grey": "Gris",
  "settings.shade.midGrey": "Gris moyen",
  "settings.shade.middleGrey": "Gris neutre",
  "settings.shade.lightGrey": "Gris clair",
  "settings.shade.white": "Blanc",
  "settings.sliderJumpToCursor": "Les curseurs sautent au pointeur",
  "settings.singleKeyShortcuts": "Raccourcis à une touche",
  "settings.restoreLastProject": "Rouvrir le dernier projet au démarrage",
} satisfies Translation<typeof en>;
