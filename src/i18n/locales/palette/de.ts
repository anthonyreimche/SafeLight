// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "palette.placeholder": "Befehle, Ordner und Fotos suchen…",
  "palette.words": "Wörter für {name}",
  "palette.recent": "Zuletzt verwendet",
  "palette.commands": "Befehle",
  "palette.folders": "Ordner",
  "palette.photos": "Fotos",
  "palette.photo": "Foto",
  "palette.firstOf": "{shown} von {count}",
  "palette.none": "Nichts passt zu „{query}“.",
  "palette.unavailable": "Zurzeit nicht verfügbar",
  "palette.goToModule": "Zu {module} gehen",
  "palette.section": "{group} › {name}",
  "palette.userGuide": "Benutzerhandbuch",
  "palette.whatsNew": "Neuigkeiten",
  "palette.projectFolder": "Gesamtes Projekt",
  "palette.examples": "Beispiele",
  "palette.usage": "Verwendung",
  "palette.running": "{name} wird ausgeführt",
  "palette.stop": "Stoppen",
  "palette.finished": "{name} ist fertig.",
  "palette.saved": "{name} hat {files} gespeichert.",
  "palette.failed": "{name} konnte nicht abgeschlossen werden: {reason}",
  "palette.results": { one: "{count} Ergebnis", other: "{count} Ergebnisse" },
} satisfies Translation<typeof en>;
