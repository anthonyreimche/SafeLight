// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "dock.missing": "Le panneau « {id} » est désactivé ou n'est pas installé.",
  "dock.header.click": "Cliquer pour réduire ou développer · Alt+clic pour développer uniquement ce panneau",
  "dock.header.clickSolo": "Cliquer pour réduire, ou pour développer en réduisant les autres · Alt+clic pour réduire ou développer ce panneau seul",
  "dock.header.return": "Ctrl+clic pour le remettre à sa place",
  "dock.header.returnMac": "Cmd+clic pour le remettre à sa place",
  "dock.header.drag": "Faire glisser pour déplacer",
  "dock.header.menu": "Clic droit pour plus d'options",
  "dock.returnToPlace": "Remettre à sa place",
  "dock.pin": "Épingler en haut",
  "dock.unpin": "Désépingler",
  "dock.resetDefaults": "Rétablir les valeurs par défaut",
  "dock.viewInExtensions": "Voir dans {extensions}",
  "dock.openInPreferences": "Ouvrir dans {preferences}",
  "dock.pinned.tooltip": "Épinglé en haut de la colonne pendant le défilement · Cliquer pour désépingler",
  "dock.unpinPanel": "Désépingler {title}",
  "dock.close.tooltip": "Fermer le panneau",
  "dock.closePanel": "Fermer le panneau {title}",
  "dock.fitHeight": "Faire glisser pour redimensionner · Double-cliquer pour ajuster la hauteur au panneau",
  "dock.move.up": "Déplacer vers le haut",
  "dock.move.down": "Déplacer vers le bas",
  "dock.move.left": "Déplacer vers la gauche",
  "dock.move.right": "Déplacer vers la droite",
  "dock.move.leftSide": "Déplacer sur le côté gauche",
  "dock.move.rightSide": "Déplacer sur le côté droit",
  "dock.move.bottom": "Déplacer en bas de la fenêtre",
  "dock.move.float": "Rendre flottant",
  "dock.leftPanels": "Panneaux de gauche",
  "dock.rightPanels": "Panneaux de droite",
  "dock.bottomPanels": "Panneaux du bas",
  "dock.leftWidth": "Largeur des panneaux de gauche",
  "dock.rightWidth": "Largeur des panneaux de droite",
  "dock.bottomHeight": "Hauteur des panneaux du bas",
  "dock.windowWidth": "Largeur de la fenêtre {title}",
  "dock.windowHeight": "Hauteur de la fenêtre {title}",
  "dock.naturalHeight": "Adaptée au panneau",
  "dock.effectDot.photo": "{title} modifie cette photo",
  "dock.effectDot.selection": "{title} modifie au moins une des photos sélectionnées",
} satisfies Translation<typeof en>;
