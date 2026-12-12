// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "shell.home.tooltip": "Zurück zum Startbildschirm",
  "shell.preferences.tooltip": "{preferences} (Ctrl+,)",
  "shell.extensions": "Erweiterungen",
  "shell.reportIssue": "Problem melden",
  "shell.developerTools": "Entwicklertools",
  "shell.developerTools.tooltip": "Entwicklertools in einem eigenen Fenster öffnen",
  "shell.closeProject.title": "Projekt schließen",
  "shell.closeProject.message": "Es werden noch Fotos importiert. Wenn Sie jetzt schließen, wird der Import abgebrochen; bereits hinzugefügte Fotos bleiben im Projekt.",
  "shell.closeProject.keepWorking": "Weiterarbeiten",
  "shell.reconnect": "Originale neu verbinden",
  "shell.reconnecting": "Wird verbunden",
  "shell.reconnect.tooltip": "Gewähren Sie erneut Zugriff auf Ihren Projektordner, damit Develop und Export die Originale in voller Auflösung verwenden (Browser setzen dies in jeder Sitzung zurück).",
  "shell.reattach": "Wieder andocken",
  "shell.reattach.tooltip": "Dieses Fenster in die Haupt-App zurückholen",
  "shell.modules": "Ansichten",
  "shell.module.focus": "In seinem Fenster öffnen",
  "shell.module.reattach.tooltip": "Wieder in dieses Fenster andocken",
  "shell.module.popOut.tooltip": "In neuem Fenster öffnen",
  "shell.module.reattach": "{module}: wieder in dieses Fenster andocken",
  "shell.module.popOut": "{module}: in neuem Fenster öffnen",
  "shell.view": "Ansicht",
  "shell.view.panels": "Bedienfelder",
  "shell.panelFromSource": "{title} · aus {source}",
  "shell.layout": "Layout",
  "shell.layout.custom": "Benutzerdefiniert",
  "shell.layout.custom.tooltip": "Ihre eigene Anordnung. Jede Änderung, die Sie an einem Layout vornehmen, wird hier gespeichert.",
  "shell.layout.manage": "Layouts verwalten…",
  "shell.layout.manage.tooltip": "Layouts in {preferences} hinzufügen, umbenennen oder löschen",
  "shell.removeFromRecents": "Aus „Zuletzt verwendet“ entfernen",
} satisfies Translation<typeof en>;
