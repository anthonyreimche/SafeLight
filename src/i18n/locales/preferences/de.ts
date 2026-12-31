// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "prefs.title": "Einstellungen",
  "prefs.place": "{window} ▸ {section}",
  "prefs.group.general": "Allgemein",
  "prefs.group.extensions": "Erweiterungen",
  "prefs.section.interface": "Oberfläche",
  "prefs.section.library": "Bibliothek",
  "prefs.section.previews": "Vorschauen",
  "prefs.section.fileFormats": "Dateiformate",
  "prefs.section.rendering": "Darstellung",
  "prefs.section.performance": "Leistung",
  "prefs.section.export": "Export",
  "prefs.section.shortcuts": "Tastenkürzel",
  "prefs.section.extensions": "Erweiterungen",
  "prefs.section.updates": "Aktualisierungen",
  "prefs.section.about": "Über",
  "prefs.section.accessibility": "Barrierefreiheit",
  "prefs.search.placeholder": "Einstellungen durchsuchen…",
  "prefs.search.label": "Einstellungen durchsuchen",
  "prefs.search.clear": "Suche löschen",
  "prefs.search.none": "Keine Einstellung passt zu „{query}“.",
  "prefs.search.open": "{section} öffnen",
  "prefs.search.crumb": "{group} ›",
  "prefs.rail.resize": "Ziehen, um die Größe zu ändern",
  "prefs.rail.width": "Breite der Abschnittsliste",
  "prefs.resetAll": "Auf Standard zurücksetzen",
  "prefs.resetAll.tooltip": "Setzt jede Einstellung auf ihren Standardwert zurück (Design und Layout bleiben erhalten)",
  "prefs.appliesNow": "Änderungen gelten sofort",
} satisfies Translation<typeof en>;
