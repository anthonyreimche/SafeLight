// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "language.label": "Sprache",
  "language.system": "System ({language})",
  "language.tooltip": "Die Sprache der Menüs, Fenster und Bedienfelder von Safelight. „System“ folgt der Sprache Ihres Computers, wenn Safelight sie anbietet, sonst Englisch. Erweiterungen mit Übersetzungen folgen ihr ebenfalls.",
  "common.continue": "Weiter",
  "common.back": "Zurück",
  "common.cancel": "Abbrechen",
  "common.ok": "OK",
  "common.close": "Schließen",
  "common.save": "Speichern",
  "common.done": "Fertig",
  "common.skip": "Überspringen",
  "common.reset": "Zurücksetzen",
  "common.delete": "Löschen",
  "common.remove": "Entfernen",
  "common.apply": "Anwenden",
  "common.open": "Öffnen",
  "common.browse": "Durchsuchen…",
  "common.retry": "Erneut versuchen",
  "common.on": "Ein",
  "common.off": "Aus",
  "common.yes": "Ja",
  "common.no": "Nein",
  "common.loading": "Wird geladen…",
  "common.search": "Suchen",
  "common.maximize": "Maximieren",
  "common.restore": "Wiederherstellen",
  "common.percent": "{value} %",
  "common.sentenceGap": " ",
  "scaleStepper.decrease": "{name} verringern",
  "scaleStepper.increase": "{name} erhöhen",
  "module.library": "Bibliothek",
  "module.develop": "Entwickeln",
  "colourWheel.disc": "{label}: Farbton und Sättigung",
  "colourWheel.hue": "{label}: Farbton",
  "colourWheel.saturation": "{label}: Sättigung",
  "colourWheel.level": "{label}: {level}",
  "colourWheel.gestures": "Ziehen, um Farbton und Sättigung einzustellen · Umschalt für Feineinstellung · Pfeiltasten in Schritten (Umschalt: 10) · Doppelklick zum Zurücksetzen",
} satisfies Translation<typeof en>;
