// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "shell.home.tooltip": "Revenir à l'écran d'accueil",
  "shell.preferences.tooltip": "{preferences} (Ctrl+,)",
  "shell.extensions": "Extensions",
  "shell.reportIssue": "Signaler un problème",
  "shell.developerTools": "Outils de développement",
  "shell.developerTools.tooltip": "Ouvrir les outils de développement dans une fenêtre distincte",
  "shell.closeProject.title": "Fermer le projet",
  "shell.closeProject.message": "Des photos sont encore en cours d'importation. Fermer maintenant arrête l'importation ; les photos déjà ajoutées restent dans le projet.",
  "shell.closeProject.keepWorking": "Continuer à travailler",
  "shell.reconnect": "Reconnecter les originaux",
  "shell.reconnecting": "Reconnexion",
  "shell.reconnect.tooltip": "Autorisez de nouveau l'accès au dossier du projet pour que Develop et l'export utilisent les originaux en pleine résolution (les navigateurs réinitialisent cet accès à chaque session).",
  "shell.reattach": "Rattacher",
  "shell.reattach.tooltip": "Ramener cette fenêtre dans l'application principale",
  "shell.modules": "Vues",
  "shell.module.focus": "Ouvrir dans sa fenêtre",
  "shell.module.reattach.tooltip": "Rattacher à cette fenêtre",
  "shell.module.popOut.tooltip": "Ouvrir dans une nouvelle fenêtre",
  "shell.module.reattach": "{module} : rattacher à cette fenêtre",
  "shell.module.popOut": "{module} : ouvrir dans une nouvelle fenêtre",
  "shell.view": "Affichage",
  "shell.view.panels": "Panneaux",
  "shell.panelFromSource": "{title} · de {source}",
  "shell.layout": "Disposition",
  "shell.layout.custom": "Personnalisée",
  "shell.layout.custom.tooltip": "Votre propre disposition. Toute modification apportée à une disposition est enregistrée ici.",
  "shell.layout.manage": "Gérer les dispositions…",
  "shell.layout.manage.tooltip": "Ajouter, renommer ou supprimer des dispositions dans {preferences}",
  "shell.removeFromRecents": "Retirer des récents",
} satisfies Translation<typeof en>;
