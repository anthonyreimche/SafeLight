// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "settings.theme": "Design",
  "settings.uiFont": "Schriftart der Oberfläche",
  "settings.uiFont.afacad": "Afacad (Standard)",
  "settings.uiFont.jetbrainsMono": "JetBrains Mono",
  "settings.uiFont.systemSans": "Systemschrift (serifenlos)",
  "settings.uiFont.inter": "Inter",
  "settings.uiFont.serif": "Serifenschrift",
  "settings.uiScale": "Skalierung der Oberfläche",
  "settings.uiScale.decrease": "Oberfläche verkleinern",
  "settings.uiScale.increase": "Oberfläche vergrößern",
  "settings.accessibility": "Barrierefreiheit",
  "settings.highContrast": "Hoher Kontrast",
  "settings.largerText": "Größerer Text",
  "settings.largerControls": "Größere Bedienelemente",
  "settings.strongFocus": "Deutliche Fokusanzeige",
  "settings.lowercaseHeadings": "Überschriften in Kleinbuchstaben",
  "settings.reduceTransparency": "Transparenz reduzieren",
  "settings.reduceMotion": "Bewegung reduzieren",
  "settings.canvasSurround": "Bildumgebung",
  "settings.canvasSurround.shade": "Farbton der Bildumgebung",
  "settings.shade.black": "Schwarz",
  "settings.shade.darkGrey": "Dunkelgrau",
  "settings.shade.grey": "Grau",
  "settings.shade.midGrey": "Mittelgrau",
  "settings.shade.middleGrey": "Neutralgrau",
  "settings.shade.lightGrey": "Hellgrau",
  "settings.shade.white": "Weiß",
  "settings.sliderJumpToCursor": "Schieberegler springen zum Zeiger",
  "settings.singleKeyShortcuts": "Einzeltasten-Kurzbefehle",
  "settings.restoreLastProject": "Letztes Projekt beim Start wiederherstellen",
} satisfies Translation<typeof en>;
