// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "prefs.title": "Préférences",
  "prefs.place": "{window} ▸ {section}",
  "prefs.group.general": "Général",
  "prefs.group.extensions": "Extensions",
  "prefs.section.interface": "Interface",
  "prefs.section.library": "Bibliothèque",
  "prefs.section.previews": "Aperçus",
  "prefs.section.fileFormats": "Formats de fichier",
  "prefs.section.rendering": "Rendu",
  "prefs.section.performance": "Performances",
  "prefs.section.export": "Exportation",
  "prefs.section.shortcuts": "Raccourcis",
  "prefs.section.extensions": "Extensions",
  "prefs.section.updates": "Mises à jour",
  "prefs.section.about": "À propos",
  "prefs.section.accessibility": "Accessibilité",
  "prefs.search.placeholder": "Rechercher un réglage…",
  "prefs.search.label": "Rechercher un réglage",
  "prefs.search.clear": "Effacer la recherche",
  "prefs.search.none": "Aucun réglage ne correspond à « {query} ».",
  "prefs.search.open": "Ouvrir {section}",
  "prefs.search.crumb": "{group} ›",
  "prefs.rail.resize": "Faire glisser pour redimensionner",
  "prefs.rail.width": "Largeur de la liste des sections",
  "prefs.resetAll": "Rétablir les valeurs par défaut",
  "prefs.resetAll.tooltip": "Remet chaque préférence à sa valeur par défaut (le thème et la disposition sont conservés)",
  "prefs.appliesNow": "Les modifications s'appliquent immédiatement",
} satisfies Translation<typeof en>;
