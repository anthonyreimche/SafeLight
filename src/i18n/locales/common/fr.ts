// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "language.label": "Langue",
  "language.system": "Système ({language})",
  "language.tooltip": "La langue des menus, fenêtres et panneaux de Safelight. Système suit la langue de votre ordinateur quand Safelight la propose, sinon l'anglais. Les extensions fournies avec des traductions la suivent aussi.",
  "common.continue": "Continuer",
  "common.back": "Retour",
  "common.cancel": "Annuler",
  "common.ok": "OK",
  "common.close": "Fermer",
  "common.save": "Enregistrer",
  "common.done": "Terminé",
  "common.skip": "Passer",
  "common.reset": "Réinitialiser",
  "common.delete": "Supprimer",
  "common.remove": "Retirer",
  "common.apply": "Appliquer",
  "common.open": "Ouvrir",
  "common.browse": "Parcourir…",
  "common.retry": "Réessayer",
  "common.on": "Activé",
  "common.off": "Désactivé",
  "common.yes": "Oui",
  "common.no": "Non",
  "common.loading": "Chargement…",
  "common.search": "Rechercher",
  "common.maximize": "Agrandir",
  "common.restore": "Restaurer",
  "common.percent": "{value} %",
  "common.sentenceGap": " ",
  "scaleStepper.decrease": "Diminuer : {name}",
  "scaleStepper.increase": "Augmenter : {name}",
  "module.library": "Bibliothèque",
  "module.develop": "Développement",
  "colourWheel.disc": "{label} : teinte et saturation",
  "colourWheel.hue": "{label} : teinte",
  "colourWheel.saturation": "{label} : saturation",
  "colourWheel.level": "{label} : {level}",
  "colourWheel.gestures": "Faites glisser pour régler la teinte et la saturation · Maj pour un réglage fin · les flèches avancent par pas (Maj : 10) · double-clic pour réinitialiser",
} satisfies Translation<typeof en>;
