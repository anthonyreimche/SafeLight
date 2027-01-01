// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "palette.placeholder": "Rechercher des commandes, des dossiers et des photos…",
  "palette.words": "Mots pour {name}",
  "palette.recent": "Utilisées récemment",
  "palette.commands": "Commandes",
  "palette.folders": "Dossiers",
  "palette.photos": "Photos",
  "palette.photo": "Photo",
  "palette.firstOf": "{shown} sur {count}",
  "palette.none": "Rien ne correspond à « {query} ».",
  "palette.unavailable": "Indisponible pour le moment",
  "palette.goToModule": "Aller à {module}",
  "palette.section": "{group} › {name}",
  "palette.userGuide": "Guide de l'utilisateur",
  "palette.whatsNew": "Nouveautés",
  "palette.projectFolder": "Projet entier",
  "palette.examples": "Exemples",
  "palette.usage": "Utilisation",
  "palette.running": "Exécution de {name}",
  "palette.stop": "Arrêter",
  "palette.finished": "{name} est terminé.",
  "palette.saved": "{name} a enregistré {files}.",
  "palette.failed": "{name} n'a pas pu terminer : {reason}",
  "palette.results": { one: "{count} résultat", other: "{count} résultats" },
} satisfies Translation<typeof en>;
